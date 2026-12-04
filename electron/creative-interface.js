import { bookContentCatalog, resolveBookContent } from './book-content-operations.js'
import { createHash, randomUUID } from 'node:crypto'
import { isReferenceDraftTarget } from './inline-creative.js'
import { createCodexRepository } from './codex-repository.js'
import { createFinalizationRepository } from './chapter-finalization.js'
import { createZhuqueDetectionService } from './zhuque-detection.js'
import { decodeCreativeReceipt, encodeCreativeReceipt } from './creative-receipt.js'

export class CreativeInterfaceError extends Error {
  constructor(code, message, details = null) { super(message); this.code = code; this.details = details }
}
const fail = (code, message, details) => { throw new CreativeInterfaceError(code, message, details) }
const parse = value => JSON.parse(value || '{}')
const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value
export const creativeDigest = value => createHash('sha256').update(JSON.stringify(stable(value))).digest('hex')
const stamp = () => new Date().toISOString()
const terminal = new Set(['completed', 'cancelled', 'failed', 'stale'])
const chapterKinds = new Set(['chapter_field', 'planning_chapter_bundle', 'chapter_card', 'scene_plan', 'manuscript', 'manuscript_selection', 'chapter_state', 'continuity_audit', 'quality_review'])
const targetKinds = new Set([...chapterKinds, 'planning_document', 'planning_document_bundle', 'planning_entity', 'planning_entity_bundle'])
const planningEntityKinds = new Set(['character', 'world', 'volume'])
const knowledgeKinds = new Set(['fact', 'timeline', 'foreshadow'])
const directContentOperations = new Set([
  'project.update', 'chapter.update', 'chapters.reorder',
  'planning.document.save', 'planning.entity.update', 'planning.entities.reorder',
  'planning.relationship.update', 'planning.arc.update', 'planning.arc-beat.update',
  'knowledge.item.create', 'knowledge.item.update', 'knowledge.items.reorder', 'knowledge.check.resolve',
  'context.update', 'prompt.style.save', 'authoring.sample.save', 'authoring.protection.save',
])

// A short critical section per book covers both renderer and external mutations.
// Model turns run outside it; persisted runs keep their target occupied until settled.
export class CreativeMutationQueue {
  constructor() { this.tails = new Map() }
  async run(projectId, action) {
    if (!projectId) return action()
    const previous = this.tails.get(projectId) || Promise.resolve()
    let release
    const tail = new Promise(resolve => { release = resolve })
    this.tails.set(projectId, tail)
    await previous
    try { return await action() } finally {
      release()
      if (this.tails.get(projectId) === tail) this.tails.delete(projectId)
    }
  }
}

export class CreativeInterface {
  constructor({ database, invoke, snapshot, stageCandidate, queue = new CreativeMutationQueue(), buildId = '', onChange = () => {} }) {
    Object.assign(this, { db: database, invoke, snapshot, stageCandidate, queue, buildId, onChange })
    this.inflight = new Map()
    this.reader = createCodexRepository(database)
    this.finalizations = createFinalizationRepository(database)
    this.zhuque = createZhuqueDetectionService(database)
    // Extension tables are intentionally separate from the published story schema.
    // No existing row is migrated or rebound. The host backs up before first install.
    database.exec(`
      CREATE TABLE IF NOT EXISTS creative_clients (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, title TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL, revoked_at TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE IF NOT EXISTS creative_requests (
        id TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES creative_clients(id) ON DELETE CASCADE, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        request_key TEXT NOT NULL, operation TEXT NOT NULL, fingerprint TEXT NOT NULL, payload_json TEXT NOT NULL,
        status TEXT NOT NULL, result_json TEXT NOT NULL DEFAULT '{}', error_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(client_id, request_key)
      );
      CREATE INDEX IF NOT EXISTS creative_requests_project ON creative_requests(project_id, created_at);
    `)
    this.recover()
  }

  project(id) {
    const row = this.db.prepare("SELECT * FROM projects WHERE id=? AND project_type='user' AND archived_at=''").get(id)
    if (!row) fail('PROJECT_UNAVAILABLE', '绑定项目不存在或已归档')
    return row
  }

  bind({ clientId, projectId, expectedTitle, token }) {
    if (!/^[a-z0-9][a-z0-9_-]{2,79}$/.test(clientId || '') || !token || token.length < 32) fail('INVALID_BINDING', '客户端标识或凭据无效')
    const project = this.project(projectId)
    if (project.title !== expectedTitle) fail('IDENTITY_MISMATCH', '项目 ID 与核对书名不一致')
    const existing = this.db.prepare('SELECT * FROM creative_clients WHERE id=?').get(clientId)
    if (existing) {
      if (existing.project_id !== projectId || existing.token_hash !== creativeDigest(token) || existing.revoked_at) fail('BINDING_CONFLICT', '已有客户端绑定不可更换项目；请创建独立客户端')
      return this.publicBinding(existing)
    }
    this.db.prepare('INSERT INTO creative_clients(id,project_id,title,token_hash,created_at) VALUES(?,?,?,?,?)')
      .run(clientId, projectId, expectedTitle, creativeDigest(token), stamp())
    return this.publicBinding(this.db.prepare('SELECT * FROM creative_clients WHERE id=?').get(clientId))
  }

