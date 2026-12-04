import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { taskAgentProfile } from '../task-agent-profiles.js'
import { generateComparison, generateComparisonCodex } from '../reference-comparison.js'
import { createReferenceNovelRepository, REFERENCE_GUIDE_LIMIT } from '../reference-novels.js'
import { compilePrompt } from '../prompt-compiler.js'
import { AntigravityAgentGateway } from '../antigravity-agent-gateway.js'
import { agentProviderModel, agentProviderReasoningEffort } from '../agent-gateway-router.js'

/**
 * 创建参考书同场景盲评与导入风格自动分析工作流服务。
 */
export function createReferenceWorkflows({
  openDatabase,
  getUserDataPath,
  bookAgentSettings,
  bookModels,
  getModelApiKey,
  getCodexGateway,
  getModelGateway,
  runGenerationTask,
  createAntigravityGateway = (options) => new AntigravityAgentGateway(options),
}) {
  const activeComparisons = new Map()
  const activeImportAnalyses = new Set()

  async function runReferenceComparison(payload) {
    const repo = createReferenceNovelRepository(openDatabase())
    const resume = payload.comparisonId ? repo.resumeComparison(payload.projectId, payload.comparisonId) : null
    const input = resume?.input || repo.comparisonInput(payload)
    let comparisonId = payload.comparisonId || ''
    let latestProgress
    let comparisonGateway
    let model
    if (activeComparisons.has(payload.projectId)) throw new Error('本书已有一组盲评正在生成')
    const controller = new AbortController()
    activeComparisons.set(payload.projectId, controller)
    try {
      let generate
      const selectedProfileId = payload.modelProfileId || (payload.backend === 'app' ? bookModels(payload.projectId).routes.planning_field : '')
      const backend = resume?.model.provider || (payload.backend === 'app' ? taskAgentProfile(selectedProfileId)?.provider || 'app' : payload.backend)
      if (backend === 'antigravity' && !resume?.model.profileId) {
        const defaults = bookAgentSettings(payload.projectId)
        comparisonGateway = createAntigravityGateway({ settingsProvider: () => defaults })
        const settings = resume?.model || {
          provider: backend, model: agentProviderModel(defaults, backend), reasoningEffort: agentProviderReasoningEffort(defaults, backend),
        }
        const cwd = path.join(getUserDataPath(), 'codex-diagnostics')
        fs.mkdirSync(cwd, { recursive: true, mode: 0o700 })
        const diagnostic = await comparisonGateway.testConnection({ cwd, ...settings })
        model = { provider: backend, model: diagnostic.selected.model, reasoningEffort: diagnostic.selected.reasoningEffort }
        if (!model.model) throw new Error('Antigravity 尚未返回可用于同场景盲评的模型')
        generate = async (messages, signal) => {
          signal.throwIfAborted()
          const result = await comparisonGateway.prompt({
            agentRunId: randomBytes(16).toString('hex'), agentStepId: 'blind-trial', messages, signal,
            outputSchema: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } },
            settings: { ...model, isolatedScene: true },
          })
          return result.structuredOutput?.text
        }
      } else if (backend === 'codex') {
        const defaults = bookAgentSettings(payload.projectId)
        const settings = resume?.model || { model: agentProviderModel(defaults, 'codex'), reasoningEffort: agentProviderReasoningEffort(defaults, 'codex'), fastMode: Boolean(defaults.fastMode) }
        if (!settings.model) throw new Error('请先在 Codex 设置中选择具体模型，以便各稿使用相同配置')
        model = { provider: 'codex', ...settings }
        generate = (messages, signal) => generateComparisonCodex(getCodexGateway(), settings, messages, signal)
      } else {
        const settings = bookModels(payload.projectId)
        const profile = settings.profiles.find(item => item.id === (resume?.model.profileId || payload.modelProfileId || settings.routes.planning_field) && item.enabled)
        if (!profile?.model || !profile.baseUrl || profile.provider === 'mock') throw new Error('请选择已配置的应用模型')
        if (resume && JSON.stringify(profile) !== JSON.stringify(resume.model.profileSnapshot)) throw new Error('这组盲评的模型配置已变化，请恢复配置后续接')
        const apiKey = getModelApiKey(profile.id)
        if (profile.provider !== 'local' && !apiKey) throw new Error('请先配置所选模型的 API Key')
        model = { provider: profile.provider, model: profile.model, profileId: profile.id, profileSnapshot: profile }
        const modelGateway = getModelGateway()
        generate = async (messages, signal) => {
          if (signal.aborted) throw new Error('盲评已停止或超时')
          const taskId = 'blind-' + randomBytes(16).toString('hex')
          const cancel = () => { void modelGateway.cancel(taskId) }
          signal.addEventListener('abort', cancel, { once: true })
          try {
            const result = await modelGateway.generate({ task: input.task === 'rewrite' ? 'rewrite' : 'chapter',
              modelProfile: profile, apiKey, compiledPrompt: { messages, snapshot: {} } }, { taskId,
              onPrepared: prepared => {
                model.reasoningEffort = prepared.parameters.reasoning_effort || prepared.parameters.reasoning?.effort || ''
                model.temperature = prepared.temperature
              } })
            if (result.execution === 'mock') throw new Error('盲评需要实际模型输出')
            return result.text || result.manuscript
          } finally { signal.removeEventListener('abort', cancel) }
        }
      }
      await generateComparison(input, async messages => {
        controller.signal.throwIfAborted()
        const timeout = AbortSignal.timeout(5 * 60 * 1000)
        const signal = AbortSignal.any([controller.signal, timeout])
        try {
          const text = await generate(messages, signal)
          signal.throwIfAborted()
          return text
        } catch (error) {
          if (controller.signal.aborted) throw new Error('盲评已停止')
          if (timeout.aborted) throw new Error('单稿生成超过5分钟，请重试')
          throw error
        }
      }, { order: resume?.order, outputs: resume?.outputs, save: async progress => {
        latestProgress = progress
        const saved = repo.storeComparison(input, model, progress, comparisonId)
        comparisonId = saved.id
      } })
      return repo.comparison(payload.projectId, comparisonId)
    } catch (error) {
      if (!comparisonId || !latestProgress) throw error
      return repo.storeComparison(input, model, latestProgress, comparisonId, error.message)
    } finally {
      activeComparisons.delete(payload.projectId)
      await comparisonGateway?.shutdown()
    }
  }

  function stopReferenceComparison(projectId) {
    activeComparisons.get(projectId)?.abort()
  }

  async function analyzeImportedReferences(event, payload, repo, result) {
    const projectId = payload.projectId
    if (!result.needsAnalysis || !['app_model', 'codex', 'antigravity'].includes(payload.analyzeWith)) return result
    if (activeImportAnalyses.has(projectId)) return { ...result, analysisError: '本书已有分析正在运行，请稍后刷新资料。' }
    activeImportAnalyses.add(projectId)
    try {
      const analysisPreset = payload.analysisPreset
      const revision = result.guide?.revision || 0
      const packet = repo.taskPacket({ projectId, analysisPreset })
      let text
      if (payload.analyzeWith === 'codex') {
        const defaults = bookAgentSettings(payload.projectId)
        const { messages } = compilePrompt({ task: 'planning_field', referenceStyleAnalysis: true, instruction: packet.instruction })
        text = await generateComparisonCodex(getCodexGateway(), {
          model: agentProviderModel(defaults, 'codex'), reasoningEffort: agentProviderReasoningEffort(defaults, 'codex'), fastMode: Boolean(defaults.fastMode),
        }, messages, AbortSignal.timeout(5 * 60 * 1000))
      } else {
        const generated = await runGenerationTask(event, {
          taskId: 'reference-import-' + randomBytes(16).toString('hex'), task: 'planning_field', intent: 'analysis',
          projectId, modelProfileId: payload.analyzeWith === 'antigravity' ? 'agent:antigravity' : payload.modelProfileId, referenceStyleAnalysis: true, referenceAnalysisPreset: analysisPreset,
          referenceMode: 'analysis', referenceInputDigest: packet.inputDigest, referenceSourceDigest: packet.sourceDigest,
        })
        if (generated.execution === 'mock') throw new Error('请配置分析模型或选择 Codex 后再分析')
        text = generated.text
      }
      text = String(text || '').trim()
      if (!text || text.length > REFERENCE_GUIDE_LIMIT) throw new Error('模型返回内容为空或超过规范字数限制，请重新分析')
      const draft = { projectId, mode: 'analysis', analysisPreset, inputDigest: packet.inputDigest, sourceDigest: packet.sourceDigest, revision, text }
      return { ...repo.saveGuide(draft), generatedDraft: true }
    } catch (error) {
      return { ...repo.state(projectId), analysisError: error.message }
    } finally {
      activeImportAnalyses.delete(projectId)
    }
  }

  return {
    runReferenceComparison,
    stopReferenceComparison,
    analyzeImportedReferences,
    _activeComparisons: activeComparisons,
    _activeImportAnalyses: activeImportAnalyses,
  }
}
