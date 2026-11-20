import React, { useState, useEffect, useCallback } from "react"
import {
  RocketIcon,
  RefreshIcon,
  SearchIcon,
  ChatIcon,
  BlueprintIcon,
  GraphIcon,
  TerminalIcon,
} from "../components/common/Icons"
import {
  getStartupOpportunities,
  scanStartupOpportunities,
  updateOpportunityStatus,
  createProductBlueprint,
  submitOpportunityFeedback,
} from "../services/api"
import { Pagination } from "../components/common/Pagination"
import { FeedbackButtons } from "../components/common/FeedbackButtons"
import { MvpMilestoneTracker } from "./MvpMilestoneTracker"
import { getSectionKicker } from "../components/layout/navigation"
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  KpiTile,
  Pill,
  SectionHeader,
  Skeleton,
  StatusDot,
  useToast,
} from "../components/common/ui"

function getScoreTier(score) {
  const n = Number(score) || 0
  if (n >= 80) return { label: "Strong", tone: "success", valueClass: "score-badge__value--success", progressClass: "ui-progress--success" }
  if (n >= 70) return { label: "Promising", tone: "warning", valueClass: "score-badge__value--warning", progressClass: "ui-progress--warning" }
  return { label: "Moderate", tone: "neutral", valueClass: "", progressClass: "ui-progress--indigo" }
}

const STATUS_DOT = {
  discovered: "idle",
  watchlist: "active",
  evaluating: "paused",
  building: "active",
  archived: "idle",
}

