import { isReferenceDraftTarget } from './inline-creative.js'
import { validateChapterCard, validateScenePlan } from './creative-quality.js'
import { CodexCancelledError } from './codex-agent-gateway.js'
import { cleanPlanningFieldText } from './generated-text.js'
import { analyzeProseFingerprints, checkManuscript, estimateHumanAuthorship, HUMAN_AUTHORSHIP_TARGET, manuscriptCharacterCount } from './manuscript-checks.js'
import { applyTextPatches, assertProtectedText } from './manuscript-patches.js'
import { polishManuscriptToHumanTarget, WHOLE_POLISH_SCHEMA } from './prose-polish.js'
import { normalizePlanningChapterBundleCandidate, normalizePlanningDocumentBundleCandidate, normalizePlanningEntityBundleCandidate } from './planning-bundle.js'
import { COLLABORATIVE_WORKFLOW_ID, collaborativeExecution, collaborativeRepairInput, reviewedIssues } from './collaborative-writing.js'

function firstFailed(checks = []) {
  return checks.find((check) => check.critical && !check.passed) || checks.find((check) => !check.passed)
}

function normalizedTargetLength(value) {
  const target = Number(value)
  return Number.isFinite(target) && target > 0 ? Math.round(target) : 0
}

export { manuscriptCharacterCount }

export function manuscriptLengthRange(targetLength) {
  const target = normalizedTargetLength(targetLength)
  return target ? {
    target,
    minimum: Math.floor(target * 0.9),
    maximum: Math.ceil(target * 1.2),
  } : null
}

function codexPromptSettings(run, step, mirror, prepared) {
  return {
    isolatedScene: Boolean(prepared.isolatedScene || prepared.prosePolish),
    mirrorRoot: mirror.root,
    workspaceRoot: mirror.workspaceRoot || mirror.root,
    projectId: run.projectId,
    stepLabel: step.key,
    displayTitle: prepared.displayTitle || '',
    agentProvider: prepared.agentProvider || run.modelRoutes?.agentProvider || 'codex',
    collaborativeStage: run.modelRoutes?.activeStage || '',
    model: prepared.model || '',
    reasoningEffort: prepared.reasoningEffort || '',
    fastMode: Boolean(prepared.fastMode),
    authMethod: prepared.authMethod || '',
  }
}

function candidatePayload(task, result, { fieldLabel = '', candidateType = '', target = null } = {}) {
  if (candidateType === 'planning_document_bundle') return normalizePlanningDocumentBundleCandidate(result, target || {})
  if (candidateType === 'planning_entity_bundle') return normalizePlanningEntityBundleCandidate(result, target || {})
  if (candidateType === 'planning_chapter_bundle') return normalizePlanningChapterBundleCandidate(result, target || {})
  const structured = result?.structuredOutput
  if (task === 'chapter_card') return result?.card || structured?.card || structured
  if (task === 'scene_plan') return result?.scenePlan || structured?.scenePlan || structured
  if (task === 'chapter') return { manuscript: result?.manuscript || structured?.manuscript || result?.content || result?.text || '' }
  if (task === 'chapter_state_extract') return result?.stateSnapshot || structured?.stateSnapshot || structured
  if (task === 'quality_review') return result?.review || structured?.review || structured
  if (task === 'planning_field') {
    const payload = structured && typeof structured === 'object' && !Array.isArray(structured)
      ? { ...structured }
      : { text: result?.text || result?.content || '' }
    return { ...payload, text: cleanPlanningFieldText(payload.text, { fieldLabel }) }
  }
  if (task === 'rewrite') return structured || { text: result?.text || result?.content || '' }
  if (task === 'continuity_audit') return result?.audit || structured?.audit || structured
  if (task === 'story_change') return result?.changeSet || structured?.changeSet || structured
  return structured || result
}

function foundationBundlePayload(result = {}) {
  if (result?.structuredOutput && typeof result.structuredOutput === 'object') return result.structuredOutput
  if (result?.foundation && result?.mainCharacter && result?.world && result?.outline) return result
  const text = String(result?.text || result?.content || '').trim()
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  try { return JSON.parse(fenced ? fenced[1].trim() : text) } catch {
    throw Object.assign(new Error('故事基础候选不是有效 JSON'), { name: 'StructuredOutputError' })
  }
}

function validateFoundationBundle(payload) {
  const required = [
    ['foundation', ['premise', 'storyPromise', 'coreConflict']],
    ['mainCharacter', ['title', 'role', 'identity', 'desire', 'need', 'fear']],
    ['world', ['hardRules', 'costs']],
    ['outline', ['logline', 'opening', 'incitingIncident', 'climax', 'ending']],
  ]
  for (const [section, fields] of required) {
    if (!payload?.[section] || typeof payload[section] !== 'object' || Array.isArray(payload[section])) {
      throw Object.assign(new Error(`故事基础候选缺少 ${section}`), { name: 'StructuredOutputError' })
    }
    const missing = fields.filter((field) => !String(payload[section][field] || '').trim())
    if (missing.length) throw Object.assign(new Error(`${section} 缺少字段：${missing.join('、')}`), { name: 'StructuredOutputError' })
  }
  return payload
}

function validateCandidate(task, payload, { targetLength = 0, candidateType = '' } = {}) {
  if (task === 'chapter_card') {
    const failure = firstFailed(validateChapterCard(payload || {}))
    if (failure) throw Object.assign(new Error(failure.detail || failure.label), { name: 'StructuredOutputError' })
  }
  if (task === 'scene_plan') {
    const failure = firstFailed(validateScenePlan(payload || {}))
    if (failure) throw Object.assign(new Error(failure.detail || failure.label), { name: 'StructuredOutputError' })
  }
  if (task === 'chapter' && !String(payload?.manuscript || '').trim()) {
    throw Object.assign(new Error('正文候选为空'), { name: 'StructuredOutputError' })
  }
  if (['chapter_state_extract', 'quality_review'].includes(task) && (!payload || typeof payload !== 'object' || Array.isArray(payload))) {
    throw Object.assign(new Error('结构化候选不是 JSON 对象'), { name: 'StructuredOutputError' })
  }
  if (task === 'continuity_audit' && (!payload || typeof payload !== 'object' || Array.isArray(payload))) {
    throw Object.assign(new Error('连续性审计候选不是 JSON 对象'), { name: 'StructuredOutputError' })
  }
  if (task === 'story_change') {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) || !String(payload.summary || '').trim() || !Array.isArray(payload.items) || !payload.items.length) {
      throw Object.assign(new Error('设定联动候选缺少 summary 或 items'), { name: 'StructuredOutputError' })
    }
    for (const item of payload.items) {
      if (!String(item?.targetKey || '').trim() || !Object.hasOwn(item || {}, 'after') || !['required', 'suggested', 'review'].includes(item?.impactLevel)) {
        throw Object.assign(new Error('设定联动候选项目缺少目标、修改后内容或影响级别'), { name: 'StructuredOutputError' })
      }
    }
  }
  if (['planning_field', 'rewrite'].includes(task) && !['planning_document_bundle', 'planning_entity_bundle', 'planning_chapter_bundle'].includes(candidateType) && !String(payload?.text || '').trim()) {
    throw Object.assign(new Error('文本候选为空'), { name: 'StructuredOutputError' })
  }
  return payload
}

