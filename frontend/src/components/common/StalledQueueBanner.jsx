import React from "react"
import { AlertCircleIcon } from "./Icons"
import { Button } from "./ui"
import { parseUtcDate } from "../../utils/date"
import { getWorkerStateMeta } from "../../utils/worker"

export { parseUtcDate }

/**
 * Surfaces worker blocked/disabled states first, and otherwise detects when
 * the scheduler is active with pending jobs and 0 jobs completed.
 */
export function getStalledQueueInfo({
  schedulerStatus = null,
  cycles = [],
  jobs = [],
  backendReachable = true,
}) {
  if (backendReachable === false || !schedulerStatus) return null

  const jobCounts = schedulerStatus?.job_counts
  const queuedTotal = jobCounts
    ? Number(jobCounts.pending ?? 0) + Number(jobCounts.running ?? 0)
    : (jobs || []).filter(
        (j) => j.status === "pending" || j.status === "running"
      ).length

  const workerMeta = getWorkerStateMeta(schedulerStatus?.worker)
  if (workerMeta.state === "blocked") {
    return {
      kind: "blocked",
      reason: workerMeta.reason,
      cleanupCommand: workerMeta.cleanupCommand,
      queuedTotal,
      hasExactTotal: Boolean(jobCounts),
    }
  }
  if (workerMeta.state === "disabled") {
    return {
      kind: "disabled",
      reason: workerMeta.reason,
      queuedTotal,
      hasExactTotal: Boolean(jobCounts),
    }
  }

  if (!schedulerStatus?.running) return null

  const recent12 = Array.isArray(cycles) ? cycles.slice(0, 12) : []
  const completedFromCounts = jobCounts ? Number(jobCounts.completed ?? 0) : null
  const oldestInWindow =
    recent12.length > 0 ? parseUtcDate(recent12[recent12.length - 1]?.started_at) : null
  const completedInWindow = (jobs || []).filter((j) => {
    if (String(j?.status || "").toLowerCase() !== "completed") return false
    const ts = parseUtcDate(j.completed_at || j.finished_at || j.updated_at || j.created_at)
    if (!oldestInWindow || !ts) return true
    return ts.getTime() >= oldestInWindow.getTime()
  }).length

  if (completedInWindow > 0) return null
  if (queuedTotal <= 0) return null
  if (completedFromCounts !== null && completedFromCounts > 0 && recent12.length < 12) return null

  const hasStalledWindow =
    recent12.length >= 12 && recent12.every((c) => Number(c?.items_collected ?? 0) === 0)
  if (!hasStalledWindow && completedFromCounts !== 0) return null

  return {
    kind: "stalled",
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

  const isDisabled = info.kind === "disabled"
  const isBlocked = info.kind === "blocked"

  return (
    <div
      className={`connection-banner stalled-queue-banner ${isDisabled ? "is-neutral" : ""}`.trim()}
      role="status"
    >
      <div className="stalled-queue-banner__body">
        <AlertCircleIcon
          size={18}
          color={isDisabled ? "var(--text-dim)" : "var(--warning-text)"}
        />
        <div className="stalled-queue-banner__copy">
          <strong className="stalled-queue-banner__title">
            {isBlocked
              ? "Worker blocked — queue processing paused"
              : isDisabled
              ? "Worker disabled — jobs are not being processed"
              : `Worker queue stalled: 0 jobs completed across the last ${info.cycleCount || 0} cycles`}
          </strong>
          <span className="stalled-queue-banner__desc">
            {isBlocked ? (
              <>
                {info.reason}
                {info.cleanupCommand && !String(info.reason || "").includes(info.cleanupCommand)
                  ? ` Run: ${info.cleanupCommand}`
                  : ""}
              </>
            ) : isDisabled ? (
              <>
                {info.reason}
                {info.queuedTotal > 0 ? ` (${queueText} queued).` : ""}
              </>
            ) : (
              <>
                The scheduler is active, but recent cycles collected 0 items while{" "}
                {info.queuedTotal > 0 ? `${queueText} remain pending.` : "pending jobs remain unprocessed."}
              </>
            )}
          </span>
        </div>
      </div>
      {actionLabel && onAction ? (
        <Button variant={isDisabled ? "secondary" : "warning"} size="sm" onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </div>
  )
}
