const API_BASE = "/api"

let onUnauthorizedCallback = null

export function setUnauthorizedHandler(fn) {
  onUnauthorizedCallback = fn
}

// Helper to retrieve configured client API key strictly from browser localStorage
// Secrets are never embedded or prefixed into client build bundles (VITE_ prefix removed)
export function getStoredApiKey() {
  if (typeof window !== "undefined") {
    return window.localStorage?.getItem("research_agent_api_key") || ""
  }
  return ""
}

export function setStoredApiKey(key) {
  if (typeof window !== "undefined") {
    if (key) {
      window.localStorage?.setItem("research_agent_api_key", key)
    } else {
      window.localStorage?.removeItem("research_agent_api_key")
    }
  }
}

// Helper to handle API responses cleanly and trigger 401 callback
async function handleResponse(res) {
  if (!res.ok) {
    if (res.status === 401 && typeof onUnauthorizedCallback === "function") {
      onUnauthorizedCallback()
    }

    const errorText = await res.text()
    let errorDetail = `Request failed: ${res.status} ${res.statusText}`
    let isJsonBody = false
    try {
      const json = JSON.parse(errorText)
      isJsonBody = Boolean(json && typeof json === "object")
      if (json.detail) {
        errorDetail = typeof json.detail === "string" ? json.detail : JSON.stringify(json.detail)
      }
    } catch {
      if (errorText) errorDetail = errorText
    }
    const err = new Error(errorDetail)
    err.status = res.status
    err.statusText = res.statusText
    err.isJsonBody = isJsonBody
    if (res.status >= 500 && !isJsonBody) {
      err.isProxyError = true
      err.isNetworkError = true
    }
    throw err
  }
  return res.json()
}

// Centralized authenticated request dispatcher
async function apiFetch(path, options = {}) {
  const { timeoutMs = 0, signal: callerSignal, ...fetchOptions } = options
  const headers = new Headers(options.headers || {})
  const apiKey = getStoredApiKey()
  if (apiKey && !headers.has("X-API-Key") && !headers.has("Authorization")) {
    headers.set("X-API-Key", apiKey)
  }

  const controller = new AbortController()
  let timedOut = false
  let timeout = null
  if (timeoutMs && timeoutMs > 0) {
    timeout = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)
  }
  const relayAbort = () => controller.abort()
  if (callerSignal?.aborted) relayAbort()
  else callerSignal?.addEventListener("abort", relayAbort, { once: true })

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...fetchOptions,
      headers,
      signal: controller.signal,
    })
    return await handleResponse(res)
  } catch (error) {
    if (timedOut) {
      const timeoutErr = new Error(`Request timed out after ${timeoutMs} ms`)
      timeoutErr.isNetworkError = true
      throw timeoutErr
    }
    if (error && !error.status && (error.name === "TypeError" || /failed to fetch|networkerror|load failed/i.test(error.message || ""))) {
      error.isNetworkError = true
    }
    throw error
  } finally {
    if (timeout) clearTimeout(timeout)
    callerSignal?.removeEventListener("abort", relayAbort)
  }
}

// Health & System
export async function health(options = {}) {
  return apiFetch("/health", options)
}

// LLM Runtime & Provider Management (Infospica Cloud vs Local System Ollama)
export async function getLLMStatus() {
  return apiFetch("/llm/status")
}

export async function switchLLMProfile({ provider, model, baseUrl } = {}) {
  return apiFetch("/llm/switch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      provider,
      model,
      base_url: baseUrl,
    }),
  })
}

export async function getLLMTelemetry() {
  return apiFetch("/llm/telemetry")
}

// System Health & Database Telemetry
export async function getAppHealthTelemetry() {
  return apiFetch("/telemetry/health")
}

export async function runDbBenchmark() {
  return apiFetch("/telemetry/db/benchmark", {
    method: "POST",
  })
}

export async function optimizeDatabase() {
  return apiFetch("/telemetry/db/optimize", {
    method: "POST",
  })
}

export async function runLLMBenchmark(model = null) {
  return apiFetch("/llm/benchmark", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model }),
  })
}

export async function runDeepRepoAnalysis({ repo, discoveryId, cachedReadme, cachedMeta } = {}) {
  return apiFetch("/agent/deep-repo-analysis", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      repo,
      discovery_id: discoveryId,
      cached_readme: cachedReadme,
      cached_meta: cachedMeta,
    }),
  })
}

// Autonomous Engine
export async function autonomousStatus(options = {}) {
  return apiFetch("/autonomous/status", { timeoutMs: 12000, ...options })
}

