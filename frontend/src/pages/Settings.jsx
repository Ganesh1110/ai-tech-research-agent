import React, { useState, useEffect, useCallback } from "react"
import {
  SettingsIcon,
  CheckCircleIcon,
  PlayIcon,
  SquareIcon,
  RefreshIcon,
  ShieldCheckIcon,
  BrainIcon,
  CopyIcon,
  AlertCircleIcon,
  BoltIcon,
  SparklesIcon,
  MetricsIcon,
  GraphIcon,
  CubeIcon,
  TerminalIcon,
} from "../components/common/Icons"
import { getSectionKicker } from "../components/layout/navigation"
import { getWorkerStateMeta, formatUtcShortTime } from "../utils/worker"
import {
  runAgent,
  runWorkflow,
  runEvaluate,
  getStoredApiKey,
  setStoredApiKey,
  getLLMStatus,
  switchLLMProfile,
  getLLMTelemetry,
  runLLMBenchmark,
  getAppHealthTelemetry,
  runDbBenchmark,
  optimizeDatabase,
} from "../services/api"
import {
  SectionHeader,
  KpiTile,
  Card,
  Button,
  Pill,
  StatusDot,
  Tabs,
  Skeleton,
  EmptyState,
  ErrorState,
  useToast,
} from "../components/common/ui"

