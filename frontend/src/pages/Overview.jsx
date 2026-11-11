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
import { DonutChart } from "../components/common/DonutChart"
import { Sparkline } from "../components/common/Sparkline"
import { StalledQueueBanner } from "../components/common/StalledQueueBanner"
import { formatUtcDateTime } from "../utils/date"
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
  if (level === "keep_in_kb") return "Keep in KB"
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

const QUALIFYING_LEVELS = new Set(["high_priority", "worth_investigating", "keep_in_kb"])

function extractOverallScore(reason) {
  if (!reason) return null
  const m = reason.match(/Overall score:\s*([\d.]+)\s*\/\s*100/i)
  return m ? parseFloat(m[1]) : null
}

function humanizeFactors(reason) {
  if (!reason) return "Queued for evaluation"
  const factorsIdx = reason.indexOf("Top factors:")
  if (factorsIdx === -1) {
    return reason.replace(/Overall score:\s*[\d.]+\/100;?\s*/i, "").trim() || "Queued for evaluation"
  }
  const factorRaw = reason.slice(factorsIdx + "Top factors:".length).trim()
  const parts = factorRaw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [key, val] = entry.split("=").map((s) => s.trim())
      if (!key) return entry
      const niceKey = key
        .replaceAll("_", " ")
        .replace(/^\w/, (ch) => ch.toUpperCase())
      const numVal = Number(val)
      return Number.isFinite(numVal) ? `${niceKey} ${numVal.toFixed(1)}` : `${niceKey} ${val || ""}`.trim()
    })
  return parts.join(" · ") || "Queued for evaluation"
}

