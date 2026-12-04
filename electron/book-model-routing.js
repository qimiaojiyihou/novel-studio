import { projectAgents, projectAgentProvider } from './project-agent.js'
import { isTaskAgent, taskAgentProfileId, taskAgentProviderName } from './task-agent-profiles.js'
import { agentProviderModel, agentProviderReasoningEffort } from './agent-gateway-router.js'
import { collaborativeAgentProvider, COLLABORATIVE_STAGES } from './collaborative-writing.js'

// Only model choices are book preferences. Credentials and executable paths belong to the installation.
const modelKeys = ['model', 'reasoningEffort', 'fastMode', 'antigravityModel', 'antigravityReasoningEffort',
  'grokModel', 'grokReasoningEffort', 'claudeModel', 'claudeReasoningEffort', 'qoderModel']
const fields = ['executionMode', 'agentProvider', 'agentSettings', 'routes', 'reviewerProfileId', 'applyToTaskRoutes', 'stageModels', 'stageAgentSettings']
export const bookModelFields = fields.join(' ')

export function bookRouting(project) {
  return JSON.parse(project?.creative_preferences_json || '{}').modelRouting || {}
}

export function effectiveAgentSettings(project, defaults) {
  const overrides = bookRouting(project).agentSettings || {}
  const settings = { ...defaults, agentProvider: projectAgentProvider(project, defaults.agentProvider) }
  for (const key of modelKeys) if (Object.hasOwn(overrides, key)) settings[key] = overrides[key]
  return settings
}

export function effectiveModelSettings(project, settings) {
  const { routes, agentSettings = {}, reviewerProfileId = '' } = bookRouting(project)
  const profiles = settings.profiles.map(p => {
    if (!isTaskAgent(p.provider)) return p
    const agent = taskAgentProviderName(p.provider)
    const modelOverride = agentProviderModel(agentSettings, agent)
    const effortOverride = agentProviderReasoningEffort(agentSettings, agent)
    const hasModelOverride = Object.hasOwn(agentSettings, { codex: 'model', antigravity: 'antigravityModel', claude: 'claudeModel', grok: 'grokModel', qoder: 'qoderModel' }[agent])
    const hasEffortOverride = Object.hasOwn(agentSettings, { codex: 'reasoningEffort', antigravity: 'antigravityReasoningEffort', claude: 'claudeReasoningEffort', grok: 'grokReasoningEffort' }[agent] || '')
    return {
      ...p,
      model: hasModelOverride ? modelOverride : p.model,
      settings: {
        ...p.settings,
        ...(hasEffortOverride ? { reasoningEffort: effortOverride } : {}),
        ...(agent === 'codex' && agentSettings.fastMode !== undefined ? { fastMode: agentSettings.fastMode } : {}),
      },
    }
  })
  const effectiveRoutes = { ...settings.routes, ...routes }
  return { profiles, routes: effectiveRoutes, reviewerProfileId: reviewerProfileId || effectiveRoutes.quality_review || '' }
}

function object(value, name) {
  if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error(name + ' 需要 JSON 对象')
  return value
}

function mergeChoices(current, patch, validate) {
  const next = { ...current }
  for (const [key, value] of Object.entries(patch)) {
    validate(key, value)
    if (value === null) delete next[key]
    else next[key] = value
  }
  return next
}

