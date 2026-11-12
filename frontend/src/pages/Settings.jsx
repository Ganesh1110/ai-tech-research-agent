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
  }, [refreshLLMInfo])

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

            {schedulerStartError?.message && (
              <div
                className={`settings-worker-alert ${
                  workerMeta.state === "disabled" ? "is-neutral" : "is-warning"
                }`}
                role="alert"
              >
                <AlertCircleIcon size={16} aria-hidden="true" />
                <div className="settings-worker-alert__body">
                  <div className="settings-worker-alert__title">
                    {workerMeta.state === "disabled"
                      ? "Scheduler Start Rejected (Worker Disabled)"
                      : "Scheduler Start Blocked (409)"}
                  </div>
                  <div className="settings-worker-alert__msg">{schedulerStartError.message}</div>
                </div>
                {onClearSchedulerError && (
                  <Button variant="secondary" size="sm" onClick={onClearSchedulerError}>
                    Dismiss
                  </Button>
                )}
              </div>
            )}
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
                                : "Hosted remote AI endpoint (OpenAI v1 or Ollama protocol) with high-throughput inference models."}
                            </p>

                            <div className="settings-field-group">
                              <label htmlFor="settings-hosted-model" className="settings-field-label">
                                Select Cloud Model
                              </label>
                              <select
                                id="settings-hosted-model"
                                className="studio-select settings-select"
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
                                className="studio-select settings-select"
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
                className="studio-input settings-auth-input"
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
                  className="studio-input"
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
                  className="studio-select settings-select"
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
                  className="studio-input"
                  placeholder="e.g. Compare local AI agent frameworks for Ollama"
                  required
                />
                <label htmlFor="settings-workflow-criteria" className="sr-only">
                  Workflow criteria
                </label>
                <input
                  id="settings-workflow-criteria"
                  name="criteria"
                  className="studio-input"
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
