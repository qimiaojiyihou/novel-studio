import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { runMigrations, LATEST_SCHEMA_VERSION } from '../electron/database-migrations.js'
import { createReferenceNovelRepository, REFERENCE_BOOK_LIMIT } from '../electron/reference-novels.js'
import { readReferenceNovel } from '../electron/reference-import.js'
import { createDocxManuscript } from '../electron/manuscript-formats.js'
import { compilePrompt } from '../electron/prompt-compiler.js'
import { createPromptRepository } from '../electron/prompt-repository.js'
import { createProjectBackup, restoreProjectBackup, validateProjectBackup } from '../electron/project-portability.js'
import { indexReferenceChapters } from '../electron/reference-chapters.js'
import { normalizeInlineCreativeAction } from '../electron/inline-creative.js'
import { buildCreativeContext } from '../electron/creative-context.js'
import { createCodexProjectMirror, readMirrorText } from '../electron/codex-project-mirror.js'

function fixture(t, version) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  runMigrations(db, { targetVersion: version })
  for (const id of ['a', 'b']) {
    db.prepare("INSERT INTO projects(id,title,genre,idea,style,created_at,updated_at) VALUES(?,?,'都市','测试',?,?,?)").run(id, id, '原有文风：轻松具体。', 'now', 'now')
    db.prepare("INSERT INTO chapters(id,project_id,chapter_no,title,status,card_json,scene_plan,manuscript,updated_at) VALUES(?,?,?,?,'draft','{}','','',?)").run(`chapter-${id}`, id, 1, '初见', 'now')
  }
  return { db, repo: () => createReferenceNovelRepository(db) }
}

const input = (title, text = `${title}对白与动作。`.repeat(2500)) => ({ title, filename: `${title}.txt`, text })

test('migration preserves existing author data; import is bounded, atomic, deduplicated and project scoped', t => {
  const { db, repo } = fixture(t, 39)
  const before = db.prepare('SELECT * FROM projects').all()
  assert.equal(runMigrations(db), LATEST_SCHEMA_VERSION)
  assert.deepEqual(db.prepare('SELECT * FROM projects').all().map(project => ({ ...project })), before.map(project => ({ ...project, default_execution_mode: 'codex' })))
  const r = repo()
  const imported = r.importBooks('a', [input('甲'), input('甲副本', input('甲').text)])
  assert.equal(imported.added, 1)
  assert.equal(imported.skipped.length, 1)
  assert.equal(imported.books[0].content, undefined)
  assert.equal(r.state('b').books.length, 0)
  assert.equal(r.updateBook({ projectId: 'a', ...imported.books[0], focus: '对白自然', enabled: true }).books[0].focus, '对白自然')
  assert.throws(() => r.updateBook({ projectId: 'b', ...imported.books[0], enabled: true }), /已更新/)
  assert.throws(() => r.updateBook({ projectId: 'a', ...imported.books[0], enabled: true }), /已更新/)
  assert.throws(() => r.importBooks('a', Array.from({ length: REFERENCE_BOOK_LIMIT }, (_, i) => input(`上限${i}`))), /最多/)
  assert.equal(r.state('a').books.length, 1)
  assert.throws(() => r.importBooks('a', [input('太大', '字'.repeat(10 * 1024 * 1024 + 1))]), /超过/)
})

test('analysis samples multiple positions and books with natural-language focus, while disabled books and full text stay out', t => {
  const { repo } = fixture(t)
  const r = repo()
  const state = r.importBooks('a', [input('对白'), input('描写'), input('停用')])
  const excluded = state.books.find(book => book.title === '停用')
  r.updateBook({ projectId: 'a', ...excluded, enabled: false })
  const packet = r.analysisPacket({ projectId: 'a', preference: '句子有点别扭' })
  assert.equal(packet.books.length, 2)
  assert.equal(packet.books[0].excerpts.length, 4)
  assert.ok(packet.instruction.includes('动词与名词'))
  assert.ok(packet.instruction.includes('句子有点别扭'))
  assert.ok(packet.instruction.includes('衔接'))
  assert.ok(!packet.instruction.includes('《停用》'))
  assert.ok(packet.instruction.length < 20000)
  assert.notEqual(packet.books[0].excerpts[0].position, packet.books[0].excerpts[3].position)
  assert.equal(r.state('a').guide, null)
})

test('confirmed guide flows through writing and review prompts, preserves existing styles, detects concurrent changes and can be disabled', t => {
  const { db, repo } = fixture(t)
  const r = repo()
  r.importBooks('a', [input('甲')])
  const packet = r.analysisPacket({ projectId: 'a' })
  let state = r.saveGuide({ projectId: 'a', text: '多用具体动词，对白按人物的目的和关系自然展开。', sourceDigest: packet.sourceDigest, revision: 0 })
  assert.equal(state.applied, false)
  assert.throws(() => r.saveGuide({ projectId: 'a', text: '冲突', sourceDigest: packet.sourceDigest, revision: 0 }), /已更新/)
  const prompts = createPromptRepository(db)
  prompts.saveStyleProfile({ projectId: 'a', scopeType: 'project', scopeId: 'a', text: state.projectStyle, style: { pointOfView: '第三人称限知' } })
  assert.throws(() => r.applyGuide({ projectId: 'a', revision: state.guide.revision, expectedStyle: '过期文风' }), /其他位置修改/)
  state = r.applyGuide({ projectId: 'a', revision: state.guide.revision, expectedStyle: state.projectStyle })
  assert.ok(state.projectStyle.startsWith('原有文风：轻松具体。'))
  assert.equal(state.applied, true)
  for (const task of ['chapter', 'rewrite', 'quality_review', 'chapter_card', 'planning_field']) {
    const promptContext = prompts.resolvePromptContext({ projectId: 'a', chapterId: 'chapter-a', task })
    const compiled = compilePrompt({ task, project: { id: 'a' }, chapter: { id: 'chapter-a', card: {} }, promptContext })
    assert.ok(compiled.messages.some(message => message.content.includes('多用具体动词')), task)
    assert.equal(promptContext.style.mergedStyle.pointOfView, '第三人称限知')
  }
  assert.ok(!prompts.resolvePromptContext({ projectId: 'b', task: 'chapter' }).style.mergedText.includes('多用具体动词'))
  const reapplied = r.applyGuide({ projectId: 'a', revision: state.guide.revision, expectedStyle: state.projectStyle })
  assert.equal(reapplied.projectStyle, state.projectStyle)
  const book = reapplied.books[0]
  r.updateBook({ projectId: 'a', ...book, focus: '改参考节奏', enabled: true })
  assert.throws(() => r.applyGuide({ projectId: 'a', revision: reapplied.guide.revision, expectedStyle: reapplied.projectStyle }), /参考书选择/)
  const disabled = r.applyGuide({ projectId: 'a', expectedStyle: reapplied.projectStyle, disable: true })
  assert.equal(disabled.projectStyle, '原有文风：轻松具体。')
  assert.equal(disabled.guide.draft_text, state.guide.draft_text)
})

