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
].join('\n')

export const GEMINI_PROSE_DIRECTION = [
  '把篇幅主要用在人物眼下的误判、日常类比、开销得失掂量与临时改主意的过程上（占七成笔墨）；心理盘算直接用自由间接引语顺着叙述（如“要是拿铁器硬别，门框肯定先变形”），不加“心想/心里想”标签，且绝对禁止跨段反复套用“他起先以为……谁知道……”固定句架（全章“起先”“谁知道”各不超过 1 处）。开场直接从眼前的事切入，不集中报精确时刻、机构全称和年龄户口本。',
  '【人物主语起句与动作平实概述（严禁“身体解剖特写+硬动作链”镜头腔！）】六成以上的句子必须从“他 / 林昼 / 那东西 / 起先 / 原来 / 等他……”等人物主语或时间视角起句，绝对禁止频繁拿“脚后跟、右小臂、左手拇指、食指、指腹、指甲、腕侧、掌心、喉结、齿边、门缝里、箱盖”等身体细分部位或物件零件当主语连拍特写！肢体接触做平实概述，多用百字高频日常动词（“拿、放、看、摸、碰、拉、贴、收、站、退、走、想、说、算、等”），严控“拧、摁、扯、拽、抠、撬、拍、砸、撞、撕、绷、捆、缠、勒、刮、咬、嚼、碾、挤、塞、灌、浇、蹿、钻、坠、陷”等硬动作词（全章不超过 10 处），全身只提“手、手腕、脚”，不拆解到指腹、指甲、小臂、喉结。',
  '【完整舒展的口语虚词粘合度（严禁省字缩略伪精炼！）】像真人平时说话讲故事一样，自然充足地使用“的、了、着、就、才、又、还、也、都、倒、偏、便、把、给、让、这、那、他、我、你、一”（全章前百高频常用字占比须达 46% 以上，口语虚词粘合度达 25% 以上，“的”和“了”均保持正常的每千字 23–32 个密度，切勿刻意删“的”字！）；绝对禁止吃掉数词“一”写出“干出层白霜、漫开股凉气、晃开条缝、冒出把嗓音、拆副骨架”这类省字网文腔，一律写完整“一层、一股、一条、一把”或平实白话。',
  '【完整口语对白与适度段落错落（全章约 32–42 段）】角色开口必须说带代词（“我/你/他/这/那”）和自然语气词（“的、了、呢、吧、啊、嘛、么”）的完整日常口语句（一般 6–22 字，自然说完整，严禁写成“手下留情，拆我亏本”“胶带粘牙”这类“四字+四字”相声小品式压缩电报金句）！正常使用“林昼说，‘……’”“他问：‘……’”或简单动作带出对白（允许正常冒号与“说/问”，仅禁“××地道：”和“满口嫌弃：/盘算着：”这类冒号前态度说明书）；全章控制在 32–42 段左右，保留 6–10 处独立单行对白与 85–145 字连着念头盘算的大段自然交替，严禁刷屏一问一答碎短行和独立“……”/“？？”水段。',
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
