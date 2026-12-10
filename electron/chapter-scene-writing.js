import { FORESHADOW_WRITING_RULE } from './chapter-handoff.js'
import { selectSceneForeshadows } from './scene-foreshadow.js'
import { fitSceneContext, sceneHistory } from './scene-context.js'
import { createHash } from 'node:crypto'
import { selectReferenceStyle, sentReferenceRules } from './reference-rules.js'
import { manuscriptCharacterCount } from './manuscript-checks.js'
import { selectSceneSample, voicePassage } from './reference-voice.js'
import { shortStoryGuidance } from './work-format.js'
import { structuredBoundaryConstraints } from './prompt-compiler.js'
import { GEMINI_SCENE_DRAFT_PROFILE } from './gemini-draft.js'

const SCENE_WRITING_PROVIDERS = new Set(['codex', 'antigravity', 'claude', 'grok', 'qoder'])
const SCENE_CHARACTER_FIELDS = ['role', 'identity', 'personality', 'voice', 'motivation', 'desire', 'boundaries', 'knowledgeBoundary', 'secret']
const DRAFT_CHARACTER_FIELDS = ['identity', 'occupation', 'age', 'voice', 'personality', 'boundaries', 'knowledgeBoundary']
const SCENE_WORLD_FIELDS = ['summary', 'hardRules', 'rules', 'trueRule', 'trigger', 'conditions', 'costs', 'limits', 'constraints', 'knowledgeBoundary']
const SCENE_PLAN_FIELDS = new Set(['id', 'title', 'pov', 'time', 'location', 'presentCharacters', 'entryState', 'goal', 'obstacle', 'actionBeats', 'turn', 'exitState', 'knowledgeChanges', 'continuityRisks'])

