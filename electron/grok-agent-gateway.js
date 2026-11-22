import { NativeAcpGateway, inspectNativeRuntime } from './native-acp-gateway.js'

export const inspectGrokRuntime = options => inspectNativeRuntime('grok', options)

export class GrokAgentGateway extends NativeAcpGateway {
  constructor(options) {
    super('grok', 'Grok Build', options)
    this.launchArgs = ['--no-auto-update', 'agent', '--no-leader', 'stdio']
  }

  launchEnv() { return { ...process.env, XAI_API_KEY: '', GROK_API_KEY: '' } }

  async authenticate() {
    await this.startAdapter()
    if (this.authenticatedMethod === 'cached_token') return this.inspectRuntime()
    if (!this.initializeResult?.authMethods?.some(m => m.id === 'cached_token')) throw new Error('Grok 本机登录态未就绪，请先在终端运行 grok login，完成后重新测试')
    try {
      await this.connection.authenticate({ methodId: 'cached_token', _meta: { headless: true } })
      this.authenticatedMethod = 'cached_token'
    } catch (error) {
      throw Object.assign(new Error('Grok 本机登录态未就绪或已过期，请在终端运行 grok login，完成后重新测试'), { cause: error, codexPhase: 'authenticate' })
    }
    return this.inspectRuntime()
  }
}
