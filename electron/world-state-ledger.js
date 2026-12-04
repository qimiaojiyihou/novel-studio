import { createHash } from 'node:crypto'

const parseJson = (value, fallback = {}) => {
  try {
    return value ? JSON.parse(value) : fallback
  } catch {
    return fallback
  }
}

const cleanText = (value) => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '')

const LOSS_PATTERN = /(?:交出|失去|遗失|丢弃|损坏|销毁|毁坏|消耗|用尽|归还|留在|放回|没收|被抢|不见)/u

function hashValue(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

function itemText(item) {
  if (typeof item === 'string') return item.trim()
  if (!item || typeof item !== 'object') return ''
  return cleanText(item.text || item.object || item.fact || item.statement || item.description || item.thread || item.event || item.summary || '')
}

function normalizeList(values) {
  return (Array.isArray(values) ? values : []).map(itemText).filter(Boolean)
}

function uniquePush(target, values = []) {
  const seen = new Set(target)
  for (const raw of values) {
    const text = cleanText(raw)
    if (!text || seen.has(text)) continue
    seen.add(text)
    target.push(text)
  }
  return target
}

function mergePossessions(current = [], incoming = []) {
  const next = [...current]
  for (const raw of incoming) {
    const text = cleanText(raw)
    if (!text) continue
    if (LOSS_PATTERN.test(text)) {
      const stripped = text.replace(/^(?:已|已经)?(?:交出|失去|遗失|丢弃|损坏|销毁|毁坏|消耗|用尽|归还|留在|放回|没收|被抢)[:：]?\s*/u, '').trim()
      const kept = next.filter((existing) => !stripped || (!existing.includes(stripped) && !stripped.includes(existing)))
      next.length = 0
      next.push(...kept)
      continue
    }
    if (!next.includes(text)) next.push(text)
  }
  return next
}

export function createEmptyWorldLedger() {
  return {
    schemaVersion: 1,
    lastConfirmedChapterNo: 0,
    characters: [],
    facts: [],
    relationships: [],
    activeForeshadows: [],
    resolvedForeshadows: [],
    openThreads: [],
    manualFinalizedChapters: [],
  }
}

export function mergeChapterHandoff(previousLedger, memoryRow) {
  const ledger = structuredClone(previousLedger || createEmptyWorldLedger())
  const chapterNo = Number(memoryRow?.chapter_no || memoryRow?.chapterNo || 0)
  const handoff = typeof memoryRow?.handoff_json === 'string'
    ? parseJson(memoryRow.handoff_json, {})
    : (memoryRow?.handoff || memoryRow?.payload || {})

  ledger.lastConfirmedChapterNo = Math.max(ledger.lastConfirmedChapterNo || 0, chapterNo)

  // 1. 归并人物状态（按人物名称增量更新位置/身体/情绪/持物/知情）
  const charMap = new Map(ledger.characters.map((entry) => [entry.character, entry]))
  for (const state of Array.isArray(handoff.characterStates) ? handoff.characterStates : []) {
    const name = cleanText(state?.character || state?.name)
    if (!name) continue
    const existing = charMap.get(name) || {
      character: name,
      location: '',
      physical: '',
      emotional: '',
      possessions: [],
      knows: [],
      firstSeenChapter: chapterNo,
      lastUpdatedChapter: chapterNo,
    }
    if (cleanText(state.location)) existing.location = cleanText(state.location)
    if (cleanText(state.physical)) existing.physical = cleanText(state.physical)
    if (cleanText(state.emotional)) existing.emotional = cleanText(state.emotional)
    const incomingPossessions = normalizeList(state.possessions)
    if (incomingPossessions.length) {
      existing.possessions = mergePossessions(existing.possessions, incomingPossessions)
    }
    const incomingKnows = normalizeList(state.knows)
    if (incomingKnows.length) {
      uniquePush(existing.knows, incomingKnows)
    }
    existing.lastUpdatedChapter = chapterNo
    charMap.set(name, existing)
  }
  ledger.characters = [...charMap.values()]

  // 2. 归并新事实（保留 certainty 与来源章号）
  const factSeen = new Set(ledger.facts.map((f) => `${f.subject}|${f.predicate}|${f.object}`))
  for (const fact of Array.isArray(handoff.facts) ? handoff.facts : []) {
    const subject = cleanText(fact?.subject)
    const predicate = cleanText(fact?.predicate)
    const object = cleanText(fact?.object || itemText(fact))
    if (!subject && !predicate && !object) continue
    const key = `${subject}|${predicate}|${object}`
    if (factSeen.has(key)) continue
    factSeen.add(key)
    ledger.facts.push({
      subject,
      predicate,
      object,
      certainty: cleanText(fact?.certainty) || 'confirmed',
      chapterNo,
    })
  }

  // 3. 归并关系变化
  const relSeen = new Set(ledger.relationships.map((r) => r.text))
  for (const rel of Array.isArray(handoff.relationshipChanges) ? handoff.relationshipChanges : []) {
    const text = itemText(rel)
    if (!text || relSeen.has(text)) continue
    relSeen.add(text)
    ledger.relationships.push({ text, chapterNo })
  }

  // 4. 归并伏笔埋设与兑现核销
  const setups = Array.isArray(handoff.foreshadow?.setups) ? handoff.foreshadow.setups : []
  const payoffs = Array.isArray(handoff.foreshadow?.payoffs) ? handoff.foreshadow.payoffs : []
  const activeSeen = new Set(ledger.activeForeshadows.map((item) => item.text))
  for (const setup of setups) {
    const text = itemText(setup)
    if (!text || activeSeen.has(text)) continue
    activeSeen.add(text)
    ledger.activeForeshadows.push({ text, chapterNo })
  }
  for (const payoff of payoffs) {
    const text = itemText(payoff)
    if (!text) continue
    ledger.resolvedForeshadows.push({ text, chapterNo })
    ledger.activeForeshadows = ledger.activeForeshadows.filter((item) => {
      const a = item.text
      return a !== text && !a.includes(text.slice(0, 12)) && !text.includes(a.slice(0, 12))
    })
  }

  // 5. 归并后续未决线程
  const threadSeen = new Set(ledger.openThreads.map((item) => item.text))
  for (const thread of Array.isArray(handoff.openThreads) ? handoff.openThreads : []) {
    const text = itemText(thread)
    if (!text || threadSeen.has(text)) continue
    threadSeen.add(text)
    ledger.openThreads.push({ text, chapterNo })
  }

  return ledger
}

function tableExists(db, name) {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name))
}

