import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defaultCreativeInterfaceDirectory, referenceFileInput } from './creative-client.mjs'

export async function callLibrary({ directory = defaultCreativeInterfaceDirectory(), operation = 'catalog', input, requestId, confirm }) {
  const read = file => JSON.parse(fs.readFileSync(file, 'utf8'))
  const { token, serverFile } = read(path.join(directory, 'library.json'))
  const { url } = read(serverFile)
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(url)) throw new Error('全库管理仅使用本机回环地址')
  const response = await fetch(url + '/v1/library', { method: 'POST', redirect: 'error',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify({ operation, input, requestId, confirm }) })
  const result = await response.json()
  if (!result.ok) throw Object.assign(new Error(result.error.message), result.error)
  return result.result
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [operation = 'catalog', ...args] = process.argv.slice(2)
    const options = {}
    let file
    while (args.length) {
      const flag = args.shift()
      if (flag === '--confirm') { options.confirm = true; continue }
      if (!['--file', '--input', '--directory', '--request-id'].includes(flag) || !args.length) throw new Error('用法：library-client.mjs 操作 [--input JSON文件] [--request-id ID --confirm] [--directory 接口目录]')
      const value = args.shift()
      if (flag === '--file') file = value
      else if (flag === '--input') options.input = JSON.parse(fs.readFileSync(value, 'utf8'))
      else options[flag === '--directory' ? 'directory' : 'requestId'] = value
    }
    if (file) {
      if (operation !== 'references:import-document') throw new Error('--file 仅用于导入参考小说')
      options.input = { ...options.input, ...referenceFileInput(file) }
    }
    console.log(JSON.stringify(await callLibrary({ operation, ...options }), null, 2))
  } catch (error) {
    console.error(JSON.stringify({ code: error.code || 'LIBRARY_ERROR', message: error.message }))
    process.exitCode = 1
  }
}
