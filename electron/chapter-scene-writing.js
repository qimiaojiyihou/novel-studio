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
  '人物按自己看到、听到和已经知道的内容行动。作者知道的人设、秘密、后续安排和结果，只在影响眼前的行为时进入叙述。前文写过的动作和已交代的状态，直接承接。',
  '一项性格或手艺，用一次会影响现场的具体表现就够了。把下一句留给另一个人怎样接话，或现场怎样变了。',
  '只返回 JSON 对象，manuscript 字段为连续正文。直接起稿，不使用工具。',
].join('\n')

function scenePlanForDraft(scene, exactEnding) {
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
    line('作者指定的收尾原句', exactEnding),
    '【作者备忘，影响取舍和连续性】',
    line('本场的写作目的', scene.goal),
    list('衔接和信息边界', scene.continuityRisks),
    Object.keys(extra).length > 0 && line('场景补充', extra),
  ].filter(Boolean).join('\n')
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
      return `${character.title}：${Object.keys(compact).length ? JSON.stringify(compact) : '已确认出场人物'}`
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
    .map(style => selectReferenceStyle(style, sceneInput)))]
  const styleSettings = styles.filter(s => Object.keys(s.style || {}).length).map(s => JSON.stringify(s.style))
  const writingRequirements = input.promptContext?.addons?.map(addon => addon.content).filter(Boolean) || []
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
    plan: choiceLedDraft ? scenePlanForDraft(scene, exactEnding) : '【本场计划】\n' + JSON.stringify(scene),
    planFirst: choiceLedDraft,
    instructions: [...writingRequirements,
      choiceLedDraft
        ? '兑现事件和出口状态，遵守人物知情范围和硬规则。台词、微动作和比喻由现场决定，保留作者指定的原句。作者备忘用来约束本场，按此处的人物知情和现场所需决定交代多少。章节文风优先于分卷和项目文风。'
        : '场景计划中必须发生的事件、物件、状态和知情边界需要兑现；示例台词、比喻与建议动作帮助理解意图，除作者明确要求保留的内容外可重新设计。文风按项目、分卷、章节顺序继承，冲突时章节明确要求优先，其次分卷。',
      input.sceneInstruction && '【作者本次要求】\n' + input.sceneInstruction],
    directions: [
      choiceLedDraft ? '需要展开时，多写人物怎样听懂、回避或临时改变决定。开场已有的事实只在被用到时交代。越过这次变化之后，按出口状态自然收住。' : input.proseDirection,
      budget && `【篇幅】全章目标 ${targetLength} 个中文字，已写 ${written} 字。本场以 ${budget.target} 个中文字为中心，标点、空格不计。把篇幅用在改变判断的经过、人物的反应和选择的后果；过场从简。`,
      final ? '【章末收束】从本场计划和前文找出本章有了着落的那件事。用人物当下做出的一个选择、动作、一句有后果的话或已经可见的变化把它写实。需要留白时停在那一刻。计划留给下一章的事仍留在那里，结尾避免重述感悟或罗列日后打算。'
        : '在本场计划的落点交给下一场，省去章末式总结。',
      lengthDraft && `【本场篇幅复核】上一稿实计 ${manuscriptCharacterCount(lengthDraft)} 个中文字。保留事件、口吻和落点，按上述本场字数调整叙事详略，返回完整的本场正文。\n${lengthDraft}`,
    ],
  })
  const messages = fitted.messages
  if (history !== (preceding || '')) fitted.diagnostics.shortened.push('earlierScenes')
  return { messages, recalledClues: fitted.clues.map(({ id, title, sourceNo, quote, kind = 'card' }) => ({ id, title, sourceNo, quote, kind })), contextDiagnostics: fitted.diagnostics, scene: { number: index + 1, count: scenes.length, title, budget, ...(choiceLedDraft && { draftProfile: input.sceneDraftProfile }) },
    voiceSamples: fitted.referenceSent ? [{ title: sample.title, label: sample.label, use: sample.use, scenes: [location] }] : [],
    referenceRules: sentReferenceRules(messages), promptHash: createHash('sha256').update(JSON.stringify(messages)).digest('hex'),
    estimatedChars: messages.reduce((n, m) => n + m.content.length, 0) }
}
