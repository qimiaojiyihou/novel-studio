import test from 'node:test'
import assert from 'node:assert/strict'
import { AgentRuntime } from '../electron/agent-runtime.js'
import { applyProseCuts, polishManuscriptToHumanTarget, proseCutMessages, proseLengthRange } from '../electron/prose-polish.js'
import { GEMINI_SCENE_DRAFT_PROFILE, geminiDraftProfile, geminiProsePolishConfig, isGeminiWritingModel } from '../electron/gemini-draft.js'
import { analyzeProseFingerprints, checkManuscript, estimateHumanAuthorship } from '../electron/manuscript-checks.js'

const draft = '灯灭之前，他把铜扣贴在门上，挂好了钥匙。\n\n门外笑了一声。钥匙仍旧挂在铜扣上。他和那只眼睛隔着猫眼对视。'
const cut = { remove: '钥匙仍旧挂在铜扣上。', evidence: '他把铜扣贴在门上，挂好了钥匙。' }
const trimmed = draft.replace(cut.remove, '')

test('初稿的整章精修覆盖 Gemini 全流程起稿，并严格隔离 Codex 与非 Gemini 路径', () => {
  const mode = { task: 'chapter', intent: 'draft', sourceMode: 'plan', provider: 'antigravity', model: 'gemini-4-neon' }
  assert.equal(geminiDraftProfile(mode).sceneDraftProfile, GEMINI_SCENE_DRAFT_PROFILE)
  assert.equal(geminiDraftProfile(mode).excludeCurrentChapterStyleSamples, true)
  // 放宽后支持常规 draft（无显式 sourceMode）、4–8 场章与 3500–8000 字长章
  assert.equal(geminiDraftProfile({ ...mode, sourceMode: '' }).sceneDraftProfile, GEMINI_SCENE_DRAFT_PROFILE)
  assert.equal(geminiDraftProfile({ ...mode, sceneCount: 5 }).sceneDraftProfile, GEMINI_SCENE_DRAFT_PROFILE)
  assert.equal(geminiDraftProfile({ ...mode, lengthRange: { target: 3500 } }).sceneDraftProfile, GEMINI_SCENE_DRAFT_PROFILE)
  // Codex、非 Gemini、非起稿、局部修订、超长篇一律返回 null（零侵入）
  assert.equal(geminiDraftProfile({ ...mode, intent: 'continue', sourceMode: '' }), null)
  assert.equal(geminiDraftProfile({ ...mode, provider: 'codex' }), null)
  assert.equal(geminiDraftProfile({ ...mode, model: 'non-gemini-model' }), null)
  assert.equal(geminiDraftProfile({ ...mode, revision: true }), null)
  assert.equal(geminiDraftProfile({ ...mode, sceneCount: 9 }), null)
  assert.equal(geminiDraftProfile({ ...mode, lengthRange: { target: 9000 } }), null)
  // Antigravity 默认留空模型名（模型默认）同样识别为 Gemini；显式非 Gemini 模型不启用
  assert.equal(geminiDraftProfile({ ...mode, model: '' }).sceneDraftProfile, GEMINI_SCENE_DRAFT_PROFILE)
  assert.equal(isGeminiWritingModel({ provider: 'antigravity', model: '' }), true)
  assert.equal(isGeminiWritingModel({ provider: 'openai', model: 'gemini-2.5-pro' }), true)
  assert.equal(isGeminiWritingModel({ provider: 'codex', model: 'gpt-6.2-astra' }), false)
  // 生成时同步精修配置覆盖起稿、重写、修复与候选修订，排除局部补丁和讨论模式
  assert.equal(geminiProsePolishConfig({ task: 'chapter', provider: 'antigravity', model: '' })?.targetHumanRatio, 0.8)
  assert.equal(geminiProsePolishConfig({ task: 'chapter', provider: 'openai', model: 'gemini-4-neon' })?.targetHumanRatio, 0.8)
  assert.equal(geminiProsePolishConfig({ task: 'chapter', provider: 'antigravity', model: 'gemini-4-neon', patchSource: true }), null)
  assert.equal(geminiProsePolishConfig({ task: 'chapter', provider: 'antigravity', model: 'gemini-4-neon', conversationMode: 'discuss' }), null)
  assert.equal(geminiProsePolishConfig({ task: 'chapter', provider: 'codex', model: 'gpt-6.2-astra' }), null)
})

test('事实守恒的去 AI 改写（deaiRewrites）在生成时直接自动落稿，篡改事实/否定反转/编造数字被严格拦截，缺失金额降级为待确认建议', () => {
  const opening = '傍晚六点差一刻，临江市第一人民医院心理科诊室亮着发青的日光灯，高三十八岁的林昼坐在圆凳上。'
  const lecture = '“蹲在放血槽边上，拿手机外放看完一部凶宅片。风穿铁门挺像哭的，片子里吊死鬼从天花板倒挂下来，我看了两遍，光顾着算那两颗膨胀螺丝的吃力。按普通石膏板吊顶算，挂个成年人的自重加摆动惯性，早该连灰带板扯塌了。”'
  const filler = '老主任捏着病历页的手停在半空。'
  const factLine = '他递过一瓶毒药，低声说自己没有杀人。'
  const priceLine = '林昼提着三十八块五的安神药走出门，眼底闪过一丝明显的失望。'
  const reply = '“你说什么？”'
  const closing = '门外笑了一声。'
  const source = [opening, lecture, filler, reply, factLine, priceLine, closing].join('\n\n')

  const report = analyzeProseFingerprints(source)
  const kinds = report.hotspots.map(h => h.kind)
  assert.ok(kinds.includes('opening-info-dump'))
  assert.ok(kinds.includes('long-monologue-dialogue'))
  assert.ok(kinds.includes('dialogue-filler-beat'))
  assert.ok(kinds.includes('cliche-body-emotion'))

  const msgs = proseCutMessages({ manuscript: source, minimum: 10, maximum: 500 })
  assert.match(msgs[1].content, /本地体检标出的高 AI/)
  assert.match(msgs[1].content, /long-monologue-dialogue/)

  // 企图把“毒药”改“解药”或把“没有杀人”改“杀了人”被直接拒绝，绝不篡改正文也不进建议
  const dangerous = applyProseCuts(source, {
    cuts: [],
    deaiRewrites: [
      { original: factLine, replacement: '他递过一瓶解药，低声说自己杀了人。', keep: ['递过', '低声说'] },
    ],
  })
  assert.equal(dangerous.manuscript, source)
  assert.equal(dangerous.suggestedDeaiRewrites, undefined)

  // 合法且守恒关键事实的去 AI 改写直接在生成阶段写入 manuscript
  const rewritten = '“前夜我在屠宰场看了部凶宅片。”\n\n林昼抬眼看他：“吊死鬼倒挂那段，我光算那两颗膨胀螺丝够不够吃力了。”'
  const okRes = applyProseCuts(source, {
    cuts: [],
    deaiRewrites: [{ original: lecture, replacement: rewritten, keep: ['膨胀螺丝', '吊死鬼'] }],
  })
  assert.notEqual(okRes.manuscript, source)
  assert.ok(okRes.manuscript.includes(rewritten))
  assert.equal(okRes.deaiRewrites.length, 1)
  assert.equal(okRes.suggestedDeaiRewrites, undefined)

  // 拦截编造新数字“五颗”
  const hallucinated = applyProseCuts(source, {
    cuts: [],
    deaiRewrites: [{ original: lecture, replacement: rewritten.replace('两颗', '五颗'), keep: ['膨胀螺丝', '吊死鬼'] }],
  })
  assert.equal(hallucinated.manuscript, source)
  assert.equal(hallucinated.suggestedDeaiRewrites, undefined)

  // 删掉了实质金额“三十八块五”但未编造或反转时，不自动改写正文，安全降级为待作者确认建议
  const droppedPrice = applyProseCuts(source, {
    cuts: [],
    deaiRewrites: [{ original: priceLine, replacement: '林昼提着安神药走出门，把药袋挂上车把。', keep: ['安神药', '走出门'] }],
  })
  assert.equal(droppedPrice.manuscript, source)
  assert.equal(droppedPrice.suggestedDeaiRewrites?.length, 1)
  assert.equal(droppedPrice.suggestedDeaiRewrites[0].requiresConfirmation, true)
})

test('首轮同步精修未达 80% 人为创作度时自动触发第二轮靶向补修，给出内容时达到 80% 以上', async () => {
  const p1 = '下一秒，诊室里陷入了死一般的寂静，老主任手里的笔一僵，大脑罕见地宕机了三秒。'
  const p2 = '林昼眼底闪过一丝明显的失望，维持着严肃神情，耐心地道：“医生，这药要三十八块五吗？”'
  const p3 = '老头嘴角微抽，浑浊的眼睛死死盯着他，似笑非笑地道：“这枚铜扣不要钱。”'
  const closing = '门外响起一声低笑。'
  const source = [p1, p2, p3, closing].join('\n\n')
  assert.equal(estimateHumanAuthorship(source).passed, false)

  const fix1 = '圆珠笔在处方笺上顿住。老主任摘下老花镜看了他两眼。'
  const fix2 = '林昼算了算兜里的零钱，把药单拿起来：“这药得三十八块五？”'
  const fix3 = '老头把铁皮箱合上，将铜扣往前递了半寸：“这枚铜扣不要钱。”'

  let calls = 0
  const saved = []
  const runtime = new AgentRuntime({
    prepareCodexPrompt: () => ({
      messages: [{ role: 'user', content: '写整章' }],
      generationRecordId: 'g-two-pass',
      agentProvider: 'antigravity',
      model: 'gemini-4-neon',
      prosePolish: { ending: closing, minimum: 10, targetHumanRatio: 0.8 },
    }),
    codexGateway: { async prompt() {
      calls++
      if (calls === 1) return { backend: 'antigravity_acp', structuredOutput: { manuscript: source } }
      // 第 1 轮精修只改了第 1 段，人为创作度仍低于 80%
      if (calls === 2) {
        return {
          backend: 'antigravity_acp',
          structuredOutput: { cuts: [], deaiRewrites: [{ original: p1, replacement: fix1, keep: ['老主任'] }] },
        }
      }
      // 第 2 轮靶向补修改完剩余两段 AI 套话，一举超过 80%
      return {
        backend: 'antigravity_acp',
        structuredOutput: {
          cuts: [],
          deaiRewrites: [
            { original: p2, replacement: fix2, keep: ['三十八块五'] },
            { original: p3, replacement: fix3, keep: ['铜扣不要钱'] },
          ],
        },
      }
    } },
    completeCodexGeneration: async record => saved.push(record),
  })
  const result = await runtime._executeTask({
    run: { id: 'r-2p', executionMode: 'codex', projectId: 'p' },
    step: { id: 's-2p', key: 'draft', task: 'chapter' },
    mirror: { root: '/test' },
    signal: new AbortController().signal,
  })
  assert.equal(calls, 3)
  assert.equal(result.prosePolish.status, 'applied')
  assert.equal(result.prosePolish.humanAuthorship.passes, 2)
  assert.ok(result.prosePolish.humanAuthorship.after >= 0.8)
  assert.equal(result.prosePolish.humanAuthorship.passed, true)
  assert.equal(result.structuredOutput.manuscript, [fix1, fix2, fix3, closing].join('\n\n'))
  assert.equal(saved[0].result.structuredOutput.manuscript, [fix1, fix2, fix3, closing].join('\n\n'))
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

  // 旁白自动删减禁止句内挖掉人物/对象或区分属性（如“他的丈夫”→“他”、“红色的药瓶”→“药瓶”），转待确认建议
  const objPara = '林昼没动，也没打算杀掉他的丈夫。屋里很静。'
  const objSource = `屋里灭了灯。\n\n${objPara}\n\n门外起风了。`
  const objRes = applyProseCuts(objSource, {
    narrationEdits: [{ original: objPara, replacement: '林昼没动，也没打算杀掉他。屋里很静。', keep: ['林昼没动'] }],
  })
  assert.equal(objRes.manuscript, objSource)
  assert.equal(objRes.narrationEdits, undefined)
  // 删字不足 5 字符直接忽略，>=5 字符的实体/属性删减转为待确认建议
  const propPara = '林昼把红色药瓶和旧钥匙收进抽屉，没动。'
  const propSource = `屋里灭了灯。\n\n${propPara}\n\n门外起风了。`
  const propRes = applyProseCuts(propSource, {
    narrationEdits: [{ original: propPara, replacement: '林昼把抽屉，没动。', keep: ['林昼', '没动'] }],
  })
  assert.equal(propRes.manuscript, propSource)
  assert.equal(propRes.narrationEdits, undefined)
  assert.equal(propRes.suggestedNarrationEdits?.length, 1)
  assert.equal(propRes.suggestedNarrationEdits[0].requiresConfirmation, true)
})

