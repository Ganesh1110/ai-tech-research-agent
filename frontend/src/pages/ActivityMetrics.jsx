import React, { useState, useMemo } from "react"
import { MetricsIcon, CheckCircleIcon, AlertCircleIcon, RefreshIcon, ClockIcon } from "../components/common/Icons"
import { LineChart } from "../components/common/LineChart"
import { DonutChart } from "../components/common/DonutChart"
import { Sparkline } from "../components/common/Sparkline"
import { StalledQueueBanner } from "../components/common/StalledQueueBanner"
import { getSectionKicker } from "../components/layout/navigation"
import { parseUtcDate } from "../utils/date"
import { getStatusTone } from "../utils/worker"
import {
  SectionHeader,
  KpiTile,
  Card,
  Button,
  Pill,
  Tabs,
  Skeleton,
  EmptyState,
  ErrorState,
} from "../components/common/ui"

function formatCategoryLabel(category) {
  return String(category || "")
    .replace(/_/g, " ")
    .trim()
}

function formatOutcomeStatus(status) {
  const s = String(status || "unknown").toLowerCase()
  if (s === "not_implemented") return "not implemented"
  return s
}

export function ActivityMetrics({
  cycles = [],
  jobs = [],
  schedulerStatus = null,
  isLoading = false,
  backendReachable = true,
  onRefresh,
}) {
  const [activeTab, setActiveTab] = useState("cycles")
  const [expandedCycleIds, setExpandedCycleIds] = useState({})

  function toggleCycleOutcomes(cycleId) {
    setExpandedCycleIds((prev) => ({ ...prev, [cycleId]: !prev[cycleId] }))
  }

  const displayCycles = cycles
  const displayJobs = jobs
  const serverJobCounts = schedulerStatus?.job_counts || null
  const cyclesCapped = displayCycles.length >= 20
  const jobsCapped = !serverJobCounts && displayJobs.length >= 30

  const isOffline =
    backendReachable === false && displayCycles.length === 0 && displayJobs.length === 0 && !isLoading
  const showInitialSkeleton =
    isLoading && displayCycles.length === 0 && displayJobs.length === 0 && backendReachable !== false
  const kpiUnknown = isOffline || showInitialSkeleton

  const stats = useMemo(() => {
    const totalCollected = displayCycles.reduce((s, c) => s + Number(c.items_collected ?? 0), 0)
    const totalNew = displayCycles.reduce((s, c) => s + Number(c.items_new ?? 0), 0)
    const avgDuration = displayCycles.length
      ? displayCycles.reduce((s, c) => s + Number(c.duration_seconds ?? 0), 0) /
        displayCycles.length
      : null
    const completedJobs = serverJobCounts
      ? Number(serverJobCounts.completed ?? 0)
      : displayJobs.filter((j) => j.status === "completed").length
    const pendingJobs = serverJobCounts
      ? Number(serverJobCounts.pending ?? 0) + Number(serverJobCounts.running ?? 0)
      : displayJobs.filter((j) => j.status === "pending" || j.status === "running").length
    const failedJobs = serverJobCounts
      ? Number(serverJobCounts.failed ?? 0)
      : displayJobs.filter((j) => j.status === "failed").length
    const expiredJobs = serverJobCounts
      ? Number(serverJobCounts.expired ?? 0)
      : displayJobs.filter((j) => j.status === "expired").length
    const notImplementedJobs = serverJobCounts
      ? Number(serverJobCounts.not_implemented ?? 0)
      : displayJobs.filter((j) => j.status === "not_implemented").length
    const totalJobs = serverJobCounts
      ? Number(serverJobCounts.completed ?? 0) +
        Number(serverJobCounts.running ?? 0) +
        Number(serverJobCounts.pending ?? 0) +
        Number(serverJobCounts.failed ?? 0) +
        Number(serverJobCounts.expired ?? 0) +
        Number(serverJobCounts.not_implemented ?? 0)
      : displayJobs.length
    return {
      totalCollected,
      totalNew,
      avgDuration,
      completedJobs,
      pendingJobs,
      failedJobs,
      expiredJobs,
      notImplementedJobs,
      totalJobs,
    }
  }, [displayCycles, displayJobs, serverJobCounts])

  const throughputSeries = useMemo(
    () =>
      [...displayCycles]
        .slice(0, 12)
        .reverse()
        .map((c) => ({
          label: `#${c.id}`,
          value: Number(c.items_collected ?? 0),
        })),
    [displayCycles]
  )

  const sparklineValues = useMemo(
    () => throughputSeries.map((d) => d.value),
    [throughputSeries]
  )

  const jobBreakdown = useMemo(() => {
    const counts = serverJobCounts
      ? {
          completed: Number(serverJobCounts.completed ?? 0),
          running: Number(serverJobCounts.running ?? 0),
          pending: Number(serverJobCounts.pending ?? 0),
          failed: Number(serverJobCounts.failed ?? 0),
          expired: Number(serverJobCounts.expired ?? 0),
          not_implemented: Number(serverJobCounts.not_implemented ?? 0),
        }
      : displayJobs.reduce(
          (acc, j) => {
            const s = String(j?.status || "").toLowerCase()
            if (s === "completed") acc.completed += 1
            else if (s === "running") acc.running += 1
            else if (s === "pending" || s === "queued") acc.pending += 1
            else if (s === "failed" || s === "error") acc.failed += 1
            else if (s === "expired") acc.expired += 1
            else if (s === "not_implemented") acc.not_implemented += 1
            return acc
          },
          { completed: 0, running: 0, pending: 0, failed: 0, expired: 0, not_implemented: 0 }
        )
    const total =
      counts.completed +
        counts.running +
        counts.pending +
        counts.failed +
        counts.expired +
        counts.not_implemented || 1
    const pct = (n) => Math.round((n / total) * 100)
    return [
      { label: `Completed (${counts.completed.toLocaleString()})`, count: counts.completed, value: pct(counts.completed), color: "var(--success)" },
      { label: `Running (${counts.running.toLocaleString()})`, count: counts.running, value: pct(counts.running), color: "var(--cyan)" },
      { label: `Pending (${counts.pending.toLocaleString()})`, count: counts.pending, value: pct(counts.pending), color: "var(--warning)" },
      { label: `Failed (${counts.failed.toLocaleString()})`, count: counts.failed, value: pct(counts.failed), color: "var(--danger)" },
      { label: `Expired (${counts.expired.toLocaleString()})`, count: counts.expired, value: pct(counts.expired), color: "#71717a" },
      { label: `Not implemented (${counts.not_implemented.toLocaleString()})`, count: counts.not_implemented, value: pct(counts.not_implemented), color: "#52525b" },
    ]
  }, [displayJobs, serverJobCounts])

  const offlineErrorObj = useMemo(() => {
    const err = new Error("Failed to fetch /api/autonomous/cycles and /api/autonomous/jobs")
    err.isNetworkError = true
    return err
  }, [])

  const hasPositiveThroughput = throughputSeries.some((d) => d.value > 0)

  return (
    <div className="page-stack">
      <SectionHeader
        kicker={getSectionKicker("metrics", "Telemetry & Latency")}
        icon={<MetricsIcon size={22} color="var(--violet-soft)" />}
        title="Autonomous Activity & Metrics"
        subtitle="Execution cycles, job queue telemetry, latency profiling, and worker performance."
        actions={
          <Button
            variant="secondary"
            size="sm"
            pill
            loading={isLoading}
            onClick={() => onRefresh?.()}
          >
            <RefreshIcon size={14} spinning={isLoading} />
            <span>Refresh Telemetry</span>
          </Button>
        }
      />

      <StalledQueueBanner
        schedulerStatus={schedulerStatus}
        cycles={displayCycles}
        jobs={displayJobs}
        backendReachable={backendReachable}
      />

      {/* KPI Summary */}
      <div className="kpi-grid">
        <KpiTile
          label="Discovery Cycles"
          value={
            kpiUnknown
              ? "—"
              : cyclesCapped
              ? `${displayCycles.length}+`
              : displayCycles.length
          }
          note={
            isOffline
              ? "Unavailable"
              : cyclesCapped
              ? `Showing latest ${displayCycles.length} cycles`
              : "Recent recorded runs"
          }
          accent="violet"
          loading={showInitialSkeleton}
        />
        <KpiTile
          label="Items Collected"
          value={kpiUnknown ? "—" : stats.totalCollected.toLocaleString()}
          note={
            isOffline
              ? "Unavailable"
              : cyclesCapped
              ? `+${stats.totalNew} new across latest ${displayCycles.length}`
              : `+${stats.totalNew} new indexed`
          }
          accent="cyan"
          loading={showInitialSkeleton}
        />
        <KpiTile
          label="Job Queue"
          value={
            kpiUnknown
              ? "—"
              : jobsCapped
              ? `${stats.pendingJobs}+`
              : stats.pendingJobs.toLocaleString()
          }
          note={(() => {
            if (isOffline) return "Unavailable"
            const historyParts = []
            if (stats.expiredJobs > 0) historyParts.push(`${stats.expiredJobs.toLocaleString()} expired`)
            historyParts.push(`${stats.completedJobs.toLocaleString()} completed`)
            if (stats.failedJobs > 0) historyParts.push(`${stats.failedJobs.toLocaleString()} failed`)
            if (stats.notImplementedJobs > 0) {
              historyParts.push(`${stats.notImplementedJobs.toLocaleString()} not implemented`)
            }
            return jobsCapped
              ? `Latest ${displayJobs.length} · ${historyParts.join(" · ")}`
              : historyParts.join(" · ")
          })()}
          accent="indigo"
          loading={showInitialSkeleton}
        />
        <KpiTile
          label="Avg Cycle Latency"
          value={
            kpiUnknown || stats.avgDuration == null ? "—" : `${stats.avgDuration.toFixed(1)}s`
          }
          note={
            isOffline
              ? "Unavailable"
              : cyclesCapped
              ? `Mean across latest ${displayCycles.length} cycles`
              : "Mean worker run duration"
          }
          accent="magenta"
          loading={showInitialSkeleton}
        />
      </div>

      {/* Shared Chart Visuals */}
      {!isOffline && !showInitialSkeleton && (displayCycles.length > 0 || displayJobs.length > 0) && (
        <div className="metrics-charts-grid">
          <Card variant="glass" className="metrics-chart-card">
            <div className="metrics-chart-card__head">
              <div>
                <h3 className="metrics-chart-card__title">Cycle Collection Throughput</h3>
                <p className="metrics-chart-card__sub">
                  Items collected across the latest {throughputSeries.length} discovery cycles
                </p>
              </div>
              {hasPositiveThroughput && sparklineValues.length >= 2 && (
                <Sparkline
                  data={sparklineValues}
                  color="var(--cyan)"
                  label="Items collected per cycle"
                />
              )}
            </div>

            {throughputSeries.length > 0 && hasPositiveThroughput ? (
              <>
                <LineChart
                  data={throughputSeries}
                  height={150}
                  lineColor="var(--cyan)"
                  accentColor="var(--violet)"
                  ariaLabel="Items collected per discovery cycle"
                />
                <div className="metrics-chart-legend" aria-label="Cycle collection values">
                  {throughputSeries.slice(-6).map((pt) => (
                    <span key={pt.label} className="metrics-chart-legend__item">
                      <strong>{pt.label}:</strong> {pt.value} items
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <EmptyState
                title="No items collected in recent cycles"
                description={
                  throughputSeries.length > 0
                    ? `The latest ${throughputSeries.length} recorded cycles collected 0 items.`
                    : "Throughput will plot here once discovery cycles run."
                }
              />
            )}
          </Card>

          <Card variant="glass" className="metrics-chart-card">
            <div className="metrics-chart-card__head">
              <div>
                <h3 className="metrics-chart-card__title">Job Status Breakdown</h3>
                <p className="metrics-chart-card__sub">
                  {serverJobCounts
                    ? `Distribution across ${stats.totalJobs.toLocaleString()} total queued & completed tasks`
                    : `Distribution across latest ${displayJobs.length} worker tasks`}
                </p>
              </div>
            </div>

            {stats.totalJobs > 0 ? (
              <DonutChart
                data={jobBreakdown}
                centerText={stats.totalJobs.toLocaleString()}
                centerSubtext="Jobs"
              />
            ) : (
              <p className="metrics-chart-card__empty">No worker jobs recorded in this view.</p>
            )}
          </Card>
        </div>
      )}

      <Tabs
        idPrefix="metrics-tabs"
        ariaLabel="Activity telemetry tabs"
        tabs={[
          { id: "cycles", label: `Discovery Cycles (${displayCycles.length})` },
          { id: "jobs", label: `Job Queue Telemetry (${displayJobs.length})` },
        ]}
        value={activeTab}
        onChange={setActiveTab}
      />

      {isOffline ? (
        <ErrorState
          title="Could not load Activity & Metrics"
          message={offlineErrorObj}
          onRetry={onRefresh}
        />
      ) : showInitialSkeleton ? (
        <div className="page-stack" aria-busy="true" aria-label="Loading activity metrics">
          <Skeleton variant="card" lines={3} />
          <Skeleton variant="card" lines={3} />
        </div>
      ) : activeTab === "cycles" ? (
        <div
          id="metrics-tabs-panel-cycles"
          role="tabpanel"
          aria-labelledby="metrics-tabs-tab-cycles"
          className="metrics-cycle-list"
        >
          {displayCycles.length === 0 ? (
            <EmptyState
              icon={<ClockIcon size={24} />}
              title="No discovery cycles recorded yet"
              description="Start the autonomous scheduler from the header or Settings to begin collecting cycle telemetry."
              action={
                onRefresh ? (
                  <Button variant="secondary" size="sm" onClick={() => onRefresh?.()}>
                    Refresh Telemetry
                  </Button>
                ) : null
              }
            />
          ) : (
            displayCycles.map((c) => {
              const dt = parseUtcDate(c.started_at)
              const startText = dt
                ? dt.toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZoneName: "short",
                  })
                : "Time unavailable"
              const tone = getStatusTone(c.status)
              const outcomeEntries = c.category_outcomes
                ? Object.entries(c.category_outcomes)
                : []
              const isExpanded = Boolean(expandedCycleIds[c.id])
              const cycleStatusLower = String(c.status || "").toLowerCase()
              const iconColor =
                tone === "cyan"
                  ? "var(--cyan)"
                  : tone === "danger"
                  ? "var(--danger-text)"
                  : tone === "warning"
                  ? "var(--warning-text)"
                  : tone === "neutral"
                  ? "var(--text-faint)"
                  : "var(--success-text)"

              return (
                <Card key={c.id} variant="glass" className="metrics-cycle-card">
                  <div className="metrics-cycle-card__row">
                    <div className="metrics-cycle-card__left">
                      <div className={`metrics-cycle-icon is-${tone}`} aria-hidden="true">
                        {tone === "danger" || tone === "warning" ? (
                          <AlertCircleIcon size={18} color={iconColor} />
                        ) : tone === "neutral" || tone === "cyan" ? (
                          <ClockIcon size={18} color={iconColor} />
                        ) : (
                          <CheckCircleIcon size={18} color={iconColor} />
                        )}
                      </div>
                      <div>
                        <div className="metrics-cycle-card__title">Cycle #{c.id}</div>
                        <div className="metrics-cycle-card__meta">
                          Started: {startText} • Duration: {(c.duration_seconds || 0).toFixed(1)}s
                        </div>
                      </div>
                    </div>

                    <div className="metrics-cycle-card__right">
                      <div className="metrics-cycle-card__counts">
                        <div className="metrics-cycle-card__collected">
                          {c.items_collected} Collected
                        </div>
                        <div className="metrics-cycle-card__new">
                          +{c.items_new} new ({c.high_potential_count} high potential)
                        </div>
                      </div>

                      <Pill
                        tone={tone}
                        title={cycleStatusLower === "abandoned" ? "closed by cleanup" : undefined}
                      >
                        {c.status || "unknown"}
                      </Pill>

                      {outcomeEntries.length > 0 && (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-expanded={isExpanded}
                          onClick={() => toggleCycleOutcomes(c.id)}
                        >
                          {isExpanded
                            ? "Hide categories"
                            : `Categories (${outcomeEntries.length})`}
                        </Button>
                      )}
                    </div>
                  </div>

                  {isExpanded && outcomeEntries.length > 0 && (
                    <div
                      className="metrics-cycle-outcomes"
                      aria-label={`Category outcomes for cycle ${c.id}`}
                    >
                      {outcomeEntries.map(([category, outcome]) => {
                        const outTone = getStatusTone(outcome?.status)
                        const outStatus = formatOutcomeStatus(outcome?.status)
                        const titleParts = [
                          outcome?.worker_type ? `worker: ${outcome.worker_type}` : null,
                          outcome?.duration_seconds != null
                            ? `duration: ${Number(outcome.duration_seconds).toFixed(1)}s`
                            : null,
                          outcome?.error ? `error: ${outcome.error}` : null,
                        ].filter(Boolean)
                        return (
                          <Pill
                            key={category}
                            tone={outTone}
                            title={titleParts.length > 0 ? titleParts.join(" · ") : undefined}
                          >
                            {formatCategoryLabel(category)}: {outStatus}
                            {outcome?.collected != null && Number(outcome.collected) > 0
                              ? ` (${outcome.collected})`
                              : ""}
                          </Pill>
                        )
                      })}
                    </div>
                  )}
                </Card>
              )
            })
          )}
        </div>
      ) : (
        <div
          id="metrics-tabs-panel-jobs"
          role="tabpanel"
          aria-labelledby="metrics-tabs-tab-jobs"
        >
          <Card variant="glass" className="metrics-jobs-card">
            {displayJobs.length === 0 ? (
              <EmptyState
                icon={<MetricsIcon size={24} />}
                title="No jobs in the current queue view"
                description="Autonomous worker tasks will appear here as cycles queue synthesis and embedding jobs."
              />
            ) : (
              <div className="disc-table-scroll">
                <table className="disc-table" aria-label="Job queue telemetry">
                  <thead>
                    <tr>
                      <th>Job ID</th>
                      <th>Worker Type</th>
                      <th>Job Type</th>
                      <th>Status</th>
                      <th>Retries</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayJobs.map((j) => (
                      <tr key={j.id}>
                        <td className="metrics-job-id">#{j.id}</td>
                        <td className="metrics-job-worker">{j.worker_type}</td>
                        <td className="metrics-job-type">{j.job_type}</td>
                        <td>
                          <Pill tone={getStatusTone(j.status)}>{j.status}</Pill>
                        </td>
                        <td className="metrics-job-retries">{j.retry_count ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  )
}