const SCENE_DRAFT_SYSTEM = [
  '你在写一场中文小说。先抓住视角人物眼下想办的事，依据本场计划的转折、行动和出口状态，找到他因眼前的阻力或新信息真正改变做法的那一下。把前后的选择和促使改变的过程写清，用这次选择组织具体的问答、动作和细节。细写影响这次选择的内容；其他信息在需要时简要交代，避免用多个相似例子重复证明同一特点。若计划未明确哪一下是重点或存在歧义，遵循作者原定取舍，不擅自添加决定或改变事件。',
  '人物按自己看到、听到和已经知道的内容行动。作者知道的人设、秘密、后续安排和结果，只在影响眼前的行为时进入叙述；作者备忘中提及“章末/下一场/后续第X章”才发生的道具用途或临时改装，严禁在本场由配角台词提前点破剧透。开场不要一口气报齐时间、全称地点和人物年龄身份，严守角色原设定与前后场及相邻问答的时间指代一致（不自行编造“尖子班”等未设头衔；前场写“傍晚”后场回忆不写“白天”，同一件事不一问“昨儿夜里”一答“前夜”），前文写过的动作和已交代的状态直接承接。',
  '一项性格或手艺，用一次会影响现场的具体表现就够了，且涉及手艺或器物观察时要落到具体硬件零件与物理吃力点上（不用“受力问题/做得很粗糙/一点波澜都没有”等空泛词）。一般肢体接触与操作做平实概述（多用“拿、放、看、摸、碰、拉、贴、收、想、说、算、等”加上自然趋向/结果补语），每句以 1–3 个逗号为宜（避免五六个逗号一逗到底的长复句），少堆手指、指腹、指甲、小臂、手腕、喉结、眼神等身体解剖碎动作及“拧/摁/抠/撬/撕/拽/绷/灌”等硬动作链；主语衔接遵循地道中文习惯——上一段末句的主语若是另一名角色（如医生、老头），下一段切回视角人物动作或接话必须明确点名，绝不用光杆“他…”起段造成指代错乱；而当主语未变或处于独处场时，点名一次后后续段落与分句正常用“他/她”配合同句承前省略自然推进（保持“他/她”在 12‰–18‰ 左右：既严禁独处场段段重复写“林昼拿…/林昼摸…/林昼看…”机器人点名腔，也避免单段连刷五六个“他”）。旁白称谓贴合视角人物口语身份（少用“老人/对方/如实告诉”等公文词），已出场物件直接叫名称并核对离场时拿对当前单据物件（少堆“那块/那片/那只/那串/那层”和“里头/外头/前头/后头”），用自由间接引语写眼下的误判、开销掂量与改主意的过程（不加“心想”标签，不跨场复读“怎么算都…”等固定句尾；若本场计划含医生或旁人呼应章名的冷吐槽，须在目睹主角因利益算盘瞬间变脸之后再自然落笔，严禁提前剧透或写“我坐了三十年诊…你倒真是头一个”老套捧哏）。',
  '区分角色眼下必须说给对方的信息，与读者可以从现场看出来的事实。当面问答、试探、讲价或争执时，必须全程直接写出你来我往的引号现场对白（“……”），哪怕过渡追问也用简短直接引语，绝对禁止把任何一轮现场问答压成“问他到底是哪儿不对劲…说起前天夜里…的事/解释说自己…/摇头说…/只说不用”这类间接引语转述梗概！本场需确立的主角核心背景锚点（如学校、年龄、排名或兼职）借现场单据、衣着或顺口接话自然点明，不漏不堆。台词要有潜台词与锋芒，靠利益差和态度急转弯出戏，拒绝把笑点解释成“这毛病也没急到非住院不可”这类温吞废话（6–22 字短接话与 25–52 字完整口语交替，禁 >62 字说明书独白，也禁干巴巴审讯快问快答或四连问查户口，禁台词写“我独自去…/心跳就没加快”书面腔）；对白归属从简（50%–68% 独立成行，连续裸引号 <= 3 行，其余接简短`“……”X说。`或有实际推进的动作，严禁高频“往椅背上一靠：/把钢笔往本上一搁：”填空小动作）。叙事句与台词都要保持充沛的**无痕日常语法虚词**（充足使用“的、了、着、得、就、才、又、还、也、都、没、不、把、在、是、有、去、来、这、那、我、你、他”，使每个 ~450 字区段常用百字 >= 50%、口语虚词粘合度 >= 27%、自然顺承词“就/才/又/还/再”达 32‰–42‰、叙事定语“的” 15‰–24‰），彻底禁用“独自/纹丝不动/缓慢分开/随后/密密麻麻/外侧/内侧/正下方/右下角/对准位置/轮廓/对视着/临近/常规检查/提起了防备/紧跟着/仍牢牢/稳稳扣在”等书面合成词，同时**严禁套用“先A，再B，又C，这才D”工序流水账（顺序词“先” <= 4 处），严禁硬塞扎眼的“八成、好歹、顺手、干脆、这才、压根、没准、合着”伪市井口头禅**（无明确转折语义绝不用“倒”；传统手工老铜件只写焊着平底座，不编造“发黄背胶”）。独处或悬疑场严禁连排三四块 150 字以上等长砖头段，在关灯、敲门或异象突变处果断换短段直切画面，演完即止，严禁写“他本以为…可压根没…倒像…他再一看才发觉不对…原来是…”认知解释套话或事后道具清单；不用拟声词（禁“啪嗒/咔哒”），禁用“推了推老花镜/敲门声才刚落/指节仍停在半空/爬满血丝/死死对望/静静地盯着/他在心里想/那不是X…那是一只Y/沉甸甸”。',
  '只返回 JSON 对象，manuscript 字段为连续正文。直接起稿，不使用工具。',
].join('\n')

