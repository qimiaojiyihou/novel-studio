const topicBreak = /^(?:对了[，,]|换个话题|说到别的)|(?:第二天|次日|几天后|话题一转|转过天)/

export function dialogueTurns(chunk) {
  return Array.from(chunk.matchAll(/“([^“”\n]{1,350})”|「([^「」\n]{1,350})」|『([^『』\n]{1,350})』|"([^"\n]{1,350})"/gu), match => ({
    start: match.index, end: match.index + match[0].length, words: (match[1] ?? match[2] ?? match[3] ?? match[4]).trim(),
  }))
}

export function connected(chunk, a, b) {
  if (b.start - a.end > 100) return false
  const gap = chunk.slice(a.end, b.start)
  // A speech tag inside one line often splits one speaker's sentence into two quotes.
  if (!gap.includes('\n') && /(?:说|道|答|接着|继续)[^。！？]{0,8}[，,]$/u.test(gap.trim())) return false
  return !/(?:^|\n)\s*[*＊—-]{3,}\s*(?:\n|$)/u.test(gap) && !topicBreak.test(gap) && !topicBreak.test(b.words)
}

const MEDIA_SOURCE_ACTIVE_RE = new RegExp([
  '(?:手机|屏幕|聊天记录|短信|微信|弹幕|视频|电影|电视|电视剧|老剧|短剧|广播|喇叭|字幕|录屏|语音条|书上|纸上|字条|网页|帖子里|评论区|消息)[^。！？\\n]{0,28}(?:里|上|中|正|正在|弹出|传来|响起|播着|播放|写着|显示|台词|念道|说道|响出|发来|刷出)',
  '(?:点开|打开|举着|盯着|看着|拿起|掏出|解锁|翻开|扫了眼|瞥了眼|看见|看到|只见)[^，。！？\\n]{0,12}(?:手机|屏幕|视频|老剧|短剧|电视|聊天记录|弹幕|微信|短信|消息|台词|字幕|字条|语音)',
  '(?:两行|几行|一条|两条|几条|一行|那条|新)?(?:消息|短信|微信|聊天记录|台词|弹幕|字幕|评论|回复|语音)[：:…\\s]*$',
].join('|'), 'gu')
const MEDIA_ENDED_OR_SHIFTED_RE = /(?:看完|听完|刷完|读完|关掉|关上|锁上|挂断|收起|放下|扔下|退出)[^，。！？\n]{0,8}(?:电视|电视剧|老剧|短剧|手机|屏幕|视频|电影|广播|电脑|平板|微信|消息|聊天记录|网页|书|报纸)|(?:走出|走进|步入|离开)[^，。！？\n]{1,8}|(?:抬头看|转头看|冲旁边|对身旁|朝身旁)/gu
const SOLO_MIMIC_CONTEXT_RE = /(?:模仿|学着|自言自语|自问自答|一人分饰|捏着嗓子|换回自己的|压低嗓子学|接着又(?:说|问|答|念|学)|自己(?:答|回|接)道)/u

function lastMatchEnd(regex, text) {
  let last = -1
  for (const m of text.matchAll(regex)) {
    last = m.index + m[0].length
  }
  return last
}

function isMediaOrSoloContext(text, a, b, prevEnd = 0) {
  const wideBefore = text.slice(Math.max(0, a.start - 160), a.start)
  const localLead = text.slice(Math.max(prevEnd, a.start - 48), a.start).split(/[。！？!?\n]/u).at(-1) || ''
  const gap = text.slice(a.end, b.start)
  const mediaWindow = wideBefore + '\n' + gap
  // Decide by timeline order: only treat as media quote when the most recent state before
  // the dialogue is active media display/reading/playback rather than finishing or moving away.
  const lastActiveEnd = lastMatchEnd(MEDIA_SOURCE_ACTIVE_RE, mediaWindow)
  if (lastActiveEnd >= 0) {
    const lastEndedEnd = lastMatchEnd(MEDIA_ENDED_OR_SHIFTED_RE, mediaWindow)
    if (lastActiveEnd > lastEndedEnd) return true
  }
  if (SOLO_MIMIC_CONTEXT_RE.test(localLead + '\n' + gap)) return true
  return false
}

function isStandaloneUtterance(text, turn) {
  // Either carries speech punctuation, or stands on its own line / after a colon rather than an inline quoted noun.
  if (/[。！？!?…，,]/u.test(turn.words)) return true
  const before = text.slice(Math.max(0, turn.start - 20), turn.start)
  const after = text.slice(turn.end, Math.min(text.length, turn.end + 6))
  const startsClean = turn.start === 0 || /(?:^|\n|[：:]\s*)$/u.test(before)
  const endsClean = !after || /^\s*(?:\n|$)/u.test(after)
  return startsClean && endsClean
}

function hasConnectedLiveDialogue(text, turns = dialogueTurns(text)) {
  for (let i = 1; i < turns.length; i++) {
    const a = turns[i - 1], b = turns[i]
    if (!connected(text, a, b) || a.words.length < 2 || b.words.length < 2) continue
    if (!isStandaloneUtterance(text, a) || !isStandaloneUtterance(text, b)) continue
    if (isMediaOrSoloContext(text, a, b, turns[i - 2]?.end || 0)) continue
    const gap = text.slice(a.end, b.start)
    if (/没(?:有)?笑|苦笑|沉下脸|大怒|悲痛|追杀|插翅难逃/u.test(gap + b.words)) continue
    return true
  }
  return false
}

