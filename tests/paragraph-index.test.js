import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { runMigrations } from '../electron/database-migrations.js'
import { createWorkspaceRepository } from '../electron/workspace-repository.js'
import { createCodexRepository } from '../electron/codex-repository.js'
import { searchIndexedParagraphs, syncChapterParagraphIndex } from '../electron/paragraph-index.js'
import { buildCreativeContext, invalidateCreativeDependencies, recordCreativeDependencies } from '../electron/creative-context.js'

const now = '2026-12-04T00:00:00.000Z'

test('inverted paragraph index supports incremental updates and BM25/IDF recall across 120 chapters', () => {
  const db = new DatabaseSync(':memory:')
  runMigrations(db)
  try {
    const store = createWorkspaceRepository(db)
    const { project } = store.createProject({ title: '百万字长篇压力测试', genre: '悬疑', idea: '追踪旧怀表与暗室机关' })
    const chapters = []
    for (let i = 1; i <= 120; i++) {
      const ch = i === 1
        ? store.loadWorkspace(project.id).chapters[0]
        : store.createChapter({ projectId: project.id, title: `第${i}章` })
      const body = i === 17
        ? '雨夜里，林砚在钟表铺夹层摸出一块刻着庚子年号的黄铜怀表，表盖内侧藏着半张电报密码。\n\n老板娘低声说这表不能让巡捕房看见。'
        : `第${i}章常规推进段落，街道行人来往，林砚在街口买了一碗热面，顺手翻看当日报纸。\n\n夜风吹过长街，灯影摇晃。`
      store.updateChapter({ id: ch.id, manuscript: body })
      chapters.push(ch)
    }

    const start = Date.now()
    const hits = searchIndexedParagraphs(db, {
      projectId: project.id,
      maxChapterNo: 120,
      queryText: '黄铜怀表 电报密码 钟表铺',
      limit: 5,
    })
    const elapsed = Date.now() - start

    assert.ok(hits.length >= 1)
    assert.equal(hits[0].chapterNo, 17)
    assert.match(hits[0].text, /黄铜怀表/)
    assert.ok(elapsed < 500, `Expected fast indexed recall, got ${elapsed}ms`)

    // 增量更新第 17 章后，旧词元应被移除，新词元立即命中
    store.updateChapter({ id: chapters[16].id, manuscript: '林砚在码头仓库找到了沉箱里的青瓷药瓶。' })
    const oldHits = searchIndexedParagraphs(db, { projectId: project.id, maxChapterNo: 120, queryText: '黄铜怀表', limit: 5 })
    assert.equal(oldHits.length, 0)
    const newHits = searchIndexedParagraphs(db, { projectId: project.id, maxChapterNo: 120, queryText: '青瓷药瓶 码头仓库', limit: 5 })
    assert.equal(newHits[0].chapterNo, 17)
    assert.match(newHits[0].text, /青瓷药瓶/)
  } finally {
    db.close()
  }
})

test('invalidateCreativeDependencies scopes to active artifacts and supports targetKeys/artifactId filtering', () => {
  const db = new DatabaseSync(':memory:')
  runMigrations(db)
  try {
    db.prepare('INSERT INTO projects (id,title,genre,idea,style,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
      .run('p1', '精准失效测试', '都市', '旧想法', '旧文风', now, now)
    db.prepare('INSERT INTO chapters (id,project_id,chapter_no,title,status,card_json,scene_plan,manuscript,updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .run('ch1', 'p1', 1, '第一章', 'draft', '{}', '', '初始正文段落', now)
    for (const kind of ['foundation', 'world', 'outline']) {
      db.prepare('INSERT INTO planning_documents (project_id,kind,content_json,created_at,updated_at) VALUES (?,?,?,?,?)')
        .run('p1', kind, '{}', now, now)
    }
    db.prepare('INSERT INTO project_pack_bindings (id,project_id,pack_id,pack_version,bound_at,updated_at) VALUES (?,?,?,?,?,?)')
      .run('b1', 'p1', 'official.general-longform.zh-CN', '1.3.0', now, now)

    const repo = createCodexRepository(db)
    const run = repo.createInlineRun({ projectId: 'p1', chapterId: 'ch1', task: 'planning_field', target: { kind: 'planning_document', targetId: 'foundation', fieldKey: 'premise' } })
    const pendingCand = repo.createCandidate({ projectId: 'p1', runId: run.id, stepId: run.steps[0].id, artifactType: 'planning_field', sourceDigest: 's1', payload: { text: '待确认候选' } })
    const acceptedCand = repo.createCandidate({ projectId: 'p1', runId: run.id, stepId: run.steps[0].id, artifactType: 'planning_field', sourceDigest: 's1', payload: { text: '已接受候选' } })
    repo.resolveCandidate({ id: acceptedCand.id, accept: true, reason: '已接受' })

    const ctx = buildCreativeContext(db, { projectId: 'p1', chapterId: 'ch1' })
    recordCreativeDependencies(db, { projectId: 'p1', artifactKind: 'candidate', artifactId: pendingCand.id, sources: ctx.sources })
    recordCreativeDependencies(db, { projectId: 'p1', artifactKind: 'candidate', artifactId: acceptedCand.id, sources: ctx.sources })

    // 修改 style，但过滤 unrelated targetKeys 不应触发失效
    db.prepare("UPDATE projects SET style='新文风' WHERE id='p1'").run()
    assert.deepEqual(invalidateCreativeDependencies(db, 'p1', { targetKeys: ['planning_document:p1:foundation'] }), [])
    // 传入精确 targetKey 仅失效 pendingCand，自动跳过已接受的 acceptedCand
    const invalidated = invalidateCreativeDependencies(db, 'p1', { targetKeys: ['project:p1:style'] })
    assert.deepEqual(invalidated, [{ artifactId: pendingCand.id, targetKey: 'project:p1:style' }])
    assert.equal(db.prepare('SELECT status FROM agent_candidates WHERE id=?').get(pendingCand.id).status, 'stale')
    assert.equal(db.prepare('SELECT status FROM agent_candidates WHERE id=?').get(acceptedCand.id).status, 'accepted')
  } finally {
    db.close()
  }
})
