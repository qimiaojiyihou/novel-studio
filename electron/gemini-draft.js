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
  '【双人对手戏避雷对照（❌ 转述梗概 / ❌ 夹心台词刷屏 / ❌ 100% 裸引号剧本连排 vs ✅ GPT 40%–65% 独立对白+动作冒号自然混排）】',
  '❌ 禁用1（间接转述梗概+动机尾句）：他解释说自己稳在倒数第一，盯着片里倒挂的女鬼光琢磨受力问题了。老人摇了摇头说不要钱，他又问了一遍是不是真不要，老人只说不用。他把单子塞进内袋，免得弄丢了白花二十块。',
  '❌ 禁用2（句句“‘前半句，’角色动作，‘后半句’”夹心模板+一二十字单句水段）：“多少钱？”林昼没接，反倒退了半步，“超过五块我不要。”\\n\\n“不用。”老头摆了摆手，“放我这儿也是压箱底的。”\\n\\n他转身关掉了客厅的顶灯。\\n\\n可猫眼里头什么也没照出来。',
  '❌ 禁用3（100% 无归属裸引号连续 5–8 行刷屏+75 字等长叙事块机械交替）：[75字叙事块] → “台词1” → “台词2” → “台词3” → “台词4” → “台词5” → [75字叙事块]（全章零动作引语，形同广播剧台本，朱雀会卡在 0.58 疑似 AI）。',
  '✅ 采用（40%–65% 干净独立单行对白 + 35%–55% 顺手动作冒号引出，连续裸台词 <= 3 行，台词与叙事段均有明显长短落差）：老头弯腰打开脚边的铁皮箱，在锉刀和碎铜片中间翻了一会儿，摸出一块生着暗绿锈的旧铜扣递过来：“我自己打的镇煞铜扣，你拿回去用吧。”\\n\\n林昼往后退了半步，没急着伸手：“多少钱？先说好，超过五块钱我可不要。”\\n\\n“不要钱，白送你的。”\\n\\n“真一分都不收？也不用搭着买别的香火物件？”\\n\\n“不用，留在我箱子里也是积灰，给你倒正好派上用场。”\\n\\n铜扣接在手里还挺压手的，比寻常薄铁片厚实了一大截，背面还焊着一片能贴门的平底座，几个焊点都很实诚，不像是一碰就松的地摊货。林昼翻过来摸了摸，顺手揣进校服外兜里，正想再问老头姓什么，老头已经把铁皮箱合上，拎着往后门外走了。',
].join('\n')

