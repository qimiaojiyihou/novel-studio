// Each registered backdrop covers the viewport. Hit-testing respects actual CSS
// stacking contexts, including dialogs opened from inside another component.
const dialogs = new Map()

export function topDialog() {
  return document.elementsFromPoint(window.innerWidth / 2, window.innerHeight / 2)
    .find(element => dialogs.has(element))
}

function onKeydown(event) {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.keyCode === 229) return
  const dialog = topDialog()
  if (!dialog) return
  event.preventDefault()
  event.stopPropagation()
  // Holding Escape should never dismiss the dialog underneath the first one.
  if (!event.repeat) dialogs.get(dialog).close?.()
}

export const dialogEscape = {
  mounted(element, { value }) {
    if (!dialogs.size) document.addEventListener('keydown', onKeydown)
    dialogs.set(element, { close: value, opener: document.activeElement })
    if (element === topDialog() && !element.contains(document.activeElement)) {
      element.tabIndex = -1
      const target = element.querySelector('[autofocus]') || element
      target.focus({ preventScroll: true })
    }
  },
  updated(element, { value }) {
    dialogs.get(element).close = value
  },
  beforeUnmount(element) {
    const { opener } = dialogs.get(element)
    dialogs.delete(element)
    if (!dialogs.size) document.removeEventListener('keydown', onKeydown)
    if (element.contains(document.activeElement) && opener?.isConnected) opener.focus({ preventScroll: true })
  },
}
