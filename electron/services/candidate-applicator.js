import { createHash } from 'node:crypto'
import { planningBundleSchema } from '../planning-bundle.js'
import { sanitizeProjectDraftContext } from '../inline-creative.js'
import { assertProtectedText } from '../manuscript-patches.js'

/**
 * 根据任务类型、候选类型与目标返回对应 JSON Schema。
 */
export function outputSchemaForTask(pack, task, candidateType = '', target = null) {
  if (candidateType === 'foundation_bundle') return pack?.schemas?.foundationBundle || null
  if (['planning_document_bundle', 'planning_entity_bundle', 'planning_chapter_bundle'].includes(candidateType)) return planningBundleSchema(target || {})
  const keys = {
    chapter_card: 'chapterCard',
    scene_plan: 'scenePlan',
    chapter_state_extract: 'chapterState',
    quality_review: 'qualityReview',
    story_change: 'storyChange',
  }
  if (task === 'chapter') {
    return {
      type: 'object',
      required: ['manuscript'],
      properties: { manuscript: { type: 'string', minLength: 1 } },
      additionalProperties: false,
    }
  }
  if (task === 'continuity_audit') {
    return {
      type: 'object',
      required: ['issues', 'uncertain'],
      properties: {
        issues: { type: 'array' },
        uncertain: { type: 'array' },
      },
      additionalProperties: false,
    }
  }
  return pack?.schemas?.[keys[task]] || null
}

/**
 * 统一序列化 Agent / Codex 生成输出（优先取 structuredOutput）。
 */
export function codexGenerationOutput(result = {}) {
  if (result.structuredOutput) return JSON.stringify(result.structuredOutput)
  return String(result.content || '')
}

/**
 * 构造就地创作（inline-action）规划字段 / 整页 / 整卡 / 整章任务的上下文输入对象。
 */
