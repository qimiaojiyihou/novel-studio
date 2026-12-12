import { ensureAntigravityProject } from './antigravity-project.js'
import { findWindowsAntigravity } from './antigravity-desktop.js'
import { taskAgentProfile, isTaskAgent, taskAgentProviderName, taskAgentProfileId } from './task-agent-profiles.js'
import { PROMPT_SNAPSHOT_SCHEMA_VERSION } from './prompt-templates.js'
import { loadSceneForeshadows, createManuscriptRecall } from './scene-foreshadow.js'
import { chapterWritingScenes, compileChapterScene } from './chapter-scene-writing.js'
import { loadWorldStateBeforeChapter } from './world-state-ledger.js'
import { GEMINI_PROSE_DIRECTION, geminiDraftProfile, geminiProsePolishConfig } from './gemini-draft.js'
import { selectVoiceSamples, voicePassage } from './reference-voice.js'
import { app, BrowserWindow, dialog, ipcMain, Menu, shell, safeStorage } from 'electron'
import { createReaderPublisher } from './reader-publisher.js'
import { applicationMenuTemplate } from './application-menu.js'
import { CREATIVE_BUILD_ID } from './build-info.js'
import { collaborativeAgentProvider, collaborativeWorkflow, collaborativeProfile, COLLABORATIVE_STAGES, COLLABORATIVE_WORKFLOW_ID } from './collaborative-writing.js'
import { deleteProjectOffMainThread } from './project-deletion.js'
import { runStorageMaintenanceBatch, runAutomaticHistoryCleanup } from './storage-maintenance-runner.js'
import { readHistoryCleanupSettings, saveHistoryCleanupSettings, historyCleanupDue } from './automatic-history-cleanup.js'
import { readStorageConfig, writeStorageConfig, queueStorageMigration, cancelStorageMigration, commitStorageMigration } from './storage-location.js'
import { runStorageMigration } from './storage-migration-runner.js'
import { CreativeInterface, CreativeMutationQueue } from './creative-interface.js'
import { readCreativeSnapshot } from './creative-snapshot.js'
import { createLibraryInterface } from './library-interface.js'
import { startCreativeServer } from './creative-server.js'
import { backup } from 'node:sqlite'
import path from 'node:path'
import fs from 'node:fs'
import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import os from 'node:os'
import { CodexComponentManager, CodexModelCatalog } from './codex-component-manager.js'
import { randomBytes, createHash } from 'node:crypto'
import { createCreativePackRepository, OFFICIAL_PACK_ID } from './creative-pack.js'
import { ChapterFinalizer, createFinalizationRepository } from './chapter-finalization.js'
import { createZhuqueDetectionService, zhuqueRepairContext } from './zhuque-detection.js'
import { exportZhuqueReport } from './zhuque-export.js'
import { createChapterAmendmentRepository } from './chapter-amendment.js'
import { createManualFinalizationRepository } from './chapter-manual-finalization.js'
import { contextDependencyDigest, recordCreativeDependencies, invalidateCreativeDependencies } from './creative-context.js'
import { buildContextDelta } from './context-reuse.js'
import { AgentEventBuffer } from './agent-event-buffer.js'
import { createAuthoringRepository } from './authoring-repository.js'
import { sentReferenceRules } from './reference-rules.js'
import { createReferenceNovelRepository } from './reference-novels.js'
import { readReferenceNovel, readReferenceText, readUploadedReference, browseReferenceNovel } from './reference-import.js'
import { TEXT_PATCH_SCHEMA, inlineRevisionMessages } from './manuscript-patches.js'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  archiveProject,
  applyPlanningFoundationBundle,
  addQualityHumanReview,
  appendInlineAgentRevision,
  buildGenerationContext,
  bindPromptTemplate,
  cancelPendingAgentCandidates,
  createChapter,
  createAgentCandidate,
  saveAgentDiscussion,
  createAgentRun,
  createInlineAgentRun,
  createApprovalRequest,
  createBenchmarkRun,
  createCharacterRelationship,
  createStoryArc,
  createStoryArcBeat,
  createStoryChangeSet,
  createKnowledgeItem,
  createKnowledgeCandidate,
  createPlanningCandidate,
  createPlanningEntity,
  createProject,
  createRevision,
  createQualityReport,
  deleteChapter,
  deleteCharacterRelationship,
  deleteStoryArc,
  deleteStoryArcBeat,
  deleteKnowledgeItem,
  deleteModelProfile,
  deletePlanningEntity,
  duplicateChapter,
  finishGenerationRecord,
  finishBenchmarkStep,
  exportProjectBackup,
  getDatabaseInfo,
  getLibraryDirectory,
  getGenerationRecord,
  getAgentRun,
  getAgentRunPack,
  getApprovalRequest,
  getBenchmarkRun,
  getQualityReport,
  getStoryChangeModelContext,
  getStoryChangeSet,
  getQualityReportByGeneration,
  getBlindQualityReviewPacket,
  getModelApiKey,
  getZhuqueApiKey,
  getZhuqueKeysStatus,
  listGenerationRecords,
  getProjectUsageSummary,
  listAgentEvents,
  listAgentRuns,
  listApprovalRequests,
  listBenchmarkRuns,
  listQualityReports,
  listProjects,
  listStoryChangeSets,
  listRevisions,
  markAgentCandidateStale,
  loadPromptCenter,
  loadPlanningCenter,
  loadKnowledgeCenter,
  loadContextManager,
  loadModelSettings,
  loadCodexSettings,
  loadWorkspace,
  loadWorkspaceCatalog,
  getWorkspaceChapter,
  loadWorkspaceSnapshot,
  importManuscriptData,
  openDatabase,
  reorderChapters,
  reorderKnowledgeItems,
  reorderPlanningEntities,
  rebuildContextMemories,
  resolvePromptContext,
  restoreProject,
  restoreRevision,
  restoreProjectBackupData,
  resolvePlanningCandidate,
  resolveContinuityCheck,
  resolveKnowledgeCandidate,
  resolveKnowledgeItemCandidate,
  savePlanningDocument,
  savePromptAddon,
  savePromptTemplate,
  saveStyleProfile,
  saveModelProfile,
  addZhuqueApiKey,
  selectZhuqueApiKey,
  removeZhuqueApiKey,
  saveAgentSession,
  saveCodexSettings,
  startGenerationRecord,
  startBenchmarkStep,
  updateChapter,
  updateAgentRun,
  updateAgentStep,
  updateBenchmarkRun,
  updateCharacterRelationship,
  updateStoryArc,
  updateStoryArcBeat,
  updateKnowledgeItem,
  updateKnowledgeItemCandidate,
  updateProject,
  updatePlanningEntity,
  updateTaskRoute,
  updateContextProfile,
  refreshContinuityChecks,
  syncKnowledgeSources,
  setPromptAddonBinding,
  appendAgentEvent,
  completeApprovalRequest,
  expirePendingApprovalRequests,
  resolveAgentCandidate,
  retireAgentManuscriptCandidate,
  resolveApprovalRequest,
  attachStoryChangeAnalysis,
  applyStoryChangeSet,
  revertStoryChangeSet,
  updateStoryChangeSelection,
  updateStoryChangeStatus,
} from './database.js'
import { probeModelCapabilities } from './model-adapter.js'
import { createModelGateway } from './model-gateway.js'
import { normalizedTemplate, compilePrompt } from './prompt-compiler.js'
import {
  buildReadinessReport,
  deterministicQualityChecks,
  qualityEvidenceExecution,
} from './creative-quality.js'
import { AgentRuntime, manuscriptLengthRange } from './agent-runtime.js'
import { CodexAgentGateway, inspectCodexRuntime, inspectCodexUpdateAdapter } from './codex-agent-gateway.js'
import { QoderAgentGateway, inspectQoderRuntime } from './qoder-agent-gateway.js'
import { AntigravityAgentGateway, inspectAntigravityRuntime } from './antigravity-agent-gateway.js'
import { GrokAgentGateway, inspectGrokRuntime } from './grok-agent-gateway.js'
import { ClaudeAgentGateway, inspectClaudeRuntime } from './claude-agent-gateway.js'
import { bookModelRepository, bookRouting, effectiveAgentSettings, effectiveModelSettings } from './book-model-routing.js'
import { AgentGatewayRouter, agentProviderLabel, agentProviderModel, agentProviderReasoningEffort, agentProviderBackend, normalizeAgentProvider, agentRunSettings } from './agent-gateway-router.js'
import { createCodexBookWorkspace, createCodexProjectMirror, findCodexBookWorkspace, removeCodexBookWorkspace } from './codex-project-mirror.js'
import { codexTaskDisplayTitle } from './codex-task-label.js'
import { projectForInlineTarget, sanitizeProjectDraftContext, isReferenceDraftTarget } from './inline-creative.js'
import { WorkDesignSync } from './work-design-sync.js'
import {
  outputSchemaForTask,
  codexGenerationOutput,
  inlinePlanningInput,
  createCandidateApplicator,
} from './services/candidate-applicator.js'
import { createBenchmarkRunner } from './services/benchmark-runner.js'
import { createProjectIoService } from './services/project-io.js'
import { createReferenceWorkflows } from './services/reference-workflows.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
let goServiceProcess = null
let goServiceStatus = 'not-started'
let goServiceBaseUrl = ''
let goServiceAuthToken = ''
let mainWindow = null
let closeResponsePending = false
let quitWasRequested = false
let codexGateway = null
let codexComponents = null
let codexModelCatalog = null
let codexComponentTimer = null
let qoderGateway = null
let antigravityGateway = null
let grokGateway = null
let claudeGateway = null
let agentGateway = null
let agentRuntime = null
let idleInlineTimer = null
let storageMaintenanceTimer = null
let storageMaintenanceStopped = false
let lastForegroundWriteAt = 0
let storageRestartRequested = false
let storageMigrationInProgress = false
let applicationDatabaseReady = false
let idleInlineSweepRunning = false
let chapterFinalizer = null
let creativeInterface = null
let creativeServer = null
let workDesignSync = null
let zhuqueDetectionService = null
let readerPublisher = null
let readerSyncTimer = null

function readerPublication() {
  if (!readerPublisher) readerPublisher = createReaderPublisher(openDatabase(), {
    encrypt(value) {
      if (!safeStorage.isEncryptionAvailable()) throw new Error('系统密钥加密暂不可用，请稍后重试')
      return safeStorage.encryptString(value).toString('base64')
    },
    decrypt(value) { return safeStorage.decryptString(Buffer.from(value, 'base64')) },
  })
  return readerPublisher
}

function zhuqueDetection() {
  if (!zhuqueDetectionService) zhuqueDetectionService = createZhuqueDetectionService(openDatabase(), { getApiKey: getZhuqueApiKey })
  return zhuqueDetectionService
}
const creativeMutationQueue = new CreativeMutationQueue()
const creativeHandlers = new Map()
const desktopHandlers = new Map()
const nativeIpcMain = ipcMain
const codexSessionModelApprovalProjects = new Set()

const modelGateway = createModelGateway({
  createTaskAgent: provider => {
    const normalized = taskAgentProviderName(provider) || provider
    if (normalized === 'antigravity') return new AntigravityAgentGateway({ settingsProvider: loadCodexSettings })
    if (normalized === 'claude') return new ClaudeAgentGateway({ settingsProvider: loadCodexSettings })
    if (normalized === 'grok') return new GrokAgentGateway({ settingsProvider: loadCodexSettings })
    if (normalized === 'qoder') return new QoderAgentGateway({ settingsProvider: loadCodexSettings })
    return new CodexAgentGateway({ appPath: path.join(__dirname, '..'), resourcesPath: process.resourcesPath, managedRoot: codexComponents?.selectedRoot() })
  },
  getGoRuntime: () => ({
    status: goServiceStatus,
    baseUrl: goServiceBaseUrl,
    authToken: goServiceAuthToken,
  }),
  onGoUnavailable: (error) => {
    console.error('[GoService] gateway unavailable, using embedded adapter', error)
    goServiceBaseUrl = ''
    setGoServiceStatus('error')
  },
})

function publishCodexEvent(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload)
}

function agentRepositoryApi() {
  return {
    createRun: createAgentRun,
    createInlineRun: createInlineAgentRun,
    appendInlineRevision: appendInlineAgentRevision,
    getRun: getAgentRun,
    getRunPack: getAgentRunPack,
    listRuns: listAgentRuns,
    updateRun: updateAgentRun,
    updateStep: updateAgentStep,
    createCandidate: createAgentCandidate,
    saveDiscussion: saveAgentDiscussion,
    resolveCandidate: resolveAgentCandidate,
    retireManuscriptCandidate: retireAgentManuscriptCandidate,
    markCandidateStale: markAgentCandidateStale,
    cancelPendingCandidates: cancelPendingAgentCandidates,
    upsertSession: saveAgentSession,
    appendEvent: appendAgentEvent,
    listEvents: listAgentEvents,
    createApproval: createApprovalRequest,
    listApprovals: listApprovalRequests,
    resolveApproval: resolveApprovalRequest,
    completeApproval: completeApprovalRequest,
  }
}

function mirrorForRun(run) {
  const workspace = loadWorkspaceSnapshot(run.projectId)
  const inlineTarget = run.workflowId === 'inline-action' ? run.steps?.at(-1)?.input?.target : null
  const mirrorWorkspace = inlineTarget?.kind === 'project_brief_draft'
    ? { ...workspace, project: projectForInlineTarget(workspace.project, inlineTarget) }
    : workspace
  return createCodexProjectMirror({
    baseDirectory: getLibraryDirectory(),
    agentRun: run,
    workspace: mirrorWorkspace,
    codexProject: workspace.project,
    planningCenter: loadPlanningCenter(run.projectId),
    knowledgeCenter: loadKnowledgeCenter(run.projectId),
    creativePack: getAgentRunPack(run.id),
    // fs.cpSync does not copy ASAR directories; packaged mirror inputs must be physical resources.
    skillSourceDirectory: path.join(app.isPackaged ? process.resourcesPath : path.join(__dirname, '..'), 'skills', 'novel-studio-creator'),
  })
}

async function prepareBookOperator(projectId, provider) {
  const project = listProjects().find((item) => item.id === projectId)
  if (!project) throw new Error('项目不存在')
  const workspace = createCodexBookWorkspace({ baseDirectory: getLibraryDirectory(), project, provider })
  const setupModule = app.isPackaged
    ? path.join(process.resourcesPath, 'scripts', 'setup-operator-workspace.mjs')
    : path.join(__dirname, '..', 'scripts', 'setup-operator-workspace.mjs')
  const { setupOperatorWorkspace } = await import(pathToFileURL(setupModule).href)
  const operator = await setupOperatorWorkspace({
    workspace: workspace.root,
    interfaceDirectory: path.join(app.getPath('userData'), 'creative-interface'),
  })
  return { root: workspace.root, title: project.title, projectId: operator.projectId, operator: { projectId: operator.projectId, clientId: operator.clientId, taskGuide: operator.taskGuide, changedFiles: operator.changedFiles } }
}

function repairMissingCodexBookWorkspaces() {
  const baseDirectory = getLibraryDirectory()
  for (const project of listProjects()) for (const provider of ['codex', 'claude', 'grok', 'antigravity']) {
    if (findCodexBookWorkspace({ baseDirectory, projectId: project.id, provider })) continue
    try {
      createCodexBookWorkspace({ baseDirectory, project, provider })
    } catch (error) {
      console.warn(`[Codex] 修复《${project.title}》书籍工作区失败：${error.message}`)
    }
  }
}

const { rewriteProtectedPassages, applyAgentCandidate } = createCandidateApplicator({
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
})

const {
  runBenchmark,
  pauseBenchmark,
  resumeBenchmark,
  cancelBenchmark,
} = createBenchmarkRunner({
  getAppPath: () => app.getAppPath(),
  fallbackRootDir: path.join(__dirname, '..'),
  createBenchmarkRun,
  getBenchmarkRun,
  updateBenchmarkRun,
  startBenchmarkStep,
  finishBenchmarkStep,
  loadModelSettings,
  loadWorkspaceSnapshot,
  loadPlanningCenter,
  loadKnowledgeCenter,
  updateChapter,
  updatePlanningEntity,
  savePlanningDocument,
  createKnowledgeCandidate,
  resolveKnowledgeCandidate,
  listQualityReports,
  runGenerationTask: (event, payload, options) => runGenerationTask(event, payload, options),
  reviewGenerationQuality: (event, payload, options) => reviewGenerationQuality(event, payload, options),
  cancelModelTask: (taskId) => modelGateway.cancel(taskId),
})

const { exportProjectFile, importProjectFile } = createProjectIoService({
  dialogOptions: (method, options) => dialogOptions(method, options),
  loadWorkspace,
  exportProjectBackup,
  restoreProjectBackupData,
  importManuscriptData,
})

const {
  runReferenceComparison,
  stopReferenceComparison,
  analyzeImportedReferences,
} = createReferenceWorkflows({
  openDatabase,
  getUserDataPath: () => app.getPath('userData'),
  bookAgentSettings: (projectId) => bookAgentSettings(projectId),
  bookModels: (projectId) => bookModels(projectId),
  getModelApiKey,
  getCodexGateway: () => codexGateway,
  getModelGateway: () => modelGateway,
  runGenerationTask: (event, payload, options) => runGenerationTask(event, payload, options),
})

