import React from "react"
import { KpiTile } from "../common/ui"

export function KpiCards({ stats = {}, loading = false, backendReachable = null, hasCycles = false }) {
  const unknown = backendReachable === false
  const discoveryCount = stats.totalDiscoveries ?? 0
  const discoveriesCapped = discoveryCount >= 50
  const cards = [
    {
      label: "Recent discoveries",
      value: unknown ? "—" : discoveriesCapped ? `${discoveryCount}+` : discoveryCount,
      note: unknown
        ? "Unavailable"
        : discoveriesCapped
        ? `Showing latest ${discoveryCount} loaded`
        : "Loaded in this view",
      accent: "violet",
    },
    {
      label: "High potential",
      value: unknown ? "—" : stats.highPotential ?? 0,
      note: unknown
        ? "Unavailable"
        : discoveriesCapped
        ? `Score 85+ in latest ${discoveryCount}`
        : "Score 85+ in loaded results",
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