export async function autonomousStart() {
  return apiFetch("/autonomous/start", {
    method: "POST",
  })
}

export async function autonomousStop() {
  return apiFetch("/autonomous/stop", {
    method: "POST",
  })
}

export async function autonomousJobs(params = {}, options = {}) {
  const query = new URLSearchParams()
  if (params.status) query.append("status", params.status)
  if (params.worker_type) query.append("worker_type", params.worker_type)
  if (params.limit) query.append("limit", params.limit)
  const qs = query.toString() ? `?${query.toString()}` : ""
  return apiFetch(`/autonomous/jobs${qs}`, options)
}

export async function autonomousProcess() {
  return apiFetch("/autonomous/process", {
    method: "POST",
  })
}

export async function autonomousDiscoveries(limit = 100, minScore = 0.0, options = {}, { source, category, sortBy, search, momentumOnly } = {}) {
  let url = `/autonomous/discoveries?limit=${limit}&min_score=${minScore}`
  if (source && source !== "all") url += `&source=${encodeURIComponent(source)}`
  if (category && category !== "all") url += `&category=${encodeURIComponent(category)}`
  if (sortBy) url += `&sort_by=${encodeURIComponent(sortBy)}`
  if (search && search.trim()) url += `&search=${encodeURIComponent(search.trim())}`
  if (momentumOnly) url += `&momentum_only=true`
  return apiFetch(url, options)
}

export async function discoveryTopicClusters(limit = 9) {
  return apiFetch(`/autonomous/discoveries/clusters?limit=${limit}`)
}

export async function semanticSearchDiscoveries(query, limit = 30) {
  return apiFetch(`/autonomous/discoveries/semantic-search?q=${encodeURIComponent(query)}&limit=${limit}`)
}

export async function compareDiscoveries(ids) {
  return apiFetch("/autonomous/discoveries/compare", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
  })
}

export async function saveDiscoveryToIdeaVault(itemId, targetIdeaId = null) {
  return apiFetch(`/autonomous/discoveries/${itemId}/idea-vault`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ target_idea_id: targetIdeaId }),
  })
}

export async function liveSearchDiscoveries(query, limit = 15) {
  return apiFetch("/autonomous/discoveries/live-search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, limit }),
  })
}

export async function deleteDiscovery(itemId) {
  return apiFetch(`/autonomous/discoveries/${itemId}`, {
    method: "DELETE",
  })
}

export async function bulkDeleteDiscoveries(ids) {
  return apiFetch("/autonomous/discoveries/bulk-delete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
  })
}

export async function submitDiscoveryFeedback(itemId, vote) {
  return apiFetch(`/autonomous/discoveries/${itemId}/feedback`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ vote }),
  })
}

export async function triageDiscovery(itemId, { bookmarked = null, reviewed = null } = {}) {
  return apiFetch(`/autonomous/discoveries/${itemId}/triage`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bookmarked, reviewed }),
  })
}

export async function autonomousRecommendations(level = null, limit = 50, options = {}) {
  const query = new URLSearchParams()
  if (level) query.append("level", level)
  if (limit) query.append("limit", limit)
  const qs = query.toString() ? `?${query.toString()}` : ""
  return apiFetch(`/autonomous/recommendations${qs}`, options)
}

export async function autonomousCycles(limit = 20, options = {}) {
  return apiFetch(`/autonomous/cycles?limit=${limit}`, options)
}

// Agent, Workflow & Orchestration
export async function runAgent(objective, options = {}) {
  const payload = typeof objective === "object" ? objective : { objective, ...options }
  return apiFetch("/agent/run", {
    timeoutMs: 0,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      objective: payload.objective,
      enable_web_search: payload.enableWebSearch !== undefined ? payload.enableWebSearch : (payload.enable_web_search !== undefined ? payload.enable_web_search : true),
      search_engine: payload.searchEngine || payload.search_engine || "all",
      search_mode: payload.searchMode || payload.search_mode || "standard",
      source_focus: payload.sourceFocus || payload.source_focus || "all",
      provider: payload.provider,
      model: payload.model,
      base_url: payload.baseUrl || payload.base_url,
    }),
  })
}

export async function runWorkflow({ workflowType, objective, criteria }) {
  return apiFetch("/workflow/run", {
    timeoutMs: 0,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ workflow_type: workflowType, objective, criteria }),
  })
}