async function prepareCodexPrompt({ run, step, extra = {} }) {
  const inlineAction = run.workflowId === 'inline-action' ? step.input || {} : null
  const referenceAnalysis = isReferenceDraftTarget(inlineAction?.target)
  const workspace = referenceAnalysis
    ? { project: openDatabase().prepare('SELECT * FROM projects WHERE id=?').get(run.projectId), chapters: [] }
    : loadWorkspaceSnapshot(run.projectId)
  const chapter = workspace.chapters.find((item) => item.id === run.chapterId) || workspace.chapters[0]
  const planningCenter = referenceAnalysis ? null : loadPlanningCenter(run.projectId)
  const knowledgeCenter = referenceAnalysis ? null : loadKnowledgeCenter(run.projectId)
  const promptContext = referenceAnalysis ? {} : run.frozenContext?.prompts?.[step.task] || resolvePromptContext({
    projectId: run.projectId,
    chapterId: run.chapterId,
    task: step.task,
  })
  const lockedPack = getAgentRunPack(run.id)
  if (lockedPack) promptContext.creativePack = { ...run.creativePack, prompt: lockedPack.prompts?.[step.task], manifest: lockedPack.manifest }
  const intent = extra.collaborativeRepair ? 'repair' : inlineAction?.sourceMode === 'plan' ? 'draft' : inlineAction?.intent || (step.task === 'quality_review' ? 'analysis' : 'draft')
  const localRevision = inlineAction?.patchSource && inlineAction.modificationScope?.kind !== 'whole'
    ? { text: inlineAction.patchSource.text, scope: inlineAction.modificationScope }
    : undefined
  const inlineRevision = inlineAction?.revision || null
  const codexSettings = bookAgentSettings(run.projectId)
  const agentProvider = normalizeAgentProvider(run.modelRoutes?.agentProvider ?? codexSettings?.agentProvider)
  const codexModel = run.modelRoutes?.codexModel ?? agentProviderModel(codexSettings, agentProvider)
  const configuredLength = manuscriptLengthRange(run.modelRoutes?.targetLength)
  const scenes = chapterWritingScenes({ task: step.task, intent, chapter }, agentProvider, step)
  const geminiDraft = geminiDraftProfile({
    task: step.task, intent, sourceMode: inlineAction?.sourceMode, provider: agentProvider,
    model: codexModel, sceneCount: scenes.length, lengthRange: configuredLength, instruction: inlineAction?.instruction,
    revision: extra.collaborativeRepair || inlineAction?.revision || inlineAction?.patchSource || inlineAction?.conversationMode === 'discuss',
  })
  const lengthRange = geminiDraft?.lengthRange ?? configuredLength
  const geminiPolish = geminiProsePolishConfig({
    task: step.task,
    provider: agentProvider,
    model: codexModel,
    patchSource: Boolean(localRevision),
    conversationMode: inlineAction?.conversationMode,
    chapter,
    instruction: inlineRevision?.instruction || inlineAction?.instruction || step.input?.instruction || '',
    lengthRange,
  })
  const foreshadows = scenes.length ? loadSceneForeshadows(openDatabase(), run.projectId, chapter.chapter_no) : []
  const previousChapters = new Map(scenes.length ? workspace.chapters.filter(c => c.chapter_no < chapter.chapter_no).map(c => [c.chapter_no, c.manuscript]) : [])
  const recallManuscript = scenes.length ? createManuscriptRecall(previousChapters, planningCenter?.characters?.map(c => c.title)) : null
  const sceneProfile = scenes.length ? openDatabase().prepare('SELECT max_context_chars, context_budget_unlimited FROM context_profiles WHERE project_id=?').get(run.projectId) : null
  const sceneDependencies = scenes.length ? buildGenerationContext({
    projectId: run.projectId,
    chapterId: run.chapterId,
    creativePackVersion: run.creativePack?.version,
    instruction: step.input?.instruction || '',
    styleText: promptContext?.style?.mergedText,
    task: step.task,
    intent,
    ...(geminiDraft && { sourceMode: 'plan', excludeCurrentChapterStyleSamples: geminiDraft.excludeCurrentChapterStyleSamples }),
    sceneDependenciesOnly: true,
  }) : null
  const sceneStyleSamples = scenes.length ? (geminiDraft?.excludeCurrentChapterStyleSamples
    ? openDatabase().prepare('SELECT text, reason FROM author_style_samples WHERE project_id = ? AND active = 1 AND chapter_id IS NOT ? ORDER BY updated_at DESC LIMIT 4').all(run.projectId, chapter.id)
    : openDatabase().prepare('SELECT text, reason FROM author_style_samples WHERE project_id = ? AND active = 1 ORDER BY updated_at DESC LIMIT 4').all(run.projectId)) : []
  const sceneManualHandoffNote = scenes.length
    ? (sceneDependencies?.items?.find(item => item.targetKey.endsWith(':manual-handoff-index'))?.text || '')
    : ''
  const sceneWorldLedger = scenes.length
    ? loadWorldStateBeforeChapter(openDatabase(), run.projectId, chapter.chapter_no)
    : null
  const longContext = referenceAnalysis || scenes.length ? null : buildGenerationContext({
    projectId: run.projectId,
    chapterId: run.chapterId,
    creativePackVersion: run.creativePack?.version,
    chapterStateMode: run.modelRoutes?.chapterStateMode,
    instruction: step.input?.instruction || '',
    styleText: promptContext?.style?.mergedText,
    task: step.task,
    intent,
    sourceMode: inlineAction?.sourceMode,
    ...(geminiDraft && { excludeCurrentChapterStyleSamples: geminiDraft.excludeCurrentChapterStyleSamples }),
    localRevision,
  })
  const codexRunSettings = {
    agentProvider,
    model: codexModel,
    reasoningEffort: run.modelRoutes?.codexReasoningEffort ?? agentProviderReasoningEffort(codexSettings, agentProvider),
    fastMode: agentProvider === 'codex' && (run.modelRoutes?.codexFastMode ?? Boolean(codexSettings?.fastMode)),
    authMethod: ['antigravity','grok'].includes(agentProvider) ? 'cached_token' : run.modelRoutes?.codexAuthMethod ?? (agentProvider === 'claude' ? codexSettings?.claudeAuthMethod || 'cli' : codexSettings?.authMethod || 'chatgpt'),
  }
  const agentLabel = agentProviderLabel(codexRunSettings.agentProvider)
  const revisionCandidate = inlineRevision?.parentCandidateId
    ? run.candidates?.find((candidate) => candidate.id === inlineRevision.parentCandidateId)
    : null
  if (inlineRevision && !revisionCandidate) throw new Error('Codex 修改步骤缺少上一版候选')
  const target = inlineAction?.target || null
  const planningBundleSchemaValue = ['planning_document_bundle', 'planning_entity_bundle', 'planning_chapter_bundle'].includes(step.candidateType)
    ? outputSchemaForTask(getAgentRunPack(run.id), step.task, step.candidateType, target)
    : null
  const planningBundleContract = planningBundleSchemaValue
    ? `只返回一个 JSON 对象，不要使用 Markdown 代码围栏。结构必须严格符合：${JSON.stringify(planningBundleSchemaValue)}。fields 中每一项都是可直接写入对应字段的最终文本。`
    : ''
  const promptProject = projectForInlineTarget(workspace.project, target || {})
  const pendingProjectDraft = target?.kind === 'project_brief_draft'
    ? sanitizeProjectDraftContext(target.draftContext)
    : {}
  const rendererDraftContext = Object.keys(pendingProjectDraft).length ? pendingProjectDraft : null
  const effectiveLongContext = rendererDraftContext ? {
    ...longContext,
    text: [
      '【本次待保存项目资料】',
      `项目名称：${rendererDraftContext.title || workspace.project.title}`,
      `题材：${rendererDraftContext.genre || '未指定'}`,
      `一句话想法：${rendererDraftContext.idea || '尚未填写'}`,
      `项目文风：${rendererDraftContext.style || '尚未填写'}`,
      '以上内容只在本次编辑器候选中临时生效；其中待保存题材优先于正式项目的旧题材。',
    ].join('\n'),
  } : longContext
  const manuscript = String(chapter?.manuscript || '')
  const cursorOffset = Math.max(0, Math.min(Number(target?.cursorOffset ?? manuscript.length), manuscript.length))
  const selectionFrom = Math.max(0, Math.min(Number(target?.selectionFrom || 0), manuscript.length))
  const selectionTo = Math.max(selectionFrom, Math.min(Number(target?.selectionTo || 0), manuscript.length))
  const selectedSourceGeneration = target?.sourceGenerationId ? getGenerationRecord(target.sourceGenerationId) : null
  if (target?.sourceGenerationId && (!selectedSourceGeneration || selectedSourceGeneration.projectId !== run.projectId)) {
    throw new Error('待评审生成记录不存在或不属于当前项目')
  }
  const selectedQualityReport = target?.reportId ? getQualityReport(target.reportId) : null
  if (target?.reportId && (!selectedQualityReport || selectedQualityReport.projectId !== run.projectId)) {
    throw new Error('质量修复报告不存在或不属于当前项目')
  }
  if (selectedQualityReport && selectedSourceGeneration && selectedQualityReport.generationRecordId !== selectedSourceGeneration.id) {
    throw new Error('质量修复报告与来源生成记录不一致')
  }
  const selectedRepairIssues = selectedQualityReport
    ? selectedQualityReport.modelReview.issues.filter((issue) => target.issueIds?.includes(issue.id))
    : []
  if (intent === 'repair' && selectedQualityReport && !selectedRepairIssues.length) {
    throw new Error('质量修复至少需要选择一个报告问题')
  }
  const storyChangeContext = step.task === 'story_change'
    ? getStoryChangeModelContext(target?.targetId || '')
    : undefined
  const sourceGeneration = extra.sourceCandidate ? {
    id: extra.sourceCandidate.evidence?.generationRecordId || '',
    task: 'chapter',
    intent: 'draft',
    output: extra.sourceCandidate.payload?.manuscript || '',
  } : selectedSourceGeneration ? {
    id: selectedSourceGeneration.id,
    task: selectedSourceGeneration.task,
    intent: selectedSourceGeneration.intent,
    output: selectedSourceGeneration.output,
  } : undefined
  const repairInstruction = extra.structuredRepair
    ? `这是第 ${extra.structuredRepair.attempt} 次结构修复。上一结果不符合合同：${extra.structuredRepair.reason}。重新返回完整结果，不引用损坏输出。`
    : ''
  const qualityRepairInstruction = selectedRepairIssues.length
    ? `只修复以下已选质量问题，保留未涉及的事实、事件顺序、人物状态和章节结尾合同：\n${selectedRepairIssues.map((issue) => `- ${issue.category || issue.criterion}：${issue.repairInstruction || issue.criterion}`).join('\n')}`
    : ''
  const zhuqueRepair = target?.zhuqueDigest
    ? zhuqueRepairContext(zhuqueDetection().requireFreshResult({
      projectId: run.projectId, chapterId: run.chapterId, expectedDigest: target.zhuqueDigest,
    })) : null
  if (zhuqueRepair && (step.task !== 'chapter' || intent !== 'repair' || target?.kind !== 'manuscript')) {
    throw new Error('朱雀辅助改稿只支持当前章节正文的修复候选')
  }
  const lengthInstruction = lengthRange && step.task === 'chapter'
    ? `本章正文目标约 ${lengthRange.target} 个纯中文字符（不计标点与空白）。篇幅为编辑建议；按人物行动自然展开，不为凑字数重复解释，不因篇幅偏差自行重写。`
    : lengthRange && step.task === 'quality_review'
      ? `本章正文目标约 ${lengthRange.target} 个纯中文字符；篇幅偏差单列为编辑建议，不据此判断文学质量或要求整章重写。`
      : ''
  const inlineRevisionInstruction = inlineRevision ? [
    '这是同一就地 Codex 对话中的候选修改。',
    `作者的修改要求：${inlineRevision.instruction}`,
    `上一版候选（状态：${revisionCandidate.status}）：`,
    JSON.stringify(revisionCandidate.payload || {}, null, 2).slice(0, 100000),
    '请返回修改后的完整候选，保持当前任务的输出 Schema；不要只返回差异、解释或修改建议。未被作者点名的有效内容应尽量保留。',
  ].join('\n') : ''
  const compactRevisionInstruction = inlineRevision ? [
    '这是同一创作对话中的后续修改；上一版候选已经在当前会话历史中，不再重复发送。',
    `作者的修改要求：${inlineRevision.instruction}`,
    '返回修改后的完整候选并遵守当前输出 Schema。未被作者点名的有效内容应尽量保留。',
  ].join('\n') : ''
  const baseInstructionParts = [step.task === 'quality_review'
    ? '独立评审当前 AgentRun 的正文候选；隐藏自动分数之外的模型身份，只返回质量报告。'
    : step.task === 'story_change'
      ? '分析根设定对全书已确认内容的影响，只返回符合 StoryChangeSetCandidate Schema 的 JSON 变更集；不修改真实项目。'
    : step.candidateType === 'foundation_bundle'
      ? '初始化当前项目。严格按受保护 Foundation Bundle Schema 只返回一个 JSON 对象；只生成候选，不修改真实项目。'
      : step.candidateType === 'planning_document_bundle'
        ? `一次补全当前规划页的所有请求字段。${planningBundleContract}只生成一个整页候选，不修改真实项目。`
        : step.candidateType === 'planning_entity_bundle'
          ? `一次补全当前规划卡的所有请求字段。${planningBundleContract}只生成一个整卡候选，不修改真实项目。`
          : step.candidateType === 'planning_chapter_bundle'
            ? `一次补全当前章节规划的所有请求字段。${planningBundleContract}只生成一个整章规划候选，不修改真实项目。`
            : '在受控项目镜像中完成当前创作步骤；只生成候选，不修改真实项目。',
  rendererDraftContext
    ? `当前任务是在尚未保存的项目资料表单中生成“${target.fieldLabel || target.fieldKey}”。必须按待保存题材“${rendererDraftContext.genre || '未指定'}”创作；只输出字段最终内容，不要说明任务、流程、候选机制或是否写入项目。`
    : '',
  inlineRevision ? '' : inlineAction?.instruction || '',
  qualityRepairInstruction, zhuqueRepair?.instruction, lengthInstruction, repairInstruction].filter(Boolean)
  const promptInput = {
    task: step.task,
    sourceMode: extra.collaborativeRepair || inlineAction?.revision ? '' : inlineAction?.sourceMode || '',
    protectedPassages: rewriteProtectedPassages(step.task, intent, run.projectId, chapter),
    localRevision,
    sceneInstruction: inlineRevision?.instruction || inlineAction?.instruction || step.input?.instruction || '',
    ...(geminiDraft && { proseDirection: geminiDraft.proseDirection, sceneDraftProfile: geminiDraft.sceneDraftProfile }),
    intent,
    project: promptProject,
    chapter,
    planningCenter,
    knowledgeCenter,
    promptContext,
    longContext: effectiveLongContext,
    sourceGeneration,
    modelProfile: { id: `${codexRunSettings.agentProvider}-agent`, provider: codexRunSettings.agentProvider, name: `${agentLabel} Agent`, model: codexRunSettings.model },
    agentRunId: run.id,
    agentStepId: step.id,
    chapterStateMode: run.modelRoutes?.chapterStateMode,
    workflow: { id: run.workflowId },
    creativeExecution: inlineAction ? {
      projectDefault: workspace.project.default_execution_mode,
      requested: 'codex',
      override: workspace.project.default_execution_mode !== 'codex',
      intent,
      target,
      revision: inlineRevision || undefined,
    } : undefined,
    promptProfile: target?.promptProfile || '',
    rewriteMode: target?.kind === 'manuscript_selection' ? target.promptProfile : '',
    selectedText: target?.kind === 'manuscript_selection' ? manuscript.slice(selectionFrom, selectionTo) : '',
    manuscriptPrefix: intent === 'continue' ? manuscript.slice(0, cursorOffset) : '',
    manuscriptSuffix: intent === 'continue' ? manuscript.slice(cursorOffset) : '',
    sourceText: extra.collaborativeRepair?.original.payload.manuscript || (intent === 'rewrite' || intent === 'repair' ? manuscript : ''),
    repairIssues: extra.collaborativeRepair?.issues || zhuqueRepair?.issues || selectedRepairIssues,
    deterministicChecks: selectedSourceGeneration && step.task === 'quality_review'
      ? deterministicQualityChecks({ task: selectedSourceGeneration.task, output: selectedSourceGeneration.output, chapter, targetLength: run.modelRoutes?.targetLength })
      : undefined,
    storyChangeContext,
    protectedOutputContract: planningBundleContract || undefined,
    planning: step.candidateType === 'foundation_bundle' ? {
      scopeType: 'project', fieldKey: 'foundationBundle', fieldLabel: '故事初始化组合', targetLabel: workspace.project.title,
      currentValue: '', nearbyContext: JSON.stringify({ genre: workspace.project.genre, idea: workspace.project.idea }),
      boundaries: '同时生成故事前提、阅读承诺、核心冲突、主角、关键世界硬规则和总纲；字段必须具体、可判定且能转化为人物行动。',
    } : inlineAction ? inlinePlanningInput({ step, workspace, planningCenter, chapter }) : undefined,
    instruction: [...baseInstructionParts, inlineRevisionInstruction, geminiDraft?.proseDirection || (geminiPolish ? GEMINI_PROSE_DIRECTION : ''),
      extra.collaborativeRepair ? '仅修复作者勾选的问题；保留其他情节、人物声音、有效句子和结局。返回完整候选正文。' : ''].filter(Boolean).join('\n'),
  }
  const sceneTemplate = scenes.length ? normalizedTemplate(step.task, promptContext) : null
  const compiled = scenes.length ? { messages: [], snapshot: {
    schemaVersion: PROMPT_SNAPSHOT_SCHEMA_VERSION,
    template: { id: sceneTemplate.id, name: sceneTemplate.name, task: step.task, version: sceneTemplate.version },
  } } : compilePrompt(promptInput)
  const previousStep = [...(run.steps || [])]
    .filter((candidateStep) => Number(candidateStep.position) < Number(step.position) && candidateStep.promptSnapshot?.contextSources?.length)
    .sort((left, right) => Number(right.position) - Number(left.position))[0]
  const conversationScopeKey = !geminiDraft && inlineAction?.conversationScope?.reusable ? inlineAction.conversationScope.key : ''
  const deltaContext = !scenes.length && !rendererDraftContext && conversationScopeKey ? buildContextDelta({
    currentContext: effectiveLongContext,
    previousSnapshot: previousStep?.promptSnapshot,
    conversationScopeKey,
    previousStepId: previousStep?.id || '',
  }) : null
  const continuationCompiled = deltaContext ? compilePrompt({
    ...promptInput,
    longContext: deltaContext,
    instruction: [...baseInstructionParts, compactRevisionInstruction].filter(Boolean).join('\n'),
  }) : null
  const displayTitle = codexTaskDisplayTitle({
    project: promptProject,
    chapter,
    planningCenter,
    run,
    step,
  })
  const patchVoice = scenes.length ? '' : [voicePassage(selectVoiceSamples(promptContext?.voiceLibrary, promptInput), promptContext?.voiceLibrary?.previousEnding), compiled.snapshot.detailDirection].filter(Boolean).join('\n')
  const executionMessages = inlineRevisionMessages({ voicePassage: patchVoice, action: inlineAction, context: effectiveLongContext, candidate: revisionCandidate, repairInstruction }) || compiled.messages
  const continuationMessages = deltaContext
    ? inlineRevisionMessages({ voicePassage: patchVoice, action: inlineAction, context: deltaContext, isDelta: true, repairInstruction }) || continuationCompiled?.messages || null
    : null
  compiled.snapshot.referenceRules = sentReferenceRules(executionMessages)
  compiled.snapshot.continuationReferenceRules = continuationMessages ? sentReferenceRules(continuationMessages) : []
  compiled.snapshot.messages = executionMessages
  compiled.snapshot.promptHash = createHash('sha256').update(JSON.stringify(executionMessages)).digest('hex')
  compiled.snapshot.modificationScope = inlineAction?.modificationScope || null
  compiled.snapshot.conversationMode = inlineAction?.conversationMode || 'modify'
  if (inlineAction?.conversationMode === 'discuss') {
    compiled.snapshot.voiceSamples = []
    compiled.snapshot.detailDirection = ''
  }
  compiled.snapshot.outputSchema = inlineAction?.conversationMode === 'discuss' ? { type: 'object', required: ['text'], properties: { text: { type: 'string' } } }
    : inlineAction?.patchSource && inlineAction.modificationScope?.kind !== 'whole' ? TEXT_PATCH_SCHEMA : outputSchemaForTask(lockedPack, step.task, step.candidateType, target)
  compiled.snapshot.reviewerLineage = run.modelRoutes?.finalizationId ? { finalizationId: run.modelRoutes.finalizationId, independentContext: true, parentRunId: run.parentRunId || null } : null
  compiled.snapshot.estimatedChars = executionMessages.reduce((sum, item) => sum + item.content.length, 0)
  compiled.snapshot.conversationScopeKey = conversationScopeKey
  compiled.snapshot.contextReuseEligible = Boolean(continuationMessages)
  compiled.snapshot.estimatedContinuationChars = continuationMessages?.reduce((sum, item) => sum + item.content.length, 0) || 0
  compiled.snapshot.continuationPromptHash = continuationMessages
    ? createHash('sha256').update(JSON.stringify(continuationMessages)).digest('hex')
    : ''
  const previousEnding = scenes.length ? workspace.chapters.find(item => item.chapter_no === chapter.chapter_no - 1)?.manuscript?.slice(-1800) || '' : ''
  // The parent is a local assembly record. Only its children are model requests.
  const recordSnapshot = scenes.length ? { schemaVersion: compiled.snapshot.schemaVersion, template: compiled.snapshot.template,
    sceneCount: scenes.length, messages: [], referenceRules: [], voiceSamples: [], estimatedChars: 0,
    contextSources: sceneDependencies?.sources || [], contextDiagnostics: sceneDependencies?.diagnostics || null } : compiled.snapshot
  const generationRecord = startGenerationRecord({
    taskId: `codex-${run.id}-${step.id}-${Date.now()}`,
    projectId: run.projectId,
    chapterId: run.chapterId,
    task: step.task,
    model: { provider: codexRunSettings.agentProvider, name: `${agentLabel} Agent`, model: codexRunSettings.model },
    promptSnapshot: recordSnapshot,
    request: {
      task: step.task,
      projectId: run.projectId,
      chapterId: run.chapterId,
      agentRunId: run.id,
      agentStepId: step.id,
      targetLength: lengthRange?.target || 0,
      intent,
      target: target || undefined,
      promptProfile: target?.promptProfile || '',
      codexDisplayTitle: displayTitle,
      conversationScopeKey: conversationScopeKey || undefined,
    },
    intent,
    parentGenerationId: revisionCandidate?.evidence?.generationRecordId || selectedSourceGeneration?.id || null,
    executionBackend: agentProviderBackend(codexRunSettings.agentProvider),
    agentRunId: run.id,
    agentStepId: step.id,
    retryOfId: extra.structuredRepair?.retryOfGenerationId || null,
  })
  return {
    sceneCount: scenes.length,
    ...(geminiPolish && { prosePolish: geminiPolish }),
    prepareScene: scenes.length ? (index, preceding, retryOfId, lengthDraft, precedingScenes) => {
      const sceneTitle = `${displayTitle} · 第${index + 1}场 ${String(scenes[index].title || `场景 ${index + 1}`).slice(0, 120)}`
      const snapshot = compileChapterScene({ input: promptInput, scenes, index, previousEnding, preceding, precedingScenes, lengthDraft, foreshadows, recallManuscript, previousManuscript: no => previousChapters.get(no),
        worldLedger: sceneWorldLedger, authorStyleSamples: sceneStyleSamples, manualHandoffNote: sceneManualHandoffNote,
        targetLength: lengthRange?.target, displayTitle: sceneTitle, outputSchema: compiled.snapshot.outputSchema,
        maxChars: sceneProfile?.context_budget_unlimited ? undefined : sceneProfile?.max_context_chars })
      snapshot.outputSchema = compiled.snapshot.outputSchema
      snapshot.displayTitle = sceneTitle
      const sceneRecord = startGenerationRecord({ taskId: `scene-${run.id}-${step.id}-${index}-${Date.now()}`,
        task: step.task, projectId: run.projectId, chapterId: run.chapterId, model: generationRecord.model,
        agentRunId: run.id, agentStepId: step.id, executionBackend: agentProviderBackend(codexRunSettings.agentProvider), intent, retryOfId,
        parentGenerationId: generationRecord.id, promptSnapshot: snapshot,
        request: { projectId: run.projectId, chapterId: run.chapterId, sceneNumber: index + 1 } })
      return { isolatedScene: true, displayTitle: sceneTitle,
        messages: snapshot.messages, continuationMessages: null, generationRecordId: sceneRecord.id, promptSnapshot: snapshot }
    } : undefined,
    messages: scenes.length ? [] : executionMessages,
    continuationMessages,
    outputSchema: inlineAction?.conversationMode === 'discuss' ? { type: 'object', required: ['text'], properties: { text: { type: 'string' } } }
      : inlineAction?.patchSource && inlineAction.modificationScope?.kind !== 'whole' ? TEXT_PATCH_SCHEMA
        : outputSchemaForTask(getAgentRunPack(run.id), step.task, step.candidateType, target),
    model: codexRunSettings.model,
    agentProvider: codexRunSettings.agentProvider,
    reasoningEffort: codexRunSettings.reasoningEffort,
    fastMode: Boolean(codexRunSettings.fastMode),
    authMethod: ['antigravity','grok'].includes(codexRunSettings.agentProvider) ? 'cached_token' : codexRunSettings.agentProvider === 'qoder'
      ? (process.env.QODER_PERSONAL_ACCESS_TOKEN ? 'environment' : 'qoder-login')
      : codexRunSettings.agentProvider === 'claude' ? (codexRunSettings.authMethod === 'environment' ? 'api-key' : 'claude-login')
      : (codexRunSettings.authMethod === 'environment' ? 'api-key' : 'chat-gpt'),
    displayTitle,
    generationRecordId: generationRecord.id,
    promptSnapshot: recordSnapshot,
  }
}

