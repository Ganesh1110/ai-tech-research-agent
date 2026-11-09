import React, { useState, useEffect } from "react"
import {
  SettingsIcon,
  CheckCircleIcon,
  PlayIcon,
  SquareIcon,
  RefreshIcon,
  ShieldCheckIcon,
  BrainIcon,
  GlobeIcon,
  CubeIcon,
  BoltIcon,
} from "../components/common/Icons"
import {
  runAgent,
  runWorkflow,
  runOrchestrate,
  runEvaluate,
  getStoredApiKey,
  setStoredApiKey,
  getLLMStatus,
  switchLLMProfile,
} from "../services/api"

export function Settings({
  healthData,
  schedulerStatus,
  onStartScheduler,
  onStopScheduler,
  onRefreshHealth,
}) {
  const [activeSection, setActiveSection] = useState("general")
  const [manualOutput, setManualOutput] = useState(null)
  const [isManualRunning, setIsManualRunning] = useState(false)

  const [apiKeyInput, setApiKeyInput] = useState(getStoredApiKey())
  const [authMsg, setAuthMsg] = useState("")

  // Dual LLM Provider state
  const [llmStatus, setLlmStatus] = useState(null)
  const [isSwitchingLlm, setIsSwitchingLlm] = useState(false)
  const [llmMsg, setLlmMsg] = useState("")
  const [selectedHostedModel, setSelectedHostedModel] = useState("gemma-4-12b-it")
  const [selectedLocalModel, setSelectedLocalModel] = useState("llama3.1:8b")
  const [customBaseUrl, setCustomBaseUrl] = useState("")
  const [customModel, setCustomModel] = useState("")

  const refreshLLMInfo = async () => {
    try {
      const res = await getLLMStatus()
      if (res) {
        setLlmStatus(res)
        if (res.profiles?.hosted?.model) setSelectedHostedModel(res.profiles.hosted.model)
        if (res.profiles?.local?.model) setSelectedLocalModel(res.profiles.local.model)
      }
    } catch (e) {
      console.warn("Failed to query LLM status:", e)
    }
  }

  useEffect(() => {
    refreshLLMInfo()
  }, [])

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
      setLlmMsg(`Active AI provider changed to ${provider === "hosted" ? "Infospica Cloud" : provider === "local" ? "Local System Ollama" : "Custom Endpoint"} (${updated.active_model})`)
      if (onRefreshHealth) onRefreshHealth()
      setTimeout(() => setLlmMsg(""), 6000)
    } catch (err) {
      const errStr = err.message || String(err)
      if (errStr.toLowerCase().includes("not found") || errStr.includes("404")) {
        setLlmMsg("Backend server needs a restart to register the new /api/llm/switch route. Please restart your backend server: uvicorn app.api.server:app --reload")
      } else {
        setLlmMsg(`Failed to switch provider: ${errStr}`)
      }
    } finally {
      setIsSwitchingLlm(false)
    }
  }

  function handleSaveApiKey(e) {
    e.preventDefault()
    setStoredApiKey(apiKeyInput.trim())
    setAuthMsg("API key saved! Requests will include this key.")
    setTimeout(() => setAuthMsg(""), 4000)
    if (onRefreshHealth) onRefreshHealth()
  }

  const isRunning = schedulerStatus?.running ?? true

  async function handleRunSingleAgent(e) {
    e.preventDefault()
    const form = new FormData(e.target)
    const objective = form.get("objective")
    setIsManualRunning(true)
    setManualOutput(null)
    try {
      const data = await runAgent(objective)
      setManualOutput({ title: "Agent Run Result", data })
    } catch (err) {
      setManualOutput({ title: "Error", data: { error: err.message || String(err) } })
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
    } catch (err) {
      setManualOutput({ title: "Error", data: { error: err.message || String(err) } })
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
    } catch (err) {
      setManualOutput({ title: "Error", data: { error: err.message || String(err) } })
    } finally {
      setIsManualRunning(false)
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: "var(--text-bright)", display: "flex", alignItems: "center", gap: 10 }}>
            <SettingsIcon size={22} color="var(--accent-purple-light)" />
            <span>Agent Platform Settings & Diagnostic Control</span>
          </h2>
          <p style={{ fontSize: 13, color: "var(--text-dim)", marginTop: 2 }}>
            Manage autonomous scheduler cadence, local Ollama endpoints, scoring factors, and manual test suites
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 10, borderBottom: "1px solid var(--border-subtle)", paddingBottom: 10 }}>
        <button
          onClick={() => setActiveSection("general")}
          style={{
            background: activeSection === "general" ? "rgba(139, 92, 246, 0.2)" : "transparent",
            color: activeSection === "general" ? "#ffffff" : "var(--text-dim)",
            border: activeSection === "general" ? "1px solid rgba(139, 92, 246, 0.4)" : "1px solid transparent",
            padding: "6px 16px",
            borderRadius: 8,
            fontSize: 13,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Scheduler & Connectivity
        </button>
        <button
          onClick={() => setActiveSection("manual")}
          style={{
            background: activeSection === "manual" ? "rgba(139, 92, 246, 0.2)" : "transparent",
            color: activeSection === "manual" ? "#ffffff" : "var(--text-dim)",
            border: activeSection === "manual" ? "1px solid rgba(139, 92, 246, 0.4)" : "1px solid transparent",
            padding: "6px 16px",
            borderRadius: 8,
            fontSize: 13,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Manual Agent Executions & Testing
        </button>
      </div>

      {activeSection === "general" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {/* Autonomous Scheduler Card */}
          <div className="glass-panel" style={{ padding: "24px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: "var(--text-bright)" }}>
                  Autonomous Scheduler (APScheduler)
                </h3>
                <p style={{ fontSize: 13, color: "var(--text-dim)", marginTop: 2 }}>
                  Operates background research collection cycles every 5 minutes (300 seconds)
                </p>
              </div>

              <button
                onClick={isRunning ? onStopScheduler : onStartScheduler}
                className={isRunning ? "btn-secondary" : "btn-primary"}
                style={{
                  background: isRunning ? "rgba(244, 63, 94, 0.15)" : undefined,
                  borderColor: isRunning ? "rgba(244, 63, 94, 0.4)" : undefined,
                  color: isRunning ? "var(--accent-rose)" : undefined,
                }}
              >
                {isRunning ? <SquareIcon size={14} color="var(--accent-rose)" /> : <PlayIcon size={14} />}
                <span>{isRunning ? "Stop Scheduler" : "Start Scheduler"}</span>
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
              <div style={{ background: "rgba(255, 255, 255, 0.02)", padding: "12px 16px", borderRadius: 10, border: "1px solid var(--border-subtle)" }}>
                <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>Current State</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: isRunning ? "var(--accent-emerald)" : "var(--accent-rose)", marginTop: 2 }}>
                  {isRunning ? "Active & Monitoring" : "Stopped"}
                </div>
              </div>

              <div style={{ background: "rgba(255, 255, 255, 0.02)", padding: "12px 16px", borderRadius: 10, border: "1px solid var(--border-subtle)" }}>
                <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>Cycle Cadence</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text-bright)", marginTop: 2 }}>
                  5 Minutes (300s)
                </div>
              </div>

              <div style={{ background: "rgba(255, 255, 255, 0.02)", padding: "12px 16px", borderRadius: 10, border: "1px solid var(--border-subtle)" }}>
                <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>Execution Model</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: "var(--accent-cyan)", marginTop: 2 }}>
                  Async SQLite Queue
                </div>
              </div>
            </div>
          </div>

          {/* AI LLM Runtime & Dual Provider Configuration */}
          <div className="glass-panel" style={{ padding: "24px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: "var(--text-bright)", display: "flex", alignItems: "center", gap: 8 }}>
                  <BrainIcon size={18} color="#a855f7" />
                  <span>AI Model & Runtime Setup</span>
                </h3>
                <p style={{ fontSize: 13, color: "var(--text-dim)", marginTop: 2 }}>
                  Switch between Infospica Cloud AI and your local system's Ollama runtime anytime.
                </p>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                {llmMsg && (
                  <span style={{ fontSize: 12, color: "#10b981", fontWeight: 600 }}>
                    {llmMsg}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    refreshLLMInfo()
                    if (onRefreshHealth) onRefreshHealth()
                  }}
                  className="btn-secondary"
                  style={{ padding: "6px 12px", fontSize: 12 }}
                >
                  <RefreshIcon size={13} />
                  <span>Probe Endpoints</span>
                </button>
              </div>
            </div>

            {/* Active Provider Banner */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "12px 16px",
                borderRadius: 10,
                background: "rgba(124, 58, 237, 0.12)",
                border: "1px solid rgba(124, 58, 237, 0.3)",
                marginBottom: 20,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 18 }}>
                  {llmStatus?.active_provider === "hosted" ? "☁️" : llmStatus?.active_provider === "local" ? "💻" : "⚙️"}
                </span>
                <div>
                  <div style={{ fontSize: 11, color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.5px" }}>
                    Currently Active AI Runtime
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "#f8fafc", marginTop: 1 }}>
                    {llmStatus?.active_provider === "hosted"
                      ? "Infospica Cloud AI (Remote Endpoint)"
                      : llmStatus?.active_provider === "local"
                      ? "Local System Ollama (localhost:11434)"
                      : "Custom AI Endpoint"}
                    {" — "}
                    <span style={{ color: "#38bdf8" }}>
                      {llmStatus?.active_model || healthData?.ollama_model || (llmStatus?.active_provider === "local" ? "llama3.1:8b" : "gemma-4-12b-it")}
                    </span>
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: (llmStatus?.is_available ?? healthData?.ollama_available) ? "#10b981" : "#ef4444",
                    boxShadow: (llmStatus?.is_available ?? healthData?.ollama_available) ? "0 0 8px #10b981" : "0 0 8px #ef4444",
                  }}
                />
                <span style={{ fontSize: 12, fontWeight: 600, color: (llmStatus?.is_available ?? healthData?.ollama_available) ? "#10b981" : "#ef4444" }}>
                  {(llmStatus?.is_available ?? healthData?.ollama_available) ? "Online & Serving" : "Offline"}
                </span>
              </div>
            </div>

            {/* Dual Provider Setup Cards */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16 }}>
              {/* Option 1: Infospica Cloud AI */}
              {(() => {
                const profile = llmStatus?.profiles?.hosted
                const isCurrent = llmStatus?.active_provider === "hosted"
                const activeModel = llmStatus?.active_model || profile?.model || "gemma-4-12b-it"
                const isOnline = profile?.available ?? false
                const rawModels = profile?.models && profile.models.length > 0 ? profile.models : [profile?.model || "gemma-4-12b-it"]
                const models = rawModels.filter((m) => !m.toLowerCase().includes("embed"))
                const isSameModel = isCurrent && (selectedHostedModel === activeModel)
                const canSwitch = !isCurrent || !isSameModel

                return (
                  <div
                    style={{
                      background: isCurrent ? "rgba(30, 41, 59, 0.7)" : "rgba(15, 23, 42, 0.6)",
                      border: isCurrent ? "2px solid #7c3aed" : "1px solid var(--border-subtle)",
                      borderRadius: 12,
                      padding: "18px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      gap: 14,
                      position: "relative",
                      transition: "all 0.2s ease",
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 8 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 20 }}>☁️</span>
                          <div>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <span style={{ fontSize: 14.5, fontWeight: 700, color: "var(--text-bright)" }}>
                                Infospica Cloud AI
                              </span>
                              <span
                                style={{
                                  fontSize: 10,
                                  fontWeight: 600,
                                  padding: "1px 6px",
                                  borderRadius: 4,
                                  background: "rgba(56, 189, 248, 0.15)",
                                  color: "#38bdf8",
                                  border: "1px solid rgba(56, 189, 248, 0.3)",
                                }}
                              >
                                OpenAI API (v1)
                              </span>
                            </div>
                            <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
                              {profile?.base_url || "https://chatbot.infospica.in"}
                            </div>
                          </div>
                        </div>

                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            padding: "3px 8px",
                            borderRadius: 6,
                            background: isOnline ? "rgba(16, 185, 129, 0.15)" : "rgba(239, 68, 68, 0.15)",
                            color: isOnline ? "#10b981" : "#ef4444",
                            border: `1px solid ${isOnline ? "rgba(16, 185, 129, 0.3)" : "rgba(239, 68, 68, 0.3)"}`,
                          }}
                        >
                          {isOnline ? "● Reachable" : "● Unreachable"}
                        </span>
                      </div>

                      <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 12, lineHeight: 1.4 }}>
                        Hosted remote AI with OpenAI-compatible API and high-throughput inference models preloaded.
                      </p>

                      <div style={{ marginBottom: 10 }}>
                        <label style={{ fontSize: 11, color: "var(--text-dim)", fontWeight: 600, display: "block", marginBottom: 4 }}>
                          Select Cloud Model:
                        </label>
                        <select
                          value={selectedHostedModel}
                          onChange={(e) => setSelectedHostedModel(e.target.value)}
                          style={{
                            width: "100%",
                            padding: "8px 10px",
                            background: "var(--bg-secondary)",
                            border: "1px solid var(--border-subtle)",
                            borderRadius: 6,
                            color: "var(--text-primary)",
                            fontSize: 12.5,
                          }}
                        >
                          {models.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isSwitchingLlm || !canSwitch}
                      onClick={() => handleSwitchProvider("hosted", selectedHostedModel, profile?.base_url)}
                      style={{
                        padding: "8px 16px",
                        borderRadius: 8,
                        background: isSameModel ? "rgba(124, 58, 237, 0.25)" : "linear-gradient(135deg, #7c3aed 0%, #6366f1 100%)",
                        border: isSameModel ? "1px solid #7c3aed" : "none",
                        color: isSameModel ? "#a78bfa" : "#ffffff",
                        fontSize: 12.5,
                        fontWeight: 600,
                        cursor: isSameModel ? "default" : "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 6,
                        boxShadow: !isSameModel ? "0 2px 10px rgba(124, 58, 237, 0.35)" : "none",
                      }}
                    >
                      {isSameModel ? (
                        <>
                          <CheckCircleIcon size={14} color="#a78bfa" />
                          <span>Active Provider & Model</span>
                        </>
                      ) : (
                        <span>{isCurrent ? `Switch to ${selectedHostedModel}` : "Use Infospica Cloud"}</span>
                      )}
                    </button>
                  </div>
                )
              })()}

              {/* Option 2: Local System Ollama */}
              {(() => {
                const profile = llmStatus?.profiles?.local
                const isCurrent = llmStatus?.active_provider === "local"
                const activeModel = llmStatus?.active_model || profile?.model || "llama3.1:8b"
                const isOnline = profile?.available ?? false
                const rawModels = profile?.models && profile.models.length > 0 ? profile.models : [profile?.model || "llama3.1:8b"]
                const models = rawModels.filter((m) => !m.toLowerCase().includes("embed"))
                const isSameModel = isCurrent && (selectedLocalModel === activeModel)
                const canSwitch = !isCurrent || !isSameModel

                return (
                  <div
                    style={{
                      background: isCurrent ? "rgba(30, 41, 59, 0.7)" : "rgba(15, 23, 42, 0.6)",
                      border: isCurrent ? "2px solid #10b981" : "1px solid var(--border-subtle)",
                      borderRadius: 12,
                      padding: "18px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      gap: 14,
                      position: "relative",
                      transition: "all 0.2s ease",
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 8 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 20 }}>💻</span>
                          <div>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <span style={{ fontSize: 14.5, fontWeight: 700, color: "var(--text-bright)" }}>
                                Local System Ollama
                              </span>
                              <span
                                style={{
                                  fontSize: 10,
                                  fontWeight: 600,
                                  padding: "1px 6px",
                                  borderRadius: 4,
                                  background: "rgba(16, 185, 129, 0.15)",
                                  color: "#10b981",
                                  border: "1px solid rgba(16, 185, 129, 0.3)",
                                }}
                              >
                                Ollama API
                              </span>
                            </div>
                            <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
                              {profile?.base_url || "http://127.0.0.1:11434"}
                            </div>
                          </div>
                        </div>

                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            padding: "3px 8px",
                            borderRadius: 6,
                            background: isOnline ? "rgba(16, 185, 129, 0.15)" : "rgba(239, 68, 68, 0.15)",
                            color: isOnline ? "#10b981" : "#ef4444",
                            border: `1px solid ${isOnline ? "rgba(16, 185, 129, 0.3)" : "rgba(239, 68, 68, 0.3)"}`,
                          }}
                        >
                          {isOnline ? "● Running Locally" : "● Not Detected"}
                        </span>
                      </div>

                      <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 12, lineHeight: 1.4 }}>
                        Runs private inference locally on your machine with zero internet data transfer.
                      </p>

                      {!isOnline && (
                        <div
                          style={{
                            padding: "8px 10px",
                            borderRadius: 6,
                            background: "rgba(245, 158, 11, 0.1)",
                            border: "1px solid rgba(245, 158, 11, 0.25)",
                            fontSize: 11.5,
                            color: "#fbbf24",
                            marginBottom: 10,
                          }}
                        >
                          Tip: Run <code style={{ color: "#ffffff", background: "rgba(0,0,0,0.3)", padding: "1px 4px", borderRadius: 4 }}>ollama serve</code> in terminal to start your local Ollama.
                        </div>
                      )}

                      <div style={{ marginBottom: 10 }}>
                        <label style={{ fontSize: 11, color: "var(--text-dim)", fontWeight: 600, display: "block", marginBottom: 4 }}>
                          Select Local Model:
                        </label>
                        <select
                          value={selectedLocalModel}
                          onChange={(e) => setSelectedLocalModel(e.target.value)}
                          style={{
                            width: "100%",
                            padding: "8px 10px",
                            background: "var(--bg-secondary)",
                            border: "1px solid var(--border-subtle)",
                            borderRadius: 6,
                            color: "var(--text-primary)",
                            fontSize: 12.5,
                          }}
                        >
                          {models.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isSwitchingLlm || !canSwitch}
                      onClick={() => handleSwitchProvider("local", selectedLocalModel, profile?.base_url)}
                      style={{
                        padding: "8px 16px",
                        borderRadius: 8,
                        background: isSameModel ? "rgba(16, 185, 129, 0.2)" : "linear-gradient(135deg, #10b981 0%, #059669 100%)",
                        border: isSameModel ? "1px solid #10b981" : "none",
                        color: isSameModel ? "#34d399" : "#ffffff",
                        fontSize: 12.5,
                        fontWeight: 600,
                        cursor: isSameModel ? "default" : "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 6,
                        boxShadow: !isSameModel ? "0 2px 10px rgba(16, 185, 129, 0.35)" : "none",
                      }}
                    >
                      {isSameModel ? (
                        <>
                          <CheckCircleIcon size={14} color="#34d399" />
                          <span>Active Provider & Model</span>
                        </>
                      ) : (
                        <span>{isCurrent ? `Switch to ${selectedLocalModel}` : "Use Local Ollama"}</span>
                      )}
                    </button>
                  </div>
                )
              })()}
            </div>
          </div>

          {/* Security & API Key Authentication Card */}
          <div className="glass-panel" style={{ padding: "24px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: "var(--text-bright)", display: "flex", alignItems: "center", gap: 8 }}>
                  <ShieldCheckIcon size={18} color="#38bdf8" />
                  API Authentication & Security
                </h3>
                <p style={{ fontSize: 13, color: "var(--text-dim)", marginTop: 2 }}>
                  Configure client API key for protected FastAPI endpoints and remote deployments.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveApiKey} style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              <input
                type="password"
                placeholder="Enter API_KEY (optional for local development)"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                style={{
                  flex: "1 1 280px",
                  padding: "8px 12px",
                  background: "var(--bg-secondary)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 6,
                  color: "var(--text-primary)",
                  fontSize: 13,
                }}
              />
              <button type="submit" className="btn btn-primary" style={{ padding: "8px 16px", fontSize: 13 }}>
                Save API Key
              </button>
              {apiKeyInput && (
                <button
                  type="button"
                  onClick={() => {
                    setApiKeyInput("")
                    setStoredApiKey("")
                    setAuthMsg("API key cleared.")
                    setTimeout(() => setAuthMsg(""), 3000)
                  }}
                  className="btn btn-secondary"
                  style={{ padding: "8px 12px", fontSize: 13 }}
                >
                  Clear Key
                </button>
              )}
            </form>

            {authMsg && (
              <div style={{ marginTop: 10, fontSize: 12, color: "#4ade80" }}>
                ✓ {authMsg}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Manual Execution Suite (Preserving all previous functionality) */
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: 18 }}>
            {/* Run Agent Form */}
            <div className="glass-panel" style={{ padding: "20px" }}>
              <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--text-bright)", marginBottom: 8 }}>
                Run Single Autonomous Agent
              </h3>
              <form onSubmit={handleRunSingleAgent} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <textarea
                  name="objective"
                  className="input-field"
                  placeholder="e.g. Find latest multi-agent research items and summarize key discoveries"
                  rows={3}
                  required
                />
                <button type="submit" disabled={isManualRunning} className="btn-primary" style={{ alignSelf: "flex-start" }}>
                  <span>Run Agent</span>
                </button>
              </form>
            </div>

            {/* Run Workflow Form */}
            <div className="glass-panel" style={{ padding: "20px" }}>
              <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--text-bright)", marginBottom: 8 }}>
                Run Research Workflow
              </h3>
              <form onSubmit={handleRunWorkflow} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <select name="workflow_type" className="input-field" defaultValue="technology_discovery">
                  <option value="technology_discovery">Technology Discovery</option>
                  <option value="framework_comparison">Framework Comparison</option>
                </select>
                <input
                  name="objective"
                  className="input-field"
                  placeholder="e.g. Compare local AI agent frameworks for Ollama"
                  required
                />
                <input
                  name="criteria"
                  className="input-field"
                  placeholder="Optional criteria (e.g. tool-calling, memory)"
                />
                <button type="submit" disabled={isManualRunning} className="btn-primary" style={{ alignSelf: "flex-start" }}>
                  <span>Run Workflow</span>
                </button>
              </form>
            </div>
          </div>

          {/* Run Evaluation Suite */}
          <div className="glass-panel" style={{ padding: "20px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div>
              <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--text-bright)" }}>
                Run Benchmark Evaluation Suite
              </h3>
              <p style={{ fontSize: 12.5, color: "var(--text-dim)", marginTop: 2 }}>
                Executes formal test cases and validates scoring, source attribution, and synthesis
              </p>
            </div>
            <button onClick={handleRunSuite} disabled={isManualRunning} className="btn-secondary">
              <span>Run Suite</span>
            </button>
          </div>

          {/* Results Output */}
          {manualOutput && (
            <div className="glass-panel" style={{ padding: "20px" }}>
              <h4 style={{ fontSize: 14, fontWeight: 700, color: "var(--accent-cyan)", marginBottom: 8 }}>
                {manualOutput.title}
              </h4>
              <pre
                style={{
                  background: "rgba(0, 0, 0, 0.5)",
                  padding: 14,
                  borderRadius: 10,
                  fontSize: 12,
                  fontFamily: "var(--font-mono)",
                  color: "var(--text-main)",
                  overflowX: "auto",
                  maxHeight: 300,
                }}
              >
                {JSON.stringify(manualOutput.data, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
