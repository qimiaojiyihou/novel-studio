import fs from 'node:fs'
import path from 'node:path'
import { isTaskAgent } from '../task-agent-profiles.js'
import {
  PROMPT_EVAL_BENCHMARK,
  URBAN_SUSPENSE_BENCHMARK,
  planningPromptProfile,
  urbanSuspenseDeterministicEvaluation,
} from '../creative-quality.js'
import { aggregatePromptEvalResults, scorePromptEvalCase, validatePromptEvalSuite } from '../prompt-evaluator.js'
import { runWithStructuredOutputRetry } from '../structured-output-retry.js'

/**
 * 创建基准评测运行器（负责提示词评测集与都市悬疑三章端到端基准的调度与暂停/继续/取消控制）。
 */
export function createBenchmarkRunner({
  getAppPath,
  fallbackRootDir,
  createBenchmarkRun,
  getBenchmarkRun,
  updateBenchmarkRun,
  startBenchmarkStep,
  finishBenchmarkStep,
  loadModelSettings,
  loadWorkspaceSnapshot,
  loadPlanningCenter,
  loadKnowledgeCenter,
  updateChapter,
  updatePlanningEntity,
  savePlanningDocument,
  createKnowledgeCandidate,
  resolveKnowledgeCandidate,
  listQualityReports,
  runGenerationTask,
  reviewGenerationQuality,
  cancelModelTask,
}) {
  const activeBenchmarkTasks = new Map()
  const activeBenchmarkControls = new Map()

  function publishBenchmarkEvent(event, payload) {
    if (event?.sender && !event.sender.isDestroyed()) event.sender.send('benchmark:event', payload)
  }

  function promptEvalSuite() {
    const candidates = [
      path.join(getAppPath(), 'research', 'prompt-eval-cases.json'),
      path.join(fallbackRootDir, 'research', 'prompt-eval-cases.json'),
    ]
    const filePath = candidates.find((candidate) => fs.existsSync(candidate))
    if (!filePath) throw new Error('提示词评测集文件缺失')
    return validatePromptEvalSuite(JSON.parse(fs.readFileSync(filePath, 'utf8')))
  }

  function benchmarkCancelledError() {
    return Object.assign(new Error('基准运行已取消'), { name: 'GenerationCancelledError' })
  }

  async function waitForBenchmarkControl(runId, event) {
    const control = activeBenchmarkControls.get(runId)
    if (!control) return
    if (control.cancelled) throw benchmarkCancelledError()
    let published = false
    while (control.paused) {
      if (!published) {
        publishBenchmarkEvent(event, { runId, type: 'paused', run: getBenchmarkRun(runId) })
        published = true
      }
      await new Promise((resolve) => setTimeout(resolve, 200))
      if (control.cancelled) throw benchmarkCancelledError()
    }
  }

  function promptEvalGenerationPayload(run, definition) {
    const chapter = loadWorkspaceSnapshot(run.projectId).chapters[0]
    const input = definition.input || {}
    const requiredScenes = (input.requiredScenes || ['评测场景']).map((title, index) => ({
      id: `S${index + 1}`,
      title,
      goal: `完成“${title}”中的具体目标`,
      result: index === (input.requiredScenes || ['评测场景']).length - 1 ? '停在评测边界' : '状态变化并进入下一场',
    }))
    updateChapter({
      id: chapter.id,
      manuscript: input.textFact || input.draft || '',
      card: {
        goal: definition.title,
        protagonistGoal: input.sceneGoal || '完成当前案例指定的行动目标',
        resistance: input.constraint || input.rule || input.openCost || '已确认边界限制当前行动',
        turningPoint: '由人物行动或新信息触发局势变化',
        payoff: '取得当前案例允许的进展',
        cost: input.openCost || '行动压缩后续选择',
        ending: input.ending || '严格停在当前评测案例指定的边界',
        requiredScenes,
      },
    })
    const instruction = [
      `这是固定提示词回归案例“${definition.title}”。`,
      `评测输入：${JSON.stringify(input)}`,
      definition.task === 'continuity_audit' && input.canon
        ? `来源声明：input.canon 是已确认设定，位置为“固定评测输入.canon”；input.draft 是当前正文，位置为“第 1 章评测正文”。`
        : '',
      '严格执行输入中的事实和边界，不解释评测过程。',
    ].filter(Boolean).join('\n')
    if (definition.task === 'rewrite') return {
      runtimeTask: 'rewrite',
      payload: { chapterId: chapter.id, modelProfileId: run.generatorProfileId, selectedText: input.selectedText || '', rewriteMode: input.mode || 'general', instruction },
    }
    if (definition.task === 'voice_audit') return {
      runtimeTask: 'planning_field',
      payload: {
        chapterId: chapter.id,
        modelProfileId: run.generatorProfileId,
        promptProfile: 'generic',
        planning: { scopeType: 'audit', fieldKey: 'voiceAudit', fieldLabel: '人物声音审计', targetLabel: '评测对白', currentValue: '', nearbyContext: JSON.stringify(input), boundaries: '审计必须从多维语言习惯判断，不依赖添加口头禅。' },
        instruction: `${instruction}\n输出一份具体、可执行的人物声音区分审计。`,
      },
    }
    return {
      runtimeTask: definition.task,
      payload: {
        chapterId: chapter.id,
        modelProfileId: run.generatorProfileId,
        intent: definition.task === 'chapter' ? 'draft' : 'analysis',
        instruction,
      },
    }
  }

  async function runBenchmark(event, payload = {}) {
    const fixture = payload.fixtureId === PROMPT_EVAL_BENCHMARK.id ? PROMPT_EVAL_BENCHMARK : URBAN_SUSPENSE_BENCHMARK
    const run = createBenchmarkRun({
      generatorProfileId: payload.generatorProfileId,
      reviewerProfileId: payload.reviewerProfileId || payload.generatorProfileId,
      fixture,
    })
    const benchmarkProfiles = new Map(loadModelSettings().profiles
      .filter(profile => isTaskAgent(profile.provider) && [run.generatorProfileId, run.reviewerProfileId].includes(profile.id))
      .map(profile => [profile.id, profile]))
    const totalSteps = fixture.id === PROMPT_EVAL_BENCHMARK.id ? promptEvalSuite().cases.length * 2 : 22
    activeBenchmarkControls.set(run.id, { paused: false, cancelled: false })
    updateBenchmarkRun(run.id, { status: 'running', summary: { completedSteps: 0, totalSteps, paused: false } })
    publishBenchmarkEvent(event, { runId: run.id, type: 'started', run: getBenchmarkRun(run.id) })
    let completedSteps = 0

    const executeStep = async (stepKey, task, generationPayload, onComplete = null) => {
      await waitForBenchmarkControl(run.id, event)
      const step = startBenchmarkStep({ runId: run.id, stepKey, task, input: generationPayload })
      const taskId = `benchmark-${run.id}-${step.position}`
      activeBenchmarkTasks.set(run.id, taskId)
      publishBenchmarkEvent(event, { runId: run.id, type: 'step-started', step: { ...step, taskId } })
      try {
        if (activeBenchmarkControls.get(run.id)?.cancelled) throw benchmarkCancelledError()
        const execution = await runWithStructuredOutputRetry({
          task,
          payload: generationPayload,
          // 保留两次重试：一次应对传输/JSON 截断，一次应对 Schema 语义补修。
          maxRetries: 2,
          runAttempt: ({ attempt, payload: attemptPayload, retryOfId }) => {
            const attemptTaskId = attempt === 1 ? taskId : `${taskId}-structured-retry-${attempt}`
            activeBenchmarkTasks.set(run.id, attemptTaskId)
            return runGenerationTask(event, {
              ...attemptPayload,
              taskId: attemptTaskId,
              task,
              projectId: run.projectId,
            }, { retryOfId, benchmarkProfile: benchmarkProfiles.get(attemptPayload.modelProfileId) })
          },
          onRetry: ({ error, nextAttempt, retryOfId }) => {
            publishBenchmarkEvent(event, {
              runId: run.id,
              type: 'step-retrying',
              stepId: step.id,
              task,
              nextAttempt,
              retryOfId,
              error: error.message,
            })
          },
        })
        const result = execution.result
        if (result.cancelled) throw Object.assign(new Error('基准运行已取消'), { name: 'GenerationCancelledError' })
        if (onComplete) await onComplete(result)
        const finished = finishBenchmarkStep(step.id, {
          generationRecordId: result.generationRecordId,
          output: execution.retryCount ? {
            ...result,
            structuredRetry: { count: execution.retryCount, retryOfId: execution.retryOfId },
          } : result,
        })
        completedSteps += 1
        publishBenchmarkEvent(event, { runId: run.id, type: 'step-completed', step: finished, completedSteps })
        return result
      } catch (error) {
        finishBenchmarkStep(step.id, { status: error?.name === 'GenerationCancelledError' ? 'cancelled' : 'failed', error: error.message })
        throw error
      } finally {
        activeBenchmarkTasks.delete(run.id)
      }
    }

    try {
      if (fixture.id === PROMPT_EVAL_BENCHMARK.id) {
        const results = []
        for (const definition of promptEvalSuite().cases) {
          const prepared = promptEvalGenerationPayload(run, definition)
          const generated = await executeStep(`eval-${definition.id}-generate`, prepared.runtimeTask, prepared.payload)
          const output = generated.manuscript || generated.text || JSON.stringify(generated.card || generated.scenePlan || generated.stateSnapshot || generated.audit || {})
          let scored = null
          await executeStep(`eval-${definition.id}-review`, 'quality_review', {
            chapterId: prepared.payload.chapterId,
            modelProfileId: run.reviewerProfileId,
            intent: 'analysis',
            parentGenerationId: generated.generationRecordId,
            evaluationCase: { id: definition.id, title: definition.title, assertions: definition.assertions },
            sourceGeneration: { id: generated.generationRecordId, task: definition.task, intent: 'analysis', output },
          }, (review) => {
            scored = scorePromptEvalCase(definition, review.review?.assertionScores, {
              execution: generated.execution === 'remote' && review.execution === 'remote' ? 'remote' : 'mock',
              assertionEvidence: review.review?.assertionEvidence,
              requireEvidence: true,
              blockingIssues: review.review?.issues,
            })
            review.promptEvalScore = scored
          })
          results.push(scored)
        }
        const aggregate = aggregatePromptEvalResults(results)
        const summary = {
          completedSteps,
          totalSteps,
          results,
          modelAverage: aggregate.average,
          automaticPassed: aggregate.passed,
          finalPassed: aggregate.passed,
          verdict: aggregate.verdict,
          execution: aggregate.execution,
        }
        const completed = updateBenchmarkRun(run.id, { status: 'completed', summary })
        publishBenchmarkEvent(event, { runId: run.id, type: 'completed', run: completed })
        return completed
      }

      for (const field of URBAN_SUSPENSE_BENCHMARK.planningFields) {
        const center = loadPlanningCenter(run.projectId)
        let targetType = 'document'
        let targetId = field.scopeType
        let currentValue = center.documents[field.scopeType]?.content?.[field.fieldKey] || ''
        if (field.entityKind === 'character') {
          targetType = 'entity'
          targetId = center.characters[0].id
          currentValue = center.characters[0].data[field.fieldKey] || ''
        }
        const planning = {
          ...field,
          targetType,
          targetId,
          targetLabel: field.entityKind === 'character' ? '林砚' : URBAN_SUSPENSE_BENCHMARK.project.title,
          sectionLabel: field.scopeType,
          currentValue,
          nearbyContext: URBAN_SUSPENSE_BENCHMARK.project.idea,
          boundaries: '医生只是嫌疑人；第一章尚未取得钥匙，第二章取得但不使用，第三章午夜首次使用且只使用一次；第三章停在门后第一次传出自己的声音和一个即时反应，不重复声音，不继续调查或解释来源。',
        }
        await executeStep(`planning-${field.fieldKey}`, 'planning_field', {
          modelProfileId: run.generatorProfileId,
          planning,
          promptProfile: planningPromptProfile(planning),
        }, async (result) => {
          if (targetType === 'entity') {
            const entity = loadPlanningCenter(run.projectId).characters.find((item) => item.id === targetId)
            updatePlanningEntity({ id: targetId, data: { ...entity.data, [field.fieldKey]: result.text } })
          } else {
            const document = loadPlanningCenter(run.projectId).documents[targetId]
            savePlanningDocument({ projectId: run.projectId, kind: targetId, content: { ...document.content, [field.fieldKey]: result.text } })
          }
        })
      }

      const chapters = loadWorkspaceSnapshot(run.projectId).chapters
      const draftGenerations = []
      for (const chapter of chapters) {
        await executeStep(`chapter-${chapter.chapter_no}-card`, 'chapter_card', {
          chapterId: chapter.id,
          modelProfileId: run.generatorProfileId,
        }, (result) => updateChapter({ id: chapter.id, card: result.card }))
        await executeStep(`chapter-${chapter.chapter_no}-scenes`, 'scene_plan', {
          chapterId: chapter.id,
          modelProfileId: run.generatorProfileId,
        }, (result) => updateChapter({ id: chapter.id, scenePlan: result.scenePlan }))
        const manuscript = await executeStep(`chapter-${chapter.chapter_no}-draft`, 'chapter', {
          chapterId: chapter.id,
          intent: 'draft',
          modelProfileId: run.generatorProfileId,
        }, (result) => updateChapter({ id: chapter.id, manuscript: result.manuscript }))
        draftGenerations.push(manuscript)

        await waitForBenchmarkControl(run.id, event)
        const qualityStep = startBenchmarkStep({ runId: run.id, stepKey: `chapter-${chapter.chapter_no}-quality`, task: 'quality_review', input: { generationRecordId: manuscript.generationRecordId } })
        const qualityTaskId = `benchmark-${run.id}-quality-${chapter.chapter_no}`
        activeBenchmarkTasks.set(run.id, qualityTaskId)
        publishBenchmarkEvent(event, { runId: run.id, type: 'step-started', step: { ...qualityStep, taskId: qualityTaskId } })
        try {
          const report = await reviewGenerationQuality(event, {
            generationRecordId: manuscript.generationRecordId,
            reviewerProfileId: run.reviewerProfileId,
            taskId: qualityTaskId,
          }, { benchmarkProfile: benchmarkProfiles.get(run.reviewerProfileId) })
          if (report.cancelled) throw benchmarkCancelledError()
          const finished = finishBenchmarkStep(qualityStep.id, {
            generationRecordId: report.reviewerGenerationRecordId,
            qualityReportId: report.id,
            output: report,
          })
          completedSteps += 1
          publishBenchmarkEvent(event, { runId: run.id, type: 'step-completed', step: finished, completedSteps })
        } catch (error) {
          finishBenchmarkStep(qualityStep.id, { status: error?.name === 'GenerationCancelledError' ? 'cancelled' : 'failed', error: error.message })
          throw error
        } finally {
          activeBenchmarkTasks.delete(run.id)
        }

        await executeStep(`chapter-${chapter.chapter_no}-state`, 'chapter_state_extract', {
          chapterId: chapter.id,
          modelProfileId: run.reviewerProfileId,
        }, (result) => {
          const candidate = createKnowledgeCandidate({
            projectId: run.projectId,
            chapterId: chapter.id,
            task: 'chapter_state_extract',
            payload: result.stateSnapshot,
            model: result.model,
          })
          resolveKnowledgeCandidate({ id: candidate.id, status: 'accepted' })
        })
      }

      const completedWorkspace = loadWorkspaceSnapshot(run.projectId)
      const stateSnapshots = loadKnowledgeCenter(run.projectId).stateSnapshots
      const completedPlanning = loadPlanningCenter(run.projectId)
      const deterministicCrossEvaluation = urbanSuspenseDeterministicEvaluation({
        chapters: completedWorkspace.chapters,
        stateSnapshots,
        hardRules: completedPlanning.documents?.world?.content?.hardRules || '',
      })
      const crossChapterSource = [
        ...completedWorkspace.chapters.map((chapter) => `【第 ${chapter.chapter_no} 章《${chapter.title}》正文】\n${chapter.manuscript}`),
        ...stateSnapshots.sort((left, right) => left.chapterNo - right.chapterNo)
          .map((snapshot) => `【第 ${snapshot.chapterNo} 章章后状态】\n${JSON.stringify(snapshot.payload)}`),
      ].join('\n\n')
      let crossChapterScore = null
      const lastDraft = draftGenerations.at(-1)
      await executeStep('cross-chapter-quality', 'quality_review', {
        chapterId: completedWorkspace.chapters.at(-1)?.id,
        modelProfileId: run.reviewerProfileId,
        intent: 'analysis',
        parentGenerationId: lastDraft?.generationRecordId || '',
        evaluationCase: {
          id: URBAN_SUSPENSE_BENCHMARK.id,
          title: '都市悬疑三章跨章连续性与边界',
          assertions: URBAN_SUSPENSE_BENCHMARK.evaluationAssertions,
        },
        sourceGeneration: {
          id: lastDraft?.generationRecordId || '',
          task: 'chapter',
          intent: 'analysis',
          output: crossChapterSource,
        },
      }, (review) => {
        crossChapterScore = scorePromptEvalCase(
          { id: URBAN_SUSPENSE_BENCHMARK.id, assertions: URBAN_SUSPENSE_BENCHMARK.evaluationAssertions },
          review.review?.assertionScores,
          {
            execution: review.execution,
            assertionEvidence: review.review?.assertionEvidence,
            requireEvidence: true,
            scoreOverrides: deterministicCrossEvaluation.scores,
            blockingIssues: review.review?.issues,
          },
        )
        review.promptEvalScore = crossChapterScore
        review.deterministicEvaluation = deterministicCrossEvaluation
      })

      const reports = listQualityReports({ projectId: run.projectId })
      const remote = reports.length === 3 && reports.every((report) => report.execution === 'remote')
      const automaticPassed = remote && reports.every((report) => report.aggregate.automaticPassed) && Boolean(crossChapterScore?.passed)
      const summary = {
        completedSteps,
        totalSteps,
        chapterCount: 3,
        reportIds: reports.map((report) => report.id),
        modelAverage: reports.length ? Number((reports.reduce((sum, report) => sum + Number(report.aggregate.modelAverage || 0), 0) / reports.length).toFixed(2)) : 0,
        crossChapterScore,
        deterministicCrossChecks: deterministicCrossEvaluation.checks,
        automaticPassed,
        finalPassed: false,
        verdict: automaticPassed ? 'awaiting_human_review' : 'fail',
        execution: remote ? 'remote' : 'mock',
      }
      const completed = updateBenchmarkRun(run.id, { status: 'completed', summary })
      publishBenchmarkEvent(event, { runId: run.id, type: 'completed', run: completed })
      return completed
    } catch (error) {
      const cancelled = error?.name === 'GenerationCancelledError'
      const failed = updateBenchmarkRun(run.id, { status: cancelled ? 'cancelled' : 'failed', summary: { completedSteps, totalSteps, paused: false }, error: error.message })
      publishBenchmarkEvent(event, { runId: run.id, type: cancelled ? 'cancelled' : 'failed', run: failed, error: error.message })
      if (cancelled) return failed
      throw error
    } finally {
      activeBenchmarkControls.delete(run.id)
      activeBenchmarkTasks.delete(run.id)
    }
  }

  function pauseBenchmark(event, runId) {
    const control = activeBenchmarkControls.get(runId)
    const run = getBenchmarkRun(runId)
    if (!control || !run || run.status !== 'running') return run
    control.paused = true
    const updated = updateBenchmarkRun(runId, { status: 'running', summary: { ...run.summary, paused: true } })
    publishBenchmarkEvent(event, { runId, type: 'pause-requested', run: updated })
    return updated
  }

  function resumeBenchmark(event, runId) {
    const control = activeBenchmarkControls.get(runId)
    const run = getBenchmarkRun(runId)
    if (!control || !run || run.status !== 'running') return run
    control.paused = false
    const updated = updateBenchmarkRun(runId, { status: 'running', summary: { ...run.summary, paused: false } })
    publishBenchmarkEvent(event, { runId, type: 'resumed', run: updated })
    return updated
  }

  async function cancelBenchmark(runId) {
    const control = activeBenchmarkControls.get(runId)
    if (control) control.cancelled = true
    const taskId = activeBenchmarkTasks.get(runId)
    if (taskId) await cancelModelTask(taskId)
    const run = getBenchmarkRun(runId)
    if (run && ['pending', 'running'].includes(run.status)) {
      return updateBenchmarkRun(runId, { status: 'cancelled', summary: run.summary, error: '用户取消基准运行' })
    }
    return run
  }

  return {
    publishBenchmarkEvent,
    promptEvalSuite,
    runBenchmark,
    pauseBenchmark,
    resumeBenchmark,
    cancelBenchmark,
    _controls: activeBenchmarkControls,
    _tasks: activeBenchmarkTasks,
  }
}
