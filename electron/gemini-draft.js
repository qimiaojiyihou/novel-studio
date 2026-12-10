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
  '【双人对手戏避雷对照（❌ 转述梗概或夹心动作分镜腔 vs ✅ 干净独立单行对白+松弛整段叙事）】',
  '❌ 禁用1（间接转述梗概+动机尾句）：他解释说自己稳在倒数第一，盯着片里倒挂的女鬼光琢磨受力问题了。老人摇了摇头说不要钱，他又问了一遍是不是真不要，老人只说不用。他把单子塞进内袋，免得弄丢了白花二十块。',
  '❌ 禁用2（句句“‘前半句，’角色动作，‘后半句’”夹心模板+一二十字单句水段）：“多少钱？”林昼没接，反倒退了半步，“超过五块我不要。”\\n\\n“不用。”老头摆了摆手，“放我这儿也是压箱底的。”\\n\\n林昼这才把那块沉甸甸的铜扣接了过来。\\n\\n他转身关掉了客厅的顶灯。\\n\\n可猫眼里头什么也没照出来。',
  '✅ 采用（半数以上干净独立单行对白+动作算盘融成 60–115 字松弛整段+起段主语自然变化）：“多少钱？先说好，超过五块钱我就不要了。”\\n\\n“不要钱，白送你的。”\\n\\n“真一分都不收？也不用我搭着买别的香火物件？”\\n\\n“不用，放我这儿也是压箱底的，给你倒正好用得上。”\\n\\n铜扣接在手里还挺压手，背面焊着一片能贴门的平底座，焊点挺实诚，不像是薄铁皮冲出来的地摊货。林昼顺手把它塞进校服外兜，拎着药盒还想再问一句，老头已经合上铁皮箱子站起身往后门走了。',
].join('\n')

export const GEMINI_PROSE_DIRECTION = [
  '开场直接从眼前的事切入，不集中报精确时刻、机构全称和年龄户口本。按场次形态自然分配对白与心理笔墨：双人或多人当面交涉场（问诊、盘问、讲价、套话、争执）必须靠现场直接对白交锋往前推；独处或操作场自然用自由间接引语写人物眼下的误判、日常类比、开销得失掂量与临时改主意的过程（如“要是拿铁器硬别，门框肯定先变形”），不加“心想/心里想”标签，严禁跨段反复套用“他起先以为……谁知道……”固定句架（全章“起先”“谁知道”各不超过 1 处）。',
  '【对手戏必须直接引号交锋，且半数以上为干净独立单行对白（严禁转述梗概，也严禁“夹心动作台词”刷屏！）】① 凡是两人在场说话，必须写出带引号（“……”）的现场直接对白（绝对禁止压成“他解释说自己…/摇头说…/赶紧改口说…/问对方到底…/如实告诉对方…/老人说不要钱…/他又问了一遍…/只说不用”这类间接引语总结报告）；② 一旦两人进入来回问答，55%–75% 的对白段必须直接写成干净利落的独立单行引号对白（“……”），不带任何“他说/林昼问”或舞台小动作！绝对禁止连续套用“`“前半句，”林昼笑了笑/盯着他/退了半步/老头摆了摆手，“后半句”`”这种大模型夹心台词模板（全章夹心台词最多不超过 2–3 处）！角色开口说带代词（“我/你/他/这/那”）和自然语气词（“的、了、呢、吧、啊、嘛、么”）的完整日常口语句（一般 6–22 字，严禁“四字+四字”小品压缩金句，禁“××地道：”、禁冒号前态度说明书、禁独立“……”/“？？”水段）。',
  '【短行只留给纯对白！叙事段融成 55–125 字松弛整段，禁单句悬念水段与段尾动机解释】短段落（30 字以内）只用于独立纯对白（“……”），绝对禁止把单个过场动作或惊悚悬念单独切成一二十字的单句叙事水段（严禁写出“林昼转身关掉了客厅的顶灯。”“可猫眼里什么也没照出来。”“门板闷闷地响了两声，那片黑动了。”“老头没接这话，合上箱子站了起来。”这类网文 AI 分镜注水短行）！所有叙事段都要像 GPT 样本一样，把动作、物件细节与眼下算盘顺着逗号融成 55–125 字的松弛整段（句均 1.6–2.1 个逗号自然顺气，同时避免句数完全一致的三句式豆腐块）；动作或报数已显出人物算计时演完即止，严禁在句尾补“免得白花二十块/觉得这钱花得有点亏/还能省下买粘钩的钱”等解释尾句。',
  '【起段主语自然轮换、具体零件质感 & 严禁堆砌“-头”与“那+量词”】句内多从人物或眼前物件平实起句，严禁拿“指腹、指甲、右小臂、腕侧、掌心、喉结”等解剖局部当主语连拍硬动作链（硬动作词全章不超过 8 处）；同时严禁连续三个叙事段都以“他…/林昼…”机械起段，要自然穿插物件、声音、光线或环境状态起段（如“铜扣接在手里还挺沉…”“旧楼道的声控灯早坏了…”“铁钥匙挂上铜环碰出一声轻响…”）。涉及手艺观察必须落到具体硬件零件与吃力点（如“两颗膨胀螺丝吃不吃得住劲/高压包放电/焊点实诚”），限知旁白贴合主角口语（叫“老头”不用公文腔“老人/对方/如实告诉”）；全章“里头/外头/上头/前头/后头”严格控制在 4 处以内（正常写“里/外/上/前/后”），已出场物件直接叫“铜扣/观察单/钥匙/黑块”，严禁段段连用“那块/那片/那只/那串/那盏”。',
  '【完整舒展的口语虚词粘合度 & 纯叙事段禁写“说明书式双字压缩句”（纯叙事口语虚词 >= 27%！）】对白之外的每一个 50 字以上纯叙事段（尤其是盖章、买药、拿工具、贴胶带、骑车等动作过场），绝对禁止写成“擦净防盗门内侧猫眼正下方的灰，把底座贴实，横竖拉了四道胶带压紧边沿”“红印泥按出一圈清楚的红章，折成方块放进内袋”这种省掉虚词的书面双字合成词压缩句（这会把单段口语虚词压到 18% 以下，导致朱雀卡在 0.55）！必须拆成真人说话式的口语分析句，自然充足地带上“的、了、着、就、才、又、还、也、都、倒、偏、便、把、给、让、这、那、他、一”（如“他先把门里猫眼底下那点灰擦干净了，把底座贴上去，又横一道竖一道拉出四条胶带，还伸手把胶带边给按实了”），使全章及纯叙事段前百常用字占比均达 50% 以上、口语虚词粘合度达 28% 以上（严禁省掉“一”写成“生了层暗绿锈/焊着块底座”）。全章拟声词严格为 0 处（禁用“啪嗒/咔哒/咔嚓/叮当”），全面禁用“推了推眼镜/推了推老花镜/敲键盘的声音一下子就停了/屋里一下子静了下来/敲门声才刚落/话音未落/指节仍停在半空/一眨不眨/死死对望/死死盯着/那不是胶带…那是一只…/沉甸甸的/一寸半寸/往常活人早吓哭了”等套句。章末停在最后一个动作或变化。',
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
