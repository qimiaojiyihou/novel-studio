import { HUMAN_AUTHORSHIP_TARGET } from './manuscript-checks.js'
import { proseLengthRange } from './prose-polish.js'

export const GEMINI_SCENE_DRAFT_PROFILE = 'gemini-choice-led'

export const GPT_HUMAN_VOICE_EXEMPLAR = [
  '【真人/GPT 原生顺承动作链示范（学习其自然用“他”顺承连续动作、保留日常单层“的”、高频“就/才/又/还/再/先/早”串起谓语、动作与盘算一步推一步，严禁借用示范中的人名或物件）】',
  '许照把那两粒白砂从苗脚里捻出来，搁在板上。小豁里的水还在动，往前走了有一尺，轻轻碰了碰第二丛黄苗垂下来的叶尖。他本来已经张了嘴，那个“起”字又咽了回去。',
  '',
  '“叔，容我再看一股水。”',
  '',
  '周守田稳住杆子。许照把碍事的湿鞋往旁边挪了挪。他还有点舍不得，要是只从板沿上溅过去这么两粒，倒好办，把板侧过来挡一挡，尽够石底下痛痛快快涌一阵了。方才那一声响，听着就比这几日守过的细水有出息。',
  '',
  '“方才我险些就喊起了。”他把鞋脱下来倒水，“真往上起，今晚我得蹲在这里，替这一畦稻子挑砂。”',
  '',
  '【现代白话生死线对照（❌ 书面方位/说明书腔+事后解释总结 vs ✅ 自然“他”字顺承+日常白话“的/得”+干脆收尾）】',
  '❌ 禁用（书面方位词+无“他”说明书腔+事后解释与静态道具清点，朱雀必判 0.58+ 疑似 AI）：小陈擦净卷帘门内侧正下方的浮灰，对准位置将卡扣牢牢粘在铁皮上。挂锁顺手挂上了卡环。先前以为是卡簧松脱的判断彻底落了空，卷帘门仍关着，插销稳稳扣在槽里，卡扣仍牢牢粘在铁皮上。',
  '✅ 采用（保留自然的“他”与日常“的/得”使常用百字 >= 50%，零书面方位词，靠动作先后自然带出“先/又/才/就/还”，包袱落点即止，朱雀 < 0.35 绿标）：小陈先拿抹布把卷帘门底下那点灰擦干净了，把卡扣贴上去按了两下，又往下拽了拽，粘得还挺牢，他这才把挂锁挂了上去。门板外边那声响压根不是卡簧松了，他站在门里没动，手还搭在铁皮门板上，也没去碰底下的插销。',
  '',
  '【双人对手戏避雷对照（❌ 转述梗概 / ❌ 60+字独白演讲 / ❌ 100%裸引号刷屏 vs ✅ 40%–65%独立短对白+顺手动作冒号混排）】',
  '❌ 禁用1（间接转述梗概或单段 60–80 字长篇演讲）：他解释说自己稳在倒数第一，盯着片里倒挂的女鬼光琢磨受力问题了。老人摇头说不要钱，他又问了一遍，老人只说不用。',
  '❌ 禁用2（句句“‘前半句，’角色动作，‘后半句’”夹心模板，或连续 5–8 行无归属裸引号刷屏）。',
  '✅ 采用（单轮台词 4–36 字，长话让对方插问打断；40%–65% 独立单行对白，连续裸台词 <= 3 行，其余 35%–55% 用顺手小动作+冒号引出）：老师傅弯腰打开脚边那只旧工具箱，在扳手和碎铜片里翻了一会儿，才摸出个旧卡扣递过来：“我自己打的，你先拿回去顶一阵吧。”\\n\\n小陈没急着接，反倒往后退了半步：“得多少钱？先说好，超过五块我可不买。”\\n\\n“不要钱，白送你的。”\\n\\n“真一分都不收？也不用我再搭着买别的零件？”\\n\\n老师傅把卡扣又往前送了送：“不用，留我箱子里也是占地方，给你倒正好派上用场。”',
].join('\n')