async function completeCodexGeneration({ prepared, result, error, status, attempt }) {
  if (!prepared?.generationRecordId) return
  finishGenerationRecord({
    id: prepared.generationRecordId,
    status,
    output: result ? codexGenerationOutput(result) : '',
    error: error?.message || '',
    attemptCount: attempt,
    events: (result?.events || []).slice(0, 200).map((event) => ({
      type: event.type || 'status',
      text: String(event.text || '').slice(0, 2000),
      createdAt: event.createdAt || '',
    })),
    executionBackend: result?.backend || agentProviderBackend(prepared.agentProvider),
    usage: result?.usage || null,
    executionSnapshot: {
      backend: result?.backend || agentProviderBackend(prepared.agentProvider),
      model: result?.modelSnapshot || null,
      fallbackReason: result?.fallbackReason || '',
      contextReuse: result?.contextReuse || 'full',
      usage: result?.usage || {},
      ...(result?.sceneRecords && { sceneRecords: result.sceneRecords }),
      ...(result?.lengthRepairNote && { lengthRepairNote: result.lengthRepairNote }),
      ...(result?.prosePolish && { prosePolish: result.prosePolish }),
      ...(result?.sentPromptHash && { sentPromptHash: result.sentPromptHash,
        sessionFingerprint: result.sessionId ? createHash('sha256').update(result.sessionId).digest('hex') : '' }),
    },
  })
}

async function runAgentAppModel({ run, step, eventContext, extra, signal }) {
  const taskId=`agent-${run.id}-${step.id}-${Date.now()}`
  const cancel=() => { void modelGateway.cancel(taskId) }
  signal?.addEventListener('abort',cancel,{once:true})
  try {
  if (signal?.aborted) throw new Error('创作任务已取消')
  if (step.task === 'quality_review') {
    const generationRecordId = extra.sourceCandidate?.evidence?.generationRecordId || step.input?.target?.sourceGenerationId
    if (!generationRecordId) throw new Error('应用模型质量评审缺少正文生成记录')
    const report = await reviewGenerationQuality(eventContext, {
      generationRecordId,
      reviewerProfileId: run.modelRoutes?.reviewerProfileId || run.modelRoutes?.modelProfileId || '',
      taskId,
      agentRunId: run.id,
      agentStepId: step.id,
      instruction: step.input?.instruction || '',
    })
    return {
      review: report.modelReview,
      generationRecordId: report.reviewerGenerationRecordId || '',
      qualityReportId: report.id,
      execution: report.execution || 'app_model',
    }
  }
  const repairInstruction = extra.structuredRepair
    ? `第 ${extra.structuredRepair.attempt} 次结构修复：${extra.structuredRepair.reason}。重新返回完整结果，不引用损坏输出。`
    : ''
  const lengthRange = manuscriptLengthRange(run.modelRoutes?.targetLength)
  const lengthInstruction = step.task === 'chapter' && lengthRange
    ? `正文目标约 ${lengthRange.target} 个纯中文字符（不计标点与空白）。按人物行动自然展开；篇幅偏差留给作者编辑，不为凑字数重复说明或自行循环重写。`
    : ''
  const inlineAction = run.workflowId === 'inline-action' ? step.input || {} : null
  const target = inlineAction?.target || null
  const planningBundleSchemaValue = ['planning_document_bundle', 'planning_entity_bundle', 'planning_chapter_bundle'].includes(step.candidateType)
    ? outputSchemaForTask(getAgentRunPack(run.id), step.task, step.candidateType, target)
    : null
  const planningBundleContract = planningBundleSchemaValue
    ? `只返回一个 JSON 对象，不要使用 Markdown 代码围栏。结构必须严格符合：${JSON.stringify(planningBundleSchemaValue)}。fields 中每一项都是可直接写入对应字段的最终文本。`
    : ''
  const workspace = isReferenceDraftTarget(target)
    ? { project: openDatabase().prepare('SELECT * FROM projects WHERE id=?').get(run.projectId), chapters: [] }
    : inlineAction ? loadWorkspaceSnapshot(run.projectId) : null
  const inlineChapter = workspace?.chapters.find((item) => item.id === run.chapterId) || workspace?.chapters[0]
  const inlinePlanning = inlineAction
    ? inlinePlanningInput({ step, workspace, planningCenter: isReferenceDraftTarget(target) ? null : loadPlanningCenter(run.projectId), chapter: inlineChapter })
    : undefined
  return await runGenerationTask(eventContext, {
    taskId,
    task: step.task,
    projectId: run.projectId,
    chapterId: run.chapterId,
    modelProfileId: run.modelRoutes?.[step.task] || run.modelRoutes?.modelProfileId || '',
    intent: extra.collaborativeRepair ? 'repair' : inlineAction?.sourceMode === 'plan' ? 'draft' : inlineAction?.intent || (step.task === 'chapter' ? 'draft' : 'analysis'),
    sourceMode: extra.collaborativeRepair || inlineAction?.revision ? '' : inlineAction?.sourceMode || '',
    sourceText: extra.collaborativeRepair?.original.payload.manuscript,
    repairIssues: extra.collaborativeRepair?.issues,
    planning: step.candidateType === 'foundation_bundle' ? {
      scopeType: 'project', fieldKey: 'foundationBundle', fieldLabel: '故事初始化组合', targetLabel: '当前项目',
      currentValue: '', nearbyContext: '',
      boundaries: '按 Foundation Bundle JSON 生成故事前提、阅读承诺、核心冲突、主角、世界硬规则和总纲。',
    } : inlinePlanning,
    promptProfile: target?.promptProfile || '',
    protectedOutputContract: planningBundleContract || undefined,
    creativeExecution: isReferenceDraftTarget(target) ? { target } : undefined,
    instruction: [step.candidateType === 'foundation_bundle'
      ? `只输出 JSON 对象，字段结构必须严格符合：${JSON.stringify(outputSchemaForTask(getAgentRunPack(run.id), step.task, step.candidateType))}`
      : step.candidateType === 'planning_document_bundle'
        ? `一次补全当前规划页的所有请求字段。${planningBundleContract}`
      : step.candidateType === 'planning_entity_bundle'
        ? `一次补全当前规划卡的所有请求字段。${planningBundleContract}`
      : step.candidateType === 'planning_chapter_bundle'
        ? `一次补全当前章节规划的所有请求字段。${planningBundleContract}`
        : '', inlineAction?.instruction || '', lengthInstruction, repairInstruction,
      extra.collaborativeRepair ? '仅修复作者勾选的问题；保留其他情节、人物声音、有效句子和结局。返回完整候选正文。' : ''].filter(Boolean).join('\n'),
    agentRunId: run.id,
    agentStepId: step.id,
    executionBackend: 'app_model',
  }, {
    retryOfId: extra.structuredRepair?.retryOfGenerationId || null,
    attemptCount: extra.structuredRepair?.attempt || 1,
  })
  } finally { signal?.removeEventListener('abort',cancel) }
}