export function Overview({
  stats,
  schedulerStatus,
  discoveries = [],
  recommendations = [],
  recommendationsError = null,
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
    return recommendations
      .filter((rec) => {
        if (!QUALIFYING_LEVELS.has(rec.recommendation_level)) return false
        const parsedScore = extractOverallScore(rec.reason)
        return parsedScore === null || parsedScore >= 50
      })
      .slice(0, 3)
      .map((rec, idx) => {
        const matched = discoveryById.get(rec.discovered_item_id)
        const confidencePct = Math.round((rec.confidence ?? 0) * 100)
        return {
          id: rec.id ?? idx,
          num: idx + 1,
          title: rec.title || matched?.title || `Discovery #${rec.discovered_item_id}`,
          subtitle: humanizeFactors(rec.reason) || rec.suggested_action,
          levelLabel: formatRecommendationLevel(rec.recommendation_level),
          tone: recommendationTone(rec.recommendation_level),
          confidenceText: confidencePct > 0 ? `${confidencePct}% confidence` : "",
        }
      })
  }, [recommendations, discoveryById])

  const recommendationBreakdown = useMemo(() => {
    const counts = {
      high_priority: 0,
      worth_investigating: 0,
      keep_in_kb: 0,
    }
    for (const r of recommendations) {
      if (r?.recommendation_level in counts) counts[r.recommendation_level] += 1
    }
    const total = Object.values(counts).reduce((s, n) => s + n, 0)
    const toPct = (n) => (total > 0 ? Math.round((n / total) * 100) : 0)
    return [
      { label: "High priority", count: counts.high_priority, value: toPct(counts.high_priority), color: "var(--cyan)" },
      { label: "Worth investigating", count: counts.worth_investigating, value: toPct(counts.worth_investigating), color: "var(--violet)" },
      { label: "Keep in KB", count: counts.keep_in_kb, value: toPct(counts.keep_in_kb), color: "var(--indigo-bright)" },
    ]
  }, [recommendations])

  const cycleItemsSeries = useMemo(
    () =>
      [...cycles]
        .slice(0, 8)
        .reverse()
        .map((c) => Number(c.items_collected ?? 0)),
    [cycles]
  )

  const activityItems = recentJobs.slice(0, 5).map((job) => ({
    title: `${job.worker_type || job.job_type || "Research"} job`,
    status: job.status || "unknown",
    time: job.updated_at || job.completed_at || job.created_at || null,
  }))

  const serverPending = schedulerStatus?.job_counts?.pending
  const pendingCount =
    serverPending != null
      ? Number(serverPending)
      : recentJobs.filter((job) => job.status === "pending").length
  const pendingCountLabel =
    serverPending != null || recentJobs.length < 30
      ? pendingCount.toLocaleString()
      : `${pendingCount}+ (latest 30)`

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
      </section>

      {backendReachable === false && !initialLoading && (
        <ErrorState
          title="Backend offline"
          message="Could not reach the backend API on :8000."
          onRetry={onRetry}
        />
      )}

      <StalledQueueBanner
        schedulerStatus={schedulerStatus}
        cycles={cycles}
        jobs={recentJobs}
        backendReachable={backendReachable}
        actionLabel="View Telemetry →"
        onAction={() => onNavigate("metrics")}
      />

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

      <KpiCards
        stats={stats}
        loading={initialLoading}
        backendReachable={backendReachable}
        hasCycles={cycles.length > 0}
      />

      <div className="operations-grid">
        <Card variant="elevated" className="command-center-panel">
          <div>
            <div className="panel-head-row">
              <div className="panel-title-group">
                <h3 className="panel-title">Autonomous Research Engine</h3>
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
              Scheduled collection runs every 5 minutes when enabled from the header scheduler control.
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
            <span>Queue: {pendingCountLabel} pending</span>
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
                      {formatUtcDateTime(item.time, "Time unavailable")}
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
            <h3 className="panel-title">Knowledge Base &amp; Triage</h3>
            <Button variant="ghost" size="sm" onClick={() => onNavigate("graph")}>
              View All →
            </Button>
          </div>

          <div className="kb-donut-layout">
            <div>
              <div className="kb-metric-value">
                {backendReachable === false ? "—" : Number(stats.totalDocuments || 0).toLocaleString()}
              </div>
              <p className="kb-metric-note">Documents indexed in the knowledge base</p>
            </div>

            {recommendations.length > 0 ? (
              <div className="kb-donut-wrap">
                <DonutChart
                  data={recommendationBreakdown.filter((d) => d.count > 0)}
                  centerText={String(recommendations.length)}
                  centerSubtext="Qualifying"
                  size={112}
                />
                <div className="kb-metric-note">
                  {recommendationBreakdown
                    .map((item) => `${item.label}: ${item.count}`)
                    .join(" · ")}
                </div>
              </div>
            ) : (
              <p className="kb-metric-note">No recommendation tiers scored yet.</p>
            )}
          </div>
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
                    {rec.confidenceText ? (
                      <span className="style-guide-meta">{rec.confidenceText}</span>
                    ) : null}
                    <Button variant="ghost" size="sm" onClick={() => onNavigate("discoveries")}>
                      Inspect →
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : backendReachable === false || recommendationsError ? (
            <ErrorState
              title="Recommendations unavailable"
              message={
                recommendationsError ||
                "Recommendations could not be loaded while the backend is unreachable."
              }
              onRetry={onRetry}
            />
          ) : (
            <EmptyState
              title="Nothing above the review threshold yet"
              description="Only discoveries scoring 50+ (Keep in KB or higher) qualify for Top Recommendations."
            />
          )}
        </Card>

        <Card variant="glass">
          <div>
            <div className="panel-head-row">
              <div className="panel-title-group">
                <ClockIcon size={16} color="var(--cyan)" />
                <h3 className="panel-title">Cycle Telemetry</h3>
              </div>
              <Pill tone="cyan">{cycles.length} logged</Pill>
            </div>
            <p className="panel-subcopy">
              {cycles[0]?.started_at
                ? `Last cycle: ${formatUtcDateTime(cycles[0].started_at)} · ${(cycles[0].duration_seconds || 0).toFixed(0)}s`
                : "No discovery cycle recorded yet."}
            </p>
          </div>

          {cycleItemsSeries.length >= 2 ? (
            <div className="cycle-sparkline-row">
              <div>
                <div className="cycle-sparkline-label">Items collected per cycle</div>
                <div className="style-guide-meta">
                  Recent {cycleItemsSeries.length} cycles · Queue: {pendingCountLabel} pending
                </div>
              </div>
              <Sparkline
                data={cycleItemsSeries}
                label="Items collected across recent discovery cycles"
                width={136}
                height={38}
                color="var(--cyan)"
              />
            </div>
          ) : (
            <p className="panel-subcopy">Queue depth: {pendingCountLabel} pending</p>
          )}
        </Card>
      </div>
    </div>
  )
}
