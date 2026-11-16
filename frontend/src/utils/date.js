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