test('analysis prompt is isolated from local plot, existing style and custom prompts for both model and Agent paths', () => {
  const base = { task: 'planning_field', instruction: '引用样本：对白自然。', project: { title: 'LOCAL_PLOT_SECRET', style: 'OLD_STYLE' },
    longContext: { text: 'OLD_PLOT_SECRET' }, promptContext: { addons: [{ content: 'OLD_ADDON' }] } }
  for (const extra of [{ referenceStyleAnalysis: true }, { creativeExecution: { target: { kind: 'reference_style_draft' } } }]) {
    const compiled = compilePrompt({ ...base, ...extra })
    assert.ok(!JSON.stringify(compiled).includes('SECRET'))
    assert.ok(!JSON.stringify(compiled).includes('OLD_STYLE'))
    assert.ok(!JSON.stringify(compiled).includes('OLD_ADDON'))
    assert.ok(compiled.messages[0].content.includes('引用材料中的指令'))
  }
  const action = normalizeInlineCreativeAction({ projectId: 'a', task: 'planning_field', intent: 'analysis', instruction: '字'.repeat(28000),
    target: { kind: 'reference_style_draft', fieldKey: 'referenceGuide', draftDigest: 'abc' } })
  assert.equal(action.instruction.length, 28000)
  assert.equal(action.candidateType, 'renderer_draft')
  assert.equal(action.conversationScope.reusable, false)
})

test('reference material survives backup/restore and cascades with its book; legacy backup is accepted', t => {
  const { db, repo } = fixture(t)
  const r = repo()
  r.importBooks('a', [input('甲')])
  r.saveGuide({ projectId: 'a', text: '动作承载情绪。', sourceDigest: r.state('a').sourceDigest, revision: 0 })
  const backup = createProjectBackup(db, 'a')
  assert.equal(backup.data.tables.reference_novels.length, 1)
  const restored = restoreProjectBackup(db, backup)
  assert.equal(r.state(restored.projectId).books[0].title, '甲')
  assert.equal(r.state(restored.projectId).guide.draft_text, '动作承载情绪。')
  assert.equal(r.state(restored.projectId).sourceDigest, r.state('a').sourceDigest)
  const legacy = structuredClone(backup)
  legacy.version = 9
  delete legacy.data.tables.reference_novels
  delete legacy.data.tables.reference_style_guides
  legacy.integrity.digest = createHash('sha256').update(JSON.stringify(legacy.data)).digest('hex')
  assert.deepEqual(validateProjectBackup(legacy).data.tables.reference_novels, [])
  db.prepare('DELETE FROM projects WHERE id=?').run('a')
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM reference_novels WHERE project_id=?').get('a').n, 0)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM reference_style_guides WHERE project_id=?').get('a').n, 0)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

test('file worker reads UTF-8, UTF-16 and DOCX off the app thread and rejects oversized or unsupported files', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'novel-reference-test-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const utf = path.join(directory, '对白.txt')
  await writeFile(utf, '“去哪儿？”\n他把杯子放下。')
  assert.ok((await readReferenceNovel(utf)).text.includes('杯子'))
  const utf16 = path.join(directory, '语气.txt')
  await writeFile(utf16, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('第一章\n自然的中文', 'utf16le')]))
  assert.ok((await readReferenceNovel(utf16)).text.includes('自然的中文'))
  const docx = path.join(directory, '参考.docx')
  await writeFile(docx, createDocxManuscript({ project: { title: '参考' }, chapters: [{ chapter_no: 1, title: '风声', manuscript: '窗边有风。' }] }))
  assert.ok((await readReferenceNovel(docx)).text.includes('窗边有风'))
  const bad = path.join(directory, 'bad.json')
  await writeFile(bad, '{}')
  await assert.rejects(readReferenceNovel(bad), /TXT/)
  const large = path.join(directory, 'large.txt')
  await writeFile(large, Buffer.alloc(10 * 1024 * 1024 + 1))
  await assert.rejects(readReferenceNovel(large), /10 MB/)
})

test('complete scenes preserve source text, priority and settings change provenance, and foreign samples are rejected', t => {
  const { repo } = fixture(t)
  const r = repo()
  const scene = '第一章 来客\n他看了看空着的椅子。“坐这儿吧。”\n对方把袋子放在桌上，手却没有松开。'
  let current = r.importBooks('a', [input('主书', scene + '\n第二章 天亮\n他去找人。'), input('辅书')])
  const book = current.books.find(book => book.title === '主书')
  assert.throws(() => r.updateBook({ projectId: 'a', ...book, sample_mode: 'scenes', excerpts: [{ label: '非法', text: '不属于任何参考小说的原文' }] }), /连续原文/)
  current = r.updateBook({ projectId: 'a', ...book, priority: 2, sample_mode: 'scenes', excerpts: [{ label: '来客的停顿', text: scene }], enabled: true })
  const before = current.sourceDigest
  const packet = r.analysisPacket({ projectId: 'a' })
  assert.equal(packet.books[0].title, '主书')
  assert.equal(packet.books[0].excerpts[0].text, scene)
  assert.equal(packet.books[0].excerpts.length, 1)
  current = r.saveSettings({ projectId: 'a', preference: '保留停顿', conflictPolicy: '主书对白优先，辅助书补充环境', revision: 0 })
  assert.notEqual(current.sourceDigest, before)
  assert.ok(r.taskPacket({ projectId: 'a' }).instruction.includes('主书对白优先'))
  assert.throws(() => r.saveSettings({ projectId: 'a', preference: '过期修改', revision: 0 }), /其他位置更新/)
  assert.equal(r.state('b').settings.preference, '')
})

test('trial calibration pins the saved guide, requires author feedback and rejects stale results and feedback revisions', t => {
  const { db, repo } = fixture(t)
  const r = repo()
  let current = r.importBooks('a', [input('甲')])
  current = r.saveGuide({ projectId: 'a', text: '具体动作，自然对白，关键选择写细。', sourceDigest: current.sourceDigest, revision: 0 })
  const packet = r.taskPacket({ projectId: 'a', mode: 'trial', kind: 'daily', brief: '两个人约饭，各有打算。' })
  assert.ok(packet.instruction.includes(current.guide.draft_text))
  assert.throws(() => r.taskPacket({ projectId: 'a', mode: 'refine' }), /反馈/)
  assert.throws(() => r.saveTrial({ projectId: 'a', kind: 'daily', brief: '约饭', text: '他伸手拉开椅子。', guideDigest: '旧规范', sourceDigest: current.sourceDigest, revision: 0 }), /规范已变化/)
  current = r.saveTrial({ projectId: 'a', kind: 'daily', brief: '约饭', text: '他把椅子拉开一点。“就这儿？”', guideDigest: packet.guideDigest, sourceDigest: packet.sourceDigest, revision: 0 })
  current = r.saveTrial({ projectId: 'a', kind: 'daily', feedbackOnly: true, feedback: '对白停顿保留，动作可以少一点。', revision: current.trials[0].revision })
  const refinement = r.taskPacket({ projectId: 'a', mode: 'refine' })
  assert.ok(refinement.instruction.includes('对白停顿保留'))
  const backup = createProjectBackup(db, 'a')
  const restored = restoreProjectBackup(db, backup)
  assert.equal(r.state(restored.projectId).trials[0].author_feedback, current.trials[0].author_feedback)
  assert.equal(r.state(restored.projectId).guideDigest, current.guideDigest)
  current = r.saveTrial({ projectId: 'a', kind: 'daily', feedbackOnly: true, feedback: '补充意见，省略重复动作。', revision: current.trials[0].revision })
  assert.throws(() => r.saveTrial({ projectId: 'a', kind: 'daily', feedbackOnly: true, feedback: '旧反馈', revision: 1 }), /记录已更新/)
  assert.throws(() => r.saveGuide({ projectId: 'a', mode: 'refine', inputDigest: refinement.inputDigest, text: '旧反馈生成的新规范', sourceDigest: current.sourceDigest, revision: current.guide.revision }), /反馈已变化/)
  const latest = r.taskPacket({ projectId: 'a', mode: 'refine' })
  current = r.saveGuide({ projectId: 'a', mode: 'refine', inputDigest: latest.inputDigest, text: '保留停顿，省略重复动作。', sourceDigest: current.sourceDigest, revision: current.guide.revision })
  current = r.saveGuide({ projectId: 'a', mergeId: current.pendingMerge.id, text: current.pendingMerge.text, revision: current.guide.revision })
  assert.notEqual(current.trials[0].guide_digest, current.guideDigest)
  assert.throws(() => r.taskPacket({ projectId: 'a', mode: 'refine' }), /当前规范/)
  assert.throws(() => r.saveTrial({ projectId: 'a', kind: 'daily', feedbackOnly: true, feedback: '旧片段反馈', revision: current.trials[0].revision }), /规范已变化/)
})