const GEMINI_META_RULE_CLAUSE_RE = /(?:执行优先级|执行顺序|执行依据|停止条件|AI\s*检测|朱雀|检测标记|最小有效修改|跨对话交接|版本管理|新稿默认按候选|待判断材料|保护事实的最小清单|E0[1-4]|来源与转交|仅作复核入口|不无限抛光|不直接覆盖正文|不自动覆盖)/u
// Substantive story, character, plot, or craft constraints must ALWAYS be kept conservatively.
const SUBSTANTIVE_WRITING_RE = /(?:泄露|暴露|隐藏|主角|角色|人物|情节|伏笔|设定|秘密|身份|视角|对白|旁白|节奏|口吻|文风|轻喜剧|白描|字数|净汉字|篇幅|章末|钩子|喜剧|恐怖|吐槽|幕后黑手|不得死|活下来|生死|结局|凶手|线索)/u
const META_PHRASE_SCRUB_RE = /(?:最新)?已采用设定|现稿设定|通用规则|作者(?:当前)?(?:明确)?要求|认可(?:正文)?样本/gu
// Only clauses composed almost exclusively of editorial/workflow meta terminology are stripped.
// Any mixed clause carrying concrete objects, characters, timing, or action rules is kept by default.
const PURE_PROCESS_TERMS_RE = new RegExp([
  '(?:最新)?已采用设定', '现稿设定', '通用规则', '作者(?:当前)?(?:明确)?要求', '认可(?:正文)?样本',
  '执行依据', '执行优先级', '执行顺序', '优先级', '停止条件', 'AI\\s*检测标记', 'AI\\s*检测', '检测标记',
  '朱雀', '复核入口', '审查', '精修', '修订', '复核', '检查', '检测', '并行', '定稿',
  '最小有效修改', '不无限抛光', '跨对话交接', '版本管理', '新稿默认按候选', '候选版本',
  '不直接覆盖正文', '不自动覆盖', '待判断材料', '保护事实的最小清单', '来源与转交', 'E0[1-4]',
  '此条与', '本条与', '此条', '本条', '仅作', '后再', '遵守', '遵循', '详见', '参考',
  '高于', '优先于', '为主', '为准', '交接', '流程', '规则', '条款', '保存', '默认',
].join('|'), 'gu')

function isPureProcessClause(clause = '') {
  const clean = clause.replace(/^[\d一二三四五六七八九十]+[.、)）]\s*/u, '').trim()
  if (!clean) return false
  if (!GEMINI_META_RULE_CLAUSE_RE.test(clean)) return false
  const withoutMetaBoilerplate = clean.replace(META_PHRASE_SCRUB_RE, '')
  if (SUBSTANTIVE_WRITING_RE.test(withoutMetaBoilerplate)) return false
  // Default-keep rule: strip pure workflow terms + punctuation/function words; if >= 2 real Han
  // characters remain (e.g. "只能使用红色钥匙打开铁门" or "许照必须在雨夜抵达"), keep the clause.
  const residual = clean
    .replace(PURE_PROCESS_TERMS_RE, '')
    .replace(/[与和及的了时后再为按以在对于并仅只待先可须应]/gu, '')
    .replace(/[^\u3400-\u4dbf\u4e00-\u9fff]/gu, '')
  return residual.length < 2
}

// Strip only pure editorial/review/workflow process clauses during Gemini first-drafting
// at clause granularity so substantive author writing constraints on the same line are preserved.
export function compactStyleForGeminiDraft(text = '') {
  const source = String(text || '').trim()
  if (!source) return ''
  const lines = source.split(/\r?\n/)
  const keptLines = []
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) {
      keptLines.push('')
      continue
    }
    const bracketHeader = trimmed.match(/^【([^】]+)】$/u)
    if (bracketHeader && isPureProcessClause(bracketHeader[1])) continue
    if (!GEMINI_META_RULE_CLAUSE_RE.test(trimmed)) {
      keptLines.push(line)
      continue
    }
    const parts = trimmed.match(/[^；;。！？]+[；;。！？]?/gu) || [trimmed]
    const surviving = parts.flatMap(part => {
      if (isPureProcessClause(part)) return []
      // Also trim a trailing comma clause only if that trailing sub-clause is 100% pure process
      // (e.g. "不得提前暴露幕后黑手，待朱雀检测后再定稿。" -> keeps "不得提前暴露幕后黑手。").
      const commaParts = part.match(/[^，,]+[，,]?/gu) || [part]
      if (commaParts.length > 1 && isPureProcessClause(commaParts.at(-1))) {
        const endPunct = part.match(/[；;。！？]$/u)?.[0] || '。'
        const keptHead = commaParts.slice(0, -1).join('').replace(/[，,]+$/u, '') + endPunct
        return keptHead.trim() ? [keptHead] : []
      }
      return [part]
    })
    if (surviving.length) {
      const rebuilt = surviving.join('').replace(/[；;]$/u, '。').trim()
      if (rebuilt) keptLines.push(rebuilt)
    }
  }
  const compact = keptLines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  return compact || source
}