export async function runOrchestrate({ objective, specialists, parallel, enableWebSearch = true, searchEngine = "all", provider, model, baseUrl }) {
  return apiFetch("/orchestrate/run", {
    timeoutMs: 0,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      objective,
      specialists,
      parallel,
      enable_web_search: enableWebSearch,
      search_engine: searchEngine,
      provider,
      model,
      base_url: baseUrl,
    }),
  })
}

export async function runDeepAgent({
  objective,
  maxSteps,
  resumeRunId,
  approvalId,
  requireApprovalFor,
  permissionProfile = "full",
  enableWebSearch = true,
  searchEngine = "all",
  provider,
  model,
  baseUrl,
}) {
  return apiFetch("/deep-agent/run", {
    timeoutMs: 0,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      objective,
      max_steps: maxSteps,
      resume_run_id: resumeRunId,
      approval_id: approvalId,
      require_approval_for: requireApprovalFor,
      permission_profile: permissionProfile,
      enable_web_search: enableWebSearch,
      search_engine: searchEngine,
      provider,
      model,
      base_url: baseUrl,
    }),
  })
}

export async function streamDeepAgent({
  objective,
  maxSteps,
  resumeRunId,
  approvalId,
  requireApprovalFor,
  permissionProfile = "full",
  enableWebSearch = true,
  searchEngine = "all",
  provider,
  model,
  baseUrl,
}, onEvent) {
  const apiKey = getStoredApiKey()
  const headers = { "Content-Type": "application/json" }
  if (apiKey) headers["X-API-Key"] = apiKey

  const res = await fetch(`${API_BASE}/deep-agent/stream`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      objective,
      max_steps: maxSteps,
      resume_run_id: resumeRunId,
      approval_id: approvalId,
      require_approval_for: requireApprovalFor,
      permission_profile: permissionProfile,
      enable_web_search: enableWebSearch,
      search_engine: searchEngine,
      provider,
      model,
      base_url: baseUrl,
    }),
  })

  if (!res.ok) {
    const errorText = await res.text()
    let errorDetail = `Request failed: ${res.status}`
    try {
      const json = JSON.parse(errorText)
      if (json.detail) errorDetail = typeof json.detail === "string" ? json.detail : JSON.stringify(json.detail)
    } catch {}
    throw new Error(errorDetail)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder("utf-8")
  let buffer = ""
  let completedData = null

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split("\n\n")
    buffer = lines.pop() || ""

    for (const chunk of lines) {
      const trimmed = chunk.trim()
      if (trimmed.startsWith("data: ")) {
        try {
          const payload = JSON.parse(trimmed.slice(6))
          if (payload.type === "completed" || payload.type === "done") {
            completedData = payload
          }
          if (typeof onEvent === "function") {
            onEvent(payload)
          }
        } catch (e) {
          console.warn("SSE parsing notice", trimmed)
        }
      }
    }
  }

  return completedData
}

export async function fetchDeepAgentRuns({ limit = 50, offset = 0, status = null } = {}) {
  const params = new URLSearchParams()
  if (limit) params.set("limit", limit)
  if (offset) params.set("offset", offset)
  if (status) params.set("status", status)
  const qs = params.toString() ? `?${params.toString()}` : ""
  return apiFetch(`/deep-agent/runs${qs}`)
}

export async function fetchDeepAgentRun(runId) {
  return apiFetch(`/deep-agent/runs/${encodeURIComponent(runId)}`)
}

export async function fetchDeepAgentRunHierarchy(runId) {
  return apiFetch(`/deep-agent/runs/${encodeURIComponent(runId)}/agents`)
}

export async function exportDeepAgentRunToVault(runId, payload = {}) {
  return apiFetch(`/deep-agent/runs/${encodeURIComponent(runId)}/export-vault`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  })
}

export async function exportIdeaToVault(ideaId, payload = {}) {
  return apiFetch(`/ideas/${encodeURIComponent(ideaId)}/export-vault`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  })
}

export async function exportBlueprintToVault(blueprintId, payload = {}) {
  return apiFetch(`/product/blueprints/${encodeURIComponent(blueprintId)}/export-vault`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  })
}

export async function exportBriefingToVault(briefingId, payload = {}) {
  return apiFetch(`/startup/briefings/${encodeURIComponent(briefingId)}/export-vault`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  })
}

export async function fetchDeepAgentApprovals(runId) {
  const qs = runId ? `?run_id=${encodeURIComponent(runId)}` : ""
  return apiFetch(`/deep-agent/approvals${qs}`)
}