function manualChaptersBefore(db, projectId, maxChapterNo = Infinity) {
  if (!tableExists(db, 'chapter_finalizations')) return []
  return db.prepare(`
    SELECT chapter.chapter_no, finalization.checks_json
    FROM chapters chapter
    JOIN chapter_finalizations finalization ON finalization.chapter_id = chapter.id
    WHERE chapter.project_id = ? AND chapter.chapter_no <= ? AND finalization.completed_at <> ''
      AND finalization.rowid = (
        SELECT latest.rowid FROM chapter_finalizations latest
        WHERE latest.chapter_id = chapter.id AND latest.completed_at <> ''
        ORDER BY latest.completed_at DESC, latest.rowid DESC LIMIT 1
      )
    ORDER BY chapter.chapter_no
  `).all(projectId, maxChapterNo === Infinity ? 1_000_000 : maxChapterNo)
    .filter((row) => parseJson(row.checks_json).manualFinalization)
    .map((row) => Number(row.chapter_no))
}

export function rebuildProjectWorldLedger(db, projectId, { now = () => new Date().toISOString() } = {}) {
  if (!tableExists(db, 'chapter_world_states')) return createEmptyWorldLedger()
  const memories = db.prepare(`
    SELECT chapter_id, chapter_no, summary, handoff_json, source_digest
    FROM chapter_memories
    WHERE project_id = ? AND confirmed = 1 AND needs_review = 0
    ORDER BY chapter_no ASC
  `).all(projectId)
  const manualChapters = manualChaptersBefore(db, projectId)
  let ledger = createEmptyWorldLedger()
  const timestamp = now()
  const upsert = db.prepare(`
    INSERT INTO chapter_world_states (chapter_id, project_id, chapter_no, ledger_json, source_digest, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(chapter_id) DO UPDATE SET
      chapter_no = excluded.chapter_no,
      ledger_json = excluded.ledger_json,
      source_digest = excluded.source_digest,
      updated_at = excluded.updated_at
  `)

  db.exec('SAVEPOINT world_ledger_rebuild')
  try {
    const validIds = new Set(memories.map((row) => row.chapter_id))
    for (const existing of db.prepare('SELECT chapter_id FROM chapter_world_states WHERE project_id = ?').all(projectId)) {
      if (!validIds.has(existing.chapter_id)) {
        db.prepare('DELETE FROM chapter_world_states WHERE chapter_id = ?').run(existing.chapter_id)
      }
    }
    for (const memory of memories) {
      ledger = mergeChapterHandoff(ledger, memory)
      ledger.manualFinalizedChapters = manualChapters.filter((no) => no <= Number(memory.chapter_no))
      const digest = hashValue([memory.source_digest, ledger])
      upsert.run(memory.chapter_id, projectId, Number(memory.chapter_no), JSON.stringify(ledger), digest, timestamp)
    }
    db.exec('RELEASE world_ledger_rebuild')
  } catch (error) {
    db.exec('ROLLBACK TO world_ledger_rebuild; RELEASE world_ledger_rebuild')
    throw error
  }
  ledger.manualFinalizedChapters = manualChapters
  return ledger
}

