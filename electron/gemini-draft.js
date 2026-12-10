import { HUMAN_AUTHORSHIP_TARGET } from './manuscript-checks.js'
import { proseLengthRange } from './prose-polish.js'

export const GEMINI_SCENE_DRAFT_PROFILE = 'gemini-choice-led'

export const GPT_HUMAN_VOICE_EXEMPLAR = [
  '【真人/GPT 原生顺承动作链示范（学习其光杆名词直出、高频“就/才/又/还/再/先/早”串起谓语、极少用“X的Y”静态定语修饰、动作+算账一步推一步，严禁借用示范中的人名或物件）】',
  '许照把那两粒白砂从苗脚里捻出来，搁在板上。小豁里的水还在动，往前走了有一尺，轻轻碰了碰第二丛黄苗垂下来的叶尖。他本来已经张了嘴，那个“起”字又咽了回去。',
  '',
  '“叔，容我再看一股水。”',
  '',
  '周守田稳住杆子。许照把碍事的湿鞋往旁边挪了挪。他还有点舍不得，要是只从板沿上溅过去这么两粒，倒好办，把板侧过来挡一挡，尽够石底下痛痛快快涌一阵了。方才那一声响，听着就比这几日守过的细水有出息。',
  '',
  '“方才我险些就喊起了。”他把鞋脱下来倒水，“真往上起，今晚我得蹲在这里，替这一畦稻子挑砂。”',
  '',
  '【句法生死线对照（❌ 书面多重形容词定语+景物/常识补白 vs ✅ 自然单层日常“的”+“先/又/才/就/还”顺承算账链）】',
  '❌ 禁用（文艺光影+多重书面定语堆叠+替读者解释常识，朱雀必判 0.65+ 疑似 AI）：走廊的白灯照进门缝，把诊桌的一角照得发白。铁皮上要是有灰，胶带贴上去就吃不住钥匙的坠劲。黑块并没有像松开的胶带一样掉下来，紧贴在玻璃上的是一只惨白的大眼球，眼白上全是发紫的粗血丝。',
  '✅ 采用（保留自然的日常“的”字使常用百字 >= 50%，去掉文艺修饰与常识解释，靠动作先后与算账自然带出“先/又/才/就/还/倒”，朱雀 < 0.35 绿标）：诊室窗外的天早就暗了，二十块钱的复诊单还压在老主任手边。他先把门里猫眼底下的灰擦干净了，把底座贴上去，横着拉了两条胶带，又竖着补了两条，拿手往下拉了一下还挺稳当，这才把钥匙挂了上去。门板刚响了两下，外边堵着镜片的黑块自己倒动了，慢吞吞往上下分开，露出一只带着暗红血丝的白眼球，转了半圈正对着他看。',
  '',
  '【双人对手戏避雷对照（❌ 转述梗概 / ❌ 夹心台词刷屏 / ❌ 100% 裸引号连排 vs ✅ 40%–65% 独立对白+顺手动作冒号混排+台词自带口语顺承词）】',
  '❌ 禁用1（间接转述梗概）：他解释说自己稳在倒数第一，盯着片里倒挂的女鬼光琢磨受力问题了。老人摇头说不要钱，他又问了一遍，老人只说不用。',
  '❌ 禁用2（句句“‘前半句，’角色动作，‘后半句’”夹心模板，或连续 5–8 行无归属裸引号刷屏）。',
  '✅ 采用（40%–65% 独立单行对白，连续裸台词 <= 3 行，其余 35%–55% 用顺手小动作+冒号引出，且台词与旁白都充足带上“就/才/又/还/再/先”）：老师傅弯腰打开脚边那只旧工具箱，在扳手和碎铜片里翻了一会儿，才摸出个旧卡扣递过来：“我自己打的，你先拿回去顶一阵吧。”\\n\\n小陈没急着接，反倒往后退了半步：“得多少钱？先说好，超过五块我可不买。”\\n\\n“不要钱，白送你的。”\\n\\n“真一分都不收？也不用我再搭着买别的零件？”\\n\\n老师傅把卡扣又往前送了送：“不用，留我箱子里也是占地方，给你倒正好派上用场。”',
].join('\n')

