import { HUMAN_AUTHORSHIP_TARGET } from './manuscript-checks.js'
import { proseLengthRange } from './prose-polish.js'

export const GEMINI_SCENE_DRAFT_PROFILE = 'gemini-choice-led'

export const GPT_HUMAN_VOICE_EXEMPLAR = [
  '【真人/GPT 原生高粘合口语叙事示范（学习其“他”主语起句、充足的“的/了/就/才/又/还/把/一”日常虚词、动作概述+心里掂量得失，严禁借用示范中的人名、灵石或农田物件）】',
  '许照把那两粒白砂从苗脚里捻出来，搁在板上。小豁里的水还在动，往前走了有一尺，轻轻碰了碰第二丛黄苗垂下来的叶尖。他本来已经张了嘴，那个“起”字又咽了回去。',
  '',
  '“叔，容我再看一股水。”',
  '',
  '周守田稳住杆子。许照把碍事的湿鞋往旁边挪了挪。他还有点舍不得，要是只从板沿上溅过去这么两粒，倒好办，把板侧过来挡一挡，尽够石底下痛痛快快涌一阵了。方才那一声响，听着就比这几日守过的细水有出息。',
  '',
  '“方才我险些就喊起了。”他把鞋脱下来倒水，“真往上起，今晚我得蹲在这里，替这一畦稻子挑砂。”',
  '',
  '【冲突场面避雷对照（❌ 大模型解剖特写硬动作腔 vs ✅ GPT 人物主语日常口语流）】',
  '❌ 禁用（局部特写+硬动作堆砌+吃掉“一/的”）：指腹刚顶上铁边，右小臂便被压得矮下小半截，铁棱贴着破皮直往肉里陷。食指指甲在腕侧刮了个空，漫开股凉气。“手下留情，拆我亏本！”',
  '✅ 采用（人物主语+自由间接引语盘算+完整虚词与口语台词）：他刚站稳，手就被那只箱子带得往下一沉，重得跟平时拎台旧电机差不多。底下八成是勾住了刚擦破的那点皮，要是黑灯瞎火硬扯坏了，大半夜还得上医院花两百块钱缝针。他腾出另一只手刚碰上去，箱子底下那条边自己倒先软了，顺着腕子就往里头走。“大哥，有话好商量，”他说，“你就算把我拆了，这一身骨头也卖不上几个钱啊。”',
  '',
  '【双人对手戏避雷对照（❌ 间接引语转述梗概+三句式动机尾句 vs ✅ 现场直接对白交锋+具体零件+演完即止）】',
  '❌ 禁用（大纲转述腔+空泛词+补解释尾句）：他解释说自己稳在倒数第一，盯着片里倒挂的女鬼光琢磨它的受力问题了。老人摇了摇头，说这铜扣不要钱。他又问了一遍是不是真的一分钱都不要，老人只说不用。他把单子塞进内袋，免得弄丢了白花这二十块钱。',
  '✅ 采用（直接引号来回交锋+具体零件+利落短段不补解释）：“模考？我常年稳在年级倒数第一，没为分数发过愁。”\n\n他抬手比了一下房梁的高度：“前夜我去废屠宰场看凶宅片，吊死鬼从天花板倒挂下来那段，我光算顶上那两颗膨胀螺丝吃不吃得住劲了。”\n\n老头摆了摆手：“白送你的，不要钱。”\n\n“真一分都不收？也不用搭着买别的香火物件？”\n\n“不用。”\n\n林昼把盖了红章的单子叠好，顺手塞进校服内袋里。',
].join('\n')

