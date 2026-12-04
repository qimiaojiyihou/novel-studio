import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import {
  outputSchemaForTask,
  codexGenerationOutput,
  inlinePlanningInput,
  createCandidateApplicator,
} from '../electron/services/candidate-applicator.js'
import { createBenchmarkRunner } from '../electron/services/benchmark-runner.js'
import {
  safeFileName,
  importFormatFromPath,
  createProjectIoService,
} from '../electron/services/project-io.js'
import { createReferenceWorkflows } from '../electron/services/reference-workflows.js'

test('candidate-applicator: outputSchemaForTask 与 codexGenerationOutput 按任务返回正确契约', () => {
  const pack = { schemas: { chapterCard: { type: 'object', title: 'card' }, foundationBundle: { type: 'object', title: 'bundle' } } }
  assert.equal(outputSchemaForTask(pack, 'chapter_card').title, 'card')
  assert.equal(outputSchemaForTask(pack, 'planning_field', 'foundation_bundle').title, 'bundle')
  assert.deepEqual(outputSchemaForTask(pack, 'chapter').required, ['manuscript'])
  assert.deepEqual(outputSchemaForTask(pack, 'continuity_audit').required, ['issues', 'uncertain'])
  assert.equal(codexGenerationOutput({ structuredOutput: { a: 1 }, content: 'raw' }), '{"a":1}')
  assert.equal(codexGenerationOutput({ content: '纯文本' }), '纯文本')
})

test('candidate-applicator: inlinePlanningInput 支持规划文档与项目未保存草稿', () => {
  const workspace = { project: { id: 'p1', title: '夜巡者' } }
  const planningCenter = { documents: { foundation: { content: { logline: '旧梗概', theme: '代价' } } } }
  const docInput = inlinePlanningInput({
    step: { task: 'planning_field', input: { target: { kind: 'planning_document', targetId: 'foundation', fieldKey: 'logline', fieldLabel: '核心梗概' } } },
    workspace,
    planningCenter,
  })
  assert.equal(docInput.fieldKey, 'logline')
  assert.equal(docInput.currentValue, '旧梗概')
  assert.match(docInput.nearbyContext, /代价/)

  const draftInput = inlinePlanningInput({
    step: { task: 'planning_field', input: { target: { kind: 'project_brief_draft', fieldKey: 'idea', fieldLabel: '故事想法', draftContext: { title: '新书', genre: '赛博侦探', idea: '雨夜断电' } } } },
    workspace,
    planningCenter,
  })
  assert.equal(draftInput.targetLabel, '新书')
  assert.match(draftInput.boundaries, /赛博侦探/)
})

test('candidate-applicator: applyAgentCandidate 正确写入规划字段并在破坏受保护文本时拒绝写入正文', async () => {
  const savedDocs = []
  const revisions = []
  const updatedChapters = []
  const sourceText = '第一段保留原文。第二段待改写。'
  const sourceDigest = createHash('sha256').update(sourceText).digest('hex')

  const applicator = createCandidateApplicator({
    openDatabase: () => ({}),
    createAuthoringRepository: () => ({
      protections: () => [{ text: '第一段保留原文。', source_digest: sourceDigest }],
    }),
    getAgentRun: () => ({
      id: 'run-1',
      steps: [
        { id: 'step-plan', input: { target: { kind: 'planning_document', targetId: 'foundation', fieldKey: 'logline' } } },
        { id: 'step-manuscript', input: { intent: 'rewrite', target: {} } },
      ],
    }),
    applyStoryChangeSet: () => {},
    applyPlanningFoundationBundle: () => {},
    loadPlanningCenter: () => ({ documents: { foundation: { content: { theme: '宿命' } } } }),
    savePlanningDocument: (payload) => savedDocs.push(payload),
    updatePlanningEntity: () => {},
    updateChapter: (payload) => updatedChapters.push(payload),
    getWorkspaceChapter: () => ({ id: 'ch-1', manuscript: sourceText }),
    createRevision: (payload) => revisions.push(payload),
    createKnowledgeCandidate: () => {},
    getGenerationRecord: () => null,
    createQualityReport: () => {},
    deterministicQualityChecks: () => ({}),
    qualityEvidenceExecution: () => 'remote',
    manuscriptLengthRange: () => ({ target: 2500 }),
  })

  await applicator.applyAgentCandidate({
    run: { id: 'run-1', projectId: 'p1', workflowId: 'inline-action' },
    candidate: { id: 'c1', stepId: 'step-plan', artifactType: 'planning_field', payload: { text: '新的核心梗概' } },
  })
  assert.equal(savedDocs.length, 1)
  assert.equal(savedDocs[0].content.logline, '新的核心梗概')
  assert.equal(savedDocs[0].content.theme, '宿命')

  await assert.rejects(() => applicator.applyAgentCandidate({
    run: { id: 'run-1', projectId: 'p1', chapterId: 'ch-1', workflowId: 'inline-action' },
    candidate: { id: 'c2', stepId: 'step-manuscript', artifactType: 'manuscript', payload: { manuscript: '完全改掉的新正文。' } },
  }), /保护/)

  await applicator.applyAgentCandidate({
    run: { id: 'run-1', projectId: 'p1', chapterId: 'ch-1', workflowId: 'inline-action' },
    candidate: { id: 'c3', stepId: 'step-manuscript', artifactType: 'manuscript', payload: { manuscript: '第一段保留原文。第二段已升级。' } },
  })
  assert.equal(revisions.length, 1)
  assert.equal(updatedChapters.length, 1)
  assert.equal(updatedChapters[0].manuscript, '第一段保留原文。第二段已升级。')
})

