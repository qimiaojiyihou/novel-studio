import {
  analyzeProseFingerprints,
  estimateHumanAuthorship,
  HUMAN_AUTHORSHIP_TARGET,
  manuscriptCharacterCount,
  scoreParagraphAiSignals,
} from './manuscript-checks.js'

export const WHOLE_POLISH_SCHEMA = {
  type: 'object',
  required: ['polishedManuscript'],
  properties: {
    polishedManuscript: { type: 'string', minLength: 1 },
  },
  additionalProperties: false,
}

export const PROSE_CUT_SCHEMA = {
  type: 'object',
  required: ['cuts'],
  properties: {
    cuts: {
      type: 'array',
      maxItems: 6,
      items: {
        type: 'object',
        required: ['remove', 'evidence'],
        properties: { remove: { type: 'string' }, evidence: { type: 'string' } },
        additionalProperties: false,
      },
    },
    dialogueEdits: {
      type: 'array',
      maxItems: 4,
      items: {
        type: 'object',
        required: ['original', 'replacement', 'keep'],
        properties: { original: { type: 'string' }, replacement: { type: 'string' }, keep: { type: 'string' } },
        additionalProperties: false,
      },
    },
    narrationEdits: {
      type: 'array',
      maxItems: 6,
      items: {
        type: 'object',
        required: ['original', 'replacement', 'keep'],
        properties: {
          original: { type: 'string' },
          replacement: { type: 'string' },
          keep: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string' } },
        },
        additionalProperties: false,
      },
    },
    deaiRewrites: {
      type: 'array',
      maxItems: 24,
      items: {
        type: 'object',
        required: ['original', 'replacement', 'keep'],
        properties: {
          original: { type: 'string' },
          replacement: { type: 'string' },
          keep: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string' } },
        },
        additionalProperties: false,
      },
    },
    polishedManuscript: {
      type: 'string',
    },
  },
  additionalProperties: false,
}

export function proseLengthRange(instruction = '', fallback = {}) {
  const limits = new Map()
  for (const [, lower, upper] of instruction.matchAll(/(?<![\d,，.])([\d,，]{3,6})\s*(?:[-–—~～]|至|到)\s*([\d,，]{3,6})\s*(?:个\s*)?(?:净汉字|纯汉字|中文字|汉字|字)/gu)) {
    const minimum = Number(lower.replace(/[,，]/gu, ''))
    const maximum = Number(upper.replace(/[,，]/gu, ''))
    if (minimum >= 100 && minimum <= maximum && maximum <= 12000) limits.set(`${minimum}-${maximum}`, { minimum, maximum })
  }
  return limits.size === 1 ? limits.values().next().value : { minimum: fallback?.minimum || 0, maximum: fallback?.maximum || 0 }
}

