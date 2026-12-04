import { computed, reactive, ref, watch } from 'vue'
import { buildEditorAnnotations } from '../utils/editor-annotations.js'

/**
 * 编辑器正文视觉标注（朱雀标疑段 / 本地节奏病灶 / 受保护原文）状态与数据联动。
 */
export function useEditorialAnnotations({
  appService,
  project,
  activeChapter,
  editorText,
  zhuqueOpen,
  showToast,
}) {
  const chapterZhuqueResult = ref(null)
  const chapterProtections = ref([])
  const annotationLayers = reactive({ zhuque: true, rhythm: true, protections: true })

  const editorAnnotations = computed(() => buildEditorAnnotations({
    text: editorText.value,
    zhuqueResult: chapterZhuqueResult.value,
    protections: chapterProtections.value,
    showZhuque: annotationLayers.zhuque,
    showRhythm: annotationLayers.rhythm,
    showProtections: annotationLayers.protections,
  }))

  async function refreshChapterAnnotations(projectId = project.id, chapterId = activeChapter.value?.id) {
    if (!projectId || !chapterId) {
      chapterZhuqueResult.value = null
      chapterProtections.value = []
      return
    }
    try {
      const [zhuque, protections] = await Promise.all([
        appService.getZhuqueDetection({ projectId, chapterId }).catch(() => null),
        appService.listProtections({ projectId, chapterId }).catch(() => []),
      ])
      if (project.id !== projectId || activeChapter.value?.id !== chapterId) return
      chapterZhuqueResult.value = zhuque?.result || null
      chapterProtections.value = Array.isArray(protections) ? protections : []
    } catch {
      // 忽略视觉标注辅助数据拉取失败，不影响正文编辑
    }
  }

  function handleAnnotationClick(item) {
    if (item?.label) showToast(`${item.label}：已选中该段，可直接在浮层发起局部改稿`)
  }

  watch(() => [project.id, activeChapter.value?.id, zhuqueOpen.value], ([pid, cid]) => {
    void refreshChapterAnnotations(pid, cid)
  }, { immediate: true })

  return {
    annotationLayers,
    chapterZhuqueResult,
    chapterProtections,
    editorAnnotations,
    refreshChapterAnnotations,
    handleAnnotationClick,
  }
}
