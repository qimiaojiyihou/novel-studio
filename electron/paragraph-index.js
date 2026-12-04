const segmenter = new Intl.Segmenter('zh', { granularity: 'word' })

const STOP_TERMS = new Set([
  '一个', '一种', '这里', '那里', '自己', '什么', '怎么', '没有', '已经', '还是', '可以',
  '因为', '所以', '但是', '不过', '然后', '接着', '突然', '慢慢', '一下', '一些', '一点',
  '时候', '地方', '东西', '事情', '问题', '开始', '继续', '起来', '出来', '进去', '过去',
  '回来', '过来', '下去', '上去', '知道', '觉得', '看着', '说道', '问道', '回答', '他们',
  '她们', '我们', '你们', '它们', '这个', '那个', '这些', '那些', '这样', '那样', '只是',
  '不是', '就是', '可是', '或者', '而且', '如果', '虽然', '正在', '应该', '需要', '必须',
])

function tableExists(db, name) {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name))
}

export function tokenizeParagraphTerms(text = '', { maxTerms = 240 } = {}) {
  const source = String(text || '').toLowerCase()
  const counts = new Map()
  const add = (term) => {
    if (!term || term.length < 2 || term.length > 24 || STOP_TERMS.has(term)) return
    counts.set(term, (counts.get(term) || 0) + 1)
  }

  for (const part of segmenter.segment(source)) {
    if (!part.isWordLike) continue
    const token = part.segment.trim()
    if (token.length >= 2) add(token)
    // 对长中文词组补充 2-gram，提高复合专名召回率
    if (/^[\p{Script=Han}]{3,12}$/u.test(token)) {
      for (let i = 0; i <= token.length - 2; i += 1) {
        add(token.slice(i, i + 2))
      }
    }
  }

  // 对未切开的中文短语补充 2-3 字词元，处理人名与自定义道具名
  for (const run of source.match(/[\p{Script=Han}]{2,}/gu) || []) {
    if (run.length <= 4) {
      add(run)
      continue
    }
    for (let i = 0; i <= Math.min(run.length - 2, 40); i += 1) {
      const bi = run.slice(i, i + 2)
      if (!/[的了是在有与和着把被给到从向]/u.test(bi)) add(bi)
    }
  }

  if (counts.size <= maxTerms) return counts
  return new Map([...counts.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, maxTerms))
}

export function splitManuscriptParagraphs(manuscript = '') {
  return String(manuscript || '')
    .split(/\n\s*\n/)
    .map((text, index) => ({ index, text: text.trim() }))
    .filter((item) => item.text.length > 0)
}