export function proseCutMessages({
  manuscript,
  ending = '',
  instruction = '',
  minimum = 0,
  maximum = 0,
  targetHumanRatio = HUMAN_AUTHORSHIP_TARGET,
  forcePlainTextPass1 = false,
  useWholePolishSchema = false,
  fingerprintReport = null,
  authorshipReport = null,
  pass = 1,
  plainTextWholePolish = false,
}) {
  const length = manuscriptCharacterCount(manuscript)
  const excess = maximum > 0 ? Math.max(0, length - maximum) : 0
  const report = fingerprintReport || analyzeProseFingerprints(manuscript)
  const authorship = authorshipReport || estimateHumanAuthorship(manuscript, { target: targetHumanRatio, fingerprintReport: report })
  const hotspots = (report?.hotspots || []).slice(0, 14)
  const flaggedSegments = (authorship?.segments || []).filter(s => s.label !== 0).slice(0, 8)
  const pct = Math.round((authorship?.humanRatio || 0) * 100)
  const targetPct = Math.round(targetHumanRatio * 100)

  const hotspotBlock = hotspots.length
    ? `【本地体检标出的高 AI / 疑似 AI 热点段（当前预估人为创作度 ${pct}%，出稿目标 >= ${targetPct}%）】\n`
      + hotspots.map((h, i) => `${i + 1}. [${h.kind}] 原因：${h.reason}\n   修法：${h.instruction}\n   原段：${h.paragraph}`).join('\n')
    : ''
  const segmentBlock = flaggedSegments.length
    ? `【朱雀对齐检测中仍判为疑似 AI / AI 的分段（当前预估人为创作度 ${pct}%，目标 >= ${targetPct}%）】\n`
      + flaggedSegments.map((s, i) => `${i + 1}. [label=${s.label === 1 ? 'AI' : '疑似AI'} 风险=${s.risk}]：\n${s.text}`).join('\n---\n')
    : ''

  const needWholePolish = shouldUseWholeChapterPolish(authorship, report, pass, { forcePlainTextPass1 })
  const m = report?.metrics || {}
  const lexDiag = typeof m.common100Ratio === 'number'
    ? `【底层词频与朱雀 ~450 字窗口诊断（17/17 实测绿区甜点带）】当前口语虚词粘合度 ${((m.oralGlueRatio ?? 0) * 100).toFixed(1)}%（每个 450 字窗口须 >= 26.5%！低于 25% 必判疑似 AI）、口语顺承词（就/才/又/还/再/先等）${m.oralFlowPer1k ?? 0}‰（真人绿区 34‰–46‰！低于 31.5‰ 易全黄）、常用百字 ${(m.common100Ratio * 100).toFixed(1)}%（每个窗口须 >= 49.5%！）、叙事定语“的” ${m.attrDePer1k ?? 0}‰（15‰–25‰，保留日常口语“的”）、书面/生硬词 ${m.formalWrittenPer1k ?? 0}‰（须 <= 1‰）、动作冒号引语 ${m.colonQuotePer1k ?? 0}‰（须 <= 6.5‰，禁“动作填空”刷屏！）、超标窗口 ${m.lowFlowWindowCount || 0} 个。`
    : ''
  const wholeFormatHint = plainTextWholePolish && !useWholePolishSchema
    ? '直接输出重塑后的完整小说正文纯文本（不要输出 JSON、代码围栏、章节标题或任何编辑说明）。'
    : '请在 JSON 对象的 polishedManuscript 字段直接返回整章重塑后的完整正文（只返回单个 JSON 对象，不要附加代码围栏或说明）。'
  const exemplar = [
    '【真人作家白描锚点（仅学习其换人点名、同人承前省略主语、普通动词+趋向补语的自然呼吸感，严禁借用示范人名或农田/电表物件）】',
    '许照把那两粒白砂从苗脚里捻出来，搁在板上。小豁里的水还在动，往前走了有一尺，轻轻碰了碰第二丛黄苗垂下来的叶尖。他本来已经张了嘴，那个“起”字又咽了回去。\n\n“叔，容我再看一股水。”\n\n周守田稳住杆子。许照把碍事的湿鞋往旁边挪了挪。他还有点舍不得，要是只从板沿上溅过去这么两粒，倒好办，把板侧过来挡一挡，尽够石底下痛痛快快涌一阵了。方才那一声响，听着就比这几日守过的细水有出息。',
    '【现代白话三向避雷对照（同时清除“书面说明书腔”与“伪口语补丁流水账腔”）】❌ 禁书面说明书：`陈默擦净配电箱内侧正下方的浮灰，对准位置将挂钩牢牢粘在铁皮上，底座纹丝不动。` ❌ 禁伪口语堆砌与解释套壳：`他先拿抹布把箱子底下擦干净了，再把挂钩贴上去，贴完他又往下拉了拉，他这才把钥匙挂上。回屋前，他倒又想起房东的话，他也凑过去看了一眼，他本以为没锁好，再一看才发觉不对，原来是电表停了。` ✅ 真人平实白描：`陈默拿抹布抹掉配电箱底下的灰，把挂钩按上去缠了两道胶带，拽了两下没松，随手把钥匙挂了上去。刚关掉走廊灯，铁皮箱里忽然传出一声轻响。\\n\\n门缝里透出一点红光，表盘上的字全灭了。`',
  ].join('\n')

  return [
    { role: 'system', content: [
      `你是资深的中文小说终审精修编辑。全文初稿已写出，现在在向读者给出内容前同步精修（第 ${pass} 轮），目标是共同提升【真人作家文学质感】与【腾讯朱雀人工创作特征】（遵循最小有效修改原则：保护初稿已有的鲜活锋芒、幽默反差与不对称节奏，决不洗成温吞统一的“伪口语流水账”，同时确保每个 ~450 字窗口在朱雀稳进 <0.45 绿区，全章 >= ${targetPct}% 人工特征），严守全部情节因果、伏笔包袱、人物核心身份锚点、数字金额及章末收尾落点。`,
      lexDiag,
      needWholePolish
        ? `【全章真人语感重塑模式（初稿多窗口偏紧或结构失衡，须在 100% 保住核心人设锚点与鲜活包袱的前提下重塑为地道真人白话）】：${wholeFormatHint}\n`
          + '  1) 平实家常白话：保住无痕日常语法虚词，单杀“书面说明书腔”与“伪市井口头禅”：① 把“独自去/心跳就没加快/底座纹丝不动/缓慢分开/随后/拿取顺手/密密麻麻/外侧/内侧/正下方/右下角/对准位置/轮廓/对视着/临近/常规检查/提起了防备/紧跟着/仍牢牢/稳稳扣在”化为普通日常动词加趋向/结果补语，自然充足地使用**隐形无痕的家常核心词**（`的、了、着、得、就、才、又、还、也、都、没、不、把、在、是、有、去、来、这、那、我、你、他`，使每窗口口语虚词粘合度 >= 27%、常用百字 >= 50%、顺承词“就/才/又/还/再”自然落在 32‰–42‰、定语“的” 15‰–24‰）；② **严禁堆砌刺眼的伪市井口头禅**：绝不套用“先A，再B，又C，这才D”工序流水账（全章顺序“先” <= 4 处），绝不硬塞“八成、好歹、顺手、干脆、这才、压根、没准、合着”（全章合计 <= 2–3 处，无明确转折处严禁用“倒”！）；\n'
          + '  2) 地道中文主语与鲜活对白锋芒：① **换人必点名、同人自然用“他”（保持“他”在 12‰–18‰）**：仅当上一段末句主语是另一角色（如老主任/老头）时，下一段切回主角必须明确写“林昼”；而独处场或主语未变时，点名一次后正常用“他”配合同句承前省略衔接（严禁独处场段段重复写“林昼拿…/林昼看…”机器人点名腔，也避免单段连刷五六个“他”）；② 现场对白绝不压成间接转述（若初稿有“问他…说起…的事/解释说自己…/摇头说…/只说不用”等间接转述，必须全部拆回带引号的现场直接对白），砍掉高频“往椅背上一靠：”动作填空（48%–68% 独立成行，连续裸引号 <= 3 行，`：“` <= 6‰，也严禁把过场动作切成十几字独立单句水段）；③ **护住人物档案与冷幽默翻响**：保留初稿所有身份锚点（学校、年龄、排名等），笑点靠态度急转弯自己说话（禁写“这毛病也没急到非住院不可”温吞解释句，禁写“我坐了三十年诊…头一个”老套捧哏，呼应章名的冷吐槽放在主角变脸之后）；\n'
          + '  3) 打破独处场等长砖头段 & 惊悚直给演完即止：① 独处或悬疑场严禁连排三四块 150–190 字等长流水账砖头段，在关灯、敲门试探、黑块裂开的转折处果断换 15–45 字短段直切感官画面；② 彻底删掉“他本以为…可压根没…倒像…他再一看才发觉不对…原来是…”及“判断彻底落了空”解释句；③ “怎么算都”全章 <= 1 处，手工老铜件不写“发黄背胶”，前场不剧透后场贴门当挂钩用法；\n'
          + '  4) 清零残余套话 & 100% 事实守恒：清零拟声词（删“啪嗒/咔哒”）及“下一秒/紧接着/推了推老花镜/一下子就停了/敲门声才刚落/指节仍停在半空/爬满血丝/一眨不眨…死死对望/静静地盯着/他在心里想/那不是胶带…那是一只…/沉甸甸的”；严禁私加【…】括号；100% 保留全部事件、金额数字、《…》专名、受保护原句与章末结局。'
        : '【最小有效局部手术模式（严格保护初稿未标出的鲜活段落一字不动，仅用 deaiRewrites 定点精修下方标出的病灶段；若原段含双换行 \\n\\n 合并段则原样复制，若原段为 150+ 字大砖头允许在 replacement 中用 \\n\\n 拆成 2–3 个长短错落段）】：① 若热点为 `ambiguous-pronoun-switch`、`monotonous-solo-brick`、`procedural-particle-stuffing` 或 `cognitive-reveal-scaffolding`，将换人处段首光杆“他”改回主角名（而同主语后续段自然用“他”配合承前省略，勿段段重复全名），删掉刺眼的“先…再…这才…/倒/八成/好歹/顺手/压根”与“他本以为…再一看才发觉不对…原来是…”认知解释套壳，在悬疑转折处果断用 \\n\\n 拆出利落短段直给画面；② 若热点为 `window-low-oral-glue-flow`、`window-formal-register-or-low-vernacular`、`window-pronoun-dropout-stage-manual`、`window-attributive-de-imbalance` 或 `compressed-written-narration`，把书面合成词、长定语与方位词化开，充足补入无痕日常语法核心字（的、了、着、得、就、才、又、还、也、都、没、不、把、他/我/你），使窗口口语虚词粘合度 >= 27%、常用百字 >= 50%、顺承词“就/才/又/还/再”达 32‰–42‰，不硬塞“八成/好歹/顺手”假市井词；③ 若热点为 `action-colon-filler-monotony`、`bare-script-dialogue-monotony` 或 `indirect-speech-synopsis`，把间接转述拆回带引号直接对白，删掉填空小动作，使独立引号稳定在 48%–68%、连续裸引号 <= 3 行；④ 其余热点按提示精准修净，演完即止。',
      exemplar,
      !plainTextWholePolish && !useWholePolishSchema && 'deaiRewrites 规范：original 必须从正文中逐字原样复制；replacement 给出自然顺气后的段落；严禁改动情节事实、数字金额、否定立场、专有道具名（《…》/【…】）或物品性质；若改写章末最后一段，必须完整保留收尾落点动作与结局事实；keep 列出 1–2 个逐字保留的不可变实体名、普通物件或数字（绝对禁止把待清理的网文熟语如“黑流/最后一丝黑流/黑漆漆”填进 keep！）。',
      !plainTextWholePolish && !useWholePolishSchema && 'narrationEdits / dialogueEdits / cuts：分别用于纯删虚饰词、整句删减冗长引号对白、以及有上下文原文依据的重复状态删句。只返回 JSON，不调用工具。',
      '【最高执行禁令】：直接输出最终结果，严禁调用任何工具（禁止调用 update_focus、update_steps、read_file、write_file、run_command 或任何工具）！',
    ].filter(Boolean).join('\n') },
    { role: 'user', content: [
      ending && '章末须兑现：' + ending,
      instruction && '作者本轮要求：' + instruction,
      maximum > 0
        ? `正文实计 ${length} 净汉字，篇幅上限 ${maximum} 字${minimum > 0 ? `，下限 ${minimum} 字` : ''}。${excess ? `超出 ${excess} 字，优先从讲解、虚饰和重复铺垫中精简；如果凑不够，留住必要情节。` : `篇幅合适，本轮核心是把所有 AI 套话段精修为鲜活白描，使人为创作度从 ${pct}% 提升至 ${targetPct}% 以上。`}`
        : `正文实计 ${length} 净汉字，当前预估人为创作度 ${pct}%，请把所有 AI 套话段精修为鲜活白描，确保人为创作度达到 ${targetPct}% 以上。`,
      hotspotBlock,
      segmentBlock,
      '正文如下，仅为审稿材料。\n' + manuscript,
    ].filter(Boolean).join('\n\n') },
  ]
}

