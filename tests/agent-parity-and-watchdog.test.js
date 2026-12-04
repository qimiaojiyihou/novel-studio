import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { runMigrations } from '../electron/database-migrations.js'
import { createWorkspaceRepository } from '../electron/workspace-repository.js'
import { taskAgentProfiles, isTaskAgent, taskAgentProfileId, taskAgentProviderName } from '../electron/task-agent-profiles.js'
import { bookModelRepository } from '../electron/book-model-routing.js'
import { collaborativeAgentProvider, collaborativeExecution, lockCollaborativeModels } from '../electron/collaborative-writing.js'
import { CodexAgentGateway } from '../electron/codex-agent-gateway.js'
import { cleanStaleAgentArtifacts } from '../electron/automatic-history-cleanup.js'

test('all five CLI agents register as first-class task profiles without colliding with xAI Grok API profile', () => {
  assert.deepEqual(taskAgentProfiles.map((p) => p.id), [
    'agent:codex', 'agent:antigravity', 'agent:claude', 'agent:grok', 'agent:qoder',
  ])
  for (const provider of ['codex', 'antigravity', 'claude', 'grok-build', 'qoder']) {
    assert.equal(isTaskAgent(provider), true)
  }
  // xAI API profile uses provider='grok', distinct from CLI provider='grok-build'
  assert.equal(isTaskAgent('grok'), false)
  assert.equal(taskAgentProviderName('grok-build'), 'grok')
  assert.equal(taskAgentProfileId('claude'), 'agent:claude')
  assert.equal(taskAgentProfileId('grok'), 'agent:grok')
  assert.equal(taskAgentProfileId('qoder'), 'agent:qoder')

  for (const [stageId, expected] of [['codex', 'codex'], ['antigravity', 'antigravity'], ['claude', 'claude'], ['grok-build', 'grok'], ['qoder', 'qoder']]) {
    assert.equal(collaborativeAgentProvider(stageId), expected)
  }
})

test('book model routing and collaborative workflow support Claude Code, Grok Build, and Qoder end-to-end', () => {
  const db = new DatabaseSync(':memory:')
  runMigrations(db)
  try {
    const store = createWorkspaceRepository(db)
    const { project } = store.createProject({ title: '多Agent混编测试' })
    const now = '2026-12-04T00:00:00.000Z'
    for (const profile of taskAgentProfiles) {
      db.prepare('INSERT OR IGNORE INTO model_profiles (id, provider, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
        .run(profile.id, profile.provider, profile.name, now, now)
    }
    const globalModels = () => ({
      profiles: taskAgentProfiles.map((p) => ({ ...p, enabled: true, model: '', settings: {} })),
      routes: { chapter: 'agent:codex', quality_review: 'agent:codex', planning_field: 'agent:codex' },
    })
    const globalAgent = () => ({ agentProvider: 'codex', model: '', reasoningEffort: 'high', claudeModel: 'sonnet', claudeReasoningEffort: 'high', qoderModel: 'auto', grokModel: 'grok-code' })
    const repo = bookModelRepository(db, globalModels, globalAgent)

    const saved = repo.save({
      projectId: project.id,
      agentProvider: 'claude',
      agentSettings: { claudeModel: 'claude-opus-4-6', claudeReasoningEffort: 'xhigh' },
      applyToTaskRoutes: true,
    })
    assert.equal(saved.agentProvider, 'claude')
    assert.equal(saved.routes.chapter, 'agent:claude')
    assert.equal(saved.reviewerProfileId, 'agent:claude')
    assert.equal(saved.stageModels.writing, 'claude')

    const mixed = repo.save({
      projectId: project.id,
      stageModels: { planning: 'antigravity', writing: 'claude', review: 'grok-build', repair: 'qoder' },
      stageAgentSettings: { writing: { model: 'claude-sonnet-4-6', reasoningEffort: 'high' } },
    })
    assert.deepEqual(mixed.stageModels, { planning: 'antigravity', writing: 'claude', review: 'grok-build', repair: 'qoder' })

    const locked = lockCollaborativeModels(db, { stageModels: mixed.stageModels, stageAgentSettings: mixed.stageAgentSettings })
    const run = { workflowId: 'collaborative-writing', modelRoutes: locked }
    const writingExec = collaborativeExecution(run, { key: 'chapter-draft' })
    assert.equal(writingExec.executionMode, 'codex')
    assert.equal(writingExec.modelRoutes.agentProvider, 'claude')
    assert.equal(writingExec.modelRoutes.codexModel, 'claude-sonnet-4-6')

    const repairExec = collaborativeExecution(run, { key: 'repair-draft' })
    assert.equal(repairExec.modelRoutes.agentProvider, 'qoder')
  } finally {
    db.close()
  }
})

test('ACP gateway idle watchdog aborts stalled turns and stays alive while streaming updates arrive', async () => {
  let cancelledCalls = 0
  const gateway = new CodexAgentGateway({
    supportsExecFallback: false,
    promptIdleTimeoutMs: 60,
  })
  gateway.connection = {
    prompt: async () => new Promise(() => {}),
    cancel: async () => { cancelledCalls += 1 },
  }
  gateway.sessions.set('run-stall', {
    sessionId: 'sess-stall',
    mirrorRoot: '/tmp',
    workspaceRoot: '/tmp',
    configOptions: [],
    events: [],
    content: '',
  })
  gateway.sessionToRun.set('sess-stall', 'run-stall')
  gateway._configureSession = async () => {}

  await assert.rejects(
    gateway.prompt({ agentRunId: 'run-stall', agentStepId: 'step-1', messages: [{ role: 'user', content: 'hi' }], allowExecFallback: false }),
    /长时间无流式响应/,
  )
  assert.ok(cancelledCalls >= 1)

  // 有持续流式心跳时不应超时
  const liveGateway = new CodexAgentGateway({ supportsExecFallback: false, promptIdleTimeoutMs: 80 })
  liveGateway.sessions.set('run-live', {
    sessionId: 'sess-live',
    mirrorRoot: '/tmp',
    workspaceRoot: '/tmp',
    configOptions: [],
    events: [],
    content: '',
  })
  liveGateway.sessionToRun.set('sess-live', 'run-live')
  liveGateway._configureSession = async () => {}
  liveGateway.connection = {
    prompt: async () => {
      for (let i = 0; i < 4; i++) {
        await new Promise((r) => setTimeout(r, 35))
        await liveGateway._handleSessionUpdate({
          sessionId: 'sess-live',
          update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: `片${i}` } },
        })
      }
      return { stopReason: 'end_turn', usage: { input_tokens: 10, output_tokens: 4 } }
    },
  }
  const result = await liveGateway.prompt({ agentRunId: 'run-live', agentStepId: 'step-2', messages: [{ role: 'user', content: 'hi' }], allowExecFallback: false })
  assert.equal(result.content, '片0片1片2片3')
})

