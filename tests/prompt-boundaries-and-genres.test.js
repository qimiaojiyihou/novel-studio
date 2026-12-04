import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compilePrompt, structuredBoundaryConstraints } from '../electron/prompt-compiler.js'
import { compileChapterScene } from '../electron/chapter-scene-writing.js'
import { GENRE_PRESETS, matchGenrePreset } from '../electron/genre-presets.js'

test('generic structured boundary constraints work for any genre in Pack 1.3 and scene-by-scene writing', () => {
  const card = {
    goal: '主角潜入宗门藏经阁取得残卷',
    ending: '钟声响起，他退回檐下暗影。',
    boundaryMode: 'semantic',
    forbiddenActions: ['本章禁止当场修炼残卷', '不得与长老正面交手'],
    itemUsageBudget: ['隐身符仅允许使用一次以进门，离场前耗尽'],
    boundaryCondition: '钟声响起即刻撤至暗影处收笔',
  }
  const lines = structuredBoundaryConstraints(card)
  assert.equal(lines.length, 3)

  const compiled = compilePrompt({
    task: 'chapter',
    intent: 'draft',
    project: { id: 'p-xianxia', title: '青云录', genre: '仙侠', idea: '散修寻旧卷', style: '古意简洁' },
    chapter: { id: 'ch-1', chapter_no: 1, title: '夜探藏经阁', card },
    promptContext: { creativePack: { id: 'official.general-longform.zh-CN', version: '1.3.0', digest: 'd', prompt: { name: '正文', version: 2, system: '方法', request: '正文' } }, style: {} },
  })
  const userText = compiled.messages[1].content
  assert.match(userText, /本章禁区.*禁止当场修炼残卷/)
  assert.match(userText, /隐身符仅允许使用一次/)
  assert.match(userText, /钟声响起即刻撤至暗影处收笔/)
  assert.doesNotMatch(userText, /门前边界|本章钥匙动作预算/)

  const sceneSnap = compileChapterScene({
    input: { project: { title: '青云录', style: '古意简洁' }, chapter: { chapter_no: 1, title: '夜探藏经阁', card } },
    scenes: [{ title: '入阁', pov: '顾沉', goal: '取得残卷' }],
    index: 0,
    preceding: '',
    previousEnding: '',
    targetLength: 2000,
  })
  assert.match(sceneSnap.messages[1].content, /禁止当场修炼残卷/)
  assert.match(sceneSnap.messages[1].content, /隐身符仅允许使用一次/)
})

test('genre presets match major fiction genres and provide curated guidance', () => {
  assert.ok(GENRE_PRESETS.length >= 5)
  assert.equal(matchGenrePreset('都市 · 文娱')?.id, 'urban-entertainment')
  assert.equal(matchGenrePreset('中式规则怪谈悬疑')?.id, 'suspense-mystery')
  assert.equal(matchGenrePreset('凡人流修仙')?.id, 'xianxia-fantasy')
  assert.equal(matchGenrePreset('明末权谋历史')?.id, 'historical-drama')
  assert.equal(matchGenrePreset('种田美食日常')?.id, 'slice-of-life-comedy')
  assert.equal(matchGenrePreset('未分类实验体'), null)
})