const CHAPTER_CARD_EDITABLE_FIELDS = Object.freeze([
  'goal', 'protagonistGoal', 'resistance', 'turningPoint', 'payoff', 'cost', 'ending',
])

function boundedAuthorText(value, limit = 20000) {
  return String(value ?? '').trim().slice(0, limit)
}

function normalizeChapterCardAuthorEdit(payload, originalPayload = {}) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('章节卡手动修改内容不是有效对象')
  }
  const normalized = {}
  if (['semantic', 'exact'].includes(payload.boundaryMode ?? originalPayload?.boundaryMode)) normalized.boundaryMode = payload.boundaryMode ?? originalPayload.boundaryMode
  for (const field of CHAPTER_CARD_EDITABLE_FIELDS) normalized[field] = boundedAuthorText(payload[field])
  normalized.requiredScenes = Array.isArray(payload.requiredScenes)
    ? payload.requiredScenes.slice(0, 20).map((scene) => ({
      id: boundedAuthorText(scene?.id, 120),
      title: boundedAuthorText(scene?.title, 500),
      goal: boundedAuthorText(scene?.goal),
      result: boundedAuthorText(scene?.result),
    }))
    : []
  const volumeId = boundedAuthorText(payload.volumeId ?? originalPayload?.volumeId, 200)
  if (volumeId) normalized.volumeId = volumeId
  const targetLength = Number(payload.targetLength ?? originalPayload?.targetLength)
  if (Number.isFinite(targetLength) && targetLength > 0) normalized.targetLength = Math.max(1, Math.min(12000, Math.round(targetLength)))
  const boundaryCondition = boundedAuthorText(payload.boundaryCondition ?? originalPayload?.boundaryCondition, 2000)
  if (boundaryCondition) normalized.boundaryCondition = boundaryCondition
  for (const listField of ['forbiddenActions', 'itemUsageBudget']) {
    const source = payload[listField] ?? originalPayload?.[listField]
    if (Array.isArray(source)) {
      const cleaned = source.map((item) => boundedAuthorText(item, 500)).filter(Boolean).slice(0, 20)
      if (cleaned.length) normalized[listField] = cleaned
    } else if (typeof source === 'string' && source.trim()) {
      normalized[listField] = [boundedAuthorText(source, 500)]
    }
  }
  return validateCandidate('chapter_card', normalized)
}

export class AgentRuntime {
  constructor({
    repository,
    codexGateway,
    createMirror,
    refreshMirror,
    prepareCodexPrompt,
    completeCodexGeneration = async () => {},
    persistQualityReview = async () => '',
    runIndependentReview = null,
    runAppModel,
    runPreflight,
    applyCandidate,
    currentSourceDigest,
    onEvent = () => {},
    onCandidateCreated = async () => {},
  }) {
    this.repository = repository
    this.codexGateway = codexGateway
    this.createMirror = createMirror
    this.refreshMirror = refreshMirror || createMirror
    this.prepareCodexPrompt = prepareCodexPrompt
    this.completeCodexGeneration = completeCodexGeneration
    this.persistQualityReview = persistQualityReview
    this.runIndependentReview = runIndependentReview
    this.runAppModel = runAppModel
    this.runPreflight = runPreflight
    this.applyCandidate = applyCandidate
    this.currentSourceDigest = currentSourceDigest
    this.onEvent = onEvent
    this.onCandidateCreated = onCandidateCreated
    this.active = new Map()
    this.controllers = new Map()
  }

  async start(input, eventContext = null) {
    const run = this.repository.createRun(input)
    return this._startRun(run, eventContext)
  }

  async startInline(input, eventContext = null) {
    const run = this.repository.createInlineRun(input)
    if (run.focusedExisting) return run
    return this._startRun(run, eventContext)
  }

  async stageExternalCandidate(input) {
    // External authors submit a candidate without starting another model turn.
    // Use the same frozen run, validation, source checks and acceptance path.
    await input.verifySource()
    const run = this.repository.createInlineRun({ ...input, executionMode:'codex', freshStart:true,
      modelRoutes:{ ...input.modelRoutes,creativeRequestId:input.journalId, externalAuthor:true } })
    const step = run.steps[0]
    try {
      const sourceDigest = await this.currentSourceDigest(run)
      const payload = validateCandidate(step.task, candidatePayload(step.task,{ structuredOutput:input.payload },{
        candidateType:step.candidateType,target:step.input.target,fieldLabel:step.input.target.fieldLabel,
      }),{ candidateType:step.candidateType })
      await input.verifySource()
      const candidate = this.repository.createCandidate({ runId:run.id,stepId:step.id,projectId:run.projectId,chapterId:run.chapterId,
        artifactType:step.candidateType,sourceDigest,payload,evidence:{ executionBackend:'external_author',externalSourceDigest:input.sourceDigest } })
      this.repository.updateStep(step.id,{ status:'completed',output:{ candidateId:candidate.id },completedAt:new Date().toISOString() })
      this.repository.updateRun(run.id,{ status:'waiting_confirmation',currentStepId:step.id,actualBackend:'external_author' })
      this._emit(run.id,'candidate_created',{ candidate,stepId:step.id })
      return this.repository.getRun(run.id)
    } catch(error) {
      this.repository.updateRun(run.id,{ status:'failed',error:error.message })
      throw error
    }
  }

  async continueInline(input, eventContext = null) {
    this._approveLegacy(input.runId, input.legacyRuleChoice)
    const run = this.repository.appendInlineRevision(input)
    this.repository.updateRun(run.id, { connectionReleasedAt: '' })
    const mirror = await this.refreshMirror(run)
    this._emit(run.id, 'inline_revision_started', {
      stepId: run.currentStepId,
      parentCandidateId: input.parentCandidateId || '',
      instruction: String(input.instruction || '').slice(0, 2000),
    })
    void this.advance(run.id, eventContext, mirror).catch((error) => this._failRun(run.id, error))
    return this.repository.getRun(run.id)
  }

