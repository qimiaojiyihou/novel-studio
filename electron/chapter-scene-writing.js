import { FORESHADOW_WRITING_RULE } from './chapter-handoff.js'
import { selectSceneForeshadows } from './scene-foreshadow.js'
import { fitSceneContext, sceneHistory } from './scene-context.js'
import { createHash } from 'node:crypto'
import { selectReferenceStyle, sentReferenceRules } from './reference-rules.js'
import { manuscriptCharacterCount } from './manuscript-checks.js'
import { selectSceneSample, voicePassage } from './reference-voice.js'
import { shortStoryGuidance } from './work-format.js'
import { structuredBoundaryConstraints } from './prompt-compiler.js'

const SCENE_WRITING_PROVIDERS = new Set(['codex', 'antigravity', 'claude', 'grok', 'qoder'])
const SCENE_CHARACTER_FIELDS = ['role', 'identity', 'personality', 'voice', 'motivation', 'desire', 'boundaries', 'knowledgeBoundary', 'secret']
const SCENE_WORLD_FIELDS = ['summary', 'hardRules', 'rules', 'trueRule', 'trigger', 'conditions', 'costs', 'limits', 'constraints', 'knowledgeBoundary']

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

export function buildSceneFactPack({ input = {}, scene = {}, worldLedger = null, authorStyleSamples = [], manualHandoffNote = '' } = {}) {
  const sections = []
  const shortGuide = shortStoryGuidance(input.project)
  if (shortGuide) sections.push(shortGuide)
  const cardBoundaries = structuredBoundaryConstraints(input.chapter?.card)
  if (cardBoundaries.length) sections.push(cardBoundaries.join('\n'))

  const sceneText = JSON.stringify({ scene, instruction: input.sceneInstruction || '' })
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
      const compact = pickCompactFields(character.data || character, SCENE_CHARACTER_FIELDS, 200)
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
  const facts = buildSceneFactPack({ input, scene, worldLedger, authorStyleSamples, manualHandoffNote })
  const fitted = fitSceneContext({
    clues,
    system: '根据给出的本书材料写当前一场，用连续的小说正文回答。严格遵守本场人物设定、知情边界、世界硬规则和进入状态；兑现本场必要事件和落点，承接前文，避免回放上一场。无需调用工具、读取文件或查找资料。只返回 JSON 对象，manuscript 字段放正文，不加标题、场次、写作说明或分隔符。' + FORESHADOW_WRITING_RULE,
    displayTitle, outputSchema, maxChars, repair: Boolean(lengthDraft),
    style: [...voice, ...styleSettings].join('\n'), facts, history: redact(history),
    previous: redact((previousEnding || '').slice(-1800)),
    reference: voicePassage(sample ? [sample] : []),
    title: `《${input.project.title}》第${chapter.chapter_no}章《${chapter.title}》 · ${location}`,
    plan: '【本场计划】\n' + JSON.stringify(scene),
    instructions: [...writingRequirements,
      '场景计划中必须发生的事件、物件、状态和知情边界需要兑现；示例台词、比喻与建议动作帮助理解意图，除作者明确要求保留的内容外可重新设计。文风按项目、分卷、章节顺序继承，冲突时章节明确要求优先，其次分卷。',
      input.sceneInstruction && '【作者本次要求】\n' + input.sceneInstruction],
    directions: [
      budget && `【篇幅】全章目标 ${targetLength} 个中文字，已写 ${written} 字。本场以 ${budget.target} 个中文字为中心，标点、空格不计。把篇幅用在改变判断的经过、人物的反应和选择的后果；过场从简。`,
      final ? '【章末收束】从本场计划和前文找出本章有了着落的那件事。用人物当下做出的一个选择、动作、一句有后果的话或已经可见的变化把它写实。需要留白时停在那一刻。计划留给下一章的事仍留在那里，结尾避免重述感悟或罗列日后打算。'
        : '在本场计划的落点交给下一场，省去章末式总结。',
      lengthDraft && `【本场篇幅复核】上一稿实计 ${manuscriptCharacterCount(lengthDraft)} 个中文字。保留事件、口吻和落点，按上述本场字数调整叙事详略，返回完整的本场正文。\n${lengthDraft}`,
    ],
  })
  const messages = fitted.messages
  if (history !== (preceding || '')) fitted.diagnostics.shortened.push('earlierScenes')
  return { messages, recalledClues: fitted.clues.map(({ id, title, sourceNo, quote, kind = 'card' }) => ({ id, title, sourceNo, quote, kind })), contextDiagnostics: fitted.diagnostics, scene: { number: index + 1, count: scenes.length, title, budget },
    voiceSamples: fitted.referenceSent ? [{ title: sample.title, label: sample.label, use: sample.use, scenes: [location] }] : [],
    referenceRules: sentReferenceRules(messages), promptHash: createHash('sha256').update(JSON.stringify(messages)).digest('hex'),
    estimatedChars: messages.reduce((n, m) => n + m.content.length, 0) }
}
