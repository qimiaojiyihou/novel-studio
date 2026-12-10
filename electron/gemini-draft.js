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
  '开场直接从眼前的动作与算盘切入，不集中报精确时刻、机构全称和年龄户口本，严禁写“白灯照进门缝照得发白/日光灯晃着白光”这类文艺景物开场；严守角色原设定与跨场/相邻问答时间词一致（未设定“尖子班”等头衔时严禁自行加封；前场定为“傍晚”后场不写“白天”，同一件事严禁一问“昨儿夜里”一答“前夜”）。按场次形态分配笔墨：双人当面交涉场靠现场短促直接对白交锋往前推；独处操作场用自由间接引语写人物眼下的误判、日常手艺类比、开销得失掂量与临时改主意的过程（不加“心想”标签，全章“起先”“谁知道”“怎么算都”各不超过 1 处，严禁跨场复读同一句算账口头禅！）。',
  '【头号朱雀绿线铁律（每个 ~450 字区段都须落在真人甜点带）：日常“的/得”与“他”字自然顺承（常用百字 >= 50%，第三人称“他” 12‰–22‰），清零书面方位/公文词，靠算账与连贯动作自然带出“就/才/又/还/再/先”（顺承词 32‰–46‰、叙事定语“的” 15‰–25‰）】① **清零书面方位与公文词**：严禁写“外侧/内侧/正下方/右下角/对准位置/轮廓/对视着/临近高考/常规检查/提起了防备/紧跟着/判断彻底落了空/仍牢牢/稳稳扣在”，一律用平实白话（“门外/门里/猫眼底下/纸角上/贴上去/粘得挺牢/盯着看/快高考了/普通检查/留了个心眼”）及动词后“V+得+…”补语（印得挺清楚/接得挺实/粘得挺牢）；② **自然使用“他”顺承动作**：视角人物点名出场后，连续动作与盘算正常用“他”衔接，既不要段段直呼全名，也绝不要删光“他”写成“钥匙顺手挂上铜环”这类死物自发说明书；③ **保留正常口语单层“的”**（像“便宜的安神药/白纸上的红章/穿旧灰布褂的老头/白送你的”必须自然写，严禁省字缩成半文言），只删多重书面长定语，不硬塞别扭副词（全章“把…给…” <= 3 处）！',
  '【对手戏按 GPT 黄金比例自然混排：40%–65% 独立纯对白 + 35%–55% 顺手动作冒号/单说引出（禁转述梗概、禁 >42 字演讲独白、禁连续 >3 行裸引号）】① 两人在场说话必须写出带引号（“……”）的现场直接对白，绝不压成间接转述；② 台词要有长短反差（一般 6–22 字，单轮不超过 38 字），角色要说一串手艺观察或开销细节时，必须让对手插一句短问或用半拍动作打断，严禁一口气背 60–80 字长篇演讲；全章对白段中 40%–65% 写成独立单行对白（连续裸引号 <= 3 行），其余 35%–55% 由顺手小动作+冒号引出或句尾接`“……”X说。`（夹心台词全章 <= 2 处）；③ 若场景计划要求切半拍医生或旁人反应（如呼应章名的冷吐槽），须严格基于当下可见可听的言行写出 1–2 句干净反差，禁写“往常活人早吓哭了”网文套话。',
  '【句长与段长拉开落差，严护伏笔反差与利落章末（E03/E04）】① 穿插 8–15 字干脆落点短句与 38–65 字连算带干的顺承长句，一二十字超短段只留给独立纯对白，叙事段在 35–50 字利落动作引语段与 85–130 字观察算账大段间错落交替；② **严禁提前剧透后场偶发用法**：后场主角临时起意拿道具充当日常用品（如拿镇煞物当挂钩）的喜剧反差，前场赠物者绝不提前说“拿去贴门里用”；③ **包袱与章末落点即止**：彻底禁写“晚风带着潮气/混进人流/药苦味/墙皮返潮”等文艺套话，禁写“先前以为是X的判断彻底落了空”式事后解释，更禁在章末逐件清点“防盗门仍关着、门栓稳稳扣着、某物仍牢牢粘在铁皮上”静态道具清单（前文已贴好锁好的状态无需重复确认）。',
  '【具体硬件质感 & 零套话】涉及手艺落到具体零件与吃力点（如膨胀螺丝、高压包放电、焊口），旁白贴合口语叫“老头”不用“老人/对方”；全章“里头/外头/上头/前头/后头” <= 4 处，已出场物件直接叫名称不连用“那块/那片/那只/那串”。全章拟声词为 0 处（禁“啪嗒/咔哒”），全面禁用“推了推老花镜/推了推眼镜/一下子就停了/静了下来/敲门声才刚落/指节仍停在半空/一眨不眨/死死对望/那不是胶带…那是一只…/沉甸甸的/一寸半寸”。',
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
    forcePlainTextPass1: Boolean(chapter?.scenePlan?.scenes?.length > 1),
    protectedText: chapter?.card?.boundaryMode === 'exact' && chapter?.card?.ending ? [chapter.card.ending] : [],
  }
}