test('project-io: safeFileName、importFormatFromPath 与导入导出服务闭环', async () => {
  assert.equal(safeFileName('测试:小说/2026?... '), '测试-小说-2026-')
  assert.equal(safeFileName('   '), '未命名小说')
  assert.equal(importFormatFromPath('/tmp/demo.DOCX'), 'docx')
  assert.equal(importFormatFromPath('/tmp/demo.markdown'), 'markdown')
  assert.equal(importFormatFromPath('/tmp/demo.novelstudio.json'), 'json')
  assert.equal(importFormatFromPath('/tmp/demo.txt'), 'txt')

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-project-io-'))
  try {
    const outFile = path.join(tmpDir, 'export.txt')
    const importedPayloads = []
    const io = createProjectIoService({
      dialogOptions: async (method) => {
        if (method === 'showSaveDialog') return { canceled: false, filePath: outFile }
        return { canceled: false, filePaths: [outFile] }
      },
      loadWorkspace: () => ({
        project: { id: 'p1', title: '长夜录' },
        chapters: [{ chapter_no: 1, title: '雨夜来客', manuscript: '屋檐滴水不断。' }],
      }),
      exportProjectBackup: () => ({ version: 1 }),
      restoreProjectBackupData: () => ({ projectId: 'restored' }),
      importManuscriptData: (parsed) => { importedPayloads.push(parsed); return { projectId: 'p-import' } },
    })

    const exported = await io.exportProjectFile({ projectId: 'p1', format: 'txt' })
    assert.equal(exported.cancelled, false)
    assert.ok(fs.existsSync(outFile))
    assert.match(fs.readFileSync(outFile, 'utf8'), /雨夜来客/)

    const imported = await io.importProjectFile()
    assert.equal(imported.cancelled, false)
    assert.equal(imported.mode, 'manuscript')
    assert.equal(imported.projectId, 'p-import')
    assert.equal(importedPayloads.length, 1)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('benchmark-runner: pause/resume/cancel 控制流与状态更新正确', async () => {
  const events = []
  const cancelledTasks = []
  const runState = { id: 'bench-1', status: 'running', summary: { completedSteps: 1, totalSteps: 10, paused: false } }
  const runner = createBenchmarkRunner({
    getAppPath: () => process.cwd(),
    fallbackRootDir: process.cwd(),
    getBenchmarkRun: () => ({ ...runState }),
    updateBenchmarkRun: (_id, patch) => {
      Object.assign(runState, patch)
      return { ...runState }
    },
    cancelModelTask: async (taskId) => { cancelledTasks.push(taskId) },
  })
  const fakeEvent = { sender: { isDestroyed: () => false, send: (ch, payload) => events.push({ ch, payload }) } }

  runner._controls.set('bench-1', { paused: false, cancelled: false })
  runner._tasks.set('bench-1', 'task-step-1')

  const paused = runner.pauseBenchmark(fakeEvent, 'bench-1')
  assert.equal(paused.summary.paused, true)
  assert.equal(runner._controls.get('bench-1').paused, true)
  assert.equal(events.at(-1).payload.type, 'pause-requested')

  const resumed = runner.resumeBenchmark(fakeEvent, 'bench-1')
  assert.equal(resumed.summary.paused, false)
  assert.equal(runner._controls.get('bench-1').paused, false)
  assert.equal(events.at(-1).payload.type, 'resumed')

  const cancelled = await runner.cancelBenchmark('bench-1')
  assert.equal(cancelled.status, 'cancelled')
  assert.equal(runner._controls.get('bench-1').cancelled, true)
  assert.deepEqual(cancelledTasks, ['task-step-1'])
})

test('reference-workflows: stopReferenceComparison 可中止进行中的盲评控制器且分析防重入', async () => {
  const workflows = createReferenceWorkflows({
    openDatabase: () => ({}),
    getUserDataPath: () => os.tmpdir(),
    bookAgentSettings: () => ({}),
    bookModels: () => ({ profiles: [], routes: {} }),
    getModelApiKey: () => '',
    getCodexGateway: () => null,
    getModelGateway: () => null,
    runGenerationTask: async () => ({ execution: 'mock' }),
  })
  const controller = new AbortController()
  workflows._activeComparisons.set('p-1', controller)
  workflows.stopReferenceComparison('p-1')
  assert.equal(controller.signal.aborted, true)

  workflows._activeImportAnalyses.add('p-1')
  const busy = await workflows.analyzeImportedReferences(null, { projectId: 'p-1', analyzeWith: 'app_model' }, {}, { needsAnalysis: true })
  assert.match(busy.analysisError, /已有分析正在运行/)
})
