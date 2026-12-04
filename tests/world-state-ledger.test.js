import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { runMigrations } from '../electron/database-migrations.js'
import {
  auditWorldLedgerContinuity,
  loadLatestProjectWorldLedger,
  loadWorldStateBeforeChapter,
  rebuildProjectWorldLedger,
} from '../electron/world-state-ledger.js'
import { buildCreativeContext } from '../electron/creative-context.js'
import { createAuthoringRepository } from '../electron/authoring-repository.js'
import { createManualFinalizationRepository } from '../electron/chapter-manual-finalization.js'

const now = '2026-12-04T00:00:00.000Z'

function fixture() {
  const db = new DatabaseSync(':memory:')
  runMigrations(db)
  db.prepare('INSERT INTO projects (id,title,genre,idea,style,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
    .run('p1', '长篇连续性测试', '悬疑', '主角查旧案', '克制自然', now, now)
  for (const kind of ['foundation', 'world', 'outline']) {
    db.prepare('INSERT INTO planning_documents (project_id,kind,content_json,created_at,updated_at) VALUES (?,?,?,?,?)')
      .run('p1', kind, '{}', now, now)
  }
  db.prepare('INSERT INTO project_pack_bindings (id,project_id,pack_id,pack_version,bound_at,updated_at) VALUES (?,?,?,?,?,?)')
    .run('b1', 'p1', 'official.general-longform.zh-CN', '1.3.0', now, now)
  db.prepare("INSERT INTO planning_entities (id,project_id,kind,title,position,data_json,created_at,updated_at) VALUES ('char-1','p1','character','林砚',1,'{\"role\":\"主角\"}',?,?)")
    .run(now, now)
  return db
}

test('world ledger merges multi-chapter handoffs, resolves payoffs, updates possessions and feeds chapter first draft', () => {
  const db = fixture()
  try {
    for (let no = 1; no <= 4; no++) {
      db.prepare('INSERT INTO chapters (id,project_id,chapter_no,title,status,card_json,scene_plan,manuscript,updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(`ch-${no}`, 'p1', no, `第${no}章`, no < 4 ? 'completed' : 'draft',
          JSON.stringify({ goal: '林砚推进调查', requiredScenes: [] }), '', no < 4 ? `第${no}章正文内容。林砚打开旧匣子。` : '', now)
    }
    const ch1Handoff = {
      summary: '林砚取得铜钥匙并发现红印伏笔',
      facts: [{ subject: '林砚', predicate: '取得', object: '旧铜钥匙', certainty: 'confirmed' }],
      characterStates: [{ character: '林砚', location: '旧档案室', physical: '左腕擦伤', possessions: ['旧铜钥匙', '手电筒'], knows: ['地下室有暗门'] }],
      relationshipChanges: ['林砚 → 周明：开始互相戒备'],
      foreshadow: { setups: [{ text: '信封背面的红印' }], payoffs: [] },
      openThreads: [{ text: '查明暗门后的录音来源' }],
    }
    const ch2Handoff = {
      summary: '林砚移至天台，交出手电筒并兑现红印伏笔',
      facts: [],
      characterStates: [{ character: '林砚', location: '医院天台', possessions: ['已交出手电筒', '病历复印件'], knows: ['红印属于旧院长'] }],
      relationshipChanges: [],
      foreshadow: { setups: [], payoffs: [{ text: '信封背面的红印确认出自旧院长私人印章' }] },
      openThreads: [],
    }
    db.prepare(`INSERT INTO chapter_memories (chapter_id,project_id,chapter_no,title,summary,keywords_json,source_updated_at,created_at,updated_at,source_digest,handoff_json,confirmed,needs_review)
      VALUES ('ch-1','p1',1,'第1章',?,'[]',?,?,?,'d1',?,1,0)`).run(ch1Handoff.summary, now, now, now, JSON.stringify(ch1Handoff))
    db.prepare(`INSERT INTO chapter_memories (chapter_id,project_id,chapter_no,title,summary,keywords_json,source_updated_at,created_at,updated_at,source_digest,handoff_json,confirmed,needs_review)
      VALUES ('ch-2','p1',2,'第2章',?,'[]',?,?,?,'d2',?,1,0)`).run(ch2Handoff.summary, now, now, now, JSON.stringify(ch2Handoff))

    // 第 3 章由作者人工直接定稿（无交接）
    const manualRepo = createManualFinalizationRepository(db)
    const preview = manualRepo.preview({ projectId: 'p1', chapterId: 'ch-3' })
    manualRepo.confirm({
      projectId: 'p1', chapterId: 'ch-3', sourceDigest: preview.sourceDigest, previewDigest: preview.previewDigest,
      confirm: true, skipReview: true, skipHandoff: true, requestId: 'manual-ch3-test-001', reason: '作者核对直过',
    })

    // 添加一条作者认可片段
    const authoring = createAuthoringRepository(db)
    authoring.saveSample({ projectId: 'p1', chapterId: 'ch-1', text: '林砚打开旧匣子。', reason: '干净的动作起笔' })

    const ledger = rebuildProjectWorldLedger(db, 'p1')
    assert.equal(ledger.lastConfirmedChapterNo, 2)
    assert.equal(ledger.characters.length, 1)
    assert.equal(ledger.characters[0].location, '医院天台')
    assert.equal(ledger.characters[0].physical, '左腕擦伤')
    assert.deepEqual(ledger.characters[0].possessions, ['旧铜钥匙', '病历复印件'])
    assert.deepEqual(ledger.characters[0].knows, ['地下室有暗门', '红印属于旧院长'])
    assert.equal(ledger.activeForeshadows.length, 0)
    assert.equal(ledger.resolvedForeshadows.length, 1)
    assert.deepEqual(ledger.manualFinalizedChapters, [3])

    const beforeCh4 = loadWorldStateBeforeChapter(db, 'p1', 4)
    assert.equal(beforeCh4.chapterNo, 2)
    assert.deepEqual(beforeCh4.characters[0].possessions, ['旧铜钥匙', '病历复印件'])

    // 第 4 章首稿（chapter-first-draft）应完整注入：世界状态账本、人工定稿章节提醒、作者认可片段
    const draftContext = buildCreativeContext(db, { projectId: 'p1', chapterId: 'ch-4', task: 'chapter', intent: 'draft' })
    assert.equal(draftContext.diagnostics.retrieval, 'chapter-first-draft')
    assert.match(draftContext.text, /累计世界状态账本/)
    assert.match(draftContext.text, /旧铜钥匙/)
    assert.match(draftContext.text, /第 3 章由作者直接定稿/)
    assert.match(draftContext.text, /干净的动作起笔/)
    assert.ok(draftContext.sources.some((s) => s.targetKey.startsWith('world_ledger:')))
    assert.ok(draftContext.sources.some((s) => s.targetKey.startsWith('style_sample:')))
    assert.ok(draftContext.sources.some((s) => s.targetKey.endsWith(':manual-handoff-index')))
  } finally {
    db.close()
  }
})

test('world ledger continuity audit detects unreviewed handoffs, untracked characters and aging open threads', () => {
  const db = fixture()
  try {
    for (let no = 1; no <= 18; no++) {
      db.prepare('INSERT INTO chapters (id,project_id,chapter_no,title,status,card_json,scene_plan,manuscript,updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(`ch-${no}`, 'p1', no, `第${no}章`, 'draft', '{}', '', '', now)
    }
    db.prepare(`INSERT INTO chapter_memories (chapter_id,project_id,chapter_no,title,summary,keywords_json,source_updated_at,created_at,updated_at,source_digest,handoff_json,confirmed,needs_review)
      VALUES ('ch-1','p1',1,'第1章','摘要','[]',?,?,?,'d1',?,1,0)`)
      .run(now, now, now, JSON.stringify({
        characterStates: [{ character: '神秘老陈', physical: '跛脚', possessions: ['怀表'] }],
        openThreads: [{ text: '怀表夹层里的陌生照片' }],
      }))
    db.prepare(`INSERT INTO chapter_memories (chapter_id,project_id,chapter_no,title,summary,keywords_json,source_updated_at,created_at,updated_at,source_digest,handoff_json,confirmed,needs_review)
      VALUES ('ch-2','p1',2,'第2章','待复核','[]',?,?,?,'d2','{}',1,1)`).run(now, now, now)

    const latest = loadLatestProjectWorldLedger(db, 'p1')
    assert.equal(latest.lastConfirmedChapterNo, 1)
    const checks = auditWorldLedgerContinuity(db, 'p1')
    assert.ok(checks.some((c) => c.kind === 'unreviewed-handoff'))
    assert.ok(checks.some((c) => c.kind === 'untracked-ledger-character' && c.title.includes('神秘老陈')))
    assert.ok(checks.some((c) => c.kind === 'aging-open-thread'))
  } finally {
    db.close()
  }
})
