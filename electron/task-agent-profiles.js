export const taskAgentProfiles = Object.freeze([
  { id: 'agent:codex', provider: 'codex', agentProvider: 'codex', name: 'Codex' },
  { id: 'agent:antigravity', provider: 'antigravity', agentProvider: 'antigravity', name: 'Antigravity' },
  { id: 'agent:claude', provider: 'claude', agentProvider: 'claude', name: 'Claude Code' },
  { id: 'agent:grok', provider: 'grok-build', agentProvider: 'grok', name: 'Grok Build' },
  { id: 'agent:qoder', provider: 'qoder', agentProvider: 'qoder', name: 'Qoder' },
])

const TASK_AGENT_PROVIDERS = new Set(taskAgentProfiles.map((profile) => profile.provider))

export function isTaskAgent(provider) {
  return TASK_AGENT_PROVIDERS.has(provider)
}

export function taskAgentProviderName(provider) {
  if (provider === 'grok-build') return 'grok'
  return taskAgentProfiles.find((profile) => profile.provider === provider || profile.agentProvider === provider)?.agentProvider || ''
}

export function taskAgentProfileId(agentProvider) {
  return taskAgentProfiles.find((profile) => profile.agentProvider === agentProvider || profile.provider === agentProvider)?.id || ''
}

export function taskAgentProfile(id) {
  return taskAgentProfiles.find((profile) => profile.id === id)
}
