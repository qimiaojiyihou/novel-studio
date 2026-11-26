import { bookModelFields } from './book-model-routing.js'

// The book-bound API accepts only these fields. A bare argument is projected to an ID
// only after the owner's project is checked. Nested project IDs never control dispatch.
const actions = new Map()
function add(kind, channel, fields = '', owned = {}, scalar = '') {
  actions.set(channel, { kind, channel, fields: fields.split(' ').filter(Boolean), owned, scalar })
}
const project = (kind, channel) => add(kind, channel, '', {}, 'projectId')
const object = (kind, channel, table, key = 'id') => add(kind, channel, key, { [key]: table }, key)
project('read', 'project:backup-data')
add('read', 'project:export-document', 'format')
add('read', 'creative:preferences')
add('read', 'models:book-load')
add('read', 'models:book-options', 'agentProvider model reasoningEffort')
add('write', 'models:book-save', bookModelFields)
add('read', 'references:load')
add('read', 'references:packet', 'mode kind brief preference analysisPreset')
add('read', 'references:browse', 'bookId autoSelect query page chapter offset', { bookId: 'reference_novels' })
add('read', 'references:compare-read', 'id', { id: 'reference_comparisons' })
add('read', 'quality:list', 'chapterId limit')
object('read', 'quality:get', 'quality_reports')
object('read', 'quality:blind-packet', 'quality_reports')
add('read', 'generation:list', 'limit status')
add('read', 'story-change:list', 'limit status')
object('read', 'story-change:get', 'story_change_sets')
project('read', 'work-design:state')
add('read', 'work-design:prompt', 'mode')
add('read', 'authoring:samples')
add('read', 'authoring:protections', 'chapterId', { chapterId: 'chapters' })
add('read', 'zhuque:result', 'chapterId', { chapterId: 'chapters' })
add('write', 'references:import-document', 'filename base64 analyzeWith analysisPreset modelProfileId')
add('write', 'references:import-text', 'title text')
add('write', 'references:book-update', 'id revision title focus enabled priority sample_mode excerpts', { id: 'reference_novels' })
add('write', 'references:book-delete', 'id', { id: 'reference_novels' })
add('write', 'references:guide-save', 'mode text revision inputDigest sourceDigest analysisPreset mergeId discardMerge')
add('write', 'references:settings-save', 'revision preference conflictPolicy voiceBook voicePurpose')
add('write', 'references:style-save', 'revision expectedStyle disable')
add('write', 'references:trial-save', 'kind brief text feedback feedbackOnly guideDigest sourceDigest revision')
add('write', 'references:compare-vote', 'id verdict feedback', { id: 'reference_comparisons' })
add('write', 'references:analyze-imported', 'analyzeWith analysisPreset modelProfileId')
object('write', 'chapter:duplicate', 'chapters', 'chapterId')
object('write', 'chapter:delete', 'chapters', 'chapterId')
add('write', 'revision:create', 'chapterId content source', { chapterId: 'chapters' })
add('write', 'revision:restore', 'chapterId revisionId', { chapterId: 'chapters' })
object('write', 'planning:entity-delete', 'planning_entities')
object('write', 'planning:relationship-delete', 'character_relationships')
object('write', 'planning:arc-delete', 'story_arcs')
object('write', 'planning:arc-beat-delete', 'arc-beat')
object('write', 'knowledge:item-delete', 'knowledge_items')
project('write', 'knowledge:checks-refresh')
project('write', 'knowledge:sync')
project('write', 'context:rebuild')
add('write', 'zhuque:detect', 'chapterId', { chapterId: 'chapters' })
add('write', 'quality:human-review', 'reportId reviewerLabel scores notes', { reportId: 'quality_reports' })
add('write', 'prompts:template-bind', 'scopeType scopeId task templateId priority enabled')
add('write', 'prompts:addon-bind', 'scopeType scopeId addonId task priority enabled')
add('write', 'story-change:create', 'target proposedValue instruction scope')
add('write', 'story-change:selection', 'changeSetId itemIds selected', { changeSetId: 'story_change_sets' })
add('write', 'story-change:apply', 'changeSetId', { changeSetId: 'story_change_sets' })
object('write', 'story-change:revert', 'story_change_sets')
object('write', 'story-change:cancel', 'story_change_sets')
add('write', 'planning:candidate-resolve', 'candidateId decision', { candidateId: 'planning_candidates' })
add('write', 'knowledge:candidate-resolve', 'id status', { id: 'knowledge_candidates' })
add('write', 'knowledge:item-candidate-update', 'id title content itemStatus', { id: 'knowledge_item_candidates' })
add('write', 'knowledge:item-candidate-resolve', 'id status', { id: 'knowledge_item_candidates' })

export function bookContentCatalog() {
  return [...actions.values()].map(({ channel, kind, fields }) => ({ action: channel, kind, fields }))
}

export function resolveBookContent(api, input, kind) {
  const spec = actions.get(input.action)
  if (!spec || spec.kind !== kind) throw new Error('请通过 book.catalog 选择当前书允许的操作')
  const data = input.data ?? {}
  if (typeof data !== 'object' || Array.isArray(data)) throw new Error('data 需要 JSON 对象')
  for (const key of Object.keys(data)) if (!spec.fields.includes(key)) throw new Error('此操作不接受字段 ' + key)
  const projectId = input.projectId
  for (const [key, table] of Object.entries(spec.owned)) {
    if (table === 'arc-beat') api.ownedArcBeat(data[key], projectId)
    else api.owned(table, data[key], projectId)
  }
  if (data.chapterId && !spec.owned.chapterId) api.owned('chapters', data.chapterId, projectId)
  const payload = { ...data, projectId }
  return { channel: spec.channel, payload: spec.scalar ? payload[spec.scalar] : payload, chapterId: data.chapterId }
}
