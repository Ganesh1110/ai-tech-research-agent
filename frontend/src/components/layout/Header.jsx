import React, { useEffect, useRef } from "react"
import {
  BrainIcon,
  SearchIcon,
  ClockIcon,
  PlayIcon,
  SquareIcon,
  SettingsIcon,
  AlertCircleIcon,
  SparklesIcon,
  XIcon,
} from "../common/Icons"
import { Button, Pill, StatusDot } from "../common/ui"
import { TopPillNav } from "./TopPillNav"
import { getWorkerStateMeta } from "../../utils/worker"

export function getRuntimeChipState(healthData, backendReachable) {
  if (backendReachable === false) {
    return {
      kind: "backend_unreachable",
      dotStatus: "error",
      pulse: false,
      label: "Backend offline",
      detail: "API unreachable",
      pillTone: "danger",
      pillText: "Offline",
      className: "is-offline",
    }
  }

  if (healthData === null) {
    return {
      kind: "checking",
      dotStatus: "idle",
      pulse: false,
      label: "Checking runtime",
      detail: "probing…",
      pillTone: null,
      pillText: null,
      className: "",
    }
  }

  const providerName =
    healthData.llm_provider === "local"
      ? "Local Ollama"
      : healthData.llm_provider === "custom"
      ? "Custom LLM"
      : "Infospica"

  if (!healthData.ollama_available) {
    return {
      kind: "llm_unreachable",
      dotStatus: "warning",
      pulse: false,
      label: "LLM unreachable",
      detail: healthData.ollama_model || providerName,
      pillTone: "warning",
      pillText: "Unreachable",
      className: "is-unreachable",
    }
  }

  return {
    kind: "llm_reachable",
    dotStatus: "active",
    pulse: true,
    label: providerName,
    detail: healthData.ollama_model || "ready",
    pillTone: null,
    pillText: null,
    className: "",
  }
}

export function Header({
  currentTab,
  onSelectTab,
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  isSchedulerRunning,
  schedulerKnown = true,
  worker = null,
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

  const runtime = getRuntimeChipState(healthData, backendReachable)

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
          <Button
            variant="ghost"
            size="sm"
            pill
            className="header-mobile-search-btn"
            onClick={() => onToggleDrawer?.("search")}
            aria-label="Open workspace search"
            title="Search discoveries"
          >
            <SearchIcon size={15} />
          </Button>

          <button
            type="button"
            className={`runtime-chip ${runtime.className}`.trim()}
            data-runtime-state={runtime.kind}
            onClick={() => onSelectTab?.("settings")}
            title="Manage LLM runtime profile in Settings"
            aria-label={`Runtime status: ${runtime.label} (${runtime.detail})`}
          >
            {runtime.kind === "backend_unreachable" ? (
              <XIcon size={13} color="var(--danger-text)" />
            ) : runtime.kind === "llm_unreachable" ? (
              <AlertCircleIcon size={13} color="var(--warning-text)" />
            ) : (
              <SparklesIcon size={13} color="var(--cyan)" />
            )}
            <StatusDot
              status={runtime.dotStatus}
              pulse={runtime.pulse}
              label={runtime.label}
            />
            <span className="runtime-chip__model">{runtime.detail}</span>
            {runtime.pillText ? (
              <Pill tone={runtime.pillTone}>{runtime.pillText}</Pill>
            ) : null}
          </button>

          {(() => {
            const isUnknown = backendReachable === false || !schedulerKnown || isSchedulerRunning == null
            if (isUnknown) {
              return (
                <Button
                  variant="secondary"
                  size="sm"
                  pill
                  disabled
                  title="Scheduler state unavailable while backend is offline — Worker: unknown"
                  aria-label="Scheduler status unknown (backend offline)"
                >
                  <StatusDot status="idle" pulse={false} label="Unknown" />
                </Button>
              )
            }
            const workerMeta = getWorkerStateMeta(worker)
            const actionLabel = isSchedulerRunning ? "Stop scheduler" : "Start scheduler"
            const workerDetail =
              workerMeta.state === "unknown"
                ? "Worker: unknown"
                : `Worker: ${workerMeta.state}${workerMeta.reason ? ` (${workerMeta.reason})` : ""}`
            const tooltip = `${actionLabel} — ${workerDetail}`
            const dotStatus = isSchedulerRunning
              ? workerMeta.state === "blocked"
                ? "warning"
                : "active"
              : workerMeta.state === "disabled"
              ? "idle"
              : "warning"
            const chipLabel = isSchedulerRunning
              ? workerMeta.state === "blocked"
                ? "Active · Blocked"
                : "Active"
              : workerMeta.state === "blocked"
              ? "Blocked"
              : workerMeta.state === "disabled"
              ? "Disabled"
              : "Paused"
            const btnVariant = isSchedulerRunning
              ? "secondary"
              : workerMeta.state === "disabled"
              ? "secondary"
              : "warning"
            return (
              <Button
                variant={btnVariant}
                size="sm"
                pill
                onClick={onToggleScheduler}
                title={tooltip}
                aria-label={tooltip}
              >
                <StatusDot
                  status={dotStatus}
                  pulse={isSchedulerRunning && workerMeta.state !== "blocked"}
                  label={chipLabel}
                />
                <span className="header-scheduler-action">
                  {isSchedulerRunning ? (
                    <>
                      <SquareIcon size={10} color="var(--danger-text)" aria-hidden="true" />
                      <span>Stop</span>
                    </>
                  ) : (
                    <>
                      <PlayIcon size={10} color="var(--warning-text)" aria-hidden="true" />
                      <span>Start</span>
                    </>
                  )}
                </span>
              </Button>
            )
          })()}

          {schedulerKnown && backendReachable !== false && isSchedulerRunning && (
            <div className="header-countdown" title="Time until next autonomous cycle">
              <ClockIcon size={13} color="var(--cyan)" aria-hidden="true" />
              <span className="header-countdown__prefix">Next cycle</span>
              <strong>{nextScanCountdown}</strong>
            </div>
          )}

          <Button
            variant={currentTab === "settings" ? "primary" : "ghost"}
            size="sm"
            pill
            className="header-settings-btn"
            onClick={() => onSelectTab?.("settings")}
            aria-label="Open settings"
            aria-current={currentTab === "settings" ? "page" : undefined}
            title="Settings"
          >
            <SettingsIcon size={15} />
          </Button>
        </div>
      </div>

      <div className="shell-header__nav">
        <TopPillNav currentTab={currentTab} onSelectTab={onSelectTab} />
      </div>
    </header>
  )
}