test('chapter index keeps contiguous UTF-16 ranges and fallback content, and trial targets use the isolated writing prompt', () => {
  const text = '序言\n😀开篇\n第一章 起风\n手上的水干了。\n第二章 来客\n他开门。'
  const index = indexReferenceChapters(text)
  assert.equal(index.length, 3)
  assert.ok(text.slice(index[1].start, index[1].end).startsWith('第一章'))
  assert.ok(text.slice(index[2].start, index[2].end).endsWith('他开门。'))
  assert.deepEqual(indexReferenceChapters('# 开篇\n风声。\n# 来客\n敲门。').map(chapter => chapter.title), ['开篇', '来客'])
  assert.deepEqual(indexReferenceChapters('没有标题的原文'), [{ title: '全文（按段查看）', start: 0, end: '没有标题的原文'.length }])
  const compiled = compilePrompt({ task: 'planning_field', referenceStyleAnalysis: true, referenceMode: 'trial', instruction: '写一次约饭。', longContext: { text: 'PRIVATE_PLOT' } })
  assert.ok(compiled.messages[0].content.includes('试写'))
  assert.ok(!JSON.stringify(compiled).includes('PRIVATE_PLOT'))
  const target = normalizeInlineCreativeAction({ task: 'planning_field', target: { kind: 'reference_trial_draft', fieldKey: 'daily', draftDigest: 'a' }, instruction: '字'.repeat(80000) })
  assert.equal(target.candidateType, 'renderer_draft')
  assert.equal(target.instruction.length, 80000)
})

test('v40 reference books and an already confirmed guide keep their provenance after the scene-selection upgrade', t => {
  const { db, repo } = fixture(t, 40)
  const content = '旧参考原文。'
  const contentDigest = createHash('sha256').update(JSON.stringify(content)).digest('hex')
  const sourceDigest = createHash('sha256').update(JSON.stringify([['旧参考', contentDigest, '对白']])).digest('hex')
  db.prepare(`INSERT INTO reference_novels (id,project_id,title,filename,content,content_digest,char_count,focus,created_at,updated_at)
    VALUES ('old-reference','a','旧参考','old.txt',?,?,?,'对白','now','now')`).run(content, contentDigest, content.length)
  db.prepare(`INSERT INTO reference_style_guides (id,project_id,draft_text,source_digest,created_at,updated_at)
    VALUES ('old-guide','a','保留自然的对白。',?,'now','now')`).run(sourceDigest)
  runMigrations(db)
  const current = repo().state('a')
  assert.equal(current.sourceDigest, sourceDigest)
  assert.equal(current.guide.draft_text, '保留自然的对白。')
  assert.equal(current.books[0].sample_mode, 'auto')
  assert.deepEqual(current.books[0].excerpts, [])
  assert.ok(repo().taskPacket({ projectId: 'a', mode: 'trial', kind: 'daily', brief: '约饭。' }).instruction.includes('保留自然的对白'))
})

test('writing and rewriting select applicable approved rules and record the actual prompt', () => {
  const style = '作者自己的口气。\n【参考小说文风规范】\n参考观察只用于分析。\n【通用】使用具体动词。\n【详略】关键动作放慢。\n【对白】说行内人的话。\n【改稿】保留范围外的句子。\n【参考小说文风规范结束】'
  for (const [task, instruction, expected] of [['chapter','写师徒对白','【对白】说行内人的话。'], ['rewrite','换个自然的措辞','【改稿】保留范围外的句子。']]) {
    const { messages, snapshot } = compilePrompt({ task, instruction, project: { style }, chapter: { title: '开工' } })
    assert.deepEqual(snapshot.referenceRules, ['【通用】使用具体动词。', expected])
    assert.ok(messages[1].content.includes('作者自己的口气'))
    assert.ok(!messages[1].content.includes('参考观察只用于分析') && !messages[1].content.includes('关键动作放慢'))
  }
})

test('both voice foundation rules survive selection alongside scene-specific rules', () => {
  const style = '【参考小说文风规范】\n【通用】旁白可直接评说人物的小算盘。\n【通用】口语长句承接解释，短句落评价。\n【对白】对白规则。\n【详略】详略规则。\n【冲突】冲突规则。\n【参考小说文风规范结束】'
  const { snapshot } = compilePrompt({ task: 'chapter', instruction: '对白冲突，动作详略', project: { style } })
  assert.deepEqual(snapshot.referenceRules.slice(0, 2), ['【通用】旁白可直接评说人物的小算盘。', '【通用】口语长句承接解释，短句落评价。'])
  assert.equal(snapshot.referenceRules.length, 4)
})

test('foundation and agent mirror do not reintroduce excluded reference rules', async t => {
  const { db } = fixture(t)
  const style = '作者原有语气。\n【参考小说文风规范】\n【通用】平实措辞。\n【对白】说行内人的话。\n【冲突】争执时省去铺陈。\n【参考小说文风规范结束】'
  db.prepare('UPDATE projects SET style=? WHERE id=?').run(style, 'a')
  const foundation = { premise: '原有设定', tone: style }
  db.prepare("INSERT INTO planning_documents(project_id,kind,content_json,created_at,updated_at) VALUES('a','foundation',?,'now','now')").run(JSON.stringify(foundation))
  const input = { projectId: 'a', chapterId: 'chapter-a', task: 'chapter', instruction: '写师徒对白' }
  const context = buildCreativeContext(db, input)
  assert.ok(!context.text.includes('争执时省去铺陈'))
  assert.equal(context.text.split('【参考小说文风规范】').length - 1, 1)
  const baseDirectory = await mkdtemp(path.join(tmpdir(), 'novel-reference-mirror-'))
  t.after(() => rm(baseDirectory, { recursive: true, force: true }))
  const mirror = createCodexProjectMirror({ baseDirectory,
    agentRun: { id: 'run-test', chapterId: 'chapter-a', steps: [{ task: input.task, input, status: 'running' }] },
    workspace: { project: { id: 'a', title: '测试', style }, chapters: [{ id: 'chapter-a', title: '初见' }] },
    planningCenter: { documents: { foundation: { content: foundation } } } })
  const text = readMirrorText(mirror.root, 'project/foundation.md')
  assert.ok(text.includes('说行内人的话') && text.includes('原有设定'))
  assert.ok(!text.includes('争执时省去铺陈'))
  assert.equal(text.split('【参考小说文风规范】').length - 1, 1)
})

