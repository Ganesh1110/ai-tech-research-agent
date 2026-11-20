import React, { useState, useEffect, useMemo } from "react"
import {
  fetchIdeas,
  createIdea,
  validateIdea,
  promoteIdea,
  deleteIdea,
  exportIdeaToVault,
} from "../services/api"
import {
  LightbulbIcon,
  PlusIcon,
  CheckCircleIcon,
  AlertCircleIcon,
  RefreshIcon,
  TrendingUpIcon,
  SparklesIcon,
  FolderIcon,
  GraphIcon,
  TerminalIcon,
} from "../components/common/Icons"
import { Pagination } from "../components/common/Pagination"
import { getSectionKicker } from "../components/layout/navigation"
import {
  Button,
  Card,
  CheckpointPanel,
  EmptyState,
  ErrorState,
  KpiTile,
  Pill,
  SectionHeader,
  Skeleton,
  StatusDot,
  Tabs,
  useConfirm,
  useToast,
} from "../components/common/ui"

const STATUS_META = {
  draft: { label: "Draft", tone: "neutral", dot: "idle" },
  validating: { label: "Validating", tone: "warning", dot: "paused" },
  validated: { label: "Validated", tone: "success", dot: "active" },
  promoted: { label: "Promoted", tone: "violet", dot: "active" },
  pivoted: { label: "Pivoted", tone: "danger", dot: "error" },
}

const FILTER_STATUSES = [
  { id: "all", label: "All" },
  { id: "draft", label: "Draft" },
  { id: "validated", label: "Validated" },
  { id: "promoted", label: "Promoted" },
  { id: "pivoted", label: "Pivoted" },
]

function getValidationTier(score) {
  const n = Number(score) || 0
  if (n >= 75) return { label: "Strong Fit", tone: "success", valueClass: "score-badge__value--success" }
  if (n >= 55) return { label: "Promising", tone: "warning", valueClass: "score-badge__value--warning" }
  return { label: "Early Stage", tone: "neutral", valueClass: "" }
}

function getSubScoreMeta(score) {
  const n = Number(score) || 0
  if (n >= 75) return { label: "Strong", progressClass: "ui-progress--success" }
  if (n >= 50) return { label: "Moderate", progressClass: "ui-progress--warning" }
  return { label: "Early", progressClass: "ui-progress--danger" }
}

