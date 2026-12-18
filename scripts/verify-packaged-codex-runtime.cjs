const path = require('node:path')
const { Arch } = require('builder-util')

module.exports = async function verifyPackagedCodexRuntime(context) {
  const { verifyCodexRuntime } = await import('./verify-codex-runtime.mjs')
  const resources = context.packager.getResourcesDir(context.appOutDir)
  const architecture = Arch[context.arch]
  const architectures = architecture === 'universal' ? ['x64', 'arm64'] : [architecture]
  for (const arch of architectures) {
    const target = `${context.electronPlatformName}-${arch}`
    verifyCodexRuntime(path.join(resources, 'codex-runtime', target), target)
  }
  require('./retain-builds.cjs').recordStage(context)
}