  publicBinding(row) { return { clientId: row.id, projectId: row.project_id, title: this.project(row.project_id).title, createdAt: row.created_at } }
  authenticate(token) {
    const client = this.db.prepare("SELECT * FROM creative_clients WHERE token_hash=? AND revoked_at=''").get(creativeDigest(String(token || '')))
    if (!client) fail('UNAUTHENTICATED', '客户端凭据无效')
    this.project(client.project_id)
    return client
  }

  owned(table, id, projectId) {
    const row = id && this.db.prepare(`SELECT * FROM ${table} WHERE id=? AND project_id=?`).get(id, projectId)
    if (!row) fail('PROJECT_MISMATCH', '对象不存在或不属于绑定项目')
    return row
  }

  ownedArcBeat(id, projectId) {
    const row = id && this.db.prepare(`SELECT b.* FROM story_arc_beats b JOIN story_arcs a ON a.id=b.arc_id WHERE b.id=? AND a.project_id=?`).get(id, projectId)
    if (!row) fail('PROJECT_MISMATCH', '对象不存在或不属于绑定项目')
    return row
  }

  validateScope(projectId, scopeType, scopeId) {
    if (scopeType === 'project' && scopeId === projectId) return
    if (scopeType === 'chapter') { this.owned('chapters', scopeId, projectId); return }
    if (scopeType === 'volume') {
      const row = this.owned('planning_entities', scopeId, projectId)
      if (row.kind === 'volume') return
    }
    fail('PROJECT_MISMATCH', '作用范围不属于绑定项目')
  }

