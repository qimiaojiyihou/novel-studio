<template>
  <div ref="editorRoot" class="novel-editor" :class="{ 'is-readonly': !editable }"></div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { defaultKeymap, indentWithTab, history, historyKeymap } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { getSearchQuery, openSearchPanel, search, searchKeymap, searchPanelOpen } from '@codemirror/search'
import { Compartment, EditorSelection, EditorState, StateEffect, StateField } from '@codemirror/state'
import { Decoration, keymap, EditorView } from '@codemirror/view'
import { collectSearchMatches, editorSearchStatus, searchTargetForSelection } from '../utils/editor-search.js'

const props = defineProps({
  modelValue: { type: String, default: '' },
  documentId: { type: String, default: '' },
  editable: { type: Boolean, default: true },
  annotations: { type: Array, default: () => [] },
})

const emit = defineEmits(['update:modelValue', 'selection-change', 'annotation-click'])
const editorRoot = ref(null)
let view
let updatingFromParent = false
let currentDocumentId = ''
let lastSearchSignature = ''
const editableCompartment = new Compartment()

const setAnnotationsEffect = StateEffect.define()

function buildDecorationSet(annotations, docLength) {
  const ranges = []
  for (const item of Array.isArray(annotations) ? annotations : []) {
    const from = Math.max(0, Math.min(Number(item?.from) || 0, docLength))
    const to = Math.max(from, Math.min(Number(item?.to) || 0, docLength))
    if (to <= from) continue
    const className = item.kind === 'protected'
      ? 'cm-annotation-protected'
      : item.kind === 'zhuque-ai'
        ? 'cm-annotation-zhuque-ai'
        : item.kind === 'zhuque-suspected'
          ? 'cm-annotation-zhuque-suspected'
          : 'cm-annotation-rhythm'
    ranges.push(Decoration.mark({
      class: `cm-editorial-annotation ${className}`,
      attributes: {
        title: [item.label, item.detail].filter(Boolean).join(' · '),
        'data-annotation-id': String(item.id || ''),
      },
    }).range(from, to))
  }
  return Decoration.set(ranges, true)
}

const annotationField = StateField.define({
  create(state) {
    return buildDecorationSet(props.annotations, state.doc.length)
  },
  update(decorations, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setAnnotationsEffect)) return buildDecorationSet(effect.value, tr.state.doc.length)
    }
    return tr.docChanged ? decorations.map(tr.changes) : decorations
  },
  provide: (field) => EditorView.decorations.from(field),
})

const writingTheme = EditorView.theme({
  '&': { backgroundColor: 'transparent', color: 'var(--ink)', height: '100%' },
  '.cm-scroller': { overflow: 'auto', fontFamily: 'var(--font-body)', padding: '20px 0 120px' },
  '.cm-content': { maxWidth: '780px', margin: '0 auto', padding: '24px 36px', fontSize: '16px', lineHeight: '1.85', caretColor: 'var(--copper)' },
  '.cm-line': { padding: '0' },
  '.cm-focused': { outline: 'none' },
  '.cm-selectionBackground, .cm-focused .cm-selectionBackground': { backgroundColor: 'var(--selection) !important' },
  '.cm-cursor': { borderLeftColor: 'var(--copper)', borderLeftWidth: '2px' },
  '.cm-search': { backgroundColor: 'var(--paper-deep)', border: '1px solid var(--line)', padding: '8px' },
  '.cm-searchMatch': { backgroundColor: 'rgba(244, 196, 74, .38)', borderRadius: '3px', outline: '1px solid rgba(176, 122, 16, .32)' },
  '.cm-searchMatch-selected': { backgroundColor: 'rgba(245, 164, 48, .64) !important', outline: '2px solid rgba(150, 91, 5, .6)' },
  '.novel-search-status': { display: 'inline-flex', minWidth: '58px', justifyContent: 'center', margin: '0 4px', color: 'var(--ink-soft)', fontSize: '12px', fontWeight: '700' },
  '.novel-search-status.is-empty, .novel-search-status.is-invalid': { color: 'var(--danger, #a54a42)' },
  '.cm-editorial-annotation': { borderRadius: '2px', cursor: 'pointer', transition: 'background-color .15s ease' },
  '.cm-annotation-protected': { backgroundColor: 'rgba(54, 128, 108, .12)', boxShadow: 'inset 2px 0 0 rgba(42, 118, 98, .65)' },
  '.cm-annotation-zhuque-ai': { backgroundColor: 'rgba(196, 76, 56, .18)', borderBottom: '1px solid rgba(196, 76, 56, .55)' },
  '.cm-annotation-zhuque-suspected': { backgroundColor: 'rgba(216, 146, 42, .16)', borderBottom: '1px dashed rgba(188, 120, 26, .55)' },
  '.cm-annotation-rhythm': { textDecoration: 'underline wavy rgba(178, 104, 34, .75)', textUnderlineOffset: '3px' },
  '.cm-gutters': { display: 'none' },
}, { dark: false })

function searchSignature(query) {
  return JSON.stringify([query.search, query.caseSensitive, query.regexp, query.wholeWord])
}

