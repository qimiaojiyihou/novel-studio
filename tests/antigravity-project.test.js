import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { ensureAntigravityProject } from '../electron/antigravity-project.js'

function projects(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-studio-ag-'))
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }))
  return directory
}

test('Windows registers one project per folder, including spaces, Unicode and reserved characters', t => {
  const directory = projects(t)
  const args = { directory, windows: true, root: 'C:/Books/修仙 #1%', title: '修仙' }
  const created = ensureAntigravityProject(args)
  assert.equal(created.created, true)
  const config = JSON.parse(fs.readFileSync(path.join(directory, created.id + '.json'), 'utf8'))
  assert.equal(config.projectResources.resources[0].folderUri, 'file:///C:/Books/%E4%BF%AE%E4%BB%99%20%231%25')
  assert.deepEqual(ensureAntigravityProject({ ...args, root: 'c:\\books\\修仙 #1%\\' }), { ...created, created: false })
  assert.notEqual(ensureAntigravityProject({ ...args, root: 'D:/Books/修仙 #1%' }).id, created.id)
  assert.equal(fs.readdirSync(directory).length, 2)
})

test('reuses an existing desktop project and keeps its user settings intact', t => {
  const directory = projects(t)
  const args = { directory, root: '/Books/凡人修仙', title: '新版书名', windows: false }
  const resource = { folderUri: pathToFileURL(args.root, { windows: false }).href }
  const original = JSON.stringify({ id: 'my-project', name: '自定义书名', projectResources: { resources: [resource] }, settings: { theme: 'custom' }, isWorkspaceOnly: false })
  const filename = path.join(directory, 'my-project.json')
  fs.writeFileSync(filename, original)
  assert.deepEqual(ensureAntigravityProject(args), { id: 'my-project', name: '自定义书名', created: false })
  assert.equal(fs.readFileSync(filename, 'utf8'), original)
})

test('ignores unrelated or multi-folder projects and preserves a conflicting registration', t => {
  const directory = projects(t)
  const args = { directory, root: '/Books/测试', title: '测试', windows: false }
  const resource = { folderUri: pathToFileURL(args.root, { windows: false }).href }
  fs.writeFileSync(path.join(directory, 'group.json'), JSON.stringify({ id: 'group', name: '测试', projectResources: { resources: [resource, resource] } }))
  fs.writeFileSync(path.join(directory, 'invalid.json'), '{')
  const result = ensureAntigravityProject(args)
  assert.equal(result.created, true)
  const filename = path.join(directory, result.id + '.json')
  fs.writeFileSync(filename, '{}')
  assert.throws(() => ensureAntigravityProject(args), /同一标识/)
  assert.equal(fs.readFileSync(filename, 'utf8'), '{}')
  assert.ok(fs.readdirSync(directory).every(file => file.endsWith('.json')))
})
