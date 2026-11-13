import React, { useState, useCallback, useEffect } from "react"
import {
  CheckReportIcon,
  SparklesIcon,
  RefreshIcon,
  BlueprintIcon,
  BoltIcon,
  ShieldCheckIcon,
} from "../components/common/Icons"
import { runOrchestrate } from "../services/api"
import { ReportExportButtons, feasibilityMarkdown } from "../components/common/ReportExportButtons"
import { getSectionKicker } from "../components/layout/navigation"
import { FormattedMessage } from "../components/common/FormattedMessage"
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Pill,
  SectionHeader,
  Skeleton,
} from "../components/common/ui"

const DEFAULT_SPECIALISTS = "developer_tools,ai_llm,general"

export const AVAILABLE_SPECIALISTS = [
  { id: "ai_llm", label: "AI & LLMs", desc: "vLLM, Ollama, model architectures, embeddings" },
  { id: "agentic_ai", label: "Agentic AI", desc: "LangGraph, multi-agent flows, tool orchestration" },
  { id: "developer_tools", label: "Dev Tools", desc: "IDE extensions, API gateways, dev infrastructure" },
  { id: "open_source", label: "Open Source", desc: "Vector DBs, repositories, licenses, self-hosted" },
  { id: "react_native", label: "React Native", desc: "Mobile cross-platform & apps" },
  { id: "general", label: "General", desc: "Broad technical architecture & feasibility" },
]

export function detectSuitableSpecialists(text) {
  if (!text || typeof text !== "string") return "developer_tools,ai_llm,general"
  const lower = text.toLowerCase()
  const chosen = new Set()

  if (
    lower.includes("agent") ||
    lower.includes("langgraph") ||
    lower.includes("autogen") ||
    lower.includes("crewai") ||
    lower.includes("autonomous") ||
    lower.includes("orchestrat") ||
    lower.includes("react") ||
    lower.includes("plan")
  ) {
    chosen.add("agentic_ai")
  }

  if (
    lower.includes("llm") ||
    lower.includes("model") ||
    lower.includes("vllm") ||
    lower.includes("ollama") ||
    lower.includes("gpu") ||
    lower.includes("deepseek") ||
    lower.includes("llama") ||
    lower.includes("embedding") ||
    lower.includes("rag") ||
    lower.includes("inference")
  ) {
    chosen.add("ai_llm")
  }

  if (
    lower.includes("code") ||
    lower.includes("coding") ||
    lower.includes("ide") ||
    lower.includes("vscode") ||
    lower.includes("api gateway") ||
    lower.includes("developer") ||
    lower.includes("linter") ||
    lower.includes("compiler") ||
    lower.includes("git")
  ) {
    chosen.add("developer_tools")
  }

  if (
    lower.includes("open source") ||
    lower.includes("qdrant") ||
    lower.includes("milvus") ||
    lower.includes("chroma") ||
    lower.includes("self-hosted") ||
    lower.includes("on-prem") ||
    lower.includes("repo")
  ) {
    chosen.add("open_source")
  }

  if (lower.includes("react native") || lower.includes("mobile") || lower.includes("ios") || lower.includes("android")) {
    chosen.add("react_native")
  }

  if (chosen.size === 0) {
    return "developer_tools,ai_llm,general"
  }

  return Array.from(chosen).join(",")
}

