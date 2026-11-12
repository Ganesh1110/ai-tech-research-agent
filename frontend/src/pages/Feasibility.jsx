import React, { useState, useCallback, useEffect } from "react"
import {
  CheckReportIcon,
  SparklesIcon,
  RefreshIcon,
} from "../components/common/Icons"
import { runOrchestrate } from "../services/api"
import { ReportExportButtons, feasibilityMarkdown } from "../components/common/ReportExportButtons"
import { getSectionKicker } from "../components/layout/navigation"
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

export function Feasibility({ initialIdea = "" }) {
  const [idea, setIdea] = useState(initialIdea)
  const [specialists, setSpecialists] = useState(DEFAULT_SPECIALISTS)
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (initialIdea) setIdea(initialIdea)
  }, [initialIdea])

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

  return (
    <div className="page-stack feasibility-shell">
      <SectionHeader
        kicker={getSectionKicker("feasibility", "Architecture & Risk")}
        icon={<CheckReportIcon size={22} color="var(--success-text)" />}
        title="Technical Feasibility Evaluator"
        subtitle="Submit a project idea and the multi-agent research orchestrator will evaluate architecture, hardware, cost, performance, security, and complexity."
      />

      <Card variant="glass" className="feasibility-form-card">
        <form onSubmit={handleRun} className="feasibility-form">
          <div className="feasibility-field">
            <label htmlFor="feasibility-idea" className="feasibility-field__label">
              Project idea / technology to evaluate
            </label>
            <input
              id="feasibility-idea"
              type="text"
              className="ui-input"
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              placeholder="e.g. Local MCP server for SQLite knowledge base, or Quantized LLM on Apple Silicon"
            />
          </div>

          <div className="feasibility-field">
            <label htmlFor="feasibility-specialists" className="feasibility-field__label">
              Specialist agents (comma-separated)
            </label>
            <input
              id="feasibility-specialists"
              type="text"
              className="ui-input"
              value={specialists}
              onChange={(e) => setSpecialists(e.target.value)}
              placeholder="developer_tools,ai_llm,general"
            />
            <p className="feasibility-field__hint">
              Valid: ai_llm, agentic_ai, react_native, developer_tools, open_source, general
            </p>
          </div>

          <div className="feasibility-form__actions">
            <Button
              type="submit"
              variant="primary"
              disabled={loading || !idea.trim()}
              loading={loading}
            >
              {loading ? (
                <span>Evaluating…</span>
              ) : (
                <>
                  <SparklesIcon size={14} />
                  <span>Run Feasibility Evaluation</span>
                </>
              )}
            </Button>
          </div>
        </form>
      </Card>

      {loading ? (
        <div className="page-stack" aria-busy="true" aria-label="Running feasibility evaluation">
          <Skeleton variant="card" lines={5} />
        </div>
      ) : error ? (
        <ErrorState
          title="Feasibility evaluation failed"
          message={error}
          onRetry={idea.trim() ? executeEvaluation : undefined}
        />
      ) : report ? (
        <Card variant="glass" className="feasibility-report-card">
          <div className="feasibility-report__head">
            <div>
              <h3 className="feasibility-report__title">{report.idea}</h3>
              <p className="feasibility-report__sub">
                {report.specialists} specialists • {report.completed}/{report.tasks} tasks completed
              </p>
            </div>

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

          <div className="feasibility-report__section">
            <h4 className="feasibility-report__label">Feasibility Report</h4>
            <div className="feasibility-report__body">{report.finalAnswer}</div>
          </div>

          <div className="feasibility-report__foot">
            <Button variant="secondary" size="sm" onClick={() => setReport(null)}>
              <RefreshIcon size={14} />
              <span>New Evaluation</span>
            </Button>
          </div>
        </Card>
      ) : (
        <EmptyState
          icon={<CheckReportIcon size={24} />}
          title="No feasibility report generated yet"
          description="Enter a project idea above and run an evaluation to synthesize architecture, cost, hardware, and risk recommendations."
        />
      )}
    </div>
  )
}