async function initializeCodexIntegration() {
  const repository = agentRepositoryApi()
  const appPath = path.join(__dirname, '..')
  const bundledRuntime = inspectCodexRuntime({ appPath, resourcesPath: process.resourcesPath })
  codexComponents = new CodexComponentManager({
    directory: path.join(app.getPath('userData'), 'codex-components'),
    bundledVersion: bundledRuntime.cliVersion || JSON.parse(fs.readFileSync(path.join(appPath, 'package.json'), 'utf8')).dependencies['@openai/codex'],
    inspect: root => {
      const result = inspectCodexRuntime({ appPath, resourcesPath: process.resourcesPath, managedRoot: root })
      return result.source === 'managed' ? result : { available: false }
    },
    isBusy: () => Boolean(agentRuntime?.active.size || codexGateway?.runtimeUsers || codexGateway?.sessions.size || codexGateway?.startPromise || codexGateway?.runtimeTransition || codexModelCatalog?.inflight.size),
    activate: async root => { if (codexGateway) await codexGateway.changeRuntimeRoot(root) },
    validate: async root => {
      const gateway = new CodexAgentGateway({ appPath, resourcesPath: process.resourcesPath, managedRoot: root })
      const diagnosticDirectory = path.join(app.getPath('userData'), 'codex-diagnostics')
      fs.mkdirSync(diagnosticDirectory, { recursive: true, mode: 0o700 })
      let timeout
      try {
        const runtime = gateway.inspectRuntime()
        if (runtime.source !== 'managed' || !runtime.available) throw new Error('Codex 更新组件身份校验失败')
        const exec = promisify(execFile)
        const { stdout } = await exec(runtime.paths?.codexPath || gateway.runtime.paths.codexPath, ['exec', '--help'], { timeout: 15000, maxBuffer: 1024 * 1024, windowsHide: true })
        if (!['--output-schema', '--sandbox', '--ignore-user-config'].every(flag => stdout.includes(flag))) throw new Error('新版 Codex exec 参数不兼容，保留原版本')
        const status = await Promise.race([gateway.testConnection({ cwd: diagnosticDirectory }), new Promise((_resolve, reject) => {
          timeout = setTimeout(() => reject(new Error('新版 Codex ACP 诊断超时，保留原版本')), 45000)
        })])
        if (!status.configOptions.some(option => option.id === 'model' && option.options?.length)) throw new Error('新版 Codex 未返回模型目录，保留原版本')
      } finally { clearTimeout(timeout); await gateway.shutdown() }
    },
  })
  await codexComponents.applyPending().catch(error => { codexComponents.error = error.message })
  const onGlobalAgentEvent = (payload) => {
    publishCodexEvent('codex:event', payload)
    if (payload.type === 'permission') {
      const approval = payload.approval || payload
      if (approval.agentRunId) updateAgentRun(approval.agentRunId, { status: 'waiting_approval' })
      if (approval.agentStepId) updateAgentStep(approval.agentStepId, { status: 'waiting_approval', approvalId: approval.id })
      publishCodexEvent('approvals:event', approval)
    }
  }
  codexGateway = new CodexAgentGateway({
    appPath: path.join(__dirname, '..'),
    resourcesPath: process.resourcesPath,
    managedRoot: codexComponents.selectedRoot(),
    repository,
    shouldAutoApprove: ({ actionType, projectId }) => actionType === 'model_call' && codexSessionModelApprovalProjects.has(projectId),
    onGlobalEvent: onGlobalAgentEvent,
  })
  qoderGateway = new QoderAgentGateway({
    appPath: path.join(__dirname, '..'),
    resourcesPath: process.resourcesPath,
    repository,
    settingsProvider: loadCodexSettings,
    shouldAutoApprove: ({ actionType, projectId }) => actionType === 'model_call' && codexSessionModelApprovalProjects.has(projectId),
    onGlobalEvent: onGlobalAgentEvent,
  })
  claudeGateway = new ClaudeAgentGateway({
    repository,
    settingsProvider: loadCodexSettings,
    modelCatalogFile: path.join(app.getPath('userData'), 'claude-model-catalog.json'),
    shouldAutoApprove: ({ actionType, projectId }) => actionType === 'model_call' && codexSessionModelApprovalProjects.has(projectId),
    onGlobalEvent: onGlobalAgentEvent,
  })
  grokGateway = new GrokAgentGateway({ repository, settingsProvider: loadCodexSettings,
    shouldAutoApprove: ({ actionType, projectId }) => actionType === 'model_call' && codexSessionModelApprovalProjects.has(projectId),
    onGlobalEvent: onGlobalAgentEvent,
  })
  antigravityGateway = new AntigravityAgentGateway({ repository, settingsProvider: loadCodexSettings,
    shouldAutoApprove: ({ actionType, projectId }) => actionType === 'model_call' && codexSessionModelApprovalProjects.has(projectId),
    onGlobalEvent: onGlobalAgentEvent,
  })
  agentGateway = new AgentGatewayRouter({ repository, codex: codexGateway, qoder: qoderGateway, claude: claudeGateway, grok: grokGateway, antigravity: antigravityGateway })
  codexModelCatalog = new CodexModelCatalog({
    file: path.join(app.getPath('userData'), 'codex-model-catalog.json'),
    identity: () => {
      const runtime = codexGateway.runtime || bundledRuntime
      let authIdentity = 'none'
      try { const stat = fs.statSync(path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'auth.json')); authIdentity = `${stat.size}:${stat.mtimeMs}` } catch { /* logged-out catalogue has its own identity */ }
      const authMethod = loadCodexSettings().authMethod
      const environmentIdentity = authMethod === 'environment' ? createHash('sha256').update(process.env.CODEX_API_KEY || process.env.OPENAI_API_KEY || '').digest('hex') : ''
      return createHash('sha256').update(`${runtime.cliVersion}:${runtime.source}:${authMethod}:${authIdentity}:${environmentIdentity}`).digest('hex')
    },
  })
  codexComponentTimer = setInterval(() => { if (!codexComponents.operation) void codexComponents.applyPending().catch(error => { codexComponents.error = error.message }) }, 10000)
  codexComponentTimer.unref?.()
  agentRuntime = new AgentRuntime({
    repository,
    codexGateway: agentGateway,
    createMirror: async (run) => mirrorForRun(run),
    refreshMirror: async (run) => mirrorForRun(run),
    prepareCodexPrompt,
    completeCodexGeneration,
    runIndependentReview: async ({ run, step, sourceCandidate, eventContext, signal }) => {
      const profileId = run.modelRoutes?.reviewerProfileId || (run.executionMode === 'codex' ? 'codex' : bookModels(run.projectId).routes?.quality_review) || ''
      const useCodex = collaborativeAgentProvider(profileId)
      if (!useCodex && !loadModelSettings().profiles.some(profile => profile.id === profileId && profile.enabled)) throw new Error('请为独立审稿选择质量评审路由或 Codex 新会话')
      let child = step.output?.reviewRunId ? getAgentRun(step.output.reviewRunId) : null
      if (!child) {
        child = createInlineAgentRun({ projectId: run.projectId, chapterId: run.chapterId, task: 'quality_review', intent: 'analysis', executionMode: useCodex ? 'codex' : 'app_model',
          target: { kind: 'quality_review', targetId: run.chapterId, fieldKey: step.id, fieldLabel: '独立上下文审稿', sourceGenerationId: sourceCandidate.evidence?.generationRecordId },
          instruction: '独立审稿：仅依据原文及正式事实判断，不继承主笔解释。引用原文证据、原因、影响范围和最小修订建议；保护人物声音、节奏和笑点。',
          modelRoutes: { ...run.modelRoutes, modelProfileId: useCodex ? '' : profileId, reviewerProfileId: useCodex ? '' : profileId },
        })
        // A review is a separate run/session, but uses its parent's immutable pack and templates.
        openDatabase().prepare('UPDATE agent_runs SET parent_run_id=?, creative_pack_id=?, creative_pack_version=?, creative_pack_digest=?, frozen_context_json=? WHERE id=?')
          .run(run.id, run.creativePack.id, run.creativePack.version, run.creativePack.digest, JSON.stringify(run.frozenContext || {}), child.id)
        updateAgentStep(step.id, { output: { reviewRunId: child.id } })
        child = getAgentRun(child.id)
      }
      const abort = () => { void agentRuntime.pause(child.id) }
      signal.addEventListener('abort', abort, { once: true })
      try {
        if (signal.aborted) throw new Error('独立审稿已中断')
        let candidate = child.candidates.find(item => item.status === 'pending')
        if (!candidate) {
          if (['failed','paused'].includes(child.status)) {
            const failedStep = child.steps.find(item => ['failed','interrupted'].includes(item.status))
            if (failedStep) await agentRuntime.retryStep({ runId: child.id, stepId: failedStep.id }, eventContext)
          }
          await agentRuntime.advance(child.id, eventContext)
          child = getAgentRun(child.id)
          candidate = child.candidates.find(item => item.status === 'pending')
        }
        if (!candidate) throw new Error(child.error || '独立审稿尚未返回有效报告')
        return { result: { review: candidate.payload, backend: child.actualBackend, generationRecordId: candidate.evidence?.generationRecordId,
          qualityReportId: child.steps.find(item => item.id === candidate.stepId)?.qualityReportId, reviewRunId: child.id }, payload: candidate.payload }
      } finally {
        signal.removeEventListener('abort', abort)
        await agentGateway.closeSession(child.id)
      }
    },
    persistQualityReview: async ({ run, sourceCandidate, result, review }) => {
      const sourceGenerationId = sourceCandidate.evidence?.generationRecordId || ''
      const source = getGenerationRecord(sourceGenerationId)
      if (!source) throw new Error('Codex 质量评审缺少正文生成记录')
      const workspace = loadWorkspaceSnapshot(run.projectId)
      const chapter = workspace.chapters.find((item) => item.id === run.chapterId) || workspace.chapters[0]
      const deterministicChecks = deterministicQualityChecks({
        task: 'chapter',
        output: sourceCandidate.payload?.manuscript || source.output,
        chapter,
        targetLength: run.modelRoutes?.targetLength,
      })
      const sourceBackend = source.executionBackend || sourceCandidate.evidence?.executionBackend || ''
      const reviewerBackend = result.backend || result.execution || ''
      const realCodexBackends = new Set(['codex_acp', 'codex_exec', 'qoder_acp', 'claude_sdk', 'grok_acp', 'antigravity_acp'])
      const report = createQualityReport({
        projectId: run.projectId,
        chapterId: run.chapterId,
        generationRecordId: source.id,
        reviewerProfileId: collaborativeAgentProvider(run.modelRoutes?.reviewerProfileId) ? '' : run.modelRoutes?.reviewerProfileId || '',
        deterministicChecks,
        modelReview: review,
        execution: qualityEvidenceExecution(source, realCodexBackends.has(reviewerBackend) ? 'remote' : reviewerBackend),
        repaired: source.intent === 'repair',
      })
      return report.id
    },
    runAppModel: runAgentAppModel,
    runPreflight: async ({ run }) => run.executionMode === 'codex' || run.workflowId === COLLABORATIVE_WORKFLOW_ID
      ? buildReadinessReport({
          project: loadWorkspaceSnapshot(run.projectId).project,
          chapter: loadWorkspaceSnapshot(run.projectId).chapters.find((item) => item.id === run.chapterId),
          planningCenter: loadPlanningCenter(run.projectId),
          knowledgeCenter: loadKnowledgeCenter(run.projectId),
          intent: 'draft',
        })
      : qualityPreflight({ projectId: run.projectId, chapterId: run.chapterId, modelProfileId: run.modelRoutes?.modelProfileId, intent: 'draft' }),
    applyCandidate: async (input) => {
      await applyAgentCandidate(input)
      invalidateCreativeDependencies(openDatabase(), input.run.projectId, { excludeArtifactId: input.candidate.id })
    },
    onCandidateCreated: async ({ run, step, candidate }) => {
      const record = candidate.evidence?.generationRecordId ? getGenerationRecord(candidate.evidence.generationRecordId) : null
      const context = { sources: record?.promptSnapshot?.contextSources }
      if (context.sources) recordCreativeDependencies(openDatabase(), { projectId: run.projectId, artifactKind: 'candidate', artifactId: candidate.id, sources: context.sources })
      if (context.sources && run.modelRoutes?.finalizationId) recordCreativeDependencies(openDatabase(), { projectId: run.projectId, artifactKind: 'finalization', artifactId: run.modelRoutes.finalizationId, sources: context.sources })
      if (candidate.artifactType !== 'story_change_set') return
      const changeSetId = step.input?.target?.targetId || ''
      attachStoryChangeAnalysis({ changeSetId, analysis: candidate.payload, agentRunId: run.id })
    },
    currentSourceDigest: async (run) => {
      const step = run.steps?.find(item => item.id === run.currentStepId) || run.steps?.at(-1)
      if (isReferenceDraftTarget(step?.input?.target)) {
        return createReferenceNovelRepository(openDatabase()).state(run.projectId).referenceDigest
      }
      if (run.modelRoutes?.creativeRequestId) return readCreativeSnapshot(openDatabase(),run.projectId).sourceDigest
      if (run.workflowId === COLLABORATIVE_WORKFLOW_ID || run.modelRoutes?.activeStage) {
        // Match generation's lazy planning/knowledge projections before pinning
        // a digest; a confirmed card can create new derived knowledge sources.
        loadPlanningCenter(run.projectId)
        loadKnowledgeCenter(run.projectId)
      }
      if (run.creativePack?.version !== '1.3.0') return mirrorForRun(run).sourceDigest
      const workspace = loadWorkspaceSnapshot(run.projectId)
      const chapter = workspace.chapters.find(item => item.id === run.chapterId)
      const intent = (run.workflowId === 'inline-action' ? step?.input?.intent : '') || 'draft'
      const sceneDependenciesOnly = run.executionMode === 'codex' && step &&
        chapterWritingScenes({ task: step.task, intent, chapter }, run.modelRoutes?.agentProvider || 'codex', step).length > 0
      const context = buildGenerationContext({ projectId: run.projectId, chapterId: run.chapterId, instruction: step?.input?.instruction || '', creativePackVersion: run.creativePack.version,
        task: step?.task, intent, sceneDependenciesOnly, chapterStateMode: run.modelRoutes?.chapterStateMode })
      const planning = step?.input?.target ? inlinePlanningInput({ step, workspace, chapter: chapter || workspace.chapters[0], planningCenter: loadPlanningCenter(run.projectId) }) : null
      return createHash('sha256').update(JSON.stringify({ context: contextDependencyDigest(context), manuscript: chapter?.manuscript, target: step?.input?.target?.targetId,
        planning, draftDigest: step?.input?.target?.draftDigest })).digest('hex')
    },
    onEvent: (payload) => publishCodexEvent('agent:event', payload),
  })
  const finalizationRepository = createFinalizationRepository(openDatabase())
  chapterFinalizer = new ChapterFinalizer({
    repository: finalizationRepository,
    onEvent: (record) => publishCodexEvent('chapter:finalize-event', record),
    execute: async (task, record) => {
      const isReview = task === 'quality_review'
      const key = isReview ? 'review_run_id' : 'state_run_id'
      let run = record[key] ? getAgentRun(record[key]) : null
      if (record.reviewer.executionMode === 'app_model') {
        const profile = bookModels(record.project_id).profiles.find(item => item.id === record.reviewer.profileId && item.enabled)
        if (!profile || profile.model !== record.reviewer.model || profile.provider !== record.reviewer.provider
          || JSON.stringify(profile.settings) !== JSON.stringify(record.reviewer.settings)) throw new Error('锁定的审稿配置已变化，请选择当前审稿模型并重新检查。')
      }
      const priorCandidate = run?.candidates.find(item => item.status === 'pending')
      if (run && !priorCandidate && (['failed', 'cancelled'].includes(run.status) || run.steps.some(step => step.status === 'interrupted'))) {
        const attempts = openDatabase().prepare("SELECT COUNT(*) AS count FROM agent_runs r JOIN agent_steps s ON s.run_id = r.id WHERE json_extract(r.model_routes_json, '$.finalizationId') = ? AND s.task = ?").get(record.id, task).count
        if (attempts >= 3) throw new Error('本次独立任务已尝试三次。请取消本次定稿，检查配置或修改稿件后重新开始。')
        await agentRuntime.cancel(run.id)
        run = null
      }
      if (!run) {
        const source = startGenerationRecord({ projectId: record.project_id, chapterId: record.chapter_id,
          task: 'chapter', intent: 'analysis', executionBackend: 'author', model: { name: '作者锁定稿' },
          request: { finalizationId: record.id, sourceDigest: record.source_digest, revisionId: record.revision_id } })
        finishGenerationRecord({ id: source.id, status: 'completed', output: record.manuscript })
        run = createInlineAgentRun({ projectId: record.project_id, chapterId: record.chapter_id, task,
          executionMode: record.reviewer.executionMode, intent: 'analysis',
          target: { kind: isReview ? 'quality_review' : 'chapter_state', targetId: record.chapter_id,
            fieldKey: record.id, fieldLabel: isReview ? '独立定稿审稿' : '定稿章后交接', sourceGenerationId: source.id },
          instruction: isReview
            ? '这是独立审稿，不继承主笔对话或生成解释。每个问题引用原文证据，说明原因、影响范围和最小修复建议；同时检查修订是否损害信息、节奏、人物声音和笑点。'
            : '仅依据当前正文提取章后状态。facts、characterStates、relationshipChanges、timelineEvents、openThreads 和伏笔的每一项均返回对象，带 evidence 字符串，逐字引用本章证据；没有证据的项目留空。summary 是下一章可用的简短交接，不包含讨论和未确认候选。',
          modelRoutes: { modelProfileId: record.reviewer.profileId || '', reviewerProfileId: record.reviewer.profileId || '',
            ...(record.checks.creativeRequestId ? { creativeRequestId:record.checks.creativeRequestId } : {}),
            codexModel: record.reviewer.model || '', codexReasoningEffort: record.reviewer.reasoningEffort || '',
            codexFastMode: Boolean(record.reviewer.fastMode), codexAuthMethod: record.reviewer.authMethod || 'chatgpt',
            agentProvider: normalizeAgentProvider(record.reviewer.agentProvider), finalizationId: record.id,
            chapterStateMode: isReview ? undefined : record.checks.chapterStateMode },
        })
        finalizationRepository.patch(record.id, { [key]: run.id })
        const writer = openDatabase().prepare("SELECT run_id FROM agent_candidates WHERE project_id=? AND chapter_id=? AND status='accepted' AND artifact_type='manuscript' AND json_extract(payload_json, '$.manuscript')=? ORDER BY rowid DESC LIMIT 1")
          .get(record.project_id, record.chapter_id, record.manuscript)
        if (writer) openDatabase().prepare('UPDATE agent_runs SET parent_run_id=? WHERE id=?').run(writer.run_id, run.id)
      }
      let candidate = run.candidates.find(item => item.status === 'pending')
      if (!candidate) {
        if (run.status === 'failed' || run.steps.some(step => step.status === 'interrupted')) {
          throw new Error('独立任务中断；请在创作助手中检查并重试该任务，再恢复定稿。')
        }
        await agentRuntime.advance(run.id)
        run = getAgentRun(run.id)
        candidate = run.candidates.find(item => item.status === 'pending')
      }
      if (!candidate) throw new Error(run.error || '独立任务尚未生成有效候选，请在创作助手中继续任务。')
      await agentGateway.closeSession(run.id)
      if (isReview && !run.steps.some(step => step.qualityReportId)) {
        const sourceId = run.steps[0]?.input?.target?.sourceGenerationId
        if (sourceId) {
          const report = createQualityReport({ projectId: run.projectId, chapterId: run.chapterId, generationRecordId: sourceId,
            reviewerProfileId: record.reviewer.profileId || '', modelReview: candidate.payload,
            deterministicChecks: [], contextSources: getGenerationRecord(candidate.evidence?.generationRecordId)?.promptSnapshot?.contextSources || [], execution: candidate.evidence?.executionBackend === 'mock' ? 'mock' : 'remote' })
          updateAgentStep(candidate.stepId, { qualityReportId: report.id })
        }
      }
      return candidate.payload
    },
  })
}

function runtimeInfo() {
  const codex = codexGateway?.inspectRuntime?.() || inspectCodexRuntime({
    appPath: path.join(__dirname, '..'),
    resourcesPath: process.resourcesPath,
  })
  const qoder = qoderGateway?.inspectRuntime?.() || inspectQoderRuntime({
    configuredPath: loadCodexSettings()?.qoderCliPath || '',
  })
  return {
    buildId: CREATIVE_BUILD_ID,
    uiEntry: process.env.VITE_DEV_SERVER_URL ? 'development' : 'built',
    mode: goServiceStatus === 'ready' ? 'go-service' : 'embedded',
    goServiceStatus,
    database: getDatabaseInfo(),
    creativeInterface: creativeServer ? { protocolVersion:1, url:creativeServer.url, serverFile:creativeServer.serverFile } : null,
    editor: 'codemirror-6',
    generation: {
      streaming: true,
      cancellation: true,
      fallback: 'embedded',
    },
    codex,
    qoder,
    grok: grokGateway?.inspectRuntime?.() || inspectGrokRuntime({ configuredPath: loadCodexSettings()?.grokCliPath || '' }),
    antigravity: antigravityGateway?.inspectRuntime?.() || inspectAntigravityRuntime({ configuredPath: loadCodexSettings()?.antigravityCliPath || '' }),
    claude: claudeGateway?.inspectRuntime?.() || inspectClaudeRuntime({ configuredPath: loadCodexSettings()?.claudeCliPath || '' }),
    agentProvider: loadCodexSettings()?.agentProvider || 'codex',
  }
}

function publishRuntimeInfo() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('runtime:changed', runtimeInfo())
  }
}

function setGoServiceStatus(status) {
  goServiceStatus = status
  publishRuntimeInfo()
}

function serviceBinaryCandidates() {
  const platform = process.platform === 'win32' ? 'win32' : process.platform
  const arch = process.arch
  const fileName = process.platform === 'win32' ? 'novel-studio-service.exe' : 'novel-studio-service'
  return [
    process.env.NOVEL_STUDIO_GO_SERVICE,
    path.join(process.resourcesPath, 'novel-studio-service', `${platform}-${arch}`, fileName),
    path.join(__dirname, '..', 'resources', 'novel-studio-service', `${platform}-${arch}`, fileName),
  ].filter(Boolean)
}

