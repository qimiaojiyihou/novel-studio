import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { startCreativeServer } from '../electron/creative-server.js'
import { createLibraryInterface, libraryOperations } from '../electron/library-interface.js'
import { callLibrary } from '../scripts/library-client.mjs'
import { bookContentCatalog } from '../electron/book-content-operations.js'

test('every external content action uses a registered production handler', () => {
  const source = fs.readFileSync(new URL('../electron/main.js', import.meta.url), 'utf8')
  const registered = new Set([...source.matchAll(/ipcMain\.handle\('([^']+)'/g)].map(match => match[1]))
  for (const name of libraryOperations.keys()) assert.ok(registered.has(name), name)
  for (const { action } of bookContentCatalog()) assert.ok(libraryOperations.has(action), action)
})

test('library control is credential-isolated, refuses unlisted actions, and persists mutation receipts', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-management-'))
  const db = new DatabaseSync(':memory:')
  const calls = []
  const library = createLibraryInterface({ database: db, invoke: async (operation, input) => {
    calls.push({ operation, input })
    return { id: 'new-book' }
  } })
  const server = await startCreativeServer({ directory, library, api: { call: () => { throw Object.assign(new Error('book token required'), { code: 'UNAUTHENTICATED' }) } } })
  t.after(async () => { await server.close(); db.close(); fs.rmSync(directory, { recursive: true, force: true }) })
  const invoke = args => callLibrary({ directory, ...args })
  for (const token of ['book-client-token', JSON.parse(fs.readFileSync(path.join(directory, 'admin.json'))).token]) {
    const res = await fetch(server.url + '/v1/library', { method: 'POST', headers: { authorization: 'Bearer ' + token }, body: '{"operation":"catalog"}' })
    assert.equal(res.status, 401)
  }
  const catalog = await invoke({ operation: 'catalog' })
  assert.equal(catalog['zhuque:mark-manually-checked'], 'write')
  assert.equal(catalog['zhuque:status'], 'read')
  assert.equal(catalog['projects:list'], 'read')
  assert.equal(catalog['project:create'], 'write')
  await assert.rejects(invoke({ operation: 'window:close-response' }), { code: 'UNKNOWN_OPERATION' })
  const write = { operation: 'project:create', input: { title: '测试' }, requestId: 'same-request' }
  await assert.rejects(invoke(write), { code: 'CONFIRMATION_REQUIRED' })
  const result = await invoke({ ...write, confirm: true })
  assert.equal(result.result.id, 'new-book')
  assert.equal((await invoke({ ...write, confirm: true })).replay, true)
  await assert.rejects(invoke({ ...write, input: { title: '不同' }, confirm: true }), { code: 'IDEMPOTENCY_CONFLICT' })
  assert.equal(calls.length, 1)
  assert.equal((await invoke({ operation: 'receipt', requestId: write.requestId })).status, 'completed')
})

test('uploaded TXT, Markdown and DOCX use the desktop chapter index and deduplication input format', async () => {
  const { readUploadedReference } = await import('../electron/reference-import.js')
  const { createDocxManuscript } = await import('../electron/manuscript-formats.js')
  const doc = createDocxManuscript({ project: {title: '参考书'}, chapters: [{title: '起风', chapter_no: 1, manuscript: '风从窗里吹过。'}] })
  for (const [filename, bytes] of [['参考.txt', Buffer.from('第一章 起风\n风从窗里吹过。')], ['参考.md', Buffer.from('# 起风\n风从窗里吹过。')], ['参考.docx', doc]]) {
    const book = await readUploadedReference(filename, bytes.toString('base64'))
    assert.ok(book.text.includes('风从窗里吹过。'))
    assert.ok(book.chapterIndex.length)
    assert.ok(Array.isArray(book.excerpts))
  }
  assert.throws(() => readUploadedReference('../other.docx', 'YQ=='))
  assert.throws(() => readUploadedReference('broken.docx', 'bad!!'))
})
