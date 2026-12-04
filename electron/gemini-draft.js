import { proseLengthRange } from './prose-polish.js'

export const GEMINI_SCENE_DRAFT_PROFILE = 'gemini-choice-led'

const GEMINI_PROSE_DIRECTION = [
  '把篇幅用在人物发现、误判和改主意的过程。对白先回答或回避眼前的问题，让对手的下一句决定还需交代什么。',
  '角色用手艺观察时，选一个他确实看见的异常，写这个异常怎么影响他的判断。现场没有人需要听推导时，写他接下来做什么。',
  '用人物能触到、看错或顺手处理的细节表现过日子。道具随动作落位，章末停在最后一个动作或变化。',
  '发现异样时，依次写人物察觉的征兆和终于辨认出的东西。选能让他改变判断的细节，让这次变化留一点空当。',
].join('\n')

export function geminiDraftProfile({ task, sourceMode, provider, model, revision, sceneCount = 0, lengthRange, instruction } = {}) {
  if (task !== 'chapter' || sourceMode !== 'plan' || provider !== 'antigravity'
      || !/^gemini(?:-|$)/i.test(String(model || '')) || revision || sceneCount > 3) return null

  const authorLength = proseLengthRange(instruction)
  const authorTarget = authorLength.maximum && Math.round((authorLength.minimum + authorLength.maximum) / 2)
  if ((authorTarget || lengthRange?.target || 0) > 3000) return null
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
