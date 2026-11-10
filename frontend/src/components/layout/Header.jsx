import React, { useEffect, useRef } from "react"
import { SearchIcon, ClockIcon, PlayIcon, SquareIcon } from "../common/Icons"
import { Button, StatusDot } from "../common/ui"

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
      <form
        className="header-search"
        role="search"
        aria-label="Search research and founder workspace"
        onSubmit={(event) => {
          event.preventDefault()
          onSearchSubmit?.(searchQuery)
        }}
      >
        <SearchIcon size={16} color="var(--text-faint)" aria-hidden="true" />
        <input
          ref={searchRef}
          type="text"
          aria-label="Search discoveries"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search discoveries…"
        />
        <kbd className="search-shortcut">⌘ K</kbd>
        <button type="submit" className="header-search-submit" aria-label="Search">
          Search
        </button>
      </form>

      <div className="header-controls">
        <Button
          variant={isSchedulerRunning ? "secondary" : "danger"}
          size="sm"
          pill
          onClick={onToggleScheduler}
          title={isSchedulerRunning ? "Stop autonomous research" : "Start autonomous research"}
          aria-label={isSchedulerRunning ? "Stop autonomous research" : "Start autonomous research"}
        >
          <StatusDot
            status={isSchedulerRunning ? "active" : "paused"}
            pulse={isSchedulerRunning}
            label={isSchedulerRunning ? "Research active" : "Research paused"}
          />
          {isSchedulerRunning ? (
            <SquareIcon size={10} color="var(--success-text)" />
          ) : (
            <PlayIcon size={10} color="var(--danger-text)" />
          )}
        </Button>

        {isSchedulerRunning && (
          <div className="header-countdown">
            <ClockIcon size={13} color="var(--cyan)" />
            <span>
              Next scan: <strong>{nextScanCountdown}</strong>
            </span>
          </div>
        )}

        <span className="header-page-label">{activeTabLabel.replaceAll("_", " ")}</span>
      </div>
    </header>
  )
}