  validate(client, operation, input = {}) {
    const projectId = client.project_id
    if (!input || typeof input !== 'object' || Array.isArray(input)) fail('INVALID_INPUT', '请求参数需要 JSON 对象')
    if (input.projectId && input.projectId !== projectId) fail('PROJECT_MISMATCH', '请求项目与客户端绑定不一致')
    this.project(projectId)
    if (input.chapterId) this.owned('chapters', input.chapterId, projectId)
    if (input.sourceChapterId) this.owned('chapters', input.sourceChapterId, projectId)
    if (input.runId) this.owned('agent_runs', input.runId, projectId)
    if (input.candidateId) {
      const row = this.owned('agent_candidates', input.candidateId, projectId)
      if (input.runId !== row.run_id) fail('PROJECT_MISMATCH', '候选不属于指定运行')
    }
    if (input.parentCandidateId) {
      const row = this.owned('agent_candidates', input.parentCandidateId, projectId)
      if (input.runId !== row.run_id) fail('PROJECT_MISMATCH', '父候选不属于指定运行')
    }
    if (input.stepId) {
      const step = this.db.prepare('SELECT * FROM agent_steps WHERE id=?').get(input.stepId)
      if (!step || step.run_id !== input.runId) fail('PROJECT_MISMATCH', '步骤不属于指定运行')
    }
    if (operation === 'approval.resolve') this.owned('bridge_action_requests', input.id, projectId)
    if (operation.startsWith('finalization.') && input.id) this.owned('chapter_finalizations', input.id, projectId)
    if (operation === 'planning.entity.create') {
      if (!planningEntityKinds.has(input.kind)) fail('INVALID_INPUT', '规划实体 kind 仅支持 character、world 或 volume')
      if (input.data !== undefined && (!input.data || typeof input.data !== 'object' || Array.isArray(input.data))) fail('INVALID_INPUT', '规划实体 data 需要 JSON 对象')
    }
    if (operation === 'planning.relationship.create') {
      const from = this.owned('planning_entities', input.fromCharacterId, projectId)
      const to = this.owned('planning_entities', input.toCharacterId, projectId)
      if (from.kind !== 'character' || to.kind !== 'character') fail('INVALID_INPUT', '人物关系的两个节点都需要是当前项目的人物卡')
    }
    if (operation === 'planning.arc-beat.create') {
      this.owned('story_arcs', input.arcId, projectId)
      if (input.volumeId) {
        const volume = this.owned('planning_entities', input.volumeId, projectId)
        if (volume.kind !== 'volume') fail('INVALID_INPUT', '情节节点的 volumeId 需要是当前项目的分卷卡')
      }
    }
    if (operation === 'project.update') {
      if (input.id && input.id !== projectId) fail('PROJECT_MISMATCH', '请求项目与客户端绑定不一致')
      if (!['title','genre','idea','style','default_execution_mode','agentProvider','target_word_count'].some(key => input[key] !== undefined)) fail('INVALID_INPUT', '项目更新没有可写字段')
    }
    if (operation === 'chapter.update') {
      this.owned('chapters', input.id, projectId)
      if (!['title','manuscript','card','scenePlan'].some(key => input[key] !== undefined)) fail('INVALID_INPUT', '章节更新没有可写内容')
      if (input.card !== undefined && (!input.card || typeof input.card !== 'object' || Array.isArray(input.card))) fail('INVALID_INPUT', '章节卡 card 需要 JSON 对象')
      if (input.scenePlan !== undefined && typeof input.scenePlan !== 'string' && (!input.scenePlan || typeof input.scenePlan !== 'object' || Array.isArray(input.scenePlan))) fail('INVALID_INPUT', '场景计划 scenePlan 需要文本或 JSON 对象')
    }
    if (operation === 'chapters.reorder') {
      if (!Array.isArray(input.chapterIds)) fail('INVALID_INPUT', 'chapterIds 需要数组')
      input.chapterIds.forEach(id => this.owned('chapters', id, projectId))
    }
    if (operation === 'planning.document.save') {
      if (!this.db.prepare('SELECT kind FROM planning_documents WHERE project_id=? AND kind=?').get(projectId, input.kind)) fail('PROJECT_MISMATCH', '规划文档不属于绑定项目')
      if (!input.content || typeof input.content !== 'object' || Array.isArray(input.content)) fail('INVALID_INPUT', '规划文档 content 需要 JSON 对象')
    }
    if (operation === 'planning.entity.update') {
      this.owned('planning_entities', input.id, projectId)
      if (input.data !== undefined && (!input.data || typeof input.data !== 'object' || Array.isArray(input.data))) fail('INVALID_INPUT', '规划实体 data 需要 JSON 对象')
    }
    if (operation === 'planning.entities.reorder') {
      if (!planningEntityKinds.has(input.kind) || !Array.isArray(input.entityIds)) fail('INVALID_INPUT', '规划实体排序需要有效 kind 和 entityIds')
      input.entityIds.forEach(id => {
        const row = this.owned('planning_entities', id, projectId)
        if (row.kind !== input.kind) fail('PROJECT_MISMATCH', '排序对象类型与当前规划列表不一致')
      })
    }
    if (operation === 'planning.relationship.update') {
      this.owned('character_relationships', input.id, projectId)
      for (const key of ['fromCharacterId', 'toCharacterId']) if (input[key]) {
        const row = this.owned('planning_entities', input[key], projectId)
        if (row.kind !== 'character') fail('INVALID_INPUT', '人物关系节点需要是当前项目的人物卡')
      }
    }
    if (operation === 'planning.arc.update') this.owned('story_arcs', input.id, projectId)
    if (operation === 'planning.arc-beat.update') {
      this.ownedArcBeat(input.id, projectId)
      if (input.volumeId) {
        const volume = this.owned('planning_entities', input.volumeId, projectId)
        if (volume.kind !== 'volume') fail('INVALID_INPUT', '情节节点的 volumeId 需要是当前项目的分卷卡')
      }
    }
    if (operation === 'knowledge.item.create') {
      if (!knowledgeKinds.has(input.kind)) fail('INVALID_INPUT', '知识条目 kind 仅支持 fact、timeline 或 foreshadow')
      if (input.content !== undefined && (!input.content || typeof input.content !== 'object' || Array.isArray(input.content))) fail('INVALID_INPUT', '知识条目 content 需要 JSON 对象')
    }
    if (operation === 'knowledge.item.update') {
      this.owned('knowledge_items', input.id, projectId)
      if (input.content !== undefined && (!input.content || typeof input.content !== 'object' || Array.isArray(input.content))) fail('INVALID_INPUT', '知识条目 content 需要 JSON 对象')
    }
    if (operation === 'knowledge.items.reorder') {
      if (!knowledgeKinds.has(input.kind) || !Array.isArray(input.itemIds)) fail('INVALID_INPUT', '知识条目排序需要有效 kind 和 itemIds')
      input.itemIds.forEach(id => {
        const row = this.owned('knowledge_items', id, projectId)
        if (row.kind !== input.kind) fail('PROJECT_MISMATCH', '排序对象类型与当前知识列表不一致')
      })
    }
    if (operation === 'knowledge.check.resolve') {
      const check = this.owned('continuity_checks', input.id, projectId)
      if (!String(input.expectedStatus || '')) fail('INVALID_INPUT', '处理连续性检查需要提交刚读取的 expectedStatus')
      if (check.status !== input.expectedStatus) fail('SOURCE_STALE', '连续性检查状态已变化，请重新读取后处理', { currentStatus:check.status })
    }
    if (operation === 'prompt.style.save') {
      this.validateScope(projectId, input.scopeType, input.scopeId)
      if (input.style !== undefined && (!input.style || typeof input.style !== 'object' || Array.isArray(input.style))) fail('INVALID_INPUT', '结构化文风 style 需要 JSON 对象')
    }
    if (operation === 'authoring.sample.save') {
      if (input.id) this.owned('author_style_samples', input.id, projectId)
      if (input.chapterId) this.owned('chapters', input.chapterId, projectId)
      if (input.candidateId) this.owned('agent_candidates', input.candidateId, projectId)
    }
    if (operation === 'authoring.protection.save') {
      if (input.id) this.owned('manuscript_protections', input.id, projectId)
      if (input.chapterId) this.owned('chapters', input.chapterId, projectId)
      if (input.candidateId) this.owned('agent_candidates', input.candidateId, projectId)
    }
    if (input.replaceFinalizationId) {
      const row = this.owned('chapter_finalizations', input.replaceFinalizationId, projectId)
      if (row.chapter_id !== input.chapterId) fail('PROJECT_MISMATCH', '被替换定稿不属于指定章节')
    }
    if (input.target) {
      const target = input.target
      if (!targetKinds.has(target.kind)) fail('UNSUPPORTED_TARGET', '外部创作支持已保存的章节、规划文档和人物/世界/分卷卡片')
      if (chapterKinds.has(target.kind)) {
        this.owned('chapters', target.targetId, projectId)
        if (input.chapterId && input.chapterId !== target.targetId) fail('PROJECT_MISMATCH', '章节与创作目标不一致')
      } else if (target.kind.startsWith('planning_entity')) this.owned('planning_entities', target.targetId, projectId)
      else if (!this.db.prepare('SELECT kind FROM planning_documents WHERE project_id=? AND kind=?').get(projectId, target.targetId)) fail('PROJECT_MISMATCH', '规划文档不属于绑定项目')
      if (target.sourceGenerationId) {
        const row = this.owned('generation_records', target.sourceGenerationId, projectId)
        if (row.chapter_id && row.chapter_id !== target.targetId) fail('PROJECT_MISMATCH', '来源记录不属于目标章节')
      }
      if (target.reportId) this.owned('quality_reports', target.reportId, projectId)
      if (target.scopeId) {
        if (target.scopeType === 'project' && target.scopeId !== projectId) fail('PROJECT_MISMATCH','目标范围不属于绑定项目')
        if (target.scopeType === 'chapter') this.owned('chapters',target.scopeId,projectId)
        if (target.scopeType === 'volume') this.owned('planning_entities',target.scopeId,projectId)
      }
    }
    return { ...input, projectId }
  }

