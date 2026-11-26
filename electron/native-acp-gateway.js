import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable, Writable } from 'node:stream'
import { ClientSideConnection, PROTOCOL_VERSION, ndJsonStream } from '@agentclientprotocol/sdk'
import { CodexAgentGateway } from './codex-agent-gateway.js'
import { grokConfigOptions, grokModelSnapshot } from './grok-config.js'

const ADAPTER_VERSION = 'native-acp'

export function inspectNativeRuntime(provider, { configuredPath = '', env = process.env, platform = process.platform } = {}) {
  const home = env.HOME || env.USERPROFILE || os.homedir()
  const expand = p => p.startsWith('~/') ? path.join(home, p.slice(2)) : p
  const names = provider === 'antigravity' ? [platform === 'win32' ? 'agy.exe' : 'agy'] : platform === 'win32' ? ['grok.exe', 'grok.cmd', 'grok'] : ['grok']
  const localAppData = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
  const directories = [
    ...(provider === 'antigravity' && platform === 'win32' ? [path.join(localAppData, 'agy', 'bin')] : []),
    path.join(home, provider === 'antigravity' ? '.gemini' : '.grok', 'bin'), path.join(home, '.local', 'bin'),
    '/opt/homebrew/bin', '/usr/local/bin', ...(env.PATH || '').split(platform === 'win32' ? ';' : ':'),
  ]
  const candidates = configuredPath ? [expand(configuredPath)] : directories.filter(Boolean).flatMap(dir => names.map(name => path.join(dir, name)))
  const executablePath = candidates.find(file => {
    try { if (!fs.statSync(file).isFile()) return false; fs.accessSync(file, platform === 'win32' ? fs.constants.F_OK : fs.constants.X_OK); return true } catch { return false }
  }) || ''
  return { available: Boolean(executablePath), cliAvailable: Boolean(executablePath), adapterAvailable: Boolean(executablePath),
    adapterVersion: ADAPTER_VERSION, cliVersion: '', integrity: executablePath ? 'external' : 'missing',
    executablePath: executablePath ? path.resolve(executablePath) : '', configuredPath,
    source: executablePath ? configuredPath ? 'configured' : 'detected' : '',
    capabilities: { execFallback: false }, environmentAuthAvailable: false }
}

export class NativeAcpGateway extends CodexAgentGateway {
  constructor(provider, name, { settingsProvider = () => ({}), ...options } = {}) {
    super({ ...options, agentId: provider, agentName: name, acpBackend: `${provider}_acp`, adapterVersion: ADAPTER_VERSION, supportsExecFallback: false })
    this.settingsProvider = settingsProvider
    this.pathKey = provider + 'CliPath'
    this.runtimePathOverride = null
  }

  _runtimeSnapshot() {
    return inspectNativeRuntime(this.agentId, { configuredPath: this.runtimePathOverride ?? this.settingsProvider()[this.pathKey] ?? '' })
  }

  useConfiguredPath(value) {
    const next = String(value || '').trim()
    if (next === (this.runtimePathOverride ?? this.settingsProvider()[this.pathKey] ?? '')) return false
    if (this.runtimeUsers || this.sessions.size) throw new Error(`${this.agentName} 正在使用 CLI，请结束当前任务后再修改路径`)
    this.runtimePathOverride = next
    return true
  }

  inspectRuntime() {
    this.runtime = { ...this._runtimeSnapshot(), cliVersion: this.initializeResult?.agentInfo?.version || '' }
    return { ...this.runtime, adapterStatus: this.connection ? 'ready' : 'stopped',
      protocolVersion: this.initializeResult?.protocolVersion || '',
      agentCapabilities: this.initializeResult?.agentCapabilities || {},
      authenticatedMethod: this.authenticatedMethod, configOptions: grokConfigOptions(this.configOptions),
      sessions: [...this.sessions.values()].map(s => ({ agentRunId: s.agentRunId, sessionId: s.sessionId, active: Boolean(s.activeStepId) })) }
  }