export function loadWorldStateBeforeChapter(db, projectId, chapterNo) {
  if (!tableExists(db, 'chapter_world_states')) return null
  const confirmedCount = Number(db.prepare(
    'SELECT COUNT(*) AS count FROM chapter_memories WHERE project_id = ? AND confirmed = 1 AND needs_review = 0 AND chapter_no < ?',
  ).get(projectId, chapterNo)?.count || 0)
  if (!confirmedCount) return null

  const stateCount = Number(db.prepare(
    'SELECT COUNT(*) AS count FROM chapter_world_states WHERE project_id = ? AND chapter_no < ?',
  ).get(projectId, chapterNo)?.count || 0)
  if (stateCount !== confirmedCount) {
    rebuildProjectWorldLedger(db, projectId)
  }
  const row = db.prepare(`
    SELECT chapter_id, chapter_no, ledger_json, source_digest, updated_at
    FROM chapter_world_states
    WHERE project_id = ? AND chapter_no < ?
    ORDER BY chapter_no DESC
    LIMIT 1
  `).get(projectId, chapterNo)
  if (!row) return null
  return {
    chapterId: row.chapter_id,
    chapterNo: Number(row.chapter_no),
    sourceDigest: row.source_digest,
    updatedAt: row.updated_at,
    ...parseJson(row.ledger_json, createEmptyWorldLedger()),
  }
}

export function loadLatestProjectWorldLedger(db, projectId) {
  if (!tableExists(db, 'chapter_world_states')) return createEmptyWorldLedger()
  const confirmedCount = Number(db.prepare(
    'SELECT COUNT(*) AS count FROM chapter_memories WHERE project_id = ? AND confirmed = 1 AND needs_review = 0',
  ).get(projectId)?.count || 0)
  if (!confirmedCount) {
    const empty = createEmptyWorldLedger()
    empty.manualFinalizedChapters = manualChaptersBefore(db, projectId)
    return empty
  }
  const stateCount = Number(db.prepare(
    'SELECT COUNT(*) AS count FROM chapter_world_states WHERE project_id = ?',
  ).get(projectId)?.count || 0)
  if (stateCount !== confirmedCount) {
    return rebuildProjectWorldLedger(db, projectId)
  }
  const row = db.prepare(`
    SELECT chapter_id, chapter_no, ledger_json, source_digest, updated_at
    FROM chapter_world_states
    WHERE project_id = ?
    ORDER BY chapter_no DESC
    LIMIT 1
  `).get(projectId)
  if (!row) return createEmptyWorldLedger()
  return {
    chapterId: row.chapter_id,
    chapterNo: Number(row.chapter_no),
    sourceDigest: row.source_digest,
    updatedAt: row.updated_at,
    ...parseJson(row.ledger_json, createEmptyWorldLedger()),
  }
}

export function auditWorldLedgerContinuity(db, projectId) {
  const checks = []
  // 1. 检测存在 needs_review=1 的过期章后交接
  const staleMemories = db.prepare(`
    SELECT chapter_id, chapter_no, title
    FROM chapter_memories
    WHERE project_id = ? AND confirmed = 1 AND needs_review = 1
    ORDER BY chapter_no ASC
  `).all(projectId)
  for (const row of staleMemories) {
    checks.push({
      chapterId: row.chapter_id,
      kind: 'unreviewed-handoff',
      severity: 'warning',
      title: `第 ${row.chapter_no} 章交接记录待复核`,
      detail: `第 ${row.chapter_no} 章《${row.title}》的正文或上游设定已变动，旧交接已暂停自动继承；请重新定稿或校正交接。`,
      source: { chapterId: row.chapter_id, chapterNo: Number(row.chapter_no) },
    })
  }

  // 2. 检测在世界账本中出现但规划库尚未建卡的角色
  const ledger = loadLatestProjectWorldLedger(db, projectId)
  if (ledger.characters?.length) {
    const plannedNames = new Set(
      db.prepare("SELECT title FROM planning_entities WHERE project_id = ? AND kind = 'character'")
        .all(projectId)
        .flatMap((row) => [cleanText(row.title), cleanText(row.title).split(/[（(]/u)[0].trim()])
        .filter(Boolean),
    )
    for (const character of ledger.characters) {
      if (!character.character || plannedNames.has(character.character)) continue
      const hasRichState = Boolean(character.possessions?.length || character.knows?.length || character.physical)
      if (!hasRichState) continue
      checks.push({
        kind: 'untracked-ledger-character',
        severity: 'info',
        title: `人物“${character.character}”已有状态记录但尚未建人物卡`,
        detail: `该人物在第 ${character.lastUpdatedChapter} 章交接中记录了状态/持有物/知情信息，建议在「人物与关系」建卡以便精确继承。`,
        source: { character: character.character, chapterNo: character.lastUpdatedChapter },
      })
    }
  }

  // 3. 检测超过 15 章仍未推进的高龄未决线程
  const maxChapterNo = Number(db.prepare('SELECT COALESCE(MAX(chapter_no), 0) AS max_no FROM chapters WHERE project_id = ?').get(projectId)?.max_no || 0)
  for (const thread of ledger.openThreads || []) {
    if (maxChapterNo - Number(thread.chapterNo || 0) >= 15) {
      checks.push({
        kind: 'aging-open-thread',
        severity: 'info',
        title: `第 ${thread.chapterNo} 章未决线索已搁置超过 15 章`,
        detail: `${thread.text}（当前已规划至第 ${maxChapterNo} 章，请核对是否需要呼应或收束）。`,
        source: { chapterNo: thread.chapterNo, text: thread.text },
      })
    }
  }
  return checks
}