  targetKey(input) {
    // Older desktop runs stored the open chapter alongside a book's reference draft.
    if (isReferenceDraftTarget(input.target)) return JSON.stringify(['reference', input.target.kind, input.target.targetId, input.target.fieldKey || ''])
    if (input.chapterId) return `chapter:${input.chapterId}`
    if (chapterKinds.has(input.target?.kind)) return `chapter:${input.target.targetId}`
    if (input.target) return `${input.target.kind.startsWith('planning_entity') ? 'entity' : 'document'}:${input.target.targetId}`
    return 'project'
  }

  directTarget(operation, input) {
    if (operation === 'chapter.update') return { chapterId: input.id }
    if (operation === 'planning.document.save') return { target: { kind:'planning_document', targetId:input.kind } }
    if (operation === 'planning.entity.update') return { target: { kind:'planning_entity', targetId:input.id } }
    if (operation === 'prompt.style.save' && input.scopeType === 'chapter') return { chapterId:input.scopeId }
    if (operation === 'prompt.style.save' && input.scopeType === 'volume') return { target:{ kind:'planning_entity', targetId:input.scopeId } }
    if (operation.startsWith('authoring.') && input.chapterId) return { chapterId:input.chapterId }
    return { projectId:input.projectId }
  }

  async assertFreshSource(projectId, input) {
    const current = await this.snapshot(projectId)
    if (!input.sourceDigest || input.sourceDigest !== current.sourceDigest) {
      fail('SOURCE_STALE', '项目内容已变化，请重新读取 snapshot 后再写入', { currentSourceDigest:current.sourceDigest })
    }
  }

  assertTargetAvailable(projectId, input, { exceptRunId = '', skipFinalization = false, focusReference = false } = {}) {
    const key = this.targetKey(input)
    const rows = this.db.prepare(`SELECT r.*, s.input_json FROM agent_runs r
      LEFT JOIN agent_steps s ON s.run_id=r.id AND s.position=1 WHERE r.project_id=?`).all(projectId)
    for (const row of rows) {
      if (row.id === exceptRunId || terminal.has(row.status)) continue
      const pending = this.db.prepare("SELECT 1 FROM agent_candidates WHERE run_id=? AND status='pending' LIMIT 1").get(row.id)
      if (row.status === 'waiting_confirmation' && row.workflow_id === 'inline-action' && !pending) continue
      const other = this.targetKey({ chapterId: row.chapter_id, target: parse(row.input_json).target })
      // The desktop repository focuses an existing inline run for the same draft.
      if (focusReference && other === key && isReferenceDraftTarget(input.target) && row.workflow_id === 'inline-action') continue
      if (other === key || other === 'project' || key === 'project') fail('TARGET_BUSY', '该创作目标已有运行，请读取并继续已有任务', { runId: row.id, status: row.status })
    }
    const finalization = input.chapterId || (chapterKinds.has(input.target?.kind) && input.target.targetId)
    if (finalization && !isReferenceDraftTarget(input.target) && !skipFinalization) {
      const row = this.db.prepare("SELECT id,status FROM chapter_finalizations WHERE project_id=? AND chapter_id=? AND status NOT IN ('completed','cancelled','stale','blocked') ORDER BY rowid DESC LIMIT 1").get(projectId, finalization)
      if (row) fail('TARGET_BUSY', '该章节有未结束的定稿，请先完成或取消定稿', { finalizationId: row.id, status: row.status })
    }
  }

