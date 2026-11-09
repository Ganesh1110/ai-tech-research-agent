import React, { useEffect, useRef } from "react"
import { SearchIcon, ClockIcon, PlayIcon, SquareIcon } from "../common/Icons"

export function Header({
  searchQuery,
  onSearchChange,
  isSchedulerRunning,
  onToggleScheduler,
  nextScanCountdown = "3m 45s",
  activeTabLabel = "Overview",
  onSearchSubmit,
}) {
  const searchRef = useRef(null)

  useEffect(() => {
    const focusSearch = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        searchRef.current?.focus()
      }
      if (event.key === "Escape" && document.activeElement === searchRef.current) {
        searchRef.current?.blur()
      }
    }
    window.addEventListener("keydown", focusSearch)
    return () => window.removeEventListener("keydown", focusSearch)
  }, [])

  return (
    <header className="header">
      {/* Search Bar */}
      <form
        className="header-search"
        role="search"
        aria-label="Search research and founder workspace"
        onSubmit={(event) => { event.preventDefault(); onSearchSubmit?.(searchQuery) }}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          background: "rgba(13, 23, 42, 0.85)",
          border: `1px solid var(--color-border)`,
          borderRadius: "var(--radius-md)",
          padding: "8px 14px",
          width: "min(460px, 44vw)",
          maxWidth: "100%",
        }}
      >
        <SearchIcon size={16} color="var(--text-muted)" aria-hidden="true" />
        <input
          ref={searchRef}
          type="text"
          aria-label="Search discoveries"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search discoveries…"
          style={{
            background: "transparent",
            border: "none",
            color: "var(--color-foreground)",
            fontSize: 13,
            width: "100%",
          }}
        />
        <kbd className="search-shortcut">⌘ K</kbd>
        <button type="submit" className="header-search-submit" aria-label="Search">
          Search
        </button>
      </form>

      {/* Right Controls */}
      <div className="header-controls" style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {/* Autonomous Scheduler Status & Toggle */}
        <button
          onClick={onToggleScheduler}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            background: isSchedulerRunning
              ? "rgba(16, 185, 129, 0.12)"
              : "rgba(244, 63, 94, 0.12)",
            border: `1px solid ${isSchedulerRunning ? "rgba(16, 185, 129, 0.3)" : "rgba(244, 63, 94, 0.3)"}`,
            borderRadius: "var(--radius-full)",
            padding: "5px 12px",
            color: isSchedulerRunning ? "var(--color-accent)" : "var(--accent-rose)",
            fontSize: 12,
            fontWeight: 600,
            cursor: "pointer",
            transition: "all 0.2s ease",
            minHeight: 44, /* touch target */
          }}
          title={isSchedulerRunning ? "Stop autonomous research" : "Start autonomous research"}
          aria-label={isSchedulerRunning ? "Stop autonomous research" : "Start autonomous research"}
        >
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: "50%",
              background: isSchedulerRunning ? "var(--color-accent)" : "var(--accent-rose)",
              boxShadow: isSchedulerRunning ? "0 0 8px #22c55e" : "0 0 8px #f43f5e",
            }}
          />
          <span className="scheduler-label">{isSchedulerRunning ? "Research active" : "Research paused"}</span>
          {isSchedulerRunning ? (
            <SquareIcon size={10} color="var(--color-accent)" />
          ) : (
            <PlayIcon size={10} color="var(--accent-rose)" />
          )}
        </button>

        {/* Next Scan Countdown */}
        {isSchedulerRunning && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              background: "rgba(255, 255, 255, 0.04)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-full)",
              padding: "5px 12px",
              fontSize: 12,
              color: "var(--text-dim)",
            }}
          >
            <ClockIcon size={13} color="var(--accent-cyan)" />
            <span>Next scan: <strong style={{ color: "var(--color-foreground)" }}>{nextScanCountdown}</strong></span>
          </div>
        )}

        <span className="header-page-label">{activeTabLabel.replaceAll("_", " ")}</span>
      </div>
    </header>
  )
}