export function Feasibility({ initialIdea = "", initialSpecialists = "" }) {
  const [idea, setIdea] = useState(initialIdea)
  const [specialists, setSpecialists] = useState(() => {
    if (initialSpecialists) return initialSpecialists
    if (initialIdea) return detectSuitableSpecialists(initialIdea)
    return DEFAULT_SPECIALISTS
  })
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (initialIdea) {
      setIdea(initialIdea)
      const detected = initialSpecialists || detectSuitableSpecialists(initialIdea)
      if (detected) setSpecialists(detected)
    }
  }, [initialIdea, initialSpecialists])

  const toggleSpecialist = (id) => {
    const current = specialists.split(",").map((s) => s.trim()).filter(Boolean)
    if (current.includes(id)) {
      const next = current.filter((s) => s !== id)
      setSpecialists(next.length > 0 ? next.join(",") : id)
    } else {
      setSpecialists([...current, id].join(","))
    }
  }

  const executeEvaluation = useCallback(async () => {
    if (!idea.trim()) return
    setLoading(true)
    setError(null)
    setReport(null)
    try {
      const result = await runOrchestrate({
        objective: `Evaluate the technical feasibility of: ${idea}. Cover architecture, hardware requirements, estimated cost, performance, security considerations, complexity, and implementation recommendation.`,
        specialists,
        parallel: true,
      })
      setReport({
        idea,
        objective: result.objective,
        specialists: result.specialists,
        tasks: result.total_tasks,
        completed: result.completed_tasks,
        failed: result.failed_tasks,
        duration: result.duration_seconds,
        sources: result.sources,
        finalAnswer: result.final_answer || "",
        createdAt: result.created_at,
      })
    } catch (err) {
      setError(err.message || "Feasibility evaluation failed")
    } finally {
      setLoading(false)
    }
  }, [idea, specialists])

  const handleRun = useCallback(
    async (e) => {
      e.preventDefault()
      await executeEvaluation()
    },
    [executeEvaluation]
  )

  const activeSpecialistsList = specialists
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)

  return (
    <div className="page-stack feasibility-shell">
      <SectionHeader
        kicker={getSectionKicker("feasibility", "Architecture & Risk")}
        icon={<CheckReportIcon size={22} color="var(--success-text)" />}
        title="Technical Feasibility Evaluator"
        subtitle="Submit a project idea and the multi-agent research orchestrator will evaluate architecture, hardware, cost, performance, security, and complexity."
      />

      <div className="feasibility-layout">
        {/* Left Column: Form & Configuration */}
        <aside className="feasibility-layout__left">
          <Card variant="glass" className="feasibility-form-card">
            <form onSubmit={handleRun} className="feasibility-form">
              <div className="feasibility-field">
                <label htmlFor="feasibility-idea" className="feasibility-field__label">
                  Project idea / technology to evaluate
                </label>
                <textarea
                  id="feasibility-idea"
                  className="ui-input feasibility-idea__textarea"
                  rows={5}
                  value={idea}
                  onChange={(e) => setIdea(e.target.value)}
                  placeholder="e.g. Local coding agent mimicking my coding style, with web search, hosted on company GPU cluster"
                />
              </div>

              <div className="feasibility-field">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                  <label htmlFor="feasibility-specialists" className="feasibility-field__label" style={{ margin: 0 }}>
                    Specialist agents
                  </label>
                  <span style={{ fontSize: "11px", color: "var(--cyan, #38bdf8)", fontWeight: 600 }}>
                    {activeSpecialistsList.length} specialist(s) active
                  </span>
                </div>

                <input
                  id="feasibility-specialists"
                  type="text"
                  className="ui-input"
                  value={specialists}
                  onChange={(e) => setSpecialists(e.target.value)}
                  placeholder="developer_tools,ai_llm,agentic_ai"
                />

                <div className="feasibility-specialists-pills">
                  {AVAILABLE_SPECIALISTS.map((spec) => {
                    const isSelected = activeSpecialistsList
                      .map((s) => s.toLowerCase())
                      .includes(spec.id.toLowerCase())
                    return (
                      <button
                        key={spec.id}
                        type="button"
                        onClick={() => toggleSpecialist(spec.id)}
                        className={`feasibility-spec-pill ${isSelected ? "is-active" : ""}`}
                        title={spec.desc}
                      >
                        <span style={{ fontWeight: 700 }}>{isSelected ? "✓" : "+"}</span>
                        <span>{spec.label}</span>
                      </button>
                    )
                  })}
                </div>
                <p className="feasibility-field__hint">
                  Click badges to toggle specialists or type comma-separated agent IDs above.
                </p>
              </div>

              <div className="feasibility-form__actions">
                <Button
                  type="submit"
                  variant="primary"
                  disabled={loading || !idea.trim()}
                  loading={loading}
                  style={{ width: "100%", justifyContent: "center" }}
                >
                  {loading ? (
                    <span>Evaluating System Feasibility…</span>
                  ) : (
                    <>
                      <SparklesIcon size={15} />
                      <span>Run Feasibility Evaluation</span>
                    </>
                  )}
                </Button>
              </div>
            </form>
          </Card>

          {/* Quick Architecture Guide Card */}
          <div className="feasibility-sidebar-card">
            <h5 className="feasibility-sidebar-title">What this evaluation covers:</h5>
            <ul className="feasibility-sidebar-list">
              <li>
                <BlueprintIcon size={14} color="var(--cyan, #38bdf8)" />
                <span><strong>Architecture:</strong> End-to-end component flow & DAG orchestration</span>
              </li>
              <li>
                <BoltIcon size={14} color="#a855f7" />
                <span><strong>Hardware Sizing:</strong> GPU models, VRAM specs, vLLM / Ollama concurrency</span>
              </li>
              <li>
                <ShieldCheckIcon size={14} color="#10b981" />
                <span><strong>Security & Privacy:</strong> VPC boundary, token auth & data sovereignty</span>
              </li>
            </ul>
          </div>
        </aside>

        {/* Right Column: Output / Skeleton / Error / Empty State */}
        <main className="feasibility-layout__right">
          {loading ? (
            <Card variant="glass" className="feasibility-loading-card" aria-busy="true" aria-label="Running feasibility evaluation">
              <div className="feasibility-loading-banner">
                <div className="feasibility-loading-spinner" />
                <div>
                  <h4 style={{ margin: 0, fontSize: "14px", fontWeight: 600, color: "var(--cyan, #38bdf8)" }}>
                    Multi-Agent Orchestrator Running…
                  </h4>
                  <p style={{ margin: "2px 0 0", fontSize: "12px", color: "var(--text-faint)" }}>
                    Deploying {activeSpecialistsList.length} specialist agents in parallel to evaluate architecture, hardware sizing, and cost.
                  </p>
                </div>
              </div>
              <Skeleton variant="card" lines={8} />
            </Card>
          ) : error ? (
            <ErrorState
              title="Feasibility evaluation failed"
              message={error}
              onRetry={idea.trim() ? executeEvaluation : undefined}
            />
          ) : report ? (
            <Card variant="glass" className="feasibility-report-card">
              <div className="feasibility-report__head">
                <div style={{ flex: 1, minWidth: "240px" }}>
                  <h3 className="feasibility-report__title">{report.idea}</h3>
                  <p className="feasibility-report__sub">
                    {report.specialists} specialists • {report.completed}/{report.tasks} tasks completed
                  </p>
                </div>

                <div className="feasibility-report__actions-cluster">
                  <div className="feasibility-report__stats">
                    <Pill tone="success">{report.completed} done</Pill>
                    {report.failed > 0 && <Pill tone="danger">{report.failed} failed</Pill>}
                    <Pill tone="cyan">{report.duration?.toFixed(1) || 0}s</Pill>
                    <Pill tone="neutral">{report.sources} sources</Pill>
                  </div>

                  <ReportExportButtons
                    title={`Feasibility Report - ${report.idea}`}
                    filename={`${report.idea.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-feasibility-report`}
                    markdown={feasibilityMarkdown(report)}
                    compact
                  />
                </div>
              </div>

              <div className="feasibility-report__section">
                <h4 className="feasibility-report__label">Executive Feasibility Synthesis</h4>
                <div className="feasibility-report__body">
                  <FormattedMessage content={report.finalAnswer} hideActions={true} />
                </div>
              </div>

              <div className="feasibility-report__foot">
                <Button variant="secondary" size="sm" onClick={() => setReport(null)}>
                  <RefreshIcon size={14} />
                  <span>New Evaluation</span>
                </Button>
              </div>
            </Card>
          ) : (
            <div className="feasibility-empty-card">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div style={{
                  width: "36px",
                  height: "36px",
                  borderRadius: "10px",
                  background: "rgba(56, 189, 248, 0.12)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--cyan, #38bdf8)"
                }}>
                  <CheckReportIcon size={20} />
                </div>
                <div>
                  <h4 style={{ margin: 0, fontSize: "15px", fontWeight: 700, color: "var(--text)" }}>
                    Ready for Feasibility Evaluation
                  </h4>
                  <p style={{ margin: "2px 0 0", fontSize: "12px", color: "var(--text-faint)" }}>
                    Specify your technology concept and active specialists on the left to generate an executive technical assessment.
                  </p>
                </div>
              </div>

              <div className="feasibility-preview-grid">
                <div className="feasibility-preview-item">
                  <div className="feasibility-preview-item__icon">📊</div>
                  <h5 className="feasibility-preview-item__title">Multi-Tier Architecture</h5>
                  <p className="feasibility-preview-item__desc">
                    Interactive Mermaid diagrams displaying user IDE proxy, gateway routing, RAG context, and inference engines.
                  </p>
                </div>
                <div className="feasibility-preview-item">
                  <div className="feasibility-preview-item__icon">⚡</div>
                  <h5 className="feasibility-preview-item__title">Hardware & GPU Matrix</h5>
                  <p className="feasibility-preview-item__desc">
                    Detailed VRAM, model parameter quantization (FP16 / AWQ), and concurrency targets (RTX 4090, A100, H100).
                  </p>
                </div>
                <div className="feasibility-preview-item">
                  <div className="feasibility-preview-item__icon">🛡️</div>
                  <h5 className="feasibility-preview-item__title">Security & Sovereignty</h5>
                  <p className="feasibility-preview-item__desc">
                    VPC data protection, zero external telemetry, JWT session handling, and vector DB role-based isolation.
                  </p>
                </div>
                <div className="feasibility-preview-item">
                  <div className="feasibility-preview-item__icon">🚀</div>
                  <h5 className="feasibility-preview-item__title">Phased Roadmap</h5>
                  <p className="feasibility-preview-item__desc">
                    Milestone-by-milestone implementation plan from prototype to production deployment with instant PDF export.
                  </p>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
