import { CreativeInterfaceError, creativeDigest } from './creative-interface.js'

// Publish business operations explicitly. Internal Electron channels are never discovered at runtime.
const reads = `
projects:list creative:preferences authoring:samples authoring:protections workspace:chapter workspace:snapshot
references:load references:packet references:browse references:compare-read revisions:list
story-change:get story-change:list work-design:state work-design:prompt
agent:list agent:get agent:events approvals:get generation:list quality:list quality:get quality:blind-packet
chapter:finalize-get chapter:amendment-preview chapter:manual-preview benchmark:list benchmark:get
models:book-load models:book-options models:load codex:status zhuque:status zhuque:result reader:status reader:remote storage:status project:backup-data project:export-document`
const writes = `
project:create project:update project:archive project:restore project:delete project:export-file project:import-file project:restore-data project:import-document
creative:upgrade authoring:save-sample authoring:protect workspace:load workspace:catalog
references:import references:import-document references:import-text references:analyze-imported references:book-update references:book-delete references:settings-save
references:trial-save references:compare references:compare-stop references:compare-vote references:guide-save references:style-save
chapter:create chapter:update chapters:reorder chapter:duplicate chapter:delete revision:create revision:restore
planning:load planning:document-save planning:entity-create planning:entity-update planning:entities-reorder planning:entity-delete
planning:relationship-create planning:relationship-update planning:relationship-delete planning:arc-create planning:arc-update
planning:arc-delete planning:arc-beat-create planning:arc-beat-update planning:arc-beat-delete planning:candidate-create planning:candidate-resolve
story-change:create story-change:selection story-change:apply story-change:revert story-change:cancel
knowledge:load knowledge:sync knowledge:checks-refresh knowledge:item-create knowledge:item-update knowledge:items-reorder
knowledge:item-delete knowledge:check-resolve knowledge:candidate-create knowledge:candidate-resolve knowledge:item-candidate-update knowledge:item-candidate-resolve
context:load context:update context:rebuild prompts:load prompts:template-save prompts:template-bind prompts:style-save
prompts:addon-save prompts:addon-bind prompts:preview
models:book-save models:save models:delete models:route codex:settings-save codex:models
work-design:bind work-design:preview work-design:apply approvals:session-model-policy approvals:list approvals:resolve
agent:start agent:start-inline agent:continue-inline agent:finish-inline agent:pause agent:resume agent:cancel
agent:confirm-candidate agent:collaborative-review agent:reject-candidate agent:retry-step
chapter:finalize-start chapter:manual-confirm chapter:amendment-confirm chapter:finalize-confirm
generation:start generation:retry generation:cancel quality:preflight quality:review quality:repair quality:human-review
benchmark:start benchmark:pause benchmark:resume benchmark:cancel
zhuque:key-add zhuque:key-select zhuque:key-remove zhuque:detect zhuque:mark-manually-checked zhuque:export
reader:save reader:book-save reader:publish reader:access reader:account reader:unpublish storage:history-cleanup-save`
export const libraryOperations = new Map()
for (const [kind, names] of [['read', reads], ['write', writes]]) {
  for (const name of names.trim().split(/\s+/)) libraryOperations.set(name, kind)
}
const fail = (code, message) => { throw new CreativeInterfaceError(code, message) }

export function createLibraryInterface({ database, invoke, changed }) {
  // Keep durable operation receipts, never copies of administrator inputs, keys or books.
  database.exec(`CREATE TABLE IF NOT EXISTS library_operation_receipts (
    request_id TEXT PRIMARY KEY, operation TEXT NOT NULL, fingerprint TEXT NOT NULL, status TEXT NOT NULL
  )`)
  database.exec("UPDATE library_operation_receipts SET status='interrupted' WHERE status='running'")
  const receipt = id => database.prepare('SELECT request_id AS requestId, operation, status FROM library_operation_receipts WHERE request_id=?').get(id)
  return async function call({ operation, input, requestId, confirm }) {
    if (operation === 'catalog') return Object.fromEntries(libraryOperations)
    if (operation === 'receipt') return receipt(String(requestId || '')) || null
    const kind = libraryOperations.get(operation)
    if (!kind) fail('UNKNOWN_OPERATION', '全库接口未登记此操作')
    if (kind === 'read') return invoke(operation, input)
    if (confirm !== true || !/^[a-zA-Z0-9_-]{8,160}$/.test(requestId || '')) fail('CONFIRMATION_REQUIRED', '管理操作需要 confirm:true 和稳定的 requestId')
    const fingerprint = creativeDigest({ operation, input })
    const existing = database.prepare('SELECT fingerprint FROM library_operation_receipts WHERE request_id=?').get(requestId)
    if (existing) {
      if (existing.fingerprint !== fingerprint) fail('IDEMPOTENCY_CONFLICT', '此 requestId 已用于其他操作或参数')
      return { replay: true, receipt: receipt(requestId) }
    }
    database.prepare("INSERT INTO library_operation_receipts VALUES(?,?,?,'running')").run(requestId, operation, fingerprint)
    const finish = database.prepare('UPDATE library_operation_receipts SET status=? WHERE request_id=?')
    try {
      const result = await invoke(operation, input)
      finish.run('completed', requestId)
      changed?.({ operation, requestId, library: true, projectId: input?.projectId })
      return { receipt: receipt(requestId), result }
    } catch (error) {
      finish.run('failed', requestId)
      throw error
    }
  }
}
