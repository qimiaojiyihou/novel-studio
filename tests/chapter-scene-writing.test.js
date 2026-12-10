import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chapterWritingScenes, compactStyleForGeminiDraft, compileChapterScene } from '../electron/chapter-scene-writing.js'
import { GEMINI_SCENE_DRAFT_PROFILE, geminiDraftProfile } from '../electron/gemini-draft.js'

test('each draft request includes only its scene, applicable prose and preceding story', () => {
  const scenes = [{ title: '算价钱', goal: '他舍不得这笔钱。' }, { title: '关窗', goal: '她合上窗户。' }]
  const sample = { use: '人物盘算', text: '只有第一场能看到的原文', title: '参考', label: '第一章' }
  const input = { project: { title: '本书', style: '旁白跟着人物走。' }, chapter: { chapter_no: 4, title: '过河', scenePlan: { scenes } },
    task: 'chapter', intent: 'draft', promptContext: { voiceLibrary: { samples: [sample, { use: '底色', text: '固定原文' }] } } }
  const get = (index, preceding) => compileChapterScene({ input, scenes, index, preceding, previousEnding: '第三章章尾', targetLength: 1800 })
  const first = get(0, ''), second = get(1, '他付了钱。')
  assert.deepEqual(first.voiceSamples.map(s => s.use), ['人物盘算'])
  assert.match(first.messages[1].content, /只有第一场能看到的原文/)
  assert.doesNotMatch(first.messages[1].content, /合上窗户|固定原文/)
  assert.deepEqual(second.voiceSamples, [])
  assert.match(second.messages[1].content, /他付了钱。/)
  assert.match(second.messages[1].content, /第三章章尾/)
  assert.match(second.messages[1].content, /旁白跟着人物走/)
  assert.doesNotMatch(second.messages[1].content, /固定原文|只有第一场能看到的原文|算价钱/)
  const step = { candidateType: 'manuscript', input: {} }
  for (const provider of ['codex', 'antigravity', 'claude', 'grok', 'qoder']) assert.deepEqual(chapterWritingScenes(input, provider, step), scenes)
  assert.deepEqual(chapterWritingScenes({ ...input, intent: 'continue' }, 'codex', step), [])
  assert.deepEqual(chapterWritingScenes({ ...input, intent: 'rewrite' }, 'codex', step), [])
  assert.deepEqual(chapterWritingScenes({ ...input, intent: 'rewrite' }, 'codex', { ...step, input: { sceneByScene: true } }), scenes)
  assert.deepEqual(chapterWritingScenes(input, 'app_model', step), [])
})

test('scene writing injects compact present-character, world-rule, prior-state facts and style samples without leaking unrelated entities', () => {
  const scenes = [
    { title: '夜入旧楼', pov: '林砚', presentCharacters: ['林砚', '值班保安'], location: '医院旧楼', goal: '查清病历归档时间' },
    { title: '天台对话', pov: '周明', presentCharacters: ['周明'], location: '天台', goal: '烧毁旧账本' },
  ]
  const input = {
    project: { title: '旧楼档案', style: '冷峻克制。' },
    chapter: { chapter_no: 3, title: '第三章', scenePlan: { scenes } },
    planningCenter: {
      documents: { world: { content: { hardRules: '午夜门禁仅对原始门卡生效', costs: '强行撬锁触发全楼断电' } } },
      characters: [
        { title: '林砚', data: { role: '主角', voice: '说话克制简短', secret: '隐瞒记者身份' } },
        { title: '无关路人甲', data: { role: '配角', secret: '绝不该出现在第一场' } },
      ],
      worldElements: [
        { title: '医院旧楼', data: { hardRules: '三楼档案室无监控死角' } },
      ],
    },
    knowledgeCenter: {
      facts: [
        { title: '林砚左臂擦伤', status: 'open', effectiveFromChapter: 1, effectiveToChapter: 5, content: { statement: '林砚左臂仍有未愈合绷带' }, knowledgeScope: { author: true } },
        { title: '未来伏笔事实', status: 'open', effectiveFromChapter: 10, content: { statement: '第十章才生效的秘密' }, knowledgeScope: { author: true } },
      ],
      stateSnapshots: [
        { chapterNo: 2, payload: { characterStates: [{ character: '林砚', location: '医院大堂', possessions: ['旧门卡'], knows: ['档案室在三楼'] }] } },
      ],
    },
  }
  const first = compileChapterScene({
    input, scenes, index: 0, preceding: '', previousEnding: '第二章章尾', targetLength: 2400,
    authorStyleSamples: [{ reason: '动作留白', text: '他把门卡塞回袖口，没回头。' }],
    manualHandoffNote: '第 1 章人工直接定稿，以正文为准。',
  })
  const prompt = first.messages[1].content
  assert.match(prompt, /本场人物与硬规则约束/)
  assert.match(prompt, /午夜门禁仅对原始门卡生效/)
  assert.match(prompt, /说话克制简短/)
  assert.match(prompt, /三楼档案室无监控死角/)
  assert.match(prompt, /旧门卡/)
  assert.match(prompt, /林砚左臂仍有未愈合绷带/)
  assert.match(prompt, /他把门卡塞回袖口/)
  assert.match(prompt, /第 1 章人工直接定稿/)
  assert.doesNotMatch(prompt, /无关路人甲|绝不该出现在第一场|第十章才生效的秘密|烧毁旧账本/)
})

