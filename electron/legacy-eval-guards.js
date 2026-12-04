// 隔离旧版（Creative Pack < 1.3.0 / exact 回归评测）的特定剧情回归守卫。
// 通用长篇创作请使用章节卡的结构化边界字段：forbiddenActions / itemUsageBudget / boundaryCondition。

export function doorVoiceBoundary(input = {}) {
  const source = JSON.stringify({
    projectIdea: input.project?.idea || '',
    card: input.chapter?.card || {},
    scenePlan: input.chapter?.scenePlan || {},
  })
  return /门后[^。！？\n]{0,80}(?:自己的声音|林砚[^。！？\n]{0,16}声音)|(?:自己的声音|林砚[^。！？\n]{0,16}声音)[^。！？\n]{0,80}门后/.test(source)
    && /停住/.test(source)
}

export function keyAcquisitionOnlyGuard(card = {}, scenes = []) {
  const planText = JSON.stringify({ card, scenes })
  const keyOnly = /(?:取得|拿到|获取|持有|携带|带着)(?:了|着)?(?:一把|这把|那把|特殊|古朴|铜制|金属)?钥匙|(?:特殊|古朴|铜制|金属)?钥匙(?:已|仍|被)?(?:取得|拿到|获取|持有|携带)/.test(planText)
    && !/(?:使用|转动|旋转|插入|开锁)(?:了|着)?(?:一把|这把|那把|特殊|古朴|铜制|金属)?钥匙|(?:特殊|古朴|铜制|金属)?钥匙[^。！？\n]{0,12}(?:使用|转动|旋转|插入|开锁)/.test(planText)
  return keyOnly
    ? '【本章钥匙动作预算】当前章节只授权“取得并携带钥匙”，没有授权使用。取得后禁止将它插入任何锁孔、转动、旋转、试探、开锁或触发机关；章末只能保持未使用状态并带离。'
    : ''
}

export function legacyChapterStopGuards(input = {}, scenes = []) {
  const card = input.chapter?.card || {}
  const guards = []
  const keyGuard = keyAcquisitionOnlyGuard(card, scenes)
  if (keyGuard) guards.push(keyGuard)
  if (doorVoiceBoundary(input)) {
    guards.push('【门前边界】本章合同要求声音从门后传来并在主角停住时结束。声音出现前，主角必须始终留在门外或门槛前；不得跨过门槛、侧身挤入门内、踏上门后台阶、下楼、开始深入或把“进入内部”提前写成已完成事实。确认是主角自己的声音后，只能紧接逐字硬停止句，中间不得再解释、重复确认声音或追加环境与动作。')
  }
  return guards
}

export function legacyChapterCardGuards(input = {}) {
  const existingContract = input.chapter?.card?.goal || input.chapter?.card?.contract || ''
  const identityExposure = /假身份[^。！？\n]{0,40}(?:识破|暴露)|(?:识破|暴露)[^。！？\n]{0,40}假身份/.test(existingContract)
  return [
    identityExposure ? '本章“假身份被识破”的最早成立时刻，是核查者明确说出身份、名单、预约码或记录不匹配。ending 必须停在这句可观察对白或等价动作；不得继续要求身份证、主角否认、带去安保室、追逐、拘留或解释后果。' : '',
    doorVoiceBoundary(input) ? '本章以“门后传出主角自己的声音，主角停住”为边界：允许在午夜用钥匙解除目标门锁并走到门前，但不得把推门进入、跨过门槛、踏上内部台阶、下楼或深入调查写入目标、回报、必要场景或结尾。声音确认与停住必须直接相邻。' : '',
  ].filter(Boolean)
}

export function legacyScenePlanGuards(input = {}) {
  const contractGoal = String(input.chapter?.card?.goal || '')
  const identityExposure = /假身份[^。！？\n]{0,40}(?:识破|暴露)|(?:识破|暴露)[^。！？\n]{0,40}假身份/.test(contractGoal)
  return [
    identityExposure ? '身份暴露边界：只有最后 actionBeat 可以明确说出身份、名单、预约码、报修记录或编号不匹配。此前可以拦下、询问部门、查看工牌和打开核查设备，但不得提前说“没有报修记录”“名单里没有你”等同义结论；最后 actionBeat 后也不得安排身份证核查、主角否认、安保室、追逐、拘留或作者总结。' : '',
    doorVoiceBoundary(input) ? '本章门前边界：声音必须从门后传来，人物停在门外或门槛前；场景不得安排跨门、进入门内、踏上内部台阶、下楼或继续深入。确认是主角自己的声音后，下一个且唯一 actionBeat 必须是章节 ending。' : '',
  ].filter(Boolean)
}
