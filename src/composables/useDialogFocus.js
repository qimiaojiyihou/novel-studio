import { nextTick, onBeforeUnmount, onMounted } from 'vue'
import { topDialog } from './dialog-escape.js'

// Keep Tab navigation inside the active dialog.
export function useDialogFocus(panel) {
  let disposed = false
  const focusable = () => [...(panel.value?.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]') || [])]
    .filter(element => element.getClientRects().length && element.tabIndex >= 0)
  function onKeydown(event) {
    if (event.key !== 'Tab' || event.defaultPrevented || !panel.value || !topDialog()?.contains(panel.value)) return
    const items = focusable(), first = items[0], last = items.at(-1)
    if (!first) { event.preventDefault(); panel.value.focus(); return }
    if (!panel.value.contains(document.activeElement) || (event.shiftKey && document.activeElement === first)) {
      event.preventDefault(); (event.shiftKey ? last : first).focus()
    } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
  }
  onMounted(async () => {
    await nextTick()
    if (disposed) return
    if (topDialog()?.contains(panel.value)) focusable()[0]?.focus()
    document.addEventListener('keydown', onKeydown)
  })
  onBeforeUnmount(() => {
    disposed = true
    document.removeEventListener('keydown', onKeydown)
  })
}