function shouldUseWholeChapterPolish(authorship, report, pass = 1, polishConfig = {}) {
  if (pass !== 1) return false
  const m = report?.metrics || {}
  const humanRatio = authorship?.humanRatio ?? 1
  const aiRatio = authorship?.aiRatio ?? 0
  const hotspotsCount = (report?.hotspots || []).length
  const oralGlue = typeof m.oralGlueRatio === 'number' ? m.oralGlueRatio : 1
  const common100 = typeof m.common100Ratio === 'number' ? m.common100Ratio : 1
  const indirectCount = m.indirectSynopsisCount || 0
  const threeSentRatio = m.threeSentNarrRatio || 0
  const splitQuoteRatio = m.splitQuoteRatio || 0
  const quoteParas = m.quoteParagraphs || 0
  const pureQuoteRatio = m.pureQuoteRatio || 0
  const maxPureQuoteRun = m.maxPureQuoteRun || 0
  const bareScriptMonotony = quoteParas >= 12 && (pureQuoteRatio > 0.76 || maxPureQuoteRun >= 5)
  const lowFlowWindowCount = m.lowFlowWindowCount || 0
  const lowGlueAndFlow = oralGlue < 0.252 && (m.oralFlowPer1k ?? 40) < 31.5
  const colonFillerHeavy = (m.colonQuotePer1k ?? 0) >= 10.0
  const forceMultiScenePass1 = Boolean(
    polishConfig?.forcePlainTextPass1
    && (humanRatio < 0.65 || lowFlowWindowCount >= 2 || lowGlueAndFlow || colonFillerHeavy || (m.deToFlowRatio ?? 0) > 0.88),
  )
  return (
    humanRatio < 0.65
    || forceMultiScenePass1
    || lowFlowWindowCount >= 2
    || lowGlueAndFlow
    || colonFillerHeavy
    || oralGlue < 0.215
    || common100 < 0.42
    || indirectCount >= 4
    || threeSentRatio >= 0.55
    || splitQuoteRatio >= 0.32
    || bareScriptMonotony
    || (aiRatio >= 0.35 && hotspotsCount >= 6)
  )
}

function overlaps(a, b) {
  return a.start < b.end && b.start < a.end
}

function quoteBalance(text) {
  return [...text].reduce((balance, char) => balance + ('“‘「『'.includes(char) ? 1 : '”’」』'.includes(char) ? -1 : 0), 0)
}

function isSubsequence(original, replacement) {
  let offset = 0
  for (const char of replacement) {
    const next = original.indexOf(char, offset)
    if (next === -1) return false
    offset = next + char.length
  }
  return true
}

function quantities(text) {
  const scrubbed = String(text || '').replace(/零件|零钱|零碎|零星|一块儿/gu, ' ')
  return scrubbed.match(/\p{N}+(?:\.\p{N}+)?|[零〇一二三四五六七八九十百千万两半几]+(?:点(?:半)?|小时|分钟|秒|次|遍|下|元|块|步|米|层|楼|天|岁|年|月|周|日|颗|个|根|把|张|件|枚|只|条|声|句|段|场|份|瓶|盒|碗|斤|两|寸|尺|里|亩|趟|回|番|口|双|副|套|卷)/gu) || []
}

const CN_DIGIT_MAP = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }
function normalizeQuantityToken(token = '') {
  const clean = String(token).trim()
  const unitStripped = clean.replace(/(?:点(?:半)?|小时|分钟|秒|次|遍|下|元|块|步|米|层|楼|天|岁|年|月|周|日|颗|个|根|把|张|件|枚|只|条|声|句|段|场|份|瓶|盒|碗|斤|寸|尺|里|亩|趟|回|番|口|双|副|套|卷)$/u, '')
  if (/^\d+(?:\.\d+)?$/u.test(unitStripped)) return unitStripped
  if (Object.hasOwn(CN_DIGIT_MAP, unitStripped)) return String(CN_DIGIT_MAP[unitStripped])
  if (/^十[一二三四五六七八九]$/u.test(unitStripped)) return String(10 + CN_DIGIT_MAP[unitStripped[1]])
  if (/^[二三四五六七八九]十[一二三四五六七八九]?$/u.test(unitStripped)) {
    return String(CN_DIGIT_MAP[unitStripped[0]] * 10 + (unitStripped[2] ? CN_DIGIT_MAP[unitStripped[2]] : 0))
  }
  return unitStripped || clean
}

const EPHEMERAL_DURATION_QTY_RE = /^(?:[一二三两半几\d]+(?:秒|毫秒|秒钟|瞬间|刹那|会儿)|[一二两半](?:眼|声|下|步|寸|毫|拍|口|番|回|阵|丝|抹|股|点|截|缕|遍)|(?:半|一)(?:层|句|个|天|条|道|只|颗|块|片|台|张)|几[\u4e00-\u9fff]{1,2}|分毫)$/u
const COLLOQUIAL_MICRO_ACTION_QTY_RE = /^(?:[一二两半](?:眼|声|下|步|寸|口|番|回|阵|丝|抹|股|点|截|缕|会儿|遍)|(?:半|一)(?:天|句|层|个)|一(?:颗|只|根|把|张|件|条|道|块|片|份|盒|瓶|台)|几[\u4e00-\u9fff]{1,2}|1(?:眼|声|下|步|口))$/u
const STRICT_ROLE_ENTITY_RE = /(?:[\u4e00-\u9fff](?:叔|婶|哥|姐|爷|奶|爸|妈|爹|娘|师父|师傅|医生|主任|队长|老板|先生|女士|老师|教授|经理)|丈夫|妻子|老婆|老公|儿子|女儿|父亲|母亲|师兄|师姐|师弟|师妹)/gu

const NEGATION_RE = /绝对不|绝不|绝非|没有|并未|从未|未曾|不能|不得|并非|不是|不会|不要|不可|毫无|无须|无需|休想|没|不|未|别|莫|勿/gu

function negationSignals(text) {
  return (String(text || '').match(NEGATION_RE) || []).join('\n')
}

function narrationSignals(text) {
  return [
    ...(text.match(/“[^”]*”|「[^」]*」|『[^』]*』/gu) || []),
    ...quantities(text),
    negationSignals(text),
  ].join('\n')
}

const SAFE_NARRATION_MODIFIER_TOKEN = '(?:惨白刺眼|惨白|刺眼|发涩|低沉|冰冷|森冷|阴冷|幽暗|昏暗|刺骨|死寂|沉重|压抑|诡异|莫名|淡淡|浓重|微弱|细碎|轻微|隐约|隐隐|微微|缓缓|轻轻|悄悄|默默|慢慢|渐渐|静静|死死|紧紧|狠狠|重重|急急|下意识|不由自主|不由得|不禁|仿佛|宛如|似乎|好像|略显|显得有些|有些许|一丝丝|一丝|一抹|一阵|格外|极其|极为|十分|非常|难以言喻|令人窒息|不由分说)'
const SAFE_NARRATION_MODIFIER_RE = new RegExp(`^(?:${SAFE_NARRATION_MODIFIER_TOKEN}[的地]?)+$`, 'u')