test('Gemini 起稿把可见变化放在文风和作者备忘前，保留事件、知情边界和指定原句', () => {
  const scenes = [{
    id: 'internal-id-101', title: '错认收据', pov: '周晴', time: '下班时', location: '维修铺',
    presentCharacters: ['周晴', '老板'],
    entryState: '周晴带着折过的旧收据进门。', obstacle: '老板准备关门，只肯按今天的价钱退。',
    turn: '周晴指出背面另有老板的承诺，老板改按原价退。',
    exitState: '老板已经承认原价，旧收据仍在周晴手中。',
    goal: '让读者看出周晴见过这样的账目。', actionBeats: ['交代周晴在柜台干了三年。周晴展开旧收据。', '老板改口。'],
    knowledgeChanges: ['老板看见收据背面的承诺。'],
    continuityRisks: ['周晴此时还不知道老板与财务私下认识。'],
    authorMemo: '结尾柜门仍开着。',
  }]
  const chapter = { chapter_no: 2, title: '纸背', manuscript: '目标章节现稿不能发送', card: { boundaryMode: 'exact', ending: '柜门还开着。' } }
  const input = { project: { title: '试书', style: '叙述跟着周晴。' }, chapter, sceneDraftProfile: GEMINI_SCENE_DRAFT_PROFILE }
  const generate = lengthDraft => compileChapterScene({ input, scenes, index: 0, preceding: '', targetLength: 2000, lengthDraft })
  const first = generate()
  const prompt = first.messages[1].content
  assert.equal(first.scene.draftProfile, GEMINI_SCENE_DRAFT_PROFILE)
  assert.ok(prompt.indexOf('【本场怎样发生变化】') < prompt.indexOf('【本书文风】'))
  assert.ok(prompt.indexOf('【本场须发生的事】') < prompt.indexOf('【作者备忘，影响取舍和连续性】'))
  assert.match(prompt, /【本场须发生的事】\n- 周晴展开旧收据。\n- 老板改口。\n【读者需要知道的背景，放进现场有用的地方】\n- 周晴在柜台干了三年/)
  for (const expected of ['老板改按原价退', '旧收据仍在周晴手中', '周晴展开旧收据', '老板看见收据背面的承诺', '周晴此时还不知道', '作者指定的收尾原句：柜门还开着。', '结尾柜门仍开着']) assert.ok(prompt.includes(expected))
  assert.doesNotMatch(prompt, /internal-id-101|目标章节现稿不能发送|【本场计划】/)
  assert.match(first.messages[0].content, /用这次选择组织具体的问答、动作和细节/)
  assert.match(first.messages[0].content, /依据本场计划的转折、行动和出口状态/)
  assert.match(first.messages[0].content, /细写影响这次选择的内容；其他信息在需要时简要交代/)
  assert.match(first.messages[0].content, /计划未明确哪一下是重点或存在歧义，遵循作者原定取舍/)
  const retry = generate('本轮刚起的末场初稿。')
  assert.equal(retry.scene.draftProfile, undefined)
  assert.match(retry.messages[1].content, /【本场篇幅复核】.*\n本轮刚起的末场初稿。/)
})