export const GEMINI_PROSE_DIRECTION = [
  '开场直接从眼前的事切入，不集中报精确时刻、机构全称和年龄户口本。按场次形态自然分配对白与心理笔墨：双人或多人当面交涉场（问诊、盘问、讲价、套话、争执）必须靠现场直接对白交锋与手上反应往前推；独处或操作场再自然用自由间接引语写人物眼下的误判、日常类比、开销得失掂量与临时改主意的过程（如“要是拿铁器硬别，门框肯定先变形”），不加“心想/心里想”标签，且绝对禁止跨段反复套用“他起先以为……谁知道……”固定句架（全章“起先”“谁知道”各不超过 1 处）。',
  '【对手戏必须直接引号交锋，严禁间接引语转述梗概！】凡是两人在场说话，必须直接写出带引号（“……”）的现场来回台词（对话密集章全章 40–65 段、20–40 句直接引语完全正常）！绝对禁止把角色当场说的话压平成“他解释说自己……/摇头说那倒不至于……/赶紧改口说……/问对方到底……/如实告诉对方……/老人摇了摇头说不要钱……/他又问了一遍是不是……/老人只说不用”这类间接引语总结报告！角色开口必须说带代词（“我/你/他/这/那”）和自然语气词（“的、了、呢、吧、啊、嘛、么”）的完整日常口语句（一般 6–22 字，自然说完整，严禁写成“手下留情，拆我亏本”“胶带粘牙”这类“四字+四字”小品式压缩金句）；正常使用“他说/他问：”或顺手动作带出对白（仅禁“××地道：”和“满口嫌弃：/盘算着：”这类冒号前态度说明书，禁独立“……”/“？？”水段）。',
  '【打碎“三句式叙事豆腐块” & 演完即止禁补动机尾句（E03）】叙事段句数与长度必须大幅错落：穿插 1 句话（10–25 字）的利落单句动作/反应段、2 句快接段与 4–5 句（85–145 字）松弛叙事段，严禁连续写出“一句动作+一句观察+一句心理总结”的三句式等长豆腐块！当动作、报数或接话本身已经显出人物的算计（如听见一天三百把表推回去、叠好单子塞内袋、铜扣贴门挂钥匙），演完即止，绝对禁止在句尾多补“免得弄丢了白花这二十块钱/他觉得这钱花得实在有点亏/还能省下买粘钩的钱/他可没打算再挨一回宰”这类重复解释动机的尾句。',
  '【人物主语起句、具体手艺零件质感 & 贴身口语称谓】六成以上的句子必须从“他 / 林昼 / 那东西 / 等他……”等人物主语起句，绝对禁止拿“脚后跟、右小臂、拇指、食指、指腹、指甲、腕侧、掌心、喉结”等身体细分部位当主语连拍特写！肢体接触做平实概述，多用百字高频日常动词（“拿、放、看、摸、碰、拉、贴、收、站、退、走、想、说、算、等”），严控“拧、摁、扯、拽、抠、撬、拍、砸、撞、撕、绷、捆、缠、勒、刮、咬、嚼、灌、浇、蹿、钻、坠、陷”等硬动作词（全章不超过 10 处）；但涉及职业手艺或器物观察时必须落到具体硬件零件与吃力点（如“两颗膨胀螺丝吃不吃得住劲/老电视高压包没放电抽人/车闸线起毛”），禁用“琢磨受力问题/情绪钝一点/一点波澜都没有/做得很粗糙”等空泛词；限知旁白称谓必须贴合主角日常口语（如街头少年心里直接叫“老头/这老头”，禁用作文公文腔“老人/对方/如实告诉对方/打量了对方”）。',
  '【完整舒展的口语虚词粘合度（严禁省字缩略伪精炼！）】像真人平时说话讲故事一样，自然充足地使用“的、了、着、就、才、又、还、也、都、倒、偏、便、把、给、让、里头、外头、上头、底下、这会儿、这、那、他、我、你、一”（全章前百高频常用字占比须达 48% 以上，口语虚词粘合度达 27% 以上，“的”和“了”均保持正常的每千字 23–32 个密度，切勿刻意删“的”字！）；绝对禁止吃掉数词“一”写出“干出层白霜、漫开股凉气、晃开条缝、冒出把嗓音、拆副骨架”这类省字网文腔，一律写完整“一层、一股、一条、一把”或平实白话。',
  '【反网文熟语与反派复盘套话】禁用“下一秒/紧接着/话音未落/死一般的寂静/大脑宕机/嘴角微抽/虎口发麻/双膝发软/金属利齿/腥凉黑气/化作一股…黑流/随之/终究/顿止/急撤”；切旁人或诡异视角时，严禁写“往常活人早吓哭了，还真没见过…”的对比套话、严禁把主角刚做过的动作重新列一遍清单、严禁写“这么一个不怕死又满肚子坏水的人”的大纲式人设总结（只写当下看见的一个反常细节即接动作）；避免全章重复“黑漆漆的”同一种后置颜色短语。全章拟声词不超过 1 处，不用“像…一样/就像一条…”明喻。章末停在最后一个动作或变化。',
  GPT_HUMAN_VOICE_EXEMPLAR,
].join('\n')

export function isGeminiWritingModel({ provider = '', model = '' } = {}) {
  const cleanProvider = String(provider || '').trim().toLowerCase()
  const cleanModel = String(model || '').trim()
  if (cleanProvider === 'antigravity' || cleanProvider === 'gemini') {
    // Antigravity defaults to Gemini when model is left blank ("模型默认"); explicit non-Gemini IDs (e.g. claude-*) opt out.
    return !cleanModel || /^gemini(?:[-_\s.]|$)/i.test(cleanModel)
  }
  return /^gemini(?:[-_\s.]|$)/i.test(cleanModel)
}

export function geminiDraftProfile({ task, intent = '', sourceMode, provider, model, revision, sceneCount = 0, lengthRange, instruction } = {}) {
  const isDraftMode = sourceMode === 'plan' || intent === 'draft'
  if (task !== 'chapter' || !isDraftMode || !['antigravity', 'gemini'].includes(provider)
      || !isGeminiWritingModel({ provider, model }) || revision || sceneCount > 8) return null

  const authorLength = proseLengthRange(instruction)
  const authorTarget = authorLength.maximum && Math.round((authorLength.minimum + authorLength.maximum) / 2)
  if ((authorTarget || lengthRange?.target || 0) > 8000) return null
  const configured = lengthRange?.target || 0
  return {
    excludeCurrentChapterStyleSamples: true,
    sceneDraftProfile: GEMINI_SCENE_DRAFT_PROFILE,
    proseDirection: GEMINI_PROSE_DIRECTION,
    lengthRange: authorTarget ? {
      ...authorLength,
      target: configured >= authorLength.minimum && configured <= authorLength.maximum ? configured : authorTarget,
    } : lengthRange,
  }
}

export function geminiProsePolishConfig({
  task,
  provider,
  model,
  patchSource,
  conversationMode,
  chapter,
  instruction = '',
  lengthRange,
  targetHumanRatio = HUMAN_AUTHORSHIP_TARGET,
} = {}) {
  if (task !== 'chapter' || patchSource || conversationMode === 'discuss') return null
  if (!isGeminiWritingModel({ provider, model })) return null
  const authorLength = proseLengthRange(instruction, lengthRange)
  const minimum = authorLength.minimum || lengthRange?.minimum || 0
  const maximum = authorLength.maximum || lengthRange?.maximum || 0
  if (maximum > 12000) return null
  return {
    ending: chapter?.card?.ending || chapter?.scenePlan?.scenes?.at(-1)?.exitState || '',
    instruction,
    minimum,
    maximum,
    targetHumanRatio,
    protectedText: chapter?.card?.boundaryMode === 'exact' && chapter?.card?.ending ? [chapter.card.ending] : [],
  }
}
