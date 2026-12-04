import { detectProseRhythmSignals } from '../../electron/creative-quality.js'

function clampRange(from, to, maxLen) {
  const start = Math.max(0, Math.min(Number(from) || 0, maxLen))
  const end = Math.max(start, Math.min(Number(to) || 0, maxLen))
  return end > start ? { from: start, to: end } : null
}

function findNextOccurrence(source, snippet, cursor = 0) {
  const target = String(snippet || '').trim()
  if (!target) return null
  let index = source.indexOf(target, Math.max(0, cursor))
  if (index < 0 && cursor > 0) index = source.indexOf(target)
  return index >= 0 ? { from: index, to: index + target.length } : null
}

export function buildEditorAnnotations({
  text = '',
  zhuqueResult = null,
  protections = [],
  showZhuque = true,
  showRhythm = true,
  showProtections = true,
} = {}) {
  const source = String(text || '')
  if (!source) return []
  const annotations = []

  // 1. 作者锁定保护段落
  if (showProtections && Array.isArray(protections)) {
    let cursor = 0
    for (const item of protections) {
      if (!item || item.active === 0) continue
      let range = null
      if (Number.isInteger(item.start_offset) && Number.isInteger(item.end_offset) && item.end_offset > item.start_offset) {
        const sliced = source.slice(item.start_offset, item.end_offset)
        if (!item.text || sliced === item.text) range = clampRange(item.start_offset, item.end_offset, source.length)
      }
      if (!range && item.text) range = findNextOccurrence(source, item.text, cursor)
      if (!range) continue
      cursor = range.to
      annotations.push({
        id: `protected-${item.id || annotations.length}`,
        kind: 'protected',
        from: range.from,
        to: range.to,
        label: '受保护原文',
        detail: '已锁定保护，局部改稿不会修改此段',
      })
    }
  }

  // 2. 朱雀 AI 检测标疑片段（仅在未过期时叠加）
  if (showZhuque && zhuqueResult && !zhuqueResult.stale && Array.isArray(zhuqueResult.segments)) {
    let cursor = 0
    for (const [index, segment] of zhuqueResult.segments.entries()) {
      if (!segment || (segment.label !== 1 && segment.label !== 2)) continue
      const range = findNextOccurrence(source, segment.text, cursor)
      if (!range) continue
      cursor = range.to
      const pct = Number.isFinite(Number(segment.confidence)) ? `（${Math.round(Number(segment.confidence) * 100)}%）` : ''
      const isAi = segment.label === 1
      annotations.push({
        id: `zhuque-${index}`,
        kind: isAi ? 'zhuque-ai' : 'zhuque-suspected',
        from: range.from,
        to: range.to,
        label: isAi ? `朱雀标注 AI${pct}` : `朱雀疑似 AI${pct}`,
        detail: '点击选中此段可发起局部精修；仅作编辑线索，不强制改写',
      })
    }
  }

  // 3. 本地确定性节奏病灶（连续机械短句 / 动作-否定硬切 / 抽象总结）
  if (showRhythm) {
    const rhythm = detectProseRhythmSignals(source)
    const addRhythm = (items, prefix, label, detail) => {
      let cursor = 0
      for (const [index, entry] of items.entries()) {
        const snippet = typeof entry === 'string' ? entry : entry?.excerpt
        const range = findNextOccurrence(source, snippet, cursor)
        if (!range) continue
        cursor = range.to
        annotations.push({
          id: `rhythm-${prefix}-${index}`,
          kind: 'rhythm',
          from: range.from,
          to: range.to,
          label,
          detail,
        })
      }
    }
    addRhythm(rhythm.shortRuns, 'short', '连续机械短句', '连续 3 句以上短句，可检查是否应合并为连贯句群')
    addRhythm(rhythm.actionReactionPairs, 'pair', '动作—反应硬切', '动作与否定反应被句号硬拆，可检查对象与衔接')
    addRhythm(rhythm.abstractSummaries, 'summary', '抽象总结句', '疑似旁白概括替代现场，点击选中可精修')
  }

  return annotations.sort((a, b) => a.from - b.from || a.to - b.to)
}
