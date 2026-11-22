import fs from 'node:fs'
import { win32 as path } from 'node:path'

// The legacy editor also shipped as Antigravity.exe. Only the standalone
// client has its Antigravity application manifest inside resources/app.asar.
// Electron's fs resolves paths inside that archive.
export function findWindowsAntigravity({ env = process.env, readShortcutLink, readFileSync = fs.readFileSync, existsSync = fs.existsSync }) {
  const candidates = new Set()
  for (const base of [env.APPDATA, env.ProgramData].filter(Boolean)) {
    const menu = path.join(base, 'Microsoft', 'Windows', 'Start Menu', 'Programs')
    for (const entry of ['Antigravity.lnk', path.join('Antigravity', 'Antigravity.lnk')]) {
      const shortcut = path.join(menu, entry)
      if (existsSync(shortcut)) {
        try { candidates.add(readShortcutLink(shortcut).target) } catch { /* Ignore stale shortcuts. */ }
      }
    }
  }
  const perUser = env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs')
  for (const base of [perUser, env.ProgramW6432, env.ProgramFiles, env['ProgramFiles(x86)']].filter(Boolean)) {
    candidates.add(path.join(base, 'Antigravity', 'Antigravity.exe'))
  }
  for (const exe of candidates) {
    if (!exe || !path.isAbsolute(exe) || path.basename(exe).toLowerCase() !== 'antigravity.exe' || !existsSync(exe)) continue
    try {
      const manifest = JSON.parse(readFileSync(path.join(path.dirname(exe), 'resources', 'app.asar', 'package.json'), 'utf8'))
      if (manifest.name?.toLowerCase() === 'antigravity') return exe
    } catch { /* Try the next installation. */ }
  }
  return ''
}