function scenePlanForDraft(scene, exactEnding, handoff = '') {
  const line = (label, value) => value && `${label}：${typeof value === 'string' ? value : JSON.stringify(value)}`
  const list = (label, values) => Array.isArray(values) && values.length
    ? `【${label}】\n${values.map(value => '- ' + value).join('\n')}` : line(label, values)
  const extra = Object.fromEntries(Object.entries(scene).filter(([key]) => !SCENE_PLAN_FIELDS.has(key)))
  const background = [], events = []
  for (const beat of Array.isArray(scene.actionBeats) ? scene.actionBeats : []) {
    const setup = typeof beat === 'string' && beat.match(/^\s*(?:交代|介绍)[：:]?\s*([^。！？“”]+)[。！？]/u)
    if (setup) {
      background.push(setup[1])
      const rest = beat.slice(setup[0].length).trim()
      if (rest) events.push(rest)
    } else if (beat) {
      events.push(beat)
    }
  }
  return [
    '【本场怎样发生变化】',
    line('现场阻力', scene.obstacle),
    line('转折', scene.turn),
    line('写完时的状态', scene.exitState),
    '【开场已成立的事】',
    line('时间', scene.time),
    line('地点', scene.location),
    line('跟随视角', scene.pov),
    line('在场人物', scene.presentCharacters),
    scene.entryState,
    list('本场须发生的事', Array.isArray(scene.actionBeats) ? events : scene.actionBeats),
    list('读者需要知道的背景，放进现场有用的地方', background),
    list('本场人物获得的信息', scene.knowledgeChanges),
    handoff && `【相邻场景的已确认交接】\n${handoff}\n这只是连续性约束，不提前描写下一场，也严禁让本场人物在台词中提前点破下一场才临时起意的物件用法；本场若明确相关物件名称或状态，应与已确认信息一致，无需提前命名。无法确定关联时遵循本场原计划。`,
    line('作者指定的收尾原句', exactEnding),
    '【作者备忘，影响取舍和连续性】',
    line('本场的写作目的', scene.goal),
    list('衔接和信息边界', scene.continuityRisks),
    Array.isArray(scene.continuityRisks) && scene.continuityRisks.length > 0 && '（注意：以上备忘仅用于核对本场物件形态与收放归属不遗漏；凡备忘中提及“章末/下一场/后续第X章”才发生的用途或主角后来临时起意的改装，严禁在本场由配角台词或旁白提前点破剧透！）',
    Object.keys(extra).length > 0 && line('场景补充', extra),
  ].filter(Boolean).join('\n')
}