export async function decideDeepAgentApproval(approvalId, decision, decidedBy = "founder", note = "") {
  return apiFetch(`/deep-agent/approvals/${encodeURIComponent(approvalId)}/decide`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      decision,
      decided_by: decidedBy,
      note,
    }),
  })
}

// ---- Persistent Agent Memory API ----

export async function fetchAgentMemories({
  projectId = "default",
  memoryType = null,
  status = null,
  trustLevel = null,
  search = null,
  limit = 50,
  offset = 0,
} = {}) {
  const params = new URLSearchParams()
  params.set("project_id", projectId)
  if (memoryType) params.set("memory_type", memoryType)
  if (status) params.set("status", status)
  if (trustLevel) params.set("trust_level", trustLevel)
  if (search) params.set("search", search)
  params.set("limit", String(limit))
  params.set("offset", String(offset))
  return apiFetch(`/agent/memory?${params.toString()}`)
}

export async function fetchAgentMemoryStats(projectId = "default") {
  return apiFetch(`/agent/memory/stats?project_id=${encodeURIComponent(projectId)}`)
}

export async function createAgentMemory(payload) {
  return apiFetch("/agent/memory", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  })
}

export async function getAgentMemory(memoryId) {
  return apiFetch(`/agent/memory/${encodeURIComponent(memoryId)}`)
}

export async function updateAgentMemory(memoryId, payload) {
  return apiFetch(`/agent/memory/${encodeURIComponent(memoryId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  })
}

export async function promoteAgentMemory(memoryId) {
  return apiFetch(`/agent/memory/${encodeURIComponent(memoryId)}/promote`, {
    method: "POST",
  })
}

export async function deleteAgentMemory(memoryId, soft = true) {
  return apiFetch(`/agent/memory/${encodeURIComponent(memoryId)}?soft=${soft ? "true" : "false"}`, {
    method: "DELETE",
  })
}

export async function searchWeb({ query, engine = "all", limit = 6 }) {
  return apiFetch(`/search/web?query=${encodeURIComponent(query)}&engine=${engine}&limit=${limit}`)
}

export async function fetchWebSourceContent(url) {
  return apiFetch(`/search/fetch?url=${encodeURIComponent(url)}`)
}

// Knowledge Base
export async function kbSearch({ query, topK = 10, category }) {
  return apiFetch("/kb/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, top_k: topK, category }),
  })
}

export async function kbStats(options = {}) {
  return apiFetch("/kb/stats", options)
}

export async function kbDocuments(limit = 50, options = {}) {
  return apiFetch(`/kb/documents?limit=${limit}`, options)
}

export async function getKbDocument(docId, options = {}) {
  return apiFetch(`/kb/documents/${docId}`, options)
}

export async function createKbDocument(data) {
  return apiFetch("/kb/documents", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  })
}

export async function updateKbDocument(docId, data) {
  return apiFetch(`/kb/documents/${docId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  })
}

export async function deleteKbDocument(docId) {
  return apiFetch(`/kb/documents/${docId}`, {
    method: "DELETE",
  })
}

export async function resolveKbDocument(title, options = {}) {
  return apiFetch(`/kb/documents/resolve/${encodeURIComponent(title)}`, options)
}

// Evaluation Suite
export async function runEvaluate() {
  return apiFetch("/evaluate/run", {
    method: "POST",
  })
}

// Tech Frameworks Directory
export async function fetchFrameworks(limit = null, offset = null) {
  const query = new URLSearchParams()
  if (limit !== null) query.append("limit", limit)
  if (offset !== null) query.append("offset", offset)
  const qs = query.toString() ? `?${query.toString()}` : ""
  return apiFetch(`/frameworks${qs}`)
}

// Content: Tech Resources, Trending Items, Dashboard Metrics, Problem Filters
export async function fetchTechResources(resourceType = null, limit = null, offset = null) {
  const query = new URLSearchParams()
  if (resourceType) query.append("resource_type", resourceType)
  if (limit !== null) query.append("limit", limit)
  if (offset !== null) query.append("offset", offset)
  const qs = query.toString() ? `?${query.toString()}` : ""
  return apiFetch(`/content/tech-resources${qs}`)
}

export async function fetchTrending(itemType = null, limit = null, offset = null) {
  const query = new URLSearchParams()
  if (itemType) query.append("item_type", itemType)
  if (limit !== null) query.append("limit", limit)
  if (offset !== null) query.append("offset", offset)
  const qs = query.toString() ? `?${query.toString()}` : ""
  return apiFetch(`/content/trending${qs}`)
}