export const GEMINI_PROSE_DIRECTION = [
  '开场直接落在一个眼前正在发生的具体场面或话头上，既不集中报精确时刻与机构全称，也不在第一段硬塞三四件前情背景交差，严禁配角/医生一开口就连珠炮报户口（禁写“某校高三的，十八了？快高考了，晚上睡不着？”这种四连问清单！）；严守角色原设定与前后场时间指代一致（未设“尖子班”不私加头衔，前场写“傍晚”后场不写“白天”，同一件事不一问“昨儿夜里”一答“前夜”，传统手艺人打的老铜件只写焊平底座、不编造“自带发黄背胶”等现代双面胶）。双人当面交涉场靠有呼吸感、带人物性格的现场直接对白推进；独处操作场用自由间接引语写眼下的误判、手艺类比、开销掂量与临时改主意的过程（不加“心想”标签，“怎么算都”全章不超过 1 处）。',
  '【头号质量与朱雀绿线共进铁律（每个 ~450 字区段都须松弛饱满）：口语虚词粘合度 >= 27%、常用百字 >= 50%、顺承词 34‰–46‰、第三人称“他” 14‰–22‰，清零书面生硬词】① **话要说得松弛顺气，严禁省字紧绷腔与台词书面词**：日常台词与旁白必须保有充足的真人说话虚词（的、了、着、呢、吧、啊、就、才、又、还、也、都、倒、那、这、他、把、在、是、有、去、来），严禁在口语里写“我独自去…/心跳就没加快/底座纹丝不动/缓慢分开/随后/拿取顺手/密密麻麻/外侧/内侧/正下方/右下角/对准位置/轮廓/对视着/临近/常规检查/提起了防备/紧跟着/仍牢牢/稳稳扣在”，一律说活人日常白话（“我一个人去了趟…/心跳都没快一下/就不瘆得慌/底座贴得挺牢，一点都没往下滑/慢吞吞往上下分开/门外/门里/猫眼底下”）；② **自然用“他”顺承连续动作**：主角出场后连续动作正常用“他”衔接，不段段重复全名，也不写成“钥匙顺手挂上铜环”无主语说明书；③ **保留自然口语单层“的”与“V+得+…”补语**（叙事定语“的” 15‰–25‰），只删多重书面长定语，不硬塞别扭副词（全章“把…给…” <= 3 处）。',
  '【鲜活对手戏：拒绝干瘪电报审讯问答，拒绝“往椅背上一靠：”动作填空刷屏！】① 两人在场必须写引号直接对白，绝不压成间接转述；② **台词要有真实人味与长短呼吸**（一般 6–22 字短接话与 25–52 字顺畅口语叙述交替，禁 >62 字背说明书独白，也严禁句句切成十来字干巴巴的审讯快问快答！像“不是累的，大夫，我沾了枕头就能睡着……”“躲啊，我又不傻，上礼拜拆老电视高压包没放干净电，碰上去能把人抽翻，我还是先放完电才动手的”这样把包袱和手艺顺着口气说活）；③ **严禁高频“动作+冒号”填空**（全章`：“`控制在 <= 6‰！55%–72% 对白直接独立成行，连续裸引号 <= 3 行，其余用简短`“……”林昼说。`或确有实质推进的叙事句衔接，彻底禁掉每两句就塞一个“往椅背上一靠：/把钢笔往本上一搁：/在纸上点了两下：”舞台填空动作）；④ 若场景计划含医生或旁人懵逼反应（如呼应章名的冷吐槽），基于可见可听言行自然带出 1 句干脆反差。',
  '【句段错落有致，严护伏笔反差与利落章末（E03/E04）】① 穿插 8–15 字干脆短句与 38–65 字连算带干的顺承长句，一二十字短段只留给独立纯对白；② **严禁提前剧透后场偶发用法**：后场主角临时起意拿道具当日常用品（如拿镇煞物当钥匙钩）的反差，前场赠物者绝不提前说“拿去贴门里”；③ **包袱与章末落点即止**：禁写“晚风潮气/药苦味/墙皮返潮”文艺套话，禁写“先前以为是X的判断彻底落了空”事后解释与章末静态道具清点。',
  '【具体硬件质感 & 零套话】涉及手艺落到具体零件与吃力点（膨胀螺丝、高压包放电、焊口），旁白叫“老头”不用“老人/对方”；全章拟声词 0 处（禁“啪嗒/咔哒”），全面禁用“推了推老花镜/推了推眼镜/一下子就停了/敲门声才刚落/指节仍停在半空/一眨不眨/死死对望/静静地盯着/他在心里想/那不是胶带…那是一只…/沉甸甸的”。',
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
  const isAcpProvider = ['antigravity', 'codex', 'claude', 'grok', 'qoder'].includes(String(provider || '').trim().toLowerCase())
  return {
    ending: chapter?.card?.ending || chapter?.scenePlan?.scenes?.at(-1)?.exitState || '',
    instruction,
    minimum,
    maximum,
    targetHumanRatio,
    forcePlainTextPass1: Boolean(chapter?.scenePlan?.scenes?.length > 1),
    useWholePolishSchema: isAcpProvider,
    protectedText: chapter?.card?.boundaryMode === 'exact' && chapter?.card?.ending ? [chapter.card.ending] : [],
  }
}