test('前端待确认建议纯函数：支持收集三类建议、精确唯一定位应用与防过期误替', async () => {
  const {
    collectProsePolishSuggestions,
    locateSuggestionInManuscript,
    applyProsePolishSuggestion,
  } = await import('../src/utils/prose-polish-suggestions.js')
  const base = '周晴把钥匙交给林昼。\n\n傍晚六点差一刻，他走进屋里。\n\n林昼把钥匙交给周晴。\n\n门外起风了。'
  const items = collectProsePolishSuggestions({
    suggestedDeaiRewrites: [{ original: '傍晚六点差一刻，他走进屋里。', replacement: '他推门进屋。', keep: ['进屋'] }],
    suggestedCuts: [{ remove: '林昼把钥匙交给周晴。', evidence: '周晴把钥匙交给林昼。' }],
    suggestedNarrationEdits: [{ original: '门外起风了。', replacement: '起风了。', keep: ['起风'] }],
  })
  assert.equal(items.length, 3)
  assert.deepEqual(items.map(i => i.kind), ['deai', 'narration', 'cut'])

  const first = applyProsePolishSuggestion(base, items[0])
  assert.equal(first.applied, true)
  assert.match(first.manuscript, /他推门进屋。/)
  // 重复应用已改写的同一条建议时，按最新正文重新定位应识别为已失效
  assert.equal(locateSuggestionInManuscript(first.manuscript, items[0]).available, false)

  const second = applyProsePolishSuggestion(first.manuscript, items[2])
  assert.equal(second.applied, true)
  assert.doesNotMatch(second.manuscript, /林昼把钥匙交给周晴/)
  assert.match(second.manuscript, /周晴把钥匙交给林昼/)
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

  // 自动对白删减绝不能删掉否定词反转立场（“绝对不会”→“绝对会”）或丢掉关键数字
  const pledge = '“昨天咱们在这儿喝过酒，风大话也乱，可我今天把话放这儿，无论外头怎么传，我绝对不会背叛我们的兄弟。”'
  const pledgeSource = `他放下酒碗。${pledge}\n\n屋里一阵安静。`
  assert.equal(
    applyProseCuts(pledgeSource, {
      dialogueEdits: [{ original: pledge, replacement: '“我绝对会背叛我们的兄弟。”', keep: '背叛我们的兄弟。' }],
    }).manuscript,
    pledgeSource,
  )
  const numbered = '“那条暗渠昨天查了三遍，石板缝里渗水一直没停，我再跟你说清楚，今晚上别往里走。”'
  const numberedSource = `他收起油灯。${numbered}\n\n门外起风了。`
  assert.equal(
    applyProseCuts(numberedSource, {
      dialogueEdits: [{ original: numbered, replacement: '“今晚上别往里走。”', keep: '今晚上别往里走。' }],
    }).manuscript,
    numberedSource,
  )

  // 自动对白删减禁止句内挖字（防把“我不会杀了他的丈夫”删成“我不会杀了他”改变动作对象）
  const objectLine = '“那件事已经翻篇了，你也别再提当年，我不会杀了他的丈夫。”'
  const objectSource = `她搁下茶杯。${objectLine}\n\n院外鸦声四起。`
  assert.equal(
    applyProseCuts(objectSource, {
      dialogueEdits: [{ original: objectLine, replacement: '“我不会杀了他。”', keep: '我不会杀了' }],
    }).manuscript,
    objectSource,
  )

  // 同一次自动删减已改动某段时，针对同一原段的 suggestedDeaiRewrites 必须自动过滤，避免失效
  const combo = applyProseCuts(source, {
    cuts: [],
    dialogueEdits: [edit],
    deaiRewrites: [{
      original: `他关上工具箱。${original}`,
      replacement: '他合上工具箱：“今晚上别往里走。”',
      keep: ['今晚上别往里走'],
    }],
  })
  assert.equal(combo.manuscript, `他关上工具箱。“${keep}”\n\n林昼听见响声。`)
  assert.equal(combo.suggestedDeaiRewrites, undefined)
})