  async _startRun(run, eventContext = null) {
    let mirror = null
    if (run.executionMode === 'codex') mirror = await this.createMirror(run)
    this._emit(run.id, 'run_started', { run, mirror: mirror ? { root: mirror.root, sourceDigest: mirror.sourceDigest } : null })
    void this.advance(run.id, eventContext, mirror).catch((error) => this._failRun(run.id, error))
    return this.repository.getRun(run.id)
  }

  async advance(runId, eventContext = null, knownMirror = null) {
    if (this.active.has(runId)) return this.active.get(runId)
    const operation = this._advance(runId, eventContext, knownMirror).finally(() => this.active.delete(runId))
    this.active.set(runId, operation)
    return operation
  }

  async _advance(runId, eventContext, knownMirror) {
    let run = this.repository.getRun(runId)
    if (!run) throw new Error('AgentRun 不存在')
    if (['cancelled', 'completed'].includes(run.status)) return run
    this._approveLegacy(runId)
    let mirror = knownMirror
    if (run.executionMode === 'codex' && !mirror) mirror = await this.refreshMirror(run)
    this.repository.updateRun(runId, { status: 'running', error: '' })
    while (true) {
      run = this.repository.getRun(runId)
      if (run.status === 'paused' || run.status === 'cancelled') return run
      const step = run.steps.find((item) => item.status === 'pending' && this._dependenciesReady(item, run.steps))
      if (!step) {
        const unresolved = run.steps.filter((item) => !['completed', 'confirmed', 'cancelled'].includes(item.status))
        if (!unresolved.length) {
          if (run.workflowId === 'inline-action') {
            return this.repository.updateRun(runId, { status: 'waiting_confirmation', currentStepId: run.steps.at(-1)?.id || '' })
          }
          await this.codexGateway?.closeSession?.(runId)
          const completed = this.repository.updateRun(runId, { status: 'completed', completedAt: new Date().toISOString(), currentStepId: '' })
          this._emit(runId, 'run_completed', { run: completed })
          return completed
        }
        return run
      }
      this.repository.updateRun(runId, { currentStepId: step.id })
      if (step.action === 'checkpoint' || step.action === 'review_checkpoint') {
        this.repository.updateStep(step.id, { status: 'waiting_confirmation' })
        return this.repository.updateRun(runId, { status: 'waiting_confirmation', currentStepId: step.id })
      }
      if (step.action === 'preflight') {
        const report = await this.runPreflight({ run, step })
        if (report?.blocked) throw new Error(report.summary || '生成前准备度检查未通过')
        this.repository.updateStep(step.id, { status: 'completed', output: report || {}, startedAt: new Date().toISOString(), completedAt: new Date().toISOString() })
        this._emit(runId, 'step_completed', { stepId: step.id, action: step.action, report })
        continue
      }
      if (['generate', 'state_extract'].includes(step.action)) {
        await this._executeCandidateStep({ run, step, mirror, eventContext })
        const latest = this.repository.getRun(runId)
        if (latest.status === 'paused' || latest.status === 'cancelled') return latest
        if (latest.workflowId === 'inline-action') {
          return this.repository.updateRun(runId, { status: 'waiting_confirmation', currentStepId: step.id })
        }
        const next = latest.steps.find((item) => item.position === step.position + 1)
        if (next?.action === 'checkpoint') {
          this.repository.updateStep(next.id, { status: 'waiting_confirmation' })
          return this.repository.updateRun(runId, { status: 'waiting_confirmation', currentStepId: next.id })
        }
        continue
      }
      if (step.action === 'quality_review') {
        await this._executeQualityStep({ run, step, mirror, eventContext })
        continue
      }
      throw new Error(`Agent 工作流动作尚未实现：${step.action}`)
    }
  }

  _dependenciesReady(step, steps) {
    return step.dependsOn.every((key) => {
      const dependency = steps.find((item) => item.key === key)
      return dependency && ['completed', 'confirmed'].includes(dependency.status)
    })
  }

