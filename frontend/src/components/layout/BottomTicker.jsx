import React, { useEffect, useState } from "react"
import { BoltIcon } from "../common/Icons"
import { StatusDot } from "../common/ui"

export function BottomTicker({
  lastRunText = "No cycles",
  version = "v2.0.0",
  insightText = "",
  runtimeLabel = "Infospica",
  runtimeStatus = "active",
  isOffline = false,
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
      className={`bottom-ticker ${isHidden ? "is-paused" : ""} ${isOffline ? "is-offline" : ""}`.trim()}
      data-paused={isHidden ? "true" : "false"}
      data-offline={isOffline ? "true" : "false"}
      role="status"
      aria-label="Live terminal telemetry strip"
    >
      <div className="ticker-left">
        <div className="ticker-badge">
          <BoltIcon size={13} color="currentColor" />
          <span>TELEMETRY</span>
        </div>
        {insightText ? (
          <>
            <span className="ticker-meta">•</span>
            <span className="ticker-copy">{insightText}</span>
          </>
        ) : null}
      </div>

      <div className="ticker-right">
        <StatusDot
          status={runtimeStatus}
          pulse={!isHidden && runtimeStatus === "active"}
          label={runtimeLabel}
        />
        <span className="ticker-meta">|</span>
        <span className="ticker-meta">Last Run: {lastRunText}</span>
        <span className="ticker-meta">|</span>
        <span className="ticker-meta">{isHidden ? "PAUSED" : version}</span>
      </div>
    </div>
  )
}