test('按原文证据删除重报状态，保留动作、结尾、作者保护内容、人物实体一致和最低篇幅', () => {
  const closing = { remove: '他和那只眼睛隔着猫眼对视。', evidence: '他把铜扣贴在门上，挂好了钥匙。' }
  const unsupported = { remove: '门外笑了一声。', evidence: '模型自己补出的先前低笑' }
  assert.deepEqual(applyProseCuts(draft, { cuts: [cut, closing, unsupported] }), { manuscript: trimmed, cuts: [cut] })
  assert.equal(applyProseCuts(draft, { cuts: [cut] }, { minimum: 42 }).manuscript, draft)
  assert.equal(applyProseCuts(draft, { cuts: [cut] }, { protectedText: [cut.remove] }).manuscript, draft)

  // 不能用另一个人物的事实作为证据删除不同人物的陈述（防“小李不会杀人”删掉“小王不会杀人”）
  const diffSubject = '小李不会杀人。屋里很静。\n\n小王不会杀人。门外起风了。'
  assert.equal(
    applyProseCuts(diffSubject, { cuts: [{ remove: '小王不会杀人。', evidence: '小李不会杀人。' }] }).manuscript,
    diffSubject,
  )

  // 无法证明施受方向一致的删句（如“周晴把钥匙交给林昼” vs “林昼把钥匙交给周晴”）禁止自动删除，改为待作者确认建议
  const reversedEvent = '周晴把钥匙交给林昼。屋里没人说话。\n\n林昼把钥匙交给周晴。门外起风了。'
  const reversedRes = applyProseCuts(reversedEvent, {
    cuts: [{ remove: '林昼把钥匙交给周晴。', evidence: '周晴把钥匙交给林昼。' }],
  })
  assert.equal(reversedRes.manuscript, reversedEvent)
  assert.deepEqual(reversedRes.cuts, [])
  assert.equal(reversedRes.suggestedCuts?.length, 1)
  assert.equal(reversedRes.suggestedCuts[0].requiresConfirmation, true)
  assert.equal(reversedRes.suggestedCuts[0].remove, '林昼把钥匙交给周晴。')

  // 即使紧贴在同一句逗号后，若换了主语与交接动作（“，林昼把钥匙交给周晴”），也不允许作为修饰从句自动删除
  const adjacentReversed = '周晴把钥匙交给林昼，林昼把钥匙交给周晴。门外起风了。'
  const adjacentReversedRes = applyProseCuts(adjacentReversed, {
    cuts: [{ remove: '，林昼把钥匙交给周晴', evidence: '周晴把钥匙交给林昼' }],
  })
  assert.equal(adjacentReversedRes.manuscript, adjacentReversed)
  assert.equal(adjacentReversedRes.suggestedCuts?.length, 1)

  // 静态重报也必须校验状态动词本身一致（防“老铁门紧紧关着”误删“老铁门仍旧开着”）
  const oppositeState = '走廊尽头的老铁门紧紧关着。\n\n老铁门仍旧开着。门外起风了。'
  const oppositeRes = applyProseCuts(oppositeState, {
    cuts: [{ remove: '老铁门仍旧开着。', evidence: '走廊尽头的老铁门紧紧关着。' }],
  })
  assert.equal(oppositeRes.manuscript, oppositeState)
  assert.equal(oppositeRes.suggestedCuts?.length, 1)

  // 相邻逗号分句若含不同物件/位置事实（“银色钥匙安静躺在桌上，铜扣藏在门后”），禁止自动删除，转待确认建议
  const distinctAdjacent = '银色钥匙安静躺在桌上，铜扣藏在门后。他听见了笑声。'
  const distinctAdjacentRes = applyProseCuts(distinctAdjacent, {
    cuts: [{ remove: '，铜扣藏在门后', evidence: '银色钥匙安静躺在桌上' }],
  })
  assert.equal(distinctAdjacentRes.manuscript, distinctAdjacent)
  assert.deepEqual(distinctAdjacentRes.cuts, [])
  assert.equal(distinctAdjacentRes.suggestedCuts?.length, 1)

  // 静态重报若方位/处所不同（“门外” vs “门内”、“铜扣里” vs “铜扣上”），禁止自动删除，转待确认建议
  const diffLoc = '钥匙挂在门外的铁钉上。\n\n钥匙仍旧挂在门内。门外起风了。'
  const diffLocRes = applyProseCuts(diffLoc, {
    cuts: [{ remove: '钥匙仍旧挂在门内。', evidence: '钥匙挂在门外的铁钉上。' }],
  })
  assert.equal(diffLocRes.manuscript, diffLoc)
  assert.deepEqual(diffLocRes.cuts, [])
  assert.equal(diffLocRes.suggestedCuts?.length, 1)

  const conflictPos = '他上了楼，把钥匙挂在门外的铜扣里。\n\n钥匙仍旧挂在铜扣上。门外起风了。'
  const conflictPosRes = applyProseCuts(conflictPos, {
    cuts: [{ remove: '钥匙仍旧挂在铜扣上。', evidence: '他上了楼，把钥匙挂在门外的铜扣里。' }],
  })
  assert.equal(conflictPosRes.manuscript, conflictPos)
  assert.equal(conflictPosRes.suggestedCuts?.length, 1)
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

test('任务模型通道（agent:antigravity）生成章节时在输出前同步精修达标', async () => {
  const { createModelGateway } = await import('../electron/model-gateway.js')
  const rawDraft = '下一秒，诊室里陷入了死一般的寂静，老主任手里的笔一僵，似笑非笑地道：“这药二十块。”\n\n门外笑了一声。'
  const cleanLine = '圆珠笔顿在纸上。老主任抬起头：“这药二十块。”'
  let calls = 0
  const events = []
  const gateway = createModelGateway({
    getGoRuntime: () => ({ status: 'stopped' }),
    createTaskAgent: () => ({
      async prompt() {
        calls++
        if (calls === 1) return { backend: 'antigravity_acp', content: rawDraft }
        return {
          backend: 'antigravity_acp',
          structuredOutput: {
            cuts: [],
            deaiRewrites: [{ original: rawDraft.split('\n\n')[0], replacement: cleanLine, keep: ['二十块', '老主任'] }],
          },
        }
      },
      async shutdown() {},
    }),
  })
  const res = await gateway.generate(
    {
      task: 'chapter',
      modelProfile: { id: 'agent:antigravity', provider: 'antigravity', model: '' },
      compiledPrompt: { messages: [{ role: 'user', content: '写一章' }], snapshot: {} },
      prosePolish: { ending: '门外笑了一声。', minimum: 5, targetHumanRatio: 0.8 },
    },
    { taskId: 'task-gem-polish', onEvent: e => events.push(e) },
  )
  assert.equal(calls, 2)
  assert.equal(res.manuscript, `${cleanLine}\n\n门外笑了一声。`)
  assert.equal(res.prosePolish?.status, 'applied')
  assert.ok(res.prosePolish?.humanAuthorship?.after >= 0.8)
  assert.equal(events.find(e => e.type === 'completed')?.content, `${cleanLine}\n\n门外笑了一声。`)
})

test('人为创作度评估对齐 GPT 样本（>=80% 通过）与 Gemini 毛坯稿（未通过）', async () => {
  const fs = await import('node:fs')
  const inlineGpt = [
    '许照把那两粒白砂从苗脚里捻出来，搁在板上。小豁里的水还在动，往前走了有一尺，轻轻碰了碰第二丛黄苗垂下来的叶尖。他本来已经张了嘴，那个“起”字又咽了回去。',
    '“叔，容我再看一股水。”',
    '周守田稳住杆子。许照把碍事的湿鞋往旁边挪了挪。他还有点舍不得，要是只从板沿上溅过去这么两粒，倒好办，把板侧过来挡一挡，尽够石底下痛痛快快涌一阵了。方才那一声响，听着就比这几日守过的细水有出息。',
    '“方才我险些就喊起了。”他把鞋脱下来倒水，“真往上起，今晚我得蹲在这里，替这一畦稻子挑砂。”',
  ].join('\n\n')
  const inlineRaw = [
    '下一秒，诊室里陷入了死一般的寂静，老主任手里的笔一僵，大脑罕见地宕机了三秒。',
    '林昼眼底闪过一丝明显的失望，维持着严肃神情，耐心地道：“医生，这药要三十八块五吗？”',
    '老头嘴角微抽，浑浊的眼睛死死盯着他，似笑非笑地道：“这枚铜扣不要钱。”',
  ].join('\n\n')
  assert.equal(estimateHumanAuthorship(inlineGpt).passed, true)
  assert.equal(estimateHumanAuthorship(inlineRaw).passed, false)

  const gptUrl = new URL('../exports/凡人修仙-第四章-泉水往哪边走-篇幅与收束优化稿.md', import.meta.url)
  const refUrl = new URL('../exports/我，拆鬼就变强-第2章-Gemini同步精修实测稿.txt', import.meta.url)
  const rawUrl = new URL('../exports/我，拆鬼就变强-novel-studio-project.json', import.meta.url)
  if (fs.existsSync(gptUrl) && fs.existsSync(refUrl) && fs.existsSync(rawUrl)) {
    const gptProse = fs.readFileSync(gptUrl, 'utf8').replace(/^#.*\n+/, '')
    const zhuqueRef = fs.readFileSync(refUrl, 'utf8')
    const geminiRaw = JSON.parse(fs.readFileSync(rawUrl, 'utf8')).data.tables.chapters[0].manuscript
    const gptEval = estimateHumanAuthorship(gptProse)
    const refEval = estimateHumanAuthorship(zhuqueRef)
    const rawEval = estimateHumanAuthorship(geminiRaw)
    assert.ok(gptEval.humanRatio >= 0.8 && gptEval.passed, `GPT sample expected >=0.8, got ${gptEval.humanRatio}`)
    assert.ok(refEval.humanRatio >= 0.8 && refEval.passed, `Zhuque ref expected >=0.8, got ${refEval.humanRatio}`)
    assert.ok(rawEval.humanRatio < 0.5 && !rawEval.passed, `Gemini raw expected <0.5, got ${rawEval.humanRatio}`)
  }
})

test('全章电报体低分初稿触发 polishedManuscript 整章真人语感重塑，同时严格拦截篡改保护句或反转事实的全章稿', () => {
  const telegraphic = [
    '锁盒咔嚓崩碎，旋钮弹落在地。门外撞门声顿止，林昼右腕漫出一股腥凉黑气。',
    '黑气通体无焊缝，搭扣像肋骨般起伏。林昼当即急撤，硬挣得废条胳膊，他暗拧手腕，摸出《心理科建议观察单》与毒药。',
    '“哥们咱俩这算非法改装啊！”',
  ].join('\n\n')
  const authBefore = estimateHumanAuthorship(telegraphic)
  assert.equal(authBefore.passed, false)
  const msgs = proseCutMessages({ manuscript: telegraphic, minimum: 40, maximum: 300 })
  assert.match(msgs[0].content, /全章真人语感重塑模式/)

  const naturalRewrite = [
    '门锁终究没撑住，锁芯散了一地，外头的撞门声倒忽然停了，林昼只觉右手腕里漫出一股凉气。',
    '那团黑气在半空聚成个没焊缝的旧铁箱，林昼试着往回抽了抽手，知道真要跟它硬拧非把胳膊交在这儿不可，索性松了劲，顺手摸了摸兜里的《心理科建议观察单》和那瓶毒药。',
    '“哥们咱俩这算非法改装啊！”',
  ].join('\n\n')

  // 篡改毒药为解药或丢失保护原句时拒绝采用
  assert.equal(
    applyProseCuts(telegraphic, { cuts: [], polishedManuscript: naturalRewrite.replace('毒药', '解药') }, { protectedText: ['“哥们咱俩这算非法改装啊！”'] }).manuscript,
    telegraphic,
  )
  assert.equal(
    applyProseCuts(telegraphic, { cuts: [], polishedManuscript: naturalRewrite.replace('非法改装', '合法改装') }, { protectedText: ['“哥们咱俩这算非法改装啊！”'] }).manuscript,
    telegraphic,
  )

  // 事实与保护句完整且人为创作度显著提升时直接落稿
  const ok = applyProseCuts(telegraphic, { cuts: [], polishedManuscript: naturalRewrite }, { protectedText: ['“哥们咱俩这算非法改装啊！”'] })
  assert.equal(ok.fullPolishApplied, true)
  assert.equal(ok.manuscript, naturalRewrite)
  assert.equal(estimateHumanAuthorship(ok.manuscript).passed, true)
})

test('长篇低分稿自动切换无 Schema 纯文本整章精修，并拦截等长豆腐块伪精修稿', async () => {
  const { polishManuscriptToHumanTarget } = await import('../electron/prose-polish.js')
  const nouns = ['锁芯与拖鞋', '五金店老板', '风扇叶抽屉', '扳手与房东', '楼道声控灯', '门垫上螺丝', '裂口塑料盒', '巷口配螺丝', '床底与床头灯', '窗外野猫塑料盆', '墙上挂钟收据']
  const uniformBlocks = nouns.map((noun) =>
    `锁盒崩碎后林昼看着${noun}虎口发麻，外头腥凉黑气顺着门板往下滑，他端着讲价的诚恳：“咱们这五百块押金不能退。”`
  ).join('\n\n')
  const uniformAuth = estimateHumanAuthorship(uniformBlocks)
  assert.equal(uniformAuth.passed, false)

  const gptLikeNatural = [
    '门锁散了一地，外头倒没声了。',
    '“五百块押金还退不退？”',
    '林昼把碍事的拖鞋往旁边踢了踢，低头看那截折断的锁舌。昨天刚去五金店问过换锁芯的价，老板张嘴就要八十，早知道今晚还得坏一回，还不如当时直接拿铁丝栓着省事。屋里那股潮味还没散干净，风扇叶搁在墙角积了半指灰，他顺手把桌上的零钱往抽屉里拢了拢。',
    '“先别急着算账。”他把扳手搁回板凳上，“等天亮找房东看一眼再说。”',
    '隔壁楼道里的声控灯亮了一下又灭了。',
    '“你倒是心大。”',
    '林昼没接这话，蹲下去把散在门垫上的几颗螺丝一颗颗捡回塑料盒里。盒盖有道裂口，扣太紧容易崩开，他只虚虚搭了一半，留着明早顺路去巷口配两颗新的。',
    '“早点歇着吧。”',
    '“行。”',
    '他把塑料盒塞进床底，顺手拉灭了床头灯。窗外巷子里的野猫踩翻了谁家的塑料盆，咕噜滚出去老远，过了一会儿也就静了下来，只剩墙上挂钟一格一格往前走。第11段收尾他摸了摸兜里那五百块押金收据。',
  ].join('\n\n')

  const seenCalls = []
  const polished = await polishManuscriptToHumanTarget({
    manuscript: uniformBlocks,
    polishConfig: { minimum: 300, maximum: 900, targetHumanRatio: 0.8 },
    invokePolish: async (req) => {
      seenCalls.push(req)
      return { content: gptLikeNatural }
    },
  })
  assert.equal(seenCalls.length, 1)
  assert.equal(seenCalls[0].schema, undefined)
  assert.equal(seenCalls[0].plainTextWholePolish, true)
  assert.equal(polished.manuscript, gptLikeNatural)
  assert.equal(polished.prosePolish.status, 'applied')
  assert.equal(polished.prosePolish.humanAuthorship.passed, true)

  // 低虚词粘合度 + 密集身体局部特写与硬动作链（即便不含表面禁用词与等长方块段）同样被识别拦截
  const anatomyActionCamera = [
    '食指指甲在腕侧刮了个空，铁棱贴着破皮往肉里陷，左脚后跟踩住砖缝，拇指抵紧铁框往外抠撬，右肘撞向门锁滑脱铁栓。',
    '“拆我亏本！”',
    '箱缝钻出细铁丝缠紧右小臂与肋骨，拽得脚掌离地，齿尖咬穿铜扣碾落碎屑，指腹刮破渗血，掌心绷紧门锁往回扯。腕侧漫开股凉气，喉结顶着铁丝滑动，右肩别开铁箍拍向箱盖，胶层撕下黑皮贴住门框，拇指再抠住铁槽死力硬撬。',
  ].join('\n\n')
  const camEval = estimateHumanAuthorship(anatomyActionCamera)
  assert.equal(camEval.passed, false)
  assert.ok(camEval.metrics.common100Ratio < 0.40)
  assert.ok(camEval.metrics.hardVerbPer1k >= 14)
})

test('拦截把对手戏压成间接引语转述梗概与三句式豆腐块的伪口语稿，并支持局部拆回多行现场直接对白同时保护合格对话初稿不被整章抹平', async () => {
  // 复刻第 1 章实测翻车形态：0 表面网文禁用词，但把双人交锋压成“解释说自己/摇头说/问老人/如实告诉对方/只说不用”+ 三句式动机尾句
  const synopsisBlocks = [
    '林昼把二十块钱的复诊挂号单放在桌上时，天已经黑了。他本来是冲着住院观察来的，要是医院肯免费收他住几天，还能省下几晚的水电费。可对面穿白大褂的老主任只翻两页病历，头也没抬就开了口。',
    '“模考压力太大了吧？”',
    '林昼把到嘴边的话咽了回去。穿这一身校服坐进心理科，十个大夫里有九个都先往考前焦虑上头靠。他解释说自己稳在倒数第一，今天来是因为对血腥和闹鬼彻底没反应了。',
    '林昼说自己也怕误判，前天半夜两点专门去西郊的废屠宰场试了一回。他一个人坐着拿手机放了一部鬼片，屋里又黑又冷，可他从头看到尾一点波澜都没有。他周末都在废品站拆电器，盯着片里倒挂的女鬼，光琢磨它的受力问题了。',
    '老主任听见这话，把身子往前挪了挪，重新拿起病历。他没再提考前焦虑的事，看着林昼问，那他是不是真碰上危险也不知道躲了。林昼摇头说那倒不至于，只是对闹鬼生不出怕来。',
    '老主任在电脑上敲了几下，说留院观察一天按三百算，押金两千。林昼听见这个数立马把念头收了回去，住一星期简直是要他的命。他赶紧改口说自己吃睡都香，开点便宜药就行。',
    '老主任点了打印，给那张《心理科建议观察单》盖了一个红章推过来。林昼道了声谢，把观察单叠好放进校服内袋里，免得弄丢了白花这二十块钱。他拿着药单站起身，拉开门往药房去了。',
    '老人穿着一件灰布旧褂，脚边放着一只铁皮工具箱。林昼停下步子，打量了对方一眼。医院门口常有推销法器的，他可没打算再挨一回宰。',
    '林昼低头看了一眼自己的右手腕，袖口底下什么也没有。他抬头看着老人，这多半就是搭讪的由头，先把人唬住，好往外推高价货。他往后退了半步，问老人到底想说什么。',
    '林昼听着倒有点意外，骗钱的很少专盯着手腕说事。反正去那地方也没什么不能说的，他如实告诉对方，前天夜里自己去过一趟废屠宰场。老人点了一下头，从箱里摸出一个做得很粗糙的铜扣递过来。',
    '“大爷，这东西你打算卖多少钱啊？”',
    '老人摇了摇头，说这铜扣不要钱，是白送给他的。林昼听见这话没有马上伸手，旧货街上这种套路他见得多了。他又问了一遍，是不是真的一分钱都不要，老人只说不用。',
    '夜里十一点半，林昼把三十八块五买的安神口服液喝完了。喝下去一点困意也没有，他觉得这钱花得实在有点亏。他拿着家门钥匙走到玄关，早上老要找。',
    '他把兜里那个生了锈的铜扣拿了出来。背面那块底片很平，拿来当挂钩正合适，还能省下买粘钩的钱。林昼剪了两截透明胶带把铜扣贴在门内侧，再把钥匙挂了上去。',
  ].join('\n\n')

  const synFp = analyzeProseFingerprints(synopsisBlocks)
  const synEval = estimateHumanAuthorship(synopsisBlocks, { fingerprintReport: synFp })
  assert.equal(synEval.passed, false)
  assert.ok(synEval.humanRatio < 0.2, `expected synopsis draft <0.20 humanRatio, got ${synEval.humanRatio}`)
  assert.ok(synFp.metrics.indirectSynopsisCount >= 7)
  assert.ok(synFp.metrics.threeSentNarrRatio >= 0.6)
  assert.ok(synFp.hotspots.some(h => h.kind === 'indirect-speech-synopsis'))
  assert.ok(synFp.hotspots.some(h => h.kind === 'essay-motive-explanation'))

  // 严重转述梗概稿（indirectSynopsisCount >= 4）首轮触发全章重塑并明确要求把间接转述拆回直接引号对白
  const wholeMsgs = proseCutMessages({ manuscript: synopsisBlocks, fingerprintReport: synFp, authorshipReport: synEval })
  assert.match(wholeMsgs[0].content, /全章真人语感重塑模式/)
  assert.match(wholeMsgs[0].content, /全部拆回带引号/)

  // 对话鲜活、粘合度合格且整体已达 65%–79% 的中高分稿，严禁触发整章重糊，仅走局部 deaiRewrites 且支持单段拆成 <=6 段直接对白
  const compressedPara = '老人摇了摇头，说这铜扣不要钱，是白送给他的。林昼没有马上伸手，旧货街套路他见多了。他又问了一遍，是不是真的一分钱都不要，老人只说不用。'
  const clichePara = '下一秒，诊室里陷入了死一般的寂静，老主任手里的笔一僵，眼底闪过一丝诧异。'
  const livelyGoodDraft = [
    '天擦黑的时候诊室里的顶灯已经亮了，老主任低头翻了翻桌上那本薄病历，把笔帽往桌角上一扣，顺手把挂号单压在了底下。林昼坐在桌前的圆凳上，校服袖口洗得有些发白，本来还盘算着要是医院肯免费收他住两天观察一下，好歹能省下家里几晚的水电费。',
    '“刚满十八，念高三，模考压力大吧？”',
    '“大夫，我常年稳在倒数第一，从来没为分数发过愁，就是看血腥和鬼片彻底没反应了。”',
    '“前夜我去废屠宰场看吊死鬼倒挂那段，光算顶上两颗膨胀螺丝够不够吃力了。”',
    '“您看我这毛病，能不能免费留院查查？”',
    '“一天三百，押金两千，三餐另算。”',
    '“那我不占床位了，您给开盒便宜药就行。”',
    '老主任没再劝他，打出一张药单连着盖了红章的观察单一块儿递过来。林昼把观察单叠好揣进校服内袋，下楼在药房付了三十八块五买好安神口服液，拎着药盒往后门走廊走。走廊里的灯不算亮，刚拐过长椅，他就被脚边放着旧铁皮箱的老头给叫住了，老头非说他腕子上沾了东西，还从箱里摸出块旧铜扣递过来。',
    '“大爷，这铜扣你打算卖多少钱啊？”',
    compressedPara,
    clichePara,
    '墙上的挂钟都已经快走到十一点半了，林昼把口服液喝完，拿着家门钥匙就往玄关走去。门边上一直缺个挂钥匙的地方，平时随手搁在鞋柜上，早上出门老要翻上半天。他把兜里的铜扣拿出来比了比，底座倒还挺平的，就剪了两截胶带把它贴在门里，又把钥匙给挂了上去。',
    '“挂一串钥匙倒还挺稳当的。”',
    '客厅的顶灯一关，屋里也就跟着暗了下来，他便顺手凑到猫眼跟前看了一眼。楼道里的灯早坏了，平时借着窗户漏进来的一点光，好歹也能看清对门是啥样，可他这会儿往外看去，镜片却让人在门外拿一团黑东西给堵严实了。',
  ].join('\n\n')

  const livelyFp = analyzeProseFingerprints(livelyGoodDraft)
  const livelyEval = estimateHumanAuthorship(livelyGoodDraft, { fingerprintReport: livelyFp })
  assert.ok(livelyFp.metrics.chars >= 450)
  assert.ok(livelyEval.humanRatio >= 0.65 && livelyEval.humanRatio < 0.8, `expected 0.65..0.79, got ${livelyEval.humanRatio}`)

  const unpackedDialogue = [
    '老头摆了摆手：“不要钱，白送你的。”',
    '林昼没马上接，旧货街先说结缘再收香火钱的套路他见多了。',
    '“真的一分钱都不要，大爷？”',
    '“不用。”',
  ].join('\n\n')
  const fixedClinic = '老主任手里的圆珠笔停住了，抬头看了他两眼。'

  const calls = []
  const surgical = await polishManuscriptToHumanTarget({
    manuscript: livelyGoodDraft,
    polishConfig: { minimum: 100, maximum: 900, targetHumanRatio: 0.8 },
    invokePolish: async (req) => {
      calls.push(req)
      return {
        structuredOutput: {
          cuts: [],
          deaiRewrites: [
            { original: clichePara, replacement: fixedClinic, keep: ['老主任'] },
            { original: compressedPara, replacement: unpackedDialogue, keep: ['不要钱', '不用'] },
          ],
        },
      }
    },
  })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].plainTextWholePolish, false)
  assert.ok(calls[0].schema)
  assert.ok(surgical.manuscript.includes(unpackedDialogue))
  assert.ok(surgical.manuscript.includes('“大夫，我常年稳在倒数第一，从来没为分数发过愁，就是看血腥和鬼片彻底没反应了。”'))
  assert.equal(surgical.prosePolish.humanAuthorship.passed, true)
  assert.ok(surgical.prosePolish.humanAuthorship.after >= 0.8)
})

test('拦截夹心动作台词刷屏、单句悬念水段与“-头/那+量词”堆砌稿，且全章精修严格拦截把现场直接对白压成转述梗概的退化稿', () => {
  const splitAndWaterDraft = [
    '“小伙子，你先停一下。”老头指了指他的右手，“你右手腕上头，沾着一股挺重的阴气呢。”',
    '“大爷，您要是卖手串的就找错人了。”他说，“我刚花光了零钱，兜里比脸都干净。”',
    '“我就前天半夜去了趟废屠宰场，怎么了？”林昼问，“那边早拆了一大半，能沾上什么？”',
    '“多少钱啊？”林昼没接，反倒往后退了半步，“先说好，超过五块钱我就不要了。”',
    '“真一分都不收？”林昼盯着他，“您箱子里要是有香火物件，也不用我搭着买？”',
    '“不用。”老头摆了摆手，“放我这儿也是压箱底的，给你倒正好用得上。”',
    '林昼这才伸手把那块沉甸甸的铜扣接了过来。',
    '老头没接这话，弯腰合上铁皮箱子站了起来。',
    '林昼转身关掉了客厅的顶灯。',
    '可猫眼里头什么也没照出来。',
    '他抬起右手，拿指节在门板上轻轻敲了两下。',
    '门板闷闷地响了两声，猫眼里头那片黑忽然动了。',
    '那不是胶带。那片黑从中间慢慢分开，露出里头一片惨白，上头爬满了暗红的血丝，直直顶在了猫眼外头的镜片上。那是一只睁开的眼球，正贴着门板往屋里头看。林昼贴在猫眼后头，看着猫眼底下那块铜扣、那串钥匙和门外那只充血眼球，手停在门板前头只差半寸。',
  ].join('\n\n')

  const fp = analyzeProseFingerprints(splitAndWaterDraft)
  const ev = estimateHumanAuthorship(splitAndWaterDraft, { fingerprintReport: fp })
  assert.equal(ev.passed, false)
  assert.ok(ev.humanRatio < 0.3, `expected <0.30, got ${ev.humanRatio}`)
  const kinds = new Set(fp.hotspots.map(h => h.kind))
  assert.ok(kinds.has('split-quote-sandwich-monotony'))
  assert.ok(kinds.has('one-line-suspense-water-beat'))
  assert.ok(kinds.has('horror-reveal-cliche'))

  // 企图在整章重塑中删光现场引号对白压成转述梗概时，verifyFullManuscriptPolish 直接拦截拒绝
  const crushedSynopsis = [
    '医院走廊里的老头叫住林昼，说他手腕上有阴气，还问他是不是去过荒废屠宰场。林昼说自己刚花光了零钱买不起法器，如实承认前天夜里去过屠宰场。老头拿出铜扣递给他，林昼问多少钱、超过五块不要，老头说不要钱也不用搭买香火。',
    '林昼接过铜扣带回出租屋贴在门后挂好钥匙，关掉客厅顶灯凑到猫眼跟前看了一眼，发现镜片外边被一团黑堵严实了。他在门板上轻轻敲了两下，堵在镜片外边的黑块忽然往上下分开，露出一只带暗红血丝的白眼球隔着玻璃正对着他，他站在门内手停在门板前没有往回缩。',
  ].join('\n\n')
  assert.equal(applyProseCuts(splitAndWaterDraft, { cuts: [], polishedManuscript: crushedSynopsis }).manuscript, splitAndWaterDraft)

  // 保住现场直接对白、去掉夹心舞台小动作并合并单句悬念水段为松弛整段后，顺利通过全章校验并达到 >= 80% 人为创作度
  const cleanStandalonePolish = [
    '“小伙子，你先停一下，你右手腕上沾着一股挺重的阴气呢。”',
    '“大爷，您要是卖手串的就找错人了，我刚在药房花光了零钱，现在兜里比脸都干净。”',
    '“我就前天半夜去了趟废屠宰场，怎么了？那边早拆了一大半，能沾上什么东西啊？”',
    '老头听完弯腰打开脚边的铁皮箱，摸出一块旧黄铜扣递过来。林昼往后退了半步没急着接。',
    '“多少钱啊？先说好，超过五块钱我就不要了。”',
    '“真一分都不收？您箱子里要是有香火物件，也不用我搭着买？”',
    '“不用，放我这儿也是压箱底的，给你倒正好用得上。”',
    '铜扣接在手里还挺压手，林昼道了谢把它揣进外兜，老头也没多话，弯腰合上铁皮箱子就往走廊外走了。',
    '回到家把铜扣贴好挂上钥匙，客厅的顶灯一关，屋里也就跟着暗了下来。林昼顺手凑到猫眼跟前看了一眼，偏偏圆镜片里什么也没照出来，只让外边一团黑给堵严实了。他当是谁恶作剧贴了胶带，抬起右手在门板上轻轻敲了两下，手还没收回来，堵在镜片外边的黑块自己倒往上下分开了，露出一只带暗红血丝的白眼球，隔着玻璃正往屋里看。防盗门还锁得好好的，铜扣和钥匙都在猫眼底下稳稳挂着，林昼站在门内隔着镜片跟门外的眼球对上，敲门的手还停在门板前没有往回缩。',
  ].join('\n\n')
  const applied = applyProseCuts(splitAndWaterDraft, { cuts: [], polishedManuscript: cleanStandalonePolish })
  assert.equal(applied.fullPolishApplied, true)
  assert.equal(estimateHumanAuthorship(applied.manuscript).passed, true)
})

test('拦截低虚词书面双字合成词压缩叙事段（compressed-written-narration）与临界残余套话变体', () => {
  const pOpen = '诊室里的日光灯照在二十块钱的复诊挂号单上，白得有点晃眼。老主任把单子压在病历本底下，扫了一眼林昼洗得发白的临江三中校服，顺手推了推老花镜。'
  const pTape = '他去抽屉里翻出一卷捆废电线的宽透明胶，擦净防盗门内侧猫眼正下方的灰，把底座贴实，横竖拉了四道胶带压紧边沿。家门钥匙挂进铜环里晃了两下，碰出一声轻响，底座一点也没翘边，完全吃得住劲。'
  const pEnd = '敲门声才刚落，镜片外面的黑块往上下分开了。林昼站在门里没动，轻敲门板的指节仍停在半空没有收回，隔着冰凉镜片，和那只一眨不眨的惨白眼球死死对望着。'
  const borderlineDraft = [pOpen, pTape, pEnd].join('\n\n')

  const fp = analyzeProseFingerprints(borderlineDraft)
  const ev = estimateHumanAuthorship(borderlineDraft, { fingerprintReport: fp })
  assert.equal(ev.passed, false)
  const kinds = fp.hotspots.map(h => h.kind)
  assert.ok(kinds.includes('compressed-written-narration'))
  assert.ok(kinds.includes('cliche-body-emotion'))

  const unpackedOpen = '诊室里的灯照在二十块钱的复诊挂号单上，白得还有点晃眼。老主任把单子往病历本底下一压，抬头看了看林昼身上那件洗得发白的临江三中校服，这才把笔帽扣上了。'
  const unpackedTape = '他去抽屉里把平时捆废电线用的那卷宽透明胶翻了出来，先把防盗门里猫眼底下那点灰给擦干净了，把底座贴上去，又横着竖着拉了四道胶带，还伸手把胶带边给按实了。等他把家门钥匙挂进铜环里晃了两下，底座一点也没翘起来，看着倒还挺吃得住劲的。'
  const unpackedEnd = '他敲门的手都还没来得及收回来，镜片外边的黑块自己倒先往上下分开了。林昼站在门里没有动，手指还停在门板跟前没往回缩，就这么隔着发凉的镜片，跟门外那只布满血丝的惨白眼球正对上了。'
  const res = applyProseCuts(borderlineDraft, {
    cuts: [],
    deaiRewrites: [
      { original: pOpen, replacement: unpackedOpen, keep: ['二十块钱', '临江三中'] },
      { original: pTape, replacement: unpackedTape, keep: ['宽透明胶', '四道胶带'] },
      { original: pEnd, replacement: unpackedEnd, keep: ['林昼', '惨白眼球'] },
    ],
  })
  assert.equal(res.deaiRewrites?.length, 3)
  assert.equal(estimateHumanAuthorship(res.manuscript).passed, true)
})

test('拦截 100% 无归属裸引号连续刷屏与“把…给…”高频复读稿，触发无 Schema 全章精修校准至 GPT 40%–65% 对白混排比例并保留高虚词纯叙事绿段', async () => {
  const bareScriptDialogueDraft = [
    '诊室顶上的日光灯管晃着一片白光，把桌角那张二十块钱的挂号单给照得很清楚。林昼穿着发白的蓝白校服坐在凳子上，看老主任翻过上周的病历，话头很快就往考前压抑上引了。',
    '“离高考就剩几个月了，平时考得紧，心里憋得发木也是常有的，别自己吓自己。”',
    '“主任，我在三中高三一直是倒数第一，稳得很，没什么压力。”',
    '“那你前两天复诊，怎么说自己脑子出毛病了？”',
    '“我是不怕吓。前天半夜两点，我一个人去了西郊废屠宰场，拿手机看了两部恐怖片。”',
    '“大晚上一个人去那种地方看鬼片，你就一点不发毛？”',
    '“真没觉得吓人。女鬼倒挂在房顶上，我就光盯着看，琢磨她脚上绑的两根麻绳吃不吃得住劲。”',
    '“你大半夜跑去看恐怖片，就光盯着麻绳看了？”',
    '“我周末总去旧货街废品站拆电器，平时就爱看哪儿吃力。”',
    '老主任听完没马上接话，对着病历看了半天，才拿起笔把刚写的考前情绪紧张一行给划掉了。他开了一张安神药的处方单，又在《心理科建议观察单》上按了一个红章递过来。',
    '两盒安神口服液花了三十八块五，林昼拎着药袋走到后门走廊，长椅上的干瘦老头脚边放着铁皮工具箱，一照面就把他给喊住了，还把箱子给打开摸出一块旧铜扣。',
    '“小伙子，你先别走，你右手腕那儿缠着一股阴气。”',
    '“大爷，您叫我啊？我兜里可没剩几个钱了。”',
    '“我不跟你要钱，这个镇煞铜扣是我自己打的，白送你的。”',
    '“多少钱？先说好，超过五块钱我可不要。”',
    '“真一分都不收，留在我箱子里也是积灰，夜里听见动静千万别轻易开门。”',
    '老头说完就把工具箱给合上了，拎着往后门外走。茶几上两支喝完的口服液瓶子还没来得及收，挂钟已经走到十一点半了，林昼干脆把校服外兜里的生锈铜扣拿了出来，又从抽屉里翻出一卷平时捆电线用的透明胶。玄关这边一直缺个挂钥匙的地方，小卖部粘钩要三块钱他一直拖着没买，先把门里猫眼底下那点灰擦干净了，把底座贴上去，又拉了四条胶带把边沿也都给按实了。',
    '家门钥匙挂上铜环后，林昼伸手往下拉了一下，底座贴得挺牢，一点都没往下滑。客厅的顶灯一关，屋里就暗了下来，他顺手凑到猫眼跟前看了一眼，往常借着窗台漏进来的一点路灯光还能看出楼梯扶手的影子，这会儿外边却黑得什么也看不见，只剩一团黑东西紧贴在玻璃上，把整个镜片都堵严实了。',
    '他往后退了一点又贴近看了两秒，当是楼里哪个淘气小孩顺手把一截黑胶带糊在猫眼外面了。大晚上的开门去揭实在麻烦，他抬起右手对着门板轻轻敲了两下，堵在外边的黑东西不光没掉，反倒贴着玻璃慢吞吞地往上掀开了一截，露出一只带暗红血丝的惨白眼球正对着他。',
  ].join('\n\n')

  const fp = analyzeProseFingerprints(bareScriptDialogueDraft)
  const ev = estimateHumanAuthorship(bareScriptDialogueDraft, { fingerprintReport: fp })
  assert.equal(ev.passed, false)
  assert.equal(fp.metrics.pureQuoteRatio, 1)
  assert.equal(fp.metrics.maxPureQuoteRun, 8)
  assert.ok(fp.hotspots.some(h => h.kind === 'bare-script-dialogue-monotony'))
  assert.ok(fp.hotspots.some(h => h.kind === 'repeated-discourse-template'))
  // 末尾高虚词纯叙事段（猫眼段）保持绿色人工特征（label === 0）
  assert.equal(ev.segments.at(-1)?.label, 0)

  const gptMixedPolish = [
    '诊室顶上的日光灯管亮着白光，照在桌角那张二十块钱的复诊挂号单上。林昼穿一身洗得发白的蓝白校服坐在圆凳上，对面的老主任翻了两页上周的病历，把笔往桌上一搁：“离高考就剩几个月了，平时考得紧，心里憋得发木也是常有的，别自己吓自己。”',
    '“主任，我在三中高三一直是倒数第一，稳得很，没什么压力。”',
    '老主任抬头看了他一眼：“那你前两天复诊，怎么说自己脑子出毛病了？”',
    '“我是不怕吓。前天半夜两点，我一个人去了西郊废屠宰场，拿手机看了两部恐怖片。”',
    '“一点不发毛？”',
    '“真没觉得吓人。”林昼说，“女鬼倒挂在房顶上，我就光盯着看，琢磨她脚上绑的两根麻绳吃不吃得住劲。”',
    '老主任把笔帽套回去，身子往桌前凑了一点：“你大半夜跑去看恐怖片，就光盯着麻绳看了？”',
    '“我周末总去旧货街废品站拆电器，平时就爱看哪儿吃力。”',
    '老主任听完没马上接话，对着病历看了半天，才拿起笔把刚写的考前情绪紧张那一行划掉了。他又抽出一张《心理科建议观察单》按了一个红章，连着一张安神药的处方单一块儿推了过来。林昼把观察单折好揣进校服内袋里，下楼在药房花了三十八块五拎了两盒安神口服液，刚走到后门走廊，长椅边放着铁皮工具箱的干瘦老头就喊住了他：“小伙子，你先别走，你右手腕那儿缠着一股阴气。”',
    '林昼把药袋换到左手，往后退了半步：“大爷，您叫我啊？我兜里可没剩几个钱了。”',
    '老头弯腰打开铁皮箱，在碎铜铁里翻出一块生着暗绿锈的旧铜扣递过来：“我不跟你要钱，这个镇煞铜扣是我自己打的，白送你的。”',
    '“多少钱？超过五块我可不要。”',
    '“一分不收，留在我箱子里也是积灰，夜里听见动静千万别轻易开门。”',
    '老头说完就把工具箱合上，拎着往后门外走了。茶几上两支喝完的口服液瓶子还没来得及收，挂钟就已经走到了十一点半。林昼先把门里猫眼底下那点灰擦干净了，把铜扣底座贴上去，又横一道竖一道拉了四条胶带把边沿都按实了，挂上钥匙往下拉了一下，一点也没往下滑。',
    '客厅的顶灯一关，屋里就暗了下来。他凑到猫眼跟前看了一眼，外边却黑得什么也看不见，像是有一团黑东西把整个镜片都给堵严实了。他当是谁贴了黑胶带，抬手对着门板轻轻敲了两下，堵在外边的黑东西反倒贴着玻璃慢吞吞地往上掀开了一截，露出一只全是暗红血丝的惨白眼球正对着他。',
  ].join('\n\n')

  const seenCalls = []
  const polished = await polishManuscriptToHumanTarget({
    manuscript: bareScriptDialogueDraft,
    polishConfig: { minimum: 400, maximum: 2400, targetHumanRatio: 0.8 },
    invokePolish: async (req) => {
      seenCalls.push(req)
      return { text: gptMixedPolish }
    },
  })
  assert.equal(seenCalls.length, 1)
  assert.equal(seenCalls[0].plainTextWholePolish, true)
  assert.equal(seenCalls[0].schema, undefined)
  assert.equal(polished.prosePolish.status, 'applied')
  assert.equal(polished.prosePolish.humanAuthorship.passed, true)
  assert.ok(polished.prosePolish.humanAuthorship.after >= 0.8)
})

test('拦截 ~420 字朱雀窗口内“X的Y”前置定语过密且口语顺承词不足稿，并强制多场拼接稿首轮执行无 Schema 全章重塑', async () => {
  const attrDeHeavyDraft = [
    '诊室窗外的天早就暗下来了，走廊的白灯照进门缝，把诊桌的一角照得发白。二十块钱的复诊挂号单压在老主任手边，林昼穿着临江三中的校服坐在圆凳上，等着翻完桌上的薄病历。',
    '老主任合上病历：“高三考前压力大，情绪发木提不起劲，这是常见的反应。”',
    '“不是压力大，我在班里一直倒数第一，平时不为分数发愁。”',
    '林昼往桌边靠了靠：“前夜两点，我去了西郊废屠宰场，蹲在空车间里拿手机看恐怖片，片里女鬼倒吊在铁钩上，我光算头顶两颗膨胀螺丝的坠劲。”',
    '老主任把手从鼠标上收回来，盯着病历本第一页十八岁那一栏，拿笔尾在白纸上点了点：“半夜在废屠宰场看血淋淋的片子真不怕？你这情况不像普通的考前情绪问题，得办住院观察几天。”',
    '老主任点开电脑里的收费表：“普通三人间一天一百二，押金先交两千，三餐和检查费另算。”',
    '光一天就得一百二，要是再把三顿饭和检查费都加上，住上一周就得花掉小两千块。在废品站拆一台旧空调才挣二十块，拆几十台也凑不齐押金，花这么多钱就为查自己为什么不怕鬼，怎么算都不划算。林昼伸手把挂号单收回来，老主任先打了一张药单，又拿出一张《心理科建议观察单》盖上红章一起推过来，林昼把观察单折好放进校服兜，这才起身出了诊室。',
    '去一楼药房拿安神口服液花了三十八块五，走廊的灯管有点发暗，长椅上坐着穿旧灰布褂的干瘦老头，打开铁皮箱摸出一块生着暗绿锈的旧铜扣递过来：“这是我自己打的镇煞铜扣，白送你的，夜里听见门外有动静千万别轻易开门。”',
    '老头背对着他摆了摆手，拎着铁皮箱拐出后门，没走几步就混进人流里不见了。晚风从拐角吹过来，带着点潮气。林昼隔着兜摸了摸发硬的铜扣，走到车棚边推出自己的二手单车，把药袋挂在车把上往老小区骑回去。',
    '墙上的挂钟指过十一点半，桌边喝空的安神口服液瓶子还没收，嘴里留着点药苦味。玄关的墙皮老是返潮起泡，以前买来的塑料粘钩贴不到两天就往下掉，家里的门钥匙一直没个顺手的地方挂。傍晚白得来的生锈铜扣，背面的平底座焊得挺厚实。',
    '林昼找出一卷宽透明胶带和旧抹布，擦掉防盗门猫眼底下铁皮上的灰。铁皮上要是有灰，胶带贴上去吃不住钥匙的坠劲，过两天边上得翘起来。旧楼道的声控灯上个月坏了，平时借着楼道窗户漏出来的一点光能看清对面的门框，这会儿全是一整片贴得很近的黑。',
    '门板响了两下，黑块并没有像松开的胶带一样往下掉，反倒像是两层发暗的厚皮朝上下两边分开。镜片外面根本看不到楼道和对面的门框，紧贴在玻璃上的是一只惨白的大眼球，眼白上全是发紫的粗血丝，中间发灰的瞳仁正好对上镜片这边的林昼，离冰凉的铁皮不过几厘米，门外一阵又哑又低的笑声贴着门缝钻了进来：“嘿嘿……抓到你了……”',
  ].join('\n\n')

  const fp = analyzeProseFingerprints(attrDeHeavyDraft)
  const ev = estimateHumanAuthorship(attrDeHeavyDraft, { fingerprintReport: fp })
  assert.equal(ev.passed, false)
  assert.ok(fp.metrics.lowFlowWindowCount >= 2, `expected >=2 low-flow windows, got ${fp.metrics.lowFlowWindowCount}`)
  assert.ok(fp.metrics.deToFlowRatio > 1.02, `expected deToFlowRatio > 1.02, got ${fp.metrics.deToFlowRatio}`)
  const kinds = new Set(fp.hotspots.map(h => h.kind))
  assert.ok(kinds.has('atmospheric-or-pedantic-padding'))
  assert.ok(kinds.has('attributive-de-heavy-low-flow') || kinds.has('window-attributive-de-imbalance'))

  const highFlowLowDePolish = [
    '诊室窗外的天早就黑了，二十块钱的复诊单还压在老主任手边。林昼穿一身校服坐在圆凳上，就等老主任先把病历翻完，好顺便问问住院得花多少钱。',
    '老主任把病历一合，顺手把笔往桌边一搁：“高三了吧？考前压力一大，人就容易发木，我一天得见好几个。”',
    '“真不是压力大，我在班里常年倒数第一，从来就没为分数愁过。”',
    '林昼往桌边凑了凑：“前夜两点我还专门去了一趟西郊的废屠宰场，一个人蹲在空车间里拿手机看鬼片。”',
    '“半夜跑那儿看片干嘛？”',
    '“片里女鬼倒吊在铁钩上，我看了半天也没怕，光顾着算顶上的两颗膨胀螺丝吃不吃得住劲了。”',
    '老主任把手从鼠标上收了回来，又翻到第一页十八岁那一栏看了会儿，好半天才把本子合上：“你这情况可不像平时的考前紧张，真要查明白还得办住院观察几天。”',
    '“住院一天得多少钱？”',
    '老主任点开电脑里的收费表看了一眼：“三人间一天一百二，押金先交两千，三餐和检查费还得另算。”',
    '光一天就得一百二，要是再把三顿饭和检查费都加上，住上一周就得花掉小两千块。他在废品站拆一台旧空调才挣二十块，拆几十台也凑不齐押金，花这么多钱就为查自己为什么不怕鬼，实在太亏了。他赶紧伸手把挂号单收回来。老主任也没再劝，先打了一张药单，又从抽屉里拿出一张《心理科建议观察单》盖上红章推过来，他折好揣进兜里，道了声谢这才起身出了诊室。',
    '他去一楼药房拿安神口服液又花了三十八块五，刚走到后门走廊，长椅上穿旧灰布褂的老头就叫住他，打开铁皮箱摸出一块生了锈的铜扣递过来：“我自己打的镇煞铜扣，先白送你的，夜里听见门外有动静可千万别轻易开门。”',
    '老头说完也没等他多问，拎起铁皮箱就拐出后门走远了。林昼隔着兜摸了摸那块铜扣，去车棚把自己的二手单车推出来，顺手把药袋往车把上一挂，一路蹬着车就回了老小区。',
    '挂钟早走过十一点半了，桌边的安神口服液刚喝空还没来得及收。先前他在小卖部买过一回塑料的粘钩，贴在墙上没两天就掉了，家里的钥匙一直没个地方放，出门老得现找。傍晚老头白送的铜扣虽然生了锈，背面焊的底座倒还挺平实，他拿来贴在铁门上挂钥匙倒正好省事。',
    '林昼先找出一卷宽胶带，他拿袖口把门里猫眼底下那点灰擦干净了，这才把底座贴上去，横两道竖两道拉紧胶带，又拿手往下拽了两下，粘得还挺牢。他把钥匙挂进铜环里试了试，一点也没松，顺手把客厅的顶灯一关，想起老头傍晚交待的话，干脆凑到猫眼跟前先往外看了一眼。旧楼道里的声控灯上个月就坏了，往常借着窗户漏进来的光好歹还能看清对门的台阶，偏偏这会儿镜片外边黑成一团，一点光也没透进来，八成是谁贴小广告把胶带糊歪了。',
    '他没去拧门锁，先抬起右手在猫眼旁边轻轻敲了两下，想试试能不能把门外的胶带震松一点。他的手都还没收回来，堵在镜片外边的黑块反倒自己动了，贴着玻璃慢吞吞往上下两边分开了一截。一只带着暗红血丝的白眼球就这么露了出来，当中的眼珠子往里一缩，隔着镜片正盯着他看呢。门外就这么传进来一声低笑：“嘿嘿……抓到你了……”',
  ].join('\n\n')

  const calls = []
  const polished = await polishManuscriptToHumanTarget({
    manuscript: attrDeHeavyDraft,
    polishConfig: { minimum: 400, maximum: 2400, targetHumanRatio: 0.8, forcePlainTextPass1: true },
    invokePolish: async (req) => {
      calls.push(req)
      return { text: highFlowLowDePolish }
    },
  })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].plainTextWholePolish, true)
  assert.equal(calls[0].schema, undefined)
  assert.equal(polished.prosePolish.status, 'applied')
  assert.equal(polished.prosePolish.humanAuthorship.passed, true)
  assert.equal(polished.prosePolish.fingerprints.after.lowFlowWindowCount, 0)
  assert.ok(polished.prosePolish.fingerprints.after.deToFlowRatio <= 0.75)
})