export const GEMINI_PROSE_DIRECTION = [
  '开场直接从眼前的动作与算盘切入，不集中报精确时刻、机构全称和年龄户口本，严禁写“白灯照进门缝照得发白/日光灯晃着白光”这类文艺景物开场；严守角色原设定与跨场时间词一致（未设定“尖子班”等头衔时严禁自行加封；前场写“傍晚/天暗了”，后场回想时必须写“傍晚/刚才”而不能写成“白天”）。按场次形态分配笔墨：双人当面交涉场靠现场直接对白交锋往前推；独处操作场用自由间接引语写人物眼下的误判、日常类比、开销得失掂量与临时改主意的过程（不加“心想”标签，全章“起先”“谁知道”各不超过 1 处）。',
  '【头号朱雀绿线铁律（每个 ~450 字区段都须落在真人甜点带）：保留自然日常“的”字（常用百字 >= 50%），精简书面多重修饰定语（叙事定语“的”控制在 15‰–25‰），靠算账与连贯动作自然带出“就/才/又/还/再/先”（顺承词控制在 32‰–46‰！）】① 严禁走两个极端：既禁止像翻译腔那样连堆书面形容词定语（如“走廊的白灯把诊桌的一角照得发白/两层发暗的厚皮/惨白的大眼球/发紫的粗血丝/镜片这边的林昼”），也**绝对禁止为了省“的”字删掉正常口语里的单层“的”**（像“便宜的安神药、白纸上的红章、穿旧灰布褂的老头、拦着人算命的、生了锈的铜扣、挺清楚的”必须正常写，严禁缩成“擦净浮灰/惨白眼球”这种半文言省字腔）！② 像真人讲故事那样，靠人物算得失账（如“光一天就得一百二，要是再把三顿饭都加上，住一周就得花掉小两千；拆一台旧空调才挣二十块，怎么算都不划算”）和先后动作（“先打了一张药单，又拿出一张观察单……这才起身出了诊室”）自然带出“就、才、又、还、再、先、倒、好歹、八成、干脆、顺手”，使每个 450 字区段的顺承词自然多于叙事定语“的”（**严禁在通顺对白里硬塞别扭副词，禁写“从来还不为/既不算命还不卖药”，全章“把…给…”不超过 3 处**）！',
  '【对手戏按 GPT 黄金比例自然混排：40%–65% 独立纯对白 + 35%–55% 顺手动作冒号/单说引出（禁转述梗概、禁夹心模板、禁连续 >3 行裸引号）】① 两人在场说话必须写出带引号（“……”）的现场直接对白，绝不压成“解释说自己…/摇头说…/只说不用”间接转述；② 全章对白段中 40%–65% 写成独立单行对白（`“……”`），连续无归属裸引号绝不超过 3 行；其余 35%–55% 由顺手小动作+冒号引出（如`老主任把病历往跟前一拉：“……”`）或句尾接`“……”林昼说。`（夹心台词全章 <= 2 处）；③ 台词要有长短反差（一般 6–22 字，穿插 4–10 字短促追问/干脆应答与 18–32 字完整口语句，多带“就、才、还、又、真、倒、先”和“的、了、呢、吧、啊”，禁“四字+四字”小品金句、禁“××地道：”、禁独立“……”水段）。',
  '【句长与段长都要有大落差！禁两三逗工整拍子、禁单句悬念水段、禁景物渲染与常识补白】① 句式要有真实起伏：穿插 8–15 字无逗号干脆落点短句（如`挂钟早走过十一点半了。`、`铜扣一点也没松。`）与一口气连算带干的 3–5 逗顺承长句（38–65 字），严禁句句写成“两三个分句、二十来字”的工整排比句！② 一二十字超短段只留给独立纯对白（“……”），严禁单列一二十字叙事悬念水段，叙事段在 35–50 字利落动作引语段与 85–130 字观察算账大段间错落交替；③ 严禁写文艺环境/感官套话（禁“晚风吹过来带着潮气/混进人流不见了/嘴里留着药苦味/墙皮返潮起泡/又哑又低的笑声贴着门缝钻进来”），严禁替读者解释物理常识或复读动机（禁“铁皮要是有灰胶带就吃不住劲过两天就得翘”“老头说过别开门他肯定不会这时候开锁”“并没有像…一样反倒像是…”“根本看不到…紧贴在…的是…”），动作演完即止。',
  '【起段主语轮换、具体硬件质感 & 零套话】少用解剖局部当主语拍硬动作链（硬动作词全章 <= 8 处），严禁连续三段以“他…/主角名…”打头，涉及手艺落到具体零件与吃力点（如膨胀螺丝、高压包放电、焊点），旁白贴合口语叫“老头”不用“老人/对方”；全章“里头/外头/上头/前头/后头” <= 4 处，已出场物件直接叫名称不连用“那块/那片/那只/那串”。全章拟声词为 0 处（禁“啪嗒/咔哒”），全面禁用“推了推老花镜/推了推眼镜/一下子就停了/静了下来/敲门声才刚落/指节停在门板前不过几厘米/指节仍停在半空/一眨不眨/死死对望/那不是胶带…那是一只…/沉甸甸的/一寸半寸/往常活人早吓哭了”。章末停在最后一个动作或变化。',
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