function adjacentEntryHandoff(scene = {}, next = {}, worldLedger = null) {
  const entry = typeof next.entryState === 'string' ? next.entryState : ''
  const exit = typeof scene.exitState === 'string' ? scene.exitState : ''
  if (!entry || !exit) return ''
  const currentPov = String(scene.pov || '').split(/[（(]/u)[0].trim()
  const nextPov = String(next.pov || '').split(/[（(]/u)[0].trim()
  if (!currentPov || currentPov !== nextPov) return ''
  const clauses = entry.split(/[，,；;。！？\n]/u).map(text => text.trim()).filter(Boolean)
  const ledger = (worldLedger?.characters || []).find(character => character.character === currentPov)
  const facts = [...(ledger?.possessions || []), ...(ledger?.knows || [])]
    .filter(value => typeof value === 'string' && value.length >= 2 && value.length <= 40)
  const relevant = clauses.filter(clause => {
    if (facts.some(fact => exit.includes(fact) && clause.includes(fact))) return true
    return /(?:药单|处方|药方)/u.test(exit)
      && !/(?:替|帮|给).{1,12}(?:买|购买|取|领取)/u.test(clause)
      && /(?:药房|药店).{0,20}(?:买|购买|取|领取).{0,20}(?:药|口服液|胶囊|片剂)/u.test(clause)
  }).slice(0, 2)
  return relevant.map(clause => `下一场入口：${clause}`).join('\n')
}

function clipText(value, limit = 260) {
  const text = typeof value === 'string' ? value.trim() : value == null ? '' : JSON.stringify(value)
  return text.length > limit ? text.slice(0, limit - 1) + '…' : text
}

function pickCompactFields(data = {}, keys = [], limit = 240) {
  const result = {}
  for (const key of keys) {
    const value = data?.[key]
    if (value == null || value === '' || (Array.isArray(value) && !value.length)) continue
    result[key] = clipText(value, limit)
  }
  return result
}

function normalizedTitleAliases(title = '') {
  const clean = String(title || '').trim()
  if (!clean) return []
  return [...new Set([clean, clean.split(/[（(]/u)[0]].map(v => v.trim().replace(/^[【《「]|[】》」]$/gu, '')))]
    .filter(v => v.length >= 2)
}

function relevantDraftFact(item, content, chapter = {}, namedInScene) {
  const source = String(item.sourceId || '')
  if (/^document:(?:foundation:|outline:|world:(?:hardRules|costs|powerSystem)$)/u.test(source)) return false
  if (['foundation', 'outline', 'volume'].includes(content.category)) return false
  if (source.startsWith('entity:') && !namedInScene) return false
  const origin = Number(content.sourceChapterNumber || content.chapterNo || item.title?.match(/^第\s*(\d+)\s*章/u)?.[1] || 0)
  if (origin > chapter.chapter_no) return false
  // The state at this chapter's end is not an earlier scene's entry state.
  const fromThisChapter = origin === chapter.chapter_no || content.chapterId === chapter.id && Boolean(chapter.id)
    || Boolean(chapter.id && source === `chapter:${chapter.id}`)
  if (fromThisChapter && !namedInScene) return false
  return true
}

export function buildSceneFactPack({ input = {}, scene = {}, worldLedger = null, authorStyleSamples = [], manualHandoffNote = '', choiceLedDraft = false } = {}) {
  const sections = []
  const shortGuide = shortStoryGuidance(input.project)
  if (shortGuide) sections.push(shortGuide)
  const cardBoundaries = structuredBoundaryConstraints(input.chapter?.card)
  if (cardBoundaries.length) sections.push(cardBoundaries.join('\n'))

  const { continuityRisks, ...visibleScene } = scene
  const sceneText = JSON.stringify({ scene: choiceLedDraft ? visibleScene : scene, instruction: input.sceneInstruction || '' })
  const explicitActors = new Set([
    ...(Array.isArray(scene.presentCharacters) ? scene.presentCharacters : []),
    scene.pov,
  ].map(v => String(v || '').trim()).filter(Boolean))

  // 1. 世界硬规则与代价（仅核心硬边界）
  const worldDoc = input.planningCenter?.documents?.world?.content || input.planningCenter?.documents?.world || {}
  const worldRules = pickCompactFields(worldDoc, ['hardRules', 'costs', 'powerSystem'], 420)
  if (Object.keys(worldRules).length) {
    sections.push('世界硬规则与代价：' + JSON.stringify(worldRules))
  }

  // 2. 在场或本场涉及的人物核心卡片
  const allCharacters = input.planningCenter?.characters || []
  const matchedCharacters = allCharacters.filter(character => {
    const aliases = normalizedTitleAliases(character.title)
    return aliases.some(alias => explicitActors.has(alias) || sceneText.includes(alias))
  }).slice(0, 6)
  if (matchedCharacters.length) {
    const lines = matchedCharacters.map(character => {
      const compact = pickCompactFields(character.data || character, choiceLedDraft ? DRAFT_CHARACTER_FIELDS : SCENE_CHARACTER_FIELDS, 200)
      if (!Object.keys(compact).length) return `${character.title}：已确认出场人物`
      if (choiceLedDraft) {
        // Natural-language note instead of raw JSON key-value pairs so Gemini won't recite bio fields verbatim.
        const summary = Object.values(compact).join('；')
        return `${character.title}（背景护栏，仅防写错，禁止在开场或对白里主动复述户口本）：${summary}`
      }
      return `${character.title}：${JSON.stringify(compact)}`
    })
    sections.push('本场人物约束（不作为自动角色知情）：\n' + lines.join('\n'))
  }

  // 3. 本场命中的世界元素卡片
  const worldElements = (input.planningCenter?.worldElements || []).filter(item =>
    normalizedTitleAliases(item.title).some(alias => sceneText.includes(alias)),
  ).slice(0, 4)
  if (worldElements.length) {
    const lines = worldElements.map(item => `${item.title}：${JSON.stringify(pickCompactFields(item.data || item, SCENE_WORLD_FIELDS, 220))}`)
    sections.push('本场世界元素约束：\n' + lines.join('\n'))
  }

  // 4. 在场人物累计状态（优先使用物化世界状态账本，回退到上一章已确认交接）
  const chapterNo = Number(input.chapter?.chapter_no || 1)
  const ledgerCharacters = worldLedger?.characters || []
  const fallbackSnapshot = !ledgerCharacters.length
    ? (input.knowledgeCenter?.stateSnapshots || [])
      .filter(s => Number(s.chapterNo || s.chapter_no || 0) < chapterNo)
      .sort((a, b) => Number(b.chapterNo || b.chapter_no || 0) - Number(a.chapterNo || a.chapter_no || 0))[0]
    : null
  const statePool = ledgerCharacters.length
    ? ledgerCharacters
    : (Array.isArray(fallbackSnapshot?.payload?.characterStates) ? fallbackSnapshot.payload.characterStates : [])
  const relevantStates = statePool.filter(state => {
    const name = String(state?.character || '').trim()
    return name && (explicitActors.has(name) || sceneText.includes(name) || matchedCharacters.some(c => c.title.includes(name) || name.includes(c.title)))
  }).slice(0, 6)
  if (relevantStates.length) {
    sections.push('进入本场前的人物已确认状态（位置/伤情/持有物/已知信息）：\n' + JSON.stringify(relevantStates))
  }

  // 5. 本场相关已确认开放事实（遵循生效章节范围）
  const openFacts = (input.knowledgeCenter?.facts || []).filter(item => {
    if (item.status !== 'open') return false
    if (item.effectiveFromChapter != null && item.effectiveFromChapter > chapterNo) return false
    if (item.effectiveToChapter != null && item.effectiveToChapter < chapterNo) return false
    const content = item.content || {}
    if (Number(content.chapterNo) > chapterNo) return false
    const titleHit = normalizedTitleAliases(item.title).some(alias => sceneText.includes(alias))
    if (choiceLedDraft && !relevantDraftFact(item, content, input.chapter, titleHit)) return false
    const actorHit = matchedCharacters.some(c => normalizedTitleAliases(c.title).some(alias => String(item.title + JSON.stringify(content)).includes(alias)))
    return titleHit || actorHit
  }).slice(0, 6)
  if (openFacts.length) {
    const compactFacts = openFacts.map(item => ({
      title: item.title,
      content: clipText(item.content?.statement || item.content?.fact || item.content?.rule || item.content, 200),
      scope: item.knowledgeScope || { author: true },
    }))
    sections.push('本场相关硬事实（严格遵守知情范围）：\n' + JSON.stringify(compactFacts))
  }

  // 6. 人工直接定稿前章提示
  if (manualHandoffNote) sections.push('前章交接提示：' + manualHandoffNote)

  // 7. 作者认可文风片段（最多 2 条）
  if (Array.isArray(authorStyleSamples) && authorStyleSamples.length) {
    const picked = authorStyleSamples.slice(0, 2).map(sample => ({
      reason: clipText(sample.reason, 120),
      text: clipText(sample.text, 320),
    }))
    sections.push('作者认可片段（仅参考表达与取舍，不继承剧情事实）：\n' + JSON.stringify(picked))
  }

  return sections.join('\n')
}

export function chapterWritingScenes(input, provider, step) {
  if (!SCENE_WRITING_PROVIDERS.has(provider) || input.task !== 'chapter' ||
      !(input.intent === 'draft' || (input.intent === 'rewrite' && step?.input?.sceneByScene === true)) ||
      step.candidateType !== 'manuscript' || step.input?.revision || step.input?.patchSource ||
      step.input?.conversationMode === 'discuss') return []
  const planned = input.chapter?.scenePlan?.scenes
  const scenes = planned?.length ? planned : input.chapter?.card?.requiredScenes
  return (Array.isArray(scenes) ? scenes : []).filter(Boolean).map(scene => typeof scene === 'string' ? { title: scene } : scene)
}

export function compileChapterScene({ input, scenes, index, previousEnding, preceding, precedingScenes, targetLength, lengthDraft, maxChars, displayTitle, outputSchema, foreshadows = [], previousManuscript, recallManuscript, worldLedger = null, authorStyleSamples = [], manualHandoffNote = '' }) {
  const scene = scenes[index]
  const title = scene.title || `场景 ${index + 1}`
  const location = `第${index + 1}/${scenes.length}场 · ${title}`
  const final = index === scenes.length - 1
  const written = manuscriptCharacterCount(preceding)
  const budget = targetLength > 0 ? { chapterTarget: targetLength, written,
    target: Math.max(1, Math.round(targetLength / scenes.length * 0.45), Math.round((targetLength - written) / (scenes.length - index))) } : null
  const chapter = input.chapter
  const choiceLedDraft = input.sceneDraftProfile === GEMINI_SCENE_DRAFT_PROFILE && !lengthDraft
  const exactEnding = final && chapter.card?.boundaryMode === 'exact' ? chapter.card.ending : ''
  const sceneInput = { ...input, chapter: { ...chapter, card: {}, scenePlan: { scenes: [scene] } },
    sourceText: '', instruction: input.sceneInstruction || '' }
  const library = input.promptContext?.voiceLibrary
  const sample = selectSceneSample(library, input, scene)
  const styles = input.promptContext?.style?.sources || []
  const voice = [...new Set([input.project.style, ...styles.map(s => s.text)].filter(Boolean)
    .map(style => selectReferenceStyle(style, sceneInput))
    .map(style => choiceLedDraft ? compactStyleForGeminiDraft(style) : style)
    .filter(Boolean))]
  const styleSettings = styles.filter(s => Object.keys(s.style || {}).length).map(s => JSON.stringify(s.style))
  const writingRequirements = (input.promptContext?.addons?.map(addon => addon.content).filter(Boolean) || [])
    .map(text => choiceLedDraft ? compactStyleForGeminiDraft(text) : text)
    .filter(Boolean)
  // Select from complete accepted prose, then remove any foreign reference quote.
  const history = sceneHistory(preceding || '', precedingScenes)
  const redact = text => {
    for (const other of library?.samples || []) {
      if (other.text && other.text !== sample?.text) text = text.replaceAll(other.text, '〔前文引用略〕')
    }
    return text
  }
  const clues = selectSceneForeshadows(foreshadows, scene, chapter.chapter_no, previousManuscript, input.planningCenter?.characters?.map(c => c.title))
  const passage = recallManuscript?.(scene, clues)
  if (passage && clues.length < 3) clues.push(passage)
  const facts = buildSceneFactPack({ input, scene, worldLedger, authorStyleSamples, manualHandoffNote, choiceLedDraft })
  const fitted = fitSceneContext({
    clues,
    system: (choiceLedDraft ? SCENE_DRAFT_SYSTEM : '根据给出的本书材料写当前一场，用连续的小说正文回答。严格遵守本场人物设定、知情边界、世界硬规则和进入状态；兑现本场必要事件和落点，承接前文，避免回放上一场。无需调用工具、读取文件或查找资料。只返回 JSON 对象，manuscript 字段放正文，不加标题、场次、写作说明或分隔符。') + FORESHADOW_WRITING_RULE,
    displayTitle, outputSchema, maxChars, repair: Boolean(lengthDraft),
    style: [...voice, ...styleSettings].join('\n'), facts, history: redact(history),
    previous: redact((previousEnding || '').slice(-1800)),
    reference: voicePassage(sample ? [sample] : []),
    title: `《${input.project.title}》第${chapter.chapter_no}章《${chapter.title}》 · ${location}`,
    plan: choiceLedDraft ? scenePlanForDraft(scene, exactEnding, adjacentEntryHandoff(scene, scenes[index + 1], worldLedger)) : '【本场计划】\n' + JSON.stringify(scene),
    planFirst: choiceLedDraft,
    instructions: [...writingRequirements,
      choiceLedDraft
        ? '兑现事件和出口状态，遵守人物知情范围和硬规则。台词、微动作和比喻由现场决定，保留作者指定的原句。作者备忘用来约束本场，按此处的人物知情和现场所需决定交代多少。章节文风优先于分卷和项目文风。'
        : '场景计划中必须发生的事件、物件、状态和知情边界需要兑现；示例台词、比喻与建议动作帮助理解意图，除作者明确要求保留的内容外可重新设计。文风按项目、分卷、章节顺序继承，冲突时章节明确要求优先，其次分卷。',
      input.sceneInstruction && '【作者本次要求】\n' + input.sceneInstruction],
    directions: [
      choiceLedDraft
        ? [input.proseDirection, '需要展开时，多写人物怎样听懂、回避或临时改变决定。开场已有的事实只在被用到时交代。越过这次变化之后，按出口状态自然收住。'].filter(Boolean).join('\n')
        : input.proseDirection,
      budget && `【篇幅】全章目标 ${targetLength} 个中文字，已写 ${written} 字。本场以 ${budget.target} 个中文字为中心，标点、空格不计。把篇幅用在改变判断的经过、人物的反应和选择的后果；过场从简。`,
      final ? '【章末收束】从本场计划和前文找出本章有了着落的那件事。用人物当下做出的一个选择、动作、一句有后果的话或已经可见的变化把它写实。需要留白时停在那一刻。计划留给下一章的事仍留在那里，结尾避免重述感悟或罗列日后打算。'
        : '在本场计划的落点交给下一场，省去章末式总结。',
      lengthDraft && `【本场篇幅复核】上一稿实计 ${manuscriptCharacterCount(lengthDraft)} 个中文字。保留事件、口吻和落点，按上述本场字数调整叙事详略，返回完整的本场正文。\n${lengthDraft}`,
    ],
  })
  const messages = fitted.messages
  if (history !== (preceding || '')) fitted.diagnostics.shortened.push('earlierScenes')
  return { messages, recalledClues: fitted.clues.map(({ id, title, sourceNo, quote, kind = 'card' }) => ({ id, title, sourceNo, quote, kind })), contextDiagnostics: fitted.diagnostics, scene: { number: index + 1, count: scenes.length, title, budget, ...(choiceLedDraft && { draftProfile: input.sceneDraftProfile }) },
    voiceSamples: fitted.referenceSent && sample ? [{ title: sample.title, label: sample.label, use: sample.use, scenes: [location] }] : [],
    referenceRules: sentReferenceRules(messages), promptHash: createHash('sha256').update(JSON.stringify(messages)).digest('hex'),
    estimatedChars: messages.reduce((n, m) => n + m.content.length, 0) }
}
