import React, { useEffect, useRef } from "react"
import {
  BrainIcon,
  SearchIcon,
  ClockIcon,
  PlayIcon,
  SquareIcon,
  SettingsIcon,
} from "../common/Icons"
import { Button, Pill, StatusDot } from "../common/ui"
import { TopPillNav } from "./TopPillNav"

export function Header({
  currentTab,
  onSelectTab,
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  isSchedulerRunning,
  onToggleScheduler,
  nextScanCountdown = "3m 45s",
  healthData,
  backendReachable,
  drawerOpen,
  onToggleDrawer,
  drawerTriggerRef,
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

  // Derive LLM runtime chip state strictly from already-loaded healthData
  const isChecking = healthData === null && backendReachable === null
  const isReachable = Boolean(healthData?.ollama_available) && backendReachable !== false
  const isFallback =
    backendReachable === false ||
    (healthData !== null && !healthData?.ollama_available) ||
    Boolean(healthData?.fallback)

  const providerName =
    healthData?.llm_provider === "local"
      ? "Local Ollama"
      : healthData?.llm_provider === "custom"
      ? "Custom LLM"
      : "Infospica"

  const modelName = healthData?.ollama_model || (isFallback ? "heuristic" : "checking…")

  const runtimeDotStatus = isChecking
    ? "idle"
    : isFallback
    ? "warning"
    : isReachable
    ? "active"
    : "error"

  return (
    <header className="shell-header">
      <div className="shell-header__top">
        <div className="shell-header__left">
          <button
            ref={drawerTriggerRef}
            type="button"
            className="shell-drawer-trigger"
            aria-label={drawerOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={drawerOpen}
            aria-controls="shell-mobile-drawer"
            onClick={onToggleDrawer}
          >
            <span aria-hidden="true">☰</span>
          </button>

          <button
            type="button"
            className="shell-brand-btn"
            onClick={() => onSelectTab?.("overview")}
            aria-label="Go to Overview"
          >
            <span className="shell-brand__mark" aria-hidden="true">
              <BrainIcon size={18} />
            </span>
            <span className="shell-brand__text">
              <span className="shell-brand__name">AI Research</span>
              <span className="shell-brand__sub">Command OS</span>
            </span>
          </button>
        </div>

        <form
          className="header-search"
          role="search"
          aria-label="Search research and founder workspace"
          onSubmit={(event) => {
            event.preventDefault()
            onSearchSubmit?.(searchQuery)
          }}
        >
          <SearchIcon size={15} color="var(--text-faint)" aria-hidden="true" />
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
          {/* LLM Runtime Chip */}
          <button
            type="button"
            className={`runtime-chip ${isFallback ? "is-fallback" : ""}`.trim()}
            onClick={() => onSelectTab?.("settings")}
            title="Manage LLM runtime profile in Settings"
            aria-label={`LLM runtime: ${providerName}, model ${modelName}${isFallback ? ", fallback heuristic active" : ""}`}
          >
            <StatusDot
              status={runtimeDotStatus}
              pulse={isReachable && !isFallback}
              label={providerName}
            />
            <span className="runtime-chip__model">{modelName}</span>
            {isFallback ? (
              <Pill tone="warning">Fallback</Pill>
            ) : null}
          </button>

          {/* Scheduler Status Chip */}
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
              label={isSchedulerRunning ? "Active" : "Paused"}
            />
            {isSchedulerRunning ? (
              <SquareIcon size={10} color="var(--success-text)" />
            ) : (
              <PlayIcon size={10} color="var(--danger-text)" />
            )}
          </Button>

          {isSchedulerRunning && (
            <div className="header-countdown" title="Next autonomous cycle">
              <ClockIcon size={13} color="var(--cyan)" />
              <strong>{nextScanCountdown}</strong>
            </div>
          )}

          {/* Quick Settings Trigger */}
          <Button
            variant={currentTab === "settings" ? "primary" : "ghost"}
            size="sm"
            pill
            onClick={() => onSelectTab?.("settings")}
            aria-label="Open settings"
            aria-current={currentTab === "settings" ? "page" : undefined}
            title="Settings"
          >
            <SettingsIcon size={15} />
          </Button>
        </div>
      </div>

      {/* Desktop (>= 1024px) Product Loop Top Pill Navigation */}
      <div className="shell-header__nav">
        <TopPillNav currentTab={currentTab} onSelectTab={onSelectTab} />
      </div>
    </header>
  )
}
