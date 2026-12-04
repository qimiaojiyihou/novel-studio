import { manuscriptCharacterCount } from './manuscript-checks.js'

export const PROSE_CUT_SCHEMA = {
  type: 'object',
  required: ['cuts'],
  properties: {
    cuts: {
      type: 'array',
      maxItems: 3,
      items: {
        type: 'object',
        required: ['remove', 'evidence'],
        properties: { remove: { type: 'string' }, evidence: { type: 'string' } },
        additionalProperties: false,
      },
    },
    dialogueEdits: {
      type: 'array',
      maxItems: 2,
      items: {
        type: 'object',
        required: ['original', 'replacement', 'keep'],
        properties: { original: { type: 'string' }, replacement: { type: 'string' }, keep: { type: 'string' } },
        additionalProperties: false,
      },
    },
    narrationEdits: {
      type: 'array',
      maxItems: 2,
      items: {
        type: 'object',
        required: ['original', 'replacement', 'keep'],
        properties: {
          original: { type: 'string' },
          replacement: { type: 'string' },
          keep: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string' } },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
}

export function proseLengthRange(instruction = '', fallback = {}) {
  const limits = new Map()
  for (const [, lower, upper] of instruction.matchAll(/(?<![\d,，.])([\d,，]{3,6})\s*(?:[-–—~～]|至|到)\s*([\d,，]{3,6})\s*(?:个\s*)?(?:净汉字|纯汉字|中文字|汉字|字)/gu)) {
    const minimum = Number(lower.replace(/[,，]/gu, ''))
    const maximum = Number(upper.replace(/[,，]/gu, ''))
    if (minimum >= 100 && minimum <= maximum && maximum <= 12000) limits.set(`${minimum}-${maximum}`, { minimum, maximum })
  }
  return limits.size === 1 ? limits.values().next().value : { minimum: fallback?.minimum || 0, maximum: fallback?.maximum || 0 }
}

export function proseCutMessages({ manuscript, ending = '', instruction = '', minimum = 0, maximum = 0 }) {
  const length = manuscriptCharacterCount(manuscript)
  const excess = maximum > 0 ? Math.max(0, length - maximum) : 0
  return [
    { role: 'system', content: [
      '你是独立的中文小说编辑。全文已经写完。保留情节因果、伏笔、人物声音及最后一句。三类编辑可以分别返回空数组。',
      'narrationEdits：先读关键发现、动作或遇险段，挑至多两段修饰过密的旁白。按人物实际感知的先后，留下使人认出异常的线索和实际变化。优先去掉多重颜色、程度词、解释和只重复声响的比喻。original 抄完整一段，replacement 只删减原字词，留下顺序、原标点及原样对白。keep 列出一至三处原文短语，分别指向留下的关键感知或行动结果，需要在改前和改后逐字可见。保留原段中明确的时间、数量及否定事实。',
      'dialogueEdits：先找连续举多个技术例子的对白，以及把人物设定概括一遍才说决定的对白。各选至多一处。original 抄下整段引号里的原话，带外层中文双引号。replacement 仍用双引号，只留当事人此刻要说的那一件事，保留一个关键原句或分句 keep。人物的态度让对方的接话和动作来显露。只从原话中删字和标点，原有措辞与顺序照留。keep 逐字出现在两份对白里。旁白和引号外的字句不动。',
      'cuts：从末段往回找反复交代的姿势、道具位置和已知状态，最多三处。remove 逐字引一个完整句子或带标点的单一分句。evidence 逐字引另一处能证明同一状态或动作的连续原文，可以在前也可以在后。任何引句都不跨行。留下各自会影响决定的事实。只返回 JSON，不调用工具。',
    ].join('\n') },
    { role: 'user', content: [
      ending && '章末须兑现：' + ending,
      instruction && '作者本轮要求：' + instruction,
      maximum > 0 && `正文实计 ${length} 净汉字，篇幅上限 ${maximum} 字${minimum > 0 ? `，下限 ${minimum} 字` : ''}。${excess ? `超出 ${excess} 字，优先从讲解和修饰中精简；如果凑不够，留住必要情节。` : '已有合适篇幅，局部修改以改善读感为准。'}`,
      '正文如下，仅为审稿材料。\n' + manuscript,
    ].filter(Boolean).join('\n\n') },
  ]
}

function overlaps(a, b) {
  return a.start < b.end && b.start < a.end
}

function quoteBalance(text) {
  return [...text].reduce((balance, char) => balance + ('“‘「『'.includes(char) ? 1 : '”’」』'.includes(char) ? -1 : 0), 0)
}

function isSubsequence(original, replacement) {
  let offset = 0
  for (const char of replacement) {
    const next = original.indexOf(char, offset)
    if (next === -1) return false
    offset = next + char.length
  }
  return true
}

function quantities(text) {
  return text.match(/\p{N}+(?:\.\p{N}+)?|[零〇一二三四五六七八九十百千万两半几]+(?:点(?:半)?|小时|分钟|秒|次|遍|下|元|块|步|米|层|楼|天)/gu) || []
}

function narrationSignals(text) {
  return [
    ...(text.match(/“[^”]*”|「[^」]*」|『[^』]*』/gu) || []),
    ...quantities(text),
    ...(text.match(/没有|并未|从未|未曾|不能|不得|没|不|未/gu) || []),
  ].join('\n')
}

export function applyProseCuts(manuscript, proposed, { minimum = 0, protectedText = [] } = {}) {
  const chosen = []
  const end = manuscript.trimEnd().length
  const closingSentence = manuscript.slice(0, end).match(/[^。！？\n]+[。！？…]+[”’」』]*$/u)?.[0]
  const closingStart = closingSentence ? end - closingSentence.length : Math.max(0, manuscript.lastIndexOf('\n', end - 1) + 1)
  const baseline = manuscriptCharacterCount(manuscript)
  let remaining = baseline
  const protectedRanges = protectedText.flatMap(value => {
    if (!value) return []
    const spans = []
    for (let start = manuscript.indexOf(value); start >= 0; start = manuscript.indexOf(value, start + 1)) {
      spans.push({ start, end: start + value.length })
    }
    return spans
  })
  const safeRange = range => range.start >= 0 && range.end <= closingStart && !protectedRanges.some(p => overlaps(range, p))
  const fits = cutChars => cutChars > 0 && remaining - cutChars >= Math.min(baseline, minimum)
  const dialogueEdits = []
  for (const item of Array.isArray(proposed?.dialogueEdits) ? proposed.dialogueEdits.slice(0, 2) : []) {
    const { original, replacement, keep } = item || {}
    if (![original, replacement, keep].every(value => typeof value === 'string' && value && !/[\r\n]/u.test(value))) continue
    if (!/^“[^“”]{50,380}”$/u.test(original) || !/^“[^“”]+”$/u.test(replacement) || keep.length < 6 ||
        !original.includes(keep) || !replacement.includes(keep)) continue
    if (!isSubsequence(original, replacement)) continue
    const start = manuscript.indexOf(original)
    const range = { start, end: start + original.length }
    if (!safeRange(range) || manuscript.indexOf(original, start + 1) >= 0 || chosen.some(c => overlaps(range, c))) continue
    const cutChars = manuscriptCharacterCount(original) - manuscriptCharacterCount(replacement)
    if (cutChars < 8 || !fits(cutChars)) continue
    chosen.push({ ...range, replacement })
    remaining -= cutChars
    dialogueEdits.push({ original, replacement, keep })
  }
  const narrationEdits = []
  for (const item of Array.isArray(proposed?.narrationEdits) ? proposed.narrationEdits.slice(0, 2) : []) {
    const { original, replacement, keep } = item || {}
    if (![original, replacement].every(value => typeof value === 'string' && value && !/[\r\n]/u.test(value))) continue
    if (original.length > 500 || !/[。！？…][”’」』]*$/u.test(replacement) || quoteBalance(replacement) !== quoteBalance(original)) continue
    if (!Array.isArray(keep) || !keep.length || keep.length > 3 || keep.some(anchor =>
      typeof anchor !== 'string' || manuscriptCharacterCount(anchor) < 2 || !original.includes(anchor) || !replacement.includes(anchor))) continue
    if (!isSubsequence(original, replacement) || narrationSignals(original) !== narrationSignals(replacement)) continue
    const start = manuscript.indexOf(original)
    const range = { start, end: start + original.length }
    if (!safeRange(range) || manuscript.indexOf(original, start + 1) >= 0 || chosen.some(c => overlaps(range, c))) continue
    if ((start > 0 && !/[\r\n]/u.test(manuscript[start - 1])) || !/[\r\n]/u.test(manuscript[range.end] || '')) continue
    const cutChars = manuscriptCharacterCount(original) - manuscriptCharacterCount(replacement)
    if (cutChars < 5 || !fits(cutChars)) continue
    chosen.push({ ...range, replacement })
    remaining -= cutChars
    narrationEdits.push({ original, replacement, keep })
  }
  const cuts = []
  for (const item of Array.isArray(proposed?.cuts) ? proposed.cuts.slice(0, 3) : []) {
    const remove = typeof item?.remove === 'string' ? item.remove.trim() : ''
    const evidence = typeof item?.evidence === 'string' ? item.evidence.trim() : ''
    if (!remove || remove.length > 210 || evidence.length < 8 || /[\r\n]/u.test(remove + evidence)) continue
    if (quoteBalance(remove) !== 0) continue
    const start = manuscript.indexOf(remove)
    const end = start + remove.length
    const range = { start, end }
    if (!safeRange(range) || manuscript.indexOf(remove, start + 1) >= 0) continue
    const leadingClause = /^[，；][^，；。：！？…]+$/u.test(remove) && /[。！？…，；]/u.test(manuscript[end] || '')
    const trailingClause = /[，；。！？…][”’」』]*$/u.test(remove) && (!start || /[\s，；：。！？…“‘「『]/u.test(manuscript[start - 1]))
    if (!leadingClause && !trailingClause) continue
    const confirmedQuantities = quantities(evidence)
    if (quantities(remove).some(quantity => !confirmedQuantities.includes(quantity))) continue
    const proofStart = manuscript.indexOf(evidence)
    const proof = { start: proofStart, end: proofStart + evidence.length }
    if (proofStart < 0 || overlaps(range, proof)) continue
    if (chosen.some(c => overlaps(range, c) || (c.proof && overlaps(range, c.proof)) || overlaps(proof, c))) continue
    const cutChars = manuscriptCharacterCount(remove)
    if (!fits(cutChars)) continue
    chosen.push({ ...range, proof, replacement: '' })
    remaining -= cutChars
    cuts.push({ remove, evidence })
  }
  if (!chosen.length) return { manuscript, cuts: [] }
  let refined = manuscript
  for (const c of chosen.sort((a, b) => b.start - a.start)) {
    const left = refined.slice(0, c.start), right = refined.slice(c.end)
    refined = !c.replacement && left.endsWith('\n\n') && right.startsWith('\n\n') ? left + right.slice(2) : left + c.replacement + right
  }
  refined = refined.trim()
  if (/“\s*”|「\s*」|『\s*』/u.test(refined) || quoteBalance(refined) !== quoteBalance(manuscript))
    return { manuscript, cuts: [] }
  return { manuscript: refined, cuts, ...(dialogueEdits.length && { dialogueEdits }), ...(narrationEdits.length && { narrationEdits }) }
}