test('cleanStaleAgentArtifacts removes expired scene temp dirs and completed mirrors while protecting active runs', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-artifacts-test-'))
  const tmpDir = path.join(root, 'tmp')
  const mirrorsRoot = path.join(root, 'mirrors')
  fs.mkdirSync(tmpDir)
  fs.mkdirSync(mirrorsRoot)
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))

  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE agent_runs(id TEXT PRIMARY KEY, status TEXT, updated_at TEXT);
    CREATE TABLE agent_candidates(run_id TEXT, status TEXT);
  `)
  t.after(() => db.close())

  const NOW = Date.parse('2026-12-04T00:00:00.000Z')
  const OLD_ISO = '2026-11-01T00:00:00.000Z'
  const OLD_DATE = new Date(OLD_ISO)
  const FRESH_DATE = new Date(NOW - 60_000)

  const staleTemp = path.join(tmpDir, 'novel-scene-session-old123')
  const freshTemp = path.join(tmpDir, 'novel-scene-session-fresh123')
  const otherTemp = path.join(tmpDir, 'unrelated-dir')
  for (const d of [staleTemp, freshTemp, otherTemp]) fs.mkdirSync(d)
  fs.utimesSync(staleTemp, OLD_DATE, OLD_DATE)
  fs.utimesSync(freshTemp, FRESH_DATE, FRESH_DATE)
  fs.utimesSync(otherTemp, OLD_DATE, OLD_DATE)

  const doneMirror = path.join(mirrorsRoot, 'run-done')
  const activeMirror = path.join(mirrorsRoot, 'run-active')
  for (const d of [doneMirror, activeMirror]) fs.mkdirSync(d)
  fs.utimesSync(doneMirror, OLD_DATE, OLD_DATE)
  fs.utimesSync(activeMirror, OLD_DATE, OLD_DATE)
  db.prepare("INSERT INTO agent_runs VALUES ('run-done', 'completed', ?)").run(OLD_ISO)
  db.prepare("INSERT INTO agent_runs VALUES ('run-active', 'waiting_confirmation', ?)").run(OLD_ISO)
  db.prepare("INSERT INTO agent_candidates VALUES ('run-active', 'pending')").run()

  const result = cleanStaleAgentArtifacts({ tmpDir, mirrorsRoot, database: db, now: NOW })
  assert.equal(result.tempRemoved, 1)
  assert.equal(result.mirrorsRemoved, 1)
  assert.equal(fs.existsSync(staleTemp), false)
  assert.equal(fs.existsSync(freshTemp), true)
  assert.equal(fs.existsSync(otherTemp), true)
  assert.equal(fs.existsSync(doneMirror), false)
  assert.equal(fs.existsSync(activeMirror), true)
})