  async _executeCandidateStep({ run, step, mirror, eventContext }) {
    const startedAt = new Date().toISOString()
    const controller = new AbortController()
    this.controllers.set(run.id, controller)
    try {
      const sourceDigest = isReferenceDraftTarget(step.input?.target) || run.creativePack?.version === '1.3.0' || run.modelRoutes?.creativeRequestId ? await this.currentSourceDigest(run) : mirror?.sourceDigest || await this.currentSourceDigest(run)
      if (step.input?.conversationMode === 'discuss') {
        const result = await this._executeTask({ run, step, mirror, eventContext, signal: controller.signal, extra: {} })
        const text = String(result.structuredOutput?.text || result.content || result.text || '')
        this.repository.saveDiscussion?.({ runId: run.id, stepId: step.id, text })
        this.repository.updateStep(step.id, { status: 'completed', output: { discussion: text }, completedAt: new Date().toISOString() })
        this._emit(run.id, 'discussion_completed', { stepId: step.id, text })
        return
      }
      const repair = collaborativeRepairInput(run, step)
      if (repair && repair.original.sourceDigest !== await this.currentSourceDigest({ ...run, currentStepId: repair.original.stepId })) throw new Error('原稿依赖的正式内容已变化，请重新生成并审稿')
      const { result, payload } = await this._runStructuredTask({
        run, step, mirror, eventContext, signal: controller.signal, startedAt,
        extra: repair ? { collaborativeRepair: repair } : {},
        validate: (execution) => step.input?.patchSource && step.input.modificationScope?.kind !== 'whole'
          ? applyTextPatches(step.input.patchSource.text, execution.structuredOutput || {}, {
              digest: step.input.patchSource.digest, scope: step.input.modificationScope, protections: step.input.patchSource.protections })
          : step.candidateType === 'foundation_bundle'
          ? validateFoundationBundle(foundationBundlePayload(execution))
          : validateCandidate(step.task, candidatePayload(step.task, execution, {
              fieldLabel: step.input?.target?.fieldLabel || '',
              candidateType: step.candidateType,
              target: step.input?.target,
            }), {
              targetLength: run.modelRoutes?.targetLength,
              candidateType: step.candidateType,
            }),
      })
      if (step.task === 'chapter' && step.input?.patchSource) assertProtectedText(payload.manuscript, step.input.patchSource.protections)
      const candidate = this.repository.createCandidate({
        runId: run.id,
        stepId: step.id,
        projectId: run.projectId,
        chapterId: run.chapterId,
        artifactType: step.candidateType || step.task,
        sourceDigest,
        payload,
        evidence: {
          ...(repair ? { parentCandidateId: repair.original.id, reviewIssueIds: step.input.reviewIssueIds } : {}),
          executionBackend: result.backend || result.execution || 'app_model',
          sessionId: result.sessionId || '',
          fallbackReason: result.fallbackReason || '',
          generationRecordId: result.generationRecordId || '',
          contextDiagnostics: result.contextDiagnostics || null,
          modelSnapshot: result.modelSnapshot || null,
          ...(result.prosePolish && { prosePolish: result.prosePolish }),
          ...(result.sceneRecords?.length ? { sceneRecords: result.sceneRecords, resumedScenes: result.resumedScenes || 0 } : {}),
          localCheck: step.task === 'chapter' ? checkManuscript(payload.manuscript, {
            targetLength: run.modelRoutes?.targetLength, lengthRange: result.prosePolish,
          }) : null,
        },
      })
      await this.onCandidateCreated({ run, step, candidate, result })
      this.repository.updateStep(step.id, {
        status: 'completed',
        output: {
          candidateId: candidate.id,
          ...(result.sceneDrafts?.length ? { sceneCount: result.sceneDrafts.length, sceneDrafts: result.sceneDrafts } : {}),
        },
        generationRecordId: result.generationRecordId || '',
        outputStarted: Boolean(result.outputStarted || result.content || result.manuscript || result.text),
        executionBackend: result.backend || result.execution || 'app_model',
        completedAt: new Date().toISOString(),
      })
      this.repository.updateRun(run.id, {
        actualBackend: result.backend || result.execution || 'app_model',
        fallbackReason: result.fallbackReason || '',
      })
      this._emit(run.id, 'candidate_created', { stepId: step.id, candidate })
    } catch (error) {
      if (error instanceof CodexCancelledError || controller.signal.aborted) {
        if (this.repository.getRun(run.id)?.status === 'cancelled') return
        this.repository.updateStep(step.id, { status: 'interrupted', interruptedAt: new Date().toISOString(), error: error.message })
        this.repository.updateRun(run.id, { status: 'paused', error: error.message })
        return
      }
      this.repository.updateStep(step.id, {
        status: 'failed', error: error.message, outputStarted: Boolean(error.codexPartialResult?.outputStarted),
        output: {
          ...(this.repository.getRun?.(run.id)?.steps?.find(item => item.id === step.id)?.output || {}),
          ...(error.codexPartialResult ? { partialEvidence: true, content: String(error.codexPartialResult.content || '').slice(0, 64 * 1024) } : {}),
        },
        completedAt: new Date().toISOString(),
      })
      throw error
    } finally {
      this.controllers.delete(run.id)
    }
  }

  async _executeQualityStep({ run, step, mirror, eventContext }) {
    const sourceCandidate = [...run.candidates].reverse().find((candidate) => candidate.artifactType === 'manuscript' && candidate.status === 'pending')
    if (!sourceCandidate) throw new Error('正文质量评审缺少待确认正文候选')
    const startedAt = new Date().toISOString()
    const controller = new AbortController()
    this.controllers.set(run.id, controller)
    if (this.runIndependentReview) this.repository.updateStep(step.id, { status: 'running', attemptCount: Number(step.attemptCount || 0) + 1, startedAt })
    try {
      const { result, payload: review } = this.runIndependentReview
        ? await this.runIndependentReview({ run: collaborativeExecution(run, step), step, sourceCandidate, eventContext, signal: controller.signal })
        : await this._runStructuredTask({
        run, step, mirror, eventContext, signal: controller.signal, startedAt,
        extra: { sourceCandidate },
        validate: (execution) => validateCandidate('quality_review', candidatePayload('quality_review', execution)),
      })
      const qualityReportId = result.qualityReportId || await this.persistQualityReview({
        run: collaborativeExecution(run, step),
        step,
        sourceCandidate,
        result,
        review,
      }) || ''
      this.repository.updateStep(step.id, {
        status: 'completed', output: { review, sourceCandidateId: sourceCandidate.id, ...(result.reviewRunId ? { reviewRunId: result.reviewRunId } : {}) },
        generationRecordId: result.generationRecordId || '',
        qualityReportId,
        executionBackend: result.backend || result.execution || 'app_model',
        outputStarted: Boolean(result.outputStarted || result.content || result.review),
        completedAt: new Date().toISOString(),
      })
      if (!this.runIndependentReview) this.repository.updateRun(run.id, {
        actualBackend: result.backend || result.execution || 'app_model', fallbackReason: result.fallbackReason || '',
      })
      this._emit(run.id, 'quality_review_completed', { stepId: step.id, review })
    } catch (error) {
      if (error instanceof CodexCancelledError || controller.signal.aborted) {
        if (this.repository.getRun(run.id)?.status === 'cancelled') return
        this.repository.updateStep(step.id, { status: 'interrupted', interruptedAt: new Date().toISOString(), error: error.message })
        this.repository.updateRun(run.id, { status: 'paused', error: error.message })
        return
      }
      this.repository.updateStep(step.id, {
        status: 'failed', error: error.message, outputStarted: Boolean(error.codexPartialResult?.outputStarted),
        output: { ...this.repository.getRun(run.id)?.steps.find(item => item.id === step.id)?.output,
          ...(error.codexPartialResult ? { partialEvidence: true, content: String(error.codexPartialResult.content || '').slice(0, 64 * 1024) } : {}) },
        completedAt: new Date().toISOString(),
      })
      throw error
    } finally {
      this.controllers.delete(run.id)
    }
  }

  async _runStructuredTask({ run, step, mirror, eventContext, signal, startedAt, extra = {}, validate }) {
    let attempt = Number(step.attemptCount || 0)
    let retry = null
    while (attempt < 3) {
      attempt += 1
      this.repository.updateStep(step.id, { status: 'running', attemptCount: attempt, startedAt })
      try {
        const result = await this._executeTask({
          run, step, mirror, eventContext, signal,
          extra: retry ? { ...extra, structuredRepair: retry } : extra,
        })
        try {
          return { result, payload: validate(result) }
        } catch (error) {
          error.generationRecordId ||= result.generationRecordId || ''
          error.codexPartialResult ||= result
          throw error
        }
      } catch (error) {
        if (error.name !== 'StructuredOutputError' || attempt >= 3) throw error
        retry = {
          attempt: attempt + 1,
          reason: error.message,
          retryOfGenerationId: error.generationRecordId || error.codexPartialResult?.generationRecordId || '',
        }
        const retryEvent = { stepId: step.id, attempt: attempt + 1, error: error.message }
        this.repository.appendEvent?.({
          agentRunId: run.id,
          agentStepId: step.id,
          type: 'structured_retry',
          summary: `结构校准：开始第 ${attempt + 1}/3 次生成`,
          payload: retryEvent,
        })
        this._emit(run.id, 'structured_retry', retryEvent)
      }
    }
    throw new Error('结构修复重试已达到三次上限')
  }

