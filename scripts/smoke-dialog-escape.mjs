// Run with the same NOVEL_STUDIO_PLAYWRIGHT and NOVEL_STUDIO_BROWSER as the reader smoke tests.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import vue from '@vitejs/plugin-vue'

const { chromium } = await import(process.env.NOVEL_STUDIO_PLAYWRIGHT || 'playwright')
const root = fileURLToPath(new URL('../', import.meta.url))
const entry = root + 'dialog-test-entry.js'
const fixture = `
  import { createApp, ref, h } from 'vue'
  import Zhuque from '/src/components/ZhuqueDetection.vue'
  import Versions from '/src/components/VersionHistory.vue'
  import { dialogEscape } from '/src/composables/dialog-escape.js'
  const zhuque = ref(false), versions = ref(false), restoring = ref(false)
  window.fixture = { zhuque, versions, restoring }
  createApp({ setup: () => () => [
    h('button', { id: 'open', onClick: () => versions.value = true }, '版本'),
    zhuque.value && h(Zhuque, { projectId: 'fixture', chapterId: 'one', onClose: () => zhuque.value = false }),
    h(Versions, { visible: versions.value, restoring: restoring.value, onClose: () => versions.value = false })
  ] }).directive('dialog-escape', dialogEscape).mount('#app')
`
const bundle = await build({
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  root, configFile: false, logLevel: 'error', plugins: [vue(), {
    name: 'dialog-test-entry',
    resolveId(id) { if (id === entry) return entry },
    load(id) { if (id === entry) return fixture },
  }],
  build: { write: false, lib: { entry, formats: ['iife'], name: 'DialogTest' } },
})
const browser = await chromium.launch({ executablePath: process.env.NOVEL_STUDIO_BROWSER || undefined })
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  page.on('pageerror', error => console.error(error))
  await page.setContent('<div id="app"></div><style>.version-backdrop { position:fixed; inset:0; z-index:65 }</style>')
  await page.evaluate(() => {
    let manualCheck = { currentDigest: 'fixture-digest', checkedAt: null, stale: false }
    window.novelStudio = {
      getZhuqueDetection: async () => ({
        configured: false, manualCheck, passed: Boolean(manualCheck.checkedAt),
        sources: manualCheck.checkedAt ? ['manual'] : [],
        result: { stale: true, checkedAt: '2026-11-27T00:00:00Z' },
      }),
      markChapterManuallyChecked: async ({ expectedDigest }) => {
        if (expectedDigest !== manualCheck.currentDigest) throw new Error('wrong manuscript')
        manualCheck = { ...manualCheck, checkedAt: '2026-11-28T00:00:00Z' }
        return manualCheck
      },
      onZhuqueKeysChanged: () => () => {},
    }
  })
  for (const output of bundle[0].output) {
    if (output.fileName.endsWith('.css')) await page.addStyleTag({ content: output.source })
    if (output.type === 'chunk') await page.addScriptTag({ content: output.code })
  }

  await page.locator('#open').click()
  const versions = page.getByRole('dialog', { name: '版本历史' })
  const zhuque = page.getByRole('dialog', { name: '朱雀 AI 检测' })
  await versions.waitFor()
  await page.evaluate(() => { window.fixture.zhuque.value = true })
  await zhuque.getByText('旧稿检测报告', { exact: true }).waitFor()
  await zhuque.getByText('正文在此次朱雀检测后已修改，以下结果对应修改前的正文。', { exact: true }).waitFor()
  assert.equal(await zhuque.getByRole('button', { name: '重新运行朱雀检测', exact: true }).isDisabled(), true)
  await zhuque.getByRole('button', { name: '标记为已人工检测' }).click()
  await zhuque.getByText('本稿检测已通过', { exact: true }).waitFor()
  await zhuque.getByRole('heading', { name: '朱雀检测结果（旧稿）' }).waitFor()
  assert.equal(await zhuque.getByRole('button', { name: '标记为已人工检测' }).count(), 0)
  await zhuque.getByRole('textbox', { name: '密钥名称' }).focus()
  await page.evaluate(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Escape', bubbles: true, isComposing: true,
  })))
  assert.equal(await zhuque.isVisible(), true)
  await page.keyboard.down('Escape')
  await zhuque.waitFor({ state: 'detached' })
  await page.keyboard.down('Escape')
  await page.keyboard.up('Escape')
  assert.equal(await versions.isVisible(), true)

  await page.evaluate(() => { window.fixture.restoring.value = true })
  await page.keyboard.press('Escape')
  assert.equal(await versions.isVisible(), true)
  await page.evaluate(() => { window.fixture.restoring.value = false })
  await page.keyboard.press('Escape')
  await versions.waitFor({ state: 'detached' })
  assert.equal(await page.locator('#open').evaluate(el => el === document.activeElement), true)
  console.log('PASS: Zhuque input, IME, stacked dialogs, held Escape, busy guard, opener focus')
} finally {
  await browser.close()
}
