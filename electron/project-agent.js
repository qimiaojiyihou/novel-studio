export const projectAgents = Object.freeze({
  codex: 'Codex', antigravity: 'Antigravity', claude: 'Claude Code', grok: 'Grok Build', qoder: 'Qoder',
})

export function projectAgentOverride(project) {
  const provider = JSON.parse(project?.creative_preferences_json || '{}')?.agentProvider
  return Object.hasOwn(projectAgents, provider) ? provider : ''
}

export function projectAgentProvider(project, globalProvider) {
  return projectAgentOverride(project) || globalProvider || 'codex'
}