export async function fetchDashboardMetrics(metricType = null, limit = null, offset = null) {
  const query = new URLSearchParams()
  if (metricType) query.append("metric_type", metricType)
  if (limit !== null) query.append("limit", limit)
  if (offset !== null) query.append("offset", offset)
  const qs = query.toString() ? `?${query.toString()}` : ""
  return apiFetch(`/content/dashboard-metrics${qs}`)
}

export async function fetchProblemCategories() {
  return apiFetch("/content/problem-categories")
}

export async function fetchProblemSources() {
  return apiFetch("/content/problem-sources")
}

export async function fetchKgGraph({ focusId = null, depth = 2, entityType = null, limit = 120 } = {}, options = {}) {
  const params = new URLSearchParams()
  if (focusId) params.set("focus_id", focusId)
  if (depth) params.set("depth", String(depth))
  if (entityType) params.set("entity_type", entityType)
  if (limit) params.set("limit", String(limit))
  const qs = params.toString()
  return apiFetch(`/kg/graph${qs ? `?${qs}` : ""}`, options)
}

export async function fetchConfig(configKey) {
  return apiFetch(`/config/${encodeURIComponent(configKey)}`)
}

// Founder OS: Startup Intelligence, Briefings & Growth
export async function getStartupOpportunities(params = {}) {
  const query = new URLSearchParams()
  if (params.status) query.append("status", params.status)
  if (params.min_score) query.append("min_score", params.min_score)
  if (params.limit !== null && params.limit !== undefined) query.append("limit", params.limit)
  if (params.offset !== null && params.offset !== undefined) query.append("offset", params.offset)
  const qs = query.toString() ? `?${query.toString()}` : ""
  return apiFetch(`/startup/opportunities${qs}`)
}

export async function submitOpportunityFeedback(opportunityId, vote) {
  return apiFetch(`/startup/opportunities/${opportunityId}/feedback`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ vote }),
  })
}

export async function scanStartupOpportunities(limit = 10, minScore = 65) {
  return apiFetch(`/startup/opportunities/scan?limit=${limit}&min_score=${minScore}`, {
    method: "POST",
  })
}

export async function updateOpportunityStatus(oppId, status, notes = null) {
  return apiFetch(`/startup/opportunities/${oppId}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status, notes }),
  })
}

export async function getWeeklyBriefings(limit = 10) {
  return apiFetch(`/startup/briefings?limit=${limit}`)
}

export async function getLatestWeeklyBriefing() {
  return apiFetch("/startup/briefings/latest")
}

export async function generateWeeklyBriefing(forceNew = true) {
  return apiFetch(`/startup/briefings/generate?force_new=${forceNew}`, {
    method: "POST",
  })
}

export async function getProductBlueprints(limit = 20) {
  return apiFetch(`/product/blueprints?limit=${limit}`)
}

export async function createProductBlueprint(blueprintData) {
  return apiFetch("/product/blueprints", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(blueprintData),
  })
}

export async function updateProductBlueprint(blueprintId, blueprintData) {
  return apiFetch(`/product/blueprints/${blueprintId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(blueprintData),
  })
}

export async function deleteProductBlueprint(blueprintId) {
  return apiFetch(`/product/blueprints/${blueprintId}`, {
    method: "DELETE",
  })
}

export async function aiAssistProductBlueprint(blueprintId, action, instruction = null) {
  return apiFetch(`/product/blueprints/${blueprintId}/ai-assist`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, instruction }),
  })
}

export function getExportScaffoldZipUrl(blueprintId) {
  return `/api/product/blueprints/${blueprintId}/export-zip`
}

export async function scaffoldBlueprintToDisk(blueprintId, options = {}) {
  return apiFetch(`/product/blueprints/${blueprintId}/scaffold-to-disk`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      target_path: options.target_path || null,
      overwrite: options.overwrite !== false,
    }),
  })
}

export async function getFounderProfile() {
  return apiFetch("/growth/profile")
}

export async function updateFounderProfile(profileData) {
  return apiFetch("/growth/profile", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profileData),
  })
}

export async function getSkillMatrix() {
  return apiFetch("/growth/skills")
}

export async function updateSkill(skillId, skillData) {
  return apiFetch(`/growth/skills/${skillId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(skillData),
  })
}

export async function getIdeaMilestones(ideaId) {
  return apiFetch(`/ideas/${ideaId}/milestones`)
}

export async function createIdeaMilestone(ideaId, data) {
  return apiFetch(`/ideas/${ideaId}/milestones`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  })
}

export async function updateMvpMilestone(milestoneId, data) {
  return apiFetch(`/mvp/milestones/${milestoneId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  })
}

