import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const fixtures = new Set(['exports/suduguu-general-legado.json', 'exports/suduguu-miner-legado.json'])
const paths = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean)
const privatePath = /(?:^|\/)(?:\.env(?:\..*)?|\.npmrc|auth\.json|credentials\.json|\.novel-studio-project\.json|.*-novel-studio-project\.json|.*\.(?:sqlite\w*|db)(?:-.*)?|.*\.(?:pem|key|p12|pfx|bundle|bak|log))$/i
const rejected = paths.filter(path =>
  (path.startsWith('exports/') && !fixtures.has(path)) ||
  (privatePath.test(path) && !/(?:^|\/)\.env\.example$/.test(path)))
if (rejected.length) throw new Error('Private files in the index: ' + rejected.length + '. Inspect locally with git ls-files.')
const { build } = JSON.parse(readFileSync('package.json', 'utf8'))
const excluded = /^(?:\.\/)?(?:docs|exports|private|backups|userData)(?:\/|$)|^\*\*/
for (const item of [...build.files, ...build.extraResources]) {
  const path = typeof item === 'string' ? item : item.from
  if (!path || excluded.test(path)) throw new Error('Package only explicit application resources.')
}
