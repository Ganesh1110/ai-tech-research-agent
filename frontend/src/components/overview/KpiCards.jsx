import React from "react"

export function KpiCards({ stats = {} }) {
  const cards = [
    { label: "Recent discoveries", value: stats.totalDiscoveries ?? 0, note: "Loaded in this view" },
    { label: "High potential", value: stats.highPotential ?? 0, note: "Score 85+ in loaded results" },
    { label: "New in latest cycle", value: stats.newToday ?? 0, note: "Most recent completed cycle" },
    { label: "Knowledge documents", value: stats.totalDocuments ?? 0, note: "Indexed in your knowledge base" },
  ]

  return (
    <section className="kpi-grid" aria-label="Workspace summary">
      {cards.map((card) => (
        <article className="summary-card" key={card.label}>
          <div className="summary-value">{Number(card.value).toLocaleString()}</div>
          <div className="summary-label">{card.label}</div>
          <div className="summary-note">{card.note}</div>
        </article>
      ))}
    </section>
  )
}
