import React, { useEffect, useState } from "react"
import { BoltIcon } from "../common/Icons"
import { StatusDot } from "../common/ui"

export function BottomTicker({
  isSchedulerRunning = false,
  lastRunText = "Idle",
  version = "v2.0.0",
  insightText = "AI agents and MCP toolkits indexed across GitHub, arXiv, RSS, and HN",
  runtimeLabel = "Infospica",
  runtimeStatus = "active",
}) {
  const [isHidden, setIsHidden] = useState(
    typeof document !== "undefined" ? document.visibilityState === "hidden" : false
  )

  useEffect(() => {
    const onVisibilityChange = () => {
      setIsHidden(document.visibilityState === "hidden")
    }
    document.addEventListener("visibilitychange", onVisibilityChange)
    return () => document.removeEventListener("visibilitychange", onVisibilityChange)
  }, [])

  return (
    <div
      className={`bottom-ticker ${isHidden ? "is-paused" : ""}`.trim()}
      data-paused={isHidden ? "true" : "false"}
      role="status"
      aria-label="Live terminal telemetry strip"
    >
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
          status={runtimeStatus}
          pulse={!isHidden && runtimeStatus === "active"}
          label={runtimeLabel}
        />
        <span className="ticker-meta">|</span>
        <StatusDot
          status={isSchedulerRunning ? "active" : "idle"}
          pulse={!isHidden && isSchedulerRunning}
          label={`Scheduler: ${isSchedulerRunning ? "Active" : "Paused"}`}
        />
        <span className="ticker-meta">|</span>
        <span className="ticker-meta">Last Run: {lastRunText}</span>
        <span className="ticker-meta">|</span>
        <span className="ticker-meta">{isHidden ? "PAUSED" : version}</span>
      </div>
    </div>
  )
}