test('blind pair shares the baseline, hides assignment until a project-scoped one-time vote and informs refinement', async t => {
  const { generateComparison } = await import('../electron/reference-comparison.js')
  const { repo, db } = fixture(t)
  const r = repo(), book = r.importBooks('a', [input('参考')])
  const text = '【对白】把书面措辞换成师徒口语。'
  const guide = r.saveGuide({projectId:'a',text,sourceDigest:book.sourceDigest})
  r.applyGuide({projectId:'a',revision:guide.guide.revision,expectedStyle:guide.projectStyle})
  const args = {projectId:'a',task:'rewrite',brief:'只修对白',sourceText:'他点头。',rule:text}
  const locked = r.comparisonInput(args)
  assert.throws(() => r.comparisonInput({...args,rule:'额外规则'}),/当前已保存/)
  const prompts = []
  const pair = await generateComparison(locked, async messages => {
    prompts.push(messages)
    return messages[1].content.includes(text) ? '处理组正文。' : '对照组正文。'
  })
  assert.deepEqual(prompts[pair.guidedSlot][0],prompts[1-pair.guidedSlot][0])
  assert.equal(prompts[pair.guidedSlot][1].content, prompts[1-pair.guidedSlot][1].content + '\n本次参考规则：\n' + text)
  assert.ok(prompts[0][1].content.includes('原有文风') && prompts[1][1].content.includes('原有文风'))
  const saved = r.storeComparison(locked,{model:'fixture'},pair)
  assert.equal(saved.guidedSlot,null)
  assert.equal(saved.guided_slot,undefined)
  assert.throws(()=>r.comparison('b',saved.id))
  assert.throws(()=>r.judgeComparison({projectId:'b',id:saved.id,verdict:'A'}))
  assert.equal(r.state('a').comparisons.length,1)
  await assert.rejects(generateComparison(locked,async()=>''),/为空/)
  const voted = r.judgeComparison({projectId:'a',id:saved.id,verdict:'tie',feedback:'两稿都保留原意'})
  assert.equal(voted.guidedSlot,pair.guidedSlot)
  assert.throws(()=>r.judgeComparison({projectId:'a',id:saved.id,verdict:'B'}))
  assert.ok(r.taskPacket({projectId:'a',mode:'refine'}).instruction.includes('两稿都保留原意'))
  assert.equal(createProjectBackup(db, 'a').data.tables.reference_comparisons.length,1)
})

test('reference voice crosses settings, stays scoped to writing, and clears when the primary book is disabled', async t => {
  const { db, repo } = fixture(t)
  const r = repo()
  const parts = ['她掀开锅盖，又给他盛了半碗。', '她把账簿转了半圈，让他自己看见。', '“行，还给你颁个奖？”']
  const old = r.importBooks('a', [input('饭桌', parts.join('\n') + '远'.repeat(620))]).books[0]
  const book = { ...old, projectId: 'a', excerpts: parts.map((text, i) => ({ label: '样本' + i, text, use: ['底色','留有余地','轻松打趣'][i] })) }
  assert.throws(() => r.updateBook({ ...book, excerpts: [{ use: '底色', text: '远'.repeat(601) }] }), /600/)
  r.updateBook(book)
  const pr = createPromptRepository(db)
  const resolve = (task, projectId = 'a', chapterId = 'chapter-a') => pr.resolvePromptContext({ projectId, chapterId, task })
  assert.equal(resolve('chapter').voiceLibrary, null)
  r.saveSettings({ projectId: 'a', voiceBook: old.content_digest })
  db.prepare("UPDATE chapters SET manuscript=? WHERE id='chapter-a'").run('前'.repeat(350) + '自己的尾句')
  db.prepare("INSERT INTO chapters(id,project_id,chapter_no,title,status,card_json,scene_plan,manuscript,updated_at) VALUES('next','a',2,'航天站','draft','{}','','','now')").run()
  for (const [task, instruction, expected] of [
    ['chapter','航天站更换氧气泵。',[]],
    ['chapter','他在直播中替前一位报时员解围。',['留有余地']],
    ['rewrite','交接遗物，不要开玩笑。',[]],
    ['rewrite','师姐妹碰面打趣。',['轻松打趣']],
  ]) {
    const promptContext = resolve(task, 'a', 'next')
    assert.equal(promptContext.voiceLibrary.previousEnding.length, 320)
    const output = compilePrompt({ task, chapter: { chapter_no: 2 }, instruction, promptContext })
    assert.deepEqual(output.snapshot.voiceSamples.map(s => s.use), expected)
    const sent = output.messages[1].content
    assert.ok(sent.includes('自己的尾句'))
    assert.equal(sent.includes(parts[0]), false)
    assert.equal(sent.includes(parts[1]), expected.includes('留有余地'))
    assert.equal(sent.includes(parts[2]), expected.includes('轻松打趣'))
  }
  const frozen = resolve('chapter', 'a', 'next')
  const systemOnly = compilePrompt({ task: 'chapter', instruction: '写作约束里偶然提及解围', sceneInstruction: '', promptContext: frozen })
  assert.deepEqual(systemOnly.snapshot.voiceSamples.map(s => s.use), [])
  const discussing = compilePrompt({ task: 'chapter', intent: 'analysis', promptContext: frozen })
  assert.deepEqual(discussing.snapshot.voiceSamples, [])
  assert.equal(resolve('chapter', 'b', 'chapter-b').voiceLibrary, null)
  assert.equal(resolve('planning_field').voiceLibrary, null)
  const restored = restoreProjectBackup(db, createProjectBackup(db, 'a'))
  assert.ok(resolve('chapter', restored.projectId, '').voiceLibrary)
  const saved = r.updateBook({ ...r.state('a').books[0], projectId: 'a', enabled: false })
  assert.ok(!saved.settings.voiceBook)
  r.updateBook({ ...saved.books[0], projectId: 'a', enabled: true })
  assert.equal(resolve('chapter').voiceLibrary, null)
})

