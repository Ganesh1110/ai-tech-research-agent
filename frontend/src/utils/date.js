/**
 * Parse backend timestamps safely as UTC when timezone suffix is omitted
 * (SQLite CURRENT_TIMESTAMP / naive ISO strings from Python).
 */
export function parseUtcDate(raw) {
  if (!raw) return null
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw
  const str = String(raw).trim()
  const iso =
    /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(str) &&
    !/[Z+-]\d{0,4}:?\d{0,2}$/i.test(str)
      ? `${str.replace(" ", "T")}Z`
      : str
  const dt = new Date(iso)
  return Number.isNaN(dt.getTime()) ? null : dt
}

export function formatUtcDate(raw, fallback = "") {
  const dt = parseUtcDate(raw)
  return dt ? dt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }) : fallback
}

export function formatUtcDateTime(raw, fallback = "") {
  const dt = parseUtcDate(raw)
  return dt ? `${dt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST` : fallback
}

export function formatRelativeTime(raw, fallback = "") {
  const dt = parseUtcDate(raw)
  if (!dt) return fallback
  const diffSec = Math.floor((Date.now() - dt.getTime()) / 1000)
  if (diffSec < 60) return "Just now"
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDays = Math.floor(diffHr / 24)
  if (diffDays === 1) return "Yesterday"
  if (diffDays < 7) return `${diffDays}d ago`
  return dt.toLocaleDateString("en-IN", { month: "short", day: "numeric" })
}

export function isDiscoveryToday(raw) {
  const dt = parseUtcDate(raw)
  if (!dt) return false
  const now = new Date()
  return (
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate()
  )
}

export function isDiscoveryNew(raw) {
  return isDiscoveryToday(raw)
}