  async _executeTask({ run, step, mirror, eventContext, signal, extra = {} }) {
    run = collaborativeExecution(run, step)
    if (run.executionMode !== 'codex') {
      const result=await this.runAppModel({ run, step, eventContext, signal, extra })
      if (signal.aborted || result?.cancelled) throw new CodexCancelledError()
      return result
    }
    if (!mirror) mirror = await this.refreshMirror(run)
    const prepared = await this.prepareCodexPrompt({ run, step, mirror, extra })
    if (!prepared.sceneCount) return this._sendCodex({ run, step, mirror, prepared, signal, extra })
    // 恢复已持久化的分场断点，支持失败续跑与从指定场次重生成
    const regenerateFrom = Number.isInteger(step.input?.regenerateFromScene) && step.input.regenerateFromScene >= 0
      ? step.input.regenerateFromScene
      : prepared.sceneCount
    const cachedDrafts = Array.isArray(step.output?.sceneDrafts)
      ? step.output.sceneDrafts
        .filter(item => Number.isInteger(item?.index) && item.index >= 0 && item.index < Math.min(prepared.sceneCount, regenerateFrom) && typeof item.text === 'string' && item.text.trim())
        .sort((a, b) => a.index - b.index)
      : []
    const resumedDrafts = []
    for (let i = 0; i < cachedDrafts.length; i++) {
      if (cachedDrafts[i].index === i) resumedDrafts.push(cachedDrafts[i])
      else break
    }
    const parts = resumedDrafts.map(item => item.text)
    const sceneRecords = resumedDrafts.map(item => item.generationRecordId).filter(Boolean)
    const sceneDrafts = [...resumedDrafts]
    let result = resumedDrafts.length ? { backend: step.executionBackend || run.actualBackend || 'codex_acp', modelSnapshot: null } : null
    let lengthRepairNote
    try {
      for (let index = resumedDrafts.length; index < prepared.sceneCount; index++) {
        let retryOfId = null
        for (let attempt = 1; attempt <= 3; attempt++) {
          if (signal.aborted) throw new CodexCancelledError()
          const preceding = parts.join('\n\n')
          const scene = { ...prepared, ...prepared.prepareScene(index, preceding, retryOfId, undefined, parts) }
          try {
            result = await this._sendCodex({ run, step, mirror, prepared: scene, signal, extra, attempt })
            const budget = scene.promptSnapshot?.scene?.budget
            if (index === prepared.sceneCount - 1 && budget && attempt < 3) {
              const difference = draft => Math.abs(budget.written + manuscriptCharacterCount(draft.structuredOutput.manuscript) - budget.chapterTarget)
              if (difference(result) > Math.max(1, Math.round(budget.chapterTarget * 0.05))) {
                try {
                  const repair = { ...prepared, ...prepared.prepareScene(index, preceding, result.generationRecordId, result.structuredOutput.manuscript, parts) }
                  const adjusted = await this._sendCodex({ run, step, mirror, prepared: repair, signal, extra, attempt: attempt + 1 })
                  if (difference(adjusted) < difference(result)) result = adjusted
                } catch (error) {
                  if (error.name === 'SceneRepairContextTooLarge') lengthRepairNote = '末场篇幅调整超出单场上下文预算，合稿采用完整首稿。'
                  else if (error.name !== 'InvalidSceneOutput') throw error
                }
              }
            }
            const sceneText = result.structuredOutput.manuscript.trim()
            parts.push(sceneText)
            sceneRecords.push(result.generationRecordId)
            sceneDrafts.push({ index, text: sceneText, generationRecordId: result.generationRecordId || '' })
            this.repository?.updateStep?.(step.id, {
              executionBackend: result.backend || step.executionBackend || '',
              output: { ...(step.output || {}), sceneCount: prepared.sceneCount, sceneDrafts },
            })
            this._emit(run.id, 'scene_completed', {
              stepId: step.id, sceneIndex: index, sceneCount: prepared.sceneCount,
              writtenChars: manuscriptCharacterCount(parts.join('\n\n')),
            })
            break
          } catch (error) {
            if (error.name !== 'InvalidSceneOutput' || attempt === 3) throw error
            retryOfId = scene.generationRecordId
          }
        }
      }
      const manuscript = parts.join('\n\n')
      const assembled = { backend: result.backend, modelSnapshot: result.modelSnapshot, outputStarted: true,
        structuredOutput: { manuscript }, content: manuscript, sceneRecords, sceneDrafts, resumedScenes: resumedDrafts.length, lengthRepairNote, generationRecordId: prepared.generationRecordId }
      if (prepared.prosePolish) {
        await this._polishProse({ run, step, prepared, result: assembled, signal, settings: codexPromptSettings(run, step, mirror, prepared) })
      }
      await this.completeCodexGeneration({ prepared, result: assembled, status: 'completed', attempt: 1 })
      return assembled
    } catch (error) {
      if (sceneDrafts.length) {
        this.repository?.updateStep?.(step.id, {
          output: { ...(step.output || {}), sceneCount: prepared.sceneCount, sceneDrafts },
        })
      }
      await this.completeCodexGeneration({ prepared, result: { sceneRecords, sceneDrafts }, error,
        status: signal.aborted || error.name === 'CodexCancelledError' ? 'cancelled' : 'failed', attempt: 1 })
      throw error
    }
  }

