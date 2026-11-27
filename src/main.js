import { createApp } from 'vue'
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker'
import JsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker'
import App from './App.vue'
import { dialogEscape } from './composables/dialog-escape.js'
import './styles.css'
import './design-system.css'

globalThis.MonacoEnvironment = {
  getWorker(_moduleId, label) {
    return label === 'json' ? new JsonWorker() : new EditorWorker()
  },
}

createApp(App).directive('dialog-escape', dialogEscape).mount('#app')
