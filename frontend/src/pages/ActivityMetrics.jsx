import React, { useState, useMemo } from "react"
import { MetricsIcon, CheckCircleIcon, RefreshIcon, ClockIcon } from "../components/common/Icons"
import { LineChart } from "../components/common/LineChart"
import { DonutChart } from "../components/common/DonutChart"
import { Sparkline } from "../components/common/Sparkline"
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

function parseUtcDate(raw) {
  if (!raw) return null
  const str = String(raw).trim()
  const iso =
    /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(str) &&
    !/[Z+-]\d{0,4}:?\d{0,2}$/i.test(str)
      ? `${str.replace(" ", "T")}Z`
      : str
  const dt = new Date(iso)
  return Number.isNaN(dt.getTime()) ? null : dt
}

function getStatusTone(status) {
  const s = String(status || "").toLowerCase()
  if (s === "completed" || s === "done" || s === "success") return "success"
  if (s === "running" || s === "active") return "cyan"
  if (s === "pending" || s === "queued" || s === "paused") return "warning"
  if (s === "failed" || s === "error") return "danger"
  return "neutral"
}

export function ActivityMetrics({
  cycles = [],
  jobs = [],
  isLoading = false,
  backendReachable = true,
  onRefresh,
}) {
  const [activeTab, setActiveTab] = useState("cycles")

  const displayCycles = cycles
  const displayJobs = jobs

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
    const completedJobs = displayJobs.filter((j) => j.status === "completed").length
    const pendingJobs = displayJobs.filter(
      (j) => j.status === "pending" || j.status === "running"
    ).length
    return { totalCollected, totalNew, avgDuration, completedJobs, pendingJobs }
  }, [displayCycles, displayJobs])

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
    const counts = { completed: 0, running: 0, pending: 0, failed: 0 }
    for (const j of displayJobs) {
      const s = String(j?.status || "").toLowerCase()
      if (s === "completed") counts.completed += 1
      else if (s === "running") counts.running += 1
      else if (s === "pending" || s === "queued") counts.pending += 1
      else if (s === "failed" || s === "error") counts.failed += 1
    }
    const total = displayJobs.length || 1
    const pct = (n) => Math.round((n / total) * 100)
    return [
      { label: `Completed (${counts.completed})`, value: pct(counts.completed), color: "var(--success)" },
      { label: `Running (${counts.running})`, value: pct(counts.running), color: "var(--cyan)" },
      { label: `Pending (${counts.pending})`, value: pct(counts.pending), color: "var(--warning)" },
      { label: `Failed (${counts.failed})`, value: pct(counts.failed), color: "var(--danger)" },
    ]
  }, [displayJobs])

  const offlineErrorObj = useMemo(() => {
    const err = new Error("Failed to fetch /api/autonomous/cycles and /api/autonomous/jobs")
    err.isNetworkError = true
    return err
  }, [])

  return (
    <div className="page-stack">
      <SectionHeader
        kicker="Learn / Telemetry & Latency"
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

      {/* KPI Summary */}
      <div className="kpi-grid">
        <KpiTile
          label="Discovery Cycles"
          value={kpiUnknown ? "—" : displayCycles.length}
          note={isOffline ? "Unavailable" : "Recent recorded runs"}
          accent="violet"
          loading={showInitialSkeleton}
        />
        <KpiTile
          label="Items Collected"
          value={kpiUnknown ? "—" : stats.totalCollected}
          note={isOffline ? "Unavailable" : `+${stats.totalNew} new indexed`}
          accent="cyan"
          loading={showInitialSkeleton}
        />
        <KpiTile
          label="Job Queue"
          value={kpiUnknown ? "—" : displayJobs.length}
          note={
            isOffline
              ? "Unavailable"
              : `${stats.pendingJobs} active/queued · ${stats.completedJobs} done`
          }
          accent="indigo"
          loading={showInitialSkeleton}
        />
        <KpiTile
          label="Avg Cycle Latency"
          value={
            kpiUnknown || stats.avgDuration == null ? "—" : `${stats.avgDuration.toFixed(1)}s`
          }
          note={isOffline ? "Unavailable" : "Mean worker run duration"}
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
              {sparklineValues.length >= 2 && (
                <Sparkline
                  data={sparklineValues}
                  color="var(--cyan)"
                  label="Items collected per cycle"
                />
              )}
            </div>

            {throughputSeries.length > 0 ? (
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
              <p className="metrics-chart-card__empty">No cycles available for throughput trend.</p>
            )}
          </Card>

          <Card variant="glass" className="metrics-chart-card">
            <div className="metrics-chart-card__head">
              <div>
                <h3 className="metrics-chart-card__title">Job Status Breakdown</h3>
                <p className="metrics-chart-card__sub">
                  Distribution across {displayJobs.length} queued worker tasks
                </p>
              </div>
            </div>

            {displayJobs.length > 0 ? (
              <DonutChart
                data={jobBreakdown}
                centerText={String(displayJobs.length)}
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
              return (
                <Card key={c.id} variant="glass" className="metrics-cycle-card">
                  <div className="metrics-cycle-card__left">
                    <div className={`metrics-cycle-icon is-${tone}`} aria-hidden="true">
                      <CheckCircleIcon
                        size={18}
                        color={tone === "cyan" ? "var(--cyan)" : "var(--success-text)"}
                      />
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

                    <Pill tone={tone}>{c.status || "unknown"}</Pill>
                  </div>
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
