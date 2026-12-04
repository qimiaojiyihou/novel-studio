import { ref } from 'vue'

function planningSection(sectionLabel = '') {
  return { '故事基础': 'foundation', '人物与关系': 'characters', '世界观': 'world', '结构规划': 'outline' }[sectionLabel] || 'foundation'
}

function currentPlanningValue(center, planning = {}) {
  if (planning.targetType === 'document') return String(center.documents?.[planning.targetId]?.content?.[planning.fieldKey] ?? '')
  if (planning.targetType === 'entity') {
    const entity = [...(center.characters || []), ...(center.worldElements || []), ...(center.volumes || [])].find((item) => item.id === planning.targetId)
    return planning.fieldKey === 'title' ? String(entity?.title || '') : String(entity?.data?.[planning.fieldKey] ?? '')
  }
  const chapter = (center.chapters || []).find((item) => item.id === planning.targetId)
  if (planning.fieldKey === 'title') return String(chapter?.title || '')
  if (planning.fieldKey === 'card') return JSON.stringify(chapter?.card || {})
  if (planning.fieldKey === 'scenePlan') return String(chapter?.scenePlan || '')
  return String(chapter?.card?.[planning.fieldKey] ?? '')
}

/**
 * 生成历史面板、项目用量统计汇总与历史记录一键重试状态管理。
 */