  async call(token, { operation, input = {}, requestId = '' } = {}) {
    const client = this.authenticate(token)
    const normalized = this.validate(client, operation || '', input)
    if (READ_OPERATIONS.has(operation)) return this.read(client, operation, normalized)
    if (!WRITE_OPERATIONS.has(operation)) fail('UNKNOWN_OPERATION', '未开放的创作操作')
    if (!/^[a-zA-Z0-9_-]{8,160}$/.test(requestId)) fail('IDEMPOTENCY_REQUIRED', '写操作需要稳定的 requestId；重连时使用原值')
    const fingerprint = creativeDigest({ operation, input: normalized })
    const key = `${client.id}:${requestId}`
    const previous = this.db.prepare('SELECT * FROM creative_requests WHERE client_id=? AND request_key=?').get(client.id, requestId)
    if (previous) {
      if (previous.fingerprint !== fingerprint) fail('IDEMPOTENCY_CONFLICT', '同一个 requestId 已用于其他参数')
      if (this.inflight.has(key)) return this.inflight.get(key)
      return this.replay(previous)
    }
    // Upload bytes already have a fingerprint and are persisted by the reference library.
    const auditInput = operation === 'references.import' ? { ...normalized, base64: undefined }
      : (operation === 'book.edit' && ['references:import-document','references:import-text'].includes(input.action))
        ? { ...normalized, data: { ...input.data, base64: undefined, text: undefined } } : normalized
    const id = `creative-request-${randomUUID()}`
    this.db.prepare(`INSERT INTO creative_requests(id,client_id,project_id,request_key,operation,fingerprint,payload_json,status,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,'processing',?,?)`).run(id, client.id, client.project_id, requestId, operation, fingerprint, JSON.stringify(auditInput), stamp(), stamp())
    const pending = this.queue.run(client.project_id, async () => {
      try {
        const payload = this.validate(client, operation, normalized)
        const result = await this.write(operation, payload, id)
        const storedResult = await encodeCreativeReceipt(result)
        this.db.prepare("UPDATE creative_requests SET status='completed',result_json=?,updated_at=? WHERE id=?").run(storedResult, stamp(), id)
        this.onChange({ projectId: client.project_id, operation, requestId })
        return result
      } catch (error) {
        const info = { code: error.code || 'OPERATION_FAILED', message: error.message, details: error.details || null }
        this.db.prepare("UPDATE creative_requests SET status='failed',error_json=?,updated_at=? WHERE id=?").run(JSON.stringify(info), stamp(), id)
        throw new CreativeInterfaceError(info.code, info.message, info.details)
      }
    }).finally(() => this.inflight.delete(key))
    this.inflight.set(key, pending)
    return pending
  }

  replay(row) {
    if (row.status === 'completed') return decodeCreativeReceipt(row.result_json)
    const error = parse(row.error_json)
    fail(error.code || 'REQUEST_INTERRUPTED', error.message || '应用已重启，请读取请求记录与原运行后显式恢复；该请求不会重新执行', error.details || { requestId: row.request_key })
  }

  async read(client, operation, input) {
    const projectId = client.project_id
    if (operation === 'book.catalog') return { reads: [...READ_OPERATIONS], writes: [...WRITE_OPERATIONS], content: bookContentCatalog() }
    if (operation === 'book.read') {
      const { channel, payload } = resolveBookContent(this, input, 'read')
      return this.invoke(channel, payload)
    }
    if (operation === 'identity') return { ...this.publicBinding(client), buildId: this.buildId }
    if (operation === 'snapshot') return this.snapshot(projectId)
    if (operation === 'request.get') {
      const row = this.db.prepare('SELECT * FROM creative_requests WHERE client_id=? AND request_key=?').get(client.id, input.requestId)
      if (!row) fail('NOT_FOUND', '请求记录不存在')
      return { requestId: row.request_key, operation: row.operation, status: row.status, result: decodeCreativeReceipt(row.result_json), error: parse(row.error_json) }
    }
    if (operation === 'chapter.get') return this.owned('chapters', input.chapterId, projectId)
    if (operation === 'zhuque.get' || operation === 'zhuque.status') {
      if (!input.chapterId) fail('INVALID_INPUT', '请指定章节')
      this.owned('chapters', input.chapterId, projectId)
      const target = { projectId, chapterId: input.chapterId }
      return operation === 'zhuque.status' ? this.zhuque.getStatus(target) : this.zhuque.getResult(target)
    }
    if (operation === 'revisions.list') { this.owned('chapters', input.chapterId, projectId); return this.invoke('revisions:list', input.chapterId) }
    if (operation === 'run.get') { this.owned('agent_runs', input.runId, projectId); return this.reader.getRun(input.runId) }
    if (operation === 'run.events') {
      this.owned('agent_runs', input.runId, projectId)
      return this.invoke('agent:events', { agentRunId: input.runId, after: Number(input.afterSequence || 0), limit: Math.min(200, Number(input.limit) || 100) })
    }
    if (operation === 'runs.list') return this.invoke('agent:list', { projectId, limit: 100 })
    if (operation === 'approvals.list') return this.reader.listApprovals({ projectId, status:input.status || 'pending', readOnly:true })
    if (operation === 'finalization.get') {
      if (!input.id && !input.chapterId) fail('INVALID_INPUT', '请指定定稿记录或章节')
      return input.id ? this.finalizations.get(input.id) : this.finalizations.latest(input.chapterId)
    }
    if (operation === 'finalization.correction-preview') {
      this.owned('chapters', input.chapterId, projectId)
      return this.invoke('chapter:amendment-preview', input)
    }
    if (operation === 'finalization.manual-preview') {
      this.owned('chapters', input.chapterId, projectId)
      return this.invoke('chapter:manual-preview', input)
    }
  }