export function syncChapterParagraphIndex(db, chapter, { now = () => new Date().toISOString() } = {}) {
  if (!chapter?.id || !chapter?.project_id || !tableExists(db, 'chapter_paragraphs')) return 0
  const paragraphs = splitManuscriptParagraphs(chapter.manuscript)
  const timestamp = chapter.updated_at || now()
  const insertParagraph = db.prepare(`
    INSERT INTO chapter_paragraphs (id, project_id, chapter_id, chapter_no, paragraph_index, text, char_count, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const insertTerm = db.prepare(`
    INSERT INTO chapter_paragraph_terms (project_id, chapter_id, chapter_no, paragraph_id, term, tf)
    VALUES (?, ?, ?, ?, ?, ?)
  `)

  db.exec('SAVEPOINT sync_chapter_paragraphs')
  try {
    db.prepare('DELETE FROM chapter_paragraph_terms WHERE chapter_id = ?').run(chapter.id)
    db.prepare('DELETE FROM chapter_paragraphs WHERE chapter_id = ?').run(chapter.id)
    for (const para of paragraphs) {
      const paraId = `${chapter.id}:${para.index}`
      insertParagraph.run(paraId, chapter.project_id, chapter.id, Number(chapter.chapter_no), para.index, para.text, para.text.length, timestamp)
      const terms = tokenizeParagraphTerms(para.text)
      for (const [term, tf] of terms) {
        insertTerm.run(chapter.project_id, chapter.id, Number(chapter.chapter_no), paraId, term, tf)
      }
    }
    db.exec('RELEASE sync_chapter_paragraphs')
  } catch (error) {
    db.exec('ROLLBACK TO sync_chapter_paragraphs; RELEASE sync_chapter_paragraphs')
    throw error
  }
  return paragraphs.length
}

export function ensureProjectParagraphIndex(db, projectId, maxChapterNo = 1_000_000) {
  if (!tableExists(db, 'chapter_paragraphs')) return false
  const chapters = db.prepare(`
    SELECT c.id, c.project_id, c.chapter_no, c.manuscript, c.updated_at,
      (SELECT MAX(p.updated_at) FROM chapter_paragraphs p WHERE p.chapter_id = c.id) AS indexed_at,
      (SELECT COUNT(*) FROM chapter_paragraphs p WHERE p.chapter_id = c.id) AS indexed_count
    FROM chapters c
    WHERE c.project_id = ? AND c.chapter_no <= ?
  `).all(projectId, maxChapterNo)

  for (const chapter of chapters) {
    const hasText = Boolean(String(chapter.manuscript || '').trim())
    const stale = hasText
      ? (!chapter.indexed_count || chapter.indexed_at !== chapter.updated_at)
      : chapter.indexed_count > 0
    if (stale) syncChapterParagraphIndex(db, chapter)
  }
  return true
}

export function searchIndexedParagraphs(db, { projectId, maxChapterNo = 1_000_000, queryText = '', limit = 12 } = {}) {
  if (!tableExists(db, 'chapter_paragraphs')) return null
  ensureProjectParagraphIndex(db, projectId, maxChapterNo)

  const queryTermMap = tokenizeParagraphTerms(queryText, { maxTerms: 64 })
  const queryTerms = [...queryTermMap.keys()]
  if (!queryTerms.length) return []

  const corpusStats = db.prepare(`
    SELECT COUNT(*) AS doc_count, COALESCE(AVG(char_count), 200) AS avg_len
    FROM chapter_paragraphs
    WHERE project_id = ? AND chapter_no <= ?
  `).get(projectId, maxChapterNo)
  const totalDocs = Number(corpusStats?.doc_count || 0)
  if (!totalDocs) return []
  const avgLen = Math.max(40, Number(corpusStats?.avg_len || 200))

  const placeholders = queryTerms.map(() => '?').join(',')
  // 仅从倒排索引捞出命中的 (paragraph_id, term, tf) 及对应词的文档频次 df
  const dfRows = db.prepare(`
    SELECT term, COUNT(*) AS df
    FROM chapter_paragraph_terms
    WHERE project_id = ? AND chapter_no <= ? AND term IN (${placeholders})
    GROUP BY term
  `).all(projectId, maxChapterNo, ...queryTerms)
  if (!dfRows.length) return []

  const idfMap = new Map()
  for (const row of dfRows) {
    const df = Number(row.df || 0)
    const idf = Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5))
    idfMap.set(row.term, Math.max(0.1, idf))
  }

  const matchedTerms = [...idfMap.keys()]
  const matchPlaceholders = matchedTerms.map(() => '?').join(',')
  const postings = db.prepare(`
    SELECT t.paragraph_id, t.term, t.tf, p.chapter_id, p.chapter_no, p.paragraph_index, p.char_count
    FROM chapter_paragraph_terms t
    JOIN chapter_paragraphs p ON p.id = t.paragraph_id
    WHERE t.project_id = ? AND t.chapter_no <= ? AND t.term IN (${matchPlaceholders})
  `).all(projectId, maxChapterNo, ...matchedTerms)

  const k1 = 1.5
  const b = 0.75
  const scored = new Map()
  for (const row of postings) {
    const idf = idfMap.get(row.term) || 0
    const tf = Number(row.tf || 1)
    const docLen = Math.max(20, Number(row.char_count || avgLen))
    const lengthBonus = Math.min(2, row.term.length / 2)
    const bm25 = idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (docLen / avgLen)))) * lengthBonus
    const entry = scored.get(row.paragraph_id) || {
      paragraphId: row.paragraph_id,
      id: row.chapter_id,
      chapterNo: Number(row.chapter_no),
      index: Number(row.paragraph_index),
      rank: 0,
      hits: 0,
    }
    entry.rank += bm25
    entry.hits += 1
    scored.set(row.paragraph_id, entry)
  }

  const top = [...scored.values()]
    .sort((a, b) => b.rank - a.rank || b.hits - a.hits || b.chapterNo - a.chapterNo)
    .slice(0, limit)
  if (!top.length) return []

  const topPlaceholders = top.map(() => '?').join(',')
  const texts = new Map(
    db.prepare(`SELECT id, text FROM chapter_paragraphs WHERE id IN (${topPlaceholders})`)
      .all(...top.map((item) => item.paragraphId))
      .map((row) => [row.id, row.text]),
  )
  return top
    .map((item) => ({ ...item, text: texts.get(item.paragraphId) || '' }))
    .filter((item) => item.text)
}