export async function deleteMvpMilestone(milestoneId) {
  return apiFetch(`/mvp/milestones/${milestoneId}`, { method: "DELETE" })
}

export async function createMvpTask(milestoneId, data) {
  return apiFetch(`/mvp/milestones/${milestoneId}/tasks`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  })
}

export async function updateMvpTask(taskId, data) {
  return apiFetch(`/mvp/tasks/${taskId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  })
}

export async function deleteMvpTask(taskId) {
  return apiFetch(`/mvp/tasks/${taskId}`, { method: "DELETE" })
}

// ---- Idea Vault & Global Problem Radar --------------------------------

export async function fetchIdeas(status = "", limit = 50, offset = 0) {
  const query = new URLSearchParams()
  if (status) query.append("status", status)
  if (limit !== null) query.append("limit", limit)
  if (offset !== null) query.append("offset", offset)
  const qs = query.toString() ? `?${query.toString()}` : ""
  return apiFetch(`/ideas${qs}`)
}

export async function createIdea(data) {
  return apiFetch("/ideas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  })
}

export async function fetchIdea(ideaId) {
  return apiFetch(`/ideas/${ideaId}`)
}

export async function updateIdea(ideaId, data) {
  return apiFetch(`/ideas/${ideaId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  })
}

export async function deleteIdea(ideaId) {
  return apiFetch(`/ideas/${ideaId}`, {
    method: "DELETE",
  })
}

export async function validateIdea(ideaId) {
  return apiFetch(`/ideas/${ideaId}/validate`, {
    method: "POST",
  })
}

export async function promoteIdea(ideaId) {
  return apiFetch(`/ideas/${ideaId}/promote`, {
    method: "POST",
  })
}

export async function fetchProblems(params = {}) {
  const searchParams = new URLSearchParams()
  if (params.category && params.category !== "All") searchParams.set("category", params.category)
  if (params.source && params.source !== "All") searchParams.set("source", params.source)
  if (params.min_score) searchParams.set("min_score", params.min_score)
  if (params.limit !== null && params.limit !== undefined) searchParams.set("limit", params.limit)
  if (params.offset !== null && params.offset !== undefined) searchParams.set("offset", params.offset)
  const qs = searchParams.toString() ? `?${searchParams.toString()}` : ""
  return apiFetch(`/problems${qs}`)
}

export async function createProblem(data) {
  return apiFetch("/problems", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  })
}

export async function scanProblems(limit = 15) {
  return apiFetch(`/problems/scan?limit=${limit}`, {
    method: "POST",
  })
}

export async function updateProblem(problemId, data) {
  return apiFetch(`/problems/${problemId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  })
}

// MCP Client & Live Tool Execution
export async function getMcpServers() {
  return apiFetch("/mcp/servers")
}

export async function addMcpServer(data) {
  return apiFetch("/mcp/servers", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  })
}

export async function toggleMcpServer(serverId) {
  return apiFetch(`/mcp/servers/${serverId}/toggle`, {
    method: "POST",
  })
}

export async function deleteMcpServer(serverId) {
  return apiFetch(`/mcp/servers/${serverId}`, {
    method: "DELETE",
  })
}

export async function executeMcpTool(toolName, args = {}) {
  return apiFetch("/mcp/tools/call", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tool_name: toolName,
      arguments: args,
    }),
  })
}

export async function connectDiscoveryMcp(discoveryId) {
  return apiFetch("/mcp/connect-discovery", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ discovery_id: discoveryId }),
  })
}

// Model Arena (Side-by-Side Comparison)
export async function getModelArenaPresets() {
  return apiFetch("/llm/arena/presets")
}

export async function compareModelsArena(data) {
  return apiFetch("/llm/arena/compare", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  })
}

// "Try This Repo" Experiment Tracker
export async function getRepoExperiments(stage = null) {
  const qs = stage && stage !== "all" ? `?stage=${encodeURIComponent(stage)}` : ""
  return apiFetch(`/experiments${qs}`)
}

export async function createRepoExperiment(data) {
  return apiFetch("/experiments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  })
}

export async function updateRepoExperiment(experimentId, data) {
  return apiFetch(`/experiments/${experimentId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  })
}

export async function deleteRepoExperiment(experimentId) {
  return apiFetch(`/experiments/${experimentId}`, {
    method: "DELETE",
  })
}