  async write(operation, input, journalId) {
    const projectId = input.projectId
    if (['run.start', 'run.start-inline', 'candidate.propose'].includes(operation)) this.assertTargetAvailable(projectId, input)
    if (['run.continue','run.resume','run.retry'].includes(operation)) {
      const run=this.owned('agent_runs',input.runId,projectId)
      const step=this.db.prepare('SELECT input_json FROM agent_steps WHERE run_id=? ORDER BY position LIMIT 1').get(run.id)
      this.assertTargetAvailable(projectId,{chapterId:run.chapter_id,target:parse(step?.input_json).target}, { exceptRunId: run.id, skipFinalization: Boolean(parse(run.model_routes_json).finalizationId) })
    }
    const call = (channel, value) => this.invoke(channel, value)
    if (operation === 'zhuque.mark-manually-checked') {
      confirmed(input)
      if (!input.chapterId) fail('INVALID_INPUT', '请指定章节')
      return this.zhuque.markManuallyChecked(pick(input, ['projectId', 'chapterId', 'expectedDigest']))
    }
    if (operation === 'references.import' || operation === 'zhuque.detect') {
      confirmed(input)
      if (operation === 'references.import') return call('references:import-document', pick(input, ['projectId','filename','base64','analyzeWith','analysisPreset','modelProfileId']))
      this.owned('chapters', input.chapterId, projectId)
      return call('zhuque:detect', { projectId, chapterId: input.chapterId })
    }
    if (operation === 'book.edit') {
      confirmed(input)
      const { channel, payload, chapterId } = resolveBookContent(this, input, 'write')
      this.assertTargetAvailable(projectId, { chapterId })
      await this.assertFreshSource(projectId, input)
      return call(channel, payload)
    }
    if (directContentOperations.has(operation)) {
      confirmed(input)
      this.assertTargetAvailable(projectId, this.directTarget(operation, input))
      await this.assertFreshSource(projectId, input)
      if (operation === 'project.update') {
        const result = await call('project:update', { id:projectId, ...pick(input, ['title','genre','idea','style','default_execution_mode','agentProvider','target_word_count']) })
        if (input.title !== undefined) this.db.prepare('UPDATE creative_clients SET title=? WHERE project_id=?').run(result.title, projectId)
        return result
      }
      if (operation === 'chapter.update') return call('chapter:update', pick(input, ['id','title','manuscript','expectedManuscript','card','scenePlan']))
      if (operation === 'chapters.reorder') return call('chapters:reorder', { projectId, chapterIds:input.chapterIds })
      if (operation === 'planning.document.save') return call('planning:document-save', { projectId, ...pick(input, ['kind','content']) })
      if (operation === 'planning.entity.update') return call('planning:entity-update', pick(input, ['id','title','data']))
      if (operation === 'planning.entities.reorder') return call('planning:entities-reorder', { projectId, ...pick(input, ['kind','entityIds']) })
      if (operation === 'planning.relationship.update') return call('planning:relationship-update', pick(input, ['id','fromCharacterId','toCharacterId','label','surface','tension','direction','trend','status']))
      if (operation === 'planning.arc.update') return call('planning:arc-update', pick(input, ['id','title','category','premise','destination','status','colorKey']))
      if (operation === 'planning.arc-beat.update') return call('planning:arc-beat-update', pick(input, ['id','volumeId','chapterId','label','changeText']))
      if (operation === 'knowledge.item.create') return call('knowledge:item-create', { projectId, ...pick(input, ['kind','title','content','status']) })
      if (operation === 'knowledge.item.update') return call('knowledge:item-update', pick(input, ['id','title','content','status','effectiveFromChapter','effectiveToChapter','knowledgeScope']))
      if (operation === 'knowledge.items.reorder') return call('knowledge:items-reorder', { projectId, ...pick(input, ['kind','itemIds']) })
      if (operation === 'knowledge.check.resolve') return call('knowledge:check-resolve', pick(input, ['id','status']))
      if (operation === 'context.update') return call('context:update', { projectId, ...pick(input, ['maxContextChars','contextBudgetUnlimited','recentChapterCount','relevantChapterCount','knowledgeLimit','chapterSummaryChars']) })
      if (operation === 'prompt.style.save') return call('prompts:style-save', { projectId, ...pick(input, ['scopeType','scopeId','text','style']) })
      if (operation === 'authoring.sample.save') return call('authoring:save-sample', { projectId, ...pick(input, ['id','chapterId','candidateId','text','reason','active','action']), ...(input.manuscriptDigest ? { sourceDigest:input.manuscriptDigest } : {}) })
      if (operation === 'authoring.protection.save') return call('authoring:protect', { projectId, ...pick(input, ['id','chapterId','candidateId','from','to','action']), ...(input.manuscriptDigest ? { sourceDigest:input.manuscriptDigest } : {}) })
    }
    if (operation === 'run.start' || operation === 'run.start-inline') {
      // External callers never choose connection identifiers or overwrite frozen routes.
      const payload = pick(input, ['projectId','chapterId','workflowId','task','intent','sourceMode','target','instruction','targetLength','executionMode','modelProfileId','reviewerProfileId','agentProvider','codexModel','codexReasoningEffort','codexFastMode','antigravityModel','antigravityReasoningEffort','freshStart'])
      if (payload.agentProvider !== undefined && !['codex','antigravity','claude','grok','qoder'].includes(payload.agentProvider)) fail('INVALID_INPUT', '请选择已支持的创作 Agent')
      return call(operation === 'run.start' ? 'agent:start' : 'agent:start-inline', { ...payload, _creativeRequestId: journalId, executionMode: payload.executionMode || this.project(projectId).default_execution_mode })
    }
    if (operation === 'candidate.propose') {
      const current = await this.snapshot(projectId)
      if (!input.sourceDigest || current.sourceDigest !== input.sourceDigest) fail('SOURCE_STALE', '项目来源已变化，请重新读取后提交候选')
      return this.stageCandidate({ ...pick(input, ['projectId','chapterId','task','intent','target','instruction','payload','sourceDigest']), journalId, verifySource: async () => {
        if ((await this.snapshot(projectId)).sourceDigest !== input.sourceDigest) fail('SOURCE_STALE', '候选准备期间项目来源已变化')
      } })
    }
    if (operation === 'chapter.create') {
      confirmed(input)
      const chapter = await call('chapter:create', pick(input, ['projectId','title','sourceChapterId','mode']))
      return chapter
    }
    if (operation === 'planning.entity.create') {
      confirmed(input)
      return call('planning:entity-create', pick(input, ['projectId','kind','title','data']))
    }
    if (operation === 'planning.relationship.create') {
      confirmed(input)
      return call('planning:relationship-create', pick(input, ['projectId','fromCharacterId','toCharacterId','label','surface','tension','direction','trend','status']))
    }
    if (operation === 'planning.arc.create') {
      confirmed(input)
      return call('planning:arc-create', pick(input, ['projectId','title','category','premise','destination','status','colorKey']))
    }
    if (operation === 'planning.arc-beat.create') {
      confirmed(input)
      return call('planning:arc-beat-create', pick(input, ['arcId','volumeId','chapterId','label','changeText']))
    }
    if (operation === 'candidate.resolve') {
      confirmed(input)
      const run = this.owned('agent_runs', input.runId, projectId)
      if (parse(run.model_routes_json).finalizationId) fail('FINALIZATION_REQUIRED', '定稿子运行的候选请通过定稿确认流程处理')
      if (typeof input.accept !== 'boolean') fail('INVALID_INPUT', '请明确接受或放弃候选')
      return call(input.accept ? 'agent:confirm-candidate' : 'agent:reject-candidate', pick(input, ['runId','candidateId','reason','editedPayload','applyOptions']))
    }
    if (operation === 'run.continue') return call('agent:continue-inline', pick(input, ['runId','instruction','parentCandidateId','mode','legacyRuleChoice','scope']))
    if (operation === 'run.retry') return call('agent:retry-step', pick(input, ['runId','stepId','legacyRuleChoice']))
    if (operation === 'run.resume') return call('agent:resume', pick(input, ['runId','legacyRuleChoice']))
    if (['run.pause', 'run.cancel', 'run.finish'].includes(operation)) return call(({ 'run.pause':'agent:pause','run.cancel':'agent:cancel','run.finish':'agent:finish-inline' })[operation], input.runId)
    if (operation === 'approval.resolve') { confirmed(input); if (typeof input.approved !== 'boolean') fail('INVALID_INPUT', '请明确本次审批决定'); return call('approvals:resolve', pick(input, ['id','approved','note','reason'])) }
    if (operation === 'finalization.start') {
      this.owned('chapters', input.chapterId, projectId)
      const existing=this.db.prepare("SELECT id FROM chapter_finalizations WHERE project_id=? AND chapter_id=? AND status NOT IN ('completed','cancelled','stale','blocked') ORDER BY rowid DESC LIMIT 1").get(projectId,input.chapterId)
      if (existing) return call('chapter:finalize-get',{id:existing.id})
      this.assertTargetAvailable(projectId,input,{ skipFinalization: true })
      return call('chapter:finalize-start', { ...pick(input, ['projectId','chapterId','targetLength','reviewer']), _creativeRequestId:journalId, deferReview: true })
    }
    if (operation === 'finalization.act') {
      if (['accept-state', 'accept-review', 'correct-state'].includes(input.action)) confirmed(input)
      return call('chapter:finalize-confirm', pick(input, ['id','action','sourceDigest','stateDigest','corrections','reason']))
    }
    if (operation === 'finalization.correct') {
      confirmed(input)
      this.owned('chapters', input.chapterId, projectId)
      this.assertTargetAvailable(projectId, input)
      return call('chapter:amendment-confirm', { ...pick(input, ['projectId','chapterId','baseFinalizationId','sourceDigest','stateDigest','previewDigest','meaningUnchanged','confirm','reason','corrections']), requestId: journalId })
    }
    if (operation === 'finalization.manual') {
      if (input.confirm !== true || input.skipReview !== true || input.skipHandoff !== true) fail('CONFIRMATION_REQUIRED', '请明确选择人工直接定稿，并跳过本次审稿和交接')
      this.owned('chapters', input.chapterId, projectId)
      this.assertTargetAvailable(projectId, input)
      return call('chapter:manual-confirm', { ...pick(input, ['projectId','chapterId','sourceDigest','previewDigest','confirm','skipReview','skipHandoff','reason']), requestId: journalId })
    }
    fail('UNKNOWN_OPERATION', '未开放的创作操作')
  }