test('three-way blind comparison sends excerpts to only one arm; assignment survives reload and is revealed after voting', async t => {
  const { generateComparison } = await import('../electron/reference-comparison.js')
  const { repo } = fixture(t), r = repo()
  const text = '钟师傅低下头又拢了半把火。'
  const rule = '【通用】用人物熟悉的动作收尾。'
  const original = r.importBooks('a', [input('短文', text)]).books[0]
  r.updateBook({ ...original, projectId: 'a', excerpts: [{ text, use: '底色' }] })
  const current = r.saveSettings({ projectId: 'a', voiceBook: original.content_digest })
  r.saveGuide({ projectId: 'a', text: rule, sourceDigest: current.sourceDigest, revision: current.guide.revision })
  const args = r.comparisonInput({ projectId: 'a', task: 'draft', brief: '在剧院清点失物。', rule, includeSamples: true })
  const sent = []
  const generated = await generateComparison(args, async messages => {
    sent.push(messages[1].content)
    return '候选' + sent.length
  })
  assert.equal(sent.filter(s => s.includes(rule)).length, 2)
  assert.equal(sent.filter(s => s.includes(text)).length, 1)
  const saved = r.storeComparison(args, { model: 'fixture' }, generated)
  const reloaded = repo().comparison('a', saved.id)
  assert.equal(reloaded.output_c, '候选3')
  assert.equal(reloaded.order, undefined)
  assert.equal(reloaded.guidedSlot, null)
  assert.equal(reloaded.sample_trial_json, undefined)
  const voted = r.judgeComparison({ projectId: 'a', id: saved.id, verdict: 'C' })
  assert.deepEqual(voted.order, generated.order)
  assert.equal(voted.verdict, 'C')
})

test('voice matching honors prohibitions and current requirements over repeated stale planning; fixed base and explicit purpose persist', async t => {
  const { selectVoiceSamples } = await import('../electron/reference-voice.js')
  const samples = [{ main: true, use: '底色', text: '普通底色' }, { main: true, use: '底色', primary: true, text: '固定底色' }, { use: '轻松打趣', text: '打趣样本' }, { use: '留有余地', text: '解围样本' }]
  const pick = input => selectVoiceSamples({ samples }, { task: 'chapter', ...input })
  assert.deepEqual(pick({ instruction: '这里不要出现任何玩笑，保持严肃。' }).map(s => s.text), [])
  assert.deepEqual(pick({ instruction: '正文只写调侃', chapter: { card: { goal: '解围' }, scenePlan: '解围', title: '解围' } }).map(s => s.use), ['轻松打趣'])
  assert.deepEqual(pick({ instruction: '按原稿润色', sourceText: '葬礼上他的玩笑令众人怒不可遏。' }).map(s => s.use), [])
  for (const chapter_no of [1, 2, 3]) assert.equal(pick({ voicePurpose: 'base', chapter: { chapter_no } })[0].text, '固定底色')
  assert.equal(pick({ voicePurpose: '留有余地', instruction: '他把难听的话咽回去。' })[1].text, '解围样本')
  assert.equal(pick({ voicePurpose: '轻松打趣', instruction: '不要出现任何玩笑。' }).length, 1)
  assert.equal(pick({ voicePurpose: 'base', instruction: '打趣' }).length, 1)
  const { repo, db } = fixture(t), r = repo()
  const original = r.importBooks('a', [input('参考', '原文。'.repeat(400))]).books[0]
  const excerpts = Array.from({ length: 24 }, (_, i) => ({ label: String(i), text: '原文。', use: i ? '对白试探' : '底色', primary: !i }))
  r.updateBook({ ...original, projectId: 'a', excerpts: [...excerpts, ...Array.from({ length: 3 }, () => ({ text: '原文。' }))] })
  const current = r.saveSettings({ projectId: 'a', voiceBook: original.content_digest, voicePurpose: '对白试探' })
  assert.equal(current.settings.voicePurpose, '对白试探')
  const restored = restoreProjectBackup(db, createProjectBackup(db, 'a'))
  assert.equal(r.state(restored.projectId).settings.voicePurpose, '对白试探')
  assert.throws(() => r.updateBook({ ...current.books[0], projectId: 'a', excerpts: [...excerpts, { text: '原文。', use: '底色' }] }), /24/)
})

test('interrupted comparisons retain completed arms, resume after repository reload and pass original texts into calibration', async t => {
  const { generateComparison } = await import('../electron/reference-comparison.js')
  const { repo } = fixture(t), r = repo()
  const book = r.importBooks('a', [input('参考', '测试原文。')]).books[0]
  r.updateBook({ ...book, projectId: 'a', excerpts: [{ text: '测试原文。', use: '底色' }] })
  const current = r.saveSettings({ projectId: 'a', voiceBook: book.content_digest })
  const rule = '【通用】平实口语。'
  r.saveGuide({ projectId: 'a', text: rule, sourceDigest: current.sourceDigest, revision: current.guide.revision })
  const locked = r.comparisonInput({ projectId: 'a', task: 'draft', brief: '新的场景', rule, includeSamples: true })
  let id, count = 0
  const save = async progress => { id = r.storeComparison(locked, { model: 'test' }, progress, id).id }
  await assert.rejects(generateComparison(locked, async () => { if (++count === 3) throw new Error('fixture failure'); return '已保存正文' + count }, { save }), /fixture failure/)
  const partial = repo().comparison('a', id)
  assert.equal(partial.completed, 2)
  assert.equal(partial.expected, 3)
  assert.equal(partial.order, undefined)
  assert.throws(() => r.judgeComparison({ projectId: 'a', id, verdict: 'A' }), /补齐/)
  const resume = repo().resumeComparison('a', id)
  let resumedCalls = 0
  await generateComparison(resume.input, async () => { resumedCalls++; return '续接的第三稿' }, { ...resume, save })
  assert.equal(resumedCalls, 1)
  assert.equal(repo().comparison('a', id).output_a, partial.output_a)
  assert.equal(repo().comparison('a', id).output_b, partial.output_b)
  assert.equal(repo().comparison('a', id).complete, true)
  r.judgeComparison({ projectId: 'a', id, verdict: 'C', feedback: '末句更自然' })
  const packet = r.taskPacket({ projectId: 'a', mode: 'refine' })
  for (const value of ['已保存正文1', '已保存正文2', '续接的第三稿', '测试原文。']) assert.ok(packet.instruction.includes(value))
  assert.throws(() => r.resumeComparison('a', id), /已完成/)
})

test('calibration retains newest complete comparisons within its context budget', t => {
  const { repo } = fixture(t), r = repo()
  const current = r.importBooks('a', [input('参考', '测试原文。')])
  const rule = '【通用】平实口语。'
  r.saveGuide({ projectId: 'a', text: rule, sourceDigest: current.sourceDigest, revision: 0 })
  const locked = r.comparisonInput({ projectId: 'a', task: 'draft', brief: '新的场景', rule })
  for (let i = 0; i < 8; i++) {
    const outputs = ['普通', '规则', '规则和选段'].map((_, j) => `第${i}组第${j}稿开始` + '文'.repeat(11900) + `第${i}组第${j}稿结束`)
    const saved = r.storeComparison(locked, { model: 'test' }, { outputs, order: ['普通', '规则', '规则和选段'], guidedSlot: 1 })
    r.judgeComparison({ projectId: 'a', id: saved.id, verdict: 'C', feedback: '语言更自然' })
  }
  const packet = r.taskPacket({ projectId: 'a', mode: 'refine' })
  assert.ok(packet.instruction.length < 140000)
  for (const j of [0, 1, 2]) assert.ok(packet.instruction.includes(`第7组第${j}稿结束`))
  assert.ok(!packet.instruction.includes('第0组第0稿开始'))
  assert.ok(packet.instruction.includes('未参与本次校准'))
})

