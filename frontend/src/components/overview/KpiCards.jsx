import React from "react"
import { KpiTile } from "../common/ui"

export function KpiCards({ stats = {}, loading = false, backendReachable = null, hasCycles = false }) {
  const unknown = backendReachable === false
  const cards = [
    {
      label: "Recent discoveries",
      value: unknown ? "—" : stats.totalDiscoveries ?? 0,
      note: unknown ? "Unavailable" : "Loaded in this view",
      accent: "violet",
    },
    {
      label: "High potential",
      value: unknown ? "—" : stats.highPotential ?? 0,
      note: unknown ? "Unavailable" : "Score 85+ in loaded results",
      accent: "cyan",
    },
    {
      label: "New in latest cycle",
      value: unknown || !hasCycles ? "—" : stats.newToday ?? 0,
      note: unknown ? "Unavailable" : hasCycles ? "Most recent completed cycle" : "No cycle recorded yet",
      accent: "indigo",
    },
    {
      label: "Knowledge documents",
      value: unknown ? "—" : stats.totalDocuments ?? 0,
      note: unknown ? "Unavailable" : "Indexed in your knowledge base",
      accent: "magenta",
    },
  ]

  return (
    <section className="kpi-grid" aria-label="Workspace summary">
      {cards.map((card) => (
        <KpiTile
          key={card.label}
          label={card.label}
          value={card.value}
          note={card.note}
          accent={card.accent}
          loading={loading}
        />
      ))}
    </section>
  )
}
