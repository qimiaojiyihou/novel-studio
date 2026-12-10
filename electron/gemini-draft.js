import { HUMAN_AUTHORSHIP_TARGET } from './manuscript-checks.js'
import { proseLengthRange } from './prose-polish.js'

export const GEMINI_SCENE_DRAFT_PROFILE = 'gemini-choice-led'

export const GPT_HUMAN_VOICE_EXEMPLAR = [
  '【真人作家白描锚点（仅学习其换人点名、同人承前省主语、普通动词+趋向补语的自然呼吸感，严禁借用示范人名或农田/电表物件）】',
  '许照把那两粒白砂从苗脚里捻出来，搁在板上。小豁里的水还在动，往前走了有一尺，轻轻碰了碰第二丛黄苗垂下来的叶尖。他本来已经张了嘴，那个“起”字又咽了回去。',
  '',
  '“叔，容我再看一股水。”',
  '',
  '周守田稳住杆子。许照把碍事的湿鞋往旁边挪了挪。他还有点舍不得，要是只从板沿上溅过去这么两粒，倒好办，把板侧过来挡一挡，尽够石底下痛痛快快涌一阵了。方才那一声响，听着就比这几日守过的细水有出息。',
  '',
  '【现代白话三向避雷对照（同时禁绝“书面说明书腔”与“伪口语补丁流水账腔”）】',
  '❌ 禁用1（书面方位说明书腔）：陈默擦净配电箱内侧正下方的浮灰，对准位置将挂钩牢牢粘在铁皮上，底座纹丝不动。',
  '❌ 禁用2（伪口语补丁+连排“他”+阅读理解式解释腔）：他先拿抹布把箱子底下擦干净了，再把挂钩贴上去，贴完他又往下拉了拉，他这才把钥匙挂上。回屋前，他倒又想起房东的话，他也凑过去看了一眼，他本以为没锁好，再一看才发觉不对，原来是电表停了。',
  '✅ 采用（主语清晰、同人承前省略多余“他”、普通动词+补语平实顺气、转折果断换行直给画面）：陈默拿抹布抹掉配电箱底下的灰，把挂钩按上去缠了两道胶带，拽了两下没松，随手把钥匙挂了上去。刚关掉走廊灯，铁皮箱里忽然传出一声轻响。\\n\\n门缝里透出一点红光，表盘上的字全灭了。',
].join('\n')