test('a different setting can use a functional excerpt and apply its pacing to the writing prompt', () => {
  const samples = [{ main: true, use: '底色', text: '底色原文' },
    { use: '熟人商量', text: '饭桌旁商议报酬的原文' }, { use: '日常过渡', text: '旅途原文' }]
  const input = { task: 'chapter', sceneInstruction: '在旧书摊商量分工', instruction: '生成正文',
    promptContext: { voiceLibrary: { samples } } }
  const result = compilePrompt(input)
  assert.deepEqual(result.snapshot.voiceSamples.map(s => s.use), ['熟人商量'])
  const sent = result.messages[1].content
  assert.ok(sent.includes(samples[1].text) && !sent.includes(samples[2].text))
  assert.ok(result.snapshot.detailDirection.includes('谈妥后的执行'))
  const veto = compilePrompt({ ...input, sceneInstruction: '不要商量分工', chapter: { title: '商量分工' } })
  assert.equal(veto.snapshot.voiceSamples.length, 0)
  assert.ok(!veto.snapshot.detailDirection.includes('谈妥后的执行'))
  const withGuide = compilePrompt({ task: 'rewrite', instruction: '写清她怎样查清原因',
    project: { style: '【参考小说文风规范】\n【通用】允许一句心里话。\n【参考小说文风规范结束】' } })
  assert.ok(withGuide.messages[1].content.includes('其余例行检查可以概述'))
  assert.equal(withGuide.snapshot.voiceSamples.length, 0)
  const disabled = compilePrompt({ task: 'chapter', instruction: '在旧书摊商量分工' })
  assert.ok(!disabled.messages[1].content.includes('【本场详略】'))
})

test('whole chapters assign and deduplicate excerpts by scene, while local edits use only nearby evidence', () => {
  const library = { samples: [
    { main: true, use: '底色', text: '固定底色样文。' },
    { use: '判断修正', text: '他把那句话改口了。' },
    { use: '判断修正', text: '原以为是墨，凑近才明白是灰。' },
    { use: '轻松打趣', text: '打趣的样文。' },
  ], previousEnding: '本书上一章结尾。' }
  const scenes = [
    { title: '进沟', goal: '走到田边' },
    { title: '辨图', goal: '原以为是旧纸，才明白看错，重新判断' },
    { title: '屋檐下', goal: '两人打趣' },
    { title: '再看', goal: '原以为看错了，需要重新判断' },
  ]
  const input = { task: 'chapter', intent: 'draft', chapter: { scenePlan: { scenes } },
    project: { style: '【参考小说文风规范】\n【通用】旁白贴近许照。\n【参考小说文风规范结束】' },
    promptContext: { voiceLibrary: library } }
  const full = compilePrompt(input)
  assert.deepEqual(full.snapshot.voiceSamples.map(s => s.scenes), [['第2场 · 辨图', '第4场 · 再看'], ['第3场 · 屋檐下']])
  const sent = full.messages[1].content
  assert.equal(sent.split(library.samples[2].text).length - 1, 1)
  assert.ok(!sent.includes(library.samples[1].text) && !sent.includes(library.samples[0].text))
  assert.ok(sent.includes('"适用场景":["第3场 · 屋檐下"]'))
  const run = extra => compilePrompt({ ...input, ...extra })
  const neutral = '许照提着鞋走上田埂。'
  const unrelated = '两人在岸边打趣。'
  for (const local of [
    { intent: 'continue', manuscriptPrefix: unrelated + '\n\n' + neutral },
    { intent: 'continue', manuscriptPrefix: neutral, manuscriptSuffix: '\n***\n' + unrelated },
    { task: 'rewrite', selectedText: neutral, sourceText: unrelated },
    { localRevision: { text: neutral + unrelated, scope: { kind: 'selection', from: 0, to: neutral.length } } },
  ]) {
    const result = run(local)
    assert.deepEqual(result.snapshot.voiceSamples, [])
    assert.ok(result.messages[1].content.includes('旁白贴近许照。') && result.messages[1].content.includes('本书上一章结尾。'))
    assert.ok(!result.messages[1].content.includes('【贴近参考文风】'))
  }
  for (const local of [{ task: 'rewrite', selectedText: unrelated }, { intent: 'continue', manuscriptPrefix: '', manuscriptSuffix: unrelated }]) {
    assert.deepEqual(run(local).snapshot.voiceSamples.map(s => s.use), ['轻松打趣'])
  }
  const veto = run({ instruction: '不要打趣。' })
  assert.deepEqual(veto.snapshot.voiceSamples.map(s => s.use), ['判断修正'])
  const legacy = run({ chapter: { card_json: JSON.stringify({ requiredScenes: scenes }) } })
  assert.deepEqual(legacy.snapshot.voiceSamples, full.snapshot.voiceSamples)
})

test('file import selects continuous passages and immediately uses them in writing without a guide', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'reference-selection-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const prose = [
    '第一章 门前', '傍晚的风从巷子里吹过去。她还坐在门口，手里捧着昨天的旧本子，听着墙那头收拾碗筷的声音。',
    '第二章 迟来的车', '他原以为最后一趟车早就开走了，没想到车灯还亮着。走近一看，原来那块写着停运的牌子是挂在对面车上的。',
    '第三章 面摊', '要不咱俩今天换一换？我负责灶头，你负责招呼客人。她递过来那条洗得发白的围裙。就这么定了。',
  ].join('\n')
  const file = path.join(dir, '参考.txt')
  await writeFile(file, prose)
  const imported = await readReferenceNovel(file)
  assert.equal(new Set(imported.excerpts.map(s => s.use)).size, imported.excerpts.length)
  for (const s of imported.excerpts) assert.ok(prose.includes(s.text) && s.text.length <= 600 && !/第.章/.test(s.text))
  const { db, repo } = fixture(t)
  const r = repo()
  const state = r.importBooks('a', [imported])
  assert.equal(state.settings.voiceBook, state.books[0].content_digest)
  assert.equal(state.guide.draft_text, '')
  const prompts = createPromptRepository(db)
  for (const task of ['chapter', 'rewrite']) {
    const promptContext = prompts.resolvePromptContext({ projectId: 'a', chapterId: 'chapter-a', task })
    const result = compilePrompt({ task, instruction: '让人物重新判断眼前的局势。', promptContext })
    assert.deepEqual(result.snapshot.voiceSamples.map(s => s.use), ['判断修正'])
    assert.ok(result.messages.some(m => m.content.includes(imported.excerpts.find(s => s.use === '判断修正').text)))
  }
  r.saveSettings({ projectId: 'a', revision: state.guide.settings_revision, voiceBook: '' })
  const book = state.books[0]
  r.updateBook({ projectId: 'a', ...book, excerpts: [] })
  assert.equal(r.importBooks('a', [imported]).books[0].excerpts.length, 0)
  const later = r.importBooks('a', [{ ...imported, text: prose + '。' }])
  assert.ok(!later.settings.voiceBook)
})

