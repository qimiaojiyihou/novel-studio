import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'

function folderKey(uri, windows) {
  const paths = windows ? path.win32 : path.posix
  const folder = paths.resolve(fileURLToPath(uri, { windows }))
  return windows ? folder.toLowerCase() : folder
}

function readBookProject(filename, key, windows) {
  let record
  try {
    record = JSON.parse(fs.readFileSync(filename, 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT' || error instanceof SyntaxError) return null
    throw error
  }
  const resources = record?.projectResources?.resources
  if (!record?.id || record.id !== path.basename(filename, '.json') || record.isWorkspaceOnly ||
      !Array.isArray(resources) || resources.length !== 1 || !resources[0]?.folderUri) return null
  try {
    return folderKey(resources[0].folderUri, windows) === key ? record : null
  } catch { return null }
}

export function ensureAntigravityProject({ root, title, directory = path.join(os.homedir(), '.gemini', 'config', 'projects'), windows = process.platform === 'win32' }) {
  const folderUri = pathToFileURL(root, { windows }).href
  const key = folderKey(folderUri, windows)
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 })
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue
    const record = readBookProject(path.join(directory, entry.name), key, windows)
    if (record) return { id: record.id, name: record.name, created: false }
  }

  // All callers registering the same directory publish to the same UUIDv8.
  const bytes = createHash('sha256').update('novel-studio:antigravity-project:').update(key).digest().subarray(0, 16)
  bytes[6] = (bytes[6] & 0x0f) | 0x80
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const id = bytes.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
  const record = { id, name: title, projectResources: { resources: [{ folderUri }] }, settings: {}, isWorkspaceOnly: false }
  const filename = path.join(directory, id + '.json')
  const temporary = path.join(directory, randomUUID() + '.tmp')
  try {
    fs.writeFileSync(temporary, JSON.stringify(record, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
    try {
      fs.linkSync(temporary, filename)
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      const existing = readBookProject(filename, key, windows)
      if (!existing) throw new Error('Antigravity 已有同一标识的其他项目，请检查客户端项目配置。')
      return { id, name: existing.name, created: false }
    }
    return { id, name: title, created: true }
  } finally {
    fs.rmSync(temporary, { force: true })
  }
}