export function Settings({
  healthData,
  schedulerStatus,
  schedulerStartError = null,
  onClearSchedulerError,
  backendReachable = true,
  onStartScheduler,
  onStopScheduler,
  onRefreshHealth,
}) {
  const toast = useToast()
  const [activeSection, setActiveSection] = useState("general")
  const [manualOutput, setManualOutput] = useState(null)
  const [isManualRunning, setIsManualRunning] = useState(false)
  const [copiedCmd, setCopiedCmd] = useState(false)

  const [apiKeyInput, setApiKeyInput] = useState(getStoredApiKey())
  const [authMsg, setAuthMsg] = useState("")

  // Dual LLM Provider state
  const [llmStatus, setLlmStatus] = useState(null)
  const [isLlmLoading, setIsLlmLoading] = useState(true)
  const [llmError, setLlmError] = useState(null)
  const [isSwitchingLlm, setIsSwitchingLlm] = useState(false)
  const [llmMsg, setLlmMsg] = useState("")
  const [selectedHostedModel, setSelectedHostedModel] = useState("qwen2.5:14b")
  const [selectedLocalModel, setSelectedLocalModel] = useState("llama3.1:8b")

  // Telemetry & Hardware state
  const [telemetry, setTelemetry] = useState(null)
  const [isTelemetryLoading, setIsTelemetryLoading] = useState(false)
  const [benchmarkResult, setBenchmarkResult] = useState(null)
  const [isBenchmarking, setIsBenchmarking] = useState(false)

  // System & Database Health Telemetry state
  const [healthTelemetry, setHealthTelemetry] = useState(null)
  const [isHealthLoading, setIsHealthLoading] = useState(false)
  const [dbBenchmarkResult, setDbBenchmarkResult] = useState(null)
  const [isDbBenchmarking, setIsDbBenchmarking] = useState(false)
  const [isOptimizingDb, setIsOptimizingDb] = useState(false)

  const refreshTelemetry = useCallback(async () => {
    setIsTelemetryLoading(true)
    try {
      const res = await getLLMTelemetry()
      if (res) setTelemetry(res)
    } catch {
      // Endpoint may be offline
    } finally {
      setIsTelemetryLoading(false)
    }
  }, [])

  const refreshHealthTelemetry = useCallback(async () => {
    setIsHealthLoading(true)
    try {
      const res = await getAppHealthTelemetry()
      if (res) setHealthTelemetry(res)
    } catch {
      // Offline or error
    } finally {
      setIsHealthLoading(false)
    }
  }, [])

  const handleRunDbBenchmark = async () => {
    setIsDbBenchmarking(true)
    try {
      const res = await runDbBenchmark()
      setDbBenchmarkResult(res)
      if (res.success) {
        toast.success(`DB benchmark complete: ${res.avg_latency_ms} ms avg latency (${res.rating.toUpperCase()})`)
      } else {
        toast.error(res.message || "Benchmark failed")
      }
    } catch (err) {
      toast.error(`Benchmark failed: ${err.message}`)
    } finally {
      setIsDbBenchmarking(false)
    }
  }

  const handleOptimizeDb = async () => {
    setIsOptimizingDb(true)
    try {
      const res = await optimizeDatabase()
      if (res.success) {
        toast.success(res.message || "Database optimized!")
        await refreshHealthTelemetry()
      } else {
        toast.error(res.message || "Optimization failed")
      }
    } catch (err) {
      toast.error(`Optimization failed: ${err.message}`)
    } finally {
      setIsOptimizingDb(false)
    }
  }

  const handleRunBenchmark = async (modelToTest) => {
    setIsBenchmarking(true)
    setBenchmarkResult(null)
    try {
      const res = await runLLMBenchmark(modelToTest)
      setBenchmarkResult(res)
      if (res.success) {
        toast.success(`Speed test complete: ${res.tokens_per_second} tok/s!`)
      } else {
        toast.error(res.message || "Benchmark failed.")
      }
    } catch (err) {
      toast.error(`Benchmark failed: ${err.message}`)
    } finally {
      setIsBenchmarking(false)
    }
  }

  const refreshLLMInfo = useCallback(async () => {
    setIsLlmLoading(true)
    setLlmError(null)
    try {
      const res = await getLLMStatus()
      if (res) {
        setLlmStatus(res)
        if (res.profiles?.hosted?.model) setSelectedHostedModel(res.profiles.hosted.model)
        if (res.profiles?.local?.model) setSelectedLocalModel(res.profiles.local.model)
      } else {
        setLlmStatus(null)
      }
    } catch (e) {
      setLlmError(e)
      setLlmStatus(null)
    } finally {
      setIsLlmLoading(false)
    }
  }, [])

  useEffect(() => {
    refreshLLMInfo()
    refreshTelemetry()
    refreshHealthTelemetry()
  }, [refreshLLMInfo, refreshTelemetry, refreshHealthTelemetry])

  async function handleSwitchProvider(provider, modelOverride, baseOverride) {
    setIsSwitchingLlm(true)
    setLlmMsg("")
    try {
      const updated = await switchLLMProfile({
        provider,
        model: modelOverride,
        baseUrl: baseOverride,
      })
      setLlmStatus(updated)
      const providerLabel =
        provider === "hosted"
          ? "Infospica Cloud"
          : provider === "local"
          ? "Local System Ollama"
          : "Custom Endpoint"
      const successText = `Active AI provider changed to ${providerLabel} (${updated.active_model})`
      setLlmMsg(successText)
      toast.success(successText)
      if (onRefreshHealth) onRefreshHealth()
      setTimeout(() => setLlmMsg(""), 6000)
    } catch (err) {
      const errStr = err.message || String(err)
      const failureText =
        errStr.toLowerCase().includes("not found") || errStr.includes("404")
          ? "Backend server needs a restart to register the new /api/llm/switch route."
          : `Failed to switch provider: ${errStr}`
      setLlmMsg(failureText)
      toast.error(failureText)
    } finally {
      setIsSwitchingLlm(false)
    }
  }

  function handleSaveApiKey(e) {
    e.preventDefault()
    setStoredApiKey(apiKeyInput.trim())
    setAuthMsg("API key saved! Requests will include this key.")
    toast.success("API key saved.")
    setTimeout(() => setAuthMsg(""), 4000)
    if (onRefreshHealth) onRefreshHealth()
  }

  const schedulerUnknown = backendReachable === false || schedulerStatus == null
  const isRunning = schedulerStatus?.running ?? false

  async function handleRunSingleAgent(e) {
    e.preventDefault()
    const form = new FormData(e.target)
    const objective = form.get("objective")
    setIsManualRunning(true)
    setManualOutput(null)
    try {
      const data = await runAgent(objective)
      setManualOutput({ title: "Agent Run Result", data })
      toast.success("Agent run completed.")
    } catch (err) {
      setManualOutput({ title: "Error", data: { error: err.message || String(err) } })
      toast.error(`Agent run failed: ${err.message || String(err)}`)
    } finally {
      setIsManualRunning(false)
    }
  }

  async function handleRunWorkflow(e) {
    e.preventDefault()
    const form = new FormData(e.target)
    const workflowType = form.get("workflow_type")
    const objective = form.get("objective")
    const criteria = form.get("criteria")
    setIsManualRunning(true)
    setManualOutput(null)
    try {
      const data = await runWorkflow({ workflowType, objective, criteria })
      setManualOutput({ title: "Workflow Result", data })
      toast.success("Workflow run completed.")
    } catch (err) {
      setManualOutput({ title: "Error", data: { error: err.message || String(err) } })
      toast.error(`Workflow failed: ${err.message || String(err)}`)
    } finally {
      setIsManualRunning(false)
    }
  }

  async function handleRunSuite() {
    setIsManualRunning(true)
    setManualOutput(null)
    try {
      const data = await runEvaluate()
      setManualOutput({ title: "Evaluation Report", data })
      toast.success("Evaluation suite completed.")
    } catch (err) {
      setManualOutput({ title: "Error", data: { error: err.message || String(err) } })
      toast.error(`Evaluation suite failed: ${err.message || String(err)}`)
    } finally {
      setIsManualRunning(false)
    }
  }

  const llmUnavailable = Boolean(llmError)
  const runtimeAvailable = llmStatus?.is_available ?? healthData?.ollama_available
  const activeProvider = llmStatus?.active_provider ?? healthData?.llm_provider
  const activeProviderName =
    llmUnavailable && !healthData
      ? "—"
      : activeProvider === "hosted"
      ? "Infospica Cloud"
      : activeProvider === "local"
      ? "Local Ollama"
      : activeProvider
      ? "Custom LLM"
      : "—"
  const activeModelDisplay =
    llmUnavailable && !healthData
      ? "—"
      : llmStatus?.active_model ||
        healthData?.ollama_model ||
        (activeProvider === "local" ? "llama3.1:8b" : activeProvider ? "qwen2.5:14b" : "—")

  const hasHostedProfile = Boolean(llmStatus?.profiles?.hosted)
  const hasLocalProfile = Boolean(llmStatus?.profiles?.local)
  const hasAnyProfiles = hasHostedProfile || hasLocalProfile

  const workerMeta = getWorkerStateMeta(schedulerStatus?.worker, schedulerStartError)
  const workerData = schedulerStatus?.worker || null

  async function handleCopyCommand(command) {
    let copied = false
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(command)
        copied = true
      } catch {
        copied = false
      }
    }
    if (!copied) {
      try {
        const ta = document.createElement("textarea")
        ta.value = command
        ta.className = "sr-only"
        ta.setAttribute("readonly", "")
        document.body.appendChild(ta)
        ta.focus({ preventScroll: true })
        ta.select()
        copied = document.execCommand("copy")
        document.body.removeChild(ta)
      } catch {
        copied = false
      }
    }
    if (copied) {
      setCopiedCmd(true)
      toast.success("Copied cleanup command to clipboard")
      setTimeout(() => setCopiedCmd(false), 2200)
    } else {
      toast.error("Could not copy command automatically. Select and copy it manually.")
    }
  }

  return (
    <div className="page-stack">
      <SectionHeader
        kicker={getSectionKicker("settings", "Control & Runtime")}
        icon={<SettingsIcon size={22} color="var(--violet-soft)" />}
        title="Agent Platform Settings & Diagnostic Control"
        subtitle="Manage autonomous scheduler cadence, local Ollama endpoints, API authentication, and manual test suites."
        actions={
          <Button
            variant="secondary"
            size="sm"
            pill
            loading={isLlmLoading}
            onClick={() => {
              refreshLLMInfo()
              if (onRefreshHealth) onRefreshHealth()
            }}
          >
            <RefreshIcon size={14} />
            <span>Probe Endpoints</span>
          </Button>
        }
      />

      <div className="kpi-grid">
        <KpiTile
          label="Scheduler Status"
          value={schedulerUnknown ? "Unknown" : isRunning ? "Active" : "Paused"}
          note={schedulerUnknown ? "Unavailable offline" : "5-minute (300s) scan cadence"}
          accent="violet"
        />
        <KpiTile
          label="Active Provider"
          value={activeProviderName}
          note={llmUnavailable && !healthData ? "Unavailable" : "Configured inference route"}
          accent="cyan"
          loading={isLlmLoading && !llmStatus && !llmError}
        />
        <KpiTile
          label="Runtime Model"
          value={activeModelDisplay}
          note={
            llmUnavailable && !healthData
              ? "Unavailable"
              : runtimeAvailable
              ? "Online & serving"
              : "Offline"
          }
          accent="indigo"
          loading={isLlmLoading && !llmStatus && !llmError}
        />
        <KpiTile
          label="Client API Key"
          value={apiKeyInput ? "Configured" : "Not Set"}
          note="Stored locally in browser"
          accent="magenta"
        />
      </div>

      <Tabs
        idPrefix="settings-tabs"
        ariaLabel="Settings workspace sections"
        tabs={[
          { id: "general", label: "Scheduler & Connectivity" },
          { id: "telemetry", label: "Database & Health Telemetry" },
          { id: "manual", label: "Manual Agent Executions & Testing" },
        ]}
        value={activeSection}
        onChange={setActiveSection}
      />

      {activeSection === "general" ? (
        <div
          id="settings-tabs-panel-general"
          role="tabpanel"
          aria-labelledby="settings-tabs-tab-general"
          className="page-stack"
        >
          {/* Autonomous Scheduler Card */}
          <Card variant="glass" className="settings-card">
            <div className="settings-card__header">
              <div className="settings-card__heading">
                <h3 className="settings-card__title">Autonomous Scheduler (APScheduler)</h3>
                <p className="settings-card__sub">
                  Operates background research collection cycles every 5 minutes (300 seconds)
                </p>
              </div>

              <Button
                variant={schedulerUnknown ? "secondary" : isRunning ? "danger" : "warning"}
                size="sm"
                pill
                disabled={schedulerUnknown}
                title={
                  schedulerUnknown
                    ? "Scheduler state unavailable while backend is offline"
                    : `${isRunning ? "Stop scheduler" : "Start scheduler"} — Worker: ${workerMeta.state}`
                }
                onClick={isRunning ? onStopScheduler : onStartScheduler}
              >
                {schedulerUnknown ? null : isRunning ? <SquareIcon size={12} /> : <PlayIcon size={12} />}
                <span>
                  {schedulerUnknown
                    ? "Status Unknown"
                    : isRunning
                    ? "Stop Scheduler"
                    : "Start Scheduler"}
                </span>
              </Button>
            </div>

            <div className="settings-stat-grid">
              <div className="settings-stat-box">
                <div className="settings-stat-box__label">Current State</div>
                <div
                  className={`settings-stat-box__value ${
                    schedulerUnknown ? "" : isRunning ? "is-success" : "is-warning"
                  }`.trim()}
                >
                  {schedulerUnknown
                    ? "Unknown (backend offline)"
                    : isRunning
                    ? "Active & Monitoring"
                    : "Paused"}
                </div>
              </div>

              <div className="settings-stat-box">
                <div className="settings-stat-box__label">Cycle Cadence</div>
                <div className="settings-stat-box__value">5 Minutes (300s)</div>
              </div>

              <div className="settings-stat-box">
                <div className="settings-stat-box__label">Execution Model</div>
                <div className="settings-stat-box__value is-cyan">Async SQLite Queue</div>
              </div>
            </div>
          </Card>

          {/* Autonomous Worker Card */}
          <Card variant="glass" className="settings-card" aria-label="Autonomous Worker">
            <div className="settings-card__header">
              <div className="settings-card__heading">
                <h3 className="settings-card__title">Worker</h3>
                <p className="settings-card__sub">
                  Background queue consumer claiming and executing discovery and synthesis jobs
                </p>
              </div>

              <div className="settings-header-actions">
                <StatusDot
                  status={schedulerUnknown ? "idle" : workerMeta.dotStatus}
                  pulse={!schedulerUnknown && workerMeta.state === "running"}
                  label={schedulerUnknown ? "Unknown" : workerMeta.label}
                />
                <Pill tone={schedulerUnknown ? "neutral" : workerMeta.pillTone}>
                  {schedulerUnknown ? "unknown" : workerMeta.state}
                </Pill>
              </div>
            </div>

            <div className="settings-stat-grid">
              <div className="settings-stat-box">
                <div className="settings-stat-box__label">Worker State</div>
                <div
                  className={`settings-stat-box__value ${
                    schedulerUnknown
                      ? ""
                      : workerMeta.state === "running"
                      ? "is-success"
                      : workerMeta.state === "blocked"
                      ? "is-warning"
                      : ""
                  }`.trim()}
                >
                  {schedulerUnknown ? "Unknown (backend offline)" : workerMeta.label}
                </div>
              </div>

              <div className="settings-stat-box">
                <div className="settings-stat-box__label">Concurrency</div>
                <div className="settings-stat-box__value">
                  {schedulerUnknown
                    ? "—"
                    : `${workerData?.concurrency ?? 1} slot · ${workerData?.active_jobs ?? 0} active`}
                </div>
              </div>

              <div className="settings-stat-box">
                <div className="settings-stat-box__label">Leader Lock</div>
                <div className="settings-stat-box__value">
                  {schedulerUnknown
                    ? "—"
                    : workerData?.leader_lock_held
                    ? "Held"
                    : "Not held"}
                </div>
              </div>

              <div className="settings-stat-box">
                <div className="settings-stat-box__label">Last Job</div>
                <div className="settings-stat-box__value">
                  {schedulerUnknown || !workerData?.last_job
                    ? "None recorded"
                    : `#${workerData.last_job.id ?? "?"} · ${workerData.last_job.status || "unknown"}${
                        formatUtcShortTime(workerData.last_job.finished_at)
                          ? ` (${formatUtcShortTime(workerData.last_job.finished_at)})`
                          : ""
                      }`}
                </div>
              </div>
            </div>

            {(workerMeta.state === "blocked" || workerMeta.state === "disabled" || workerMeta.reason) && !schedulerUnknown && (
              <div
                className={`settings-worker-alert ${
                  workerMeta.state === "blocked" ? "is-warning" : "is-neutral"
                }`}
                role={workerMeta.state === "blocked" ? "alert" : "status"}
              >
                <AlertCircleIcon size={16} aria-hidden="true" />
                <div className="settings-worker-alert__body">
                  <div className="settings-worker-alert__title">
                    {workerMeta.state === "blocked"
                      ? "Worker Blocked"
                      : workerMeta.state === "disabled"
                      ? "Worker Disabled"
                      : "Worker Notice"}
                  </div>
                  <div className="settings-worker-alert__msg">{workerMeta.reason}</div>
                  {workerMeta.cleanupCommand && (
                    <div className="settings-worker-cmd">
                      <code className="settings-worker-cmd__code">{workerMeta.cleanupCommand}</code>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleCopyCommand(workerMeta.cleanupCommand)}
                      >
                        <CopyIcon size={14} aria-hidden="true" />
                        <span>{copiedCmd ? "Copied" : "Copy"}</span>
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </Card>

          {/* AI LLM Runtime & Dual Provider Configuration */}
          <Card variant="glass" className="settings-card">
            <div className="settings-card__header">
              <div className="settings-card__heading">
                <h3 className="settings-card__title">
                  <BrainIcon size={18} color="var(--violet)" />
                  <span>AI Model &amp; Runtime Setup</span>
                </h3>
                <p className="settings-card__sub">
                  Switch between Infospica Cloud AI and your local system&apos;s Ollama runtime anytime.
                </p>
              </div>

              <div className="settings-header-actions">
                {llmMsg && (
                  <Pill tone={llmMsg.toLowerCase().includes("fail") || llmMsg.toLowerCase().includes("restart") ? "danger" : "success"}>
                    {llmMsg}
                  </Pill>
                )}
              </div>
            </div>

            {isLlmLoading ? (
              <div className="settings-loading-stack" aria-busy="true" aria-label="Loading runtime status">
                <Skeleton variant="line" lines={2} />
                <div className="settings-provider-grid">
                  <Skeleton variant="card" lines={4} />
                  <Skeleton variant="card" lines={4} />
                </div>
              </div>
            ) : llmError ? (
              <ErrorState
                title="Could not load LLM runtime status"
                message={llmError}
                onRetry={refreshLLMInfo}
              />
            ) : (
              <>
                {/* Active Provider Banner */}
                <div className="settings-runtime-banner">
                  <div className="settings-runtime-banner__left">
                    <div className="settings-runtime-banner__icon" aria-hidden="true">
                      <BrainIcon size={18} color="var(--cyan)" />
                    </div>
                    <div>
                      <div className="settings-runtime-banner__kicker">
                        Currently Active AI Runtime
                      </div>
                      <div className="settings-runtime-banner__title">
                        {llmStatus?.active_provider === "hosted"
                          ? "Infospica Cloud AI (Remote Endpoint)"
                          : llmStatus?.active_provider === "local"
                          ? "Local System Ollama (localhost:11434)"
                          : "Custom AI Endpoint"}
                        {" — "}
                        <span className="settings-runtime-banner__model">
                          {activeModelDisplay}
                        </span>
                      </div>
                    </div>
                  </div>

                  <StatusDot
                    status={runtimeAvailable ? "active" : "error"}
                    pulse={Boolean(runtimeAvailable)}
                    label={runtimeAvailable ? "Online & Serving" : "Offline"}
                  />
                </div>

                {!hasAnyProfiles ? (
                  <EmptyState
                    icon={<BrainIcon size={24} />}
                    title="No LLM provider profiles configured"
                    description="Probe endpoints or check backend environment variables to register hosted or local models."
                    action={
                      <Button variant="secondary" size="sm" onClick={refreshLLMInfo}>
                        Probe Endpoints
                      </Button>
                    }
                  />
                ) : (
                  <div className="settings-provider-grid">
                    {/* Option 1: Infospica Cloud AI */}
                    {hasHostedProfile && (() => {
                      const profile = llmStatus.profiles.hosted
                      const isCurrent = llmStatus?.active_provider === "hosted"
                      const activeModel = llmStatus?.active_model || profile?.model || "qwen2.5:14b"
                      const isOnline = profile?.available ?? false
                      const rawModels =
                        profile?.models && profile.models.length > 0
                          ? profile.models
                          : [profile?.model || "qwen2.5:14b"]
                      const models = rawModels.filter((m) => !m.toLowerCase().includes("embed"))
                      const isSameModel = isCurrent && selectedHostedModel === activeModel
                      const canSwitch = !isCurrent || !isSameModel

                      return (
                        <div className={`settings-provider-card ${isCurrent ? "is-active-violet" : ""}`.trim()}>
                          <div className="settings-provider-card__body">
                            <div className="settings-provider-card__top">
                              <div>
                                <div className="settings-provider-card__name-row">
                                  <span className="settings-provider-card__name">Infospica Cloud AI</span>
                                  <Pill tone="cyan">
                                    {profile?.protocol === "ollama"
                                      ? "Ollama API"
                                      : profile?.protocol === "openai"
                                      ? "OpenAI API (v1)"
                                      : "Hosted API"}
                                  </Pill>
                                </div>
                                <div className="settings-provider-card__url">
                                  {profile?.base_url || "https://chatbot.infospica.in"}
                                </div>
                              </div>

                              <Pill tone={isOnline ? "success" : "danger"}>
                                {isOnline ? "● Reachable" : "● Unreachable"}
                              </Pill>
                            </div>

                            <p className="settings-provider-card__desc">
                              {profile?.protocol === "ollama"
                                ? "Hosted remote AI endpoint using Ollama-compatible API with high-throughput inference models."
                                : profile?.protocol === "openai"
                                ? "Hosted remote AI endpoint using OpenAI-compatible v1 API with high-throughput inference models."
                                : "Hosted remote AI endpoint supporting OpenAI-compatible v1 and Ollama protocols."}
                            </p>

                            <div className="settings-field-group">
                              <label htmlFor="settings-hosted-model" className="settings-field-label">
                                Select Cloud Model
                              </label>
                              <select
                                id="settings-hosted-model"
                                className="ui-select settings-select"
                                value={selectedHostedModel}
                                onChange={(e) => setSelectedHostedModel(e.target.value)}
                              >
                                {models.map((m) => (
                                  <option key={m} value={m}>
                                    {m}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <Button
                            variant={isSameModel ? "secondary" : "primary"}
                            disabled={isSwitchingLlm || !canSwitch}
                            onClick={() => handleSwitchProvider("hosted", selectedHostedModel, profile?.base_url)}
                          >
                            {isSameModel ? (
                              <>
                                <CheckCircleIcon size={14} color="var(--violet-soft)" />
                                <span>Active Provider &amp; Model</span>
                              </>
                            ) : (
                              <span>{isCurrent ? `Switch to ${selectedHostedModel}` : "Use Infospica Cloud"}</span>
                            )}
                          </Button>
                        </div>
                      )
                    })()}

                    {/* Option 2: Local System Ollama */}
                    {hasLocalProfile && (() => {
                      const profile = llmStatus.profiles.local
                      const isCurrent = llmStatus?.active_provider === "local"
                      const activeModel = llmStatus?.active_model || profile?.model || "llama3.1:8b"
                      const isOnline = profile?.available ?? false
                      const rawModels =
                        profile?.models && profile.models.length > 0
                          ? profile.models
                          : [profile?.model || "llama3.1:8b"]
                      const models = rawModels.filter((m) => !m.toLowerCase().includes("embed"))
                      const isSameModel = isCurrent && selectedLocalModel === activeModel
                      const canSwitch = !isCurrent || !isSameModel

                      return (
                        <div className={`settings-provider-card ${isCurrent ? "is-active-success" : ""}`.trim()}>
                          <div className="settings-provider-card__body">
                            <div className="settings-provider-card__top">
                              <div>
                                <div className="settings-provider-card__name-row">
                                  <span className="settings-provider-card__name">Local System Ollama</span>
                                  <Pill tone="success">Ollama API</Pill>
                                </div>
                                <div className="settings-provider-card__url">
                                  {profile?.base_url || "http://127.0.0.1:11434"}
                                </div>
                              </div>

                              <Pill tone={isOnline ? "success" : "danger"}>
                                {isOnline ? "● Running Locally" : "● Not Detected"}
                              </Pill>
                            </div>

                            <p className="settings-provider-card__desc">
                              Runs private inference locally on your machine with zero internet data transfer.
                            </p>

                            {!isOnline && (
                              <div className="settings-hint-box">
                                Tip: Run <code>ollama serve</code> in terminal to start your local Ollama.
                              </div>
                            )}

                            <div className="settings-field-group">
                              <label htmlFor="settings-local-model" className="settings-field-label">
                                Select Local Model
                              </label>
                              <select
                                id="settings-local-model"
                                className="ui-select settings-select"
                                value={selectedLocalModel}
                                onChange={(e) => setSelectedLocalModel(e.target.value)}
                              >
                                {models.map((m) => (
                                  <option key={m} value={m}>
                                    {m}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <Button
                            variant={isSameModel ? "secondary" : "primary"}
                            disabled={isSwitchingLlm || !canSwitch}
                            onClick={() => handleSwitchProvider("local", selectedLocalModel, profile?.base_url)}
                          >
                            {isSameModel ? (
                              <>
                                <CheckCircleIcon size={14} color="var(--success-text)" />
                                <span>Active Provider &amp; Model</span>
                              </>
                            ) : (
                              <span>{isCurrent ? `Switch to ${selectedLocalModel}` : "Use Local Ollama"}</span>
                            )}
                          </Button>
                        </div>
                      )
                    })()}
                  </div>
                )}
              </>
            )}
          </Card>

          {/* Local Hardware & Ollama Telemetry Card */}
          <Card variant="glass" className="settings-card">
            <div className="settings-card__header">
              <div className="settings-card__heading">
                <h3 className="settings-card__title">
                  <SparklesIcon size={18} color="var(--cyan)" />
                  <span>Hardware &amp; Local Model Telemetry</span>
                </h3>
                <p className="settings-card__sub">
                  Live VRAM monitoring, active memory-resident models, compute speed benchmarking, and hardware-aware open-weights recommendations.
                </p>
              </div>

              <div className="settings-header-actions">
                <Button
                  variant="secondary"
                  size="sm"
                  pill
                  onClick={refreshTelemetry}
                  disabled={isTelemetryLoading}
                >
                  <RefreshIcon size={13} spinning={isTelemetryLoading} />
                  <span>Refresh Telemetry</span>
                </Button>
              </div>
            </div>

            {/* Hardware Profile Banner */}
            {telemetry?.hardware && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, marginBottom: 16 }}>
                <div style={{ background: "var(--surface-raised)", padding: 12, borderRadius: 8, border: "1px solid var(--border)" }}>
                  <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase" }}>Hardware Platform</div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: "var(--cyan-soft)", marginTop: 2 }}>
                    {telemetry.hardware.processor || "Apple Silicon (Metal)"}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>
                    OS: {telemetry.hardware.os} ({telemetry.hardware.machine})
                  </div>
                </div>

                <div style={{ background: "var(--surface-raised)", padding: 12, borderRadius: 8, border: "1px solid var(--border)" }}>
                  <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase" }}>Unified Memory / RAM</div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: "var(--foreground)", marginTop: 2 }}>
                    {telemetry.hardware.total_ram_gb} GB Unified RAM
                  </div>
                  <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>
                    Tier: {telemetry.hardware.tier}
                  </div>
                </div>

                <div style={{ background: "var(--surface-raised)", padding: 12, borderRadius: 8, border: "1px solid var(--border)" }}>
                  <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase" }}>Active VRAM Allocation</div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: telemetry.total_vram_mb > 0 ? "var(--success-text)" : "var(--muted)", marginTop: 2 }}>
                    {telemetry.total_vram_mb > 0 ? `${(telemetry.total_vram_mb / 1024).toFixed(1)} GB in VRAM` : "0 MB (Idle / On-Demand)"}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>
                    {telemetry.loaded_models?.length || 0} models currently in memory
                  </div>
                </div>
              </div>
            )}

            {/* Currently Loaded Models in Memory */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>Loaded Models in VRAM/RAM</span>
                <span style={{ fontSize: 12, fontWeight: 400, color: "var(--muted)" }}>
                  via Ollama <code>/api/ps</code>
                </span>
              </div>

              {telemetry?.loaded_models && telemetry.loaded_models.length > 0 ? (
                <div style={{ overflowX: "auto" }}>
                  <table className="disc-table" style={{ width: "100%", fontSize: 12 }}>
                    <thead>
                      <tr>
                        <th>Model Tag</th>
                        <th>Format</th>
                        <th>Quantization</th>
                        <th>VRAM Usage</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {telemetry.loaded_models.map((m, idx) => (
                        <tr key={idx}>
                          <td><strong>{m.name || m.model}</strong></td>
                          <td><code>{m.format}</code></td>
                          <td><Pill tone="cyan">{m.quantization_level}</Pill></td>
                          <td>
                            {m.size_vram_mb > 0 ? `${m.size_vram_mb} MB` : `${(m.size_bytes / (1024*1024)).toFixed(0)} MB`}
                          </td>
                          <td><Pill tone="success">Active in Memory</Pill></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div style={{ padding: 14, background: "var(--surface-raised)", borderRadius: 8, fontSize: 12, color: "var(--muted)" }}>
                  No models currently resident in VRAM (Ollama unloads idle models after timeout to conserve unified memory).
                </div>
              )}
            </div>

            {/* Live Compute Speed Benchmark */}
            <div style={{ background: "var(--surface-raised)", padding: 16, borderRadius: 8, marginBottom: 18, border: "1px solid var(--border)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: "var(--foreground)" }}>
                    1-Click Compute Speed Benchmark (tok/s)
                  </div>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>
                    Execute a real prompt through active model <code>{activeModelDisplay}</code> to benchmark token throughput.
                  </div>
                </div>

                <Button
                  variant="primary"
                  size="sm"
                  disabled={isBenchmarking || (!runtimeAvailable && !healthData)}
                  onClick={() => handleRunBenchmark(activeModelDisplay)}
                >
                  <BoltIcon size={14} />
                  <span>{isBenchmarking ? "Benchmarking..." : "Run Speed Test"}</span>
                </Button>
              </div>

              {benchmarkResult && (
                <div style={{ marginTop: 12, padding: 12, background: "var(--bg-elevated)", borderRadius: 6, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 }}>
                  <div>
                    <div style={{ fontSize: 11, color: "var(--muted)" }}>Speed Throughput</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: "var(--cyan-soft)" }}>
                      {benchmarkResult.tokens_per_second} tok/s
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: "var(--muted)" }}>Generated Tokens</div>
                    <div style={{ fontSize: 16, fontWeight: 700 }}>
                      {benchmarkResult.eval_tokens} tokens
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: "var(--muted)" }}>Total Duration</div>
                    <div style={{ fontSize: 16, fontWeight: 700 }}>
                      {(benchmarkResult.total_duration_ms / 1000).toFixed(2)}s
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: "var(--muted)" }}>Latency Status</div>
                    <div style={{ fontSize: 12, color: benchmarkResult.success ? "var(--success-text)" : "var(--danger-text)", marginTop: 4 }}>
                      {benchmarkResult.success ? "Optimal Latency" : "Error"}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Hardware-Aware Model Recommendations */}
            {telemetry?.hardware?.recommended_models && (
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
                  Recommended Open-Weights Models for Your Setup
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
                  {telemetry.hardware.recommended_models.map((rec, idx) => (
                    <div key={idx} style={{ background: "var(--surface-raised)", padding: 10, borderRadius: 6, border: "1px solid var(--border)" }}>
                      <div style={{ fontSize: 11, color: "var(--cyan-soft)", fontWeight: 600 }}>{rec.role}</div>
                      <div style={{ fontSize: 13, fontWeight: 700, margin: "2px 0" }}><code>{rec.model}</code></div>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--muted)" }}>
                        <span>Est. VRAM: {rec.vram_est}</span>
                        <span>{rec.quant}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>

          {/* Security & API Key Authentication Card */}
          <Card variant="glass" className="settings-card">
            <div className="settings-card__header">
              <div className="settings-card__heading">
                <h3 className="settings-card__title">
                  <ShieldCheckIcon size={18} color="var(--cyan)" />
                  <span>API Authentication &amp; Security</span>
                </h3>
                <p className="settings-card__sub">
                  Configure client API key for protected FastAPI endpoints and remote deployments.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveApiKey} className="settings-auth-form">
              <label htmlFor="settings-api-key" className="sr-only">
                Client API Key
              </label>
              <input
                id="settings-api-key"
                type="password"
                className="ui-input settings-auth-input"
                placeholder="Enter API_KEY (optional for local development)"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
              />
              <Button type="submit" variant="primary" size="sm">
                Save API Key
              </Button>
              {apiKeyInput && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setApiKeyInput("")
                    setStoredApiKey("")
                    setAuthMsg("API key cleared.")
                    toast.info("API key cleared.")
                    setTimeout(() => setAuthMsg(""), 3000)
                  }}
                >
                  Clear Key
                </Button>
              )}
            </form>

            {authMsg && <div className="settings-auth-msg">✓ {authMsg}</div>}
          </Card>
        </div>
      ) : activeSection === "telemetry" ? (
        <div
          id="settings-tabs-panel-telemetry"
          role="tabpanel"
          aria-labelledby="settings-tabs-tab-telemetry"
          className="page-stack"
        >
          {/* Telemetry Summary KPI Grid */}
          <div className="kpi-grid">
            <KpiTile
              label="Database Total Size"
              value={
                healthTelemetry?.database?.total_size_mb != null
                  ? `${healthTelemetry.database.total_size_mb} MB`
                  : "—"
              }
              note={
                healthTelemetry?.database
                  ? `DB: ${healthTelemetry.database.size_mb} MB • WAL: ${healthTelemetry.database.wal_size_mb} MB`
                  : "SQLite Database & Journal"
              }
              accent="cyan"
              loading={isHealthLoading && !healthTelemetry}
            />
            <KpiTile
              label="Database Read Speed"
              value={
                healthTelemetry?.database?.query_latency_ms != null
                  ? `${healthTelemetry.database.query_latency_ms} ms`
                  : "—"
              }
              note={
                healthTelemetry?.database?.speed_rating
                  ? `Rating: ${healthTelemetry.database.speed_rating.toUpperCase()} ⚡`
                  : "Live query execution latency"
              }
              accent="emerald"
              loading={isHealthLoading && !healthTelemetry}
            />
            <KpiTile
              label="Total Indexed Records"
              value={
                healthTelemetry?.database?.total_records != null
                  ? healthTelemetry.database.total_records.toLocaleString()
                  : "—"
              }
              note={
                healthTelemetry?.database?.table_counts
                  ? `Across ${Object.keys(healthTelemetry.database.table_counts).length} SQLite tables`
                  : "Total database rows"
              }
              accent="violet"
              loading={isHealthLoading && !healthTelemetry}
            />
            <KpiTile
              label="Process RSS & Uptime"
              value={
                healthTelemetry?.system?.process_rss_mb != null
                  ? `${healthTelemetry.system.process_rss_mb} MB RAM`
                  : "—"
              }
              note={
                healthTelemetry?.system?.uptime_formatted
                  ? `Uptime: ${healthTelemetry.system.uptime_formatted} • ${healthTelemetry.system.os_name}`
                  : "Backend runtime telemetry"
              }
              accent="indigo"
              loading={isHealthLoading && !healthTelemetry}
            />
          </div>

          {/* Card 1: SQLite Engine Telemetry & Storage Health */}
          <Card variant="glass" className="settings-card">
            <div className="settings-card__header">
              <div className="settings-card__heading">
                <h3 className="settings-card__title">
                  <CubeIcon size={18} color="var(--cyan)" />
                  <span>SQLite Engine &amp; Storage Telemetry</span>
                </h3>
                <p className="settings-card__sub">
                  Real-time status of database journal, page allocations, integrity checks, and maintenance compacting.
                </p>
              </div>

              <div className="settings-header-actions">
                <Button
                  variant="secondary"
                  size="sm"
                  pill
                  onClick={refreshHealthTelemetry}
                  loading={isHealthLoading}
                >
                  <RefreshIcon size={13} />
                  <span>Probe Health</span>
                </Button>

                <Button
                  variant="primary"
                  size="sm"
                  pill
                  onClick={handleRunDbBenchmark}
                  loading={isDbBenchmarking}
                >
                  <BoltIcon size={13} />
                  <span>Run Speed Benchmark</span>
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  pill
                  onClick={handleOptimizeDb}
                  loading={isOptimizingDb}
                  title="Compact SQLite WAL journal and run PRAGMA optimize"
                >
                  <ShieldCheckIcon size={13} color="var(--emerald)" />
                  <span>Compact &amp; Optimize</span>
                </Button>
              </div>
            </div>

            {/* Database Properties Grid */}
            <div className="settings-stat-grid">
              <div className="settings-stat-box">
                <div className="settings-stat-box__label">Database Engine</div>
                <div className="settings-stat-box__value is-cyan">
                  {healthTelemetry?.database?.engine || "SQLite 3"}
                </div>
                <div style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 4 }}>
                  File: <code>research.db</code>
                </div>
              </div>

              <div className="settings-stat-box">
                <div className="settings-stat-box__label">Journal Mode</div>
                <div className="settings-stat-box__value is-success" style={{ textTransform: "uppercase" }}>
                  {healthTelemetry?.database?.journal_mode || "WAL"}
                </div>
                <div style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 4 }}>
                  Concurrent read/write active
                </div>
              </div>

              <div className="settings-stat-box">
                <div className="settings-stat-box__label">Page Allocation</div>
                <div className="settings-stat-box__value">
                  {healthTelemetry?.database?.page_count?.toLocaleString() || "—"} pages
                </div>
                <div style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 4 }}>
                  Page Size: {healthTelemetry?.database?.page_size || 4096} bytes
                </div>
              </div>

              <div className="settings-stat-box">
                <div className="settings-stat-box__label">Integrity Status</div>
                <div className="settings-stat-box__value is-success">
                  {healthTelemetry?.database?.quick_check === "ok" ? "✓ Verified OK" : healthTelemetry?.database?.quick_check || "Checking…"}
                </div>
                <div style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 4 }}>
                  Free Pages: {healthTelemetry?.database?.freelist_count ?? 0}
                </div>
              </div>
            </div>

            {/* Storage Footprint Breakdown */}
            {healthTelemetry?.database && (
              <div style={{ background: "rgba(255, 255, 255, 0.02)", border: "1px solid var(--border-subtle)", borderRadius: 8, padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, flexWrap: "wrap", gap: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: "var(--text)" }}>
                    📦 Physical Disk Storage Breakdown ({healthTelemetry.database.total_size_mb} MB Total)
                  </span>
                  <span style={{ fontSize: 12, color: "var(--text-dim)" }}>
                    Page Allocation: {((healthTelemetry.database.page_count * healthTelemetry.database.page_size) / (1024 * 1024)).toFixed(2)} MB page cache
                  </span>
                </div>

                {/* Multi-segment storage bar */}
                <div style={{ display: "flex", height: 8, borderRadius: 9999, overflow: "hidden", background: "rgba(255, 255, 255, 0.05)", marginBottom: 12 }}>
                  <div
                    style={{
                      width: `${Math.round(((healthTelemetry.database.size_mb || 0) / Math.max(1, healthTelemetry.database.total_size_mb)) * 100)}%`,
                      background: "var(--cyan)",
                    }}
                    title={`research.db: ${healthTelemetry.database.size_mb} MB`}
                  />
                  <div
                    style={{
                      width: `${Math.round(((healthTelemetry.database.wal_size_mb || 0) / Math.max(1, healthTelemetry.database.total_size_mb)) * 100)}%`,
                      background: "var(--violet-soft)",
                    }}
                    title={`research.db-wal: ${healthTelemetry.database.wal_size_mb} MB`}
                  />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
                  <div style={{ background: "rgba(0,0,0,0.3)", padding: "10px 12px", borderRadius: 6, border: "1px solid var(--border-subtle)" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--cyan)" }} />
                      <span style={{ fontSize: 12, fontWeight: 600 }}>Primary Database (research.db)</span>
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: "var(--cyan)", marginTop: 4 }}>
                      {healthTelemetry.database.size_mb} MB
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 2 }}>
                      {(healthTelemetry.database.size_bytes || 0).toLocaleString()} bytes • Main B-Tree records
                    </div>
                  </div>

                  <div style={{ background: "rgba(0,0,0,0.3)", padding: "10px 12px", borderRadius: 6, border: "1px solid var(--border-subtle)" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--violet-soft)" }} />
                      <span style={{ fontSize: 12, fontWeight: 600 }}>Write-Ahead Log (research.db-wal)</span>
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: "var(--violet-soft)", marginTop: 4 }}>
                      {healthTelemetry.database.wal_size_mb} MB
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 2 }}>
                      {(healthTelemetry.database.wal_size_bytes || 0).toLocaleString()} bytes • Non-blocking journal writes
                    </div>
                  </div>

                  <div style={{ background: "rgba(0,0,0,0.3)", padding: "10px 12px", borderRadius: 6, border: "1px solid var(--border-subtle)" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--emerald)" }} />
                      <span style={{ fontSize: 12, fontWeight: 600 }}>Shared Memory Index (research.db-shm)</span>
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: "var(--emerald)", marginTop: 4 }}>
                      {Math.round((healthTelemetry.database.shm_size_bytes || 0) / 1024)} KB
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 2 }}>
                      {(healthTelemetry.database.shm_size_bytes || 0).toLocaleString()} bytes • Shared memory WAL index
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Benchmark Live Result if triggered */}
            {dbBenchmarkResult && (
              <div style={{ background: "rgba(6, 182, 212, 0.05)", border: "1px solid rgba(6, 182, 212, 0.25)", borderRadius: 8, padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "var(--cyan-soft)" }}>
                      ⚡ Multi-Stage Query Latency Benchmark
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      {dbBenchmarkResult.message}
                    </div>
                  </div>
                  <Pill tone={dbBenchmarkResult.rating === "blazing" || dbBenchmarkResult.rating === "fast" ? "success" : "cyan"}>
                    Avg: {dbBenchmarkResult.avg_latency_ms} ms ({dbBenchmarkResult.rating.toUpperCase()})
                  </Pill>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 8 }}>
                  {(dbBenchmarkResult.tests || []).map((t, idx) => (
                    <div key={idx} style={{ background: "rgba(0,0,0,0.35)", padding: 10, borderRadius: 6, border: "1px solid var(--border-subtle)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 600 }}>
                        <span>{t.name}</span>
                        <span style={{ color: "var(--cyan)" }}>{t.latency_ms} ms</span>
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 3 }}>
                        {t.description}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>

          {/* Card 2: Table Breakdown & Record Inventory */}
          <Card variant="glass" className="settings-card">
            <div className="settings-card__header">
              <div className="settings-card__heading">
                <h3 className="settings-card__title">
                  <GraphIcon size={18} color="var(--violet-soft)" />
                  <span>Table Inventory &amp; Row Distribution</span>
                </h3>
                <p className="settings-card__sub">
                  Real-time record counts for core research collections, autonomous jobs, embeddings, and vector memory.
                </p>
              </div>
            </div>

            {healthTelemetry?.database?.table_counts ? (() => {
              const counts = healthTelemetry.database.table_counts
              const entries = Object.entries(counts).sort((a, b) => b[1] - a[1])
              const maxCount = entries.length > 0 ? Math.max(1, entries[0][1]) : 1

              return (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ overflowX: "auto" }}>
                    <table className="disc-table" style={{ width: "100%", fontSize: 12.5 }}>
                      <thead>
                        <tr>
                          <th>Table Name</th>
                          <th>Category / Role</th>
                          <th style={{ textAlign: "right" }}>Records</th>
                          <th style={{ width: "30%" }}>Volume Distribution</th>
                        </tr>
                      </thead>
                      <tbody>
                        {entries.map(([tbl, cnt]) => {
                          const pct = Math.min(100, Math.round((cnt / maxCount) * 100))
                          let role = "System"
                          let tone = "neutral"
                          if (tbl.includes("discover") || tbl.includes("research")) { role = "Radar & Knowledge"; tone = "cyan"; }
                          else if (tbl.includes("agent") || tbl.includes("job") || tbl.includes("todo")) { role = "Autonomous Execution"; tone = "violet"; }
                          else if (tbl.includes("chunk") || tbl.includes("memory") || tbl.includes("kgraph")) { role = "Vector & RAG Context"; tone = "indigo"; }
                          else if (tbl.includes("blueprint") || tbl.includes("experiment") || tbl.includes("idea")) { role = "Product Lab"; tone = "amber"; }

                          return (
                            <tr key={tbl}>
                              <td><code>{tbl}</code></td>
                              <td><Pill tone={tone}>{role}</Pill></td>
                              <td style={{ textAlign: "right", fontWeight: 700 }}>{cnt.toLocaleString()}</td>
                              <td>
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                  <div style={{ flex: 1, background: "rgba(255,255,255,0.06)", height: 6, borderRadius: 9999, overflow: "hidden" }}>
                                    <div style={{ width: `${pct}%`, height: "100%", background: "var(--cyan)", borderRadius: 9999 }} />
                                  </div>
                                  <span style={{ fontSize: 11, color: "var(--text-faint)", minWidth: 32, textAlign: "right" }}>{pct}%</span>
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )
            })() : (
              <div style={{ color: "var(--text-muted)", fontSize: 13, fontStyle: "italic" }}>
                Loading table inventory…
              </div>
            )}
          </Card>

          {/* Card 3: Host System, Memory & Connectivity */}
          <Card variant="glass" className="settings-card">
            <div className="settings-card__header">
              <div className="settings-card__heading">
                <h3 className="settings-card__title">
                  <MetricsIcon size={18} color="var(--indigo)" />
                  <span>Host Environment &amp; Network Health</span>
                </h3>
                <p className="settings-card__sub">
                  Process memory RSS, host disk availability, Python runtime, and external API connectivity status.
                </p>
              </div>
            </div>

            <div className="settings-stat-grid">
              <div className="settings-stat-box">
                <div className="settings-stat-box__label">Host Operating System</div>
                <div className="settings-stat-box__value">
                  {healthTelemetry?.system?.os_name} {healthTelemetry?.system?.os_release}
                </div>
                <div style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 4 }}>
                  Python {healthTelemetry?.system?.python_version}
                </div>
              </div>

              <div className="settings-stat-box">
                <div className="settings-stat-box__label">Process RSS Memory</div>
                <div className="settings-stat-box__value is-cyan">
                  {healthTelemetry?.system?.process_rss_mb} MB
                </div>
                <div style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 4 }}>
                  Python backend worker RSS
                </div>
              </div>

              <div className="settings-stat-box">
                <div className="settings-stat-box__label">Host Disk Free</div>
                <div className="settings-stat-box__value is-success">
                  {healthTelemetry?.system?.disk_free_gb} GB Free
                </div>
                <div style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 4 }}>
                  Of {healthTelemetry?.system?.disk_total_gb} GB ({healthTelemetry?.system?.disk_used_pct}% used)
                </div>
              </div>

              <div className="settings-stat-box">
                <div className="settings-stat-box__label">Application Uptime</div>
                <div className="settings-stat-box__value is-violet">
                  {healthTelemetry?.system?.uptime_formatted || "Active"}
                </div>
                <div style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 4 }}>
                  Scheduler: {healthTelemetry?.services?.scheduler_running ? "Running" : "Idle"}
                </div>
              </div>
            </div>
          </Card>
        </div>
      ) : (
        <div
          id="settings-tabs-panel-manual"
          role="tabpanel"
          aria-labelledby="settings-tabs-tab-manual"
          className="page-stack"
        >
          <div className="settings-manual-grid">
            {/* Run Agent Form */}
            <Card variant="glass" className="settings-card">
              <h3 className="settings-card__title">Run Single Autonomous Agent</h3>
              <form onSubmit={handleRunSingleAgent} className="settings-form-stack">
                <label htmlFor="settings-agent-objective" className="sr-only">
                  Agent objective
                </label>
                <textarea
                  id="settings-agent-objective"
                  name="objective"
                  className="ui-textarea"
                  placeholder="e.g. Find latest multi-agent research items and summarize key discoveries"
                  rows={3}
                  required
                />
                <div className="settings-form-actions">
                  <Button type="submit" variant="primary" size="sm" loading={isManualRunning}>
                    <span>Run Agent</span>
                  </Button>
                </div>
              </form>
            </Card>

            {/* Run Workflow Form */}
            <Card variant="glass" className="settings-card">
              <h3 className="settings-card__title">Run Research Workflow</h3>
              <form onSubmit={handleRunWorkflow} className="settings-form-stack">
                <label htmlFor="settings-workflow-type" className="sr-only">
                  Workflow type
                </label>
                <select
                  id="settings-workflow-type"
                  name="workflow_type"
                  className="ui-select settings-select"
                  defaultValue="technology_discovery"
                >
                  <option value="technology_discovery">Technology Discovery</option>
                  <option value="framework_comparison">Framework Comparison</option>
                </select>
                <label htmlFor="settings-workflow-objective" className="sr-only">
                  Workflow objective
                </label>
                <input
                  id="settings-workflow-objective"
                  name="objective"
                  className="ui-input"
                  placeholder="e.g. Compare local AI agent frameworks for Ollama"
                  required
                />
                <label htmlFor="settings-workflow-criteria" className="sr-only">
                  Workflow criteria
                </label>
                <input
                  id="settings-workflow-criteria"
                  name="criteria"
                  className="ui-input"
                  placeholder="Optional criteria (e.g. tool-calling, memory)"
                />
                <div className="settings-form-actions">
                  <Button type="submit" variant="primary" size="sm" loading={isManualRunning}>
                    <span>Run Workflow</span>
                  </Button>
                </div>
              </form>
            </Card>
          </div>

          {/* Run Evaluation Suite */}
          <Card variant="glass" className="settings-eval-card">
            <div className="settings-card__heading">
              <h3 className="settings-card__title">Run Benchmark Evaluation Suite</h3>
              <p className="settings-card__sub">
                Executes formal test cases and validates scoring, source attribution, and synthesis
              </p>
            </div>
            <Button variant="secondary" size="sm" loading={isManualRunning} onClick={handleRunSuite}>
              <span>Run Suite</span>
            </Button>
          </Card>

          {/* Results Output */}
          {manualOutput && (
            <Card variant="glass" className="settings-card">
              <h4 className="settings-output-title">{manualOutput.title}</h4>
              <pre className="settings-output-pre">
                {JSON.stringify(manualOutput.data, null, 2)}
              </pre>
            </Card>
          )}
        </div>
      )}
    </div>
  )
}