test('联合拦截书面方位/无代词说明书窗口、跨场口头禅克隆、时间词错位与章末解释清单，且首轮无 Schema 精修被拒时自动回退第 2 轮精准手术精修', async () => {
  const r5LikeDraft = [
    '窗外的天早就暗透了，桌角压着一张二十块钱的复诊挂号单。老主任扫了一眼单子上的临江三中和十八岁，把病历往桌边一拉，先开了口：“临近高考压力大，夜里睡不实，人对着周围发麻是常有的事，别老往大毛病上猜。”',
    '“倒不是考前慌，我成绩稳在班里倒数第一，本来就没啥好慌的。”',
    '“住一天得花多少钱？”',
    '“床位加常规检查，一天少说一百二，再加几项脑电图还得往上走，三顿饭另算，食堂一天好歹三十块。”',
    '钱包刚摸到兜口，林昼又按了回去。光住一天就得一百五，再添两项检查，待一周少说花掉小两千，周末拆一台旧空调才挣二十块，攒了半年的零钱全搭进去还不够交押金。为个不怕鬼的毛病赔光饭钱，怎么算都不划算。老主任敲出药单，拿起红印章在《心理科建议观察单》右下角盖实了推过来。',
    '一楼药房开出来的两盒安神口服液花了三十八块五，算上诊室二十块挂号费，兜里先没了快六十块。林昼拎着药袋拐进医院后门走廊，长椅上穿旧灰布褂的干瘦老头脚边放着只掉漆的铁皮工具箱，正冲他招手，林昼停住脚扫了一眼工具箱，心里先提起了防备：“大爷，有事？”',
    '老头没起身，光盯着他的右手腕看：“你右手腕这块不太干净，缠着一股子阴气，昨儿夜里去哪儿转悠了？”',
    '“前夜两点，我自己去了趟西郊的废屠宰场。”',
    '“超过五块我可不买。”',
    '“不要钱，白送你的。”',
    '老头从工具箱里摸出个生了锈的铜扣白送给他。铜扣有半个巴掌大，背面带一片扁平的底座，表面早锈出了一层青绿。林昼接过铜扣摸了摸背面的焊口，周末顺路卖给收杂铜的好歹也能换回两三块，白拿的东西怎么算都不亏。',
    '客厅墙上的挂钟早走过十一点半了。茶几边摆着两支刚喝完的安神口服液空瓶，这间出租屋进门一直没个挂钥匙的地方，可上五金店买个粘钩还得花三五块，怎么算都划不来。林昼拿抹布把防盗门里猫眼正下方先擦干净，再对准位置放上铜扣背面的扁底座，拉出透明胶横着贴了两道，又竖着补了几道。铜扣牢牢粘在门板上。',
    '家门钥匙顺手挂上了铜环，贴着铁皮晃了两下才停住。林昼把透明胶收进抽屉，回身关了客厅灯，准备回里屋睡觉。旧楼道声控灯前几天就坏了，可往常借着楼梯窗透进来的路灯光，猫眼里好歹也能看清对面门框和铁扶手的轮廓，今晚猫眼外侧只剩近处的一片黑，把镜片挡得严严实实。',
    '门板刚震了两下，外侧堵在猫眼上的黑块倒自己动了，慢吞吞往上下分开。一只惨白充血的眼球就这么露了出来，黑眼珠转了半圈定住正对着林昼，门外紧跟着响起一声低笑：“嘿嘿……抓到你了……”',
    '先前以为是胶带的判断彻底落了空。刚才敲门的指节就停在门板前，林昼还站在门内，没往后退，也没去碰门锁，隔着猫眼和门外的眼球对视着。防盗门仍关着没开，门栓稳稳扣在槽里。猫眼正下方，生锈铜扣仍牢牢粘在铁皮上，家门钥匙也还挂在铜环上，一点没晃。',
  ].join('\n\n')

  const fp = analyzeProseFingerprints(r5LikeDraft)
  const ev = estimateHumanAuthorship(r5LikeDraft, { fingerprintReport: fp })
  assert.equal(ev.passed, false)
  const kinds = new Set(fp.hotspots.map(h => h.kind))
  assert.ok(kinds.has('temporal-deixis-mismatch'), 'should flag 昨儿夜里 vs 前夜两点')
  assert.ok(kinds.has('repeated-discourse-template'), 'should flag 怎么算都 ×3')
  assert.ok(kinds.has('post-climax-explanation-or-inventory'), 'should flag 判断彻底落了空 + 静态道具清单')
  assert.ok(fp.metrics.lowFlowWindowCount >= 1, 'should flag formal/low-vernacular/pronoun-dropout window')

  // verifyFullManuscriptPolish 自动剥离误加的章节标题与旧物件新增【】括号，不误杀合格整章改写
  const wrappedClean = '# 第1章 或许这小子，真该转院……\n\n' + highFlowLowDePolishForWrap()
  function highFlowLowDePolishForWrap() {
    return [
      '窗外的天早就黑了，桌角还压着那张二十块钱的复诊单。老主任翻了翻单子上的十八岁和临江三中，把病历往手边一拉：“快高考了压力一大，夜里睡不踏实，看啥都提不起劲也是常有的，别先自己吓自己。”',
      '“倒不是考前慌，我在班里常年倒数第一，从来就没为分数愁过。”',
      '“那住几天院查查？你得先问清楚花费。”',
      '“三人间加普通检查，一天少说一百二，要是再做脑电图还得往上走，三顿饭另算，食堂一天好歹也得三十块。”',
      '他刚摸到兜口，又赶紧把钱包按了回去。光住一天就得一百五，要是再添两项检查，待上一周就得花掉小两千。他在废品站拆一台旧空调才挣二十块，攒半年的零钱还不够交押金呢。老主任也没多劝，先打了一张药单，又拿印章在《心理科建议观察单》边角上盖清楚了，连着药单一块儿推了过来。',
      '他去一楼药房拿了两盒安神口服液，又花了三十八块五，算上刚才二十块挂号费，还没回家兜里就先少了快六十块。等他拎着药袋拐进后门走廊，长椅上坐着个穿旧灰布褂的老头，脚边还放着只铁皮工具箱，一见他就招手，他停住脚先留了个心眼：“大爷，有事？”',
      '老头没起身，盯着他右手腕看了一会儿：“你这手腕不太干净，缠着股阴气，前天夜里去哪儿转悠了？”',
      '“前天夜里两点，我自己去了趟西郊废屠宰场。”',
      '“怪不得呢。这镇煞铜扣是我自己打的，先给你拿回去用吧。”',
      '“得多少钱？先说好，超过五块我可不买。”',
      '“不要钱，白送你的，夜里听见动静千万别轻易开门。”',
      '老头从工具箱里摸出个生锈的【铜扣】递给他。铜扣有半个巴掌大，背面焊着片平底座，上边早生了一层绿锈。他接过来摸了摸焊口，就算没啥大用，周末顺路卖给收废品的也能换回两三块，白捡回来的总归不亏。',
      '墙上挂钟早走过十一点半了。茶几边两支安神口服液刚喝空还没收，屋里进门一直缺个挂钥匙的地方，去五金店买个粘钩还得花三五块，怎么算都划不来。他先拿抹布把门里猫眼底下那点灰擦干净了，把铜扣底座贴上去，又拉出透明胶横两道竖两道按紧，往下拽了拽，粘得还挺牢。',
      '他顺手把家门钥匙挂进铜环，钥匙晃了两下就停住了。他把透明胶收进抽屉，回身关了客厅顶灯。旧楼道声控灯前几天就坏了，往常借着窗户漏进来那点路灯光，好歹还能看清对门扶手，今晚镜片外边却只剩一团黑，把光挡得严严实实的。',
      '他在门板上轻敲了两下，门外堵着镜片的黑块自己倒动了，慢吞吞往上下分开，露出一只带着红血丝的白眼球，转了半圈正盯着他看。门外传进来一声低笑：“嘿嘿……抓到你了……”',
      '他敲门的手都还没收回来，人还站在门里没动，也没去碰底下的门锁，就这么隔着猫眼盯着门外那只白眼球看。',
    ].join('\n\n')
  }
  const unwrapApplied = applyProseCuts(r5LikeDraft, { cuts: [], polishedManuscript: wrappedClean })
  assert.equal(unwrapApplied.fullPolishApplied, true)
  assert.ok(!unwrapApplied.manuscript.includes('【铜扣】'))
  assert.ok(!unwrapApplied.manuscript.startsWith('# 第1章'))
  assert.equal(estimateHumanAuthorship(unwrapApplied.manuscript).passed, true)

  // 若第 1 轮无 Schema 整章精修因漏掉《心理科建议观察单》被 verifyFullManuscriptPolish 拒绝（!changed），绝不早退，自动续跑第 2 轮 Schema deaiRewrites 修复！
  const passCalls = []
  const fallbackPolished = await polishManuscriptToHumanTarget({
    manuscript: r5LikeDraft,
    polishConfig: { minimum: 400, maximum: 2400, targetHumanRatio: 0.8, forcePlainTextPass1: true },
    invokePolish: async (req) => {
      passCalls.push({ pass: req.pass, plain: req.plainTextWholePolish, hasSchema: Boolean(req.schema) })
      if (req.pass === 1) {
        // 故意丢失《心理科建议观察单》导致第 1 轮全章稿被校验拦截
        return { text: wrappedClean.replace('《心理科建议观察单》', '观察单') }
      }
      const paras = r5LikeDraft.split('\n\n')
      const cleanParas = unwrapApplied.manuscript.split('\n\n')
      return {
        structuredOutput: {
          cuts: [],
          deaiRewrites: [
            { original: paras[0], replacement: cleanParas[0], keep: ['二十块钱', '老主任'] },
            { original: paras[3], replacement: cleanParas[3], keep: ['一百二', '三十块'] },
            { original: paras[4], replacement: cleanParas[4], keep: ['《心理科建议观察单》', '一百五'] },
            { original: paras[5], replacement: cleanParas[5], keep: ['三十八块五', '老头'] },
            { original: `${paras[6]}\n\n${paras[7]}`, replacement: `${cleanParas[6]}\n\n${cleanParas[7]}`, keep: ['右手腕', '废屠宰场'] },
            { original: paras[10], replacement: cleanParas[11], keep: ['铜扣', '焊口'] },
            { original: paras[11], replacement: cleanParas[12], keep: ['十一点半', '透明胶'] },
            { original: paras[12], replacement: cleanParas[13], keep: ['家门钥匙', '客厅'] },
            { original: paras[13], replacement: cleanParas[14], keep: ['眼球', '抓到你了'] },
            { original: paras[14], replacement: cleanParas[15], keep: ['门锁', '猫眼'] },
          ],
        },
      }
    },
  })
  assert.equal(passCalls.length, 2)
  assert.deepEqual(passCalls[0], { pass: 1, plain: true, hasSchema: false })
  assert.deepEqual(passCalls[1], { pass: 2, plain: false, hasSchema: true })
  assert.equal(fallbackPolished.prosePolish.status, 'applied')
  assert.equal(fallbackPolished.prosePolish.humanAuthorship.passed, true)
  assert.ok(fallbackPolished.manuscript.includes('《心理科建议观察单》'))
})