test('起稿事实包跳过整书摘要和同章结算，保留当前场点名项和既往有效事实', () => {
  const scene = { title: '取退押金', goal: '周晴要回押金', presentCharacters: ['周晴'],
    obstacle: '老板认错了旧收据', actionBeats: ['周晴拿出旧收据'], continuityRisks: ['第三章才打开新抽屉'] }
  const fact = (title, statement, data = {}, sourceId = '') => ({ title, status: 'open', sourceId, content: { statement, ...data } })
  const input = {
    project: { title: '维修铺' }, chapter: { id: 'chapter-2', chapter_no: 2, title: '押金' },
    sceneDraftProfile: GEMINI_SCENE_DRAFT_PROFILE,
    planningCenter: {
      documents: { world: { content: { hardRules: '退押金须收据背面有签章' } } },
      characters: [{ title: '周晴', data: { voice: '开口很短', secret: '实际是未来老板', desire: '终局收购维修铺' } }],
    },
    knowledgeCenter: { facts: [
      fact('全书总纲', '周晴最终收购三个铺位', { category: 'outline' }, 'document:outline:logline'),
      fact('第2章物件账本', '周晴已经取回两笔押金并点清'),
      fact('第3章盘点', '周晴已认领新抽屉'),
      fact('新抽屉', '抽屉暂寄柜台', {}, 'entity:item5'),
      fact('旧收据', '周晴的旧收据背面有签章', {chapterNo: 2}, 'chapter:chapter-2'),
      fact('第1章手伤', '周晴右手还缠着药布'),
    ] },
  }
  const result = compileChapterScene({ input, scenes: [scene], index: 0, preceding: '' }).messages[1].content
  assert.match(result, /退押金须收据背面有签章/)
  assert.match(result, /旧收据背面有签章/)
  assert.match(result, /周晴右手还缠着药布/)
  assert.match(result, /开口很短/)
  assert.doesNotMatch(result, /最终收购三个铺位|两笔押金并点清|已认领新抽屉|抽屉暂寄柜台|实际是未来老板|终局收购维修铺/)
})

