// Pure helpers for presenting and safely applying pending prose-polish suggestions
// (de-AI rewrites, unverified cuts, and non-modifier narration edits) to a candidate manuscript.

export function collectProsePolishSuggestions(prosePolish) {
  if (!prosePolish || typeof prosePolish !== 'object') return []
  const items = []
  const deai = Array.isArray(prosePolish.suggestedDeaiRewrites) ? prosePolish.suggestedDeaiRewrites : []
  deai.forEach((entry, index) => {
    if (typeof entry?.original === 'string' && typeof entry?.replacement === 'string' && entry.original) {
      items.push({
        id: `deai-${index}`,
        kind: 'deai',
        label: '去 AI 改写',
        original: entry.original,
        replacement: entry.replacement,
        keep: Array.isArray(entry.keep) ? entry.keep : [],
      })
    }
  })
  const narration = Array.isArray(prosePolish.suggestedNarrationEdits) ? prosePolish.suggestedNarrationEdits : []
  narration.forEach((entry, index) => {
    if (typeof entry?.original === 'string' && typeof entry?.replacement === 'string' && entry.original) {
      items.push({
        id: `narration-${index}`,
        kind: 'narration',
        label: '旁白精简',
        original: entry.original,
        replacement: entry.replacement,
        keep: Array.isArray(entry.keep) ? entry.keep : [],
      })
    }
  })
  const cuts = Array.isArray(prosePolish.suggestedCuts) ? prosePolish.suggestedCuts : []
  cuts.forEach((entry, index) => {
    if (typeof entry?.remove === 'string' && entry.remove) {
      items.push({
        id: `cut-${index}`,
        kind: 'cut',
        label: '待确认删句',
        original: entry.remove,
        replacement: '',
        evidence: typeof entry.evidence === 'string' ? entry.evidence : '',
      })
    }
  })
  return items
}

export function locateSuggestionInManuscript(manuscript, item) {
  if (typeof manuscript !== 'string' || !item?.original) {
    return { available: false, start: -1, end: -1, reason: '正文不可用' }
  }
  const start = manuscript.indexOf(item.original)
  if (start < 0) return { available: false, start: -1, end: -1, reason: '原段已变化，建议已失效' }
  if (manuscript.indexOf(item.original, start + 1) >= 0) {
    return { available: false, start: -1, end: -1, reason: '正文存在多处相同片段，请手动编辑' }
  }
  const end = start + item.original.length
  if (item.kind === 'cut' && item.evidence) {
    const eStart = manuscript.indexOf(item.evidence)
    if (eStart < 0) return { available: false, start: -1, end: -1, reason: '对照依据已变化，建议已失效' }
    const eEnd = eStart + item.evidence.length
    if (start < eEnd && eStart < end) {
      return { available: false, start: -1, end: -1, reason: '删句与对照依据重叠，已跳过' }
    }
  }
  return { available: true, start, end, reason: '' }
}

export function applyProsePolishSuggestion(manuscript, item) {
  const located = locateSuggestionInManuscript(manuscript, item)
  if (!located.available) return { applied: false, manuscript, reason: located.reason }
  const left = manuscript.slice(0, located.start)
  const right = manuscript.slice(located.end)
  const next = !item.replacement && left.endsWith('\n\n') && right.startsWith('\n\n')
    ? left + right.slice(2)
    : left + item.replacement + right
  return { applied: true, manuscript: next.trim(), reason: '' }
}