export function useGenerationHistory({
  appService,
  project,
  activeChapter,
  activeChapterId,
  workspaceView,
  activeTab,
  settingsOpen,
  runningTask,
  generationCancelPending,
  streamPreview,
  runtime,
  candidate,
  flushPlanningMemory,
  saveManuscript,
  replaceChapter,
  executionLabel,
  handleGenerationEvent,
  generationErrorMessage,
  setActiveGeneration,
  clearActiveGeneration,
  showToast,
}) {
  const generationHistoryOpen = ref(false)
  const generationHistoryLoading = ref(false)
  const generationRecords = ref([])
  const generationUsageSummary = ref(null)
  const retryingRecordId = ref('')

  async function refreshGenerationHistory() {
    if (!project.id || generationHistoryLoading.value) return
    generationHistoryLoading.value = true
    try {
      const [records, summary] = await Promise.all([
        appService.listGenerationRecords({ projectId: project.id, limit: 150 }),
        appService.getGenerationUsageSummary({ projectId: project.id }).catch(() => null),
      ])
      generationRecords.value = records
      generationUsageSummary.value = summary
    } catch (error) {
      showToast(`读取生成记录失败：${error.message}`)
    } finally {
      generationHistoryLoading.value = false
    }
  }

  async function openGenerationHistory() {
    if (!project.id) return
    try {
      await flushPlanningMemory()
      if (workspaceView.value === 'writing') await saveManuscript({ createRevision: false, source: 'generation-history-open' })
      settingsOpen.value = false
      generationHistoryOpen.value = true
      await refreshGenerationHistory()
    } catch (error) {
      showToast(`打开生成记录失败：${error.message}`)
    }
  }

  async function presentRetriedGeneration(record, result) {
    const request = record.request || {}
    if (record.task === 'chapter') {
      const target = await appService.getWorkspaceChapter({ projectId: project.id, chapterId: request.chapterId || activeChapter.value.id })
      replaceChapter(target)
      activeChapterId.value = target.id
      workspaceView.value = 'writing'
      activeTab.value = 'manuscript'
      candidate.original = target.manuscript || ''
      candidate.content = result.manuscript || ''
      candidate.title = '重试生成的正文候选稿'
      candidate.subtitle = `生成来源：${executionLabel(result)}。确认后才会写入第 ${target.chapter_no} 章。`
      candidate.hint = '重试不会覆盖原稿；请在差异视图中决定是否接受。'
      candidate.language = 'markdown'
      candidate.task = 'chapter'
      candidate.candidateId = ''
      candidate.targetTab = 'manuscript'
      candidate.visible = true
      generationHistoryOpen.value = false
      return
    }
    if (record.task === 'chapter_card' || record.task === 'scene_plan') {
      const target = await appService.getWorkspaceChapter({ projectId: project.id, chapterId: request.chapterId || activeChapter.value.id })
      replaceChapter(target)
      const isCard = record.task === 'chapter_card'
      const originalValue = isCard ? JSON.stringify(target.card || {}) : target.scene_plan || ''
      const generatedValue = isCard ? JSON.stringify(result.card || {}) : result.scenePlan || ''
      const pending = await appService.createPlanningCandidate({
        projectId: project.id, targetType: 'chapter', targetId: target.id,
        fieldKey: isCard ? 'card' : 'scenePlan', fieldLabel: isCard ? '章节卡' : '场景计划',
        originalValue, candidateValue: generatedValue, instruction: request.instruction || '', model: result.model || {},
      })
      activeChapterId.value = target.id
      workspaceView.value = 'writing'
      activeTab.value = isCard ? 'card' : 'scene'
      Object.assign(candidate, {
        original: isCard ? JSON.stringify(target.card || {}, null, 2) : target.scene_plan || '',
        content: isCard ? JSON.stringify(result.card || {}, null, 2) : result.scenePlan || '',
        title: `${isCard ? '章节卡' : '场景计划'}重试候选`,
        subtitle: `生成来源：${executionLabel(result)}。确认后才会替换当前规划。`,
        hint: '候选尚未写入，接受前可以逐行检查差异。', language: isCard ? 'json' : 'markdown',
        task: record.task, candidateId: pending.id, targetTab: isCard ? 'card' : 'scene', visible: true,
      })
      generationHistoryOpen.value = false
      return
    }
    if (record.task === 'planning_field') {
      const planning = request.planning || {}
      if (!planning.targetType || !planning.targetId) throw new Error('这条旧规划记录缺少候选目标信息，请在规划页重新生成')
      const center = await appService.loadPlanningCenter(project.id)
      await appService.createPlanningCandidate({
        projectId: project.id, targetType: planning.targetType, targetId: planning.targetId,
        fieldKey: planning.fieldKey, fieldLabel: planning.fieldLabel,
        originalValue: currentPlanningValue(center, planning), candidateValue: result.text || '',
        instruction: request.instruction || '', model: result.model || {},
      })
      generationHistoryOpen.value = false
      workspaceView.value = planningSection(planning.sectionLabel)
      showToast(`${planning.fieldLabel || '规划'}重试候选已放入规划中心`)
      return
    }
    if (record.task === 'chapter_state_extract' || record.task === 'continuity_audit') {
      await appService.createKnowledgeCandidate({
        projectId: project.id, chapterId: request.chapterId, task: record.task,
        payload: record.task === 'chapter_state_extract' ? result.stateSnapshot : result.audit,
        model: result.model || {},
      })
      generationHistoryOpen.value = false
      workspaceView.value = 'knowledge'
      showToast(record.task === 'chapter_state_extract' ? '章后状态重试候选已放入知识中心' : '连续性审计重试候选已放入知识中心')
    }
  }

  async function retryGenerationRecord(record, modelProfileId = '') {
    if (runningTask.value || retryingRecordId.value) return
    retryingRecordId.value = record.id
    runningTask.value = `retry:${record.task}`
    streamPreview.visible = true
    streamPreview.task = record.task
    streamPreview.status = '正在按原任务参数重新生成…'
    streamPreview.content = ''
    streamPreview.gateway = runtime.mode === 'go-service' ? 'go-service' : 'embedded'
    const generation = appService.retryGeneration(record.id, handleGenerationEvent, modelProfileId)
    setActiveGeneration(generation)
    try {
      const result = await generation.promise
      await presentRetriedGeneration(record, result)
      await refreshGenerationHistory()
      showToast('重试生成完成，已建立新的候选稿')
    } catch (error) {
      showToast(generationErrorMessage(error, '重试生成失败'))
      await refreshGenerationHistory()
    } finally {
      clearActiveGeneration(generation.taskId)
      streamPreview.visible = false
      generationCancelPending.value = false
      retryingRecordId.value = ''
      runningTask.value = ''
    }
  }

  return {
    generationHistoryOpen,
    generationHistoryLoading,
    generationRecords,
    generationUsageSummary,
    retryingRecordId,
    openGenerationHistory,
    refreshGenerationHistory,
    retryGenerationRecord,
  }
}
