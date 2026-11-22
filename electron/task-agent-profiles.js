export const taskAgentProfiles = [
  { id: 'agent:codex', provider: 'codex', name: 'Codex' },
  { id: 'agent:antigravity', provider: 'antigravity', name: 'Antigravity' },
]

export function isTaskAgent(provider) {
  return provider === 'codex' || provider === 'antigravity'
}

export function taskAgentProfile(id) {
  return taskAgentProfiles.find(profile => profile.id === id)
}