export function inlinePlanningInput({ step, workspace, planningCenter, chapter }) {
  const target = step.input?.target || {}
  const sectionNames = { foundation: '故事基础', world: '世界观', outline: '结构规划' }
  if (target.kind === 'planning_document_bundle') {
    const document = planningCenter.documents?.[target.targetId]
    if (!document) throw new Error('整页生成对应的规划文档不存在')
    const content = document.content || {}
    const fields = Array.isArray(target.fields) ? target.fields : []
    return {
      scopeType: target.targetId,
      scopeId: workspace.project.id,
      sectionLabel: sectionNames[target.targetId] || '故事规划',
      targetLabel: workspace.project.title,
      fieldKey: 'documentBundle',
      fieldLabel: target.fieldLabel || 'AI 补全本页',
      currentValue: JSON.stringify(content),
      nearbyContext: JSON.stringify({
        requestedFields: fields.map((field) => ({ key: field.key, label: field.label, currentValue: field.originalValue })),
        confirmedFields: Object.fromEntries(Object.entries(content)
          .filter(([key, value]) => !target.fieldKeys?.includes(key) && String(value || '').trim())),
      }),
      boundaries: [
        '一次完成当前规划页所有请求字段，字段之间必须形成同一套因果与设定体系。',
        '已确认且未列入 requestedFields 的字段是受保护事实，不得改写。',
        '只返回符合输出 Schema 的 JSON；不要返回说明、Markdown 或额外字段。',
      ].join(''),
    }
  }
  if (target.kind === 'planning_document') {
    const document = planningCenter.documents?.[target.targetId]
    if (!document) throw new Error('就地创作对应的规划文档不存在')
    const content = document.content || {}
    const nearby = { ...content }
    delete nearby[target.fieldKey]
    return {
      scopeType: 'project',
      scopeId: workspace.project.id,
      sectionLabel: sectionNames[target.targetId] || '故事规划',
      targetLabel: workspace.project.title,
      fieldKey: target.fieldKey,
      fieldLabel: target.fieldLabel || target.fieldKey,
      currentValue: String(content[target.fieldKey] || ''),
      nearbyContext: JSON.stringify(nearby),
      boundaries: '只生成当前字段候选；遵守已确认项目事实、世界硬规则和章节边界。',
    }
  }
  if (target.kind === 'planning_chapter_bundle') {
    if (!chapter || chapter.id !== target.targetId) throw new Error('整章规划对应的章节不存在')
    const fields = Array.isArray(target.fields) ? target.fields : []
    const content = { ...(chapter.card || {}), scenePlan: chapter.scenePlan || {} }
    return {
      scopeType: 'chapter',
      scopeId: chapter.id,
      sectionLabel: '章节规划',
      targetLabel: `第 ${chapter.chapter_no || chapter.chapterNo || 1} 章《${chapter.title}》`,
      fieldKey: 'chapterBundle',
      fieldLabel: target.fieldLabel || 'AI 补全本章',
      currentValue: JSON.stringify(content),
      nearbyContext: JSON.stringify({
        requestedFields: fields.map((field) => ({ key: field.key, label: field.label, currentValue: field.originalValue })),
        confirmedFields: Object.fromEntries(Object.entries(content)
          .filter(([key, value]) => !target.fieldKeys?.includes(key) && (typeof value === 'object' ? Object.keys(value || {}).length : String(value || '').trim()))),
      }),
      boundaries: [
        '一次完成当前章节规划的所有请求字段；目标、阻力、转折、回报、代价、结尾与场景计划必须形成同一条因果链。',
        '场景计划使用可读文本，逐场写清进入状态、目标、阻力、行动、转折与退出状态。',
        '已确认且未列入 requestedFields 的字段是受保护事实，不得改写；不得越过已确认章节结尾。',
        '只返回符合输出 Schema 的 JSON；不要返回说明、Markdown 或额外字段。',
      ].join(''),
    }
  }
  if (target.kind === 'planning_entity_bundle') {
    const entity = [...(planningCenter.characters || []), ...(planningCenter.worldElements || []), ...(planningCenter.volumes || [])]
      .find((item) => item.id === target.targetId)
    if (!entity) throw new Error('整卡生成对应的规划对象不存在')
    const fields = Array.isArray(target.fields) ? target.fields : []
    return {
      scopeType: entity.kind === 'volume' ? 'volume' : 'project',
      scopeId: entity.kind === 'volume' ? entity.id : workspace.project.id,
      sectionLabel: entity.kind === 'character' ? '人物与关系' : entity.kind === 'world' ? '世界观' : '分卷规划',
      targetLabel: entity.title,
      fieldKey: 'entityBundle',
      fieldLabel: target.fieldLabel || 'AI 补全整卡',
      currentValue: JSON.stringify({ title: entity.title, ...(entity.data || {}) }),
      nearbyContext: JSON.stringify({
        requestedFields: fields.map((field) => ({ key: field.key, label: field.label, currentValue: field.originalValue })),
        confirmedFields: Object.fromEntries(Object.entries({ title: entity.title, ...(entity.data || {}) })
          .filter(([key, value]) => !target.fieldKeys?.includes(key) && String(value || '').trim())),
      }),
      boundaries: [
        '一次完成当前卡片所有请求字段，字段之间必须互相一致。',
        '已确认且未列入 requestedFields 的字段是受保护事实，不得改写。',
        '只返回符合输出 Schema 的 JSON；不要返回说明、Markdown 或额外字段。',
      ].join(''),
    }
  }
  if (target.kind === 'planning_entity') {
    const entity = [...(planningCenter.characters || []), ...(planningCenter.worldElements || []), ...(planningCenter.volumes || [])]
      .find((item) => item.id === target.targetId)
    if (!entity) throw new Error('就地创作对应的规划对象不存在')
    const currentValue = target.fieldKey === 'title' ? entity.title : entity.data?.[target.fieldKey]
    const nearby = { title: entity.title, ...(entity.data || {}) }
    delete nearby[target.fieldKey]
    return {
      scopeType: entity.kind === 'volume' ? 'volume' : 'project',
      scopeId: entity.kind === 'volume' ? entity.id : workspace.project.id,
      sectionLabel: entity.kind === 'character' ? '人物与关系' : entity.kind === 'world' ? '世界观' : '分卷规划',
      targetLabel: entity.title,
      fieldKey: target.fieldKey,
      fieldLabel: target.fieldLabel || target.fieldKey,
      currentValue: String(currentValue || ''),
      nearbyContext: JSON.stringify(nearby),
      boundaries: '只生成当前字段候选；不得改写该对象其他已确认字段。',
    }
  }
  if (target.kind === 'chapter_field') {
    const currentValue = target.fieldKey === 'title' ? chapter?.title : chapter?.card?.[target.fieldKey]
    return {
      scopeType: 'chapter',
      scopeId: chapter?.id || '',
      sectionLabel: '章节规划',
      targetLabel: `第 ${chapter?.chapterNo || chapter?.chapter_no || 1} 章《${chapter?.title || '未命名章节'}》`,
      fieldKey: target.fieldKey,
      fieldLabel: target.fieldLabel || target.fieldKey,
      currentValue: String(currentValue || ''),
      nearbyContext: JSON.stringify(chapter?.card || {}),
      boundaries: '只生成当前章节字段候选；不得越过本章已确认结尾。',
    }
  }
  if (target.kind === 'project_brief_draft') {
    const draft = sanitizeProjectDraftContext(target.draftContext)
    const nearby = { ...draft }
    delete nearby[target.fieldKey]
    return {
      scopeType: 'project',
      scopeId: workspace.project.id,
      sectionLabel: '待保存项目信息',
      targetLabel: draft.title || workspace.project.title,
      fieldKey: target.fieldKey,
      fieldLabel: target.fieldLabel || target.fieldKey,
      currentValue: String(draft[target.fieldKey] || ''),
      nearbyContext: JSON.stringify(nearby),
      boundaries: `这是尚未保存的项目表单。本次候选必须以待保存题材“${draft.genre || '未指定'}”为准；只返回可直接填入当前字段的最终文本，不解释流程，不沿用正式项目中已经被本表单替换的旧题材。`,
    }
  }
  if (step.task === 'planning_field') {
    return {
      scopeType: target.scopeType || 'project',
      scopeId: target.scopeId || workspace.project.id,
      sectionLabel: '当前编辑表单',
      targetLabel: target.fieldLabel || '当前草稿',
      fieldKey: target.fieldKey,
      fieldLabel: target.fieldLabel || target.fieldKey,
      currentValue: String(target.draftValue || ''),
      nearbyContext: '',
      boundaries: '这是尚未保存的编辑器草稿。只返回当前字段可填入的候选文本，不把草稿内容升级为已确认项目事实。',
    }
  }
  return undefined
}

