import test from 'node:test'
import assert from 'node:assert/strict'
import { win32 as path } from 'node:path'
import { findWindowsAntigravity } from '../electron/antigravity-desktop.js'

const env = { LOCALAPPDATA: 'C:/Users/读者/AppData/Local', APPDATA: 'C:/Users/读者/AppData/Roaming', ProgramFiles: 'C:/Program Files' }
const installed = path.join(env.LOCALAPPDATA, 'Programs/Antigravity/Antigravity.exe')
const shortcut = path.join(env.APPDATA, 'Microsoft/Windows/Start Menu/Programs/Antigravity.lnk')
function fixture(exe, name, linkTarget) {
  return findWindowsAntigravity({ env,
    existsSync: file => file === exe || (file === shortcut && Boolean(linkTarget)),
    readShortcutLink: () => ({ target: linkTarget }),
    readFileSync: file => {
      assert.equal(file, path.join(path.dirname(exe), 'resources/app.asar/package.json'))
      return JSON.stringify({ name })
    },
  })
}
test('Windows finds the standalone installation, including a relocated Start menu target', () => {
  assert.equal(fixture(installed, 'antigravity'), installed)
  const custom = path.join('D:/我的应用', 'Antigravity.exe')
  assert.equal(fixture(custom, 'Antigravity', custom), custom)
})
test('Windows ignores IDE or missing installations and skips stale shortcuts', () => {
  assert.equal(fixture(installed, 'Antigravity IDE'), '')
  assert.equal(fixture('', '', undefined), '')
  assert.equal(fixture(installed, 'Antigravity', 'D:/Removed/Antigravity.exe'), installed)
})