  async _polishProse({ run, step, prepared, result, signal, settings }) {
    if (!prepared.prosePolish) return
    const manuscript = candidatePayload('chapter', result).manuscript
    if (typeof manuscript !== 'string' || !manuscript.trim()) return
    const before = manuscriptCharacterCount(manuscript)
    const { minimum = 0, maximum = 0, targetHumanRatio = HUMAN_AUTHORSHIP_TARGET } = prepared.prosePolish
    const fpBefore = analyzeProseFingerprints(manuscript)
    const authBefore = estimateHumanAuthorship(manuscript, { target: targetHumanRatio, fingerprintReport: fpBefore })
    const overLimit = maximum > 0 && before > maximum
    const hasTargets = fpBefore.hotspots.length > 0 || !authBefore.passed || overLimit
    if (before <= minimum && !hasTargets) {
      result.prosePolish = {
        status: 'draft_kept', cuts: [], before, after: before, minimum, maximum, overBy: 0,
        humanAuthorship: { before: authBefore.humanRatio, after: authBefore.humanRatio, target: targetHumanRatio, passed: authBefore.passed, passes: 0 },
      }
      return
    }
    this._emit(run.id, 'prose_polish_started', { stepId: step.id })
    try {
      const polished = await polishManuscriptToHumanTarget({
        manuscript,
        polishConfig: { ...prepared.prosePolish, signal },
        invokePolish: async ({ messages, schema, pass, plainTextWholePolish }) => {
          const reply = await this.codexGateway.prompt({
            agentRunId: run.id,
            agentStepId: step.id,
            messages,
            outputSchema: schema || (plainTextWholePolish ? WHOLE_POLISH_SCHEMA : undefined),
            signal: AbortSignal.any([signal, AbortSignal.timeout(240000)]),
            allowExecFallback: false,
            settings: {
              ...settings,
              isolatedScene: true,
              publishOutput: false,
              stepLabel: pass > 1 ? `正文精修（第${pass}轮达标校准）` : '正文精修',
              displayTitle: `正文精修 · ${prepared.displayTitle || ''}`.trim(),
            },
          })
          if (signal.aborted) throw new CodexCancelledError()
          return reply
        },
      })
      result.manuscript = polished.manuscript
      if (typeof result.content === 'string') result.content = polished.manuscript
      result.structuredOutput = { ...result.structuredOutput, manuscript: polished.manuscript }
      result.prosePolish = polished.prosePolish
    } catch {
      if (signal.aborted) throw new CodexCancelledError()
      result.prosePolish = { status: 'draft_kept', cuts: [], before, after: before }
    }
    if (maximum > 0) {
      result.prosePolish.minimum = minimum
      result.prosePolish.maximum = maximum
      result.prosePolish.overBy = Math.max(0, result.prosePolish.after - maximum)
    }
    this._emit(run.id, 'prose_polish_completed', { stepId: step.id, ...result.prosePolish })
  }

  async _sendCodex({ run, step, mirror, prepared, signal, extra, attempt = extra.structuredRepair?.attempt || 1 }) {
    const settings = codexPromptSettings(run, step, mirror, prepared)
    try {
      const result = await this.codexGateway.prompt({
        agentRunId: run.id,
        agentStepId: step.id,
        messages: prepared.messages,
        continuationMessages: prepared.continuationMessages || null,
        outputSchema: prepared.outputSchema,
        signal,
        // The ACP gateway already publishes live updates on codex:event.
        // Re-emitting every token as agent:event made assistant views reread
        // the full run on every text fragment.
        settings,
      })
      if (signal.aborted) throw new CodexCancelledError()
      if (prepared.isolatedScene && (typeof result.structuredOutput?.manuscript !== 'string' || !result.structuredOutput.manuscript.trim())) {
        throw Object.assign(new Error('分场写作未返回本场正文'), { name: 'InvalidSceneOutput', codexPartialResult: result })
      }
      if (prepared.prosePolish && !prepared.isolatedScene) await this._polishProse({ run, step, prepared, result, signal, settings })
      await this.completeCodexGeneration({ prepared, result, status: 'completed', attempt })
      if (prepared.generationRecordId) result.generationRecordId = prepared.generationRecordId
      result.contextDiagnostics = prepared.promptSnapshot?.contextDiagnostics || null
      return result
    } catch (error) {
      await this.completeCodexGeneration({
        prepared,
        result: error.codexPartialResult || null,
        error,
        status: signal.aborted || error.name === 'CodexCancelledError' ? 'cancelled' : 'failed',
        attempt,
      })
      if (prepared.generationRecordId) error.generationRecordId = prepared.generationRecordId
      throw error
    }
  }

  async continueCollaborativeReview(input, eventContext = null) {
    const run = this.repository.getRun(input.runId)
    const checkpoint = run?.steps.find(s => s.id === run.currentStepId)
    if (run?.workflowId !== COLLABORATIVE_WORKFLOW_ID || run.status !== 'waiting_confirmation'
      || checkpoint?.key !== 'choose-repairs' || checkpoint.status !== 'waiting_confirmation') throw new Error('当前运行未处于审稿确认阶段')
    const original = run.candidates.find(c => c.stepId === run.steps.find(s => s.key === 'chapter-draft')?.id && c.status === 'pending')
    if (!original) throw new Error('原稿候选已处理，请新建运行')
    const valid = new Set(reviewedIssues(run).map(i => i.selectionId))
    const ids = [...new Set((Array.isArray(input.issueIds) ? input.issueIds : []).map(String))]
    if (ids.some(id => !valid.has(id))) throw new Error('所选审稿问题不属于本次报告')
    if (!input.skipRepair && !ids.length) throw new Error('请选择需要修订的问题，或保留原稿')
    this.repository.updateRun(run.id, { status: 'running' })
    try {
      if (original.sourceDigest !== await this.currentSourceDigest({ ...run, currentStepId: original.stepId })) throw new Error('正式内容已变化，请重新生成并审稿')
      const repair = run.steps.find(s => s.key === 'repair-draft')
      this.repository.updateStep(repair.id, { input: { reviewIssueIds: ids, sourceCandidateId: original.id },
        ...(input.skipRepair ? { status: 'completed', output: { skipped: true, reason: '作者保留原稿' } } : {}) })
      this.repository.updateStep(checkpoint.id, { status: 'completed', output: { issueIds: ids, skipRepair: Boolean(input.skipRepair) } })
      this._emit(run.id, 'review_selection_confirmed', { issueIds: ids, skipRepair: Boolean(input.skipRepair) })
      void this.advance(run.id, eventContext).catch(error => this._failRun(run.id, error))
      return this.repository.getRun(run.id)
    } catch (error) {
      this.repository.updateRun(run.id, { status: 'paused', error: error.message })
      throw error
    }
  }

