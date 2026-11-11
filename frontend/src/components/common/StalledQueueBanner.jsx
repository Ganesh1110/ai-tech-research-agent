import React from "react"
import { AlertCircleIcon } from "./Icons"
import { Button } from "./ui"

export function parseUtcDate(raw) {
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

/**
 * Detects when the autonomous scheduler is active, but the last 12 discovery
 * cycles produced 0 collected items and 0 jobs completed in that window.
 */
export function getStalledQueueInfo({
  schedulerStatus = null,
  cycles = [],
  jobs = [],
  backendReachable = true,
}) {
  if (backendReachable === false || !schedulerStatus?.running) return null
  if (!Array.isArray(cycles) || cycles.length < 12) return null

  const recent12 = cycles.slice(0, 12)
  const allZeroCollected = recent12.every(
    (c) => Number(c?.items_collected ?? 0) === 0
  )
  if (!allZeroCollected) return null

  const oldestInWindow = parseUtcDate(recent12[recent12.length - 1]?.started_at)
  const completedInWindow = (jobs || []).filter((j) => {
    if (String(j?.status || "").toLowerCase() !== "completed") return false
    const ts = parseUtcDate(j.completed_at || j.updated_at || j.created_at)
    if (!oldestInWindow || !ts) return true
    return ts.getTime() >= oldestInWindow.getTime()
  }).length

  if (completedInWindow > 0) return null

  const jobCounts = schedulerStatus?.job_counts
  const queuedTotal = jobCounts
    ? Number(jobCounts.pending ?? 0) + Number(jobCounts.running ?? 0)
    : (jobs || []).filter(
        (j) => j.status === "pending" || j.status === "running"
      ).length

  return {
    cycleCount: recent12.length,
    queuedTotal,
    hasExactTotal: Boolean(jobCounts),
  }
}

export function StalledQueueBanner({
  schedulerStatus = null,
  cycles = [],
  jobs = [],
  backendReachable = true,
  actionLabel = "",
  onAction = null,
}) {
  const info = getStalledQueueInfo({
    schedulerStatus,
    cycles,
    jobs,
    backendReachable,
  })
  if (!info) return null

  const queueText = info.hasExactTotal
    ? `${info.queuedTotal.toLocaleString()} queued jobs`
    : info.queuedTotal >= 30
    ? `${info.queuedTotal}+ queued jobs`
    : `${info.queuedTotal} queued jobs`

  return (
    <div className="connection-banner stalled-queue-banner" role="status">
      <div className="stalled-queue-banner__body">
        <AlertCircleIcon size={18} color="var(--warning-text)" />
        <div className="stalled-queue-banner__copy">
          <strong className="stalled-queue-banner__title">
            Worker queue stalled: 0 jobs completed across the last {info.cycleCount} cycles
          </strong>
          <span className="stalled-queue-banner__desc">
            The scheduler is active, but recent cycles collected 0 items while{" "}
            {info.queuedTotal > 0 ? `${queueText} remain pending.` : "pending jobs remain unprocessed."}
          </span>
        </div>
      </div>
      {actionLabel && onAction ? (
        <Button variant="warning" size="sm" onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </div>
  )
}
