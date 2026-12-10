import {
  analyzeProseFingerprints,
  estimateHumanAuthorship,
  HUMAN_AUTHORSHIP_TARGET,
  manuscriptCharacterCount,
  scoreParagraphAiSignals,
} from './manuscript-checks.js'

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
    ? `【底层词频与朱雀 ~450 字窗口诊断（16/16 实测绿区甜点带）】当前口语顺承词（就/才/又/还/再/先等）${m.oralFlowPer1k ?? 0}‰（真人绿区 32‰–46‰）、叙事定语“的” ${m.attrDePer1k ?? 0}‰（真人绿区 15‰–25‰，严禁删光日常“的”）、定语/顺承比 ${m.deToFlowRatio ?? 0}（目标 0.40–0.80）、常用百字 ${(m.common100Ratio * 100).toFixed(1)}%（每个 450 字窗口都须 >= 49%！）、书面空间/公文词 ${m.formalWrittenPer1k ?? 0}‰（须 <= 1.5‰！）、第三人称代词“他” ${m.heShePer1k ?? 0}‰（真人绿区 12‰–22‰，独处场严禁写成无“他”说明书！）、超标窗口 ${m.lowFlowWindowCount || 0} 个、独立纯对白占比 ${Math.round((m.pureQuoteRatio || 0) * 100)}%（40%–65%，最长连续裸台词 ${m.maxPureQuoteRun || 0} 行 <= 3 行）。`
    : ''
  const exemplar = [
    '【真人/GPT 原生顺承动作链锚点（学习其自然使用“他”顺承动作、保留日常口语“的”使常用百字 >= 50%、靠动作与算账自然带出 32‰–45‰“就/才/又/还/再/先”、零书面方位词，严禁借用示范人名或物件）】',
    '许照把那两粒白砂从苗脚里捻出来，搁在板上。小豁里的水还在动，往前走了有一尺，轻轻碰了碰第二丛黄苗垂下来的叶尖。他本来已经张了嘴，那个“起”字又咽了回去。\n\n“叔，容我再看一股水。”\n\n周守田稳住杆子。许照把碍事的湿鞋往旁边挪了挪。他还有点舍不得，要是只从板沿上溅过去这么两粒，倒好办，把板侧过来挡一挡，尽够石底下痛痛快快涌一阵了。方才那一声响，听着就比这几日守过的细水有出息。',
    '【现代白话去说明书腔转换示范（只删书面方位/公文词与事后解释句，恢复自然的“他”与“V+得+…”口语补语！）】把“`小陈擦净卷帘门内侧正下方的浮灰，对准位置将卡扣牢牢粘在铁皮上。先前以为是卡簧松脱的判断彻底落了空，卷帘门仍关着，插销稳稳扣在槽里。`”转为：“`小陈先拿抹布把卷帘门底下那点灰擦干净了，把卡扣贴上去按了两下，试着往下拽了拽，粘得还挺牢。门板外边那声响压根不是卡簧松了，他站在门里没动，手还搭在铁皮门板上，也没去碰底下的插销。`”',
  ].join('\n')

  return [
    { role: 'system', content: [
      `你是资深的中文小说终审精修编辑。全文初稿已写出，现在在向读者给出内容前同步精修（第 ${pass} 轮），目标是共同提升【小说文学质量】与【腾讯朱雀人工创作特征】（让每一个 ~450 字窗口在朱雀检测均 <0.45 绿标，全章 >= ${targetPct}% 人工特征），严守全部情节因果、伏笔包袱、数字金额、人物鲜活声音及章末收尾落点。`,
      lexDiag,
      needWholePolish
        ? `【全章真人语感重塑模式（文学质量与朱雀绿标协同提升）】：${plainTextWholePolish ? '直接输出重塑后的完整小说正文纯文本（不要输出 JSON、代码围栏、章节标题或任何编辑说明）。' : '请在 polishedManuscript 字段直接返回整章重塑后的完整正文（此时 cuts 返回 []）。'}优先保留已达标段落的鲜活对白与好细节，重点修整被标出的超标窗口、热点段及跨场衔接瑕疵，使全章文学质感与朱雀绿标同步达标：\n`
          + '  1) 彻底清除书面空间/公文词，恢复自然的“他”字代词顺承与日常口语“的/得”（每个 450 字窗口常用百字 >= 49%、叙事定语“的” 15‰–25‰、顺承词 32‰–46‰）：① **全面替换书面方位与说明书词汇**：把“外侧/内侧/正下方/右下角/对准位置/轮廓/对视着/临近高考/常规检查/提起了防备/表面早/紧跟着/仍牢牢/稳稳扣在”换成平实白话（“门外/门里/猫眼底下/纸角上/贴上去/粘得挺牢/盯着看/快高考了/普通检查/留了个心眼”），多用动词后“V+得+…”口语补语（印得挺清楚/接得挺实/粘得挺牢/挡得严严实实）；② **独处场恢复自然的“他”字衔接（12‰–22‰）**：主角出场后连续动作正常用“他”顺承，严禁段段直呼全名或写成“钥匙顺手挂上铜环”这类死物自发动作；③ **严禁删光日常口语里的“的”字**（保留“便宜的安神药/白纸上的红章/穿旧灰布褂的老头/白送你的”），只拆多重书面长定语，不硬塞别扭副词（全章“把…给…” <= 3 处）；\n'
          + '  2) 保住鲜活对手戏，拆短演讲式长台词，按 GPT 黄金比例混排（独立纯对白占 **40%–65%**，**连续裸引号 <= 3 行**，其余 **35%–55%** 用顺手小动作+冒号引出或句尾接`“……”X说。`）：原稿现场直接对白绝不准压成间接转述（若初稿有“解释说自己…/摇头说…/只说不用”等间接转述，必须全部拆回带引号的现场直接对白）；若单段引号台词超过 45 字像背技术说明书，顺着语气拆成两轮一来一回的问答（每轮 6–36 字，让对手插一句短问或反应），保持人物冷幽默与算盘反差；\n'
          + '  3) 共同提升文学质量——去跨场口头禅复读、修时间错位、护包袱反差、砍章末解释与道具盘点：① **去口头禅克隆**：“怎么算都…”“不划算/划不来”全章最多留 1 处，其余场次换具体的工时或废品折价说法；② **统一时间锚点**：修正相邻问答或跨场的“昨儿夜里/前夜”“白天/傍晚”错位；③ **护住伏笔与反差**：若后场主角临时起意拿某道具当生活用品（如拿铜扣当钥匙钩），前场送道具的人只交待物件与禁忌，删掉前场配角提前点破“拿去贴大门里”的剧透半句及后场“老头也说过让贴门里”的找补句；④ **章末利落收束（E03/E04）**：删掉包袱翻出后的“先前以为是X的判断彻底落了空”式解释句，删掉章末“防盗门仍关着、门栓稳稳扣在槽里、某物仍牢牢粘在铁皮上”静态道具盘点句，只留当下最干净的对峙动作与核心结局事实；\n'
          + '  4) 清零残余套话 & 100% 事实守恒：清零拟声词（删“啪嗒/咔哒”）及“下一秒/紧接着/推了推老花镜/一下子就停了/敲门声才刚落/指节仍停在半空/爬满血丝/一眨不眨…死死对望/静静地盯着/他在心里想/贴着门缝往屋里钻/那不是胶带…那是一只…/沉甸甸的”；严禁私自给普通物件加【…】括号；100% 保留初稿全部情节事件、场次顺序、人物关系、具体金额/数字、原有《…》专名、受保护原句与章末结局，总字数稳在目标区间。'
        : '【局部精准精修模式】：仅使用 deaiRewrites 逐段定点修整下方标出的热点段（若热点原段包含双换行 \\n\\n 的相邻段，在 original 中原样带 \\n\\n 一并复制）：① 若热点为 `window-formal-register-or-low-vernacular`、`window-pronoun-dropout-stage-manual`、`window-attributive-de-imbalance` 或 `compressed-written-narration`，把“外侧/内侧/正下方/右下角/对准位置/轮廓/对视着/临近/常规检查/提起了防备/紧跟着/仍牢牢/稳稳扣在”换成平实白话与“V+得+…”补语，恢复自然的“他”字顺承与日常单层“的”（使常用百字 >= 50%、顺承词 33‰–46‰）；② 若热点为 `long-monologue-dialogue`，把 >48 字演讲长台词拆成有来有回的两轮短促问答（可用 \\n\\n 分段，保留全部事实数字）；③ 若热点为 `post-climax-explanation-or-inventory`、`temporal-deixis-mismatch` 或 `repeated-discourse-template`，分别删掉事后解释/静态道具清单句、统一前后时间词、换掉重复的“怎么算都…”口头禅；④ 若热点为套话或对白排版类，按提示精准去套话或补顺手小动作引语。',
      exemplar,
      !plainTextWholePolish && 'deaiRewrites 规范：original 必须从正文中逐字原样复制；replacement 给出自然顺气后的段落；严禁改动情节事实、数字金额、否定立场、专有道具名（《…》/【…】）或物品性质；若改写章末最后一段，必须完整保留收尾落点动作与结局事实；keep 列出 1–2 个逐字保留的不可变实体名、普通物件或数字（绝对禁止把待清理的网文熟语如“黑流/最后一丝黑流/黑漆漆”填进 keep！）。',
      !plainTextWholePolish && 'narrationEdits / dialogueEdits / cuts：分别用于纯删虚饰词、整句删减冗长引号对白、以及有上下文原文依据的重复状态删句。只返回 JSON，不调用工具。',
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
  const forceMultiScenePass1 = Boolean(
    polishConfig?.forcePlainTextPass1
    && (humanRatio < 0.88 || lowFlowWindowCount >= 1 || (m.deToFlowRatio ?? 0) > 0.82 || (m.oralFlowPer1k ?? 40) < 32),
  )
  return (
    humanRatio < 0.65
    || forceMultiScenePass1
    || lowFlowWindowCount >= 2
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
  const origQtyRaw = quantities(original)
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
    const usePlainWhole = shouldUseWholeChapterPolish(curAuth, curFp, pass, polishConfig)
      && manuscriptCharacterCount(current) >= 400
    const messages = proseCutMessages({
      manuscript: current,
      ...polishConfig,
      targetHumanRatio,
      fingerprintReport: curFp,
      authorshipReport: curAuth,
      pass,
      plainTextWholePolish: usePlainWhole,
    })
    const reply = await invokePolish({
      messages,
      schema: usePlainWhole ? undefined : PROSE_CUT_SCHEMA,
      pass,
      plainTextWholePolish: usePlainWhole,
    })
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
    // If Pass 1 attempted plain-text whole-chapter polish and verifyFullManuscriptPolish rejected it (!changed),
    // never abort early — fall through to Pass 2 surgical PROSE_CUT_SCHEMA deaiRewrites so hotspots/windows still get repaired!
    if (!changed) {
      if (usePlainWhole && pass < maxPasses && (!curAuth.passed || curFp.hotspots.length > 0 || stillOver)) {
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
