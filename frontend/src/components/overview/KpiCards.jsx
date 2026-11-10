import React from "react"
import { KpiTile } from "../common/ui"

export function KpiCards({ stats = {}, loading = false }) {
  const cards = [
    {
      label: "Recent discoveries",
      value: stats.totalDiscoveries ?? 0,
      note: "Loaded in this view",
      accent: "violet",
    },
    {
      label: "High potential",
      value: stats.highPotential ?? 0,
      note: "Score 85+ in loaded results",
      accent: "cyan",
    },
    {
      label: "New in latest cycle",
      value: stats.newToday ?? 0,
      note: "Most recent completed cycle",
      accent: "indigo",
    },
    {
      label: "Knowledge documents",
      value: stats.totalDocuments ?? 0,
      note: "Indexed in your knowledge base",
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