test('ACP 通道首轮整章精修启用 WHOLE_POLISH_SCHEMA 与工具拒绝防中断，异常时自动回退第 2 轮手术精修，并精准拦截 r6 低虚词粘合度与动作冒号填空稿', async () => {
  const { WHOLE_POLISH_SCHEMA } = await import('../electron/prose-polish.js')
  const { CodexAgentGateway } = await import('../electron/codex-agent-gateway.js')
  const fs = await import('node:fs')

  const antigravityCfg = geminiProsePolishConfig({
    task: 'chapter',
    provider: 'antigravity',
    model: 'gemini-4-neon',
    chapter: { scenePlan: { scenes: [{ id: 'S1' }, { id: 'S2' }] } },
  })
  assert.equal(antigravityCfg.useWholePolishSchema, true)
  assert.equal(antigravityCfg.forcePlainTextPass1, true)

  // 隔离写作会话若底层 CLI 尝试申请工具权限，优先选择 reject_once 拒绝单次工具调用而非 cancelled 中止整轮生成
  const gw = new CodexAgentGateway({ appPath: process.cwd() })
  gw.sessions.set('run-iso', { agentRunId: 'run-iso', sessionId: 'sess-iso', isolatedScene: true })
  gw.sessionToRun.set('sess-iso', 'run-iso')
  const permReply = await gw._handlePermissionRequest({
    sessionId: 'sess-iso',
    options: [
      { optionId: 'opt-allow', kind: 'allow_once' },
      { optionId: 'opt-reject', kind: 'reject_once' },
    ],
  })
  assert.deepEqual(permReply, { outcome: { outcome: 'selected', optionId: 'opt-reject' } })

  // r6 形态：0 表面禁用词，但口语虚词粘合度 <25%、顺承词 <31.5‰ 且高频“动作+冒号”填空
  const r6Snippet = [
    '林昼把刚花二十块钱挂的复诊单放在诊桌上。这二十块够他在旧货街买两斤废铜线，可放学后天快黑了，他还是先坐公交来了市一院。这毛病拖了半个月，要是查不清，他就干脆问问能不能住院观察。',
    '心理科老主任扫了眼病历，在纸上点了两下：“临江三中高三的，十八了？快高考了，晚上睡不着？”',
    '“都睡得着，就是对吓人的东西没反应。”',
    '他往椅背上一靠：“我成绩稳在倒数，没慌过。前夜两点，我独自去西郊废屠宰场看了两部鬼片。”',
    '老主任把钢笔往病历本上一搁：“大半夜跑屠宰场看鬼片？心跳就没加快？”',
    '他摇了摇头，说得挺认真：“我光看吊在水泥梁上的女鬼了。一根细铁丝拴在旧膨胀螺丝上，根本吃不住劲。”',
    '老主任盯着他看了两秒，又翻回病历第一页：“那你平时就一点不怕的东西？”',
    '老主任把桌边的单子往他跟前推了推：“普通病房加每天的检查，三百多一天，三餐另算，剩下的自己掏。”',
    '林昼没再问。三百多一天，三餐还得自己掏，他在废品站拆三天旧家电才挣这点钱，就为查自己怎么不怕鬼，太不划算。再说外面天早黑了，再磨蹭，回旧货街的末班公交也赶不上。他站起身收起《心理科建议观察单》推门走了出去。',
    '林昼从药房出来，拎着装安神口服液的药袋。两盒药花了三十八块五，加上挂号的二十块，够他在废品站拆两天旧风扇才挣回来。老头脚边放着个掉漆的铁皮工具箱，抬头看了眼林昼的右手腕：“小伙子，等一下。”',
    '夜里十一点半，林昼刚喝完一支安神口服液，把空玻璃瓶扔进垃圾桶，转到玄关打算锁门睡觉。出租屋门口窄，鞋柜上堆着旧扳手和拆下来的废铜线，一直缺个能挂钥匙的地方。他把校服脱下来搭在椅背上，从兜里摸出了那个生锈的铜扣。',
    '铜扣背面那层发黄的背胶早放干了，摸上去硬邦邦的，根本粘不住铁皮。去五金店买个挂钩少说也得三五块，他先去抽屉里翻出半卷宽透明胶，又拿干抹布把防盗门里猫眼底下擦干净了，把铜扣平底座贴上去。他伸手往下拉了拉铜扣，底座纹丝不动，拿取顺手。',
    '旧楼道的声控灯前两天就坏了，这会儿门外黑漆漆的。平时就算灯不亮，借着楼道窗外透进来的一点路灯光，他隔着猫眼好歹也能看见对门的灰门板和楼梯铁栏杆。今晚却不一样，猫眼玻璃外边像是糊了什么东西，近处一大片闷沉沉的黑，把外面的光全挡住了。',
    '挡着光的黑影先往上下缓慢分开，像是有什么盖在玻璃上的东西掀开了，随后整块猫眼全被一片惨白填满，惨白里缠着密密麻麻暗红的细血筋，正中一颗缩得很小的黑瞳仁转了半圈，刚好定在门外，隔着镜片朝门里盯过来。',
    '八成是白天贴开锁小广告的，或者楼里调皮小孩恶作剧，拿黑胶带把猫眼粘住了。他没碰门把手，也没去动门锁，只是抬起右手，用指节在猫眼旁的门板上轻敲了两下。林昼站在门里没退，也没去碰门锁，他就这么贴着猫眼，盯着门外那颗惨白充血的眼球。',
  ].join('\n\n')
  const r6Fp = analyzeProseFingerprints(r6Snippet)
  const r6Ev = estimateHumanAuthorship(r6Snippet, { fingerprintReport: r6Fp })
  assert.equal(r6Ev.passed, false)
  assert.ok(r6Fp.metrics.lowFlowWindowCount >= 2)
  assert.ok(r6Fp.hotspots.some(h => h.kind === 'action-colon-filler-monotony'))

  // 即使第 1 轮 WHOLE_POLISH_SCHEMA 调用抛出非用户取消异常，也不静默吞掉退回初稿，自动进入第 2 轮 PROSE_CUT_SCHEMA 修复
  const calls = []
  const signal = new AbortController().signal
  const recovered = await polishManuscriptToHumanTarget({
    manuscript: r6Snippet,
    polishConfig: { minimum: 400, maximum: 2400, targetHumanRatio: 0.8, forcePlainTextPass1: true, useWholePolishSchema: true, signal },
    invokePolish: async (req) => {
      calls.push({ pass: req.pass, schema: req.schema, sys: req.messages[0].content })
      if (req.pass === 1) {
        const err = new Error('ACP tool cancelled')
        err.name = 'CodexCancelledError'
        throw err
      }
      const refClean = fs.existsSync(new URL('../exports/我，拆鬼就变强-第2章-Gemini同步精修实测稿.txt', import.meta.url))
        ? fs.readFileSync(new URL('../exports/我，拆鬼就变强-第2章-Gemini同步精修实测稿.txt', import.meta.url), 'utf8').split('\n\n')[0]
        : '他先把桌上的二十块钱复诊单收了起来，又看了看那张盖好红章的《心理科建议观察单》，这才推门走了出去。'
      return {
        structuredOutput: {
          cuts: [],
          deaiRewrites: [
            { original: r6Snippet.split('\n\n')[0], replacement: '林昼刚把花二十块钱挂来的复诊单放在诊桌上，就先算起这二十块够在旧货街买两斤废铜线了。可这毛病拖了半个月还是没好，放学后天快黑了，他还是先坐公交来了市一院，想干脆问问能不能住院观察。', keep: ['二十块', '复诊单'] },
          ],
        },
      }
    },
  })
  assert.equal(calls.length, 2)
  assert.deepEqual(calls[0].schema, WHOLE_POLISH_SCHEMA)
  assert.match(calls[0].sys, /严禁调用任何工具/)
  assert.ok(calls[1].schema.properties.deaiRewrites)
  assert.equal(recovered.prosePolish.status, 'applied')
})

