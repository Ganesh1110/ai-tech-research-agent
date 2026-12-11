import React, { useState, useEffect, useCallback } from "react"
import {
  SidebarIcon,
  PanelRightIcon,
  SearchIcon,
  CommandIcon,
  PlayIcon,
  SquareIcon,
  BrainIcon,
  SparklesIcon,
  ClockIcon,
} from "../common/Icons"
import { VaultSidebar } from "./VaultSidebar"
import { WorkspaceTabs } from "./WorkspaceTabs"
import { ContextInspector } from "./ContextInspector"
import { CommandPalette } from "../common/CommandPalette"
import { PUBLIC_MODE, getSectionKicker, getTabMeta } from "./navigation"

export function AppShell({
  tabs,
  activeTab,
  onSelectTab,
  onCloseTab,
  onNewTab,
  children,
  healthData,
  backendReachable,
  schedulerStatus,
  onToggleScheduler,
  nextScanCountdown,
  vaultStats,
  totalDiscoveriesCount,
  onGlobalSearchSubmit,
}) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    return localStorage.getItem("obsidian_sidebar_collapsed") === "true"
  })
  const [inspectorOpen, setInspectorOpen] = useState(() => {
    const saved = localStorage.getItem("obsidian_inspector_open")
    return saved === null ? true : saved === "true"
  })
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false)

  // Toggle handlers with persistence
  const handleToggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev
      localStorage.setItem("obsidian_sidebar_collapsed", String(next))
      return next
    })
  }, [])

  const handleToggleInspector = useCallback(() => {
    setInspectorOpen((prev) => {
      const next = !prev
      localStorage.setItem("obsidian_inspector_open", String(next))
      return next
    })
  }, [])

  // Global hotkeys: Cmd+P (command palette), Cmd+\ (toggle sidebar), Cmd+B (toggle inspector)
  useEffect(() => {
    const handleKeyDown = (e) => {
      const isCmd = e.metaKey || e.ctrlKey
      if (isCmd && (e.key.toLowerCase() === "p" || e.key.toLowerCase() === "k")) {
        e.preventDefault()
        setCommandPaletteOpen((prev) => !prev)
      } else if (isCmd && e.key === "\\") {
        e.preventDefault()
        handleToggleSidebar()
      } else if (isCmd && e.key.toLowerCase() === "b") {
        e.preventDefault()
        handleToggleInspector()
      } else if (isCmd && e.key.toLowerCase() === "w" && tabs.length > 1) {
        e.preventDefault()
        onCloseTab(activeTab)
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [handleToggleSidebar, handleToggleInspector, onCloseTab, activeTab, tabs.length])

  const kicker = getSectionKicker(activeTab)
  const tabMeta = getTabMeta(activeTab)

  const isSchedulerRunning = Boolean(schedulerStatus?.running)

  return (
    <div className={`obsidian-app-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""} ${!inspectorOpen ? "inspector-collapsed" : ""}`}>
      {/* Top Obsidian Window Bar / Ribbon */}
      <header className="obsidian-titlebar">
        <div className="obsidian-titlebar__left">
          <button
            type="button"
            className="obsidian-icon-btn"
            onClick={handleToggleSidebar}
            title={sidebarCollapsed ? "Expand sidebar (⌘\\)" : "Collapse sidebar (⌘\\)"}
            aria-label="Toggle sidebar"
          >
            <SidebarIcon size={16} />
          </button>

          {/* Breadcrumbs */}
          <div className="obsidian-breadcrumbs">
            <span className="obsidian-breadcrumbs__root">AGENT VAULT</span>
            <span className="obsidian-breadcrumbs__divider">/</span>
            <span className="obsidian-breadcrumbs__section">{tabMeta.sectionLabel}</span>
            <span className="obsidian-breadcrumbs__divider">/</span>
            <span className="obsidian-breadcrumbs__current">{tabMeta.label}</span>
          </div>
        </div>

        {/* Global Quick Search / Command Palette Pill */}
        <div className="obsidian-titlebar__center">
          <button
            type="button"
            className="obsidian-search-trigger"
            onClick={() => setCommandPaletteOpen(true)}
            title="Open Command Palette (⌘P or ⌘K)"
          >
            <SearchIcon size={13} color="var(--obsidian-text-muted, #A0A3AD)" />
            <span className="obsidian-search-trigger__text">
              {PUBLIC_MODE ? "Search research pages..." : "Search vault & execute commands..."}
            </span>
            <kbd className="obsidian-kbd">⌘P</kbd>
          </button>
        </div>

        {/* Right Status Controls */}
        <div className="obsidian-titlebar__right">
          {/* Autonomous Scheduler Status (private mode only) */}
          {!PUBLIC_MODE && (
            <div className="obsidian-status-pill">
              <button
                type="button"
                className={`obsidian-scheduler-toggle ${isSchedulerRunning ? "is-running" : "is-paused"}`}
                onClick={onToggleScheduler}
                title={isSchedulerRunning ? "Autonomous engine active. Click to pause." : "Autonomous engine paused. Click to start."}
              >
                <span className="obsidian-pulse-dot" />
                <span className="obsidian-status-pill__label">
                  {isSchedulerRunning ? `Scanning (${nextScanCountdown})` : "Autonomous Paused"}
                </span>
                {isSchedulerRunning ? <SquareIcon size={10} /> : <PlayIcon size={10} />}
              </button>
            </div>
          )}

          {/* Runtime Chip */}
          <div className={`obsidian-runtime-chip ${backendReachable === false ? "is-offline" : ""}`}>
            <span className="obsidian-runtime-chip__dot" />
            <span className="obsidian-runtime-chip__text">
              {backendReachable === false
                ? "Backend Offline"
                : healthData?.llm_provider === "local"
                ? "Ollama Local"
                : "Infospica Cloud"}
            </span>
          </div>

          {/* Inspector Toggle */}
          <button
            type="button"
            className={`obsidian-icon-btn ${inspectorOpen ? "is-active" : ""}`}
            onClick={handleToggleInspector}
            title={inspectorOpen ? "Hide Inspector (⌘B)" : "Show Inspector (⌘B)"}
            aria-label="Toggle inspector"
          >
            <PanelRightIcon size={16} />
          </button>
        </div>
      </header>

      {/* 3-Column Obsidian Workspace Body */}
      <div className="obsidian-body">
        {/* Left Vault Sidebar */}
        <VaultSidebar
          currentTab={activeTab}
          onSelectTab={onSelectTab}
          collapsed={sidebarCollapsed}
          onToggleCollapse={handleToggleSidebar}
          vaultStats={vaultStats}
          healthData={healthData}
          newDiscoveriesCount={totalDiscoveriesCount}
        />

        {/* Center Main Workspace */}
        <main className="obsidian-workspace">
          <WorkspaceTabs
            tabs={tabs}
            activeTabId={activeTab}
            onSelectTab={onSelectTab}
            onCloseTab={onCloseTab}
            onNewTab={() => setCommandPaletteOpen(true)}
          />

          <div className="obsidian-workspace__content">
            {children}
          </div>
        </main>

        {/* Right Context Inspector */}
        <ContextInspector
          activeTab={activeTab}
          open={inspectorOpen}
          onToggle={handleToggleInspector}
          healthData={healthData}
          schedulerStatus={schedulerStatus}
          vaultStats={vaultStats}
          totalDiscoveriesCount={totalDiscoveriesCount}
          onNavigateToTab={onSelectTab}
        />
      </div>

      {/* Command Palette Modal */}
      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        onNavigate={onSelectTab}
        onToggleScheduler={onToggleScheduler}
        isSchedulerRunning={isSchedulerRunning}
      />
    </div>
  )
}