  async confirmCandidate(input, eventContext = null) {
    const run = this.repository.getRun(input.runId)
    if (!run) throw new Error('AgentRun 不存在')
    let candidate = run.candidates.find((item) => item.id === input.candidateId)
    const hasAuthorEdit = input.editedPayload !== undefined
    const editingAcceptedChapterCard = Boolean(input.accept && hasAuthorEdit && candidate?.status === 'accepted')
    const candidateCanResolve = input.accept
      ? candidate?.status === 'pending' || editingAcceptedChapterCard
      : ['pending', 'stale'].includes(candidate?.status)
    if (!candidate || !candidateCanResolve) throw new Error('候选不存在或已经处理')
    if (run.workflowId === COLLABORATIVE_WORKFLOW_ID && candidate.artifactType === 'manuscript'
      && (run.status !== 'waiting_confirmation' || run.steps.find(s => s.id === run.currentStepId)?.key !== 'confirm-draft')) throw new Error('请先确认审稿问题，待修稿完成后再确认正文')
    const sourceStep = run.steps.find((item) => item.id === candidate.stepId)
    const editedPayload = hasAuthorEdit ? candidate.artifactType === 'chapter_card'
      ? normalizeChapterCardAuthorEdit(input.editedPayload, candidate.payload)
      : candidate.artifactType === 'foundation_bundle' ? validateFoundationBundle(input.editedPayload)
      : validateCandidate(sourceStep.task, candidatePayload(sourceStep.task, { structuredOutput: input.editedPayload }, {
          candidateType: candidate.artifactType, target: sourceStep.input?.target,
        }), { candidateType: candidate.artifactType }) : null
    const authorEditEvidence = hasAuthorEdit ? {
      ...(candidate.evidence || {}),
      authorEdit: {
        editedAt: new Date().toISOString(),
        originalPayload: candidate.evidence?.authorEdit?.originalPayload || candidate.payload,
        previousPayload: candidate.payload,
      },
    } : candidate.evidence
    let effectiveCandidate = editedPayload ? { ...candidate, payload: editedPayload, evidence: authorEditEvidence } : candidate
    if (input.accept && candidate.artifactType === 'manuscript') assertProtectedText(effectiveCandidate.payload.manuscript, sourceStep?.input?.patchSource?.protections || [])
    if (input.accept && candidate.artifactType === 'renderer_draft'
      && String(input.currentDraftDigest || '') !== String(sourceStep?.input?.target?.draftDigest || '')) {
      this.repository.markCandidateStale?.(candidate.id, '编辑器草稿已变化，候选已过期')
      this.repository.updateRun(run.id, { status: 'paused', error: '编辑器草稿已变化，候选已过期' })
      throw new Error('当前表单已经修改，候选已标记为过期；可以比较或复制后重新生成')
    }
    if (input.accept) {
      const currentDigest = await this.currentSourceDigest({ ...run, currentStepId: sourceStep.id })
      const expected = editingAcceptedChapterCard ? candidate.evidence?.appliedSourceDigest : candidate.sourceDigest
      if (currentDigest !== expected) {
        this.repository.markCandidateStale?.(candidate.id, '项目源内容已变化，候选已过期')
        throw new Error('项目内容已变化，候选已标记为过期，请重新生成')
      }
      if (editingAcceptedChapterCard) {
        candidate = this.repository.createCandidate({ runId: run.id, stepId: sourceStep.id, projectId: run.projectId,
          chapterId: run.chapterId, artifactType: candidate.artifactType, sourceDigest: currentDigest,
          payload: editedPayload, evidence: { ...authorEditEvidence, parentCandidateId: candidate.id, authorRevision: true } })
        effectiveCandidate = candidate
      }
    }
    let projectWriteApproval = null
    if (input.accept && candidate.artifactType !== 'renderer_draft' && run.executionMode === 'codex' && this.repository.createApproval) {
      projectWriteApproval = this.repository.createApproval({
        projectId: run.projectId,
        agentRunId: run.id,
        agentStepId: candidate.stepId,
        origin: 'agent',
        actionType: 'project_write',
        permission: `接受 ${candidate.artifactType} 候选并写入项目`,
        payload: {
          candidateId: candidate.id,
          artifactType: candidate.artifactType,
          sourceDigest: candidate.sourceDigest,
          authorEdited: hasAuthorEdit,
          applyOptions: input.applyOptions && typeof input.applyOptions === 'object' ? input.applyOptions : {},
        },
      })
      this.repository.resolveApproval?.({ id: projectWriteApproval.id, approved: true, note: input.reason || '作者在候选区确认' })
    }
    try {
      if (input.accept) await this.applyCandidate({
        run,
        candidate: effectiveCandidate,
        reason: input.reason || '',
        applyOptions: input.applyOptions && typeof input.applyOptions === 'object' ? input.applyOptions : {},
      })
      if (projectWriteApproval) this.repository.completeApproval?.(projectWriteApproval.id, { result: { candidateId: candidate.id } })
    } catch (error) {
      if (projectWriteApproval) this.repository.completeApproval?.(projectWriteApproval.id, { error: error.message })
      throw error
    }
    const resolvedEvidence = input.accept ? { ...effectiveCandidate.evidence, appliedSourceDigest: await this.currentSourceDigest({ ...run, currentStepId: sourceStep.id }) } : effectiveCandidate.evidence
    this.repository.resolveCandidate({
      id: candidate.id,
      accept: Boolean(input.accept),
      reason: input.reason || '',
      evidence: resolvedEvidence,
      ...(hasAuthorEdit ? { payload: effectiveCandidate.payload } : {}),
    })
    if (input.accept && run.workflowId === COLLABORATIVE_WORKFLOW_ID && candidate.artifactType === 'manuscript') {
      for (const other of run.candidates.filter(c => c.artifactType === 'manuscript' && c.status === 'pending' && c.id !== candidate.id)) {
        this.repository.retireManuscriptCandidate({ id: other.id, acceptedCandidateId: candidate.id })
      }
    }
    const refreshed = this.repository.getRun(run.id)
    const refreshedSourceStep = refreshed.steps.find((item) => item.id === candidate.stepId)
    const checkpoint = refreshed.steps.find((item) => item.position > refreshedSourceStep.position && item.action === 'checkpoint' && item.status === 'waiting_confirmation')
    if (checkpoint) this.repository.updateStep(checkpoint.id, { status: input.accept ? 'completed' : 'rejected', completedAt: new Date().toISOString() })
    if (!input.accept && run.workflowId === 'inline-action') {
      await this.codexGateway?.closeSession?.(run.id)
      return this.repository.updateRun(run.id, { status: 'completed', completedAt: new Date().toISOString(), currentStepId: '' })
    }
    if (!input.accept) return this.repository.updateRun(run.id, { status: 'paused', currentStepId: refreshedSourceStep.id })
    if (run.workflowId === 'inline-action') {
      return this.repository.updateRun(run.id, {
        status: 'waiting_confirmation',
        currentStepId: refreshedSourceStep.id,
        error: '',
      })
    }
    const mirror = run.executionMode === 'codex' ? await this.refreshMirror(this.repository.getRun(run.id)) : null
    this.repository.updateRun(run.id, { status: 'running', currentStepId: '' })
    void this.advance(run.id, eventContext, mirror).catch((error) => this._failRun(run.id, error))
    return this.repository.getRun(run.id)
  }