export const GEMINI_PROSE_DIRECTION = [
  '开场直接落在一个眼前正在发生的具体动作或话头上，不在第一段集中堆砌三四件前情背景，也严禁配角/医生一开口四连问查户口；主角在本场应亮出的核心身份特征（如学校、年龄、成绩排名或兼职手艺）顺着现场单据、衣着或接话自然带出，不遗漏关键设定也不单列简历。严守角色原设定与前后场时间指代一致（未设“尖子班”不私加头衔；前场写“傍晚”后场不写“白天”；传统手打老铜件只写焊平底座，不编造“自带发黄背胶”等现代双面胶）。',
  '【平实家常白话：保住隐形日常语法虚词（每个 ~450 字区段常用百字 >= 50%、口语虚词粘合度 >= 27%、自然顺承词“就/才/又/还/再” 32‰–42‰），单杀“书面说明书腔”与“伪市井口头禅”！】① **多用隐形、无痕的家常核心词**：像真人平时讲故事一样，自然充足地使用**不扎眼的日常语法虚词**（`的、了、着、得、就、才、又、还、也、都、没、不、把、在、是、有、去、来、这、那、我、你、他`）和普通动词+趋向/结果补语（如“拿出来、放回去、贴上去、往下拉了两下、粘得还挺牢、一点也没松、一个人去了趟、心跳都没快一下”），彻底不用“独自去/底座纹丝不动/缓慢分开/随后/拿取顺手/密密麻麻/外侧/内侧/正下方/右下角/对准位置/轮廓/对视着/临近/常规检查/提起了防备/紧跟着/仍牢牢/稳稳扣在”等省虚词书面合成词，也严禁堆砌“X的Y”多层静态长定语（叙事定语“的”控制在 15‰–24‰）；② **严禁扎眼的“伪市井口头禅”与工序报账词**：绝不套用“先A，再B，又C，这才D”工序流水账（全章顺序词“先” <= 4 处），绝不硬塞扎眼的口癖词“八成、好歹、顺手、干脆、这才、压根、没准、合着”（全章合计 <= 2–3 处；无明确转折对比绝不乱塞“倒”，“怎么算都”全章 <= 1 处）。',
  '【地道中文主语衔接：换人必点名，同人自然用“他”与承前省结合（第三人称“他”保持 12‰–18‰，严禁段段重复“林昼”全名！）】① **换人必点名**：仅当上一段末句的动作/说话人是另一名角色（如老主任、老头）时，下一段切回主角接话或动作**必须点出主角名（“林昼”）**，严禁用光杆“他…”起段造成指代错乱；② **独处与同主语段落自然用“他”**：当连续几段都是主角一个人在行动或盘算（如独处玄关场）时，第一段点名“林昼”后，后续段落与分句**正常用“他”衔接并配合同句承前省略**（绝对禁止在独处场段段开头重复写“林昼从…/林昼拿…/林昼摸…/林昼没…”这种机器人点名腔！也不要同一段连刷五六个“他”）。',
  '【有潜台词与锋芒的真人对白：演完就停，护住喜剧翻响顺序】① 当面交涉写引号直接对白，绝不压成“解释说自己…/摇头说…/只说不用”间接转述；② 人物带着各自诉求与精明算盘说话（一般 6–22 字短接话与 25–52 字自然活话交替），喜剧反差靠**认知错位与态度急转弯**自己说话，绝不把笑点解释成温吞废话（例如前一刻还一本正经打听住院查病因，一听全自费一天几百不包饭，立刻变脸改口说自己挺稳/挺健康，严禁写成“这毛病也没急到非住院不可”；医生或旁人呼应章名的冷吐槽必须放在目睹这番变脸**之后**才轻轻落一笔，严禁提前剧透或写“我坐了三十年诊，你倒真是头一个”老套捧哏！）；③ 约 50%–68% 对白独立成行，连续裸引号 <= 3 行，其余接简短`“……”X说。`或有实际推进的动作，全章`：“` <= 6‰，砍掉“往椅背上一靠：/把钢笔往本上一搁：”填空小动作。',
  '【不对称段落呼吸与惊悚直给：打破等长砖头段，禁阅读理解式解释】① 独处或悬疑场严禁连排三四块 150–190 字的等长流水账大砖头！每句以 1–3 个逗号为宜（避免五六个逗号一逗到底），日常铺垫写 45–105 字中段，到了**关灯、轻敲门板、镜片黑块裂开**的关键转折处，果断换 15–45 字短段直切画面；② **惊悚画面直给，演完即止**：直接写黑块怎样分开、露出什么（如闭着的眼皮掀开露出布满暗红血丝的惨白眼球），严禁写“他本以为…可那东西压根没掉，倒像…他再一看才发觉不对…原来是…”或“判断彻底落了空”事后解释与静态道具清单；③ 前场赠物不提前剧透后场贴门当挂钩用法，离场时核对拿对当前手里的单据物件（如拿药方去药房而非拿旧挂号单），已出场物件直接叫名称（少连用“那块/那片/那层/外头/里头”）；涉手艺落到具体零件吃力点（膨胀螺丝、高压包放电、焊口），旁白叫“老头”不用“老人/对方”；全章拟声词 0 处（禁“啪嗒/咔哒/咚”），禁用“推了推老花镜/一下子就停了/指节仍停在半空/死死对望/静静地盯着/沉甸甸的”。',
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
