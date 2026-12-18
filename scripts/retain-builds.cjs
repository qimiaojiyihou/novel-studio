const fs = require('node:fs')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')

const root = path.resolve(__dirname, '..', 'release')
const manifest = path.join(root, '.novel-studio-builds.json')
const stages = new WeakMap()

// Record only intermediates produced by this build. Never search for apps to delete.
exports.recordStage = ({ packager, appOutDir, outDir, targets, electronPlatformName }) => {
  if (electronPlatformName !== 'darwin' || packager.appInfo.productFilename !== 'Novel Studio') return
  if (!targets.length || targets.some(t => t.name === 'dir')) return
  if (path.dirname(appOutDir) !== outDir || !/^mac(?:-arm64|-x64|-universal)?$/.test(path.basename(appOutDir))) return
  const app = path.join(appOutDir, 'Novel Studio.app')
  const stat = fs.lstatSync(app, { throwIfNoEntry: false })
  if (!stat?.isDirectory()) return
  const batch = stages.get(packager.config) || []
  batch.push({ app, stat, outDir })
  stages.set(packager.config, batch)
}

// Only direct build outputs and per-commit directories. Leave release/v*, rollback,
// custom archives, library backups and paths through symlinks outside this policy.
function managedDirectory(dir) {
  if (dir !== root && !(path.dirname(dir) === root && /^(?:[a-f0-9]{7,40}|build-[\w.-]+)$/.test(path.basename(dir)))) return false
  return fs.lstatSync(root, { throwIfNoEntry: false })?.isDirectory() &&
    fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()
}

function describe(file) {
  const name = path.basename(file)
  const match = /^(Novel[ -]Studio(?: Setup)?[ -])(\d+\.\d+\.\d+)((?:-(?:arm64|x64|ia32|universal))?(?:-mac\.zip|\.dmg|\.exe|\.AppImage))$/.exec(name)
  if (!match || !managedDirectory(path.dirname(file))) return
  const stat = fs.lstatSync(file, { throwIfNoEntry: false })
  if (!stat?.isFile() || !stat.size) return
  return { file, family: match[1] + match[3], version: match[2] }
}

async function digest(file) {
  if (!fs.lstatSync(file, { throwIfNoEntry: false })?.isFile()) return null
  const hash = createHash('sha256')
  for await (const block of fs.createReadStream(file)) hash.update(block)
  return hash.digest('hex')
}

async function retain({ outDir, artifactPaths, configuration }) {
  const batch = stages.get(configuration) || []
  stages.delete(configuration)
  if (process.env.NOVEL_STUDIO_KEEP_BUILD === '1' || !managedDirectory(outDir)) return
  const builds = artifactPaths.filter(f => path.dirname(f) === outDir).map(describe).filter(Boolean)
  if (!builds.length) return

  const stat = fs.lstatSync(manifest, { throwIfNoEntry: false })
  if (stat && !stat.isFile()) return
  const previous = stat ? JSON.parse(fs.readFileSync(manifest, 'utf8')) : {}
  const remove = []
  for (const { file, family, version } of builds) {
    const record = previous[family]
    const old = record && describe(path.resolve(root, record.path))
    if (old?.family === family && old.file !== file) {
      if (old.version.localeCompare(version, 'en', { numeric: true }) > 0) continue
      if (record.sha256 && await digest(old.file) === record.sha256) {
        remove.push(old.file)
        if (record.blockmap && await digest(old.file + '.blockmap') === record.blockmap) remove.push(old.file + '.blockmap')
      }
    }
    previous[family] = {
      path: path.relative(root, file),
      sha256: await digest(file),
      blockmap: await digest(file + '.blockmap'),
    }
  }
  const temp = manifest + '.' + randomUUID()
  fs.writeFileSync(temp, JSON.stringify(previous, null, 2) + '\n', { flag: 'wx' })
  fs.renameSync(temp, manifest)
  for (const file of remove) fs.unlinkSync(file)

  if (builds.some(({ file }) => /(?:-mac\.zip|\.dmg)$/.test(file))) {
    for (const stage of batch) {
      if (stage.outDir !== outDir || !fs.lstatSync(path.dirname(stage.app))?.isDirectory()) continue
      const current = fs.lstatSync(stage.app, { throwIfNoEntry: false })
      if (!current?.isDirectory() || current.dev !== stage.stat.dev || current.ino !== stage.stat.ino) continue
      fs.rmSync(stage.app, { recursive: true })
      console.log('Removed packaged intermediate:', path.relative(root, stage.app))
    }
  }
}

exports.afterAllArtifactBuild = async result => {
  try {
    await retain(result)
  } catch (error) {
    console.warn('Novel Studio build cleanup incomplete:', error.message)
  }
  return []
}