export function StartupStudio({ onNavigateToBrainstorm, onNavigateToProductLab }) {
  const toast = useToast()

  const [opportunities, setOpportunities] = useState([])
  const [totalOpportunities, setTotalOpportunities] = useState(0)
  const [watchlistTotal, setWatchlistTotal] = useState(0)
  const [buildingTotal, setBuildingTotal] = useState(0)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)
  const [isScanning, setIsScanning] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [minScore, setMinScore] = useState(0)
  const [feedbackBusyId, setFeedbackBusyId] = useState(null)
  const [blueprintBusyId, setBlueprintBusyId] = useState(null)
  const [page, setPage] = useState(1)
  const PAGE_SIZE = 10

  const handleStatusFilterChange = (val) => {
    setStatusFilter(val)
    setPage(1)
  }

  const handleMinScoreChange = (val) => {
    setMinScore(val)
    setPage(1)
  }

  const handleClearFilters = () => {
    setSearchQuery("")
    setStatusFilter("all")
    setMinScore(0)
    setPage(1)
  }

  const loadOpportunities = useCallback(async (targetPage = page) => {
    setIsLoading(true)
    setError(null)
    try {
      const scoreFilter = minScore > 0 ? minScore : null
      const [res, wlRes, bldRes] = await Promise.all([
        getStartupOpportunities({
          status: statusFilter === "all" ? null : statusFilter,
          min_score: scoreFilter,
          limit: PAGE_SIZE,
          offset: (targetPage - 1) * PAGE_SIZE,
        }),
        getStartupOpportunities({
          status: "watchlist",
          min_score: scoreFilter,
          limit: 1,
          offset: 0,
        }).catch(() => null),
        getStartupOpportunities({
          status: "building",
          min_score: scoreFilter,
          limit: 1,
          offset: 0,
        }).catch(() => null),
      ])
      if (res && res.items) {
        setOpportunities(res.items)
        setTotalOpportunities(res.total || 0)
      } else {
        setOpportunities([])
        setTotalOpportunities(0)
      }
      if (wlRes && typeof wlRes.total === "number") {
        setWatchlistTotal(wlRes.total)
      } else {
        setWatchlistTotal(0)
      }
      if (bldRes && typeof bldRes.total === "number") {
        setBuildingTotal(bldRes.total)
      } else {
        setBuildingTotal(0)
      }
      setHasLoaded(true)
    } catch (err) {
      setHasLoaded(false)
      setError(err)
    } finally {
      setIsLoading(false)
    }
  }, [statusFilter, minScore, page])

  useEffect(() => {
    loadOpportunities()
  }, [loadOpportunities])

  const handleScanNow = async () => {
    setIsScanning(true)
    try {
      const res = await scanStartupOpportunities(8, 60)
      const count = res?.total || res?.items?.length || 0
      toast.success(`Scan complete: identified ${count} ${count === 1 ? "opportunity" : "opportunities"}.`)
      setPage(1)
      await loadOpportunities(1)
    } catch (err) {
      toast.error(`Scan failed: ${err.message || "Request failed"}`)
    } finally {
      setIsScanning(false)
    }
  }

  const handleStatusChange = async (oppId, newStatus) => {
    const prevOpp = opportunities.find((o) => o.id === oppId)
    try {
      await updateOpportunityStatus(oppId, newStatus)
      setOpportunities((prev) =>
        prev.map((o) => (o.id === oppId ? { ...o, status: newStatus } : o))
      )
      if (prevOpp && prevOpp.status !== newStatus) {
        if (prevOpp.status === "watchlist") setWatchlistTotal((c) => Math.max(0, c - 1))
        if (newStatus === "watchlist") setWatchlistTotal((c) => c + 1)
        if (prevOpp.status === "building") setBuildingTotal((c) => Math.max(0, c - 1))
        if (newStatus === "building") setBuildingTotal((c) => c + 1)
      }
      toast.success(`Status updated to ${newStatus}.`)
    } catch (err) {
      toast.error(`Failed to update status: ${err.message || "Request failed"}`)
    }
  }

  const handleFeedback = async (opp, vote) => {
    setFeedbackBusyId(opp.id)
    try {
      const result = await submitOpportunityFeedback(opp.id, vote)
      setOpportunities((items) => items.map((item) => item.id === opp.id
        ? { ...item, feedback_vote: result.vote, overall_score: result.score }
        : item))
      toast.success(
        result.feedback_count >= 5
          ? "Feedback saved. Adaptive scoring active."
          : `Feedback saved (${result.feedback_count}/5 ratings collected).`
      )
    } catch (err) {
      toast.error(`Could not save feedback: ${err.message || "Request failed"}`)
    } finally {
      setFeedbackBusyId(null)
    }
  }

  const handleConvertToBlueprint = async (opp) => {
    setBlueprintBusyId(opp.id)
    try {
      await createProductBlueprint({
        opportunity_id: opp.id,
        name: opp.title,
        tagline: opp.tagline,
        architecture_summary: `MVP architecture designed for ${opp.title}. Solves: ${opp.problem_statement}`,
        tech_stack: {
          frontend: "React + Vite + Plain CSS",
          backend: "FastAPI + Pydantic v2",
          ai_engine: opp.technologies?.[0] || "Ollama / local LLM",
          database: "PostgreSQL / SQLite",
        },
        mvp_roadmap: opp.mvp_features?.length
          ? opp.mvp_features
          : ["1. Core engine", "2. API", "3. Dashboard UI"],
      })
      toast.success("MVP blueprint created in Product Lab.")
      if (onNavigateToProductLab) {
        onNavigateToProductLab()
      }
    } catch (err) {
      toast.error(`Could not create blueprint: ${err.message || "Request failed"}`)
    } finally {
      setBlueprintBusyId(null)
    }
  }

  const filteredOpportunities = opportunities.filter((opp) => {
    if (!searchQuery) return true
    const q = searchQuery.toLowerCase()
    return (
      (opp.title || "").toLowerCase().includes(q) ||
      (opp.problem_statement || "").toLowerCase().includes(q) ||
      (opp.proposed_solution || "").toLowerCase().includes(q) ||
      (opp.business_model || "").toLowerCase().includes(q)
    )
  })

  // Metric stats
  const kpiUnknown = Boolean(error) || !hasLoaded
  const pageCount = opportunities.length
  const totalCount = totalOpportunities || pageCount
  const hasFilters = Boolean(searchQuery.trim() || statusFilter !== "all" || minScore > 0)
  const avgScore = pageCount > 0
    ? Math.round(opportunities.reduce((acc, o) => acc + (o.overall_score || 0), 0) / pageCount)
    : 0
  const avgTier = getScoreTier(avgScore)
  const hasAvgScore = !kpiUnknown && pageCount > 0

  return (
    <div className="page-stack">
      <SectionHeader
        as="h1"
        kicker={getSectionKicker("startup_studio", "Opportunity Synthesis")}
        title="Startup Opportunity Intelligence"
        subtitle="Autonomous discovery-to-startup pipeline: turning research breakthroughs into validated business concepts."
        icon={<RocketIcon size={20} />}
        actions={
          <Button
            variant="primary"
            pill
            loading={isScanning}
            onClick={handleScanNow}
          >
            <RefreshIcon size={14} spinning={isScanning} />
            {isScanning ? "Scanning Tech Signals..." : "Scan Tech for Opportunities"}
          </Button>
        }
      />

      {/* Metric Cards */}
      <div className="kpi-grid">
        <KpiTile
          label="Total Opportunities"
          value={kpiUnknown ? "—" : totalCount}
          note={error ? "Unavailable" : "Across active filters"}
          accent="violet"
          loading={isLoading && !error && !hasLoaded}
        />
        <KpiTile
          label="On Watchlist"
          value={kpiUnknown ? "—" : watchlistTotal}
          note={error ? "Unavailable" : "Saved across workspace"}
          accent="cyan"
          badge={!kpiUnknown && watchlistTotal > 0 ? <Pill tone="cyan">Tracking</Pill> : null}
          loading={isLoading && !error && !hasLoaded}
        />
        <KpiTile
          label="In Active MVP Build"
          value={kpiUnknown ? "—" : buildingTotal}
          note={error ? "Unavailable" : "Building across workspace"}
          accent="indigo"
          badge={!kpiUnknown && buildingTotal > 0 ? <Pill tone="success">Active</Pill> : null}
          loading={isLoading && !error && !hasLoaded}
        />
        <KpiTile
          label="Avg Opportunity Score"
          value={hasAvgScore ? `${avgScore}/100` : "—"}
          note={error ? "Unavailable" : hasAvgScore ? `${avgTier.label} (${pageCount} on page)` : "No scored items"}
          accent="magenta"
          badge={hasAvgScore ? <Pill tone={avgTier.tone}>{avgTier.label}</Pill> : null}
          loading={isLoading && !error && !hasLoaded}
        />
      </div>

      {/* Search and Filters */}
      <Card variant="glass" compact className="studio-filter-bar">
        <div className="studio-search-wrap">
          <SearchIcon size={16} color="var(--text-dim)" aria-hidden="true" />
          <input
            type="text"
            className="studio-search-input"
            aria-label="Search startup opportunities"
            placeholder="Search opportunities"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="studio-filter-controls">
          <div className="studio-filter-control">
            <label className="ui-label" htmlFor="studio-status-filter">
              Status
            </label>
            <select
              id="studio-status-filter"
              className="ui-select ui-select--compact"
              value={statusFilter}
              onChange={(e) => handleStatusFilterChange(e.target.value)}
            >
              <option value="all">All Statuses</option>
              <option value="discovered">Discovered</option>
              <option value="watchlist">Watchlist</option>
              <option value="evaluating">Evaluating</option>
              <option value="building">Building MVP</option>
              <option value="archived">Archived</option>
            </select>
          </div>

          <div className="studio-filter-control">
            <label className="ui-label" htmlFor="studio-min-score">
              Min Score
            </label>
            <input
              id="studio-min-score"
              className="ui-range"
              type="range"
              min="0"
              max="95"
              step="5"
              value={minScore}
              onChange={(e) => handleMinScoreChange(Number(e.target.value))}
            />
            <span className="studio-range-val">{minScore}</span>
          </div>
        </div>
      </Card>

      {/* Main Content: Error -> Loading -> Empty -> Populated */}
      {error ? (
        <ErrorState
          title="Could not load Startup Studio"
          message={error}
          onRetry={() => loadOpportunities()}
        />
      ) : isLoading ? (
        <div className="signal-list" aria-busy="true" aria-label="Loading startup opportunities">
          <Skeleton variant="card" lines={5} />
          <Skeleton variant="card" lines={5} />
          <Skeleton variant="card" lines={4} />
        </div>
      ) : filteredOpportunities.length === 0 ? (
        <EmptyState
          icon={<RocketIcon size={28} />}
          title={hasFilters ? "No opportunities match your filters" : "No opportunities yet"}
          description={
            hasFilters
              ? "Try broadening your search, lowering the minimum score, or clearing active filters."
              : "Click Scan Tech for Opportunities to analyze recent research items and generate high-potential business concepts."
          }
          action={
            <div className="studio-card__cta-group">
              {hasFilters && (
                <Button variant="secondary" pill onClick={handleClearFilters}>
                  Clear filters
                </Button>
              )}
              <Button variant="primary" pill loading={isScanning} onClick={handleScanNow}>
                <RefreshIcon size={14} spinning={isScanning} />
                Scan Discoveries Now
              </Button>
            </div>
          }
        />
      ) : (
        <>
          <div className="studio-grid">
            {filteredOpportunities.map((opp) => {
              const tier = getScoreTier(opp.overall_score)
              const axes = [
                { label: "Technical Feasibility", value: opp.technical_feasibility || 0, barClass: "ui-progress--cyan" },
                { label: "Market Opportunity", value: opp.market_opportunity || 0, barClass: "ui-progress--success" },
                { label: "Cost Feasibility", value: opp.cost_feasibility || 0, barClass: "ui-progress--warning" },
                { label: "Differentiation", value: opp.differentiation || 0, barClass: "ui-progress--indigo" },
              ]

              return (
                <Card
                  key={opp.id}
                  variant="glass"
                  className={`signal-card ${opp.status === "watchlist" ? "studio-card--watchlist" : ""}`.trim()}
                >
                  {/* Card Header */}
                  <div className="signal-card__head">
                    <div className="signal-card__main">
                      <div className="signal-card__badges">
                        <Pill tone="violet">{opp.business_model || "SaaS"}</Pill>
                        <StatusDot status={STATUS_DOT[opp.status] || "idle"} />
                        <select
                          aria-label={`Status for ${opp.title}`}
                          className="ui-select ui-select--compact"
                          value={opp.status}
                          onChange={(e) => handleStatusChange(opp.id, e.target.value)}
                        >
                          <option value="discovered">Discovered</option>
                          <option value="watchlist">Watchlist</option>
                          <option value="evaluating">Evaluating</option>
                          <option value="building">Building MVP</option>
                          <option value="archived">Archived</option>
                        </select>
                      </div>
                      <h2 className="signal-card__title">{opp.title}</h2>
                    </div>

                    <div className="score-badge">
                      <span className="score-badge__label">Overall</span>
                      <span className={`score-badge__value ${tier.valueClass}`}>
                        {opp.overall_score}/100
                      </span>
                      <Pill tone={tier.tone}>{tier.label}</Pill>
                    </div>
                  </div>

                  {opp.tagline && (
                    <p className="studio-tagline">"{opp.tagline}"</p>
                  )}

                  {/* Problem & Solution */}
                  <div className="signal-list">
                    <div className="validation-box">
                      <div className="validation-box__label">Problem</div>
                      <div>{opp.problem_statement}</div>
                    </div>

                    <div className="validation-box">
                      <div className="validation-box__label">Solution</div>
                      <div>{opp.proposed_solution}</div>
                    </div>
                  </div>

                  {/* 4-Axis Feasibility Breakdown */}
                  <div className="score-meter-grid score-meter-grid--2">
                    {axes.map((axis) => {
                      const axisTier = getScoreTier(axis.value)
                      return (
                        <div key={axis.label} className="score-meter">
                          <div className="score-meter__top">
                            <span className="score-meter__label">{axis.label}</span>
                            <span className="score-meter__val">
                              {axis.value}/100 · {axisTier.label}
                            </span>
                          </div>
                          <progress
                            className={`ui-progress ${axis.barClass}`}
                            max={100}
                            value={Number(axis.value) || 0}
                            aria-label={`${axis.label} ${axis.value} out of 100 (${axisTier.label})`}
                          />
                        </div>
                      )
                    })}
                  </div>

                  {/* Target Audience & Tech */}
                  {opp.target_audience && (
                    <p className="signal-card__desc">
                      <strong>Target ICP: </strong>
                      {opp.target_audience}
                    </p>
                  )}

                  {opp.technologies?.length > 0 && (
                    <div className="signal-card__tags">
                      {opp.technologies.slice(0, 4).map((tech, idx) => (
                        <Pill key={idx} tone="neutral">
                          {tech}
                        </Pill>
                      ))}
                    </div>
                  )}

                  {/* Card Actions */}
                  <div className="studio-card__actions">
                    <FeedbackButtons
                      value={opp.feedback_vote}
                      disabled={feedbackBusyId === opp.id}
                      onVote={(vote) => handleFeedback(opp, vote)}
                    />
                    <div className="studio-card__cta-group">
                      <Button
                        variant="primary"
                        size="sm"
                        loading={blueprintBusyId === opp.id}
                        onClick={() => handleConvertToBlueprint(opp)}
                      >
                        <BlueprintIcon size={14} />
                        Create MVP Blueprint
                      </Button>

                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          onNavigateToBrainstorm &&
                          onNavigateToBrainstorm(
                            `Brainstorm startup execution strategy for: ${opp.title}. Problem: ${opp.problem_statement}`
                          )
                        }
                      >
                        <TerminalIcon size={14} />
                        Deep Agent
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          window.dispatchEvent(
                            new CustomEvent("ag-navigate-tab", {
                              detail: { tab: "graph", title: "Graph Explorer" },
                            })
                          )
                        }}
                        title="Explore connected technologies in Graph Explorer"
                      >
                        <GraphIcon size={14} />
                      </Button>
                    </div>
                  </div>
                </Card>
              )
            })}
          </div>

          {totalOpportunities > PAGE_SIZE && (
            <Pagination
              total={totalOpportunities}
              page={page}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          )}
        </>
      )}

      <div className="studio-tracker-section">
        <MvpMilestoneTracker />
      </div>
    </div>
  )
}