export default function IdeaVault({ onNavigate }) {
  const toast = useToast()
  const confirmDialog = useConfirm()

  const [ideas, setIdeas] = useState([])
  const [totalIdeas, setTotalIdeas] = useState(0)
  const [loading, setLoading] = useState(true)
  const [statsLoaded, setStatsLoaded] = useState(false)
  const [error, setError] = useState(null)
  const [filterStatus, setFilterStatus] = useState("all")
  const [expandedIdeaId, setExpandedIdeaId] = useState(null)
  const [validatingId, setValidatingId] = useState(null)
  const [promotingId, setPromotingId] = useState(null)
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [page, setPage] = useState(1)
  const PAGE_SIZE = 10
  const [ideaStats, setIdeaStats] = useState({
    all: 0,
    draft: 0,
    validated: 0,
    promoted: 0,
    pivoted: 0,
    avg_score: 0,
  })

  // Form state
  const [formTitle, setFormTitle] = useState("")
  const [formProblem, setFormProblem] = useState("")
  const [formSolution, setFormSolution] = useState("")
  const [formAudience, setFormAudience] = useState("")
  const [formMonetization, setFormMonetization] = useState("")
  const [formTags, setFormTags] = useState("")
  const [submitting, setSubmitting] = useState(false)

  const handleFilterStatusChange = (st) => {
    setFilterStatus(st)
    setPage(1)
  }

  useEffect(() => {
    loadIdeas()
  }, [filterStatus, page])

  async function loadIdeas(targetPage = page, targetFilter = filterStatus) {
    setLoading(true)
    setError(null)
    try {
      const data = await fetchIdeas(targetFilter === "all" ? "" : targetFilter, PAGE_SIZE, (targetPage - 1) * PAGE_SIZE)
      setIdeas(data.ideas || [])
      setTotalIdeas(data.total || 0)
      if (data.stats) {
        setIdeaStats(data.stats)
      }
      setStatsLoaded(true)
    } catch (err) {
      setStatsLoaded(false)
      setError(err)
    } finally {
      setLoading(false)
    }
  }

  async function handleCreate(e) {
    e.preventDefault()
    if (!formTitle.trim()) return

    setSubmitting(true)
    try {
      const tagsArray = formTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)

      const payload = {
        title: formTitle.trim(),
        problem_statement: formProblem.trim(),
        proposed_solution: formSolution.trim(),
        target_audience: formAudience.trim(),
        monetization_hypothesis: formMonetization.trim(),
        tags: tagsArray,
      }

      await createIdea(payload)
      setFormTitle("")
      setFormProblem("")
      setFormSolution("")
      setFormAudience("")
      setFormMonetization("")
      setFormTags("")
      setShowCreateForm(false)
      setPage(1)
      await loadIdeas(1, filterStatus)
      toast.success("Idea saved to Idea Vault.")
    } catch (err) {
      toast.error(`Failed to save idea: ${err.message || "Request failed"}`)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleValidate(id) {
    setValidatingId(id)
    try {
      const updated = await validateIdea(id)
      setIdeas(ideas.map((item) => (item.id === id ? updated : item)))
      setExpandedIdeaId(id)
      loadIdeas(page, filterStatus)
      toast.success("Validation completed.")
    } catch (err) {
      toast.error(`Validation failed: ${err.message || "Request failed"}`)
    } finally {
      setValidatingId(null)
    }
  }

  async function handlePromote(id) {
    setPromotingId(id)
    try {
      await promoteIdea(id)
      setIdeas(
        ideas.map((item) => (item.id === id ? { ...item, status: "promoted" } : item))
      )
      loadIdeas(page, filterStatus)
      toast.success("Idea promoted to Startup Opportunity.", {
        action: onNavigate
          ? { label: "Open Studio →", onClick: () => onNavigate("startup-studio") }
          : undefined,
      })
    } catch (err) {
      toast.error(`Promotion failed: ${err.message || "Request failed"}`)
    } finally {
      setPromotingId(null)
    }
  }

  async function handleDelete(id) {
    const ok = await confirmDialog({
      title: "Delete idea",
      description: "Are you sure you want to delete this idea? This action cannot be undone.",
      confirmLabel: "Delete idea",
      cancelLabel: "Keep idea",
      variant: "danger",
    })
    if (!ok) return
    try {
      await deleteIdea(id)
      const targetPage = ideas.length === 1 && page > 1 ? page - 1 : page
      setPage(targetPage)
      await loadIdeas(targetPage, filterStatus)
      toast.info("Idea removed from Idea Vault.")
    } catch (err) {
      toast.error(`Failed to delete idea: ${err.message || "Request failed"}`)
    }
  }

  const filteredIdeas = ideas

  // KPI Calculations
  const kpiUnknown = Boolean(error) || !statsLoaded
  const totalCount = ideaStats.all || totalIdeas
  const validatedCount = ideaStats.validated || 0
  const promotedCount = ideaStats.promoted || 0
  const avgScore = ideaStats.avg_score || 0
  const avgTier = getValidationTier(avgScore)
  const hasAvgScore = !kpiUnknown && avgScore > 0

  const statusTabs = useMemo(
    () =>
      FILTER_STATUSES.map((st) => {
        const countLabel =
          loading || error || !statsLoaded
            ? "—"
            : ideaStats[st.id] ?? (st.id === "all" ? totalIdeas : 0)
        return {
          id: st.id,
          label: `${st.label} (${countLabel})`,
        }
      }),
    [ideaStats, totalIdeas, loading, error, statsLoaded]
  )

  return (
    <div className="page-stack">
      <SectionHeader
        as="h1"
        kicker={getSectionKicker("idea_vault", "Idea Validation")}
        title="Founder Idea Vault"
        subtitle="Capture brainstormed concepts, run rigorous multi-dimensional AI validation, and match ideas with real-world consumer pain points."
        icon={<LightbulbIcon size={20} />}
        actions={
          <div className="signal-card__actions">
            <Button variant="secondary" pill loading={loading} onClick={() => loadIdeas()}>
              <RefreshIcon size={14} />
              Refresh
            </Button>
            <Button
              variant="primary"
              pill
              onClick={() => setShowCreateForm((v) => !v)}
              aria-expanded={showCreateForm}
            >
              <PlusIcon size={14} />
              New Idea
            </Button>
          </div>
        }
      />

      {/* KPI Cards */}
      <div className="kpi-grid">
        <KpiTile
          label="Total Ideas"
          value={kpiUnknown ? "—" : totalCount}
          note={error ? "Unavailable" : "Across all statuses"}
          accent="violet"
          loading={loading && !error && !statsLoaded}
        />
        <KpiTile
          label="Validated"
          value={kpiUnknown ? "—" : validatedCount}
          note={error ? "Unavailable" : "Passed viability review"}
          accent="cyan"
          badge={!kpiUnknown && validatedCount > 0 ? <Pill tone="success">Ready</Pill> : null}
          loading={loading && !error && !statsLoaded}
        />
        <KpiTile
          label="Promoted to Studio"
          value={kpiUnknown ? "—" : promotedCount}
          note={error ? "Unavailable" : "Active startup opportunities"}
          accent="indigo"
          loading={loading && !error && !statsLoaded}
        />
        <KpiTile
          label="Avg Validation Score"
          value={hasAvgScore ? `${avgScore}%` : "—"}
          note={error ? "Unavailable" : hasAvgScore ? `${avgTier.label} overall` : "No validated scores yet"}
          accent="magenta"
          badge={hasAvgScore ? <Pill tone={avgTier.tone}>{avgTier.label}</Pill> : null}
          loading={loading && !error && !statsLoaded}
        />
      </div>

      {/* Create Idea Form */}
      {showCreateForm && (
        <Card as="form" variant="solid" className="ui-form-card" onSubmit={handleCreate}>
          <div className="ui-form-head">
            <h2 className="ui-form-title">Log a New Brainstorm Idea</h2>
            <Pill tone="violet">Structured Idea Capture</Pill>
          </div>

          <div className="ui-field">
            <label className="ui-label" htmlFor="idea-title-input">
              Idea Title *
            </label>
            <input
              id="idea-title-input"
              className="ui-input"
              type="text"
              required
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="e.g. AI-Powered Meeting Action Item Dispatcher for Dev Teams"
            />
          </div>

          <div className="ui-form-grid ui-form-grid--2">
            <div className="ui-field">
              <label className="ui-label" htmlFor="idea-problem-input">
                Problem Statement (What pain does this cure?)
              </label>
              <textarea
                id="idea-problem-input"
                className="ui-textarea"
                rows={3}
                value={formProblem}
                onChange={(e) => setFormProblem(e.target.value)}
                placeholder="Engineers spend 40 mins after standups writing Jira tickets manually..."
              />
            </div>

            <div className="ui-field">
              <label className="ui-label" htmlFor="idea-solution-input">
                Proposed Solution (How does it work?)
              </label>
              <textarea
                id="idea-solution-input"
                className="ui-textarea"
                rows={3}
                value={formSolution}
                onChange={(e) => setFormSolution(e.target.value)}
                placeholder="A lightweight bot that listens to meeting audio, extracts code action items, and drafts PRs..."
              />
            </div>
          </div>

          <div className="ui-form-grid ui-form-grid--3">
            <div className="ui-field">
              <label className="ui-label" htmlFor="idea-audience-input">
                Target Audience
              </label>
              <input
                id="idea-audience-input"
                className="ui-input"
                type="text"
                value={formAudience}
                onChange={(e) => setFormAudience(e.target.value)}
                placeholder="e.g. Remote engineering leads, Seed startups"
              />
            </div>

            <div className="ui-field">
              <label className="ui-label" htmlFor="idea-monetization-input">
                Monetization Hypothesis
              </label>
              <input
                id="idea-monetization-input"
                className="ui-input"
                type="text"
                value={formMonetization}
                onChange={(e) => setFormMonetization(e.target.value)}
                placeholder="e.g. $15/seat/month B2B SaaS"
              />
            </div>

            <div className="ui-field">
              <label className="ui-label" htmlFor="idea-tags-input">
                Tags (comma-separated)
              </label>
              <input
                id="idea-tags-input"
                className="ui-input"
                type="text"
                value={formTags}
                onChange={(e) => setFormTags(e.target.value)}
                placeholder="e.g. AI Agents, DevTools, Productivity"
              />
            </div>
          </div>

          <div className="ui-form-actions">
            <Button variant="ghost" onClick={() => setShowCreateForm(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              {submitting ? "Saving..." : "Save to Vault"}
            </Button>
          </div>
        </Card>
      )}

      {/* Filter Tabs */}
      <Tabs
        idPrefix="idea-status"
        ariaLabel="Filter ideas by workflow status"
        tabs={statusTabs}
        value={filterStatus}
        onChange={handleFilterStatusChange}
      />

      {/* Ideas Feed */}
      <div
        id={`idea-status-panel-${filterStatus}`}
        role="tabpanel"
        aria-labelledby={`idea-status-tab-${filterStatus}`}
      >
        {error ? (
          <ErrorState
            title="Could not load Idea Vault"
            message={error}
            onRetry={() => loadIdeas()}
          />
        ) : loading ? (
          <div className="signal-list" aria-busy="true" aria-label="Loading founder ideas">
            <Skeleton variant="card" lines={4} />
            <Skeleton variant="card" lines={4} />
            <Skeleton variant="card" lines={3} />
          </div>
        ) : filteredIdeas.length === 0 ? (
          <EmptyState
            icon={<LightbulbIcon size={28} />}
            title="No ideas in this category"
            description="Capture a new brainstorm concept or convert a high-pain complaint from Global Problem Radar."
            action={
              <Button variant="primary" pill onClick={() => setShowCreateForm(true)}>
                <PlusIcon size={14} />
                Create First Idea
              </Button>
            }
          />
        ) : (
          <div className="signal-list">
            {filteredIdeas.map((idea) => {
              const isExpanded = expandedIdeaId === idea.id
              const isValidating = validatingId === idea.id
              const isPromoting = promotingId === idea.id
              const feedback = idea.validation_feedback || {}
              const matchedProblems = feedback.supporting_global_problems || []
              const statusMeta = STATUS_META[idea.status] || STATUS_META.draft
              const valTier = getValidationTier(idea.validation_score)

              const checkpointConfig =
                idea.status === "validated"
                  ? {
                      title: "Promote validated idea to Startup Studio?",
                      description: "Review AI scores and risk signals before launching market opportunity synthesis.",
                      statusLabel: "Ready for Promotion",
                      statusTone: "warning",
                      primaryAction: {
                        label: isPromoting ? "Promoting..." : "Promote to Studio",
                        onClick: () => handlePromote(idea.id),
                        loading: isPromoting,
                      },
                      secondaryAction: {
                        label: isValidating ? "Validating..." : "Re-validate",
                        onClick: () => handleValidate(idea.id),
                        loading: isValidating,
                      },
                      dangerAction: {
                        label: "Delete",
                        onClick: () => handleDelete(idea.id),
                      },
                    }
                  : idea.status === "promoted"
                  ? {
                      title: "Promoted to Startup Studio",
                      description: "This concept is active in Startup Studio. Re-run validation if assumptions change.",
                      statusLabel: "Promoted",
                      statusTone: "violet",
                      primaryAction: onNavigate
                        ? { label: "Open Studio →", onClick: () => onNavigate("startup-studio") }
                        : undefined,
                      secondaryAction: {
                        label: isValidating ? "Validating..." : "Re-validate",
                        onClick: () => handleValidate(idea.id),
                        loading: isValidating,
                      },
                      dangerAction: {
                        label: "Delete",
                        onClick: () => handleDelete(idea.id),
                      },
                    }
                  : {
                      title: "Run multi-dimensional AI validation?",
                      description: "Evaluates demand urgency, technical feasibility, market moat, and founder synergy.",
                      statusLabel: `${statusMeta.label} Check`,
                      statusTone: statusMeta.tone,
                      primaryAction: {
                        label: isValidating ? "Validating..." : "Validate with AI",
                        onClick: () => handleValidate(idea.id),
                        loading: isValidating,
                      },
                      secondaryAction: {
                        label: isExpanded ? "Hide Report" : "View Report",
                        onClick: () => setExpandedIdeaId(isExpanded ? null : idea.id),
                      },
                      dangerAction: {
                        label: "Delete",
                        onClick: () => handleDelete(idea.id),
                      },
                    }

              return (
                <Card
                  key={idea.id}
                  variant="glass"
                  className={`signal-card ${isExpanded ? "signal-card--expanded" : ""}`.trim()}
                >
                  {/* Idea Card Header */}
                  <div className="signal-card__head">
                    <div className="signal-card__main">
                      <div className="signal-card__badges">
                        <Pill tone={statusMeta.tone}>
                          <StatusDot status={statusMeta.dot} />
                          {statusMeta.label}
                        </Pill>

                        {idea.validation_score > 0 && (
                          <Pill tone={valTier.tone}>
                            <TrendingUpIcon size={12} />
                            {idea.validation_score}% Validation · {valTier.label}
                          </Pill>
                        )}

                        {(idea.tags || []).map((t, idx) => (
                          <Pill key={idx} tone="neutral">
                            #{t}
                          </Pill>
                        ))}
                      </div>

                      <h2 className="signal-card__title">{idea.title}</h2>

                      {idea.problem_statement && (
                        <p className="signal-card__desc">
                          <strong>Problem: </strong>
                          {idea.problem_statement}
                        </p>
                      )}

                      {idea.proposed_solution && (
                        <p className="signal-card__desc">
                          <strong>Solution: </strong>
                          {idea.proposed_solution}
                        </p>
                      )}
                    </div>

                    {idea.validation_score > 0 && (
                      <div className="score-badge">
                        <span className="score-badge__label">Validation</span>
                        <span className={`score-badge__value ${valTier.valueClass}`}>
                          {idea.validation_score}%
                        </span>
                        <Pill tone={valTier.tone}>{valTier.label}</Pill>
                      </div>
                    )}
                  </div>

                  {(idea.target_audience || idea.monetization_hypothesis) && (
                    <div className="signal-card__meta-grid">
                      {idea.target_audience && (
                        <div>
                          <strong>Target Audience: </strong>
                          <span>{idea.target_audience}</span>
                        </div>
                      )}
                      {idea.monetization_hypothesis && (
                        <div>
                          <strong>Monetization: </strong>
                          <span>{idea.monetization_hypothesis}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Footer toggle for report + Human-in-the-loop Checkpoint */}
                  <div className="signal-card__footer">
                    <div className="signal-card__tags" style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                      <button
                        type="button"
                        className="obsidian-btn obsidian-btn--subtle"
                        onClick={async () => {
                          try {
                            const res = await exportIdeaToVault(idea.id)
                            toast.success(`Saved "${idea.title}" to Knowledge Vault`)
                          } catch (err) {
                            toast.error("Failed to export idea: " + (err.message || err))
                          }
                        }}
                        title="Export this startup idea to Knowledge Vault as an Obsidian markdown note"
                      >
                        <FolderIcon size={12} />
                        <span>Save to Vault</span>
                      </button>

                      <button
                        type="button"
                        className="obsidian-btn obsidian-btn--subtle"
                        onClick={() => {
                          window.dispatchEvent(
                            new CustomEvent("ag-navigate-tab", {
                              detail: { tab: "graph", title: "Graph Explorer" },
                            })
                          )
                        }}
                        title="View this idea and its connected nodes in Graph Explorer"
                      >
                        <GraphIcon size={12} />
                        <span>View in Graph</span>
                      </button>

                      <button
                        type="button"
                        className="obsidian-btn obsidian-btn--subtle"
                        onClick={() => {
                          window.dispatchEvent(
                            new CustomEvent("ag-navigate-tab", {
                              detail: {
                                tab: "brainstorming",
                                title: "Agent Command Center",
                              },
                            })
                          )
                        }}
                        title="Research market feasibility with Deep Agent"
                      >
                        <TerminalIcon size={12} />
                        <span>Deep Research</span>
                      </button>

                      <Button
                        variant="ghost"
                        size="sm"
                        aria-expanded={isExpanded}
                        onClick={() => setExpandedIdeaId(isExpanded ? null : idea.id)}
                      >
                        {isExpanded ? "Hide Validation Report ▲" : "View Validation Report ▼"}
                      </Button>
                    </div>
                  </div>

                  <CheckpointPanel
                    kicker="Human Checkpoint"
                    title={checkpointConfig.title}
                    description={checkpointConfig.description}
                    statusLabel={checkpointConfig.statusLabel}
                    statusTone={checkpointConfig.statusTone}
                    primaryAction={checkpointConfig.primaryAction}
                    secondaryAction={checkpointConfig.secondaryAction}
                    dangerAction={checkpointConfig.dangerAction}
                  />

                  {/* Validation Report Details (Accordion) */}
                  {isExpanded && (
                    <div className="validation-panel">
                      <div className="validation-panel__head">
                        <span className="validation-panel__title">
                          <SparklesIcon size={15} />
                          AI Validation Breakdown
                        </span>
                        {idea.validation_score > 0 && (
                          <Pill tone={valTier.tone}>
                            Composite: {idea.validation_score}% · {valTier.label}
                          </Pill>
                        )}
                      </div>

                      <div className="score-meter-grid score-meter-grid--4">
                        {[
                          { label: "Demand Urgency", val: feedback.demand_score || 0 },
                          { label: "Feasibility", val: feedback.technical_feasibility || 0 },
                          { label: "Market Moat", val: feedback.market_competition || 0 },
                          { label: "Founder Synergy", val: feedback.founder_fit || 0 },
                        ].map((metric) => {
                          const meta = getSubScoreMeta(metric.val)
                          return (
                            <div key={metric.label} className="score-meter">
                              <div className="score-meter__top">
                                <span className="score-meter__label">{metric.label}</span>
                                <span className="score-meter__val">
                                  {metric.val}% · {meta.label}
                                </span>
                              </div>
                              <progress
                                className={`ui-progress ${meta.progressClass}`}
                                max={100}
                                value={Number(metric.val) || 0}
                                aria-label={`${metric.label} ${metric.val} percent (${meta.label})`}
                              />
                            </div>
                          )
                        })}
                      </div>

                      {feedback.verdict && (
                        <blockquote className="signal-quote">
                          <strong>AI Validation Verdict: </strong>
                          {feedback.verdict}
                        </blockquote>
                      )}

                      {feedback.demand_analysis && (
                        <div className="validation-box">
                          <div className="validation-box__label">Demand Rationale</div>
                          <div>{feedback.demand_analysis}</div>
                        </div>
                      )}

                      {(feedback.strengths?.length > 0 || feedback.critical_risks?.length > 0) && (
                        <div className="validation-grid">
                          {feedback.strengths && feedback.strengths.length > 0 && (
                            <div className="validation-box">
                              <div className="validation-list__heading validation-list__heading--success">
                                <CheckCircleIcon size={14} /> Core Advantages
                              </div>
                              <ul className="validation-list">
                                {feedback.strengths.map((s, idx) => (
                                  <li key={idx}>{s}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {feedback.critical_risks && feedback.critical_risks.length > 0 && (
                            <div className="validation-box">
                              <div className="validation-list__heading validation-list__heading--warning">
                                <AlertCircleIcon size={14} /> Critical Risks
                              </div>
                              <ul className="validation-list">
                                {feedback.critical_risks.map((r, idx) => (
                                  <li key={idx}>{r}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      )}

                      {feedback.mvp_action_plan && feedback.mvp_action_plan.length > 0 && (
                        <div className="validation-box">
                          <div className="validation-box__label">Recommended MVP Validation Roadmap</div>
                          <div className="roadmap-steps">
                            {feedback.mvp_action_plan.map((step, idx) => (
                              <div key={idx} className="roadmap-step">
                                <span className="roadmap-step__num">{idx + 1}.</span>
                                <span>{step}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {matchedProblems.length > 0 && (
                        <div className="validation-box">
                          <div className="validation-panel__head">
                            <span className="validation-box__label">
                              Supporting Global Complaint{matchedProblems.length === 1 ? "" : "s"} ({matchedProblems.length})
                            </span>
                            <Pill tone="violet">Matched from Problem Radar</Pill>
                          </div>
                          <div className="roadmap-steps">
                            {matchedProblems.map((p, idx) => (
                              <div key={idx} className="matched-problem-item">
                                <div className="matched-problem-item__head">
                                  <span>{p.title}</span>
                                  <Pill tone="warning">Pain {p.composite_pain_score}%</Pill>
                                </div>
                                <p className="signal-card__desc">{p.description}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </Card>
              )
            })}

            {totalIdeas > PAGE_SIZE && (
              <Pagination
                total={totalIdeas}
                page={page}
                pageSize={PAGE_SIZE}
                onPageChange={setPage}
              />
            )}
          </div>
        )}
      </div>
    </div>
  )
}