function extractDeletedSpans(original, replacement) {
  const n = original.length, m = replacement.length
  if (m >= n) return null
  const INF = 1e9
  const stride = (m + 1) * 2
  const dp = new Int32Array((n + 1) * stride).fill(INF)
  const parent = new Int8Array((n + 1) * stride)
  dp[0] = 0
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= m; j++) {
      for (let st = 0; st < 2; st++) {
        const cur = dp[i * stride + j * 2 + st]
        if (cur >= INF) continue
        const delCost = cur + (st === 0 ? 1 : 0)
        const delIdx = (i + 1) * stride + j * 2 + 1
        if (delCost < dp[delIdx]) {
          dp[delIdx] = delCost
          parent[delIdx] = st
        }
        if (j < m && original[i] === replacement[j]) {
          const matchIdx = (i + 1) * stride + (j + 1) * 2 + 0
          if (cur < dp[matchIdx]) {
            dp[matchIdx] = cur
            parent[matchIdx] = st + 2
          }
        }
      }
    }
  }
  const endState = dp[n * stride + m * 2 + 0] <= dp[n * stride + m * 2 + 1] ? 0 : 1
  if (dp[n * stride + m * 2 + endState] >= INF) return null
  const deleted = new Uint8Array(n)
  let i = n, j = m, st = endState
  while (i > 0) {
    const code = parent[i * stride + j * 2 + st]
    if (code >= 2) {
      st = code - 2
      i--
      j--
    } else {
      deleted[i - 1] = 1
      st = code
      i--
    }
  }
  const spans = []
  let start = -1
  for (let k = 0; k <= n; k++) {
    if (k < n && deleted[k]) {
      if (start === -1) start = k
    } else if (start !== -1) {
      spans.push(original.slice(start, k))
      start = -1
    }
  }
  return spans
}

function isPureModifierNarrationCut(original, replacement) {
  const spans = extractDeletedSpans(original, replacement)
  if (!spans || !spans.length || spans.length > 4) return false
  return spans.every(span => SAFE_NARRATION_MODIFIER_RE.test(span))
}

function splitDialogueSentences(quoted = '') {
  const inner = quoted.slice(1, -1).trim()
  if (!inner) return []
  return (inner.match(/[^。！？…]+[。！？…]*/gu) || [inner]).map(s => s.trim()).filter(Boolean)
}

function isWholeSentenceSubset(originalQuoted, replacementQuoted) {
  const origSents = splitDialogueSentences(originalQuoted)
  const nextSents = splitDialogueSentences(replacementQuoted)
  if (!nextSents.length || nextSents.length >= origSents.length) return false
  let cursor = 0
  for (const sent of nextSents) {
    const found = origSents.indexOf(sent, cursor)
    if (found === -1) return false
    cursor = found + 1
  }
  return true
}

const ENTITY_MENTION_RE = /(?:(?:老|小|大|阿)[\u4e00-\u9fff]|[\u4e00-\u9fff](?:叔|婶|哥|姐|爷|奶|爸|妈|爹|娘|师父|师傅|医生|主任|队长|老板|先生|女士|同学|老师|教授|经理)|丈夫|妻子|老婆|老公|儿子|女儿|父亲|母亲|兄弟|姐妹|朋友|师兄|师姐|师弟|师妹)/gu
const PRONOUN_RE = /我|你|他|她|它|咱们|大家|对方/u
const PRONOUN_GLOBAL_RE = /我|你|他|她|它|咱们|大家|对方/gu
const DIRECTIONAL_EVENT_RE = /[把将被给向朝对替帮]|交给|递给|还给|送给|借给|卖给|杀|打|推|拉|追|问|答|告诉|答应|背叛|救|放走|离开|走进|走出|走向|回到|抵达|出发/u
const ADJACENT_EXPLANATORY_RE = /^(?:把|将)[^，。！？]{1,6}(?:遮|盖|挡|捂|掩|罩|映|照|衬|染|裹)得[\u4e00-\u9fff]{2,6}$/u
const STATIC_RESTATEMENT_RE = /^([\u3400-\u4dbf\u4e00-\u9fff]{2,10}?)(?:仍旧|仍然|依旧|依然|还是)(挂|留|贴|停|躺|摆|放|立|嵌|锁|关|开|亮|灭|沾|写|印)(?:在|着|于)([\u3400-\u4dbf\u4e00-\u9fff]{0,10})$/u
const STRICT_LOC_POS_RE = /[内外里下前后左右东西南北旁底顶中间]/u
const CONFLICT_LOC_POS_RE = /[里外内下前后底旁左右]/u

const HIGH_RISK_ANTONYM_PAIRS = [
  ['毒药', '解药'], ['有毒', '无毒'], ['真品', '赝品'], ['真的', '假的'],
  ['活着', '死了'], ['活下来', '死掉'], ['有罪', '无罪'], ['同意', '拒绝'],
  ['答应', '拒绝'], ['门内', '门外'], ['屋里', '屋外'], ['买下', '卖掉'],
  ['借来', '还给'], ['背叛', '效忠'], ['救了', '杀了'], ['杀人', '救人'],
  ['非法', '合法'],
]

const FULL_CHAPTER_FATAL_ANTONYMS = [
  ['毒药', '解药'], ['有毒', '无毒'], ['真品', '赝品'],
  ['有罪', '无罪'], ['背叛', '效忠'], ['非法', '合法'],
]

const CORE_FACT_NEGATION_RE = /(?:绝对不|绝不|没有|并未|从未|未曾|不能|不得|并非|不是|不会|不要|没|不|未)(?:杀|死|偷|抢|骗|卖|买|给|交|去|来|开|关|签|认|说|动|接|住|要|背叛|泄露|暴露|承认|答应)/gu

function extractEntityMentions(text = '') {
  return [...new Set(String(text || '').match(ENTITY_MENTION_RE) || [])]
}

function extractNamedArtifacts(text = '') {
  return [...new Set(String(text || '').match(/《[^》]{1,24}》|【[^】]{1,24}】/gu) || [])]
}

function stripEdgePunct(text = '') {
  return String(text || '').trim().replace(/^[，,；;：:。！？!?…\s“‘「『]+|[，,；;：:。！？!?…\s”’」』]+$/gu, '')
}

function sharedHanBigrams(a = '', b = '') {
  const cleanA = String(a).replace(/[^\u3400-\u4dbf\u4e00-\u9fff]/gu, '')
  const cleanB = String(b).replace(/[^\u3400-\u4dbf\u4e00-\u9fff]/gu, '')
  if (cleanA.length < 2 || cleanB.length < 2) return 0
  const gramsB = new Set()
  for (let i = 0; i < cleanB.length - 1; i++) gramsB.add(cleanB.slice(i, i + 2))
  let shared = 0
  const seen = new Set()
  for (let i = 0; i < cleanA.length - 1; i++) {
    const g = cleanA.slice(i, i + 2)
    if (!seen.has(g) && gramsB.has(g)) {
      seen.add(g)
      shared++
    }
  }
  return shared
}

function blockAiRisk(text = '') {
  const paras = String(text || '').split(/\n+/).map(p => p.trim()).filter(Boolean)
  return paras.reduce((sum, p, i) => sum + scoreParagraphAiSignals(p, i, paras).risk, 0)
}