/**
 * 创建候选写入服务（负责受保护文本校验及多类型 Agent 候选落库）。
 */
export function createCandidateApplicator({
  openDatabase,
  createAuthoringRepository,
  getAgentRun,
  applyStoryChangeSet,
  applyPlanningFoundationBundle,
  loadPlanningCenter,
  savePlanningDocument,
  updatePlanningEntity,
  updateChapter,
  getWorkspaceChapter,
  createRevision,
  createKnowledgeCandidate,
  getGenerationRecord,
  createQualityReport,
  deterministicQualityChecks,
  qualityEvidenceExecution,
  manuscriptLengthRange,
}) {
  function rewriteProtectedPassages(task, intent, projectId, chapter) {
    if (task !== 'chapter' || intent !== 'rewrite' || !chapter?.id) return []
    const digest = createHash('sha256').update(chapter.manuscript || '').digest('hex')
    return createAuthoringRepository(openDatabase()).protections({ projectId, chapterId: chapter.id })
      .filter(range => range.source_digest === digest).map(range => range.text)
  }

  async function applyAgentCandidate({ run, candidate, applyOptions = {} }) {
    const refreshedRun = getAgentRun(run.id)
    const sourceStep = refreshedRun?.steps.find((step) => step.id === candidate.stepId)
    const inlineTarget = run.workflowId === 'inline-action' ? sourceStep?.input?.target || null : null
    const inlineIntent = run.workflowId === 'inline-action' ? sourceStep?.input?.intent || 'draft' : 'draft'
    if (candidate.artifactType === 'renderer_draft') return
    if (candidate.artifactType === 'story_change_set') {
      const changeSetId = inlineTarget?.targetId || ''
      if (!changeSetId) throw new Error('设定联动候选缺少变更集目标')
      applyStoryChangeSet({ changeSetId, excludeAgentCandidateId: candidate.id })
      return
    }
    if (candidate.artifactType === 'foundation_bundle') {
      applyPlanningFoundationBundle({ projectId: run.projectId, ...candidate.payload })
      return
    }
    if (candidate.artifactType === 'planning_document_bundle') {
      if (inlineTarget?.kind !== 'planning_document_bundle') throw new Error('整页候选缺少规划文档目标')
      const planningCenter = loadPlanningCenter(run.projectId)
      const document = planningCenter.documents?.[inlineTarget.targetId]
      if (!document) throw new Error('整页候选对应的规划文档不存在')
      const fields = Array.isArray(candidate.payload?.fields) ? candidate.payload.fields : []
      const requestedKeys = Array.isArray(applyOptions.fieldKeys) && applyOptions.fieldKeys.length
        ? new Set(applyOptions.fieldKeys.map(String))
        : new Set(fields.map((field) => field.key))
      const selected = fields.filter((field) => requestedKeys.has(field.key))
      if (!selected.length) throw new Error('请至少选择一个需要写入的字段')
      const content = { ...(document.content || {}) }
      selected.forEach((field) => { content[field.key] = String(field.candidateValue || '').trim() })
      savePlanningDocument({ projectId: run.projectId, kind: inlineTarget.targetId, content })
      return
    }
    if (candidate.artifactType === 'planning_entity_bundle') {
      if (inlineTarget?.kind !== 'planning_entity_bundle') throw new Error('整卡候选缺少规划卡片目标')
      const planningCenter = loadPlanningCenter(run.projectId)
      const entity = [...(planningCenter.characters || []), ...(planningCenter.worldElements || []), ...(planningCenter.volumes || [])]
        .find((item) => item.id === inlineTarget.targetId)
      if (!entity) throw new Error('整卡候选对应的规划卡片不存在')
      const fields = Array.isArray(candidate.payload?.fields) ? candidate.payload.fields : []
      const requestedKeys = Array.isArray(applyOptions.fieldKeys) && applyOptions.fieldKeys.length
        ? new Set(applyOptions.fieldKeys.map(String))
        : new Set(fields.map((field) => field.key))
      const selected = fields.filter((field) => requestedKeys.has(field.key))
      if (!selected.length) throw new Error('请至少选择一个需要写入的字段')
      const data = {}
      let title
      selected.forEach((field) => {
        if (field.key === 'title') title = String(field.candidateValue || '').trim()
        else data[field.key] = String(field.candidateValue || '').trim()
      })
      updatePlanningEntity({ id: entity.id, ...(title ? { title } : {}), data })
      return
    }
    if (candidate.artifactType === 'planning_chapter_bundle') {
      if (inlineTarget?.kind !== 'planning_chapter_bundle') throw new Error('整章规划候选缺少章节目标')
      const planningCenter = loadPlanningCenter(run.projectId)
      const chapter = planningCenter.chapters.find((item) => item.id === inlineTarget.targetId)
      if (!chapter) throw new Error('整章规划候选对应的章节不存在')
      const fields = Array.isArray(candidate.payload?.fields) ? candidate.payload.fields : []
      const requestedKeys = Array.isArray(applyOptions.fieldKeys) && applyOptions.fieldKeys.length
        ? new Set(applyOptions.fieldKeys.map(String))
        : new Set(fields.map((field) => field.key))
      const selected = fields.filter((field) => requestedKeys.has(field.key))
      if (!selected.length) throw new Error('请至少选择一个需要写入的章节规划字段')
      const card = { ...(chapter.card || {}) }
      let scenePlan
      selected.forEach((field) => {
        const value = String(field.candidateValue || '').trim()
        if (field.key === 'scenePlan') scenePlan = value
        else card[field.key] = value
      })
      updateChapter({ id: chapter.id, card, ...(scenePlan === undefined ? {} : { scenePlan }) })
      return
    }
    if (candidate.artifactType === 'planning_field') {
      const text = String(candidate.payload?.text || '').trim()
      if (!text || !inlineTarget) throw new Error('规划字段候选缺少目标或内容')
      const planningCenter = loadPlanningCenter(run.projectId)
      if (inlineTarget.kind === 'planning_document') {
        const document = planningCenter.documents?.[inlineTarget.targetId]
        if (!document) throw new Error('规划文档不存在')
        savePlanningDocument({
          projectId: run.projectId,
          kind: inlineTarget.targetId,
          content: { ...(document.content || {}), [inlineTarget.fieldKey]: text },
        })
        return
      }
      if (inlineTarget.kind === 'planning_entity') {
        const entity = [...(planningCenter.characters || []), ...(planningCenter.worldElements || []), ...(planningCenter.volumes || [])]
          .find((item) => item.id === inlineTarget.targetId)
        if (!entity) throw new Error('规划对象不存在')
        updatePlanningEntity(inlineTarget.fieldKey === 'title'
          ? { id: entity.id, title: text }
          : { id: entity.id, data: { [inlineTarget.fieldKey]: text } })
        return
      }
      if (inlineTarget.kind === 'chapter_field') {
        const chapter = getWorkspaceChapter({ projectId: run.projectId, chapterId: inlineTarget.targetId })
        if (!chapter) throw new Error('章节不存在')
        updateChapter(inlineTarget.fieldKey === 'title'
          ? { id: chapter.id, title: text }
          : { id: chapter.id, card: { ...(chapter.card || {}), [inlineTarget.fieldKey]: text } })
        return
      }
      throw new Error('规划字段候选目标不支持持久化')
    }
    if (candidate.artifactType === 'chapter_card') {
      updateChapter({
        id: run.chapterId,
        card: {
          ...candidate.payload,
          boundaryMode: candidate.payload.boundaryMode || (run.creativePack?.version === '1.3.0' ? 'semantic' : 'exact'),
          targetLength: manuscriptLengthRange(run.modelRoutes?.targetLength)?.target || 2000,
        },
      })
      return
    }
    if (candidate.artifactType === 'scene_plan') {
      updateChapter({ id: run.chapterId, scenePlan: candidate.payload })
      return
    }
    if (candidate.artifactType === 'manuscript') {
      const chapter = getWorkspaceChapter({ projectId: run.projectId, chapterId: run.chapterId })
      const generated = String(candidate.payload.manuscript || '')
      const offset = Math.max(0, Math.min(Number(inlineTarget?.cursorOffset ?? chapter?.manuscript?.length ?? 0), String(chapter?.manuscript || '').length))
      const manuscript = inlineIntent === 'continue'
        ? String(chapter?.manuscript || '').slice(0, offset) + generated + String(chapter?.manuscript || '').slice(offset)
        : generated
      const protectedRanges = createAuthoringRepository(openDatabase()).protections({ projectId: run.projectId, chapterId: run.chapterId })
        .filter(item => item.source_digest === createHash('sha256').update(String(chapter?.manuscript || '')).digest('hex'))
      assertProtectedText(manuscript, protectedRanges)
      if (chapter?.manuscript !== manuscript) {
        createRevision({ chapterId: run.chapterId, content: chapter?.manuscript || '', source: 'before-agent-accept' })
        updateChapter({ id: run.chapterId, manuscript })
      }
      return
    }
    if (candidate.artifactType === 'manuscript_selection') {
      const chapter = getWorkspaceChapter({ projectId: run.projectId, chapterId: run.chapterId })
      if (!chapter || !inlineTarget) throw new Error('局部重写缺少章节目标')
      const source = String(chapter.manuscript || '')
      const from = Math.max(0, Math.min(Number(inlineTarget.selectionFrom), source.length))
      const to = Math.max(from, Math.min(Number(inlineTarget.selectionTo), source.length))
      const replacement = String(candidate.payload?.text || '')
      const manuscript = source.slice(0, from) + replacement + source.slice(to)
      const protectedRanges = createAuthoringRepository(openDatabase()).protections({ projectId: run.projectId, chapterId: run.chapterId })
        .filter(item => item.source_digest === createHash('sha256').update(source).digest('hex'))
      assertProtectedText(manuscript, protectedRanges)
      createRevision({ chapterId: run.chapterId, content: source, source: 'before-agent-selection-accept' })
      updateChapter({ id: run.chapterId, manuscript })
      return
    }
    if (candidate.artifactType === 'chapter_state') {
      createKnowledgeCandidate({
        projectId: run.projectId,
        chapterId: run.chapterId,
        task: 'chapter_state_extract',
        payload: candidate.payload,
        model: { provider: run.actualBackend || run.executionMode },
      })
      return
    }
    if (candidate.artifactType === 'continuity_audit') {
      createKnowledgeCandidate({
        projectId: run.projectId,
        chapterId: run.chapterId,
        task: 'continuity_audit',
        payload: candidate.payload,
        model: { provider: run.actualBackend || run.executionMode },
      })
      return
    }
    if (candidate.artifactType === 'quality_review') {
      const sourceGeneration = getGenerationRecord(inlineTarget?.sourceGenerationId || '')
      if (!sourceGeneration || sourceGeneration.projectId !== run.projectId) throw new Error('质量评审缺少有效生成记录')
      const chapter = getWorkspaceChapter({ projectId: run.projectId, chapterId: run.chapterId })
      const codexBackends = new Set(['codex_acp', 'codex_exec', 'qoder_acp', 'claude_sdk', 'grok_acp', 'antigravity_acp'])
      const sourceRemote = codexBackends.has(sourceGeneration.executionBackend)
        || qualityEvidenceExecution(sourceGeneration, 'remote') === 'remote'
      const reviewerRemote = codexBackends.has(candidate.evidence?.executionBackend)
      createQualityReport({
        projectId: run.projectId,
        chapterId: run.chapterId,
        generationRecordId: sourceGeneration.id,
        deterministicChecks: deterministicQualityChecks({
          task: sourceGeneration.task,
          output: sourceGeneration.output,
          chapter,
          targetLength: run.modelRoutes?.targetLength,
        }),
        modelReview: candidate.payload,
        execution: sourceRemote && reviewerRemote ? 'remote' : 'mock',
        repaired: sourceGeneration.intent === 'repair',
      })
      return
    }
    throw new Error(`候选类型暂不支持写入：${candidate.artifactType}`)
  }

  return {
    rewriteProtectedPassages,
    applyAgentCandidate,
  }
}
