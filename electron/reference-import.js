import { Worker } from 'node:worker_threads'

function runReferenceWorker(file, workerData, resultKey) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(file, import.meta.url), { workerData })
    let settled = false
    const finish = (error, book) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (error) { void worker.terminate(); reject(error) }
      else resolve(book)
    }
    const timer = setTimeout(() => finish(new Error('参考小说读取超时，请拆分文件后重试')), 30000)
    worker.once('message', result => finish(result.ok ? null : new Error(result.error), result[resultKey]))
    worker.once('error', error => finish(error))
    worker.once('exit', code => { if (!settled) finish(new Error(`参考小说读取任务提前结束（${code}）`)) })
  })
}

export function readReferenceNovel(filePath) {
  return runReferenceWorker('./reference-import-worker.js', { filePath }, 'book')
}

export function readUploadedReference(filename, base64) {
  if (typeof filename !== 'string' || !filename || /[/\\\x00]/.test(filename) || filename.length > 255) throw new Error('请提供参考书文件名')
  const maxBytes = 10 * 1024 * 1024
  if (typeof base64 !== 'string' || !base64 || base64.length > Math.ceil(maxBytes / 3) * 4) throw new Error('每本参考小说最多 10 MiB')
  const bytes = Buffer.from(base64, 'base64')
  if (bytes.length > maxBytes || bytes.toString('base64') !== base64) throw new Error('文件内容不是有效的 base64 或超过 10 MiB')
  return runReferenceWorker('./reference-import-worker.js', { filename, bytes }, 'book')
}

export function readReferenceText(title, text) {
  if (typeof title !== 'string' || !title.trim() || typeof text !== 'string' || Buffer.byteLength(text) > 10 * 1024 * 1024) throw new Error('参考小说需要书名及 10 MiB 以内的文本')
  return runReferenceWorker('./reference-import-worker.js', { title: title.trim(), text }, 'book')
}

export function browseReferenceNovel(databasePath, input) {
  return runReferenceWorker('./reference-browse-worker.js', { databasePath, input }, 'value')
}