// Classify a proposed de-AI rewrite into:
// - 'reject': semantic inversion, hallucinated numbers, or broken structure (dropped completely)
// - 'auto': strictly fact-preserving and lowers/keeps AI risk (applied directly during generation)
// - 'suggest': structurally valid minor omission requiring author confirmation
function classifyDeaiRewrite(original, cleanReplacement, { chapterRoles = null } = {}) {
  // 1. Block antonym polarity swaps (e.g. 毒药 -> 解药, 门内 -> 门外)
  for (const [left, right] of HIGH_RISK_ANTONYM_PAIRS) {
    if (original.includes(left) && !original.includes(right) && !cleanReplacement.includes(left) && cleanReplacement.includes(right)) {
      return 'reject'
    }
    if (original.includes(right) && !original.includes(left) && !cleanReplacement.includes(right) && cleanReplacement.includes(left)) {
      return 'reject'
    }
  }

  // 2. Block hallucinated new numbers (allow Arabic <-> Chinese equivalence and colloquial micro-action beats like "看了两眼/递了半寸")
  const origForQty = String(original || '').replace(/(?:坐|干|行|看)了[一二三四]十年(?:诊|门诊|临床|医)?|头一(?:个|回)/gu, ' ')
  const origQtyRaw = quantities(origForQty)
  const nextQtyRaw = quantities(cleanReplacement)
  const origQtyNorm = new Set(origQtyRaw.map(normalizeQuantityToken))
  const origRawSet = new Set(origQtyRaw)
  if (nextQtyRaw.some(q => !COLLOQUIAL_MICRO_ACTION_QTY_RE.test(q) && !origRawSet.has(q) && !origQtyNorm.has(normalizeQuantityToken(q)))) {
    return 'reject'
  }

  // 3. Block core event negation polarity flip (e.g. "没有杀人" -> "杀了人")
  const origCoreNegs = original.match(CORE_FACT_NEGATION_RE) || []
  const origAnyNeg = NEGATION_RE.test(original)
  NEGATION_RE.lastIndex = 0
  const nextAnyNeg = NEGATION_RE.test(cleanReplacement)
  NEGATION_RE.lastIndex = 0
  if (origCoreNegs.length > 0 && !nextAnyNeg) {
    return 'reject'
  }
  for (const negPhrase of origCoreNegs) {
    const bareVerb = negPhrase.replace(/^(?:绝对不|绝不|没有|并未|从未|未曾|不能|不得|并非|不是|不会|不要|没|不|未)/u, '')
    if (bareVerb && cleanReplacement.includes(bareVerb) && !nextAnyNeg) {
      return 'reject'
    }
  }

  // 4. Block introducing brand-new named artifacts or stranger role titles
  const origArtifacts = extractNamedArtifacts(original)
  const nextArtifacts = extractNamedArtifacts(cleanReplacement)
  if (nextArtifacts.some(a => !origArtifacts.includes(a))) return 'reject'
  const origRoles = [...new Set(String(original || '').match(STRICT_ROLE_ENTITY_RE) || [])]
  const nextRoles = [...new Set(String(cleanReplacement || '').match(STRICT_ROLE_ENTITY_RE) || [])]
  if (nextRoles.some(r => !origRoles.includes(r) && !(chapterRoles && chapterRoles.has(r)))) return 'suggest'

  // 5. Check whether all substantive facts are preserved for automatic in-generation application
  if (origArtifacts.some(a => !cleanReplacement.includes(a))) return 'suggest'
  if (origRoles.length > 0 && origRoles.every(r => !cleanReplacement.includes(r)) && !PRONOUN_RE.test(cleanReplacement)) {
    return 'suggest'
  }
  // Every non-ephemeral quantity in original (prices, ages, counts, rooms; excluding AI clichés like "宕机三秒/一丝/一毫秒") must survive
  const nextQtyNorm = new Set(nextQtyRaw.map(normalizeQuantityToken))
  const substantiveOrigQty = origQtyRaw.filter(q => !EPHEMERAL_DURATION_QTY_RE.test(q))
  if (substantiveOrigQty.some(q => !cleanReplacement.includes(q) && !nextQtyNorm.has(normalizeQuantityToken(q)))) {
    return 'suggest'
  }
  if (origAnyNeg && !nextAnyNeg) return 'suggest'
  if (sharedHanBigrams(original, cleanReplacement) < 2) return 'suggest'

  // Must not worsen AI fingerprint risk
  if (blockAiRisk(cleanReplacement) > blockAiRisk(original) + 0.4) return 'suggest'

  return 'auto'
}

function isProvablySafeAutoCut(remove, evidence, { adjacentClause }) {
  const cleanRemove = stripEdgePunct(remove)
  const cleanEvidence = stripEdgePunct(evidence)
  if (cleanRemove.length >= 4 && cleanEvidence.includes(cleanRemove)) return true
  if (adjacentClause) {
    if (ADJACENT_EXPLANATORY_RE.test(cleanRemove) && !PRONOUN_RE.test(cleanRemove) && !/[了过在藏放挂摆留躺立停]/u.test(cleanRemove)) {
      return true
    }
  }
  const staticMatch = cleanRemove.match(STATIC_RESTATEMENT_RE)
  if (staticMatch && !DIRECTIONAL_EVENT_RE.test(cleanRemove)) {
    const [, subject, stateVerb, location] = staticMatch
    if (!cleanEvidence.includes(subject) || !cleanEvidence.includes(stateVerb)) return false
    const removedPronouns = [...new Set(cleanRemove.match(PRONOUN_GLOBAL_RE) || [])]
    const evidencePronouns = [...new Set(cleanEvidence.match(PRONOUN_GLOBAL_RE) || [])]
    if (removedPronouns.some(p => !evidencePronouns.includes(p))) return false
    if (location) {
      if (STRICT_LOC_POS_RE.test(location)) {
        if (!cleanEvidence.includes(location)) return false
      } else if (location.endsWith('上') && location.length >= 2) {
        const locCore = location.slice(0, -1)
        const escapedCore = locCore.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        if (!cleanEvidence.includes(locCore) || !cleanEvidence.includes('上')) return false
        if (new RegExp(`${escapedCore}${CONFLICT_LOC_POS_RE.source}`, 'u').test(cleanEvidence)) return false
      } else if (!cleanEvidence.includes(location)) {
        return false
      }
    }
    return sharedHanBigrams(cleanRemove, cleanEvidence) >= 2
  }
  return false
}