  async pause(runId) {
    const run = this.repository.getRun(runId)
    if (!run) throw new Error('AgentRun 不存在')
    this.controllers.get(runId)?.abort()
    if (run.executionMode === 'codex') await this.codexGateway.cancelTurn(runId)
    const current = run.steps.find((step) => step.id === run.currentStepId)
    if (current?.status === 'running') this.repository.updateStep(current.id, { status: 'interrupted', interruptedAt: new Date().toISOString() })
    return this.repository.updateRun(runId, { status: 'paused' })
  }

  async resume(input, eventContext = null) {
    const runId = typeof input === 'string' ? input : input.runId
    this._approveLegacy(runId, input?.legacyRuleChoice)
    const run = this.repository.getRun(runId)
    if (!run) throw new Error('AgentRun 不存在')
    if (run.steps.some((step) => step.status === 'interrupted')) throw new Error('当前步骤已中断，请先重试该步骤')
    this.repository.updateRun(runId, { status: 'running' })
    void this.advance(runId, eventContext).catch((error) => this._failRun(runId, error))
    return this.repository.getRun(runId)
  }

  async cancel(runId) {
    const run = this.repository.getRun(runId)
    if (!run) throw new Error('AgentRun 不存在')
    this.controllers.get(runId)?.abort()
    if (run.executionMode === 'codex') await this.codexGateway.closeSession(runId)
    for (const step of run.steps.filter((item) => ['pending', 'waiting_approval', 'running', 'interrupted', 'waiting_confirmation'].includes(item.status))) {
      this.repository.updateStep(step.id, { status: 'cancelled', completedAt: new Date().toISOString() })
    }
    this.repository.cancelPendingCandidates?.(runId)
    return this.repository.updateRun(runId, { status: 'cancelled', completedAt: new Date().toISOString() })
  }

  async finishInline(runId, { reason = 'author_finished_inline_conversation' } = {}) {
    const run = this.repository.getRun(runId, { includeEvents: false })
    if (!run || run.workflowId !== 'inline-action') throw new Error('就地 Codex 对话不存在')
    if (run.candidates.some((candidate) => candidate.status === 'pending')) throw new Error('请先接受、修改或放弃当前候选')
    if (run.steps.some((step) => ['pending', 'waiting_approval', 'running', 'interrupted'].includes(step.status))) {
      throw new Error('Codex 正在处理当前修改')
    }
    await this.codexGateway?.closeSession?.(runId)
    this.repository.appendEvent?.({
      agentRunId: runId,
      type: 'inline_connection_released',
      summary: reason === 'idle_timeout' ? '空闲一小时后释放连接，保留创作对话及续接资格' : '作者释放连接，保留创作对话及续接资格',
      payload: { reason },
    })
    const completed = this.repository.updateRun(runId, {
      status: 'completed',
      currentStepId: '',
      completedAt: new Date().toISOString(),
      connectionReleasedAt: new Date().toISOString(),
      error: '',
    })
    this._emit(runId, 'run_completed', { run: completed, reason })
    return completed
  }

  async finishIdleInlineRuns({ before, limit = 100 } = {}) {
    const ids = this.repository.listIdleInlineRuns?.({ before, limit }) || []
    let completed = 0
    for (const id of ids) {
      if (this.active.has(id) || this.controllers.has(id)) continue
      const run = this.repository.getRun(id, { includeEvents: false })
      if (!run || run.status !== 'waiting_confirmation' || run.updatedAt >= before
        || run.candidates.some(candidate => candidate.status === 'pending')
        || run.approvals.some(approval => approval.status === 'pending')) continue
      await this.finishInline(id, { reason: 'idle_timeout' })
      completed += 1
    }
    return completed
  }

  _approveLegacy(runId, choice) {
    const run = this.repository.getRun(runId)
    if (!run?.legacySnapshot || run.modelRoutes?.legacyRuleChoice === 'continue') return
    if (choice !== 'continue') throw new Error('此旧运行缺少完整冻结信息。请明确选择继续锁定的旧版规则，或基于正式内容开始新的升级运行。')
    this.repository.updateRun(runId, { modelRoutes: { ...run.modelRoutes, legacyRuleChoice: 'continue' } })
    this._emit(runId, 'legacy_rules_confirmed', { packVersion: run.creativePack?.version })
  }

  retryStep({ runId, stepId, legacyRuleChoice }, eventContext = null) {
    this._approveLegacy(runId, legacyRuleChoice)
    const run = this.repository.getRun(runId)
    const step = run?.steps.find((item) => item.id === stepId)
    if (!step) throw new Error('AgentStep 不存在')
    if (step.attemptCount >= 3) throw new Error('结构修复或步骤重试已达到三次上限')
    if (!['failed', 'interrupted', 'rejected', 'stale'].includes(step.status)) throw new Error('当前步骤状态不需要重试')
    this.repository.updateStep(step.id, { status: 'pending', error: '', interruptedAt: '' })
    this.repository.updateRun(runId, { status: 'running', error: '', currentStepId: '' })
    void this.advance(runId, eventContext).catch((error) => this._failRun(runId, error))
    return this.repository.getRun(runId)
  }

  _failRun(runId, error) {
    const current = this.repository.getRun(runId)
    if (['cancelled', 'completed'].includes(current?.status)) return current
    if (error instanceof CodexCancelledError) return this.repository.updateRun(runId, { status: 'paused', error: error.message })
    this._emit(runId, 'run_failed', { error: error.message })
    return this.repository.updateRun(runId, { status: 'failed', error: error.message })
  }

  _emit(agentRunId, type, payload = {}) {
    const projectId = this.repository?.projectIdForRun?.(agentRunId)
      || this.repository?.getRunSummary?.(agentRunId)?.projectId
      || this.repository?.getRun?.(agentRunId, { includeEvents: false })?.projectId || ''
    const event = { agentRunId, projectId, type, payload, createdAt: new Date().toISOString() }
    if (type !== 'codex_event') this.repository?.appendEvent?.({ agentRunId, agentStepId:payload.stepId || '', type, summary:type,
      payload:{ stepId:payload.stepId || '', candidateId:payload.candidate?.id || '', error:payload.error || '' } })
    this.onEvent(event)
    return event
  }
}

export { candidatePayload, foundationBundlePayload, validateCandidate, validateFoundationBundle }