  recover() {
    // Never replay an indeterminate write after a process crash. Preserve original runs.
    for (const row of this.db.prepare("SELECT * FROM creative_requests WHERE status='processing'").all()) {
      const run = this.db.prepare("SELECT id FROM agent_runs WHERE project_id=? AND json_extract(model_routes_json,'$.creativeRequestId')=? ORDER BY rowid DESC LIMIT 1").get(row.project_id, row.id)
      const finalization=this.db.prepare("SELECT id FROM chapter_finalizations WHERE project_id=? AND json_extract(checks_json,'$.creativeRequestId')=? ORDER BY rowid DESC LIMIT 1").get(row.project_id,row.id)
      const details = { requestId: row.request_key, ...(run ? { runId: run.id } : {}), ...(finalization ? {finalizationId:finalization.id} : {}), instruction: '读取当前状态；有运行时使用原 runId 显式恢复，正式写入先核对结果。' }
      this.db.prepare("UPDATE creative_requests SET status='interrupted',error_json=?,updated_at=? WHERE id=?")
        .run(JSON.stringify({ code:'REQUEST_INTERRUPTED', message:'应用重启中断了回执；已保留结果线索，不会重复执行请求', details }), stamp(), row.id)
    }
    const runs = this.db.prepare(`SELECT * FROM agent_runs WHERE json_extract(model_routes_json,'$.creativeRequestId') IS NOT NULL AND status IN ('running','pending','waiting_approval')`).all()
    for (const run of runs) {
      const step=this.db.prepare("SELECT id FROM agent_steps WHERE run_id=? AND status IN ('running','waiting_approval','pending') ORDER BY CASE WHEN status='pending' THEN 1 ELSE 0 END,position LIMIT 1").get(run.id)
      if (step) this.db.prepare("UPDATE agent_steps SET status='interrupted',error='应用已重启，请显式重试原步骤',interrupted_at=? WHERE id=?").run(stamp(),step.id)
      this.db.prepare("UPDATE agent_runs SET status='paused',error='应用已重启，请显式恢复原任务' WHERE id=?").run(run.id)
      this.db.prepare("UPDATE bridge_action_requests SET status='expired',resolved_at=? WHERE agent_run_id=? AND status='pending'").run(stamp(), run.id)
    }
    this.db.prepare("UPDATE chapter_finalizations SET status='failed',error='应用已重启，请读取原定稿并显式恢复',updated_at=? WHERE json_extract(checks_json,'$.creativeRequestId') IS NOT NULL AND status IN ('checking','reviewing','extracting')").run(stamp())
  }
}

