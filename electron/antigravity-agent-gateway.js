import { NativeAcpGateway, inspectNativeRuntime } from './native-acp-gateway.js'

export const inspectAntigravityRuntime = options => inspectNativeRuntime('antigravity', options)

export class AntigravityAgentGateway extends NativeAcpGateway {
  constructor(options) {
    super('antigravity', 'Antigravity', options)
    this.launchArgs = ['acp', '--sandbox']
  }

  launchEnv() {
    const env = { ...process.env }
    delete env.GEMINI_API_KEY
    delete env.GOOGLE_API_KEY
    return env
  }
}
