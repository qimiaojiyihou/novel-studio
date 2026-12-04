// 主流题材创作预设目录：提供不侵入底层核心规则的题材节奏与表达建议。

export const GENRE_PRESETS = Object.freeze([
  {
    id: 'urban-entertainment',
    name: '都市 · 文娱职场',
    keywords: ['都市', '文娱', '职场', '娱乐圈', '直播', '商战'],
    guidance: '突出身份反差、行业现实利益和关系推拉；专业环节保留 1–3 个改变判断的硬细节，用结果和旁人反应兑现爽点，避免空喊行业口号。',
    recommendedAddons: ['addon-dialogue-subtext', 'addon-distinct-voices', 'addon-character-agency'],
  },
  {
    id: 'suspense-mystery',
    name: '悬疑 · 推理惊悚',
    keywords: ['悬疑', '推理', '刑侦', '惊悚', '怪谈', '规则', '密室'],
    guidance: '严格守住信息不对称与线索公平原则；关键证物和规则条件必须有现场依据，压迫感来自时间/空间收紧与选择代价，而非反复形容害怕。',
    recommendedAddons: ['addon-knowledge-boundary', 'addon-fair-suspense', 'addon-object-state'],
  },
  {
    id: 'xianxia-fantasy',
    name: '仙侠 · 玄幻奇幻',
    keywords: ['仙侠', '玄幻', '修仙', '奇幻', '武侠', '西幻'],
    guidance: '境界、功法、灵物与宗门规则须稳定可验证，越阶或破局必须付出清晰资源、伤势或因果代价；打斗重空间博弈与招式因果，不堆砌空泛形容词。',
    recommendedAddons: ['addon-no-free-progress', 'addon-action-legibility', 'addon-spatial-continuity'],
  },
  {
    id: 'historical-drama',
    name: '历史 · 权谋正剧',
    keywords: ['历史', '架空历史', '权谋', '朝堂', '战争', '古代'],
    guidance: '制度、礼制、交通通讯耗时与各方派系利益形成真实约束；对白讲究分寸、潜台词与留白，避免现代口语和无成本翻盘。',
    recommendedAddons: ['addon-dialogue-subtext', 'addon-time-continuity', 'addon-character-agency'],
  },
  {
    id: 'slice-of-life-comedy',
    name: '轻喜 · 日常种田',
    keywords: ['日常', '轻喜', '种田', '美食', '治愈', '经营'],
    guidance: '用具体生活细节、人物小算盘和熟人互动建立趣味；保持节奏轻快与关系温度，避免强行制造狗血冲突或尬玩网络热梗。',
    recommendedAddons: ['addon-concrete-detail', 'addon-interruptions', 'addon-emotional-restraint'],
  },
])

export function matchGenrePreset(genre = '') {
  const source = String(genre || '').trim()
  if (!source) return null
  return GENRE_PRESETS.find((preset) => preset.keywords.some((kw) => source.includes(kw))) || null
}