export function bookModelRepository(db, globalModels, globalAgent) {
  const get = id => {
    const p = db.prepare("SELECT id, default_execution_mode, creative_preferences_json FROM projects WHERE id=? AND project_type='user' AND archived_at=''").get(id)
    if (!p) throw new Error('书籍不存在或已归档')
    return p
  }
  function read(projectId) {
    const p = get(projectId), defaults = effectiveAgentSettings(p, globalAgent())
    const { profiles, routes, reviewerProfileId } = effectiveModelSettings(p, globalModels())
    const prefs = JSON.parse(p.creative_preferences_json)
    const defaultStageAgent = defaults.agentProvider === 'grok' ? 'grok-build' : (defaults.agentProvider || 'codex')
    const stageModels = Object.fromEntries(COLLABORATIVE_STAGES.map(({ id }) => [id, prefs.collaborativeModels?.[id] || defaultStageAgent]))
    return { projectId, stageModels, stageAgentSettings: prefs.collaborativeAgentSettings || {}, executionMode: p.default_execution_mode, agentProvider: defaults.agentProvider,
      agentSettings: Object.fromEntries(modelKeys.filter(key => defaults[key] !== undefined).map(key => [key, defaults[key]])),
      profiles: profiles.filter(p => p.enabled).map(({ id, provider, name, model }) => ({ id, provider, name, model })),
      routes, reviewerProfileId, overrides: bookRouting(p) }
  }

  function save({ projectId, ...patch }) {
    if (!Object.keys(patch).length || Object.keys(patch).some(k => !fields.includes(k))) throw new Error('请指定有效的本书模型配置字段')
    const p = get(projectId), prefs = JSON.parse(p.creative_preferences_json)
    const routing = { ...prefs.modelRouting }
    const global = globalModels()
    const checkProfile = id => {
      if (!global.profiles.some(x => x.enabled && x.id === id)) throw new Error('模型配置不存在或未启用')
    }
    let mode = patch.executionMode ?? p.default_execution_mode
    if (!['codex', 'app_model'].includes(mode)) throw new Error('执行方式无效')
    if (patch.agentProvider !== undefined) {
      if (patch.agentProvider === null) delete prefs.agentProvider
      else if (typeof patch.agentProvider === 'string' && Object.hasOwn(projectAgents, patch.agentProvider)) prefs.agentProvider = patch.agentProvider
      else throw new Error('创作 Agent 无效')
    }
    if (patch.agentSettings !== undefined) {
      routing.agentSettings = mergeChoices(routing.agentSettings, object(patch.agentSettings, 'agentSettings'), (key, value) => {
        if (!modelKeys.includes(key)) throw new Error('未知模型设置 ' + key)
        if (value === null) return
        if (key === 'fastMode' ? typeof value !== 'boolean' :
          typeof value !== 'string' || value.length > 256 || value !== value.trim()) throw new Error('模型设置无效 ' + key)
      })
    }
    if (patch.applyToTaskRoutes !== undefined && typeof patch.applyToTaskRoutes !== 'boolean') throw new Error('applyToTaskRoutes 需要布尔值')
    if (patch.applyToTaskRoutes) {
      const provider = prefs.agentProvider || globalAgent().agentProvider
      const id = taskAgentProfileId(provider)
      if (!id) throw new Error('全部任务路由仅支持已注册的创作 Agent')
      checkProfile(id)
      const stageId = provider === 'grok' ? 'grok-build' : provider
      mode = patch.executionMode ?? 'codex'
      routing.routes = Object.fromEntries(Object.keys(global.routes).map(task => [task, id]))
      routing.reviewerProfileId = id
      prefs.collaborativeModels = Object.fromEntries(COLLABORATIVE_STAGES.map(({ id: stageKey }) => [stageKey, stageId]))
      // Empty stage overrides inherit the book's model and effort at the next launch.
      prefs.collaborativeAgentSettings = {}
    }
    if (patch.routes !== undefined) {
      routing.routes = mergeChoices(routing.routes, object(patch.routes, 'routes'), (task, id) => {
        if (!Object.hasOwn(global.routes, task)) throw new Error('未知任务 ' + task)
        if (id !== null) checkProfile(id)
      })
    }
    if (patch.reviewerProfileId !== undefined) {
      if (patch.reviewerProfileId === null) delete routing.reviewerProfileId
      else { checkProfile(patch.reviewerProfileId); routing.reviewerProfileId = patch.reviewerProfileId }
    }
    const checkStage = stage => {
      if (!COLLABORATIVE_STAGES.some(x => x.id === stage)) throw new Error('未知协作环节 ' + stage)
    }
    if (patch.stageModels !== undefined) {
      prefs.collaborativeModels = mergeChoices(prefs.collaborativeModels, object(patch.stageModels, 'stageModels'), (stage, id) => {
        checkStage(stage)
        if (id !== null && !collaborativeAgentProvider(id)) {
          if (isTaskAgent(global.profiles.find(x => x.id === id)?.provider)) throw new Error('协作环节请使用 Agent 提供方名称')
          checkProfile(id)
        }
        if (prefs.collaborativeModels?.[stage] !== id && prefs.collaborativeAgentSettings) delete prefs.collaborativeAgentSettings[stage]
      })
    }
    if (patch.stageAgentSettings !== undefined) {
      const stageSettings = { ...prefs.collaborativeAgentSettings }
      for (const [stage, values] of Object.entries(object(patch.stageAgentSettings, 'stageAgentSettings'))) {
        checkStage(stage)
        if (values === null) { delete stageSettings[stage]; continue }
        if (prefs.collaborativeModels?.[stage] && !collaborativeAgentProvider(prefs.collaborativeModels[stage])) throw new Error('此协作环节使用应用模型配置')
        stageSettings[stage] = mergeChoices(stageSettings[stage], object(values, stage), (key, value) => {
          if (!['model', 'reasoningEffort'].includes(key) || (value !== null && (typeof value !== 'string' || value !== value.trim() || value.length > (key === 'model' ? 256 : 64)))) throw new Error('协作环节模型设置无效 ' + key)
        })
      }
      prefs.collaborativeAgentSettings = stageSettings
    }
    prefs.modelRouting = routing
    db.prepare('UPDATE projects SET default_execution_mode=?, creative_preferences_json=?, updated_at=? WHERE id=?')
      .run(mode, JSON.stringify(prefs), new Date().toISOString(), projectId)
    return read(projectId)
  }
  return { read, save }
}