  async _startAdapter() {
    const runtime = this._runtimeSnapshot()
    this.runtime = runtime
    if (!runtime.available) throw Object.assign(new Error(this.agentId === 'antigravity'
      ? '未找到 Antigravity CLI（agy）。请先安装独立的官方 CLI；Windows 默认目录为 %LOCALAPPDATA%/agy/bin，也可在设置中填写 agy.exe 完整路径。'
      : `未找到 ${this.agentName} CLI，请安装官方 CLI 或在设置中填写路径`), { codexPhase: 'adapter_start' })
    const handlers = { sessionUpdate: p => this._handleSessionUpdate(p), requestPermission: p => this._handlePermissionRequest(p),
      readTextFile: p => this._readTextFile(p), writeTextFile: p => this._writeTextFile(p) }
    try {
      if (this.connectionFactory) this.connection = await this.connectionFactory({ handlers, runtime })
      else {
        // Ask-mode permissions stay enabled. The host never supplies a key or
        // launches an interactive browser login from a background generation.
        const child = this.spawnProcess(runtime.executablePath, this.launchArgs, {
          cwd: path.dirname(runtime.executablePath), env: this.launchEnv(), stdio: ['pipe', 'pipe', 'pipe'],
          ...(process.platform === 'win32' && /\.(cmd|bat)$/i.test(runtime.executablePath) ? { shell: true } : {}),
        })
        this.process = child
        child.stderr?.on('data', () => {}) // Raw CLI logs may contain local authentication details.
        child.on('error', error => this.onGlobalEvent({ type: 'adapter_error', provider: this.agentId, text: error.code || 'spawn_error' }))
        child.on('exit', (code, signal) => {
          this.onGlobalEvent({ type: 'adapter_exit', provider: this.agentId, code, signal })
          if (this.process === child) { this.connection = null; this.process = null; this.authenticatedMethod = ''; this.initializeResult = null }
        })
        this.connection = new ClientSideConnection(() => handlers, ndJsonStream(Writable.toWeb(child.stdin), Readable.toWeb(child.stdout)))
      }
      this.initializeResult = await this.connection.initialize({ protocolVersion: PROTOCOL_VERSION,
        clientInfo: { name: 'novel-studio', title: 'Novel Studio', version: '0.1.1' },
        clientCapabilities: { fs: { readTextFile: true, writeTextFile: true } } })
      if (String(this.initializeResult.protocolVersion) !== String(PROTOCOL_VERSION)) throw new Error(`${this.agentName} ACP 协议不兼容：${this.initializeResult.protocolVersion}`)
      return this.inspectRuntime()
    } catch (error) {
      error.codexPhase ||= this.connection ? 'initialize' : 'adapter_start'
      await this.restartAdapter({ suppressErrors: true })
      throw error
    }
  }

  async authenticate() { await this.startAdapter() }

  async ensureDesktopWorkspace({ workspaceRoot }) {
    if (!workspaceRoot || !fs.existsSync(workspaceRoot)) throw new Error(`${this.agentName} 书籍工作区不存在`)
    return { registered: true, workspaceName: path.basename(workspaceRoot) }
  }

  async createSession(input) {
    await this.authenticate()
    const session = await super.createSession({ ...input, authMethod: 'cached_token' })
    this.authenticatedMethod = 'cached_token'
    return session
  }
  async resumeSession(input) { await this.authenticate(); return super.resumeSession({ ...input, authMethod: 'cached_token' }) }

  async _configureSession(session, settings = {}) {
    const desired = { model: String(settings.model || ''), reasoningEffort: String(settings.reasoningEffort || '') }
    const configKey = JSON.stringify(desired)
    if (session.configKey === configKey) return
    try {
      const set = async (id, value) => {
        if (!value) return
        const option = grokConfigOptions(session.configOptions).find(o => o.id === id)
        if (!option || !option.options.some(o => o.value === value)) throw new Error(`当前 ${this.agentName} 模型未声明支持 ${id}=${value}，请刷新模型与强度列表`)
        if (option.currentValue === value) return
        const result = await this.connection.setSessionConfigOption({ sessionId: session.sessionId, configId: option.wireId, value })
        session.configOptions = result.configOptions || []
        if (grokConfigOptions(session.configOptions).find(o => o.id === id)?.currentValue !== value) throw new Error(`${this.agentName} 设置回读不匹配：${id}=${value} 未生效`)
      }
      await set('model', desired.model)
      // A model change can change the effort options; validate the new list.
      await set('reasoning_effort', desired.reasoningEffort)
      session.modelSnapshot = { ...grokModelSnapshot(session.configOptions), provider: this.agentId }
      session.configKey = configKey
      this.configOptions = session.configOptions
    } catch (error) { error.codexPhase = 'session_config'; throw error }
  }

  async testConnection({ cwd, model = '', reasoningEffort = '' } = {}) {
    return this.withRuntimeUsage(async () => {
      await this.authenticate()
      const created = await this.connection.newSession({ cwd, additionalDirectories: [], mcpServers: [] })
      const diagnostic = { sessionId: created.sessionId, configOptions: created.configOptions || [], configKey: '' }
      try {
        this.authenticatedMethod = 'cached_token'
        await this._configureSession(diagnostic, { model, reasoningEffort })
        return { ok: true, provider: this.agentId, sessionCreated: true, adapterVersion: ADAPTER_VERSION,
          protocolVersion: this.initializeResult.protocolVersion, configOptions: grokConfigOptions(diagnostic.configOptions),
          selected: diagnostic.modelSnapshot, runtime: this.inspectRuntime(), refreshedAt: new Date().toISOString() }
      } finally {
        if (this.initializeResult?.agentCapabilities?.sessionCapabilities?.close) await this.connection.closeSession({ sessionId: created.sessionId })
      }
    })
  }
}