function startGoService() {
  if (process.env.NOVEL_STUDIO_NO_GO === '1') { setGoServiceStatus('embedded-fallback'); return }
  const candidate = serviceBinaryCandidates().find((filePath) => fs.existsSync(filePath))
  if (!candidate) {
    setGoServiceStatus('embedded-fallback')
    return
  }

  try {
    const dataDirectory = path.join(getLibraryDirectory(), 'service-data')
    fs.mkdirSync(dataDirectory, { recursive: true })
    goServiceAuthToken = randomBytes(32).toString('base64url')
    goServiceProcess = spawn(candidate, ['--port', '0', '--data-dir', dataDirectory], {
      cwd: path.dirname(candidate),
      env: { ...process.env, NOVEL_STUDIO_SERVICE_TOKEN: goServiceAuthToken },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    setGoServiceStatus('starting')
    let stdoutBuffer = ''
    goServiceProcess.stdout.on('data', (chunk) => {
      stdoutBuffer += String(chunk)
      const lines = stdoutBuffer.split(/\r?\n/)
      stdoutBuffer = lines.pop() || ''
      for (const line of lines) {
        const message = line.trim()
        if (message) console.log(`[GoService] ${message}`)
        const ready = message.match(/novel-studio-service ready port=(\d+)/)
        if (ready) {
          goServiceBaseUrl = `http://127.0.0.1:${ready[1]}`
          setGoServiceStatus('ready')
        }
      }
    })
    goServiceProcess.stderr.on('data', (chunk) => console.error(`[GoService] ${String(chunk).trim()}`))
    goServiceProcess.on('error', (error) => {
      goServiceBaseUrl = ''
      setGoServiceStatus('error')
      console.error('[GoService] failed to start', error)
    })
    goServiceProcess.on('exit', () => {
      goServiceProcess = null
      goServiceBaseUrl = ''
      if (goServiceStatus !== 'stopping') setGoServiceStatus('stopped')
    })
  } catch (error) {
    goServiceBaseUrl = ''
    setGoServiceStatus('error')
    console.error('[GoService] spawn error', error)
  }
}

function stopGoService() {
  void modelGateway.cancelAll()
  if (!goServiceProcess) return
  setGoServiceStatus('stopping')
  goServiceProcess.kill()
  goServiceProcess = null
  goServiceBaseUrl = ''
}

function generationOutput(result = {}) {
  if (typeof result.manuscript === 'string') return result.manuscript
  if (result.scenePlan && typeof result.scenePlan === 'object') return JSON.stringify(result.scenePlan)
  if (typeof result.text === 'string') return result.text
  if (result.card && typeof result.card === 'object') return JSON.stringify(result.card)
  if (result.stateSnapshot && typeof result.stateSnapshot === 'object') return JSON.stringify(result.stateSnapshot)
  if (result.audit && typeof result.audit === 'object') return JSON.stringify(result.audit)
  if (result.review && typeof result.review === 'object') return JSON.stringify(result.review)
  return ''
}

function generationRequestSnapshot(payload = {}) {
  const planning = payload.planning && typeof payload.planning === 'object'
    ? JSON.parse(JSON.stringify(payload.planning))
    : undefined
  return Object.fromEntries(Object.entries({
    task: String(payload.task || ''),
    projectId: String(payload.projectId || ''),
    chapterId: String(payload.chapterId || ''),
    instruction: String(payload.instruction || ''),
    referenceStyleAnalysis: payload.referenceStyleAnalysis ? true : undefined,
    referenceMode: payload.referenceStyleAnalysis ? payload.referenceMode || 'analysis' : undefined,
    referenceKind: payload.referenceStyleAnalysis ? payload.referenceKind : undefined,
    referenceBrief: payload.referenceStyleAnalysis ? payload.referenceBrief : undefined,
    referenceInputDigest: payload.referenceStyleAnalysis ? payload.referenceInputDigest : undefined,
    referenceAnalysisPreset: payload.referenceStyleAnalysis ? payload.referenceAnalysisPreset : undefined,
    referencePreference: payload.referenceStyleAnalysis ? String(payload.referencePreference || '') : undefined,
    referenceSourceDigest: payload.referenceStyleAnalysis ? String(payload.referenceSourceDigest || '') : undefined,
    creativeExecution: isReferenceDraftTarget(payload.creativeExecution?.target) ? { target: { kind: payload.creativeExecution.target.kind } } : undefined,
    zhuqueDigest: String(payload.zhuqueDigest || ''),
    modelProfileId: String(payload.modelProfileId || ''),
    selectedText: String(payload.selectedText || ''),
    rewriteMode: String(payload.rewriteMode || ''),
    intent: String(payload.intent || ''),
    cursorOffset: Number.isFinite(Number(payload.cursorOffset)) ? Number(payload.cursorOffset) : undefined,
    promptProfile: String(payload.promptProfile || ''),
    parentGenerationId: String(payload.parentGenerationId || ''),
    sourceText: String(payload.sourceText || ''),
    repairIssues: Array.isArray(payload.repairIssues) ? JSON.parse(JSON.stringify(payload.repairIssues)) : undefined,
    deterministicChecks: Array.isArray(payload.deterministicChecks) ? JSON.parse(JSON.stringify(payload.deterministicChecks)) : undefined,
    sourceGeneration: payload.sourceGeneration && typeof payload.sourceGeneration === 'object'
      ? JSON.parse(JSON.stringify(payload.sourceGeneration))
      : undefined,
    evaluationCase: payload.evaluationCase && typeof payload.evaluationCase === 'object'
      ? JSON.parse(JSON.stringify(payload.evaluationCase))
      : undefined,
    planning,
  }).filter(([, value]) => value !== undefined && value !== ''))
}

function compactGenerationEvent(event = {}) {
  return Object.fromEntries(Object.entries({
    type: event.type,
    attempt: event.attempt,
    nextAttempt: event.nextAttempt,
    maxAttempts: event.maxAttempts,
    delayMs: event.delayMs,
    gateway: event.gateway,
    error: event.error,
    createdAt: event.createdAt,
  }).filter(([, value]) => value !== undefined && value !== ''))
}

async function runGenerationTask(event, payload = {}, { retryOfId = '', benchmarkProfile } = {}) {
  if (payload.referenceStyleAnalysis) {
    if (payload.task !== 'planning_field') throw new Error('参考小说分析任务类型不匹配')
    const packet = createReferenceNovelRepository(openDatabase()).taskPacket({ projectId: payload.projectId, preference: payload.referencePreference, analysisPreset: payload.referenceAnalysisPreset, mode: payload.referenceMode, kind: payload.referenceKind, brief: payload.referenceBrief })
    if (packet.sourceDigest !== payload.referenceSourceDigest) throw new Error('参考书资料已变化，请重新开始分析')
    if (payload.referenceInputDigest && packet.inputDigest !== payload.referenceInputDigest) throw new Error('参考资料、规范或反馈已变化，请重新开始')
    payload = { ...payload, instruction: packet.instruction }
  }
  const taskId = String(payload.taskId || '')
  if (!taskId) throw new Error('生成任务缺少 taskId')
  const referenceAnalysis = payload.referenceStyleAnalysis || isReferenceDraftTarget(payload.creativeExecution?.target)
  const workspace = referenceAnalysis
    ? { project: openDatabase().prepare('SELECT * FROM projects WHERE id=?').get(payload.projectId), chapters: [] }
    : loadWorkspaceSnapshot(payload.projectId)
  if (!workspace.project) throw new Error('项目不存在')
  const chapter = workspace.chapters.find((item) => item.id === payload.chapterId) || workspace.chapters[0]
  const planningCenter = referenceAnalysis ? null : loadPlanningCenter(workspace.project.id)
  const knowledgeCenter = referenceAnalysis ? null : loadKnowledgeCenter(workspace.project.id)
  const chapterScopedTasks = new Set(['chapter', 'chapter_card', 'scene_plan', 'rewrite', 'chapter_state_extract', 'continuity_audit', 'quality_review'])
  const promptChapterId = payload.chapterId || (chapterScopedTasks.has(payload.task) ? chapter?.id : '')
  const promptVolumeId = payload.planning?.scopeType === 'volume' ? payload.planning.scopeId : ''
  const frozenRun = payload.agentRunId ? getAgentRun(payload.agentRunId) : null
  const promptContext = referenceAnalysis ? null : frozenRun?.frozenContext?.prompts?.[payload.task] || (workspace.project ? resolvePromptContext({
    projectId: workspace.project.id,
    chapterId: promptChapterId,
    volumeId: promptVolumeId,
    task: payload.task,
  }) : null)
  const allowedIntents = new Set(['draft', 'continue', 'rewrite', 'repair', 'analysis'])
  const defaultIntent = payload.task === 'chapter'
    ? (chapter?.manuscript?.trim() ? 'rewrite' : 'draft')
    : payload.task === 'quality_review' ? 'analysis' : 'draft'
  const intent = payload.task === 'chapter' && payload.sourceMode === 'plan' ? 'draft' : allowedIntents.has(payload.intent) ? payload.intent : defaultIntent
  const longContext = workspace.project && !referenceAnalysis ? buildGenerationContext({
    projectId: workspace.project.id,
    chapterId: chapter?.id,
    instruction: payload.instruction,
    styleText: promptContext?.style?.mergedText,
    task: payload.task,
    intent,
    sourceMode: payload.sourceMode,
    creativePackVersion: frozenRun?.creativePack?.version,
    chapterStateMode: frozenRun?.modelRoutes?.chapterStateMode,
  }) : null
  const modelSettings = effectiveModelSettings(workspace.project, loadModelSettings())
  const routedModelProfileId = modelSettings.routes[payload.task]
    || (payload.task === 'quality_review' ? modelSettings.routes.chapter : '')
    || 'local-default'
  const requestedProfile = modelSettings.profiles.find((profile) => profile.id === payload.modelProfileId)
  const modelProfileId = requestedProfile?.id || routedModelProfileId
  const lockedProfile = frozenRun ? collaborativeProfile(frozenRun, modelSettings.profiles) : null
  const modelProfile = benchmarkProfile || lockedProfile || requestedProfile || modelSettings.profiles.find((profile) => profile.id === routedModelProfileId)
  const apiKey = isTaskAgent(modelProfile?.provider) ? '' : getModelApiKey(lockedProfile?.id || modelProfileId)
  if (lockedProfile && !isTaskAgent(lockedProfile.provider) && !['local', 'mock'].includes(lockedProfile.provider) && !apiKey) throw new Error('本次运行所选模型缺少 API Key，请补全配置后重试')
  const manuscript = String(chapter?.manuscript || '')
  const zhuqueRepair = payload.zhuqueDigest
    ? zhuqueRepairContext(zhuqueDetection().requireFreshResult({
      projectId: payload.projectId, chapterId: payload.chapterId, expectedDigest: payload.zhuqueDigest,
    })) : null
  if (zhuqueRepair && (payload.task !== 'chapter' || intent !== 'repair')) {
    throw new Error('朱雀辅助改稿只支持当前章节正文的修复候选')
  }
  const cursorOffset = Math.max(0, Math.min(Number(payload.cursorOffset ?? manuscript.length), manuscript.length))
  const projectDraftContext = payload.planning?.targetType === 'renderer_draft'
    && payload.projectDraftContext
    && typeof payload.projectDraftContext === 'object'
    ? sanitizeProjectDraftContext(payload.projectDraftContext)
    : null
  const effectiveProject = projectDraftContext
    ? projectForInlineTarget(workspace.project, { kind: 'project_brief_draft', draftContext: projectDraftContext })
    : workspace.project
  const effectiveLongContext = projectDraftContext ? {
    ...longContext,
    text: [
      '【本次待保存项目资料】',
      `项目名称：${projectDraftContext.title || workspace.project.title}`,
      `题材：${projectDraftContext.genre || '未指定'}`,
      `一句话想法：${projectDraftContext.idea || '尚未填写'}`,
      `项目文风：${projectDraftContext.style || '尚未填写'}`,
      '待保存题材优先于正式项目旧题材；只为当前表单字段生成候选。',
    ].join('\n'),
  } : longContext
  const effectiveTaskProvider = isTaskAgent(modelProfile?.provider) ? taskAgentProviderName(modelProfile.provider) : modelProfile?.provider
  const geminiTaskPolish = geminiProsePolishConfig({
    task: payload.task,
    provider: effectiveTaskProvider,
    model: modelProfile?.model,
    chapter,
    instruction: payload.instruction || '',
    lengthRange: manuscriptLengthRange(frozenRun?.modelRoutes?.targetLength || payload.targetLength),
  })
  const generationInput = {
    ...payload,
    ...(geminiTaskPolish && { prosePolish: geminiTaskPolish }),
    protectedPassages: rewriteProtectedPassages(payload.task, intent, workspace.project.id, chapter),
    instruction: [payload.instruction, zhuqueRepair?.instruction, geminiTaskPolish && GEMINI_PROSE_DIRECTION].filter(Boolean).join('\n'),
    repairIssues: zhuqueRepair?.issues || payload.repairIssues,
    chapterStateMode: frozenRun?.modelRoutes?.chapterStateMode,
    intent,
    cursorOffset,
    manuscriptPrefix: intent === 'continue' ? manuscript.slice(0, cursorOffset) : '',
    manuscriptSuffix: intent === 'continue' ? manuscript.slice(cursorOffset) : '',
    sourceText: payload.sourceMode === 'plan' && payload.task === 'chapter' ? '' : zhuqueRepair ? manuscript : payload.sourceText || (intent === 'rewrite' || intent === 'repair' ? manuscript : ''),
    project: effectiveProject,
    chapter,
    planningCenter,
    knowledgeCenter,
    longContext: effectiveLongContext,
    promptContext,
    modelProfile,
    apiKey,
  }
  const compiledPrompt = compilePrompt(generationInput)
  compiledPrompt.snapshot.reviewerLineage = frozenRun?.modelRoutes?.finalizationId ? { finalizationId: frozenRun.modelRoutes.finalizationId, independentContext: true } : null
  const generationRecord = startGenerationRecord({
    taskId,
    projectId: workspace.project.id,
    chapterId: promptChapterId,
    task: payload.task,
    modelProfileId: modelProfile?.id,
    model: modelProfile ? { id: modelProfile.id, provider: modelProfile.provider, name: modelProfile.name, model: modelProfile.model } : {},
    promptSnapshot: compiledPrompt.snapshot,
    request: generationRequestSnapshot({ ...generationInput, projectId: workspace.project.id, chapterId: promptChapterId, modelProfileId: modelProfile?.id || '' }),
    retryOfId,
    intent,
    parentGenerationId: payload.parentGenerationId || null,
    executionBackend: isTaskAgent(modelProfile?.provider) ? agentProviderBackend(taskAgentProviderName(modelProfile.provider)) : payload.executionBackend || '',
    agentRunId: payload.agentRunId || null,
    agentStepId: payload.agentStepId || null,
  })
  let generationParameters = {}
  const recordEvents = []
  const eventBuffer = payload.agentRunId ? new AgentEventBuffer(appendAgentEvent) : null
  try {
    const result = await modelGateway.generate(
      { ...generationInput, compiledPrompt },
      {
        taskId,
        onEvent: (generationEvent) => {
          if (generationEvent.type !== 'delta' && recordEvents.length < 60) recordEvents.push(compactGenerationEvent(generationEvent))
          if (eventBuffer) eventBuffer.push({ agentRunId:payload.agentRunId, agentStepId:payload.agentStepId,
            type:generationEvent.type === 'delta' ? 'text_delta' : generationEvent.type,
            text:generationEvent.delta, summary:generationEvent.type,
            payload:generationEvent.type === 'delta' ? {text:generationEvent.delta} : compactGenerationEvent(generationEvent) })
          if (event?.sender && !event.sender.isDestroyed()) event.sender.send('generation:event', generationEvent)
        },
        onPrepared: (prepared) => { generationParameters = prepared.parameters },
      },
    )
    if (recordEvents.length < 60) recordEvents.push({ type: 'execution', execution: result.execution, gateway: result.gateway, createdAt: new Date().toISOString() })
    finishGenerationRecord({
      id: generationRecord.id,
      status: 'completed',
      parameters: generationParameters,
      output: generationOutput(result),
      attemptCount: result.attemptCount || 1,
      events: recordEvents,
      executionBackend: result.backend || '',
      usage: result.usage || null,
      executionSnapshot: { backend: result.backend || result.execution || 'app_model', model: result.modelSnapshot || result.model || modelProfile?.model || null, ...(result.usage ? { usage: result.usage } : {}) },
    })
    return { ...result, generationRecordId: generationRecord.id, contextDiagnostics: compiledPrompt.snapshot.contextDiagnostics, intent, cursorOffset }
  } catch (error) {
    const attemptCount = Math.max(1, ...recordEvents.map((entry) => Number(entry.attempt || 1)))
    if (error?.name === 'GenerationCancelledError') {
      finishGenerationRecord({ id: generationRecord.id, status: 'cancelled', parameters: generationParameters, attemptCount, events: recordEvents })
      return { cancelled: true, taskId }
    }
    finishGenerationRecord({
      id: generationRecord.id,
      status: 'failed',
      parameters: generationParameters,
      output: error?.rawOutput || '',
      error: error?.message || String(error),
      attemptCount,
      events: recordEvents,
    })
    error.generationRecordId = generationRecord.id
    throw error
  } finally {
    eventBuffer?.flush(payload.agentRunId)
  }
}

function qualityPreflight(payload = {}) {
  const workspace = loadWorkspaceSnapshot(payload.projectId)
  const chapter = workspace.chapters.find((item) => item.id === payload.chapterId) || workspace.chapters[0]
  if (!chapter) throw new Error('章节不存在')
  const report = buildReadinessReport({
    project: workspace.project,
    chapter,
    planningCenter: loadPlanningCenter(workspace.project.id),
    knowledgeCenter: loadKnowledgeCenter(workspace.project.id),
    intent: payload.intent || (chapter.manuscript?.trim() ? 'rewrite' : 'draft'),
    sourceMode: payload.sourceMode,
    cursorOffset: payload.cursorOffset,
  })
  const settings = effectiveModelSettings(workspace.project, loadModelSettings())
  const profileId = payload.modelProfileId || settings.routes.chapter || ''
  const profile = settings.profiles.find((item) => item.id === profileId && item.enabled)
  const needsKey = profile && !['local', 'mock'].includes(profile.provider)
  const modelReady = isTaskAgent(profile?.provider) || Boolean(profile?.baseUrl && profile?.model && (!needsKey || profile.apiKeyConfigured))
  if (!modelReady) {
    const modelError = {
      id: 'technical-model-config', label: '正文生成模型配置完整', passed: false, critical: true, severity: 'high',
      detail: '请在模型设置中完成正文模型的 Base URL、模型名称和所需密钥。',
    }
    report.checks.unshift(modelError)
    report.technicalErrors = [modelError, ...(report.technicalErrors || [])]
    report.blocked = true
    report.criticalPassed = false
    report.missingCount += 1
    report.summary = `发现 ${report.missingCount} 项缺失或风险，其中 ${report.technicalErrors.length} 项技术错误需要先处理。`
  }
  return report
}

async function reviewGenerationQuality(event, payload = {}, options = {}) {
  const source = getGenerationRecord(payload.generationRecordId)
  if (!source || source.status !== 'completed') throw new Error('请选择已完成的生成记录进行评审')
  if (!['chapter', 'chapter_card', 'scene_plan'].includes(source.task)) throw new Error('当前生成类型暂不进入创作质量评审')
  const existingReport = getQualityReportByGeneration(source.id)
  if (existingReport) return existingReport
  const workspace = loadWorkspaceSnapshot(source.projectId)
  const chapter = workspace.chapters.find((item) => item.id === source.chapterId) || workspace.chapters[0]
  const deterministicChecks = deterministicQualityChecks({ task: source.task, output: source.output, chapter })
  const result = await runGenerationTask(event, {
    taskId: payload.taskId || `quality-${Date.now()}`,
    task: 'quality_review',
    intent: 'analysis',
    projectId: source.projectId,
    chapterId: source.chapterId,
    modelProfileId: payload.reviewerProfileId || bookRouting(workspace.project).reviewerProfileId || '',
    parentGenerationId: source.id,
    deterministicChecks,
    agentRunId: payload.agentRunId,
    agentStepId: payload.agentStepId,
    instruction: payload.instruction,
    sourceGeneration: {
      id: source.id,
      task: source.task,
      intent: source.intent,
      output: source.output,
      promptSnapshot: source.promptSnapshot,
    },
  }, options)
  if (result.cancelled) return result
  const report = createQualityReport({
    projectId: source.projectId,
    chapterId: source.chapterId,
    generationRecordId: source.id,
    reviewerProfileId: result.model?.profileId || payload.reviewerProfileId || '',
    deterministicChecks,
    modelReview: result.review,
    contextSources: getGenerationRecord(result.generationRecordId)?.promptSnapshot?.contextSources || [],
    execution: qualityEvidenceExecution(source, result.execution),
    repaired: source.intent === 'repair',
  })
  return { ...report, reviewerGenerationRecordId: result.generationRecordId }
}

async function repairQualityIssues(event, payload = {}) {
  const report = getQualityReport(payload.reportId)
  if (!report) throw new Error('质量报告不存在')
  const selectedIds = new Set(Array.isArray(payload.issueIds) ? payload.issueIds : [])
  const repairIssues = report.modelReview.issues.filter((issue) => selectedIds.has(issue.id))
  if (!repairIssues.length) throw new Error('请至少选择一个需要修复的问题')
  const source = getGenerationRecord(report.generationRecordId)
  if (!source || source.status !== 'completed') throw new Error('质量报告对应的候选已经不可用')
  const instruction = repairIssues.map((issue) => `${issue.category}：${issue.repairInstruction || issue.criterion}`).join('\n')
  return runGenerationTask(event, {
    taskId: payload.taskId || `repair-${Date.now()}`,
    task: source.task,
    intent: 'repair',
    projectId: source.projectId,
    chapterId: source.chapterId,
    modelProfileId: payload.modelProfileId || source.modelProfileId,
    parentGenerationId: source.id,
    sourceText: source.output,
    repairIssues,
    instruction: `根据已选质量问题定向修复：\n${instruction}`,
  })
}

function compilePromptPreview(payload = {}) {
  const workspace = loadWorkspace(payload.projectId)
  const chapter = workspace.chapters.find((item) => item.id === payload.chapterId) || workspace.chapters[0]
  const planningCenter = loadPlanningCenter(workspace.project.id)
  const knowledgeCenter = loadKnowledgeCenter(workspace.project.id)
  const promptContext = resolvePromptContext({
    projectId: workspace.project.id,
    chapterId: payload.chapterId || chapter?.id || '',
    volumeId: payload.volumeId || '',
    task: payload.task || 'chapter',
  })
  const longContext = buildGenerationContext({
    projectId: workspace.project.id,
    chapterId: chapter?.id,
    instruction: payload.instruction,
    styleText: promptContext.style?.mergedText,
    task: payload.task || 'chapter',
    intent: payload.intent,
  })
  return compilePrompt({
    ...payload,
    protectedPassages: rewriteProtectedPassages(payload.task || 'chapter', payload.intent, workspace.project.id, chapter),
    project: workspace.project,
    chapter,
    planningCenter,
    knowledgeCenter,
    promptContext,
    longContext,
  })
}

function dialogOptions(method, options) {
  return mainWindow && !mainWindow.isDestroyed() ? dialog[method](mainWindow, options) : dialog[method](options)
}

function registerAppHandler(channel, handler) {
  creativeHandlers.set(channel, handler)
  const execute = (event, payload) => {
    const mutations = /:(start|start-inline|continue-inline|pause|resume|cancel|finish-inline|confirm-candidate|reject-candidate|retry-step|resolve|create|update|delete|reorder|document-save|style-save|entity-update|finalize-start|finalize-confirm|amendment-confirm|manual-confirm|restore|protect|save-sample|import-document|import-text|book-update|book-delete|guide-save|settings-save|book-save|trial-save)$/
    if (!mutations.test(channel)) return handler(event, payload)
    lastForegroundWriteAt = Date.now()
    const value = payload && typeof payload === 'object' ? payload : {}
    let projectId = value.projectId || ''
    const id = value.runId || value.chapterId || value.id || (typeof payload === 'string' ? payload : '')
    if (!projectId && id) {
      for (const table of ['agent_runs','chapters','planning_entities','character_relationships','story_arcs','knowledge_items','continuity_checks','author_style_samples','manuscript_protections','chapter_finalizations','bridge_action_requests','agent_candidates']) {
        const row = openDatabase().prepare(`SELECT project_id FROM ${table} WHERE id=?`).get(id)
        if (row) { projectId=row.project_id; break }
      }
      if (!projectId) projectId = openDatabase().prepare('SELECT a.project_id FROM story_arc_beats b JOIN story_arcs a ON a.id=b.arc_id WHERE b.id=?').get(id)?.project_id || ''
    }
    return creativeMutationQueue.run(projectId, async () => {
      // The UI shares write serialization with project-bound clients. A live
      // external run should be continued rather than duplicated from the UI.
      if (['agent:start','agent:start-inline'].includes(channel) && creativeInterface
        && openDatabase().prepare("SELECT 1 FROM agent_runs WHERE project_id=? AND json_extract(model_routes_json,'$.creativeRequestId') IS NOT NULL AND status NOT IN ('completed','cancelled','failed','stale')").get(projectId)) {
        creativeInterface.assertTargetAvailable(projectId, value, { focusReference: channel === 'agent:start-inline' && !value.freshStart })
      }
      const result = await handler(event, payload)
      if (projectId && /:(update|delete|reorder|document-save|style-save|entity-update|restore|save-sample|manual-confirm|amendment-confirm)$/.test(channel)) {
        invalidateCreativeDependencies(openDatabase(), projectId)
      }
      return result
    })
  }
  desktopHandlers.set(channel, execute)
  ipcMain.handle(channel, execute)
}

async function initializeCreativeInterface() {
  const db = openDatabase(), directory=path.join(app.getPath('userData'),'creative-interface')
  if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='creative_clients'").get()) {
    const backups = path.join(getLibraryDirectory(),'backups')
    fs.mkdirSync(backups,{ recursive:true,mode:0o700 })
    const backupFile=path.join(backups,`before-dual-book-${Date.now()}.sqlite`)
    await backup(db,backupFile)
    fs.chmodSync(backupFile,0o600)
  }
  creativeInterface = new CreativeInterface({ database:db,buildId:CREATIVE_BUILD_ID,queue:creativeMutationQueue,
    invoke:(channel,payload) => {
      const handler=creativeHandlers.get(channel)
      if (!handler) throw new Error('创作操作尚未注册')
      return handler(null,payload)
    },
    snapshot:projectId => readCreativeSnapshot(db,projectId),
    stageCandidate:input => {
      const defaults=bookAgentSettings(input.projectId)
      const agentProvider=normalizeAgentProvider(defaults.agentProvider)
      return agentRuntime.stageExternalCandidate({ ...input,modelRoutes:{ codexModel:agentProviderModel(defaults, agentProvider),
        codexReasoningEffort:agentProviderReasoningEffort(defaults, agentProvider),codexFastMode:agentProvider === 'codex' && defaults.fastMode,codexAuthMethod:agentRunSettings(defaults).codexAuthMethod,
        agentProvider } })
    },
    onChange:payload => publishCodexEvent('creative:changed',payload),
  })
  workDesignSync = new WorkDesignSync({ database:db, queue:creativeMutationQueue,
    snapshot:projectId => readCreativeSnapshot(db,projectId),
    onChange:payload => publishCodexEvent('creative:changed',payload) })
  const library = createLibraryInterface({ database: db,
    invoke: (operation, input) => desktopHandlers.get(operation)(null, input),
    changed: payload => publishCodexEvent('creative:changed', payload),
  })
  creativeServer = await startCreativeServer({ api:creativeInterface,library,directory,databasePath:getDatabaseInfo().path,buildId:CREATIVE_BUILD_ID })
}

function routingProject(projectId) {
  return openDatabase().prepare('SELECT creative_preferences_json FROM projects WHERE id=?').get(projectId)
}

function bookAgentSettings(projectId) {
  return effectiveAgentSettings(routingProject(projectId), loadCodexSettings())
}

function bookModels(projectId) {
  return effectiveModelSettings(routingProject(projectId), loadModelSettings())
}

function registerIpc() {
  // Preserve the existing handlers as the only implementation of creative actions.
  const ipcMain = { handle:registerAppHandler, on:nativeIpcMain.on.bind(nativeIpcMain) }
  ipcMain.handle('creative:preferences', (_event, payload) => {
    const db = openDatabase(), repo = createCreativePackRepository(db), binding = repo.getProjectBinding(payload.projectId)
    const project = db.prepare('SELECT creative_preferences_json, default_execution_mode FROM projects WHERE id=?').get(payload.projectId)
    if (!project || !binding) throw new Error('项目或能力包绑定不存在')
    return { preferences: JSON.parse(project.creative_preferences_json), executionMode: project.default_execution_mode,
      version: binding.version, workflows: [...binding.content.workflows.map(item => ({ id: item.id, name: item.name })),
        { id: COLLABORATIVE_WORKFLOW_ID, name: collaborativeWorkflow().name }],
      upgrade: binding.packId === OFFICIAL_PACK_ID && binding.version !== '1.3.0' ? repo.upgradePreview(payload.projectId, OFFICIAL_PACK_ID, '1.3.0') : null }
  })
  ipcMain.handle('creative:upgrade', (_event, payload) => {
    const db = openDatabase(), repo = createCreativePackRepository(db), binding = repo.getProjectBinding(payload.projectId)
    if (!payload.confirmed || binding?.digest !== payload.fromDigest) throw new Error('能力包绑定已变化，请重新预览并确认升级')
    db.exec('BEGIN IMMEDIATE')
    try {
      repo.bindProject(payload.projectId, OFFICIAL_PACK_ID, '1.3.0')
      db.prepare("UPDATE projects SET creative_preferences_json=json_set(creative_preferences_json,'$.mode','compact','$.boundaryMode','semantic') WHERE id=?").run(payload.projectId)
      db.exec('COMMIT')
    } catch (error) { db.exec('ROLLBACK'); throw error }
    return { version: '1.3.0' }
  })
  ipcMain.handle('authoring:samples', (_event, payload) => createAuthoringRepository(openDatabase()).listSamples(payload))
  ipcMain.handle('references:load', (_event, payload) => createReferenceNovelRepository(openDatabase()).state(payload.projectId))
  ipcMain.handle('references:import', async (event, payload) => {
    createReferenceNovelRepository(openDatabase()).state(payload.projectId)
    const selected = await dialogOptions('showOpenDialog', {
      title: '导入参考小说', properties: ['openFile', 'multiSelections'],
      filters: [{ name: '参考小说（每本最大10 MB）', extensions: ['txt', 'md', 'markdown', 'docx'] }],
    })
    if (selected.canceled || !selected.filePaths?.length) return { cancelled: true }
    if (selected.filePaths.length > 12) throw new Error('每次最多导入12本参考小说')
    const imported = []
    for (const filePath of selected.filePaths) imported.push(await readReferenceNovel(filePath))
    const projectId = payload.projectId
    const repo = createReferenceNovelRepository(openDatabase())
    const result = await creativeMutationQueue.run(projectId, () => repo.importBooks(projectId, imported))
    const analysis = await analyzeImportedReferences(event, payload, repo, result)
    return { ...result, ...analysis }
  })
  ipcMain.handle('references:analyze-imported', (event, payload) => {
    const repo = createReferenceNovelRepository(openDatabase())
    return analyzeImportedReferences(event, payload, repo, repo.state(payload.projectId))
  })
  ipcMain.handle('references:book-update', (_event, payload) => createReferenceNovelRepository(openDatabase()).updateBook(payload))
  ipcMain.handle('references:book-delete', (_event, payload) => createReferenceNovelRepository(openDatabase()).removeBook(payload))
  ipcMain.handle('references:packet', (_event, payload) => createReferenceNovelRepository(openDatabase()).taskPacket(payload))
  ipcMain.handle('references:browse', (_event, payload) => browseReferenceNovel(getDatabaseInfo().path, payload))
  ipcMain.handle('references:settings-save', (_event, payload) => createReferenceNovelRepository(openDatabase()).saveSettings(payload))
  ipcMain.handle('references:trial-save', (_event, payload) => createReferenceNovelRepository(openDatabase()).saveTrial(payload))
  ipcMain.handle('references:compare', (_event, payload) => runReferenceComparison(payload))
  ipcMain.handle('references:compare-stop', (_event, payload) => { stopReferenceComparison(payload.projectId) })
  ipcMain.handle('references:compare-read', (_event, payload) => createReferenceNovelRepository(openDatabase()).comparison(payload.projectId, payload.id))
  ipcMain.handle('references:compare-vote', (_event, payload) => createReferenceNovelRepository(openDatabase()).judgeComparison(payload))
  ipcMain.handle('references:guide-save', (_event, payload) => createReferenceNovelRepository(openDatabase()).saveGuide(payload))
  ipcMain.handle('references:style-save', (_event, payload) => createReferenceNovelRepository(openDatabase()).applyGuide(payload))
  ipcMain.handle('authoring:save-sample', (_event, payload) => createAuthoringRepository(openDatabase()).saveSample(payload))
  ipcMain.handle('authoring:protections', (_event, payload) => createAuthoringRepository(openDatabase()).protections(payload))
  ipcMain.handle('authoring:protect', (_event, payload) => createAuthoringRepository(openDatabase()).protect(payload))
  ipcMain.handle('workspace:load', (_event, projectId) => loadWorkspace(projectId))
  ipcMain.handle('workspace:catalog', (_event, payload = {}) => loadWorkspaceCatalog(payload.projectId, { select: payload.select !== false }))
  ipcMain.handle('workspace:chapter', (_event, payload) => getWorkspaceChapter(payload))
  ipcMain.handle('workspace:snapshot', (_event, projectId) => loadWorkspaceSnapshot(projectId))
  ipcMain.handle('projects:list', listProjects)
  ipcMain.handle('project:create', (_event, input) => {
    const workspace = createProject(input)
    try {
      const codexWorkspace = createCodexBookWorkspace({ baseDirectory: getLibraryDirectory(), project: workspace.project })
      const claudeWorkspace = createCodexBookWorkspace({ baseDirectory: getLibraryDirectory(), project: workspace.project, provider: 'claude' })
      return { ...workspace, codexWorkspace: { root: codexWorkspace.root, descriptor: codexWorkspace.descriptor }, claudeWorkspace: { root: claudeWorkspace.root, descriptor: claudeWorkspace.descriptor } }
    } catch (error) {
      console.error(`[Codex] 新书《${workspace.project.title}》的书籍工作区创建失败：${error.message}`)
      return { ...workspace, codexWorkspaceError: error.message }
    }
  })
  ipcMain.handle('project:update', (_event, patch) => updateProject(patch))
  ipcMain.handle('project:archive', (_event, projectId) => archiveProject(projectId))
  ipcMain.handle('project:restore', (_event, projectId) => restoreProject(projectId))
  let pendingProjectDelete = null
  ipcMain.handle('project:delete', (_event, projectId) => {
    if (pendingProjectDelete) {
      if (pendingProjectDelete.projectId === projectId) return pendingProjectDelete.promise
      throw new Error('已有书籍正在删除，请稍后再试')
    }
    const promise = (async () => {
      await deleteProjectOffMainThread({ databasePath: getDatabaseInfo().path, projectId })
      try { for (const provider of ['codex', 'claude', 'grok', 'antigravity']) removeCodexBookWorkspace({ baseDirectory: getLibraryDirectory(), projectId, provider }) }
      catch (error) { console.warn(`[Codex] 清理书籍工作区失败：${error.message}`) }
      return loadWorkspaceCatalog()
    })()
    pendingProjectDelete = { projectId, promise }
    promise.finally(() => { pendingProjectDelete = null }).catch(() => {})
    return promise
  })
  ipcMain.handle('zhuque:result', (_event, input) => zhuqueDetection().getResult(input))
  ipcMain.handle('references:import-document', async (event, input) => {
    const book = await readUploadedReference(input.filename, input.base64)
    const repo = createReferenceNovelRepository(openDatabase())
    const imported = repo.importBooks(input.projectId, [book])
    const analysis = await analyzeImportedReferences(event, input, repo, imported)
    return { ...imported, ...analysis }
  })
  ipcMain.handle('project:backup-data', (_event, projectId) => exportProjectBackup(projectId))
  ipcMain.handle('project:export-document', (_event, { projectId, format }) => {
    const content = manuscriptExport(loadWorkspaceSnapshot(projectId), format)
    return Buffer.isBuffer(content) ? { format, base64: content.toString('base64') } : { format, text: content }
  })
  ipcMain.handle('project:import-document', (_event, { format, title, text, base64 }) => {
    if (!['txt', 'md', 'markdown', 'docx'].includes(format)) throw new Error('请选择 TXT、Markdown 或 DOCX')
    const value = format === 'docx' ? base64 : text
    if (typeof value !== 'string' || !value.trim()) throw new Error('缺少正文内容')
    return importManuscriptData(parseManuscript(format === 'docx' ? Buffer.from(value, 'base64') : value, { format, fallbackTitle: title }))
  })
  ipcMain.handle('project:restore-data', (_event, backup) => restoreProjectBackupData(backup))
  ipcMain.handle('references:import-text', async (_event, input) => {
    const book = await readReferenceText(input.title, input.text)
    return createReferenceNovelRepository(openDatabase()).importBooks(input.projectId, [book])
  })
  ipcMain.handle('project:export-file', (_event, payload) => exportProjectFile(payload))
  ipcMain.handle('project:import-file', () => importProjectFile())
  ipcMain.handle('chapter:create', (_event, input) => createChapter(input))
  ipcMain.handle('chapter:update', (_event, patch) => updateChapter(patch))
  ipcMain.handle('zhuque:status', (_event, payload) => ({
    ...getZhuqueKeysStatus(),
    ...zhuqueDetection().getStatus(payload),
  }))
  ipcMain.handle('zhuque:mark-manually-checked', (_event, payload) => zhuqueDetection().markManuallyChecked(payload))
  const publishZhuqueKeys = (status) => {
    for (const window of BrowserWindow.getAllWindows()) window.webContents.send('zhuque:keys-changed', status)
    return status
  }
  ipcMain.handle('zhuque:key-add', (_event, input) => publishZhuqueKeys(addZhuqueApiKey(input)))
  ipcMain.handle('zhuque:key-select', (_event, id) => publishZhuqueKeys(selectZhuqueApiKey(id)))
  ipcMain.handle('zhuque:key-remove', (_event, id) => publishZhuqueKeys(removeZhuqueApiKey(id)))
  ipcMain.handle('zhuque:detect', (_event, payload) => zhuqueDetection().detect(payload))
  ipcMain.handle('zhuque:export', (_event, payload) => exportZhuqueReport({
    database: openDatabase(), getResult: target => zhuqueDetection().getResult(target),
    showSaveDialog: options => dialogOptions('showSaveDialog', options),
    writeFile: (filePath, content, encoding) => fs.promises.writeFile(filePath, content, encoding),
  }, payload))
  ipcMain.handle('chapters:reorder', (_event, input) => reorderChapters(input))
  ipcMain.handle('chapter:duplicate', (_event, chapterId) => duplicateChapter(chapterId))
  ipcMain.handle('chapter:delete', (_event, chapterId) => deleteChapter(chapterId))
  ipcMain.handle('revision:create', (_event, payload) => createRevision(payload))
  ipcMain.handle('revisions:list', (_event, chapterId) => listRevisions(chapterId))
  ipcMain.handle('revision:restore', (_event, payload) => restoreRevision(payload))
  ipcMain.handle('planning:load', (_event, projectId) => loadPlanningCenter(projectId))
  ipcMain.handle('planning:document-save', (_event, payload) => savePlanningDocument(payload))
  ipcMain.handle('planning:entity-create', (_event, payload) => createPlanningEntity(payload))
  ipcMain.handle('planning:entity-update', (_event, payload) => updatePlanningEntity(payload))
  ipcMain.handle('planning:entities-reorder', (_event, payload) => reorderPlanningEntities(payload))
  ipcMain.handle('planning:entity-delete', (_event, entityId) => deletePlanningEntity(entityId))
  ipcMain.handle('planning:relationship-create', (_event, payload) => createCharacterRelationship(payload))
  ipcMain.handle('planning:relationship-update', (_event, payload) => updateCharacterRelationship(payload))
  ipcMain.handle('planning:relationship-delete', (_event, id) => deleteCharacterRelationship(id))
  ipcMain.handle('planning:arc-create', (_event, payload) => createStoryArc(payload))
  ipcMain.handle('planning:arc-update', (_event, payload) => updateStoryArc(payload))
  ipcMain.handle('planning:arc-delete', (_event, id) => deleteStoryArc(id))
  ipcMain.handle('planning:arc-beat-create', (_event, payload) => createStoryArcBeat(payload))
  ipcMain.handle('planning:arc-beat-update', (_event, payload) => updateStoryArcBeat(payload))
  ipcMain.handle('planning:arc-beat-delete', (_event, id) => deleteStoryArcBeat(id))
  ipcMain.handle('planning:candidate-create', (_event, payload) => createPlanningCandidate(payload))
  ipcMain.handle('planning:candidate-resolve', (_event, payload) => resolvePlanningCandidate(payload))
  ipcMain.handle('story-change:create', (_event, payload) => createStoryChangeSet(payload))
  ipcMain.handle('story-change:get', (_event, id) => getStoryChangeSet(id))
  ipcMain.handle('story-change:list', (_event, payload) => listStoryChangeSets(payload))
  ipcMain.handle('story-change:selection', (_event, payload) => updateStoryChangeSelection(payload))
  ipcMain.handle('story-change:apply', (_event, payload) => applyStoryChangeSet(payload))
  ipcMain.handle('story-change:revert', (_event, id) => revertStoryChangeSet(id))
  ipcMain.handle('story-change:cancel', (_event, id) => updateStoryChangeStatus({ changeSetId: id, status: 'cancelled' }))
  ipcMain.handle('knowledge:load', (_event, projectId) => loadKnowledgeCenter(projectId))
  ipcMain.handle('knowledge:sync', (_event, projectId) => syncKnowledgeSources(projectId))
  ipcMain.handle('knowledge:checks-refresh', (_event, projectId) => refreshContinuityChecks(projectId))
  ipcMain.handle('knowledge:item-create', (_event, payload) => createKnowledgeItem(payload))
  ipcMain.handle('knowledge:item-update', (_event, payload) => updateKnowledgeItem(payload))
  ipcMain.handle('knowledge:items-reorder', (_event, payload) => reorderKnowledgeItems(payload))
  ipcMain.handle('knowledge:item-delete', (_event, itemId) => deleteKnowledgeItem(itemId))
  ipcMain.handle('knowledge:check-resolve', (_event, payload) => resolveContinuityCheck(payload))
  ipcMain.handle('knowledge:candidate-create', (_event, payload) => createKnowledgeCandidate(payload))
  ipcMain.handle('knowledge:candidate-resolve', (_event, payload) => resolveKnowledgeCandidate(payload))
  ipcMain.handle('knowledge:item-candidate-update', (_event, payload) => updateKnowledgeItemCandidate(payload))
  ipcMain.handle('knowledge:item-candidate-resolve', (_event, payload) => resolveKnowledgeItemCandidate(payload))
  ipcMain.handle('context:load', (_event, projectId) => loadContextManager(projectId))
  ipcMain.handle('context:update', (_event, payload) => updateContextProfile(payload))
  ipcMain.handle('context:rebuild', (_event, projectId) => rebuildContextMemories(projectId))
  ipcMain.handle('prompts:load', (_event, projectId) => loadPromptCenter(projectId))
  ipcMain.handle('prompts:template-save', (_event, payload) => savePromptTemplate(payload))
  ipcMain.handle('prompts:template-bind', (_event, payload) => bindPromptTemplate(payload))
  ipcMain.handle('prompts:style-save', (_event, payload) => saveStyleProfile(payload))
  ipcMain.handle('prompts:addon-save', (_event, payload) => savePromptAddon(payload))
  ipcMain.handle('prompts:addon-bind', (_event, payload) => setPromptAddonBinding(payload))
  ipcMain.handle('prompts:preview', (_event, payload) => compilePromptPreview(payload))
  const modelRouting = () => bookModelRepository(openDatabase(), loadModelSettings, loadCodexSettings)
  ipcMain.handle('models:book-load', (_event, { projectId }) => modelRouting().read(projectId))
  ipcMain.handle('models:book-save', (_event, payload) => modelRouting().save(payload))
  ipcMain.handle('models:book-options', async (_event, { projectId, agentProvider, model, reasoningEffort }) => {
    const current = modelRouting().read(projectId)
    const provider = agentProvider ?? current.agentProvider
    if (!['codex', 'antigravity', 'grok', 'qoder', 'claude'].includes(provider)) throw new Error('创作 Agent 无效')
    const result = await inspectCodexModels({ agentProvider: provider, model, reasoningEffort }, !reasoningEffort)
    return { agentProvider: provider, selected: result.status.selected, configOptions: result.status.configOptions || [], warning: result.status.configurationWarning || '' }
  })
  ipcMain.handle('models:load', () => loadModelSettings())
  ipcMain.handle('models:save', (_event, profile) => saveModelProfile(profile))
  ipcMain.handle('models:delete', (_event, id) => deleteModelProfile(id))
  ipcMain.handle('models:route', (_event, payload) => updateTaskRoute(payload.task, payload.modelProfileId))
  ipcMain.handle('models:test', async (_event, payload = {}) => {
    const profile = { ...payload, settings: payload.settings || {} }
    const apiKey = String(payload.apiKey || '') || (profile.id ? getModelApiKey(profile.id) : '')
    const capabilities = await probeModelCapabilities(profile, apiKey)
    return {
      ok: capabilities.text.supported,
      latencyMs: capabilities.text.latencyMs,
      gateway: 'embedded',
      model: { id: profile.id, provider: profile.provider, name: profile.name, model: profile.model },
      response: capabilities.text.response || '',
      capabilities,
      testedAt: capabilities.checkedAt,
    }
  })
  ipcMain.handle('codex:status', () => ({
    runtime: codexGateway.inspectRuntime(),
    qoderRuntime: qoderGateway.inspectRuntime(),
    grokRuntime: grokGateway.inspectRuntime(),
    antigravityRuntime: antigravityGateway.inspectRuntime(),
    claudeRuntime: claudeGateway.inspectRuntime(),
    settings: loadCodexSettings(),
    components: codexComponents.status(),
    modelCatalog: codexModelCatalog.get(),
  }))
  ipcMain.handle('codex:components-status', () => codexComponents.status())
  ipcMain.handle('codex:components-check', () => codexComponents.check())
  ipcMain.handle('codex:components-update', () => {
    const adapterRoot = inspectCodexUpdateAdapter({ appPath: path.join(__dirname, '..'), resourcesPath: process.resourcesPath })
    if (!adapterRoot) throw new Error('内置 ACP 适配器校验失败，请修复应用后更新组件')
    return codexComponents.update({ adapterRoot })
  })
  ipcMain.handle('codex:components-rollback', (_event, payload) => codexComponents.rollback(payload?.useBundled === true))
  ipcMain.handle('codex:settings-save', async (_event, payload) => {
    const before = loadCodexSettings()
    if (payload.grokCliPath !== undefined && before.grokCliPath !== payload.grokCliPath.trim()
      && grokGateway.useConfiguredPath(payload.grokCliPath)) await grokGateway.restartAdapter({ suppressErrors: true })
    if (payload.antigravityCliPath !== undefined && before.antigravityCliPath !== payload.antigravityCliPath.trim()
      && antigravityGateway.useConfiguredPath(payload.antigravityCliPath)) await antigravityGateway.restartAdapter({ suppressErrors: true })
    const saved = saveCodexSettings(payload)
    if (before.agentProvider !== saved.agentProvider || before.qoderCliPath !== saved.qoderCliPath) {
      await qoderGateway.restartAdapter({ suppressErrors: true })
    }
    // Active Claude runs keep their pinned CLI/model; path changes apply to the
    // next session rather than interrupting a manuscript generation.
    claudeGateway.useConfiguredPath(saved.claudeCliPath)
    publishRuntimeInfo()
    return saved
  })
  ipcMain.handle('codex:start-auth', async (_event, methodId) => {
    await codexGateway.authenticate(methodId || 'chat-gpt')
    return codexGateway.inspectRuntime()
  })
  ipcMain.handle('codex:cancel-auth', async () => codexGateway.restartAdapter({ suppressErrors: true }))
  const inspectCodexModels = async (payload = {}, directoryOnly = false) => {
    const diagnosticDirectory = path.join(app.getPath('userData'), 'codex-diagnostics')
    fs.mkdirSync(diagnosticDirectory, { recursive: true, mode: 0o700 })
    const provider = normalizeAgentProvider(payload.agentProvider)
    const gateway = agentGateway.gateway(provider)
    if (provider === 'codex' && payload.automatic && process.env.NOVEL_STUDIO_TEST_USER_DATA) {
      return { ok: false, skipped: true, message: '隔离界面测试：不调用外部 Codex 模型目录' }
    }
    if (provider === 'qoder' && qoderGateway.useConfiguredPath(payload.qoderCliPath)) {
      await qoderGateway.restartAdapter({ suppressErrors: true })
    }
    if (provider === 'grok' && grokGateway.useConfiguredPath(payload.grokCliPath ?? loadCodexSettings().grokCliPath)) {
      await grokGateway.restartAdapter({ suppressErrors: true })
    }
    if (provider === 'antigravity' && antigravityGateway.useConfiguredPath(payload.antigravityCliPath ?? loadCodexSettings().antigravityCliPath)) {
      await antigravityGateway.restartAdapter({ suppressErrors: true })
    }
    const read = async () => {
      try {
        return await gateway.testConnection({ cwd: diagnosticDirectory,
          model: String(payload.model || ''), configuredPath: provider === 'claude' ? payload.claudeCliPath : undefined,
          authMethod: payload.claudeAuthMethod || loadCodexSettings()?.claudeAuthMethod || 'cli', reasoningEffort: String(payload.reasoningEffort || ''), fastMode: Boolean(payload.fastMode) })
      } catch (error) {
        // A removed/renamed saved model must not block discovery of its replacement.
        if (!['codex','grok','antigravity'].includes(provider) || !directoryOnly || error.codexPhase !== 'session_config') throw error
        return { ...await gateway.testConnection({ cwd: diagnosticDirectory }), configurationWarning: error.message }
      }
    }
    const status = provider === 'codex' ? await codexModelCatalog.refresh(`${String(payload.model || '')}:${payload.reasoningEffort || ''}:${Boolean(payload.fastMode)}`, read) : await read()
    return { ok: true, status, message: provider === 'claude'
      ? 'Claude Code SDK 认证信息与模型目录已读取；未发送创作请求。实际模型权限及计费以调用结果和 Claude 账号规则为准。'
      : provider === 'antigravity' ? 'Antigravity 已建立本机会话并读取模型目录。'
      : provider === 'grok' ? 'Grok Build 本机登录态与模型目录已验证，未发送创作请求。'
      : provider === 'qoder'
      ? 'Qoder ACP 已建立诊断会话并正常释放；未发送创作请求。'
      : status.configurationWarning ? `模型目录已更新；原选择待重新验证：${status.configurationWarning}。默认模型保持不变。`
        : '模型目录与配置已回读，诊断连接已释放；未发送创作请求。' }
  }
  ipcMain.handle('codex:test', (_event, payload) => inspectCodexModels(payload))
  ipcMain.handle('codex:models', (_event, payload) => inspectCodexModels(payload, true))
  ipcMain.handle('codex:restart-adapter', () => codexGateway.restartAdapter())
  ipcMain.handle('grok:open-project', async (_event, projectId) => {
    const project = listProjects().find(item => item.id === String(projectId || ''))
    if (!project) throw new Error('项目不存在')
    const workspace = createCodexBookWorkspace({ baseDirectory: getLibraryDirectory(), project, provider: 'grok' })
    const error = await shell.openPath(workspace.root)
    if (error) throw new Error(error)
    return { root: workspace.root, projectId: project.id }
  })
  ipcMain.handle('antigravity:open-project', async (_event, projectId) => {
    const workspace = await prepareBookOperator(String(projectId || ''), 'antigravity')
    const desktopProject = ensureAntigravityProject(workspace)
    if (process.platform === 'darwin') {
      try {
        // Resolve the standalone client by bundle ID, including user installs and mounted apps.
        await promisify(execFile)('/usr/bin/open', ['-b', 'com.google.antigravity'])
        return { ...workspace, desktopProject, openedInDesktop: true }
      } catch (error) {
        if (!/kLSApplicationNotFoundErr|-10814|Unable to find application/i.test(error.stderr || error.message)) throw error
      }
    }
    if (process.platform === 'win32') {
      const exe = findWindowsAntigravity({ readShortcutLink: shortcut => shell.readShortcutLink(shortcut) })
      if (exe) {
        const launchError = await shell.openPath(exe)
        if (launchError) throw new Error(`本书已绑定到 ${workspace.root}，启动 Antigravity 失败：${launchError}`)
        return { ...workspace, desktopProject, openedInDesktop: true }
      }
    }
    const error = await shell.openPath(workspace.root)
    if (error) throw new Error(error)
    return { ...workspace, desktopProject, openedInDesktop: false }
  })
  ipcMain.handle('claude:open-project', async (_event, projectId) => {
    const project = listProjects().find(item => item.id === String(projectId || ''))
    if (!project) throw new Error('项目不存在')
    const workspace = createCodexBookWorkspace({ baseDirectory: getLibraryDirectory(), project, provider: 'claude' })
    const error = await shell.openPath(workspace.root)
    if (error) throw new Error(error)
    return { root: workspace.root, projectId: project.id }
  })
  ipcMain.handle('codex:open-project', async (_event, projectId) => {
    const workspace = await prepareBookOperator(String(projectId || ''), 'codex')
    const opened = await codexGateway.openDesktopWorkspace({ workspaceRoot: workspace.root, waitForRegistration: true })
    return { ...opened, operator: workspace.operator }
  })
  ipcMain.handle('work-design:state', (_event, projectId) => workDesignSync?.state(String(projectId || '')))
  ipcMain.handle('work-design:bind', (_event, payload) => workDesignSync?.saveBinding(payload || {}))
  ipcMain.handle('work-design:prompt', (_event, payload) => typeof payload === 'string'
    ? workDesignSync?.prompt(payload, 'auto')
    : workDesignSync?.prompt(String(payload?.projectId || ''), String(payload?.mode || 'auto')))
  ipcMain.handle('work-design:preview', (_event, payload) => workDesignSync?.preview(payload || {}))
  ipcMain.handle('work-design:apply', (_event, payload) => workDesignSync?.apply(payload || {}))
  ipcMain.handle('approvals:session-model-policy', (_event, payload = {}) => {
    const projectId = String(payload.projectId || '')
    if (!projectId || !listProjects().some((item) => item.id === projectId)) throw new Error('项目不存在')
    if (typeof payload.enabled === 'boolean') {
      if (payload.enabled) codexSessionModelApprovalProjects.add(projectId)
      else codexSessionModelApprovalProjects.delete(projectId)
    }
    return { projectId, enabled: codexSessionModelApprovalProjects.has(projectId), expiresOnAppExit: true }
  })
  ipcMain.handle('agent:start', (event, payload) => {
    const preferences = JSON.parse(routingProject(payload.projectId)?.creative_preferences_json || '{}')
    const codexDefaults = bookAgentSettings(payload.projectId)
    const stageModels = { ...Object.fromEntries(COLLABORATIVE_STAGES.map(({ id }) => [id, codexDefaults.agentProvider === 'antigravity' ? 'antigravity' : 'codex'])), ...preferences.collaborativeModels, ...payload.stageModels }
    const stageSettings = payload.stageAgentSettings ?? (payload.stageModels ? {} : preferences.collaborativeAgentSettings)
    const agentProvider = payload.workflowId === COLLABORATIVE_WORKFLOW_ID ? 'codex' : normalizeAgentProvider(payload.agentProvider ?? codexDefaults.agentProvider)
    return agentRuntime.start({
      ...payload,
      modelRoutes: {
        ...(payload._creativeRequestId ? { creativeRequestId:payload._creativeRequestId } : {}),
        modelProfileId: payload.modelProfileId || '',
        reviewerProfileId: payload.reviewerProfileId || bookModels(payload.projectId).reviewerProfileId || '',
        stageModels: payload.workflowId === COLLABORATIVE_WORKFLOW_ID ? stageModels : undefined,
        stageAgentSettings: Object.fromEntries(Object.entries(payload.workflowId === COLLABORATIVE_WORKFLOW_ID ? stageModels || {} : {}).filter(([,id]) => collaborativeAgentProvider(id)).map(([stage,id]) => {
          const defaults = agentRunSettings(codexDefaults, {}, collaborativeAgentProvider(id))
          const overrides = stageSettings?.[stage] || {}
          return [stage, { model: overrides.model ?? defaults.codexModel, reasoningEffort: overrides.reasoningEffort ?? defaults.codexReasoningEffort }]
        })),
      targetLength: Math.max(800, Math.min(12000, Math.round(Number(payload.targetLength) || 2000))),
        ...agentRunSettings(codexDefaults, payload, agentProvider),
      },
    }, event)
  })
  ipcMain.handle('agent:start-inline', (event, payload = {}) => {
    if (payload.target?.zhuqueDigest) {
      if (payload.task !== 'chapter' || payload.intent !== 'repair' || payload.target.kind !== 'manuscript'
        || payload.chapterId !== payload.target.targetId) throw new Error('朱雀辅助改稿目标必须是当前章节正文')
      zhuqueDetection().requireFreshResult({
        projectId: payload.projectId, chapterId: payload.chapterId, expectedDigest: payload.target.zhuqueDigest,
      })
    }
    const codexDefaults = bookAgentSettings(payload.projectId)
    const agentProvider = normalizeAgentProvider(payload.agentProvider ?? codexDefaults.agentProvider)
    return agentRuntime.startInline({
      ...payload,
      modelRoutes: {
        ...(payload._creativeRequestId ? { creativeRequestId:payload._creativeRequestId } : {}),
        modelProfileId: payload.modelProfileId || '',
        planning_field: payload.modelProfileId || '',
        reviewerProfileId: payload.reviewerProfileId || bookModels(payload.projectId).reviewerProfileId || '',
        appModelName: payload.modelProfileName || '',
        targetLength: Math.max(0, Math.min(12000, Math.round(Number(payload.targetLength) || 0))),
        ...agentRunSettings(codexDefaults, payload, agentProvider),
      },
    }, event)
  })
  ipcMain.handle('agent:continue-inline', (event, payload = {}) => agentRuntime.continueInline(payload, event))
  ipcMain.handle('chapter:finalize-start', async (_event, payload = {}) => {
    const settings = bookModels(payload.projectId)
    const requested = payload.reviewer || (settings.reviewerProfileId ? { profileId: settings.reviewerProfileId } : {})
    const executionMode = requested.executionMode ?? (requested.profileId ? 'app_model' : listProjects().find(item => item.id === payload.projectId)?.default_execution_mode || 'codex')
    const profileId = requested.profileId || settings.routes?.quality_review || ''
    const profile = settings.profiles.find(item => item.id === profileId && item.enabled)
    if (executionMode === 'app_model' && !profile) throw new Error('请先在模型设置中选择质量评审模型，或选择 Codex 独立审稿')
    const codex = bookAgentSettings(payload.projectId)
    const selectedAgentProvider = normalizeAgentProvider(requested.agentProvider ?? codex.agentProvider)
    const selectedAgentLabel = agentProviderLabel(selectedAgentProvider)
    const selectedAgentModel = agentProviderModel(codex, selectedAgentProvider)
    const reviewer = executionMode === 'codex'
      ? { executionMode, model: requested.model || selectedAgentModel, reasoningEffort: requested.reasoningEffort ?? agentProviderReasoningEffort(codex, selectedAgentProvider), fastMode: selectedAgentProvider === 'codex' && codex.fastMode,
          authMethod: agentRunSettings(codex, {}, selectedAgentProvider).codexAuthMethod, agentProvider: selectedAgentProvider,
          label: `${selectedAgentLabel} · 独立上下文审稿（相同模型时并非跨模型评审）` }
      : { executionMode, profileId, model: profile.model, provider: profile.provider, settings: profile.settings,
          label: `${profile.name} · 独立上下文审稿` }
    const replaceId = String(payload.replaceFinalizationId || '')
    if (replaceId) {
      const previous = chapterFinalizer.repository.get(replaceId)
      if (!previous || previous.project_id !== payload.projectId || previous.chapter_id !== payload.chapterId) {
        throw new Error('要替换的定稿任务不属于当前章节')
      }
      if (!['completed', 'cancelled', 'stale'].includes(previous.status)) {
        chapterFinalizer.repository.patch(previous.id, { status: 'cancelled', error: '已切换独立审稿方式' })
        for (const runId of [previous.review_run_id, previous.state_run_id].filter(Boolean)) await agentRuntime.cancel(runId)
      }
    }
    const record = chapterFinalizer.start({ projectId: payload.projectId, chapterId: payload.chapterId, reviewer,
      targetLength: payload.targetLength, freshStart: Boolean(payload.freshStart), deferReview: Boolean(payload.deferReview) })
    if (payload._creativeRequestId && !record.reused) {
      chapterFinalizer.repository.patch(record.id,{ checks_json:JSON.stringify({ ...record.checks,creativeRequestId:payload._creativeRequestId }) })
      return chapterFinalizer.repository.get(record.id)
    }
    return record
  })
  ipcMain.handle('chapter:finalize-get', (_event, payload = {}) => {
    const record = payload.id ? chapterFinalizer.repository.get(payload.id) : chapterFinalizer.repository.latest(payload.chapterId)
    if (record && !['cancelled', 'stale'].includes(record.status)) {
      invalidateCreativeDependencies(openDatabase(), record.project_id, { artifactKind: 'finalization', artifactId: record.id })
    }
    return record ? chapterFinalizer.repository.get(record.id) : null
  })
  ipcMain.handle('chapter:amendment-preview', (_event, payload = {}) => createChapterAmendmentRepository(openDatabase()).preview(payload))
  ipcMain.handle('chapter:manual-preview', (_event, payload = {}) => createManualFinalizationRepository(openDatabase()).preview(payload))
  ipcMain.handle('chapter:manual-confirm', (_event, payload = {}) => {
    creativeInterface?.assertTargetAvailable(payload.projectId, { chapterId: payload.chapterId })
    const result = createManualFinalizationRepository(openDatabase()).confirm(payload)
    publishCodexEvent('creative:changed', { projectId: payload.projectId, operation: 'finalization.manual' })
    return result
  })
  ipcMain.handle('chapter:amendment-confirm', (_event, payload = {}) => {
    creativeInterface?.assertTargetAvailable(payload.projectId, { chapterId: payload.chapterId })
    const result = createChapterAmendmentRepository(openDatabase()).confirm(payload)
    publishCodexEvent('creative:changed', { projectId: payload.projectId, operation: 'finalization.correct' })
    return result
  })
  ipcMain.handle('chapter:finalize-confirm', async (_event, payload = {}) => {
    let record = chapterFinalizer.repository.get(payload.id)
    if (!record) throw new Error('定稿记录不存在')
    invalidateCreativeDependencies(openDatabase(), record.project_id, { artifactKind: 'finalization', artifactId: record.id })
    record = chapterFinalizer.repository.get(payload.id)
    if (payload.action === 'cancel') {
      chapterFinalizer.repository.patch(record.id, { status: 'cancelled' })
      for (const runId of [record.review_run_id, record.state_run_id].filter(Boolean)) await agentRuntime.cancel(runId)
      return chapterFinalizer.repository.get(record.id)
    }
    if (payload.action === 'accept-state') {
      return chapterFinalizer.repository.confirm(record.id)
    }
    if (payload.action === 'correct-state') {
      return chapterFinalizer.repository.correctState(record.id, { sourceDigest: payload.sourceDigest,
        stateDigest: payload.stateDigest, corrections: payload.corrections, reason: payload.reason })
    }
    if (!['accept-review', 'start-review', 'resume'].includes(payload.action)) throw new Error('请选择明确的定稿操作')
    void chapterFinalizer.advance(record.id, { acceptReview: payload.action === 'accept-review', reason: String(payload.reason || '') })
    return chapterFinalizer.repository.get(record.id)
  })
  ipcMain.handle('agent:finish-inline', (_event, runId) => agentRuntime.finishInline(runId))
  ipcMain.handle('agent:list', (_event, payload) => listAgentRuns(payload))
  ipcMain.handle('agent:get', (_event, runId) => getAgentRun(runId))
  ipcMain.handle('agent:pause', (_event, runId) => agentRuntime.pause(runId))
  ipcMain.handle('agent:resume', (event, runId) => agentRuntime.resume(runId, event))
  ipcMain.handle('agent:cancel', (_event, runId) => agentRuntime.cancel(runId))
  ipcMain.handle('agent:confirm-candidate', (event, payload) => agentRuntime.confirmCandidate({ ...payload, accept: true }, event))
  ipcMain.handle('agent:collaborative-review', (event, payload) => agentRuntime.continueCollaborativeReview(payload, event))
  ipcMain.handle('agent:reject-candidate', (event, payload) => agentRuntime.confirmCandidate({ ...payload, accept: false }, event))
  ipcMain.handle('agent:retry-step', (event, payload) => agentRuntime.retryStep(payload, event))
  ipcMain.handle('agent:events', (_event, payload) => listAgentEvents(payload.agentRunId, payload))
  ipcMain.handle('approvals:list', (_event, payload) => listApprovalRequests(payload))
  ipcMain.handle('approvals:get', (_event, id) => getApprovalRequest(id))
  ipcMain.handle('approvals:resolve', (_event, payload) => {
    const before = getApprovalRequest(payload.id)
    const resolved = agentGateway.resolveApproval(payload)
    if (before?.agentRunId) {
      updateAgentRun(before.agentRunId, { status: payload.approved ? 'running' : 'paused' })
      if (before.agentStepId) updateAgentStep(before.agentStepId, {
        status: payload.approved ? 'running' : 'interrupted',
        approvalId: before.id,
        error: payload.approved ? '' : payload.reason || '用户拒绝审批',
      })
    }
    publishCodexEvent('approvals:event', resolved)
    return resolved
  })
  ipcMain.handle('generation:start', (event, payload) => runGenerationTask(event, payload))
  ipcMain.handle('generation:list', (_event, payload) => listGenerationRecords(payload))
  ipcMain.handle('generation:usage-summary', (_event, payload) => getProjectUsageSummary(payload?.projectId || payload))
  ipcMain.handle('generation:retry', (event, payload = {}) => {
    const source = getGenerationRecord(payload.recordId)
    if (!source) throw new Error('生成记录不存在')
    if (source.status === 'pending') throw new Error('当前生成任务仍在执行')
    if (source.task === 'rewrite') throw new Error('局部重写需要重新选择原文范围')
    if (!source.request?.task || !source.request?.projectId) throw new Error('旧生成记录缺少可重试任务快照')
    const override = payload.modelProfileId
    if (override && !taskAgentProfile(override)) throw new Error('重试执行器无效')
    const originalAgent = isTaskAgent(source.model?.provider) ? taskAgentProfileId(source.model.provider) : ''
    return runGenerationTask(event, { ...source.request, modelProfileId: override || originalAgent || source.request.modelProfileId, taskId: payload.taskId }, { retryOfId: source.id })
  })
  ipcMain.handle('generation:cancel', (_event, taskId) => modelGateway.cancel(String(taskId || '')))
  ipcMain.handle('quality:preflight', (_event, payload) => qualityPreflight(payload))
  ipcMain.handle('quality:list', (_event, payload) => listQualityReports(payload))
  ipcMain.handle('quality:get', (_event, reportId) => getQualityReport(reportId))
  ipcMain.handle('quality:blind-packet', (_event, reportId) => getBlindQualityReviewPacket(reportId))
  ipcMain.handle('quality:review', (event, payload) => reviewGenerationQuality(event, payload))
  ipcMain.handle('quality:repair', (event, payload) => repairQualityIssues(event, payload))
  ipcMain.handle('quality:human-review', (_event, payload) => addQualityHumanReview(payload))
  ipcMain.handle('benchmark:start', (event, payload) => runBenchmark(event, payload))
  ipcMain.handle('benchmark:list', (_event, payload) => listBenchmarkRuns(payload))
  ipcMain.handle('benchmark:get', (_event, runId) => getBenchmarkRun(runId))
  ipcMain.handle('benchmark:pause', (event, runId) => pauseBenchmark(event, runId))
  ipcMain.handle('benchmark:resume', (event, runId) => resumeBenchmark(event, runId))
  ipcMain.handle('benchmark:cancel', (_event, runId) => cancelBenchmark(runId))
  ipcMain.handle('runtime:info', runtimeInfo)
  ipcMain.handle('reader:status', () => readerPublication().status())
  ipcMain.handle('reader:save', (_event, payload) => readerPublication().save(payload))
  ipcMain.handle('reader:remote', () => readerPublication().remote())
  ipcMain.handle('reader:book-save', (_event, payload) => readerPublication().saveBook(payload))
  ipcMain.handle('reader:publish', async (_event, projectId) => {
    const state = readerPublication().status(), book = state.projects.find(p => p.id === projectId)
    if (!book?.scope) throw new Error('请先保存此书的发布设置')
    const choice = await dialogOptions('showMessageBox', { type: 'question', title: '发布书籍到阅读站',
      message: `发布《${book.title}》？`, detail: `目标：${state.origin}\n范围：${book.scope === 'all' ? '全部非空已保存正文，包含草稿' : '仅已定稿的非空正文'}\n手动发布会以此范围替换云端目录，排除的章节将撤下。正文将离开本机；设定、候选、检测和创作记录不上传。阅读权限按云端访问模式执行。`,
      buttons: ['取消', '确认发布'], defaultId: 0, cancelId: 0 })
    if (choice.response !== 1) return { cancelled: true }
    return readerPublication().publish(projectId)
  })
  ipcMain.handle('reader:access', async (_event, requireLogin) => {
    if (requireLogin === false) {
      const choice = await dialogOptions('showMessageBox', { type: 'warning', title: '公开阅读站', message: '允许任何人免登录阅读已发布的全部书籍？',
        detail: '链接可被转发；之后开启登录也不会撤回此前已被复制的正文。', buttons: ['取消', '开启免登录'], defaultId: 0, cancelId: 0 })
      if (choice.response !== 1) return { cancelled: true }
    }
    return readerPublication().access(requireLogin)
  })
  ipcMain.handle('reader:account', (_event, payload) => readerPublication().account(payload))
  ipcMain.handle('reader:unpublish', async (_event, projectId) => {
    const publisher = readerPublication(), { origin } = publisher.status()
    const { books } = await publisher.remote()
    const book = books.find(item => item.id === projectId)
    if (!book) throw new Error('此书已下架，请刷新已发布书籍')
    const choice = await dialogOptions('showMessageBox', { type: 'warning', title: '下架书籍', message: `从阅读站撤下《${book.title}》？`,
      detail: `目标：${origin}\n下架会从线上作者书架移除此书和已发布的章节，并关闭本机对此书的自动同步。之后可从本机重新发布。`,
      buttons: ['取消', '确认下架'], defaultId: 0, cancelId: 0 })
    if (choice.response !== 1) return { cancelled: true }
    return publisher.unpublish(projectId, { origin, revision: book.revision })
  })
  const storageStatus = () => ({ ...readStorageConfig(app.getPath('userData')),
    directory: getLibraryDirectory(), databasePath: getDatabaseInfo().path,
    historyCleanup: readHistoryCleanupSettings(openDatabase()),
    bootstrapDirectory: app.getPath('userData'), databaseBytes: fs.statSync(getDatabaseInfo().path).size })
  const assertStorageIdle = () => {
    if (agentRuntime?.active?.size || modelGateway.hasActiveTasks() || activeBenchmarkControls.size || creativeMutationQueue.tails.size || pendingProjectDelete || creativeInterface?.inflight?.size || readerPublisher?.isBusy()) throw new Error('请等待当前创作、审稿、发布或保存删除操作结束，再迁移书库')
  }
  ipcMain.handle('storage:status', storageStatus)
  ipcMain.handle('storage:history-cleanup-save', (_event, payload = {}) => {
    saveHistoryCleanupSettings(openDatabase(), { enabled: payload.enabled, retentionDays: payload.retentionDays })
    return storageStatus()
  })
  ipcMain.handle('storage:choose', async () => {
    assertStorageIdle()
    const result = await dialogOptions('showOpenDialog', { title: '选择空的数据文件夹', properties: ['openDirectory', 'createDirectory'] })
    if (result.canceled) return { cancelled: true }
    queueStorageMigration(app.getPath('userData'), result.filePaths[0])
    return storageStatus()
  })
  ipcMain.handle('storage:cancel', () => { cancelStorageMigration(app.getPath('userData')); return storageStatus() })
  ipcMain.handle('storage:open', () => shell.openPath(getLibraryDirectory()))
  ipcMain.handle('storage:restart', () => {
    assertStorageIdle()
    if (!readStorageConfig(app.getPath('userData')).pending) throw new Error('请先选择迁移目录')
    storageRestartRequested = true
    mainWindow?.close()
    return { closing: true }
  })
  ipcMain.on('window:close-response', (event, payload = {}) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) return
    if (!payload.saved && !payload.discard) { storageRestartRequested = false; quitWasRequested = false; return }
    closeResponsePending = true
    if (storageRestartRequested) { app.relaunch(); app.quit(); return }
    if (quitWasRequested) { app.quit(); return }
    mainWindow.close()
  })
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: '#1d2024',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  mainWindow = window
  window.on('close', (event) => {
    if (closeResponsePending || window.webContents.isLoading()) return
    event.preventDefault()
    void window.webContents.executeJavaScript(
      'Boolean(document.querySelector("#app")?.childElementCount)',
      true,
    ).then((rendererReady) => {
      if (window.isDestroyed()) return
      if (rendererReady) {
        window.webContents.send('window:close-requested')
        return
      }
      // If the renderer failed before Vue mounted, there is no listener that
      // can answer the save-before-close handshake. Let the window close.
      closeResponsePending = true
      window.close()
    }).catch(() => {
      if (window.isDestroyed()) return
      closeResponsePending = true
      window.close()
    })
  })
  window.on('closed', () => {
    if (mainWindow === window) {
      mainWindow = null
      closeResponsePending = false
    }
  })

  const devUrl = process.env.VITE_DEV_SERVER_URL
  window.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    console.log(`[Renderer:${level}] ${message} (${sourceId}:${line})`)
  })
  window.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error(`[Renderer] failed to load ${validatedURL}: ${errorCode} ${errorDescription}`)
  })
  if (devUrl) {
    window.loadURL(devUrl)
    if (process.env.NOVEL_STUDIO_OPEN_DEVTOOLS === '1') {
      window.webContents.openDevTools({ mode: 'detach' })
    }
  } else {
    window.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  }
}

