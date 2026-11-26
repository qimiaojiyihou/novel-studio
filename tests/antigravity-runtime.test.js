import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { inspectAntigravityRuntime, AntigravityAgentGateway } from '../electron/antigravity-agent-gateway.js'
import { inspectNativeRuntime } from '../electron/native-acp-gateway.js'

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'antigravity-runtime-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  function binary(directory, name = 'agy.exe') {
    fs.mkdirSync(directory, { recursive: true })
    const file = path.join(directory, name)
    fs.writeFileSync(file, 'fixture', { mode: 0o700 })
    return file
  }
  return { root, binary }
}

test('Windows finds the official per-user CLI with an empty or stale GUI PATH', t => {
  const f = fixture(t), local = path.join(f.root, 'Local App Data')
  const expected = f.binary(path.join(local, 'agy', 'bin'))
  for (const PATH of ['', path.join(f.root, 'old-path')]) {
    const runtime = inspectAntigravityRuntime({ platform: 'win32', env: { USERPROFILE: f.root, LOCALAPPDATA: local, PATH } })
    assert.equal(runtime.available, true)
    assert.equal(runtime.executablePath, expected)
    assert.equal(runtime.source, 'detected')
  }
  assert.equal(inspectNativeRuntime('grok', { platform: 'win32', env: { USERPROFILE: f.root, LOCALAPPDATA: local, PATH: '' } }).available, false)
})

test('Windows resolves the default user directory when LOCALAPPDATA is unavailable', t => {
  const f = fixture(t)
  const expected = f.binary(path.join(f.root, 'AppData', 'Local', 'agy', 'bin'))
  assert.equal(inspectAntigravityRuntime({ platform: 'win32', env: { USERPROFILE: f.root, PATH: '' } }).executablePath, expected)
})

test('explicit CLI paths retain precedence, including an explicitly missing path', t => {
  const f = fixture(t), local = path.join(f.root, 'Local')
  f.binary(path.join(local, 'agy', 'bin'))
  const custom = f.binary(path.join(f.root, 'custom'))
  const env = { USERPROFILE: f.root, LOCALAPPDATA: local, PATH: '' }
  assert.equal(inspectAntigravityRuntime({ platform: 'win32', env, configuredPath: custom }).executablePath, custom)
  assert.equal(inspectAntigravityRuntime({ platform: 'win32', env, configuredPath: path.join(f.root, 'missing.exe') }).available, false)
})

test('Windows handles multiple PATH entries and never substitutes the desktop launcher', t => {
  const f = fixture(t), first = path.join(f.root, 'first'), second = path.join(f.root, 'second')
  f.binary(first, 'antigravity.cmd')
  const env = { USERPROFILE: f.root, LOCALAPPDATA: path.join(f.root, 'Local'), PATH: `${first};${second}` }
  assert.equal(inspectAntigravityRuntime({ platform: 'win32', env }).available, false)
  const expected = f.binary(second)
  assert.equal(inspectAntigravityRuntime({ platform: 'win32', env }).executablePath, expected)
})

test('missing CLI diagnostics distinguish the standalone CLI from the desktop installation', async t => {
  const f = fixture(t)
  const gateway = new AntigravityAgentGateway({ settingsProvider: () => ({ antigravityCliPath: path.join(f.root, 'missing.exe') }) })
  await assert.rejects(gateway.startAdapter(), error => error.codexPhase === 'adapter_start' && /独立的官方 CLI/.test(error.message) && /LOCALAPPDATA/.test(error.message))
})