// Banter needs a live two-person exchange. Figurative narration such as “历史爱开玩笑”,
// quoted names of objects, solo mimicry, and screen/media quotes do not count as live banter.
export function banterExchange(text, turns = dialogueTurns(text)) {
  const teasingTag = /(?:打趣|调侃|笑骂|揶揄|半开玩笑)(?:着|了句|了一句|地|的|道|说|问|开口)*[，,:：]\s*$/u
  const comeback = /(?:你哪天没|少贫|就你(?:嘴甜|嘴贫)|又拿我(?:寻开心|开涮)|还给你颁个奖|跟你开玩笑的)/u
  for (let i = 1; i < turns.length; i++) {
    const a = turns[i - 1], b = turns[i]
    if (!connected(text, a, b) || a.words.length < 2 || b.words.length < 2) continue
    if (!isStandaloneUtterance(text, a) || !isStandaloneUtterance(text, b)) continue
    if (isMediaOrSoloContext(text, a, b, turns[i - 2]?.end || 0)) continue
    const lead = text.slice(Math.max(turns[i - 2]?.end || 0, a.start - 48), a.start).split(/[。！？!?\n]/u).at(-1)
    const gap = text.slice(a.end, b.start)
    if (/没(?:有)?笑|苦笑|沉下脸|大怒|悲痛|追杀|插翅难逃/u.test(gap + b.words)) continue
    const echoesFirstTurn = [...a.words.matchAll(/(?=([\p{Script=Han}]{2}))/gu)].some(m => b.words.includes(m[1]))
    if (!comeback.test(b.words) && !(teasingTag.test(lead) && echoesFirstTurn)) continue
    return text.slice(a.start - lead.length, b.end).trim()
  }
  return ''
}

// Only flag stale auto-banter samples that lack ANY connected live dialogue exchange
// (e.g. figurative narration “历史爱开玩笑” with a single quote). Author-confirmed or manual
// samples are always preserved.
export function isUnmatchedAutoBanter(sample) {
  if (sample.confirmed || sample.manual) return false
  if (sample.use !== '轻松打趣' || !sample.label?.startsWith('自动选段 · ')) return false
  return !banterExchange(sample.text) && !hasConnectedLiveDialogue(sample.text)
}

// Scene openings are boundaries for goal inference. Keep “明早交接” and
// “昨晚借过钥匙” inside the scene when they describe deadlines or backstory.
export function sceneUnits(text) {
  return text.split(/\n\s*\n|(?:^|(?<=[。！？!?；;，,\n”」]))\s*(?:第[二三四五六七八九十\d]+天|次日|翌日|隔(?:天|日)|几天后|数日后|与此同时|镜头(?:转到|切到)|场景切换|另一边[，,]|(?:在)?(?:[一二三四五六七八九十\d]+号|[东西南北])(?:库房?|仓库|车间)(?:里|内)[，,]|(?:在|来到|转到)另一个(?:县|市|镇|村|车间|剧团))/u)
}

function precedingSpeakerAction(scene, previousEnd, start) {
  // The last clause before a quotation identifies a visible speaker/action.
  const context = scene.slice(previousEnd, start).trim().replace(/[：:]$/, '')
  const clause = context.split(/[。！？!?；;\n]/u).at(-1)?.trim() || ''
  return clause.match(/^([\p{Script=Han}]{1,8}?)(?:把|将|拿|递|推|缩|收|指|抬|低|问|答|说|摇|点|放|转|合|摊|按|抽|翻|拔)/u)?.[1] || ''
}

// Use the kind of information asked for and a concrete, incompatible reply.
// “陈姐六点送的” still answers who; an unrelated action alone proves nothing.
function deflectedReply(question, answer) {
  if (!/[？?]/u.test(question) || /还有|还有谁|几点|何时|多久|什么时候/.test(question)) return false
  if (!/谁|哪位|叫什么|什么名字|哪一个人/.test(question)) return false
  return /^(?:(?:那|这|最后一|末|早|晚)?(?:班)?(?:船|车)|衣裳|衣服|东西|包裹|钥匙|快递|末班船|末班车)?(?:[零〇两一二三四五六七八九十\d]{1,4}(?:点|时|分钟)|明早|天亮|下班前|马上|一会儿|等会儿)(?:[半钟左右前后才就能会再到还送开走回发取来给了的]{0,12})[。！!…]?$/.test(answer) &&
    !/(?:是|姓|叫|师傅|老师|[姐哥叔姨婶伯爷爸妈]|来的|送的|拿的|我|本人)/.test(answer)
}

export function hasDeflectedExchange(scene) {
  const turns = dialogueTurns(scene)
  return turns.some((reply, i) => {
    if (!i || !deflectedReply(turns[i - 1].words, reply.words)) return false
    const question = turns[i - 1]
    if (!connected(scene, question, reply)) return false
    const first = precedingSpeakerAction(scene, turns[i - 2]?.end || 0, question.start)
    const second = precedingSpeakerAction(scene, question.end, reply.start)
    return Boolean(first && second && first !== second && !/^(?:自己|接着|又|然后)$/.test(second))
  })
}
