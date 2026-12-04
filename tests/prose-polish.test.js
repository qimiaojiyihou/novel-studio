import test from 'node:test'
import assert from 'node:assert/strict'
import { AgentRuntime } from '../electron/agent-runtime.js'
import { applyProseCuts, proseCutMessages, proseLengthRange } from '../electron/prose-polish.js'
import { GEMINI_SCENE_DRAFT_PROFILE, geminiDraftProfile } from '../electron/gemini-draft.js'
import { checkManuscript } from '../electron/manuscript-checks.js'

const draft = '灯灭之前，他把铜扣贴在门上，挂好了钥匙。\n\n门外笑了一声。钥匙仍旧挂在铜扣上。他和那只眼睛隔着猫眼对视。'
const cut = { remove: '钥匙仍旧挂在铜扣上。', evidence: '他把铜扣贴在门上，挂好了钥匙。' }
const trimmed = draft.replace(cut.remove, '')

test('初稿的整章精修只进入 Gemini 从规划起稿路径', () => {
  const mode = { task: 'chapter', sourceMode: 'plan', provider: 'antigravity', model: 'gemini-4-neon' }
  assert.equal(geminiDraftProfile(mode).sceneDraftProfile, GEMINI_SCENE_DRAFT_PROFILE)
  assert.equal(geminiDraftProfile(mode).excludeCurrentChapterStyleSamples, true)
  assert.equal(geminiDraftProfile({ ...mode, sourceMode: '' }), null)
  assert.equal(geminiDraftProfile({ ...mode, provider: 'codex' }), null)
  assert.equal(geminiDraftProfile({ ...mode, model: 'non-gemini-model' }), null)
  assert.equal(geminiDraftProfile({ ...mode, revision: true }), null)
  assert.equal(geminiDraftProfile({ ...mode, sceneCount: 4 }), null)
  assert.equal(geminiDraftProfile({ ...mode, lengthRange: {target: 5000} }), null)
})

test('删句支持逗号开头的简短重复', () => {
  const source = '圆镜里一片密不透光的黑，把外头遮得严严实实。他听见了笑声。'
  const edit = { remove: '，把外头遮得严严实实', evidence: '圆镜里一片密不透光的黑' }
  assert.equal(applyProseCuts(source, { cuts: [edit] }).manuscript, '圆镜里一片密不透光的黑。他听见了笑声。')
  const duration = '旧楼道声控灯坏了好几天，门口没有光。\n\n他记得声控灯坏了，径直摸黑上楼。他听见了笑声。'
  const unsupported = { remove: '旧楼道声控灯坏了好几天，', evidence: '他记得声控灯坏了，径直摸黑上楼。' }
  assert.equal(applyProseCuts(duration, { cuts: [unsupported] }).manuscript, duration)
})

test('旁白只删减高密度修饰，保住原对白、动作数量和明确否定', () => {
  const original = '一道惨白刺眼的窄光从门缝钻进来。林昼没动，门外又敲了两下，一声发涩的低笑贴了过来：“开门。”'
  const replacement = '一道窄光从门缝钻进来。林昼没动，门外又敲了两下，一声低笑贴了过来：“开门。”'
  const source = `屋里灭了灯。\n\n${original}\n\n林昼伸手够住了门把。`
  const keep = ['窄光', '又敲了两下']
  const edit = { original, replacement, keep }
  const result = applyProseCuts(source, { narrationEdits: [edit] })
  assert.deepEqual(result.narrationEdits, [edit])
  assert.equal(result.manuscript, source.replace(original, replacement))
  for (const altered of [replacement.replace('没动', '动'), replacement.replace('“开门。”', ''), replacement.replace('两下', '')]) {
    assert.equal(applyProseCuts(source, { narrationEdits: [{ ...edit, keep: ['窄光'], replacement: altered }] }).manuscript, source)
  }
  assert.equal(applyProseCuts(source, { narrationEdits: [edit] }, { protectedText: ['惨白刺眼'] }).manuscript, source)
  assert.equal(applyProseCuts(`屋里灭了灯。\n\n${original}`, { narrationEdits: [edit] }).narrationEdits, undefined)
})

test('同一条作者保护内容出现多次时，所有位置都受约束', () => {
  const repeated = '屋里没有响动。门外一声低笑压了下来。\n\n圆镜里一片密不透光的黑。门外一声低笑压了下来，他想起房东的嘱咐。灯灭了。'
  const cutSecond = { remove: '门外一声低笑压了下来，', evidence: '屋里没有响动。门外一声低笑压了下来。' }
  assert.notEqual(applyProseCuts(repeated, { cuts: [cutSecond] }).manuscript, repeated)
  assert.equal(applyProseCuts(repeated, { cuts: [cutSecond] }, { protectedText: ['门外一声低笑压了下来'] }).manuscript, repeated)
})

test('采用明确的本轮篇幅，报告超字且不拦截候选', () => {
  const standard = { minimum: 1935, maximum: 2580 }
  const range = proseLengthRange('从规划起稿，篇幅 2,000–2,300 净汉字。', standard)
  assert.deepEqual(range, { minimum: 2000, maximum: 2300 })
  assert.deepEqual(proseLengthRange('背景在2000至2300年。', standard), standard)
  assert.deepEqual(proseLengthRange('2000—2300字。参考例子2200—2500字。', standard), standard)
  const manuscript = '一'.repeat(2337)
  assert.match(proseCutMessages({ manuscript, ...range })[1].content, /超出 37 字/)
  const checks = checkManuscript(manuscript, { targetLength: 2150, lengthRange: range })
  assert.match(checks.findings.find(finding => finding.id === 'length').reason, /2000–2300/)
  assert.equal(checks.blocked, false)
  assert.ok(!checkManuscript(manuscript, { targetLength: 2150 }).findings.some(finding => finding.id === 'length'))
})

