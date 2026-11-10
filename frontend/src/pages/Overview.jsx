import React, { useState, useEffect, useMemo } from "react"
import {
  ClockIcon,
  ExternalLinkIcon,
  GithubIcon,
  StarIcon,
  RefreshIcon,
} from "../components/common/Icons"
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Pill,
  SectionHeader,
  StatusDot,
} from "../components/common/ui"
import { WeeklyBriefingHero } from "../components/overview/WeeklyBriefingHero"
import { KpiCards } from "../components/overview/KpiCards"
import { QuickBrainstormBar } from "../components/overview/QuickBrainstormBar"
import { FounderOsNodeHub } from "../components/overview/FounderOsNodeHub"
import {
  fetchIdeas,
  fetchProblems,
  generateWeeklyBriefing,
  getLatestWeeklyBriefing,
} from "../services/api"

function statusToneForJob(status) {
  const s = (status || "").toLowerCase()
  if (s === "completed" || s === "success") return "success"
  if (s === "failed" || s === "error") return "danger"
  if (s === "pending" || s === "running" || s === "queued") return "warning"
  return "neutral"
}

function formatRecommendationLevel(level) {
  if (!level) return "Signal"
  return level
    .replaceAll("_", " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
}

function recommendationTone(level) {
  if (level === "high_priority") return "cyan"
  if (level === "worth_investigating") return "violet"
  if (level === "keep_in_kb") return "indigo"
  return "neutral"
}

export function Overview({
  stats,
  schedulerStatus,
  discoveries = [],
  recommendations = [],
  cycles = [],
  recentJobs = [],
  healthData = null,
  kbStatsData = null,
  backendReachable = null,
  initialLoading = false,
  onRetry,
  onNavigate,
  onQuickBrainstorm,
  onTriggerProcess,
  isProcessing,
}) {
  const isRunning = schedulerStatus?.running ?? false

  const [briefing, setBriefing] = useState(null)
  const [briefingLoaded, setBriefingLoaded] = useState(false)
  const [briefingLoading, setBriefingLoading] = useState(false)
  const [briefingError, setBriefingError] = useState("")
  const [ideasSummary, setIdeasSummary] = useState(null)
  const [problemCounts, setProblemCounts] = useState({ hn: 0, reddit: 0 })
  const [problemsLoaded, setProblemsLoaded] = useState(false)

  useEffect(() => {
    let isMounted = true
    Promise.allSettled([
      getLatestWeeklyBriefing(),
      fetchIdeas("", 1, 0),
      fetchProblems({ source: "HackerNews", limit: 1, offset: 0 }),
      fetchProblems({ source: "Reddit", limit: 1, offset: 0 }),
    ]).then(([briefingRes, ideasRes, hnRes, redditRes]) => {
      if (!isMounted) return
      if (briefingRes.status === "fulfilled") {
        if (briefingRes.value) setBriefing(briefingRes.value)
        setBriefingLoaded(true)
      } else {
        console.warn("Failed to load weekly briefing:", briefingRes.reason)
      }

      if (ideasRes.status === "fulfilled" && ideasRes.value?.stats) {
        setIdeasSummary(ideasRes.value.stats)
      }

      if (hnRes.status === "fulfilled" || redditRes.status === "fulfilled") {
        setProblemCounts({
          hn: hnRes.status === "fulfilled" ? Number(hnRes.value?.total ?? hnRes.value?.problems?.length ?? 0) : 0,
          reddit: redditRes.status === "fulfilled" ? Number(redditRes.value?.total ?? redditRes.value?.problems?.length ?? 0) : 0,
        })
        setProblemsLoaded(true)
      }
    })

    return () => {
      isMounted = false
    }
  }, [])

  const handleRegenerateBriefing = async () => {
    setBriefingLoading(true)
    setBriefingError("")
    try {
      const data = await generateWeeklyBriefing(true)
      setBriefing(data)
      setBriefingLoaded(true)
    } catch (err) {
      console.error("Failed to generate briefing:", err)
      setBriefingError("Could not generate the briefing. Check the backend and try again.")
    } finally {
      setBriefingLoading(false)
    }
  }

  const displayDiscoveries = discoveries.length > 0 ? discoveries.slice(0, 3) : []

  const discoveryById = useMemo(() => {
    const map = new Map()
    for (const d of discoveries) {
      if (d?.id != null) map.set(d.id, d)
    }
    return map
  }, [discoveries])

  const displayRecommendations = useMemo(() => {
    return recommendations.slice(0, 3).map((rec, idx) => {
      const matched = discoveryById.get(rec.discovered_item_id)
      const confidencePct = Math.round((rec.confidence ?? 0) * 100)
      return {
        id: rec.id ?? idx,
        num: idx + 1,
        title: matched?.title || rec.suggested_action || `Discovery #${rec.discovered_item_id}`,
        subtitle: rec.reason || rec.suggested_action || "Queued for evaluation",
        levelLabel: formatRecommendationLevel(rec.recommendation_level),
        tone: recommendationTone(rec.recommendation_level),
        confidenceText: `${confidencePct}% confidence`,
      }
    })
  }, [recommendations, discoveryById])

  const activityItems = recentJobs.slice(0, 5).map((job) => ({
    title: `${job.worker_type || job.job_type || "Research"} job`,
    status: job.status || "unknown",
    time: job.updated_at || job.completed_at || job.created_at || null,
  }))

  const pendingCount = recentJobs.filter((job) => job.status === "pending").length

  return (
    <div className="overview-stack">
      <div className="overview-grid-floor" aria-hidden="true" />
      <section className="command-center-heading">
        <SectionHeader
          as="h1"
          kicker="AI RESEARCH SYSTEM / OVERVIEW"
          title="Command Center"
          subtitle="Control autonomous research, inspect new signals, and decide what deserves your attention."
        />
        <div className="command-state">
          <StatusDot status={isRunning ? "active" : "paused"} pulse={isRunning} />
          <div className="command-state-meta">
            <strong>{isRunning ? "Scheduler active" : "Scheduler paused"}</strong>
            <small>{pendingCount} queued {pendingCount === 1 ? "job" : "jobs"}</small>
          </div>
        </div>
      </section>

      <FounderOsNodeHub
        stats={stats}
        schedulerStatus={schedulerStatus}
        discoveries={discoveries}
        discoveriesLoaded={!initialLoading && backendReachable !== false}
        cycles={cycles}
        recentJobs={recentJobs}
        briefing={briefing}
        briefingLoaded={briefingLoaded}
        healthData={healthData}
        kbStatsData={kbStatsData}
        ideasSummary={ideasSummary}
        problemCounts={problemCounts}
        problemsLoaded={problemsLoaded}
        backendReachable={backendReachable}
        loading={initialLoading}
        onRetry={onRetry}
        onNavigate={onNavigate}
      />

      <KpiCards stats={stats} loading={initialLoading} />

      <div className="operations-grid">
        <Card variant="elevated" className="command-center-panel">
          <div>
            <div className="panel-head-row">
              <div className="panel-title-group">
                <StatusDot status={isRunning ? "active" : "paused"} pulse={isRunning} />
                <h3 className="panel-title">Autonomous Research Engine</h3>
                <Pill tone={isRunning ? "success" : "danger"}>
                  {isRunning ? "Active" : "Paused"}
                </Pill>
              </div>

              <Button
                variant="secondary"
                size="sm"
                onClick={onTriggerProcess}
                disabled={isProcessing}
                loading={isProcessing}
                title="Trigger immediate job worker processing"
              >
                <RefreshIcon size={12} spinning={isProcessing} />
                <span>{isProcessing ? "Processing..." : "Process Next"}</span>
              </Button>
            </div>
            <p className="panel-subcopy">
              Scheduled collection every 5 minutes. The latest completed cycle is summarized below.
            </p>
          </div>

          <div className="execution-summary">
            {cycles[0] ? (
              <>
                <strong>Latest cycle ({cycles[0].status})</strong>
                <span>
                  {cycles[0].items_collected ?? 0} collected · {cycles[0].items_new ?? 0} new ·{" "}
                  {cycles[0].high_potential_count ?? 0} high potential
                </span>
              </>
            ) : (
              <span>No collection cycle has completed yet.</span>
            )}
          </div>

          <div className="panel-footer-row">
            <div className="panel-footer-meta">
              <ClockIcon size={15} color="var(--cyan)" />
              <span>Discovery runs every 5 minutes while the scheduler is active.</span>
            </div>
            <span>Queue: {pendingCount} pending</span>
          </div>
        </Card>

        <Card variant="glass">
          <div className="panel-head-row">
            <h3 className="panel-title">Recent Activity</h3>
            <Button variant="ghost" size="sm" onClick={() => onNavigate("metrics")}>
              View All →
            </Button>
          </div>

          <div className="activity-list">
            {activityItems.length === 0 ? (
              <EmptyState
                title="No recent jobs"
                description="Worker telemetry will appear here once autonomous tasks execute."
              />
            ) : (
              activityItems.map((item, idx) => (
                <div key={idx} className="activity-row">
                  <StatusDot
                    status={
                      statusToneForJob(item.status) === "success"
                        ? "active"
                        : statusToneForJob(item.status) === "danger"
                        ? "error"
                        : statusToneForJob(item.status) === "warning"
                        ? "warning"
                        : "idle"
                    }
                  />
                  <div className="activity-row__body">
                    <div className="activity-row__top">
                      <div className="activity-row__title">{item.title}</div>
                      <Pill tone={statusToneForJob(item.status)}>{item.status}</Pill>
                    </div>
                    <div className="activity-row__time">
                      {item.time ? new Date(item.time).toLocaleString() : "Time unavailable"}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      <WeeklyBriefingHero
        briefing={briefing}
        loading={briefingLoading}
        onRegenerate={handleRegenerateBriefing}
        onNavigate={onNavigate}
      />
      {briefingError ? (
        <ErrorState
          title="Briefing generation failed"
          message={briefingError}
          onRetry={handleRegenerateBriefing}
        />
      ) : null}

      <div className="overview-lower-grid">
        <Card variant="glass">
          <div className="panel-head-row">
            <h3 className="panel-title">Top Technology Discoveries</h3>
            <Button variant="ghost" size="sm" onClick={() => onNavigate("discoveries")}>
              View All →
            </Button>
          </div>

          <div className="discovery-list">
            {displayDiscoveries.length > 0 ? (
              displayDiscoveries.map((item, idx) => (
                <div key={item.id || idx} className="discovery-row">
                  <div className="discovery-row__left">
                    <div className="discovery-row__icon">
                      <GithubIcon size={18} color="currentColor" />
                    </div>
                    <div>
                      <div className="discovery-row__title">{item.title}</div>
                      <div className="discovery-row__cat">{item.category}</div>
                    </div>
                  </div>

                  <div className="discovery-row__right">
                    <Pill tone="cyan">
                      {item.overall_score ?? "Unscored"}
                      {item.overall_score != null ? "/100" : ""}
                    </Pill>
                    {item.url ? (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open ${item.title}`}
                      >
                        <ExternalLinkIcon size={14} color="var(--text-dim)" />
                      </a>
                    ) : null}
                  </div>
                </div>
              ))
            ) : (
              <EmptyState
                title="No discoveries yet"
                description="Start the autonomous scheduler to begin collecting research."
              />
            )}
          </div>
        </Card>

        <Card variant="glass">
          <div className="panel-head-row">
            <h3 className="panel-title">Knowledge Base</h3>
            <Button variant="ghost" size="sm" onClick={() => onNavigate("graph")}>
              View All →
            </Button>
          </div>

          <div className="kb-metric-value">
            {Number(stats.totalDocuments || 0).toLocaleString()}
          </div>
          <p className="kb-metric-note">Documents indexed in the knowledge base</p>
        </Card>

        <QuickBrainstormBar onQuickBrainstorm={onQuickBrainstorm} />
      </div>

      <div className="command-bottom-grid">
        <Card variant="glass">
          <div className="panel-head-row">
            <div className="panel-title-group">
              <StarIcon size={16} color="var(--violet-soft)" />
              <h3 className="panel-title">Top Recommendations</h3>
            </div>
            <Button variant="ghost" size="sm" onClick={() => onNavigate("discoveries")}>
              View All →
            </Button>
          </div>

          {displayRecommendations.length > 0 ? (
            <div className="recommendations-grid">
              {displayRecommendations.map((rec) => (
                <div key={rec.id} className="recommendation-card">
                  <div className="recommendation-card__head">
                    <span className="recommendation-card__rank">{rec.num}</span>
                    <div>
                      <div className="recommendation-card__title">{rec.title}</div>
                      <div className="recommendation-card__sub">{rec.subtitle}</div>
                    </div>
                  </div>
                  <div className="recommendation-card__foot">
                    <Pill tone={rec.tone}>{rec.levelLabel}</Pill>
                    <span className="style-guide-meta">{rec.confidenceText}</span>
                    <Button variant="ghost" size="sm" onClick={() => onNavigate("discoveries")}>
                      Inspect →
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No recommendations yet"
              description="Generate opportunities from discoveries to populate prioritized recommendations."
            />
          )}
        </Card>

        <Card variant="glass" className="command-center-panel">
          <div>
            <div className="panel-head-row">
              <div className="panel-title-group">
                <StatusDot status={isRunning ? "active" : "paused"} pulse={isRunning} />
                <h3 className="panel-title">Autonomous Status</h3>
              </div>
              <Pill tone={isRunning ? "success" : "danger"}>
                {isRunning ? "Running" : "Paused"}
              </Pill>
            </div>
            <p className="panel-subcopy">
              {cycles[0]?.started_at
                ? `Last cycle: ${new Date(cycles[0].started_at).toLocaleString()} · ${(cycles[0].duration_seconds || 0).toFixed(0)}s`
                : "No discovery cycle recorded yet."}
            </p>
          </div>
        </Card>
      </div>
    </div>
  )
}