const pick = (value, keys) => Object.fromEntries(keys.filter(key => value[key] !== undefined).map(key => [key, value[key]]))
function confirmed(input) { if (input.confirm !== true || !String(input.reason || input.note || '').trim()) fail('CONFIRMATION_REQUIRED', '正式决定需要 confirm:true 和作者确认说明 reason 或 note') }
export const READ_OPERATIONS = new Set(['book.catalog','book.read','identity','snapshot','request.get','chapter.get','zhuque.get','zhuque.status','revisions.list','runs.list','run.get','run.events','approvals.list','finalization.get','finalization.correction-preview','finalization.manual-preview'])
export const WRITE_OPERATIONS = new Set(['references.import','zhuque.detect','zhuque.mark-manually-checked','book.edit','run.start','run.start-inline','run.continue','run.pause','run.cancel','run.resume','run.retry','run.finish','candidate.propose','candidate.resolve','approval.resolve','chapter.create','project.update','chapter.update','chapters.reorder','planning.document.save','planning.entity.create','planning.entity.update','planning.entities.reorder','planning.relationship.create','planning.relationship.update','planning.arc.create','planning.arc.update','planning.arc-beat.create','planning.arc-beat.update','knowledge.item.create','knowledge.item.update','knowledge.items.reorder','knowledge.check.resolve','context.update','prompt.style.save','authoring.sample.save','authoring.protection.save','finalization.start','finalization.act','finalization.correct','finalization.manual'])
