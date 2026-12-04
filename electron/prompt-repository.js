import { voiceLibrary } from './reference-voice.js'
import { randomUUID } from 'node:crypto'
import { builtInPromptTemplate } from './prompt-templates.js'

function parseJson(value, fallback = {}) {
  try {
    return value ? JSON.parse(value) : fallback
  } catch {
    return fallback
  }
}

function cleanText(value) {
  return String(value ?? '').trim()
}

const PROMPT_TASKS = ['planning_field', 'chapter_card', 'scene_plan', 'chapter', 'rewrite', 'chapter_state_extract', 'continuity_audit', 'quality_review']
const SCOPE_RANK = { project: 1, volume: 2, chapter: 3 }

function mapTemplate(row) {
  return row ? {
    id: row.id,
    task: row.task,
    name: row.name,
    kind: row.kind,
    enabled: Boolean(row.enabled),
    version: Number(row.current_version),
    content: parseJson(row.content_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  } : null
}

function mapAddon(row) {
  return row ? {
    id: row.id,
    name: row.name,
    category: row.category,
    kind: row.kind,
    enabled: Boolean(row.enabled),
    version: Number(row.current_version),
    content: row.content,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  } : null
}

function mapGenerationRecord(row) {
  return row ? {
    id: row.id,
    taskId: row.task_id,
    projectId: row.project_id,
    chapterId: row.chapter_id || '',
    task: row.task,
    status: row.status,
    modelProfileId: row.model_profile_id || '',
    model: parseJson(row.model_json),
    promptTemplateId: row.prompt_template_id,
    promptTemplateVersion: Number(row.prompt_template_version),
    promptSnapshot: parseJson(row.prompt_snapshot_json),
    parameters: parseJson(row.parameters_json),
    output: row.output_text,
    error: row.error,
    request: parseJson(row.request_json),
    retryOfId: row.retry_of_id || '',
    intent: row.generation_intent || 'draft',
    parentGenerationId: row.parent_generation_id || '',
    executionBackend: row.execution_backend || '',
    agentRunId: row.agent_run_id || '',
    agentStepId: row.agent_step_id || '',
    attemptCount: Number(row.attempt_count || 1),
    events: parseJson(row.events_json, []),
    usage: {
      promptTokens: Number(row.prompt_tokens || 0),
      completionTokens: Number(row.completion_tokens || 0),
      cachedTokens: Number(row.cached_tokens || 0),
      totalTokens: Number(row.total_tokens || 0),
    },
    durationMs: Number(row.duration_ms || 0),
    createdAt: row.created_at,
    completedAt: row.completed_at,
  } : null
}

export function createPromptRepository(database, {
  now = () => new Date().toISOString(),
  createId = (prefix) => `${prefix}-${randomUUID()}`,
} = {}) {
  const projectById = database.prepare('SELECT * FROM projects WHERE id = ?')
  const chapterById = database.prepare('SELECT * FROM chapters WHERE id = ?')

  function assertProject(projectId) {
    const project = projectById.get(projectId)
    if (!project) throw new Error('项目不存在')
    return project
  }

  function assertScope(projectId, scopeType, scopeId) {
    if (scopeType === 'project' && scopeId === projectId) return
    if (scopeType === 'volume') {
      const volume = database.prepare("SELECT id FROM planning_entities WHERE id = ? AND project_id = ? AND kind = 'volume'").get(scopeId, projectId)
      if (volume) return
    }
    if (scopeType === 'chapter') {
      const chapter = chapterById.get(scopeId)
      if (chapter?.project_id === projectId) return
    }
    throw new Error('提示词作用范围不属于当前项目')
  }

  function resolveVolume(projectId, chapter, explicitVolumeId = '') {
    const volumeId = cleanText(explicitVolumeId || parseJson(chapter?.card_json).volumeId)
    if (!volumeId) return null
    const volume = database.prepare(`
      SELECT * FROM planning_entities WHERE id = ? AND project_id = ? AND kind = 'volume'
    `).get(volumeId, projectId)
    return volume ? { ...volume, data: parseJson(volume.data_json) } : null
  }

  function ensureStyleProfile(projectId, scopeType, scopeId, name, text) {
    const current = database.prepare(`
      SELECT * FROM style_profiles WHERE project_id = ? AND scope_type = ? AND scope_id = ?
    `).get(projectId, scopeType, scopeId)
    const customText = cleanText(text)
    if (!current) {
      const createdAt = now()
      database.prepare(`
        INSERT INTO style_profiles (id, project_id, scope_type, scope_id, name, style_json, custom_text, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, '{}', ?, ?, ?)
      `).run(createId('style'), projectId, scopeType, scopeId, name, customText, createdAt, createdAt)
    } else if (current.custom_text !== customText || current.name !== name) {
      database.prepare('UPDATE style_profiles SET name = ?, custom_text = ?, updated_at = ? WHERE id = ?')
        .run(name, customText, now(), current.id)
    }
    return database.prepare(`
      SELECT * FROM style_profiles WHERE project_id = ? AND scope_type = ? AND scope_id = ?
    `).get(projectId, scopeType, scopeId)
  }

  function resolveTemplate(task, projectId, chapterId, volumeId) {
    const bindings = database.prepare(`
      SELECT b.*, t.name, t.task AS template_task, t.current_version, v.content_json
      FROM prompt_bindings b
      JOIN prompt_templates t ON t.id = b.template_id AND t.enabled = 1
      JOIN prompt_template_versions v ON v.template_id = t.id AND v.version = t.current_version
      WHERE b.enabled = 1 AND b.task = ? AND (b.project_id IS NULL OR b.project_id = ?)
    `).all(task, projectId)
    const rank = { global: 0, project: 1, volume: 2, chapter: 3 }
    const matching = bindings.filter((binding) => {
      if (binding.scope_type === 'global') return true
      if (binding.scope_type === 'project') return binding.scope_id === projectId
      if (binding.scope_type === 'volume') return Boolean(volumeId) && binding.scope_id === volumeId
      if (binding.scope_type === 'chapter') return Boolean(chapterId) && binding.scope_id === chapterId
      return false
    }).sort((left, right) => rank[right.scope_type] - rank[left.scope_type] || right.priority - left.priority || right.updated_at.localeCompare(left.updated_at))
    const selected = matching[0]
    if (!selected) return builtInPromptTemplate(task)
    return {
      id: selected.template_id,
      task: selected.template_task,
      name: selected.name,
      version: Number(selected.current_version),
      content: parseJson(selected.content_json),
      binding: { id: selected.id, scopeType: selected.scope_type, scopeId: selected.scope_id },
    }
  }

  function resolveAddons(task, projectId, chapterId, volumeId) {
    const bindings = database.prepare(`
      SELECT b.*, a.name, a.category, a.kind, a.current_version, v.content
      FROM prompt_addon_bindings b
      JOIN prompt_addons a ON a.id = b.addon_id AND a.enabled = 1
      JOIN prompt_addon_versions v ON v.addon_id = a.id AND v.version = a.current_version
      WHERE b.enabled = 1 AND b.project_id = ? AND (b.task = '*' OR b.task = ?)
    `).all(projectId, task)
    return bindings.filter((binding) => {
      if (binding.scope_type === 'project') return binding.scope_id === projectId
      if (binding.scope_type === 'volume') return Boolean(volumeId) && binding.scope_id === volumeId
      if (binding.scope_type === 'chapter') return Boolean(chapterId) && binding.scope_id === chapterId
      return false
    }).sort((left, right) => SCOPE_RANK[left.scope_type] - SCOPE_RANK[right.scope_type]
      || left.priority - right.priority || left.created_at.localeCompare(right.created_at))
      .map((binding) => ({
        id: binding.addon_id,
        name: binding.name,
        category: binding.category,
        kind: binding.kind,
        version: Number(binding.current_version),
        content: binding.content,
        binding: {
          id: binding.id,
          scopeType: binding.scope_type,
          scopeId: binding.scope_id,
          task: binding.task,
          priority: Number(binding.priority),
        },
      }))
  }

  function resolvePromptContext({ projectId, chapterId = '', volumeId = '', task = 'chapter' }) {
    const project = projectById.get(projectId)
    if (!project) throw new Error('项目不存在')
    const chapter = chapterId ? chapterById.get(chapterId) : null
    if (chapter && chapter.project_id !== projectId) throw new Error('章节不属于当前项目')
    const volume = resolveVolume(projectId, chapter, volumeId)
    const chapterCard = parseJson(chapter?.card_json)
    const definitions = [
      { scopeType: 'project', scopeId: projectId, name: `${project.title} · 项目文风`, label: '项目级', text: project.style },
      volume ? { scopeType: 'volume', scopeId: volume.id, name: `${volume.title} · 卷级文风`, label: '卷级', text: volume.data.volumeStyle } : null,
      chapter ? { scopeType: 'chapter', scopeId: chapter.id, name: `${chapter.title} · 章节级文风`, label: '章节级', text: chapterCard.chapterStyle } : null,
    ].filter(Boolean)
    const sources = definitions.map((definition) => {
      const profile = ensureStyleProfile(projectId, definition.scopeType, definition.scopeId, definition.name, definition.text)
      return {
        profileId: profile.id,
        scopeType: definition.scopeType,
        scopeId: definition.scopeId,
        label: definition.label,
        text: profile.custom_text,
        style: parseJson(profile.style_json),
      }
    }).filter((source) => source.text || Object.keys(source.style).length)
    const packRow = database.prepare(`
      SELECT b.pack_id, b.pack_version, v.digest, v.manifest_json, v.content_json
      FROM project_pack_bindings b
      JOIN creative_pack_versions v ON v.pack_id = b.pack_id AND v.version = b.pack_version
      WHERE b.project_id = ?
    `).get(projectId)
    return {
      voiceLibrary: ['chapter', 'rewrite'].includes(task) ? voiceLibrary(database, projectId, chapter?.chapter_no) : null,
      template: resolveTemplate(task, projectId, chapter?.id || '', volume?.id || ''),
      creativePack: packRow ? {
        id: packRow.pack_id,
        version: packRow.pack_version,
        digest: packRow.digest,
        manifest: parseJson(packRow.manifest_json),
        prompt: parseJson(packRow.content_json)?.prompts?.[task] || null,
      } : null,
      addons: resolveAddons(task, projectId, chapter?.id || '', volume?.id || ''),
      style: {
        sources,
        mergedText: sources.map((source) => source.text).filter(Boolean).join('\n'),
        mergedStyle: Object.assign({}, ...sources.map((source) => source.style)),
        volume: volume ? { id: volume.id, title: volume.title } : null,
      },
    }
  }

  function loadPromptCenter(projectId) {
    const project = assertProject(projectId)
    const templates = database.prepare(`
      SELECT t.*, v.content_json
      FROM prompt_templates t
      JOIN prompt_template_versions v ON v.template_id = t.id AND v.version = t.current_version
      WHERE t.enabled = 1
      ORDER BY CASE t.kind WHEN 'built_in' THEN 0 ELSE 1 END, t.task, t.name
    `).all().map(mapTemplate)
    const addons = database.prepare(`
      SELECT a.*, v.content
      FROM prompt_addons a
      JOIN prompt_addon_versions v ON v.addon_id = a.id AND v.version = a.current_version
      WHERE a.enabled = 1
      ORDER BY a.category, CASE a.kind WHEN 'built_in' THEN 0 ELSE 1 END, a.name
    `).all().map(mapAddon)
    const bindings = database.prepare(`
      SELECT * FROM prompt_bindings WHERE project_id IS NULL OR project_id = ?
      ORDER BY task, priority DESC, updated_at DESC
    `).all(projectId).map((row) => ({
      id: row.id, projectId: row.project_id || '', scopeType: row.scope_type, scopeId: row.scope_id,
      task: row.task, templateId: row.template_id, enabled: Boolean(row.enabled), priority: Number(row.priority),
    }))
    const addonBindings = database.prepare(`
      SELECT * FROM prompt_addon_bindings WHERE project_id = ? ORDER BY priority, created_at
    `).all(projectId).map((row) => ({
      id: row.id, projectId: row.project_id, scopeType: row.scope_type, scopeId: row.scope_id,
      task: row.task, addonId: row.addon_id, enabled: Boolean(row.enabled), priority: Number(row.priority),
    }))
    const volumes = database.prepare("SELECT id, title, data_json FROM planning_entities WHERE project_id = ? AND kind = 'volume' ORDER BY position").all(projectId)
      .map((row) => ({ id: row.id, title: row.title, data: parseJson(row.data_json) }))
    const chapters = database.prepare('SELECT id, chapter_no, title, card_json FROM chapters WHERE project_id = ? ORDER BY chapter_no').all(projectId)
      .map((row) => ({ id: row.id, chapterNo: Number(row.chapter_no), title: row.title, card: parseJson(row.card_json) }))
    const storedStyles = new Map(database.prepare('SELECT * FROM style_profiles WHERE project_id = ?').all(projectId)
      .map((row) => [`${row.scope_type}:${row.scope_id}`, row]))
    const styleScopes = [
      { scopeType: 'project', scopeId: projectId, label: '项目级', name: project.title, text: project.style },
      ...volumes.map((volume) => ({ scopeType: 'volume', scopeId: volume.id, label: '卷级', name: volume.title, text: volume.data.volumeStyle || '' })),
      ...chapters.map((chapter) => ({ scopeType: 'chapter', scopeId: chapter.id, label: '章节级', name: `第 ${chapter.chapterNo} 章 · ${chapter.title}`, text: chapter.card.chapterStyle || '' })),
    ].map((scope) => {
      const stored = storedStyles.get(`${scope.scopeType}:${scope.scopeId}`)
      return { ...scope, profileId: stored?.id || '', text: scope.text, style: parseJson(stored?.style_json) }
    })
    const pack = database.prepare(`
      SELECT b.pack_id AS id, b.pack_version AS version, v.digest, v.manifest_json
      FROM project_pack_bindings b
      JOIN creative_pack_versions v ON v.pack_id = b.pack_id AND v.version = b.pack_version
      WHERE b.project_id = ?
    `).get(projectId)
    return {
      tasks: PROMPT_TASKS,
      templates,
      bindings,
      addons,
      addonBindings,
      styleScopes,
      volumes,
      chapters,
      creativePack: pack ? { ...pack, manifest: parseJson(pack.manifest_json) } : null,
    }
  }

  function savePromptTemplate(input = {}) {
    const task = cleanText(input.task)
    if (!PROMPT_TASKS.includes(task)) throw new Error('提示词任务类型不受支持')
    const content = {
      system: cleanText(input.content?.system),
      request: cleanText(input.content?.request),
      outputContract: cleanText(input.content?.outputContract),
    }
    if (!content.system || !content.request) throw new Error('系统提示和任务要求不能为空')
    const existing = input.id ? database.prepare('SELECT * FROM prompt_templates WHERE id = ?').get(input.id) : null
    const createdAt = now()
    if (existing?.kind === 'user') {
      const version = Number(existing.current_version) + 1
      database.exec('BEGIN IMMEDIATE')
      try {
        database.prepare('UPDATE prompt_templates SET task = ?, name = ?, current_version = ?, updated_at = ? WHERE id = ?')
          .run(task, cleanText(input.name) || existing.name, version, createdAt, existing.id)
        database.prepare('INSERT INTO prompt_template_versions (id, template_id, version, content_json, created_at) VALUES (?, ?, ?, ?, ?)')
          .run(createId('prompt-version'), existing.id, version, JSON.stringify(content), createdAt)
        database.exec('COMMIT')
      } catch (error) {
        database.exec('ROLLBACK')
        throw error
      }
      return mapTemplate(database.prepare(`SELECT t.*, v.content_json FROM prompt_templates t JOIN prompt_template_versions v ON v.template_id = t.id AND v.version = t.current_version WHERE t.id = ?`).get(existing.id))
    }
    const id = createId('prompt')
    database.exec('BEGIN IMMEDIATE')
    try {
      database.prepare(`INSERT INTO prompt_templates (id, task, name, kind, enabled, current_version, created_at, updated_at) VALUES (?, ?, ?, 'user', 1, 1, ?, ?)`)
        .run(id, task, cleanText(input.name) || '未命名提示词', createdAt, createdAt)
      database.prepare('INSERT INTO prompt_template_versions (id, template_id, version, content_json, created_at) VALUES (?, ?, 1, ?, ?)')
        .run(createId('prompt-version'), id, JSON.stringify(content), createdAt)
      database.exec('COMMIT')
    } catch (error) {
      database.exec('ROLLBACK')
      throw error
    }
    return mapTemplate(database.prepare(`SELECT t.*, v.content_json FROM prompt_templates t JOIN prompt_template_versions v ON v.template_id = t.id AND v.version = t.current_version WHERE t.id = ?`).get(id))
  }

  function bindPromptTemplate(input = {}) {
    const projectId = cleanText(input.projectId)
    const scopeType = cleanText(input.scopeType) || 'project'
    const scopeId = cleanText(input.scopeId) || projectId
    const task = cleanText(input.task)
    assertProject(projectId)
    assertScope(projectId, scopeType, scopeId)
    const template = database.prepare('SELECT * FROM prompt_templates WHERE id = ? AND enabled = 1').get(input.templateId)
    if (!template || template.task !== task) throw new Error('模板与当前任务不匹配')
    const createdAt = now()
    database.exec('BEGIN IMMEDIATE')
    try {
      database.prepare('DELETE FROM prompt_bindings WHERE project_id = ? AND scope_type = ? AND scope_id = ? AND task = ?')
        .run(projectId, scopeType, scopeId, task)
      database.prepare(`INSERT INTO prompt_bindings (id, project_id, scope_type, scope_id, task, template_id, enabled, priority, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, 10, ?, ?)`)
        .run(createId('prompt-binding'), projectId, scopeType, scopeId, task, template.id, createdAt, createdAt)
      database.exec('COMMIT')
    } catch (error) {
      database.exec('ROLLBACK')
      throw error
    }
    return loadPromptCenter(projectId)
  }

  function saveStyleProfile(input = {}) {
    const projectId = cleanText(input.projectId)
    const scopeType = cleanText(input.scopeType)
    const scopeId = cleanText(input.scopeId)
    const text = cleanText(input.text)
    const style = input.style && typeof input.style === 'object' ? input.style : {}
    const project = assertProject(projectId)
    assertScope(projectId, scopeType, scopeId)
    let name = project.title
    if (scopeType === 'project') {
      database.prepare('UPDATE projects SET style = ?, updated_at = ? WHERE id = ?').run(text, now(), projectId)
    } else if (scopeType === 'volume') {
      const row = database.prepare('SELECT title, data_json FROM planning_entities WHERE id = ?').get(scopeId)
      name = row.title
      database.prepare('UPDATE planning_entities SET data_json = ?, updated_at = ? WHERE id = ?')
        .run(JSON.stringify({ ...parseJson(row.data_json), volumeStyle: text }), now(), scopeId)
    } else {
      const row = chapterById.get(scopeId)
      name = row.title
      database.prepare('UPDATE chapters SET card_json = ?, updated_at = ? WHERE id = ?')
        .run(JSON.stringify({ ...parseJson(row.card_json), chapterStyle: text }), now(), scopeId)
    }
    const profile = ensureStyleProfile(projectId, scopeType, scopeId, `${name} · ${scopeType === 'project' ? '项目' : scopeType === 'volume' ? '卷级' : '章节级'}文风`, text)
    database.prepare('UPDATE style_profiles SET style_json = ?, custom_text = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(style), text, now(), profile.id)
    return loadPromptCenter(projectId)
  }

  function savePromptAddon(input = {}) {
    const content = cleanText(input.content)
    if (!content) throw new Error('提示词插件内容不能为空')
    const existing = input.id ? database.prepare('SELECT * FROM prompt_addons WHERE id = ?').get(input.id) : null
    const createdAt = now()
    if (existing?.kind === 'user') {
      const version = Number(existing.current_version) + 1
      database.exec('BEGIN IMMEDIATE')
      try {
        database.prepare('UPDATE prompt_addons SET name = ?, category = ?, current_version = ?, updated_at = ? WHERE id = ?')
          .run(cleanText(input.name) || existing.name, cleanText(input.category) || '自定义', version, createdAt, existing.id)
        database.prepare('INSERT INTO prompt_addon_versions (id, addon_id, version, content, created_at) VALUES (?, ?, ?, ?, ?)')
          .run(createId('addon-version'), existing.id, version, content, createdAt)
        database.exec('COMMIT')
      } catch (error) {
        database.exec('ROLLBACK')
        throw error
      }
      return mapAddon(database.prepare(`SELECT a.*, v.content FROM prompt_addons a JOIN prompt_addon_versions v ON v.addon_id = a.id AND v.version = a.current_version WHERE a.id = ?`).get(existing.id))
    }
    const id = createId('addon')
    database.exec('BEGIN IMMEDIATE')
    try {
      database.prepare(`INSERT INTO prompt_addons (id, name, category, kind, enabled, current_version, created_at, updated_at) VALUES (?, ?, ?, 'user', 1, 1, ?, ?)`)
        .run(id, cleanText(input.name) || '未命名插件', cleanText(input.category) || '自定义', createdAt, createdAt)
      database.prepare('INSERT INTO prompt_addon_versions (id, addon_id, version, content, created_at) VALUES (?, ?, 1, ?, ?)')
        .run(createId('addon-version'), id, content, createdAt)
      database.exec('COMMIT')
    } catch (error) {
      database.exec('ROLLBACK')
      throw error
    }
    return mapAddon(database.prepare(`SELECT a.*, v.content FROM prompt_addons a JOIN prompt_addon_versions v ON v.addon_id = a.id AND v.version = a.current_version WHERE a.id = ?`).get(id))
  }

  function setPromptAddonBinding(input = {}) {
    const projectId = cleanText(input.projectId)
    const scopeType = cleanText(input.scopeType) || 'project'
    const scopeId = cleanText(input.scopeId) || projectId
    const task = cleanText(input.task) || '*'
    assertProject(projectId)
    assertScope(projectId, scopeType, scopeId)
    if (task !== '*' && !PROMPT_TASKS.includes(task)) throw new Error('插件任务类型不受支持')
    const addon = database.prepare('SELECT id FROM prompt_addons WHERE id = ? AND enabled = 1').get(input.addonId)
    if (!addon) throw new Error('提示词插件不存在')
    const createdAt = now()
    database.prepare(`
      INSERT INTO prompt_addon_bindings (id, project_id, scope_type, scope_id, task, addon_id, enabled, priority, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(project_id, scope_type, scope_id, task, addon_id)
      DO UPDATE SET enabled = excluded.enabled, priority = excluded.priority, updated_at = excluded.updated_at
    `).run(createId('addon-binding'), projectId, scopeType, scopeId, task, addon.id, input.enabled === false ? 0 : 1, Number(input.priority || 0), createdAt, createdAt)
    return loadPromptCenter(projectId)
  }

  function startGenerationRecord(input = {}) {
    const project = projectById.get(input.projectId)
    if (!project) throw new Error('项目不存在')
    const chapter = input.chapterId ? chapterById.get(input.chapterId) : null
    if (chapter && chapter.project_id !== input.projectId) throw new Error('章节不属于当前项目')
    const snapshot = input.promptSnapshot || {}
    const id = createId('generation')
    const createdAt = now()
    database.prepare(`
      INSERT INTO generation_records (
        id, task_id, project_id, chapter_id, task, status, model_profile_id, model_json,
        prompt_template_id, prompt_template_version, prompt_snapshot_json, parameters_json,
        output_text, error, created_at, completed_at, request_json, retry_of_id, attempt_count, events_json
        , generation_intent, parent_generation_id, execution_backend, agent_run_id, agent_step_id
      ) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, '{}', '', '', ?, '', ?, ?, 1, '[]', ?, ?, ?, ?, ?)
    `).run(
      id,
      cleanText(input.taskId) || id,
      input.projectId,
      chapter?.id || null,
      cleanText(input.task) || 'chapter',
      input.modelProfileId || null,
      JSON.stringify(input.model || {}),
      cleanText(snapshot.template?.id),
      Number(snapshot.template?.version || 1),
      JSON.stringify(snapshot),
      createdAt,
      JSON.stringify(input.request || {}),
      input.retryOfId || null,
      cleanText(input.intent) || 'draft',
      input.parentGenerationId || null,
      cleanText(input.executionBackend),
      input.agentRunId || null,
      input.agentStepId || null,
    )
    if (input.agentStepId) database.prepare('UPDATE agent_steps SET prompt_snapshot_json=? WHERE id=?').run(JSON.stringify(snapshot), input.agentStepId)
    return mapGenerationRecord(database.prepare('SELECT * FROM generation_records WHERE id = ?').get(id))
  }

  function normalizeUsageCounters(raw = null) {
    if (!raw || typeof raw !== 'object') return { promptTokens: 0, completionTokens: 0, cachedTokens: 0, totalTokens: 0 }
    const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n) : 0 }
    const promptTokens = num(raw.promptTokens ?? raw.prompt_tokens ?? raw.inputTokens ?? raw.input_tokens)
    const completionTokens = num(raw.completionTokens ?? raw.completion_tokens ?? raw.outputTokens ?? raw.output_tokens)
    const cachedTokens = Math.max(
      num(raw.cachedTokens ?? raw.cached_tokens),
      num(raw.prompt_cache_hit_tokens),
      num(raw.prompt_tokens_details?.cached_tokens),
      num(raw.cache_read_input_tokens),
    )
    const totalTokens = num(raw.totalTokens ?? raw.total_tokens) || (promptTokens + completionTokens)
    return { promptTokens, completionTokens, cachedTokens, totalTokens }
  }

  function finishGenerationRecord({ id, status, parameters = {}, output = '', error = '', attemptCount = 1, events = [], executionBackend = '', executionSnapshot, usage = null, durationMs = null }) {
    if (!['completed', 'cancelled', 'failed'].includes(status)) throw new Error('生成记录状态不受支持')
    const current = database.prepare('SELECT * FROM generation_records WHERE id = ?').get(id)
    if (!current) throw new Error('生成记录不存在')
    const completedAt = now()
    const counters = normalizeUsageCounters(usage || executionSnapshot?.usage)
    const computedDuration = durationMs != null && Number.isFinite(Number(durationMs)) && Number(durationMs) >= 0
      ? Math.round(Number(durationMs))
      : Math.max(0, (Date.parse(completedAt) || 0) - (Date.parse(current.created_at) || 0))
    if (executionSnapshot) {
      const snapshot = { ...parseJson(current.prompt_snapshot_json), execution: executionSnapshot }
      database.prepare('UPDATE generation_records SET prompt_snapshot_json=? WHERE id=?').run(JSON.stringify(snapshot), id)
      if (current.agent_step_id) database.prepare('UPDATE agent_steps SET prompt_snapshot_json=? WHERE id=?').run(JSON.stringify(snapshot), current.agent_step_id)
    }
    database.prepare(`
      UPDATE generation_records
      SET status = ?, parameters_json = ?, output_text = ?, error = ?, attempt_count = ?, events_json = ?,
        execution_backend = CASE WHEN ? = '' THEN execution_backend ELSE ? END,
        prompt_tokens = ?, completion_tokens = ?, cached_tokens = ?, total_tokens = ?, duration_ms = ?,
        completed_at = ?
      WHERE id = ?
    `).run(status, JSON.stringify(parameters || {}), String(output || ''), String(error || ''), Math.max(1, Number(attemptCount || 1)),
      JSON.stringify(events || []), cleanText(executionBackend), cleanText(executionBackend),
      counters.promptTokens, counters.completionTokens, counters.cachedTokens, counters.totalTokens, computedDuration,
      completedAt, id)
    return mapGenerationRecord(database.prepare('SELECT * FROM generation_records WHERE id = ?').get(id))
  }

  function getProjectUsageSummary(projectId) {
    assertProject(projectId)
    const rows = database.prepare(`
      SELECT task, status, model_json, attempt_count, prompt_tokens, completion_tokens, cached_tokens, total_tokens, duration_ms
      FROM generation_records
      WHERE project_id = ?
    `).all(projectId)
    const totals = {
      totalRuns: rows.length,
      completedRuns: 0,
      failedRuns: 0,
      cancelledRuns: 0,
      totalRetries: 0,
      promptTokens: 0,
      completionTokens: 0,
      cachedTokens: 0,
      totalTokens: 0,
      totalDurationMs: 0,
      averageDurationMs: 0,
      cacheHitRate: 0,
    }
    const byTask = new Map()
    const byModel = new Map()
    for (const row of rows) {
      if (row.status === 'completed') totals.completedRuns += 1
      else if (row.status === 'failed') totals.failedRuns += 1
      else if (row.status === 'cancelled') totals.cancelledRuns += 1
      const retries = Math.max(0, Number(row.attempt_count || 1) - 1)
      const pt = Number(row.prompt_tokens || 0)
      const ct = Number(row.completion_tokens || 0)
      const cache = Number(row.cached_tokens || 0)
      const tt = Number(row.total_tokens || 0)
      const dur = Number(row.duration_ms || 0)
      totals.totalRetries += retries
      totals.promptTokens += pt
      totals.completionTokens += ct
      totals.cachedTokens += cache
      totals.totalTokens += tt
      totals.totalDurationMs += dur

      const taskKey = row.task || 'unknown'
      const tEntry = byTask.get(taskKey) || { task: taskKey, runs: 0, completed: 0, totalTokens: 0, cachedTokens: 0, totalDurationMs: 0 }
      tEntry.runs += 1
      if (row.status === 'completed') tEntry.completed += 1
      tEntry.totalTokens += tt
      tEntry.cachedTokens += cache
      tEntry.totalDurationMs += dur
      byTask.set(taskKey, tEntry)

      const modelInfo = parseJson(row.model_json, {})
      const modelKey = [modelInfo.name || modelInfo.provider || '未知模型', modelInfo.model || ''].filter(Boolean).join(' · ')
      const mEntry = byModel.get(modelKey) || { model: modelKey, runs: 0, completed: 0, totalTokens: 0, cachedTokens: 0, totalDurationMs: 0 }
      mEntry.runs += 1
      if (row.status === 'completed') mEntry.completed += 1
      mEntry.totalTokens += tt
      mEntry.cachedTokens += cache
      mEntry.totalDurationMs += dur
      byModel.set(modelKey, mEntry)
    }
    if (totals.totalRuns > 0) totals.averageDurationMs = Math.round(totals.totalDurationMs / totals.totalRuns)
    if (totals.promptTokens > 0) totals.cacheHitRate = Number((totals.cachedTokens / totals.promptTokens).toFixed(4))
    return {
      projectId,
      totals,
      byTask: [...byTask.values()].sort((a, b) => b.totalTokens - a.totalTokens || b.runs - a.runs),
      byModel: [...byModel.values()].sort((a, b) => b.totalTokens - a.totalTokens || b.runs - a.runs),
    }
  }

  function getGenerationRecord(id) {
    return mapGenerationRecord(database.prepare('SELECT * FROM generation_records WHERE id = ?').get(id))
  }

  function listGenerationRecords({ projectId, status = '', limit = 100 } = {}) {
    assertProject(projectId)
    const boundedLimit = Math.min(300, Math.max(1, Number(limit || 100)))
    const rows = status
      ? database.prepare('SELECT * FROM generation_records WHERE project_id = ? AND status = ? ORDER BY created_at DESC, rowid DESC LIMIT ?').all(projectId, status, boundedLimit)
      : database.prepare('SELECT * FROM generation_records WHERE project_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?').all(projectId, boundedLimit)
    return rows.map(mapGenerationRecord)
  }

  return {
    resolvePromptContext,
    loadPromptCenter,
    savePromptTemplate,
    bindPromptTemplate,
    saveStyleProfile,
    savePromptAddon,
    setPromptAddonBinding,
    startGenerationRecord,
    finishGenerationRecord,
    getGenerationRecord,
    listGenerationRecords,
    getProjectUsageSummary,
  }
}