test('精准拦截 r7 伪口语工序词堆砌、换人光杆“他”指代错乱、独处连续长砖头段与惊悚阅读理解解释腔，并优先走最小有效局部手术精修', async () => {
  const r7Like = [
    '诊室早开了日光灯，窗外天已经暗了。老主任翻着桌上的旧病历，抬头扫了一眼林昼的校服。',
    '“考前压力大，神经发木，好些高三生都这样。回去早点睡，别瞎琢磨。”老主任拿笔在病历上划了一道。',
    '他没急着起身，顺着话头说：“我前夜特意去西郊废屠宰场试过一回，先蹲在铁钩底下看了两部鬼片，心跳都没快一下。”',
    '老主任把笔套合上，放回笔筒，看着他叹了口气。',
    '“我坐了三十年诊，看鬼片还惦记拆吊顶的，你倒真是头一个。这毛病搁我这儿八成看不明白，真得转院查查脑子。”',
    '他身子往前凑了点：“那先办个住院观察，能查出毛病不？”',
    '“能先住进来细查。普通床位一天三百二，检查和三餐都另算，还得先交三千块押金。”',
    '他听见三百二，立马就坐回去了。他在废品站拆一天旧家电也就挣七八十块，住一礼拜他攒半年的房租就得见底。他先把盖着红章的《心理科建议观察单》对折放进校服内袋，又顺手拿起药单走了出去。',
    '从药房出来，林昼顺手把一块五零钱塞回兜里。一盒安神口服液三十八块五。他转过头，长椅上坐着个穿灰布旧褂的干瘦老头，脚边放着掉漆的铁皮工具箱，倒盯着他拎药袋的右手腕。',
    '“你右手腕上缠着一股阴气，这两天是不是往不干净的地方钻了？”老头问。',
    '他低头看了眼手腕，后门偏僻，八成又是卖偏方的，他也就没往跟前凑。老头没再接话，先弯腰打开铁皮工具箱翻了一阵，才摸出个生锈的铜扣递过来：“先拿去吧，我自己打的镇煞铜扣，带在身上好歹能压一压。”话都说到这份上了，他这才接过来先把铜扣放进兜里，他倒也没多想，先去车棚开了锁骑上二手单车就往老小区去了。',
    '林昼把喝空的安神口服液瓶子扔进垃圾桶，抬头看了眼旧挂钟，都十一点半了。药水喝下去快半个钟头，他还是不困。他走回门口，摸出兜里的家门钥匙，这才又想起门边一直少个挂东西的地方。以前图省事，钥匙不是放鞋柜上，就是一直揣兜里，有两回还差点落在学校。外头买个塑料粘钩还得花五六块，便宜货贴墙上也用不了几天。他干脆把生锈的铜扣又摸了出来，背面焊着平底座，贴铁门上正好吃得上劲，拿来挂钥匙倒正好，一分钱也不用多花。',
    '他从抽屉找出透明胶，先拿衣袖把门里猫眼底下的灰擦干净了，再把铜扣平底座贴上去，横竖压了四五道。贴完他又伸手往下拉了拉，粘得挺牢，一点也没动。他这才把家门钥匙挂上铜环，钥匙碰了门板一下就定住了。弄完，他走过去关了客厅的灯，屋里一下就暗了。门早就反锁好了，回屋前，他倒又想起后门那老头说的话。反正就在门边站着，他也往前凑过去，把眼睛贴到了猫眼上。',
    '楼道里的声控灯坏了快半个月，夜里黑归黑，楼梯口那扇旧窗还能透进一点光，平时透过猫眼，对面大门跟栏杆好歹都能看清。可今晚猫眼里头什么都看不见，全都是黑的，像被什么东西整个糊住了，连半点缝都没留。他又往前凑近了点，先还当是门外让人贴了黑胶带。这老楼里皮孩子多，前阵子还有人往邻居锁眼里塞口香糖，八成又是哪个小孩瞎贴的，没准还没粘牢。他没碰门锁，抬手在门板上轻轻敲了两下，想把外头的胶带震松点。',
    '他手才敲完两下，猫眼里那片黑就动了。他本以为胶带要往下掉，可那东西压根没掉，倒像层厚眼皮，慢吞吞往上下分开了。他再一看才发觉不对，贴在镜片外头露出来的，原来是只惨白的眼球，眼白上全是暗红血丝，黑眼仁缩得极小，直直朝门里看了过来。隔着门板，门外又传进来一阵低笑。',
    '“嘿嘿……抓到你了……”',
  ].join('\n\n')

  const fp = analyzeProseFingerprints(r7Like)
  const ev = estimateHumanAuthorship(r7Like, { fingerprintReport: fp })
  const kinds = new Set(fp.hotspots.map(h => h.kind))
  assert.equal(ev.passed, false)
  assert.ok(kinds.has('ambiguous-pronoun-switch'), '应检出换人后光杆“他”起段指代错乱')
  assert.ok(kinds.has('cognitive-reveal-scaffolding'), '应检出“我坐了三十年诊/倒盯着/倒又想起/本以为…再一看才发觉不对…原来是”套壳')
  assert.ok(kinds.has('monotonous-solo-brick'), '应检出独处场连续 150+ 字大砖头流水账')
  assert.ok(kinds.has('procedural-particle-stuffing'), '应检出工序“先”+“倒”+伪口语口头禅过饱和')
})
