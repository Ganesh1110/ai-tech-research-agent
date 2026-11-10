import React from "react"
import {
  BrainIcon,
  HomeIcon,
  SearchIcon,
  FlameIcon,
  CubeIcon,
  PaperIcon,
  PuzzleIcon,
  ChatIcon,
  CheckReportIcon,
  GraphIcon,
  MetricsIcon,
  SettingsIcon,
  RocketIcon,
  TrophyIcon,
  BlueprintIcon,
  LightbulbIcon,
  RadarIcon,
} from "../common/Icons"
import { StatusDot } from "../common/ui"

export const NAV_GROUPS = [
  { label: "Today", items: [{ id: "overview", label: "Overview", icon: HomeIcon }] },
  {
    label: "Discover",
    items: [
      { id: "discoveries", label: "Discoveries", icon: SearchIcon },
      { id: "problem_radar", label: "Problem radar", icon: RadarIcon },
      { id: "trending", label: "Tech & frameworks", icon: FlameIcon },
      { id: "models", label: "Models & datasets", icon: CubeIcon },
      { id: "papers", label: "Research papers", icon: PaperIcon },
      { id: "graph", label: "Knowledge graph", icon: GraphIcon },
    ],
  },
  {
    label: "Think",
    items: [
      { id: "brainstorming", label: "Brainstorm", icon: ChatIcon },
      { id: "feasibility", label: "Feasibility", icon: CheckReportIcon },
      { id: "idea_vault", label: "Idea vault", icon: LightbulbIcon },
    ],
  },
  {
    label: "Build",
    items: [
      { id: "startup_studio", label: "Startup studio", icon: RocketIcon },
      { id: "product_lab", label: "Product lab", icon: BlueprintIcon },
    ],
  },
  {
    label: "Grow",
    items: [
      { id: "growth_center", label: "Growth center", icon: TrophyIcon },
      { id: "skills", label: "Skills & MCP", icon: PuzzleIcon },
    ],
  },
  {
    label: "System",
    items: [
      { id: "metrics", label: "Activity", icon: MetricsIcon },
      { id: "settings", label: "Settings", icon: SettingsIcon },
    ],
  },
]

export const NAV_ITEMS = NAV_GROUPS.flatMap((group) => group.items)

const MOBILE_PRIMARY_IDS = new Set(["overview", "discoveries", "problem_radar", "idea_vault"])

export function MobileNavigation({ currentTab, onSelectTab }) {
  const [moreOpen, setMoreOpen] = React.useState(false)
  const primaryItems = NAV_ITEMS.filter((item) => MOBILE_PRIMARY_IDS.has(item.id))
  const moreItems = NAV_ITEMS.filter((item) => !MOBILE_PRIMARY_IDS.has(item.id))

  React.useEffect(() => {
    if (!moreOpen) return undefined
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setMoreOpen(false)
    }
    window.addEventListener("keydown", closeOnEscape)
    return () => window.removeEventListener("keydown", closeOnEscape)
  }, [moreOpen])

  return (
    <>
      {moreOpen && (
        <div
          id="mobile-more"
          className="mobile-more-panel"
          role="dialog"
          aria-modal="true"
          aria-label="All sections"
        >
          {moreItems.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.id}
                type="button"
                aria-current={currentTab === item.id ? "page" : undefined}
                onClick={() => {
                  onSelectTab(item.id)
                  setMoreOpen(false)
                }}
              >
                <Icon size={16} aria-hidden="true" /> {item.label}
              </button>
            )
          })}
        </div>
      )}
      <nav className="mobile-navigation" aria-label="Primary navigation">
        {primaryItems.map((item) => {
          const Icon = item.icon
          return (
            <button
              key={item.id}
              type="button"
              aria-current={currentTab === item.id ? "page" : undefined}
              onClick={() => {
                onSelectTab(item.id)
                setMoreOpen(false)
              }}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          )
        })}
        <button
          type="button"
          aria-expanded={moreOpen}
          aria-current={moreItems.some((item) => item.id === currentTab) ? "page" : undefined}
          aria-controls={moreOpen ? "mobile-more" : undefined}
          onClick={() => setMoreOpen((open) => !open)}
        >
          <span aria-hidden="true">•••</span>
          <span>More</span>
        </button>
      </nav>
    </>
  )
}

export function Sidebar({ currentTab, onSelectTab, healthData }) {
  const isOnline = healthData?.ollama_available ?? null
  const modelName = healthData?.ollama_model || "Runtime status unavailable"
  const runtimeStatus = isOnline === null ? "idle" : isOnline ? "active" : "error"
  const runtimeLabel =
    isOnline === null
      ? "Checking runtime"
      : isOnline
      ? healthData?.llm_provider === "local"
        ? "Local Ollama"
        : "Infospica Cloud"
      : "System Offline"

  return (
    <aside className="sidebar" aria-label="Main navigation">
      <div className="sidebar-brand">
        <div className="sidebar-brand-mark" aria-hidden="true">
          <BrainIcon size={22} color="currentColor" />
        </div>
        <div className="sidebar-text">
          <h2 className="sidebar-brand-title">AI Research Intelligence</h2>
          <span className="sidebar-brand-sub">Personal AI Tech Agent</span>
        </div>
      </div>

      <nav className="sidebar-nav" aria-label="Navigation">
        {NAV_GROUPS.map((group) => (
          <div className="sidebar-group" key={group.label}>
            <div className="sidebar-group-label">{group.label}</div>
            {group.items.map((item) => {
              const Icon = item.icon
              const isActive = currentTab === item.id

              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  aria-label={item.label}
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => onSelectTab(item.id)}
                  className="sidebar-nav-item"
                >
                  <Icon size={18} color="currentColor" />
                  <span className="sidebar-text">{item.label}</span>
                </button>
              )
            })}
          </div>
        ))}
      </nav>

      <button
        type="button"
        className="sidebar-runtime-card"
        onClick={() => onSelectTab?.("settings")}
        aria-label="Open runtime settings"
        title="Click to manage LLM runtime (Infospica Cloud vs Local System Ollama) in Settings"
      >
        <div className="sidebar-runtime-top">
          <StatusDot status={runtimeStatus} pulse={isOnline === true} label={runtimeLabel} />
          <span className="sidebar-runtime-mode">
            {healthData?.llm_provider === "local" ? "LOCAL" : "CLOUD"}
          </span>
        </div>
        <div className="sidebar-runtime-model">{modelName}</div>
      </button>
    </aside>
  )
}