export const GEMINI_PROSE_DIRECTION = [
  '开场直接从眼前的事切入，不集中报精确时刻、机构全称和年龄户口本，严守角色设定与跨场时间词一致（未设定“尖子班/重点班”等头衔时严禁自行加封；前场写“傍晚/天暗了”，后场回想时必须对应“傍晚/刚才”而不能写成“白天”）。按场次形态自然分配对白与心理笔墨：双人或多人当面交涉场（问诊、盘问、讲价、套话、争执）必须靠现场直接对白交锋往前推；独处或操作场自然用自由间接引语写人物眼下的误判、日常类比、开销得失掂量与临时改主意的过程（如“要是拿铁器硬别，门框肯定先变形”），不加“心想/心里想”标签，严禁跨段反复套用“他起先以为……谁知道……”固定句架（全章“起先”“谁知道”各不超过 1 处）。',
  '【对手戏按 GPT 黄金比例自然混排：40%–65% 独立纯对白 + 35%–55% 顺手动作冒号/单说引出（禁转述梗概、禁夹心模板、也禁 100% 裸引号连排刷屏！）】① 凡是两人在场说话，必须写出带引号（“……”）的现场直接对白（绝对禁止压成“他解释说自己…/摇头说…/赶紧改口说…/问对方到底…/如实告诉对方…/老人说不要钱…/他又问了一遍…/只说不用”这类间接引语总结报告）；② 严格遵循 GPT 真人对白混排节奏：全章对白段中 **40%–65%** 写成干净利落的独立单行引号对白（`“……”`），但**连续无归属裸引号绝不超过 3 行**；其余 **35%–55%** 的对白必须由顺手的具体小动作+冒号自然引出（如`老主任把病历往跟前一拉：“……”`、`林昼把药袋换到左手，退了半步：“……”`）或句尾简短接`“……”林昼说。`！绝对禁止两个极端：既禁止全章 90%–100% 全是裸引号像广播剧台本连排刷屏，也禁止套用“`“前半句，”林昼笑了笑/盯着他/老头摆了摆手，“后半句”`”夹心台词模板（全章夹心台词最多不超过 2 处）！台词要有明显长短反差（一般 6–22 字，穿插 4–10 字短促追问/干脆应答与 18–32 字完整口语句，带代词“我/你/他/这/那”和自然语气词“的、了、呢、吧、啊”，禁“四字+四字”小品金句、禁“××地道：”、禁独立“……”/“？？”水段）。',
  '【短行只留给纯对白与短动作引语！叙事段要有 35–48 字快过渡与 80–130 字大段的长短错落，禁 75 字等长豆腐块与单句悬念水段】一二十字的超短行只用于独立纯对白（“……”），绝对禁止把单个过场动作或惊悚悬念单独切成一二十字的单句叙事水段（严禁写出“林昼转身关掉了客厅的顶灯。”“可猫眼里什么也没照出来。”“门板闷闷地响了两声，那片黑动了。”这类网文 AI 分镜注水短行）！同时严禁把所有叙事段都切成 70–85 字的等长三句式豆腐块：对白交锋中穿插 32–50 字的利落动作引语段，观察或算账处展开成 85–130 字的松弛大段（句均 1.6–2.1 个逗号自然顺气）；动作或报数已显出人物算计时演完即止，严禁在句尾补“免得白花二十块/觉得这钱花得有点亏/还能省下买粘钩的钱”等解释尾句。',
  '【起段主语自然轮换、具体零件质感 & 严禁堆砌“-头”与“那+量词”】句内多从人物或眼前物件平实起句，严禁拿“指腹、指甲、右小臂、腕侧、掌心、喉结”等解剖局部当主语连拍硬动作链（硬动作词全章不超过 8 处）；同时严禁连续三个叙事段都以“他…/林昼…”机械起段，要自然穿插物件、声音、光线或环境状态起段（如“铜扣接在手里还挺沉…”“旧楼道的声控灯早坏了…”“铁钥匙挂上铜环碰出一声轻响…”）。涉及手艺观察必须落到具体硬件零件与吃力点（如“两颗膨胀螺丝吃不吃得住劲/高压包放电/焊点实诚”），限知旁白贴合主角口语（叫“老头”不用公文腔“老人/对方/如实告诉”）；全章“里头/外头/上头/前头/后头”严格控制在 4 处以内（正常写“里/外/上/前/后”），已出场物件直接叫“铜扣/观察单/钥匙/黑块”，严禁段段连用“那块/那片/那只/那串/那盏”。',
  '【完整舒展的口语虚词粘合度 & 纯叙事段禁写“说明书式双字压缩句”（纯叙事口语虚词 >= 28%，且“把…给…”全章 <= 3 处！）】对白之外的每一个 50 字以上纯叙事段（尤其是诊室观察、买药、翻工具箱、贴胶带、骑车等动作过场），绝对禁止写成“擦净防盗门内侧猫眼正下方的灰，把底座贴实，横竖拉了四道胶带压紧边沿”“红印泥按出一圈清楚的红章，折成方块放进内袋”这种省掉虚词的书面双字合成词压缩句！必须拆成真人说话式的口语分析句，自然充足地带上“的、了、着、就、才、又、还、也、都、倒、偏、便、把、让、这、那、他、一”（如“他先把门里猫眼底下那点灰擦干净了，把底座贴上去，又横一道竖一道拉出四条胶带，还伸手把四边的胶带都按实了”），使全章及每一段纯叙事的前百常用字占比均达 50% 以上、口语虚词粘合度达 28% 以上（严禁省掉“一”写成“生了层暗绿锈/焊着块底座”；同时避免偷懒连套“把……给……”，全章“把…给…”最多不超过 3 处！）。全章拟声词严格为 0 处（禁用“啪嗒/咔哒/咔嚓/叮当”），全面禁用“推了推眼镜/推了推老花镜/敲键盘的声音一下子就停了/屋里一下子静了下来/敲门声才刚落/话音未落/指节仍停在半空/一眨不眨/死死对望/死死盯着/那不是胶带…那是一只…/沉甸甸的/一寸半寸/往常活人早吓哭了”等套句。章末停在最后一个动作或变化。',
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