test('压缩对白时保留原句证据，拒绝模型补写和结尾改动', () => {
  const original = '“你说那台机器遇水故障，电箱也看见锈迹，昨天还说线路烧穿的味道和上个月一样。隔壁已经停了电，来回看也一样。今晚上别往里走。”'
  const keep = '今晚上别往里走。'
  const source = `他关上工具箱。${original}\n\n林昼听见响声。`
  const edit = { original, replacement: `“${keep}”`, keep }
  const result = applyProseCuts(source, { dialogueEdits: [edit] })
  assert.equal(result.manuscript, `他关上工具箱。“${keep}”\n\n林昼听见响声。`)
  assert.deepEqual(result.dialogueEdits, [edit])
  assert.equal(applyProseCuts(source, { dialogueEdits: [{ ...edit, replacement: `“那里闹鬼，${keep}”` }] }).manuscript, source)
  assert.equal(applyProseCuts(source, { dialogueEdits: [edit] }, { protectedText: ['隔壁已经停了电'] }).manuscript, source)
  assert.equal(applyProseCuts(source + original, { dialogueEdits: [edit] }).manuscript, source + original)
})

test('按原文证据删除重报状态，保留动作、结尾、作者保护内容和最低篇幅', () => {
  const closing = { remove: '他和那只眼睛隔着猫眼对视。', evidence: '他把铜扣贴在门上，挂好了钥匙。' }
  const unsupported = { remove: '门外笑了一声。', evidence: '模型自己补出的先前低笑' }
  assert.deepEqual(applyProseCuts(draft, { cuts: [cut, closing, unsupported] }), { manuscript: trimmed, cuts: [cut] })
  assert.equal(applyProseCuts(draft, { cuts: [cut] }, { minimum: 42 }).manuscript, draft)
  assert.equal(applyProseCuts(draft, { cuts: [cut] }, { protectedText: [cut.remove] }).manuscript, draft)
})

test('分场生成先按原流程合稿，合稿后只送一次精修', async () => {
  const calls = [], saved = []
  const parts = draft.split('\n\n')
  const runtime = new AgentRuntime({
    prepareCodexPrompt: () => ({
      sceneCount: 2, agentProvider: 'antigravity', model: 'gemini-4-neon', reasoningEffort: 'high',
      generationRecordId: 'parent', prosePolish: { ending: '隔门对视' },
      prepareScene: index => ({ isolatedScene: true, generationRecordId: `child-${index}`, messages: [] }),
    }),
    codexGateway: { async prompt(input) {
      calls.push(input)
      const index = calls.length - 1
      return { backend: 'antigravity_acp', structuredOutput: index < parts.length ? { manuscript: parts[index] } : { cuts: [cut] } }
    } },
    completeCodexGeneration: async record => saved.push(record),
  })
  const result = await runtime._executeTask({
    run: { id: 'r', executionMode: 'codex', projectId: 'p' },
    step: { id: 's', key: 'draft', task: 'chapter' }, mirror: { root: '/test' },
    signal: new AbortController().signal,
  })
  assert.equal(calls.length, 3)
  assert.ok(calls[2].messages[1].content.includes(draft))
  assert.deepEqual(saved.map(x => x.prepared.generationRecordId), ['child-0', 'child-1', 'parent'])
  assert.equal(result.structuredOutput.manuscript, trimmed)
  assert.equal(result.sceneDrafts.length, 2)
})

test('起稿后使用同一 Gemini 隔离通道精修，生成记录使用改后正文，精修报错时留存初稿', async () => {
  for (const fails of [false, true]) {
    const calls = [], saved = []
    const runtime = new AgentRuntime({
      prepareCodexPrompt: () => ({
        messages: [{ role: 'user', content: '写整章' }],
        generationRecordId: 'g1',
        agentProvider: 'antigravity',
        model: 'gemini-4-neon',
        reasoningEffort: 'high',
        prosePolish: { ending: '隔门对视', minimum: 1 },
      }),
      codexGateway: { async prompt(input) {
        calls.push(input)
        if (calls.length === 1) return { backend: 'antigravity_acp', structuredOutput: { manuscript: draft } }
        if (fails) throw new Error('编辑网络中断')
        return { backend: 'antigravity_acp', structuredOutput: { cuts: [cut] } }
      } },
      completeCodexGeneration: async record => saved.push(record),
    })
    const result = await runtime._executeTask({
      run: { id: 'r', executionMode: 'codex', projectId: 'p' },
      step: { id: 's', key: 'draft', task: 'chapter' },
      mirror: { root: '/test' },
      signal: new AbortController().signal,
    })
    assert.equal(calls.length, 2)
    assert.equal(calls[1].settings.model, calls[0].settings.model)
    assert.equal(calls[1].settings.reasoningEffort, 'high')
    assert.equal(calls[0].settings.isolatedScene, true)
    assert.equal(calls[1].settings.isolatedScene, true)
    assert.equal(calls[1].settings.publishOutput, false)
    assert.match(calls[1].messages[1].content, /隔门对视/)
    assert.equal(saved.length, 1)
    assert.equal(saved[0].status, 'completed')
    assert.equal(saved[0].result.structuredOutput.manuscript, fails ? draft : trimmed)
    assert.equal(result.prosePolish.status, fails ? 'draft_kept' : 'applied')
  }
})
