import React, { useEffect, useState } from "react"
import { Skeleton } from "./Skeleton"

export function KpiTile({
  label,
  value,
  note,
  accent = "violet",
  badge,
  sparkline,
  loading = false,
  className = "",
}) {
  const isNumeric = typeof value === "number" && Number.isFinite(value)
  const [displayValue, setDisplayValue] = useState(isNumeric ? value : 0)

  useEffect(() => {
    if (!isNumeric) return
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches

    if (reduced || value === 0) {
      setDisplayValue(value)
      return
    }

    let rafId = 0
    const duration = 380
    const start = performance.now()
    const tick = (now) => {
      const progress = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplayValue(Math.round(value * eased))
      if (progress < 1) rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [isNumeric, value])

  if (loading) {
    return <Skeleton variant="kpi" className={className} />
  }

  const accentClass = accent && accent !== "violet" ? `ui-kpi--${accent}` : ""

  return (
    <article className={`ui-kpi ${accentClass} ${className}`.trim()}>
      <div className="ui-kpi__top">
        <span className="ui-kpi__label">{label}</span>
        {badge}
      </div>
      <div className="ui-kpi__value" title={typeof value === "string" ? value : undefined}>
        {isNumeric ? displayValue.toLocaleString() : value}
      </div>
      {sparkline ? <div>{sparkline}</div> : null}
      {note ? <div className="ui-kpi__note">{note}</div> : null}
    </article>
  )
}
