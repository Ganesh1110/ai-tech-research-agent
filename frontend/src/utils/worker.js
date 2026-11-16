import { parseUtcDate } from "./date"

export const CLEANUP_COMMAND = "python -m app.main --autonomous-cleanup --apply"

export function getQueuedJobCount(schedulerStatus = null, jobs = [], isLoading = false) {
  const serverCounts = schedulerStatus?.job_counts || null
  const known = Boolean(serverCounts) || (!isLoading && schedulerStatus !== null)
  const count = serverCounts
    ? Number(serverCounts.pending ?? 0) + Number(serverCounts.running ?? 0)
    : (jobs || []).filter((j) => {
        const s = String(j?.status || "").toLowerCase()
        return s === "pending" || s === "running"
      }).length
  const exact = Boolean(serverCounts) || (jobs || []).length < 30
  const label = !known
    ? "— queued"
    : exact
    ? `${count.toLocaleString()} queued`
    : `${count}+ queued`
  return { count, known, exact, label }
}

export function extractCleanupCommand(text) {
  if (!text) return null
  const str = String(text)
  if (str.includes("--autonomous-cleanup") || /\bbacklog\b/i.test(str)) {
    return CLEANUP_COMMAND
  }
  return null
}

export function getWorkerStateMeta(worker, startError = null) {
  const rawState = String(worker?.state || "").toLowerCase()
  const errMsg = startError?.message || null
  const blockedReason = worker?.blocked_reason || null
  const reason = errMsg || blockedReason || null

  if (rawState === "blocked") {
    return {
      state: "blocked",
      label: "Blocked",
      pillTone: "warning",
      dotStatus: "warning",
      reason: reason || "Backlog gate active. Cleanup required before starting worker.",
      cleanupCommand: extractCleanupCommand(reason) || CLEANUP_COMMAND,
    }
  }

  if (rawState === "disabled") {
    return {
      state: "disabled",
      label: "Disabled",
      pillTone: "neutral",
      dotStatus: "idle",
      reason: reason || "Autonomous worker disabled (WORKER_ENABLED=false).",
      cleanupCommand: extractCleanupCommand(errMsg),
    }
  }

  if (rawState === "running") {
    return {
      state: "running",
      label: "Running",
      pillTone: "success",
      dotStatus: "active",
      reason: errMsg,
      cleanupCommand: extractCleanupCommand(errMsg),
    }
  }

  if (rawState === "idle") {
    return {
      state: "idle",
      label: "Idle",
      pillTone: "neutral",
      dotStatus: "idle",
      reason: errMsg,
      cleanupCommand: extractCleanupCommand(errMsg),
    }
  }

  return {
    state: "unknown",
    label: "Unknown",
    pillTone: "neutral",
    dotStatus: "idle",
    reason: errMsg,
    cleanupCommand: extractCleanupCommand(errMsg),
  }
}

export function getStatusTone(status) {
  const s = String(status || "").toLowerCase()
  if (s === "completed" || s === "done" || s === "success") return "success"
  if (s === "running" || s === "active") return "cyan"
  if (s === "pending" || s === "queued" || s === "paused" || s === "blocked") return "warning"
  if (s === "failed" || s === "error") return "danger"
  return "neutral"
}

export function formatUtcShortTime(value, includeZone = true) {
  const dt = parseUtcDate(value)
  if (!dt) return null
  const timeStr = dt.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  })
  return includeZone ? `${timeStr} IST` : timeStr
}