test('Codex 起稿仍保留原角色资料、认可样本、场景计划和篇幅指令', () => {
  const scene = { title: '等回信', pov: '周晴', actionBeats: ['交代周晴守店三年。她收到回信。'] }
  const profile = geminiDraftProfile({ provider: 'codex', model: 'gpt-6.2-astra', task: 'chapter',
    sourceMode: 'plan', sceneCount: 1, lengthRange: {target: 2100}, instruction: '2000–2300 字' })
  assert.equal(profile, null)
  const result = compileChapterScene({
    input: { project: {title: '维修铺', style: '冷面叙述。'}, chapter: {chapter_no: 1, title: '回信'},
      planningCenter: {characters: [{ title: '周晴', data: { secret: '秘密留作叙事依据' } }]}, ...profile },
    authorStyleSamples: [{ reason: '同章认可写法', text: '过去已认可的片段。' }],
    scenes: [scene], index: 0, preceding: '', targetLength: 2100,
  })
  const prompt = result.messages[1].content
  assert.equal(result.scene.draftProfile, undefined)
  assert.match(prompt, /【本场计划】\n\{"title":"等回信"/)
  assert.match(prompt, /秘密留作叙事依据/)
  assert.match(prompt, /过去已认可的片段/)
  assert.match(prompt, /本场以 2100 个中文字为中心/)
  assert.doesNotMatch(prompt, /【本场怎样发生变化】|【读者需要知道的背景|白描与短接话节奏锚点/)
})

test('Gemini 起稿分句精简仅剔除纯流程条款（保留同行作者写作规则）、真正接通 proseDirection 且无样本时不注入固定对白，Codex 不受影响', () => {
  const mixedStyle = [
    '【执行依据与优先级】',
    '1. 执行顺序：作者要求 > 已采用设定 > 通用规则。',
    '执行顺序：主角不得死，最后必须活下来。',
    '执行顺序：只能使用红色钥匙打开铁门。',
    'AI检测：许照必须在雨夜抵达，不允许天亮出发。',
    '禁止泄露主角的真实身份；此条与 E01 检查并行。',
    '修订时必须保留主角的秘密身份并遵守 E01。',
    '不得提前暴露幕后黑手，待朱雀检测后再定稿。',
    '轻喜剧都市灵异，短接话与白描推进。',
    '7. 审查、精修与停止条件（E01–E04）：AI检测标记仅作复核入口。',
  ].join('\n')
  const compacted = compactStyleForGeminiDraft(mixedStyle)
  assert.match(compacted, /执行顺序：主角不得死，最后必须活下来/)
  assert.match(compacted, /执行顺序：只能使用红色钥匙打开铁门/)
  assert.match(compacted, /AI检测：许照必须在雨夜抵达，不允许天亮出发/)
  assert.match(compacted, /禁止泄露主角的真实身份/)
  assert.match(compacted, /修订时必须保留主角的秘密身份并遵守 E01/)
  assert.match(compacted, /不得提前暴露幕后黑手/)
  assert.match(compacted, /轻喜剧都市灵异/)
  assert.doesNotMatch(compacted, /此条与 E01 检查并行|作者要求 > 已采用设定|停止条件|仅作复核入口|待朱雀检测后再定稿/)

  const scenes = [{ title: '心理科门诊', pov: '林昼', presentCharacters: ['林昼'], turn: '医生拒开住院单', exitState: '林昼揣走观察单' }]
  const baseInput = {
    project: { title: '我，拆鬼就变强', style: mixedStyle },
    chapter: { chapter_no: 1, title: '或许这小子，真该转院……' },
    planningCenter: { characters: [{ title: '林昼', data: { identity: '18岁高三生', voice: '直男务实短句' } }] },
  }
  const gemProfile = geminiDraftProfile({ task: 'chapter', intent: 'draft', sourceMode: 'plan', provider: 'antigravity', model: 'gemini-4-neon', sceneCount: 1 })
  const geminiCompiled = compileChapterScene({
    input: { ...baseInput, ...gemProfile, proseDirection: `${gemProfile.proseDirection}\nUNIQUE_GEMINI_MARKER_9421` },
    scenes, index: 0, preceding: '',
  })
  const geminiPrompt = geminiCompiled.messages[1].content
  assert.match(geminiPrompt, /禁止泄露主角的真实身份/)
  assert.match(geminiPrompt, /主角不得死，最后必须活下来/)
  assert.match(geminiPrompt, /只能使用红色钥匙打开铁门/)
  assert.match(geminiPrompt, /许照必须在雨夜抵达，不允许天亮出发/)
  assert.match(geminiPrompt, /UNIQUE_GEMINI_MARKER_9421/)
  assert.match(geminiPrompt, /一般 6–22 字/)
  assert.match(geminiPrompt, /背景护栏，仅防写错/)
  assert.doesNotMatch(geminiPrompt, /此条与 E01 检查并行|作者要求 > 已采用设定|"identity":|老钟|车板|麻绳|白描与短接话节奏锚点/)
  assert.deepEqual(geminiCompiled.voiceSamples, [])

  const codexPrompt = compileChapterScene({
    input: baseInput,
    scenes, index: 0, preceding: '',
  }).messages[1].content
  assert.match(codexPrompt, /执行顺序/)
  assert.match(codexPrompt, /禁止泄露主角的真实身份/)
  assert.match(codexPrompt, /"identity":"18岁高三生"/)
  assert.doesNotMatch(codexPrompt, /老钟|车板|麻绳/)
})

test('Gemini 仅在相邻场明确关联时发送入口事实，不引入后续剧情', () => {
  const scenes = [
    { title: '诊室', pov: '周晴（限知）', exitState: '周晴拿着药单离开。' },
    { title: '街口', pov: '周晴', entryState: '周晴在药房买了安神口服液，随后发现门外有人跟踪。', turn: '陌生人拦住周晴' },
  ]
  const input = { project: { title: '试书' }, chapter: { chapter_no: 1, title: '第一章' }, sceneDraftProfile: GEMINI_SCENE_DRAFT_PROFILE }
  const prompt = compileChapterScene({ input, scenes, index: 0, preceding: '' }).messages
  assert.match(prompt[0].content, /角色眼下必须说给对方的信息/)
  assert.match(prompt[1].content, /下一场入口：周晴在药房买了安神口服液/)
  assert.doesNotMatch(prompt[1].content, /门外有人跟踪|陌生人拦住周晴/)
  const other = structuredClone(scenes)
  other[1].pov = '另一人'
  assert.doesNotMatch(compileChapterScene({ input, scenes: other, index: 0 }).messages[1].content, /相邻场景的已确认交接/)
  other[1].pov = '周晴'
  other[1].entryState = '周晴到药店买纸巾，回家。'
  assert.doesNotMatch(compileChapterScene({ input, scenes: other, index: 0 }).messages[1].content, /相邻场景的已确认交接/)
  other[1].entryState = '周晴在药店替母亲买了感冒药。'
  assert.doesNotMatch(compileChapterScene({ input, scenes: other, index: 0 }).messages[1].content, /相邻场景的已确认交接/)
  const ledgerScenes = [
    { pov: '周晴', exitState: '周晴带走铜扣。', continuityRisks: ['铜扣需在第1章末粘在门后猫眼下，供第2章危急关头复用'] },
    { pov: '周晴', entryState: '周晴把铜扣放在柜台。' },
  ]
  const ledger = { characters: [{ character: '周晴', possessions: ['铜扣'] }] }
  const handoffPrompt = compileChapterScene({ input, scenes: ledgerScenes, index: 0, worldLedger: ledger }).messages[1].content
  assert.match(handoffPrompt, /周晴把铜扣放在柜台/)
  assert.match(handoffPrompt, /严禁让本场人物在台词中提前点破下一场才临时起意的物件用法/)
  assert.match(handoffPrompt, /严禁在本场由配角台词或旁白提前点破剧透/)
})

test('scene writing checkpoints completed scenes and resumes from the failed scene on retry', async () => {
  const { AgentRuntime } = await import('../electron/agent-runtime.js')
  const stepState = { id: 'step-resume', task: 'chapter', input: {}, output: {} }
  const generated = []
  let failSecond = true
  const runtime = new AgentRuntime({
    repository: {
      updateStep(_id, patch) {
        if (patch.output) stepState.output = patch.output
        if (patch.executionBackend) stepState.executionBackend = patch.executionBackend
      },
      appendEvent() {},
    },
    prepareCodexPrompt: () => ({
      sceneCount: 3, generationRecordId: 'merged-resume', agentProvider: 'claude',
      prepareScene(index, preceding) {
        generated.push({ index, preceding })
        return { generationRecordId: `scene-${index}-${generated.length}`, isolatedScene: true, messages: [{ role: 'user', content: String(index) }] }
      },
    }),
    codexGateway: {
      prompt: async () => {
        const current = generated.at(-1).index
        if (current === 1 && failSecond) {
          failSecond = false
          throw new Error('transient scene-1 outage')
        }
        return { structuredOutput: { manuscript: `第${current + 1}场正文` }, backend: 'claude_sdk' }
      },
    },
    completeCodexGeneration: async () => {},
  })
  const run = { id: 'run-resume', projectId: 'book', executionMode: 'codex', modelRoutes: { agentProvider: 'claude' } }
  await assert.rejects(
    runtime._executeTask({ run, step: stepState, mirror: { root: '/unused' }, signal: new AbortController().signal }),
    /transient scene-1 outage/,
  )
  assert.equal(stepState.output.sceneDrafts.length, 1)
  assert.equal(stepState.output.sceneDrafts[0].text, '第1场正文')

  const resumed = await runtime._executeTask({ run, step: stepState, mirror: { root: '/unused' }, signal: new AbortController().signal })
  assert.equal(resumed.structuredOutput.manuscript, '第1场正文\n\n第2场正文\n\n第3场正文')
  assert.equal(resumed.resumedScenes, 1)
  assert.deepEqual(generated.map(g => g.index), [0, 1, 1, 2])
})

test('a malformed second scene retries only that scene and the merged chapter contains each successful response once', async () => {
  const { AgentRuntime } = await import('../electron/agent-runtime.js')
  const histories = [], calls = [], finished = []
  const runtime = new AgentRuntime({
    prepareCodexPrompt: () => ({
      sceneCount: 2, generationRecordId: 'merged', agentProvider: 'codex',
      prepareScene(index, preceding, retryOf) {
        histories.push({ index, preceding, retryOf })
        return { generationRecordId: 'scene-' + histories.length, isolatedScene: true, messages: [{ role: 'user', content: String(index) }] }
      },
    }),
    codexGateway: { prompt: async request => {
      calls.push(request)
      const text = ['甲场正文', '', '乙场正文'][calls.length - 1]
      return { structuredOutput: { manuscript: text }, backend: 'codex_acp' }
    } },
    completeCodexGeneration: async event => finished.push([event.prepared.generationRecordId, event.status]),
  })
  const run = { id: 'run', projectId: 'book', executionMode: 'codex', modelRoutes: {} }
  const result = await runtime._executeTask({ run, step: { id: 'step', task: 'chapter' }, mirror: { root: '/unused' }, signal: new AbortController().signal })
  assert.equal(result.structuredOutput.manuscript, '甲场正文\n\n乙场正文')
  assert.deepEqual(result.sceneRecords, ['scene-1', 'scene-3'])
  assert.deepEqual(histories.map(h => [h.index,h.preceding,h.retryOf]), [[0,'',null],[1,'甲场正文',null],[1,'甲场正文','scene-2']])
  assert.deepEqual(finished, [['scene-1','completed'],['scene-2','failed'],['scene-3','completed'],['merged','completed']])
  assert.ok(calls.every(call => call.settings.isolatedScene && !call.continuationMessages))
})

test('scene budgets use actual chapter text, exclude the previous chapter and reserve the closing cue for the last scene', () => {
  const scenes = [{ title: '进门' }, { title: '看账' }, { title: '还钱' }]
  const input = { project: { title: '旧账' }, chapter: {} }
  const compile = (index, preceding) => compileChapterScene({ input, scenes, index, preceding,
    previousEnding: '旧'.repeat(1800), targetLength: 2500 })
  const first = compile(0, '')
  assert.equal(first.scene.budget.target, 833)
  assert.doesNotMatch(first.messages[1].content, /【章末收束】/)
  const second = compile(1, '甲'.repeat(700) + '，。')
  assert.deepEqual(second.scene.budget, { chapterTarget: 2500, written: 700, target: 900 })
  const last = compile(2, '乙'.repeat(1530))
  assert.equal(last.scene.budget.target, 970)
  assert.match(last.messages[1].content, /【章末收束】/)
})

test('a length correction revisits only the closing scene and assembles the closer valid draft', async () => {
  const { AgentRuntime } = await import('../electron/agent-runtime.js')
  for (const [initial, revised, accepted] of [[80, 100, 100], [80, 50, 80], [80, 0, 80], [100, 0, 100], [130, 105, 105]]) {
    const calls = []
    const runtime = new AgentRuntime({
      prepareCodexPrompt: () => ({
        sceneCount: 2, generationRecordId: 'parent',
        prepareScene(index, preceding, retryOfId, lengthDraft) {
          calls.push({ index, preceding, retryOfId, lengthDraft })
          return { isolatedScene: true, promptSnapshot: { scene: { budget: { chapterTarget: 200, written: preceding.length } } },
            generationRecordId: 'child-' + calls.length, messages: [] }
        },
      }),
      codexGateway: { prompt: async () => ({ backend: 'codex_acp', structuredOutput: {
        manuscript: calls.length === 1 ? '甲'.repeat(100) : '乙'.repeat(calls.length === 2 ? initial : revised),
      } }) },
      completeCodexGeneration: async () => {},
    })
    const result = await runtime._executeTask({ run: { id: 'r', executionMode: 'codex', modelRoutes: {} },
      step: { id: 's', task: 'chapter' }, mirror: { root: '/unused' }, signal: new AbortController().signal })
    assert.equal(result.structuredOutput.manuscript, '甲'.repeat(100) + '\n\n' + '乙'.repeat(accepted))
    assert.equal(calls.length, initial === 100 ? 2 : 3)
    if (calls.length === 3) assert.deepEqual(calls[2], { index: 1, preceding: '甲'.repeat(100),
      retryOfId: 'child-2', lengthDraft: '乙'.repeat(initial) })
    assert.deepEqual(result.sceneRecords, ['child-1', accepted === initial ? 'child-2' : 'child-3'])
  }
})

test('late multi-scene chapters bound the entire wire request including schema, without shortening the final chapter or leaking plans', async () => {
  const { codexPromptText } = await import('../electron/codex-agent-gateway.js')
  const scenes = Array.from({ length: 41 }, (_, i) => ({ title: '书院' + i, goal: '该场专属目标' + i + '号' }))
  const parts = scenes.slice(0, -1).map((_, i) => '行'.repeat(2400) + '实际落点' + i)
  const preceding = parts.join('\n\n')
  const input = { project: { title: '旧账', style: '旧'.repeat(12000) + '注意人称' }, chapter: { chapter_no: 800, title: '归来' },
    sceneInstruction: '只让他发现还款凭条', longContext: { text: '其他章节原文'.repeat(150000) } }
  const outputSchema = { description: '格式说明'.repeat(150), properties: { manuscript: { type: 'string' } } }
  const options = { input, scenes, preceding, precedingScenes: parts, previousEnding: '前章结尾', index: 40, displayTitle: '终场',
    outputSchema, targetLength: 12000 }
  for (const limit of [8000, 1000000, undefined]) {
    const snap = compileChapterScene({ ...options, maxChars: limit })
    const wire = codexPromptText({ messages: snap.messages, outputSchema, displayTitle: '终场' })
    assert.equal(snap.contextDiagnostics.usedChars, wire.length)
    assert.equal(snap.contextDiagnostics.usedBytes, Buffer.byteLength(wire))
    assert.ok(wire.length <= Math.min(24000, limit || Infinity) && Buffer.byteLength(wire) <= 48000)
    assert.ok(snap.contextDiagnostics.shortened.includes('earlierScenes'))
    assert.match(wire, /实际落点39/)
    assert.match(wire, /该场专属目标40号/)
    assert.match(wire, /只让他发现还款凭条/)
    assert.match(wire, /注意人称/)
    assert.doesNotMatch(wire, /其他章节原文|该场专属目标39号/)
    assert.equal(snap.scene.budget.written, 2400 * 40 + 4 * 40)
    if (limit !== 8000) assert.match(wire, /第1场末尾原文/)
  }
  assert.equal(parts.length, 40)
})

test('oversize mandatory material is reported before sending; a matched quotation is never sent partially', () => {
  const scene = { title: '算价钱', goal: '他舍不得这笔钱。' }
  const input = { project: { title: '还钱', style: '节制' }, chapter: { title: '钱' }, task: 'chapter', intent: 'draft',
    promptContext: { voiceLibrary: { samples: [{ use: '人物盘算', text: '不得泄露片段'.repeat(2000), title: '参考', label: '一' }] } } }
  const opts = { scenes: [scene], index: 0, input, maxChars: 8000 }
  const snap = compileChapterScene(opts)
  assert.deepEqual(snap.voiceSamples, [])
  assert.ok(snap.contextDiagnostics.shortened.includes('reference'))
  assert.doesNotMatch(snap.messages[1].content, /不得泄露片段/)
  assert.throws(() => compileChapterScene({ ...opts, lengthDraft: '全'.repeat(8400) }), { name: 'SceneRepairContextTooLarge' })
  assert.throws(() => compileChapterScene({ ...opts, input: { ...input, sceneInstruction: '约定'.repeat(8000) } }), { name: 'SceneContextTooLarge' })
})

test('从规划分场起稿不带目标章旧稿和其他场选段', () => {
  const scenes = [{ title: '发现钥匙', goal: '拿到钥匙', exitState: '钥匙在口袋' }, { title: '打开门', goal: '走到门口' }]
  const input = { task: 'chapter', intent: 'draft', sourceMode: 'plan', project: { title: '旧站', style: '冷静写实' }, chapter: { id: 'c', chapter_no: 5, title: '钥匙', manuscript: '目标章旧稿独有五块钱', scenePlan: { scenes } }, promptContext: { style: { sources: [{ scopeType: 'chapter', label: '章节级', text: '限制视角' }] } } }
  const result = compileChapterScene({ input, scenes, index: 0, preceding: '', previousEnding: '前章得知位置', targetLength: 2500 })
  const messages = JSON.stringify(result.messages)
  assert.doesNotMatch(messages, /目标章旧稿独有五块钱|打开门/)
  assert.match(messages, /拿到钥匙/)
  assert.match(messages, /前章得知位置/)
  assert.match(messages, /冷静写实/)
  assert.match(messages, /限制视角/)
  assert.match(messages, /示例台词/)
})