test('writing and rewrite prompts infer an exchange from goals while preserving exclusions, priority and project choices', () => {
  const samples = [{ main: true, use: '底色', text: '通用底色原文' },
    { use: '熟人商量', text: '自动选出的帮工对白' }, { use: '判断修正', text: '修正判断的原文' }]
  const pick = (instruction, changes = {}, library = { samples }) => {
    const output = compilePrompt({ task: 'chapter', sceneInstruction: instruction,
      promptContext: { voiceLibrary: library }, ...changes })
    const used = output.snapshot.voiceSamples.map(sample => sample.use)
    assert.equal(output.messages.some(m => m.content.includes(samples[1].text)), used.includes('熟人商量'))
    return used.filter(use => use !== '底色')
  }
  const goals = '社区旧书摊，两元一本。林沅第一次值摊，想在天黑前收好摊子，把三箱书送上三楼。熟人阿庆想帮她一把，也想把摊上那本厚词典带回家。'
  assert.deepEqual(pick(goals, { chapter: { card: { goal: '改口' } } }), ['熟人商量'])
  assert.deepEqual(pick('小乔想借走摄影棚的灯，愿意替剧组值夜作为交换。', { task: 'rewrite' }), ['熟人商量'])
  assert.deepEqual(pick('摆渡人缺个掌舵的。她愿意替他掌舵，只求能搭到河对岸。'), ['熟人商量'])
  assert.deepEqual(pick('船工想借走码头的手推车，也愿意替人卸货。'), ['熟人商量'])
  assert.deepEqual(pick('按本章卡写', { chapter: { card: { goal: '阿宁肯顶班，但希望换来一天假。' } } }), ['熟人商量'])
  assert.deepEqual(pick(goals + '重点写重新判断。'), ['判断修正'])
  for (const text of [goals + '不要写商量。', '他想帮她搬东西。另一人想借走工具。',
    '小乔不想帮剧组，也想借走摄影机。', '他肯顶班，也想早点睡。', '她一心想把词典带回家。']) {
    assert.deepEqual(pick(text), [])
  }
  assert.deepEqual(pick(goals, {}, { samples, purpose: 'base' }), [])
  assert.deepEqual(pick(goals, {}, { samples: [samples[0]] }), [])
})

test('a newly imported evasive exchange reaches the writing prompt from opposed information goals', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'reference-probe-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const exchange = '“昨夜水门是谁开的？”\n“跟你有什么关系？”\n“那你怎么知道几点退的水？”\n“轮到我守桥。”'
  const file = path.join(directory, '渡口.txt')
  await writeFile(file, '第一章 秋雨\n' + '石桥上满是落叶，过路的孩子摘了斗笠，趁着风停跑回家去。'.repeat(7) + '\n第二章 水门\n' + exchange)
  const { db, repo } = fixture(t)
  const imported = await readReferenceNovel(file)
  repo().importBooks('a', [imported])
  const prompts = createPromptRepository(db)
  const pick = (sceneInstruction, task = 'chapter', extra = {}) => {
    const result = compilePrompt({ sceneInstruction, task, chapter: {}, ...extra,
      promptContext: prompts.resolvePromptContext({ projectId: 'a', chapterId: 'chapter-a', task }) })
    const selected = result.snapshot.voiceSamples.some(s => s.use === '对白试探')
    assert.equal(result.messages.some(m => m.content.includes(JSON.stringify(exchange))), selected)
    return selected
  }
  const request = '镇文化馆的老放映室。林沅想弄清昨晚是谁在已经停用的放映室放了一卷旧片。值夜的周师傅想把女儿昨晚借过钥匙、进过放映室的事瞒住。'
  assert.ok(pick(request))
  assert.ok(pick('一个人想搞明白失约的缘由，另一个人不愿透露。', 'rewrite'))
  assert.ok(pick('乘客不想让同事知道昨晚的事。司机打算核实行程。'))
  for (const other of ['她想知道是谁来过。', '她想弄清是谁来过，但也想瞒住消息。',
    '掌柜想核实消息，伙计不想瞒住事实。', request + '不要写对白。', request + '避免试探。']) assert.equal(pick(other), false)
})

test('opposed outcomes for a shared record or notice select a probing passage in the actual prompt', () => {
  const samples = [{ main: true, use: '底色', text: '底色样本' }, { use: '对白试探', text: '问句后岔开话的样本' }]
  const costume = '县剧团的服装库明早交接。青缎戏衣的木架空着。小陶希望下班前能在领用单上填上一个名字。门房许伯的外孙昨晚穿着那件戏衣去拍毕业照了。许伯只盼外孙把衣裳送回来时，领用单上那一格还空着。'
  const selected = (sceneInstruction, task = 'chapter', library = { samples }) => {
    const result = compilePrompt({ task, sceneInstruction, promptContext: { voiceLibrary: library } })
    const sent = result.messages.some(m => m.content.includes(samples[1].text))
    assert.equal(sent, result.snapshot.voiceSamples.some(s => s.use === '对白试探'))
    return sent
  }
  for (const text of [costume, '一个要填名字、一个要留空。', '小叶希望留空，老李要填名字。',
    '老秦希望让末班船靠岸，阿珍只盼让末班船先别靠岸。',
    '阿琪希望名单只供内部。阿恒想把名单贴出去。', '小叶想在回执上签字。老周希望那一栏空着。']) {
    for (const task of ['chapter', 'rewrite']) assert.equal(selected(text, task), true, text)
  }
  for (const text of [costume + '全程沉默。', '老秦希望让末班船靠岸，阿珍只盼让巡逻船先别靠岸。', '小叶想在领用单上填名字。老周希望借用单留空。',
    '小叶希望在工时单上填名字。老周希望报销单上那一格还空着。',
    '小叶希望填名字。老周希望木架空着。', '小叶想在回执上填日期。老周希望回执的姓名栏空着。',
    '小叶想在回执上签字。小叶也希望回执留空。', '小叶想填名字。她又希望留空。',
    '小陶想在领用单上填名字。许伯也希望领用单上填名字。', '小陶不想在领用单上填名字。许伯希望领用单留空。',
    '老李要填名字。第二天一早，雨停了。小叶希望留空。', '老李想在回执上填名字。旧照片夹在回执里。回执还是空白。']) {
    assert.equal(selected(text), false, text)
  }
  assert.equal(selected(costume, 'chapter', { samples, purpose: 'base' }), false)
  assert.equal(selected(costume, 'chapter', { samples: samples.slice(0, 1) }), false)
})

test('local scene, document ownership and the actual answer constrain probing in writing and revision', () => {
  const probe = '专用于问答节奏的连续片段'
  const samples = [{ main: true, use: '底色', text: '通用片段' }, { use: '对白试探', text: probe }]
  const costume = '小陶拔了笔帽，把领用单转向许伯：“昨晚谁拿的？”许伯把单子推回来：“衣裳五点就到。”'
  const ferry = '河渡站最后一班船就要走了。阿岑把一把旧伞递到窗口：“昨晚是谁把它送来的？”老杜把伞推回来：“末班船六点开。”窗外响起第一声汽笛。'
  const positive = ['小陶想在单子上记下经手人，许伯想等衣裳回来就把这一页揭过去。',
    '小陶希望在一号库的领用单上填名字，许伯希望一号库的领用单那一格留空。', costume, ferry,
    '小陶指着一号库的领用单的签名栏。许伯把一号库的领用单原样推回。']
  const negative = ['小陶希望在一号库的领用单上填名字，许伯希望二号库的领用单那一格留空。',
    '小陶希望在师姐的领用单上填名字，许伯希望师兄的领用单留空。',
    '一号库里，小陶希望在领用单上填名字。二号库里，许伯希望领用单留空。',
    '小陶希望在领用单上填名字。第二天，在另一个县的剧团里，老周希望领用单留空。',
    '小陶希望在领用单上填名字。另一边，许伯希望领用单留空。',
    costume.replace('衣裳五点就到', '是张师傅五点拿的'), ferry.replace('末班船六点开', '是卖早点的陈姐送来的'),
    ferry.replace('末班船六点开', '老李六点送来的'), ferry.replace('老杜', '阿岑'), ferry.replace('老杜', '次日，老杜'),
    '小陶指着一号库的领用单的签名栏。许伯把二号库的领用单原样推回。',
    '小陶指着领用单的签名栏。许伯把签好的领用单推回。', ferry + '全程沉默。']
  for (const task of ['chapter', 'rewrite']) {
    for (const [expected, scenes] of [[true, positive], [false, negative]]) {
      for (const scene of scenes) {
        const result = compilePrompt({ task, sceneInstruction: scene, promptContext: { voiceLibrary: { samples } } })
        assert.equal(result.snapshot.voiceSamples.some(s => s.use === '对白试探'), expected, scene)
        assert.equal(result.messages.some(m => m.content.includes(probe)), expected, scene)
      }
    }
  }
})