function verifyFullManuscriptPolish(original, candidateRaw, { minimum = 0, maximum = 0, protectedText = [] } = {}) {
  if (typeof candidateRaw !== 'string' || !candidateRaw.trim()) return null
  let clean = candidateRaw.trim().replace(/^```(?:json|text|markdown)?\s*|\s*```$/giu, '').trim()
  clean = clean.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n')
  const origTrimmed = original.trim()
  if (!/^(?:#+\s*|\*{1,2})?第\s*[零〇一二三四五六七八九十百千\d]+\s*章/u.test(origTrimmed)) {
    clean = clean.replace(/^(?:#+\s*|\*{1,2})?第\s*[零〇一二三四五六七八九十百千\d]+\s*章[^\n]*\n+/u, '').trim()
  }
  if (!origTrimmed.includes('"') && clean.includes('"')) {
    clean = clean.replace(/"([^"\n]+)"/gu, '“$1”')
  }
  const origArtifacts = extractNamedArtifacts(original)
  // Unwrap newly added 【...】 brackets around terms that already existed bare in original
  clean = clean.replace(/【([^】]{1,24})】/gu, (full, inner) =>
    origArtifacts.includes(full) || !original.includes(inner) ? full : inner,
  )
  if (clean === origTrimmed) return null
  if (/```|\{\s*"manuscript"\s*:|“\s*”|「\s*」|『\s*』/u.test(clean)) return null
  if (quoteBalance(clean) !== 0) return null

  // 1. All author-protected passages (including exact-boundary closing line) must survive verbatim
  for (const prot of protectedText) {
    if (prot && !clean.includes(prot)) return null
  }

  // 2. Block substantive plot/verdict antonym polarity inversions across the chapter
  for (const [left, right] of FULL_CHAPTER_FATAL_ANTONYMS) {
    if (original.includes(left) && !original.includes(right) && !clean.includes(left) && clean.includes(right)) return null
    if (original.includes(right) && !original.includes(left) && !clean.includes(right) && clean.includes(left)) return null
  }

  // 3. Preserve named artifacts/documents (《...》 / 【...】) and block hallucinated ones
  const nextArtifacts = extractNamedArtifacts(clean)
  if (origArtifacts.some(a => !clean.includes(a))) return null
  if (nextArtifacts.some(a => !origArtifacts.includes(a))) return null

  // 4. Length & direct-dialogue conservation check (block crushing live dialogue scenes into indirect synopsis)
  const origChars = manuscriptCharacterCount(original)
  const nextChars = manuscriptCharacterCount(clean)
  const floorChars = minimum > 0 ? Math.min(origChars, Math.floor(minimum * 0.92)) : Math.floor(origChars * 0.72)
  const ceilChars = maximum > 0 ? Math.max(origChars, Math.ceil(maximum * 1.08)) : Math.ceil(origChars * 1.55)
  if (nextChars < floorChars || nextChars > ceilChars) return null
  if (sharedHanBigrams(original, clean) < Math.min(12, Math.floor(origChars * 0.08))) return null
  const uniqueQuoteTurns = t => new Set(
    String(t || '').split(/\n+/).filter(p => /“[^”]+”/u.test(p)).map(p => (p.match(/“[^”]+”/gu) || []).join('')),
  ).size
  const origUniqueQuotes = uniqueQuoteTurns(original)
  const nextUniqueQuotes = uniqueQuoteTurns(clean)
  if (origUniqueQuotes >= 5 && nextUniqueQuotes < Math.max(2, Math.ceil(origUniqueQuotes * 0.45))) {
    return null
  }

  // 5. Must improve (or preserve >= target) human authorship score
  const beforeAuth = estimateHumanAuthorship(original)
  const afterAuth = estimateHumanAuthorship(clean)
  if (afterAuth.humanRatio < beforeAuth.humanRatio && !afterAuth.passed) return null

  return clean
}

export function applyProseCuts(manuscript, proposed, { minimum = 0, maximum = 0, protectedText = [] } = {}) {
  if (typeof proposed?.polishedManuscript === 'string' && proposed.polishedManuscript.trim()) {
    const verifiedFull = verifyFullManuscriptPolish(manuscript, proposed.polishedManuscript, { minimum, maximum, protectedText })
    if (verifiedFull) {
      return {
        manuscript: verifiedFull,
        cuts: [],
        fullPolishApplied: true,
      }
    }
  }
  const chosen = []
  const end = manuscript.trimEnd().length
  const closingSentence = manuscript.slice(0, end).match(/[^。！？\n]+[。！？…]+[”’」』]*$/u)?.[0]
  const closingStart = closingSentence ? end - closingSentence.length : Math.max(0, manuscript.lastIndexOf('\n', end - 1) + 1)
  const baseline = manuscriptCharacterCount(manuscript)
  let remaining = baseline
  const protectedRanges = protectedText.flatMap(value => {
    if (!value) return []
    const spans = []
    for (let start = manuscript.indexOf(value); start >= 0; start = manuscript.indexOf(value, start + 1)) {
      spans.push({ start, end: start + value.length })
    }
    return spans
  })
  const safeRange = range => range.start >= 0 && range.end <= closingStart && !protectedRanges.some(p => overlaps(range, p))
  const safeDeaiRange = range => range.start >= 0 && range.end <= end && !protectedRanges.some(p => overlaps(range, p))
  const fits = cutChars => cutChars > 0 && remaining - cutChars >= Math.min(baseline, minimum)
  const fitsDelta = deltaChars => remaining + deltaChars >= Math.min(baseline, minimum)

  const deaiRewrites = []
  const suggestedDeaiRewrites = []
  const chapterRoles = new Set(String(manuscript || '').match(STRICT_ROLE_ENTITY_RE) || [])
  for (const item of Array.isArray(proposed?.deaiRewrites) ? proposed.deaiRewrites.slice(0, 24) : []) {
    const { original, replacement, keep } = item || {}
    if (typeof original !== 'string' || typeof replacement !== 'string' || !original.trim() || !replacement.trim()) continue
    const cleanOriginal = original.trim().replace(/\r\n/g, '\n')
    if (cleanOriginal.length > 760 || cleanOriginal.split(/\n+/).length > 4) continue
    const cleanReplacement = replacement.trim().replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n')
    if (cleanReplacement === cleanOriginal || cleanReplacement.split(/\n+/).length > 6) continue
    if (!/[。！？…”’」』】]$/u.test(cleanReplacement) || quoteBalance(cleanReplacement) !== 0) continue
    if (!Array.isArray(keep) || !keep.length || keep.length > 3 || keep.some(anchor =>
      typeof anchor !== 'string' || manuscriptCharacterCount(anchor) < 2 || !cleanOriginal.includes(anchor) || !cleanReplacement.includes(anchor))) continue
    const start = manuscript.indexOf(cleanOriginal)
    if (start < 0 || manuscript.indexOf(cleanOriginal, start + 1) >= 0) continue
    const range = { start, end: start + cleanOriginal.length }
    if (!safeDeaiRange(range) || chosen.some(c => overlaps(range, c))) continue
    if ((start > 0 && !/[\r\n]/u.test(manuscript[start - 1])) || (range.end < manuscript.length && !/[\r\n]/u.test(manuscript[range.end] || ''))) continue
    const origChars = manuscriptCharacterCount(cleanOriginal)
    const nextChars = manuscriptCharacterCount(cleanReplacement)
    if (nextChars < Math.max(4, Math.floor(origChars * 0.28)) || nextChars > Math.ceil(origChars * 1.85)) continue

    const verdict = classifyDeaiRewrite(cleanOriginal, cleanReplacement, { chapterRoles })
    if (verdict === 'reject') continue
    if (verdict === 'auto' && fitsDelta(nextChars - origChars)) {
      chosen.push({ ...range, replacement: cleanReplacement })
      remaining += (nextChars - origChars)
      deaiRewrites.push({ original: cleanOriginal, replacement: cleanReplacement, keep })
    } else {
      suggestedDeaiRewrites.push({ original: cleanOriginal, replacement: cleanReplacement, keep, requiresConfirmation: true })
    }
  }

  const dialogueEdits = []
  for (const item of Array.isArray(proposed?.dialogueEdits) ? proposed.dialogueEdits.slice(0, 4) : []) {
    const { original, replacement, keep } = item || {}
    if (![original, replacement, keep].every(value => typeof value === 'string' && value && !/[\r\n]/u.test(value))) continue
    if (!/^“[^“”]{50,380}”$/u.test(original) || !/^“[^“”]+”$/u.test(replacement) || keep.length < 6 ||
        !original.includes(keep) || !replacement.includes(keep)) continue
    if (!isWholeSentenceSubset(original, replacement)) continue
    if (quantities(original).join('\n') !== quantities(replacement).join('\n')) continue
    if (negationSignals(original) !== negationSignals(replacement)) continue
    const start = manuscript.indexOf(original)
    const range = { start, end: start + original.length }
    if (!safeRange(range) || manuscript.indexOf(original, start + 1) >= 0 || chosen.some(c => overlaps(range, c))) continue
    const cutChars = manuscriptCharacterCount(original) - manuscriptCharacterCount(replacement)
    if (cutChars < 8 || !fits(cutChars)) continue
    chosen.push({ ...range, replacement })
    remaining -= cutChars
    dialogueEdits.push({ original, replacement, keep })
  }

  const narrationEdits = []
  const suggestedNarrationEdits = []
  for (const item of Array.isArray(proposed?.narrationEdits) ? proposed.narrationEdits.slice(0, 8) : []) {
    const { original, replacement, keep } = item || {}
    if (![original, replacement].every(value => typeof value === 'string' && value && !/[\r\n]/u.test(value))) continue
    if (original.length > 500 || !/[。！？…][”’」』]*$/u.test(replacement) || quoteBalance(replacement) !== quoteBalance(original)) continue
    if (!Array.isArray(keep) || !keep.length || keep.length > 3 || keep.some(anchor =>
      typeof anchor !== 'string' || manuscriptCharacterCount(anchor) < 2 || !original.includes(anchor) || !replacement.includes(anchor))) continue
    if (!isSubsequence(original, replacement) || narrationSignals(original) !== narrationSignals(replacement)) continue
    const start = manuscript.indexOf(original)
    const range = { start, end: start + original.length }
    if (!safeRange(range) || manuscript.indexOf(original, start + 1) >= 0 || chosen.some(c => overlaps(range, c))) continue
    if ((start > 0 && !/[\r\n]/u.test(manuscript[start - 1])) || !/[\r\n]/u.test(manuscript[range.end] || '')) continue
    const cutChars = manuscriptCharacterCount(original) - manuscriptCharacterCount(replacement)
    if (cutChars < 5 || !fits(cutChars)) continue
    if (!isPureModifierNarrationCut(original, replacement)) {
      suggestedNarrationEdits.push({ original, replacement, keep, requiresConfirmation: true, reason: 'non_modifier_narration_cut' })
      continue
    }
    chosen.push({ ...range, replacement })
    remaining -= cutChars
    narrationEdits.push({ original, replacement, keep })
  }

  const cuts = []
  const suggestedCuts = []
  for (const item of Array.isArray(proposed?.cuts) ? proposed.cuts.slice(0, 8) : []) {
    const remove = typeof item?.remove === 'string' ? item.remove.trim() : ''
    const evidence = typeof item?.evidence === 'string' ? item.evidence.trim() : ''
    if (!remove || remove.length > 210 || evidence.length < 8 || /[\r\n]/u.test(remove + evidence)) continue
    if (quoteBalance(remove) !== 0) continue
    const start = manuscript.indexOf(remove)
    const end = start + remove.length
    const range = { start, end }
    if (!safeRange(range) || manuscript.indexOf(remove, start + 1) >= 0) continue
    const leadingClause = /^[，；][^，；。：！？…]+$/u.test(remove) && /[。！？…，；]/u.test(manuscript[end] || '')
    const trailingClause = /[，；。！？…][”’」』]*$/u.test(remove) && (!start || /[\s，；：。！？…“‘「『]/u.test(manuscript[start - 1]))
    if (!leadingClause && !trailingClause) continue
    const confirmedQuantities = quantities(evidence)
    if (quantities(remove).some(quantity => !confirmedQuantities.includes(quantity))) continue
    const confirmedNegations = negationSignals(evidence).split('\n').filter(Boolean)
    const removedNegations = negationSignals(remove).split('\n').filter(Boolean)
    if (removedNegations.some(neg => !confirmedNegations.includes(neg))) continue
    const removedEntities = extractEntityMentions(remove)
    const evidenceEntities = extractEntityMentions(evidence)
    if (removedEntities.some(entity => !evidenceEntities.includes(entity))) continue
    const proofStart = manuscript.indexOf(evidence)
    const proof = { start: proofStart, end: proofStart + evidence.length }
    if (proofStart < 0 || overlaps(range, proof)) continue
    const adjacentClause = leadingClause && proof.end === range.start
    if (!adjacentClause && sharedHanBigrams(remove, evidence) < 2) continue
    if (chosen.some(c => overlaps(range, c) || (c.proof && overlaps(range, c.proof)) || overlaps(proof, c))) continue
    const cutChars = manuscriptCharacterCount(remove)
    if (!fits(cutChars)) continue
    if (!isProvablySafeAutoCut(remove, evidence, { adjacentClause })) {
      suggestedCuts.push({ remove, evidence, requiresConfirmation: true, reason: 'unverified_event_equivalence' })
      continue
    }
    chosen.push({ ...range, proof, replacement: '' })
    remaining -= cutChars
    cuts.push({ remove, evidence })
  }

  const activeSuggestions = (targetText) => suggestedDeaiRewrites.filter(s => {
    const idx = targetText.indexOf(s.original)
    return idx >= 0 && targetText.indexOf(s.original, idx + 1) < 0
  })
  const activeNarrationSuggestions = (targetText) => suggestedNarrationEdits.filter(s => {
    const idx = targetText.indexOf(s.original)
    return idx >= 0 && targetText.indexOf(s.original, idx + 1) < 0
  })
  const activeSuggestedCuts = (targetText) => suggestedCuts.filter(s => {
    const rIdx = targetText.indexOf(s.remove)
    const eIdx = targetText.indexOf(s.evidence)
    return rIdx >= 0 && targetText.indexOf(s.remove, rIdx + 1) < 0 && eIdx >= 0 &&
      !overlaps({ start: rIdx, end: rIdx + s.remove.length }, { start: eIdx, end: eIdx + s.evidence.length })
  })

  if (!chosen.length) {
    const valid = activeSuggestions(manuscript)
    const validCuts = activeSuggestedCuts(manuscript)
    const validNarration = activeNarrationSuggestions(manuscript)
    return {
      manuscript,
      cuts: [],
      ...(valid.length && { suggestedDeaiRewrites: valid }),
      ...(validCuts.length && { suggestedCuts: validCuts }),
      ...(validNarration.length && { suggestedNarrationEdits: validNarration }),
    }
  }

  let refined = manuscript
  for (const c of chosen.sort((a, b) => b.start - a.start)) {
    const left = refined.slice(0, c.start), right = refined.slice(c.end)
    refined = !c.replacement && left.endsWith('\n\n') && right.startsWith('\n\n') ? left + right.slice(2) : left + c.replacement + right
  }
  refined = refined.trim()
  if (/“\s*”|「\s*」|『\s*』/u.test(refined) || quoteBalance(refined) !== quoteBalance(manuscript)) {
    const valid = activeSuggestions(manuscript)
    const validCuts = activeSuggestedCuts(manuscript)
    const validNarration = activeNarrationSuggestions(manuscript)
    return {
      manuscript,
      cuts: [],
      ...(valid.length && { suggestedDeaiRewrites: valid }),
      ...(validCuts.length && { suggestedCuts: validCuts }),
      ...(validNarration.length && { suggestedNarrationEdits: validNarration }),
    }
  }
  const valid = activeSuggestions(refined)
  const validCuts = activeSuggestedCuts(refined)
  const validNarration = activeNarrationSuggestions(refined)
  return {
    manuscript: refined,
    cuts,
    ...(deaiRewrites.length && { deaiRewrites }),
    ...(valid.length && { suggestedDeaiRewrites: valid }),
    ...(validCuts.length && { suggestedCuts: validCuts }),
    ...(validNarration.length && { suggestedNarrationEdits: validNarration }),
    ...(dialogueEdits.length && { dialogueEdits }),
    ...(narrationEdits.length && { narrationEdits }),
  }
}

function addUsage(total, delta) {
  if (!delta || typeof delta !== 'object') return total
  const out = { ...total }
  for (const [k, v] of Object.entries(delta)) {
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = (out[k] || 0) + v
  }
  return out
}

const EDITORIAL_MUST_FIX_HOTSPOTS = new Set([
  'cliche-body-emotion',
  'cue-transition-cliche',
  'temporal-deixis-mismatch',
  'post-climax-explanation-or-inventory',
  'repeated-discourse-template',
  'indirect-speech-synopsis',
  'bystander-shock-recap',
  'window-attributive-de-imbalance',
  'window-formal-register-or-low-vernacular',
  'window-pronoun-dropout-stage-manual',
  'window-low-oral-glue-flow',
  'action-colon-filler-monotony',
  'bare-script-dialogue-monotony',
  'cognitive-reveal-scaffolding',
  'ambiguous-pronoun-switch',
  'monotonous-solo-brick',
  'procedural-particle-stuffing',
])

// Run up to 2 synchronous in-generation polish passes until the output manuscript
// reaches >= targetHumanRatio (default 80%) and clears must-fix editorial defects.
export async function polishManuscriptToHumanTarget({
  manuscript,
  polishConfig = {},
  invokePolish,
  maxPasses = 2,
}) {
  const before = manuscriptCharacterCount(manuscript)
  const { minimum = 0, maximum = 0, targetHumanRatio = HUMAN_AUTHORSHIP_TARGET } = polishConfig
  const fpBefore = analyzeProseFingerprints(manuscript)
  const authBefore = estimateHumanAuthorship(manuscript, { target: targetHumanRatio, fingerprintReport: fpBefore })
  const overLimit = maximum > 0 && before > maximum
  const hasTargets = fpBefore.hotspots.length > 0 || !authBefore.passed || overLimit

  if (before <= minimum && !hasTargets) {
    return {
      manuscript,
      prosePolish: {
        status: 'draft_kept',
        cuts: [],
        before,
        after: before,
        ...(maximum > 0 && { minimum, maximum, overBy: Math.max(0, before - maximum) }),
        humanAuthorship: {
          before: authBefore.humanRatio,
          after: authBefore.humanRatio,
          target: targetHumanRatio,
          passed: authBefore.passed,
          passes: 0,
        },
      },
    }
  }

  let current = manuscript
  let curFp = fpBefore
  let curAuth = authBefore
  let passes = 0
  let usage = {}
  const allCuts = []
  const allDeai = []
  const allDialogue = []
  const allNarration = []
  let lastSuggestedDeai = []
  let lastSuggestedCuts = []
  let lastSuggestedNarration = []

  for (let pass = 1; pass <= maxPasses; pass++) {
    const wantWholePolish = shouldUseWholeChapterPolish(curAuth, curFp, pass, polishConfig)
      && manuscriptCharacterCount(current) >= 400
    const useWholeSchema = Boolean(wantWholePolish && polishConfig?.useWholePolishSchema)
    const usePlainWhole = Boolean(wantWholePolish && !useWholeSchema)
    const messages = proseCutMessages({
      manuscript: current,
      ...polishConfig,
      targetHumanRatio,
      useWholePolishSchema: useWholeSchema,
      fingerprintReport: curFp,
      authorshipReport: curAuth,
      pass,
      plainTextWholePolish: usePlainWhole,
    })
    let reply
    try {
      reply = await invokePolish({
        messages,
        schema: useWholeSchema ? WHOLE_POLISH_SCHEMA : (usePlainWhole ? undefined : PROSE_CUT_SCHEMA),
        pass,
        plainTextWholePolish: usePlainWhole,
      })
    } catch (err) {
      if (polishConfig?.signal?.aborted) throw err
      if (wantWholePolish && pass < maxPasses) continue
      throw err
    }
    const hasPolishShape = obj => Boolean(obj && typeof obj === 'object' && (
      typeof obj.polishedManuscript === 'string' ||
      ['cuts', 'deaiRewrites', 'dialogueEdits', 'narrationEdits'].some(key => Array.isArray(obj[key]))
    ))
    let proposed = hasPolishShape(reply?.structuredOutput) ? reply.structuredOutput : null
    if (!proposed && typeof (reply?.content || reply?.text) === 'string') {
      const rawText = String(reply.content || reply.text).trim().replace(/^```(?:json|text|markdown)?\s*|\s*```$/giu, '').trim()
      if (rawText.startsWith('{') && rawText.endsWith('}')) {
        try { proposed = JSON.parse(rawText) } catch {}
      }
      if (!proposed && rawText) {
        proposed = { cuts: [], polishedManuscript: rawText }
      }
    }
    const hasFullPolish = typeof proposed?.polishedManuscript === 'string' && proposed.polishedManuscript.trim().length > 0
    if (!hasFullPolish && !['cuts', 'deaiRewrites', 'dialogueEdits', 'narrationEdits'].some(key => Array.isArray(proposed?.[key]))) {
      if (wantWholePolish && pass < maxPasses) continue
      if (pass === 1) throw new Error('正文精修未返回删减或去AI改写建议')
      break
    }
    passes++
    usage = addUsage(usage, reply?.usage)
    const revised = applyProseCuts(current, proposed, polishConfig)
    allCuts.push(...(revised.cuts || []))
    allDeai.push(...(revised.deaiRewrites || []))
    allDialogue.push(...(revised.dialogueEdits || []))
    allNarration.push(...(revised.narrationEdits || []))
    lastSuggestedDeai = revised.suggestedDeaiRewrites || []
    lastSuggestedCuts = revised.suggestedCuts || []
    lastSuggestedNarration = revised.suggestedNarrationEdits || []

    const changed = revised.manuscript !== current
    current = revised.manuscript
    if (changed) {
      curFp = analyzeProseFingerprints(current)
      curAuth = estimateHumanAuthorship(current, { target: targetHumanRatio, fingerprintReport: curFp })
    }
    const stillOver = maximum > 0 && manuscriptCharacterCount(current) > maximum
    const hasMustFixHotspot = curFp.hotspots.some(h => EDITORIAL_MUST_FIX_HOTSPOTS.has(h.kind))
    // If Pass 1 attempted whole-chapter polish and verifyFullManuscriptPolish rejected it (!changed),
    // never abort early — fall through to Pass 2 surgical PROSE_CUT_SCHEMA deaiRewrites so hotspots/windows still get repaired!
    if (!changed) {
      if (wantWholePolish && pass < maxPasses && (!curAuth.passed || curFp.hotspots.length > 0 || stillOver)) {
        continue
      }
      break
    }
    if (curAuth.passed && !stillOver && !hasMustFixHotspot) {
      break
    }
  }

  const after = manuscriptCharacterCount(current)
  const hasPendingSuggestions = Boolean(
    lastSuggestedDeai.length || lastSuggestedCuts.length || lastSuggestedNarration.length,
  )
  const status = current !== manuscript
    ? 'applied'
    : (hasPendingSuggestions ? 'suggestions_only' : 'no_changes')

  return {
    manuscript: current,
    prosePolish: {
      status,
      cuts: allCuts,
      ...(allDeai.length && { deaiRewrites: allDeai }),
      ...(lastSuggestedDeai.length && { suggestedDeaiRewrites: lastSuggestedDeai }),
      ...(lastSuggestedCuts.length && { suggestedCuts: lastSuggestedCuts }),
      ...(lastSuggestedNarration.length && { suggestedNarrationEdits: lastSuggestedNarration }),
      ...(allDialogue.length && { dialogueEdits: allDialogue }),
      ...(allNarration.length && { narrationEdits: allNarration }),
      before,
      after,
      ...(maximum > 0 && { minimum, maximum, overBy: Math.max(0, after - maximum) }),
      fingerprints: {
        before: fpBefore.metrics,
        after: curFp.metrics,
        hotspotsBefore: fpBefore.hotspots.length,
        hotspotsAfter: curFp.hotspots.length,
      },
      humanAuthorship: {
        before: authBefore.humanRatio,
        after: curAuth.humanRatio,
        target: targetHumanRatio,
        passed: curAuth.passed,
        passes,
      },
      usage,
    },
  }
}