function renderSearchFeedback({ reveal = false } = {}) {
  if (!view || !searchPanelOpen(view.state)) {
    lastSearchSignature = ''
    return
  }
  const panel = editorRoot.value?.querySelector('.cm-search')
  const input = panel?.querySelector('input[name="search"]')
  if (!panel || !input) return
  const query = getSearchQuery(view.state)
  const matches = collectSearchMatches(view.state, query)
  if (reveal && matches.ranges.length) {
    const target = searchTargetForSelection(matches.ranges, view.state.selection.main)
    if (target && (target.from !== view.state.selection.main.from || target.to !== view.state.selection.main.to)) {
      view.dispatch({
        selection: EditorSelection.single(target.from, target.to),
        effects: EditorView.scrollIntoView(target.from, { y: 'center' }),
        userEvent: 'select.search',
      })
    }
  }
  const status = editorSearchStatus(query, matches.ranges, view.state.selection.main, matches.truncated)
  let element = panel.querySelector('.novel-search-status')
  if (!element) {
    element = document.createElement('span')
    element.className = 'novel-search-status'
    element.setAttribute('role', 'status')
    element.setAttribute('aria-live', 'polite')
    input.insertAdjacentElement('afterend', element)
  }
  element.textContent = status.text
  element.className = `novel-search-status is-${status.state}`
  for (const button of panel.querySelectorAll('button[name="next"], button[name="prev"], button[name="select"]')) {
    button.disabled = !matches.ranges.length
  }
}

function updateSearchFeedback(update) {
  if (!searchPanelOpen(update.state)) {
    lastSearchSignature = ''
    return
  }
  const query = getSearchQuery(update.state)
  const signature = searchSignature(query)
  const reveal = Boolean(query.search && query.valid && signature !== lastSearchSignature)
  lastSearchSignature = signature
  queueMicrotask(() => renderSearchFeedback({ reveal }))
}

function createState(value) {
  return EditorState.create({
    doc: value,
    extensions: [
      markdown(),
      history(),
      search({ top: true }),
      EditorState.phrases.of({
        'Find': '查找', 'Replace': '替换', 'next': '下一个', 'previous': '上一个',
        'all': '选择全部', 'match case': '区分大小写', 'regexp': '正则表达式',
        'by word': '全词匹配', 'replace': '替换', 'replace all': '全部替换', 'close': '关闭查找',
      }),
      EditorView.lineWrapping,
      keymap.of([
        { key: 'Mod-f', run: openSearchPanel, scope: 'editor search-panel' },
        { key: 'Ctrl-f', run: openSearchPanel, scope: 'editor search-panel' },
        ...searchKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab,
      ]),
      writingTheme,
      annotationField,
      EditorView.domEventHandlers({
        click(event, editorView) {
          const target = event.target?.closest?.('[data-annotation-id]')
          const id = target?.getAttribute?.('data-annotation-id')
          if (!id) return false
          const item = (props.annotations || []).find((entry) => String(entry.id) === id)
          if (!item) return false
          const from = Math.max(0, Math.min(item.from, editorView.state.doc.length))
          const to = Math.max(from, Math.min(item.to, editorView.state.doc.length))
          if (to > from) {
            editorView.dispatch({
              selection: EditorSelection.single(from, to),
              effects: EditorView.scrollIntoView(from, { y: 'center' }),
            })
            emit('annotation-click', item)
          }
          return false
        },
      }),
      editableCompartment.of(EditorView.editable.of(props.editable)),
      EditorView.updateListener.of((update) => {
        updateSearchFeedback(update)
        if (update.docChanged && !updatingFromParent) {
          emit('update:modelValue', update.state.doc.toString())
        }
        if (update.selectionSet || update.docChanged) {
          const searchSelection = update.transactions.some((transaction) => transaction.isUserEvent('select.search'))
          const selection = update.state.selection.main
          const start = view?.coordsAtPos(selection.from)
          const end = view?.coordsAtPos(selection.to)
          emit('selection-change', {
            from: selection.from,
            to: selection.to,
            text: update.state.sliceDoc(selection.from, selection.to),
            source: searchSelection ? 'search' : 'editor',
            coords: start && end ? {
              left: Math.min(start.left, end.left),
              right: Math.max(start.right, end.right),
              top: start.top,
              bottom: Math.max(start.bottom, end.bottom),
            } : null,
          })
        }
      }),
    ],
  })
}

onMounted(() => {
  view = new EditorView({ state: createState(props.modelValue), parent: editorRoot.value })
  currentDocumentId = props.documentId
  renderSearchFeedback()
})

watch(() => [props.documentId, props.modelValue], ([documentId, value]) => {
  if (!view) return
  if (documentId !== currentDocumentId) {
    currentDocumentId = documentId
    lastSearchSignature = ''
    view.setState(createState(value))
    return
  }
  if (value === view.state.doc.toString()) return
  updatingFromParent = true
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } })
  updatingFromParent = false
})

watch(() => props.editable, (value) => {
  if (!view) return
  view.dispatch({ effects: editableCompartment.reconfigure(EditorView.editable.of(value)) })
})

watch(() => props.annotations, (value) => {
  if (!view) return
  view.dispatch({ effects: setAnnotationsEffect.of(value || []) })
}, { deep: true })

onBeforeUnmount(() => view?.destroy())

defineExpose({
  focus: () => view?.focus(),
  find: () => view && openSearchPanel(view),
  getText: () => view?.state.doc.toString() || '',
  selectRange: (from, to) => {
    if (!view) return
    const start = Math.max(0, Math.min(Number(from) || 0, view.state.doc.length))
    const end = Math.max(start, Math.min(Number(to) || 0, view.state.doc.length))
    view.dispatch({ selection: EditorSelection.single(start, end), effects: EditorView.scrollIntoView(start, { y: 'center' }) })
    view.focus()
  },
})
</script>