// Both development and packaged smoke tests must use a separate database.
// Never silently ignore an explicit test directory in a packaged application.
if (process.env.NOVEL_STUDIO_TEST_USER_DATA) {
  const directory = path.resolve(process.env.NOVEL_STUDIO_TEST_USER_DATA)
  if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) throw new Error('测试数据目录需要预先建立')
  app.setPath('userData', directory)
}
if (!app.requestSingleInstanceLock()) app.quit()
app.on('second-instance', () => { if (mainWindow) { mainWindow.show(); mainWindow.focus() } })
app.whenReady().then(async () => {
  if (!app.hasSingleInstanceLock()) return
  Menu.setApplicationMenu(Menu.buildFromTemplate(applicationMenuTemplate()))
  const config = readStorageConfig(app.getPath('userData'))
  if (config.pending) {
    storageMigrationInProgress = true
    const progressWindow = new BrowserWindow({ width: 650, height: 240, resizable: false, closable: false,
      backgroundColor: '#f3f8f8', webPreferences: { nodeIntegration: false, contextIsolation: true } })
    await progressWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent('<html lang="zh-CN"><body style="font:16px system-ui;color:#25464d;padding:24px"><h2>正在迁移书库</h2><p id="progress" role="status">准备核对；原书库保持不变…</p><small>复制 → 核验 → 切换。完成后自动打开应用，请保持磁盘连接。</small></body></html>')}`)
    try {
      const result = await runStorageMigration(config.pending, message => {
        if (!progressWindow.isDestroyed()) void progressWindow.webContents.executeJavaScript(`document.getElementById('progress').textContent=${JSON.stringify(message)}`).catch(() => {})
      })
      commitStorageMigration(app.getPath('userData'), config.pending, result)
    } catch (error) {
      const failed = { ...config, lastError: error.message }
      delete failed.pending
      writeStorageConfig(app.getPath('userData'), failed)
      dialog.showErrorBox('迁移未完成，继续使用原书库', `${error.message}\n原目录：${config.directory}\n迁移文件保留在：${config.pending.targetDirectory}`)
    } finally { progressWindow.destroy(); storageMigrationInProgress = false }
  }
  openDatabase()
  applicationDatabaseReady = true
  repairMissingCodexBookWorkspaces()
  await initializeCodexIntegration()
  const sweepIdleInlineRuns = async () => {
    if (idleInlineSweepRunning || !agentRuntime) return
    idleInlineSweepRunning = true
    try {
      await agentRuntime.finishIdleInlineRuns({ before: new Date(Date.now() - 60 * 60 * 1000).toISOString(), limit: 50 })
    } catch (error) {
      console.warn('空闲创作会话回收失败：', error)
    } finally {
      idleInlineSweepRunning = false
    }
  }
  idleInlineTimer = setInterval(() => { void sweepIdleInlineRuns() }, 5 * 60 * 1000)
  idleInlineTimer.unref?.()
  registerIpc()
  readerSyncTimer = setInterval(() => { if (readerPublisher) void readerPublisher.tick().catch(() => {}) }, 30_000)
  readerSyncTimer.unref?.()
  // Restore explicitly opted-in books on restart, not only after opening settings.
  readerPublication()
  await initializeCreativeInterface()
  startGoService()
  createWindow()
  setTimeout(() => { void sweepIdleInlineRuns() }, 10_000).unref?.()
  const scheduleStorageMaintenance = (delay) => {
    if (storageMaintenanceStopped) return
    storageMaintenanceTimer = setTimeout(async () => {
      if (storageMaintenanceStopped) return
      if (agentRuntime?.active?.size || codexGateway?.sessions?.size || modelGateway.hasActiveTasks() || creativeMutationQueue.tails.size || creativeInterface?.inflight?.size || Date.now() - lastForegroundWriteAt < 30_000) {
        scheduleStorageMaintenance(30_000)
        return
      }
      try {
        const policy = readHistoryCleanupSettings(openDatabase())
        if (historyCleanupDue(policy)) {
          try {
            const cleanup = await runAutomaticHistoryCleanup(getDatabaseInfo().path, {
              codexHome: path.resolve(process.env.CODEX_HOME || path.join(os.homedir(), '.codex')),
              retentionDays: policy.retentionDays,
            })
            saveHistoryCleanupSettings(openDatabase(), { lastRunAt: new Date().toISOString(), lastResult: cleanup, lastError: '' })
          } catch (error) {
            saveHistoryCleanupSettings(openDatabase(), { lastRunAt: new Date().toISOString(), lastError: error.message })
            console.warn('自动任务历史清理暂缓：', error)
          }
        }
        const result = await runStorageMaintenanceBatch(getDatabaseInfo().path)
        const hasMore = result.receipts.scanned > 0 || result.events.scanned > 0
        scheduleStorageMaintenance(hasMore ? 10_000 : 5 * 60_000)
      } catch (error) {
        console.warn('书库后台整理暂缓：', error)
        scheduleStorageMaintenance(60_000)
      }
    }, delay)
    storageMaintenanceTimer.unref?.()
  }
  scheduleStorageMaintenance(30_000)
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
}).catch(error => {
  dialog.showErrorBox('书库启动未完成', error.message)
  app.quit()
})

app.on('window-all-closed', () => {
  if (storageMigrationInProgress) return
  if (process.platform !== 'darwin') {
    stopGoService()
    app.quit()
  }
})

app.on('before-quit', event => {
  if (storageMigrationInProgress) { event.preventDefault(); return }
  // A window close may be cancelled by the save handshake. Do not shut down
  // services or expire approvals until saving has succeeded and quit resumes.
  quitWasRequested = true
})

app.on('will-quit', () => {
  if (readerSyncTimer) clearInterval(readerSyncTimer)
  readerPublisher?.stop()
  if (idleInlineTimer) clearInterval(idleInlineTimer)
  if (codexComponentTimer) clearInterval(codexComponentTimer)
  storageMaintenanceStopped = true
  if (storageMaintenanceTimer) clearTimeout(storageMaintenanceTimer)
  void creativeServer?.close()
  stopGoService()
  if (applicationDatabaseReady) {
    try { expirePendingApprovalRequests() }
    catch (error) { console.warn('退出时审批清理失败：', error.message) }
  }
  void agentGateway?.shutdown()
})
