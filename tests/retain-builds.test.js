import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createRequire } from 'node:module'

function setup(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ns-retain-')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const release = path.join(root, 'release')
  const require = createRequire(import.meta.url)
  const hook = require('../package.json').build.afterAllArtifactBuild
  fs.mkdirSync(path.join(root, 'scripts'))
  fs.copyFileSync(path.resolve(import.meta.dirname, '..', hook), path.join(root, hook))
  const { afterAllArtifactBuild, recordStage } = require(path.join(root, hook))
  const write = (name, data = 'package') => {
    const file = path.join(release, name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, data)
    return file
  }
  const configuration = {}
  const build = (...artifactPaths) => afterAllArtifactBuild({ configuration, outDir: path.dirname(artifactPaths[0]), artifactPaths })
  function stage(target = 'zip') {
    const appOutDir = path.join(release, 'mac-arm64')
    const file = write('mac-arm64/Novel Studio.app/Contents/Info.plist')
    recordStage({ electronPlatformName: 'darwin', outDir: release, appOutDir,
      targets: [{ name: target }], packager: { config: configuration, appInfo: { productFilename: 'Novel Studio' } } })
    return file
  }
  return { build, write, stage, release }
}

test('successful builds replace only matching tracked installers and blockmaps across commit directories', async t => {
  const { write, build } = setup(t)
  const old = write('abcd123/Novel Studio-0.1.2-arm64-mac.zip')
  const map = write('abcd123/Novel Studio-0.1.2-arm64-mac.zip.blockmap')
  const dmg = write('abcd123/Novel Studio-0.1.2-arm64.dmg')
  const win = write('abcd123/Novel Studio Setup 0.1.2.exe')
  const other = write('abcd123/Novel Studio-0.1.2-mac.zip')
  await build(old, map, dmg, win, other)
  const pinned = ['rollback', 'v0.1.2', 'notes'].map(d => write(d + '/Novel Studio-0.1.2-arm64-mac.zip'))
  const data = write('abcd123/novel-studio.sqlite')
  const next = write('123abcd/Novel Studio-0.1.2-arm64-mac.zip')
  assert.deepEqual(await build(next), [])
  assert.ok(!fs.existsSync(old) && !fs.existsSync(map))
  for (const file of [next, other, win, dmg, data, ...pinned]) assert.ok(fs.existsSync(file))
  await build(write('Novel Studio Setup 0.1.10.exe'))
  assert.ok(!fs.existsSync(win))
  const older = write('Novel Studio Setup 0.1.3.exe')
  await build(older)
  assert.ok(fs.existsSync(path.join(path.dirname(older), 'Novel Studio Setup 0.1.10.exe')))
})

test('missing or empty packages, modified archives and unregistered apps are left alone', async t => {
  const { build, write, release } = setup(t)
  const old = write('Novel Studio-0.1.2-arm64.dmg')
  await build(old)
  await build(path.join(release, 'Novel Studio-0.1.3-arm64.dmg'))
  await build(write('Novel Studio-0.1.3-arm64.dmg', ''))
  assert.ok(fs.existsSync(old))
  fs.writeFileSync(old, 'manually replaced')
  const untracked = write('mac-arm64/Novel Studio.app/Contents/Info.plist')
  await build(write('Novel Studio-0.1.4-arm64.dmg'))
  assert.equal(fs.readFileSync(old, 'utf8'), 'manually replaced')
  assert.ok(fs.existsSync(untracked))
})

test('only remove the current macOS intermediate after an installer is ready, respecting dir builds', async t => {
  const { stage, build, write } = setup(t)
  const file = stage('dir')
  const archive = write('Novel Studio-0.1.2-arm64-mac.zip')
  await build(archive)
  assert.ok(fs.existsSync(file))
  stage()
  await build(write('builder-debug.yml'))
  assert.ok(fs.existsSync(file))
  stage()
  await build(archive)
  assert.ok(!fs.existsSync(file) && fs.existsSync(archive))
})

test('a replaced output directory cannot redirect cleanup into user data', async t => {
  const { write, build, release } = setup(t)
  const old = write('abcd123/Novel Studio-0.1.2-arm64.dmg')
  await build(old)
  const data = path.join(release, 'rollback')
  fs.renameSync(path.dirname(old), data)
  fs.symlinkSync(data, path.dirname(old), 'junction')
  await build(write('Novel Studio-0.1.3-arm64.dmg'))
  assert.ok(fs.existsSync(old))
})

test('published releases and rollback packages never enter the rotation', async t => {
  const { write, build } = setup(t)
  const files = ['v0.1.1', 'rollback', '../outside'].map(d => write(d + '/Novel Studio-0.1.1-arm64.dmg'))
  for (const file of files) await build(file)
  await build(write('Novel Studio-0.1.2-arm64.dmg'))
  for (const file of files) assert.ok(fs.existsSync(file))
})

test('opt-out preserves the app and the previous installer', async t => {
  const { write, build, stage } = setup(t)
  const old = write('Novel Studio-0.1.1-arm64.dmg')
  await build(old)
  const file = stage('dmg')
  const initial = process.env.NOVEL_STUDIO_KEEP_BUILD
  try {
    process.env.NOVEL_STUDIO_KEEP_BUILD = '1'
    await build(write('Novel Studio-0.1.2-arm64.dmg'))
  } finally {
    if (initial === undefined) delete process.env.NOVEL_STUDIO_KEEP_BUILD
    else process.env.NOVEL_STUDIO_KEEP_BUILD = initial
  }
  assert.ok(fs.existsSync(file) && fs.existsSync(old))
})
