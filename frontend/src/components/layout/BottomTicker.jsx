import React from "react"
import { BoltIcon } from "../common/Icons"
import { StatusDot } from "../common/ui"

export function BottomTicker({
  isSchedulerRunning = true,
  lastRunText = "2 min ago",
  version = "v2.0.0",
  insightText = "AI agents and MCP toolkits are trending with 2.4K+ new projects analyzed this week",
}) {
  return (
    <div className="bottom-ticker">
      <div className="ticker-left">
        <div className="ticker-badge">
          <BoltIcon size={13} color="currentColor" />
          <span>TELEMETRY</span>
        </div>
        <span className="ticker-meta">•</span>
        <span className="ticker-copy">{insightText}</span>
      </div>

      <div className="ticker-right">
        <StatusDot
          status={isSchedulerRunning ? "active" : "idle"}
          pulse={isSchedulerRunning}
          label={`Scheduler: ${isSchedulerRunning ? "Active" : "Stopped"}`}
        />
        <span className="ticker-meta">|</span>
        <span className="ticker-meta">Last Run: {lastRunText}</span>
        <span className="ticker-meta">|</span>
        <span className="ticker-meta">{version}</span>
      </div>
    </div>
  )
}