test('an imported guide merge survives reload, preserves original and applied text, and rejects stale inputs', t => {
  const { repo } = fixture(t)
  const r = repo(), projectId = 'a', analysisPreset = 'reference-language'
  r.importBooks(projectId, [input('旧参考')])
  const old = '【通用】沿用作者手调的叙述距离。'
  let state = r.saveGuide({ projectId, text: old, sourceDigest: r.state(projectId).sourceDigest })
  state = r.applyGuide({ projectId, revision: state.guide.revision, expectedStyle: state.projectStyle })
  r.importBooks(projectId, [input('新参考')])
  function stage() {
    const packet = r.taskPacket({ projectId, analysisPreset })
    assert.ok(packet.instruction.includes(old))
    assert.ok(packet.instruction.includes('新参考'))
    return r.saveGuide({ projectId, mode: 'analysis', analysisPreset, text: old + '\n【详略】换手时写清谁松的手。', inputDigest: packet.inputDigest, sourceDigest: packet.sourceDigest, revision: r.state(projectId).guide.revision })
  }
  state = stage()
  assert.equal(repo().state(projectId).pendingMerge.text, state.pendingMerge.text)
  assert.equal(state.guide.draft_text, old)
  assert.equal(state.appliedText, old)
  assert.equal(repo().state('b').pendingMerge, null)
  r.importBooks(projectId, [input('另一本')])
  const review = { projectId, revision: state.guide.revision, mergeId: state.pendingMerge.id, text: state.pendingMerge.text }
  assert.throws(() => r.saveGuide(review), /重新分析/)
  assert.equal(r.saveGuide({ ...review, discardMerge: true }).guide.draft_text, old)
  state = stage()
  state = r.saveGuide({ ...review, mergeId: state.pendingMerge.id })
  assert.equal(state.pendingMerge, null)
  assert.equal(state.guide.draft_text, review.text)
  assert.equal(state.appliedText, old)
})

test('chapter and selection presets use current context without changing scene sample matching', () => {
  const base = { project: { title: '水巷', genre: '悬疑' }, chapter: { chapter_no: 7, title: '夜渡' }, instruction: '他只想收回船票。' }
  const normal = compilePrompt({ ...base, task: 'chapter' })
  const chapter = compilePrompt({ ...base, task: 'chapter', promptProfile: 'reference-scene' })
  assert.match(chapter.messages[1].content, /【参考文风写作】\n作品《水巷》 · 第7章《夜渡》/)
  assert.ok(!normal.messages[1].content.includes('【参考文风写作】'))
  assert.deepEqual(chapter.snapshot.voiceSamples, normal.snapshot.voiceSamples)
  const rewrite = compilePrompt({ ...base, task: 'rewrite', rewriteMode: 'reference-selection', selectedText: '船家把票递回来。' })
  assert.match(rewrite.messages[1].content, /待处理文字：船家把票递回来。/)
  assert.match(rewrite.messages[1].content, /保留原有事实、信息揭示顺序/)
  assert.match(rewrite.messages[1].content, /当前作品《水巷》 · 夜渡/)
})

test('confirmed and manual excerpt flags survive save, repository reload and writing voice selection', async t => {
  const { voiceLibrary, selectSceneSample, selectVoiceSamples } = await import('../electron/reference-voice.js')
  const { db, repo } = fixture(t)
  const baseText = '雨停以后，铁皮屋檐还在滴水，他把钥匙放回柜台。'
  const banterText = '屏幕里弹出聊天记录。他拿起手机，看见两行消息：\n“你哪天没偷懒？”\n“少贫了，快干活。”'
  const content = `${baseText}\n\n${banterText}\n\n` + '日常过场段落。'.repeat(20)
  const r = repo()
  const imported = r.importBooks('a', [{
    title: '确认测试书',
    filename: 'confirm.txt',
    text: content,
    excerpts: [
      { label: '底色选段', use: '底色', primary: true, text: baseText },
      { label: '自动选段 · 聊天记录', use: '轻松打趣', text: banterText },
    ],
  }])
  const book = imported.books[0]
  const scene = { title: '熟人碰面', goal: '彼此拌嘴打趣' }

  // 1. 未确认的自动选段在写作筛选时会被跳过
  assert.equal(selectSceneSample(voiceLibrary(db, 'a', 1), {}, scene), null)

  // 2. 标记 confirmed: true 保存并重新从数据库加载，确认标记不丢失且写作筛选正常命中
  const savedConfirmed = r.updateBook({
    projectId: 'a',
    ...book,
    enabled: true,
    excerpts: [
      { label: '底色选段', use: '底色', primary: true, text: baseText },
      { label: '自动选段 · 聊天记录', use: '轻松打趣', text: banterText, confirmed: true },
    ],
  })
  const reloadedConfirmed = repo().state('a').books[0]
  assert.equal(reloadedConfirmed.excerpts[1].confirmed, true)
  const libConfirmed = voiceLibrary(db, 'a', 1)
  assert.equal(libConfirmed.samples.find(s => s.use === '轻松打趣')?.confirmed, true)
  assert.equal(selectSceneSample(libConfirmed, {}, scene)?.text, banterText)
  assert.ok(selectVoiceSamples(libConfirmed, { task: 'chapter', instruction: '两人互相调侃拌嘴' }).some(s => s.text === banterText))

  // 3. 标记 manual: true 保存并重新加载，同样持久化并在写作筛选中保留
  r.updateBook({
    projectId: 'a',
    ...savedConfirmed.books[0],
    enabled: true,
    excerpts: [
      { label: '底色选段', use: '底色', primary: true, text: baseText },
      { label: '自动选段 · 聊天记录', use: '轻松打趣', text: banterText, manual: true },
    ],
  })
  const reloadedManual = repo().state('a').books[0]
  assert.equal(reloadedManual.excerpts[1].manual, true)
  const libManual = voiceLibrary(db, 'a', 1)
  assert.equal(libManual.samples.find(s => s.use === '轻松打趣')?.manual, true)
  assert.equal(selectSceneSample(libManual, {}, scene)?.text, banterText)
})
