import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { runMigrations } from '../electron/database-migrations.js'
import { createWorkspaceRepository } from '../electron/workspace-repository.js'
import { createPromptRepository } from '../electron/prompt-repository.js'
import { normalizeModelUsage, prepareModelTask, runEmbeddedModelTask } from '../electron/model-adapter.js'
import { buildEditorAnnotations } from '../src/utils/editor-annotations.js'

test('normalizeModelUsage handles OpenAI, DeepSeek cache, and Anthropic/ACP token shapes', () => {
  assert.deepEqual(
    normalizeModelUsage({ prompt_tokens: 500, completion_tokens: 120, total_tokens: 620, prompt_tokens_details: { cached_tokens: 300 } }),
    { promptTokens: 500, completionTokens: 120, cachedTokens: 300, totalTokens: 620 },
  )
  assert.deepEqual(
    normalizeModelUsage({ input_tokens: 800, output_tokens: 200, cache_read_input_tokens: 400 }),
    { promptTokens: 800, completionTokens: 200, cachedTokens: 400, totalTokens: 1000 },
  )
  assert.equal(normalizeModelUsage({}), null)
})

test('streaming model request attaches stream_options.include_usage and captures usage from SSE', async (t) => {
  const profile = { id: 'ds', provider: 'deepseek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-v4-flash', settings: {} }
  const prepared = prepareModelTask({ task: 'chapter', modelProfile: profile, apiKey: 'test-key', project: {}, chapter: {} })
  assert.deepEqual(prepared.parameters.stream_options, { include_usage: true })

  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  globalThis.fetch = async () => new Response(
    'data: {"choices":[{"delta":{"content":"雨夜推开门。"}}]}\n\n'
    + 'data: {"choices":[],"usage":{"prompt_tokens":400,"completion_tokens":50,"total_tokens":450,"prompt_cache_hit_tokens":200}}\n\n'
    + 'data: [DONE]\n\n',
    { headers: { 'content-type': 'text/event-stream' } },
  )
  const result = await runEmbeddedModelTask(prepared, { taskId: 'sse-usage-1' })
  assert.equal(result.manuscript, '雨夜推开门。')
  assert.deepEqual(result.usage, { promptTokens: 400, completionTokens: 50, cachedTokens: 200, totalTokens: 450 })
})

test('prompt repository persists token usage, duration and aggregates project usage summary', () => {
  const db = new DatabaseSync(':memory:')
  runMigrations(db)
  try {
    const workspace = createWorkspaceRepository(db)
    const { project, chapters } = workspace.createProject({ title: '可观测统计测试' })
    let tick = Date.parse('2026-12-04T00:00:00.000Z')
    const promptRepo = createPromptRepository(db, { now: () => new Date(tick).toISOString() })

    const rec1 = promptRepo.startGenerationRecord({
      projectId: project.id,
      chapterId: chapters[0].id,
      task: 'chapter',
      model: { name: 'Claude Code', model: 'claude-sonnet-4-6' },
      promptSnapshot: { template: { id: 'builtin-chapter-v1', version: 20 } },
    })
    tick += 3500
    const done1 = promptRepo.finishGenerationRecord({
      id: rec1.id,
      status: 'completed',
      output: '正文一',
      attemptCount: 2,
      usage: { input_tokens: 1000, output_tokens: 400, cache_read_input_tokens: 600 },
    })
    assert.equal(done1.durationMs, 3500)
    assert.deepEqual(done1.usage, { promptTokens: 1000, completionTokens: 400, cachedTokens: 600, totalTokens: 1400 })

    const rec2 = promptRepo.startGenerationRecord({
      projectId: project.id,
      chapterId: chapters[0].id,
      task: 'quality_review',
      model: { name: 'DeepSeek', model: 'deepseek-v4-flash' },
      promptSnapshot: { template: { id: 'builtin-quality-review-v1', version: 8 } },
    })
    tick += 1500
    promptRepo.finishGenerationRecord({
      id: rec2.id,
      status: 'completed',
      output: '{}',
      attemptCount: 1,
      usage: { prompt_tokens: 500, completion_tokens: 100, total_tokens: 600, prompt_cache_hit_tokens: 150 },
    })

    const summary = promptRepo.getProjectUsageSummary(project.id)
    assert.equal(summary.totals.totalRuns, 2)
    assert.equal(summary.totals.completedRuns, 2)
    assert.equal(summary.totals.totalRetries, 1)
    assert.equal(summary.totals.totalTokens, 2000)
    assert.equal(summary.totals.cachedTokens, 750)
    assert.equal(summary.totals.cacheHitRate, 0.5)
    assert.equal(summary.totals.averageDurationMs, 2500)
    assert.equal(summary.byTask.length, 2)
    assert.equal(summary.byModel.length, 2)
  } finally {
    db.close()
  }
})

test('buildEditorAnnotations overlays protections, fresh zhuque flags and local rhythm signals', () => {
  const text = '门开了。是周砚。他站住了。这件事意味着危险将近。\n\n林砚收好铜钥匙，转身离开档案室。'
  const annotations = buildEditorAnnotations({
    text,
    protections: [{ id: 'p1', start_offset: 24, end_offset: 31, text: '林砚收好铜钥匙', active: 1 }],
    zhuqueResult: {
      stale: false,
      segments: [
        { text: '这件事意味着危险将近。', label: 1, confidence: 0.91 },
        { text: '林砚收好铜钥匙，转身离开档案室。', label: 0, confidence: 0.12 },
      ],
    },
  })
  assert.ok(annotations.some((a) => a.kind === 'protected' && text.slice(a.from, a.to) === '林砚收好铜钥匙'))
  assert.ok(annotations.some((a) => a.kind === 'zhuque-ai' && a.label.includes('91%')))
  assert.ok(annotations.some((a) => a.kind === 'rhythm' && a.label.includes('连续机械短句')))
  assert.ok(annotations.some((a) => a.kind === 'rhythm' && a.label.includes('抽象总结句')))

  // 过期朱雀报告不应被叠加
  const staleOnly = buildEditorAnnotations({
    text,
    zhuqueResult: { stale: true, segments: [{ text: '这件事意味着危险将近。', label: 1, confidence: 0.99 }] },
    showRhythm: false,
    showProtections: false,
  })
  assert.equal(staleOnly.length, 0)
})
