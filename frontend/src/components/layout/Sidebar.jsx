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

export const NAV_GROUPS = [
  { label: "Today", items: [{ id: "overview", label: "Overview", icon: HomeIcon }] },
  { label: "Discover", items: [
    { id: "discoveries", label: "Discoveries", icon: SearchIcon },
    { id: "problem_radar", label: "Problem radar", icon: RadarIcon },
    { id: "trending", label: "Tech & frameworks", icon: FlameIcon },
    { id: "models", label: "Models & datasets", icon: CubeIcon },
    { id: "papers", label: "Research papers", icon: PaperIcon },
    { id: "graph", label: "Knowledge graph", icon: GraphIcon },
  ] },
  { label: "Think", items: [
    { id: "brainstorming", label: "Brainstorm", icon: ChatIcon },
    { id: "feasibility", label: "Feasibility", icon: CheckReportIcon },
    { id: "idea_vault", label: "Idea vault", icon: LightbulbIcon },
  ] },
  { label: "Build", items: [
    { id: "startup_studio", label: "Startup studio", icon: RocketIcon },
    { id: "product_lab", label: "Product lab", icon: BlueprintIcon },
  ] },
  { label: "Grow", items: [
    { id: "growth_center", label: "Growth center", icon: TrophyIcon },
    { id: "skills", label: "Skills & MCP", icon: PuzzleIcon },
  ] },
  { label: "System", items: [
    { id: "metrics", label: "Activity", icon: MetricsIcon },
    { id: "settings", label: "Settings", icon: SettingsIcon },
  ] },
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
        <div id="mobile-more" className="mobile-more-panel" role="dialog" aria-modal="true" aria-label="All sections">
          {moreItems.map((item) => {
            const Icon = item.icon
            return (
              <button key={item.id} type="button" aria-current={currentTab === item.id ? "page" : undefined}
                onClick={() => { onSelectTab(item.id); setMoreOpen(false) }}>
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
            <button key={item.id} type="button" aria-current={currentTab === item.id ? "page" : undefined}
              onClick={() => { onSelectTab(item.id); setMoreOpen(false) }}>
              <Icon size={18} aria-hidden="true" /><span>{item.label}</span>
            </button>
          )
        })}
        <button type="button" aria-expanded={moreOpen} aria-current={moreItems.some((item) => item.id === currentTab) ? "page" : undefined} aria-controls={moreOpen ? "mobile-more" : undefined}
          onClick={() => setMoreOpen((open) => !open)}>
          <span aria-hidden="true">•••</span><span>More</span>
        </button>
      </nav>
    </>
  )
}

export function Sidebar({ currentTab, onSelectTab, healthData }) {
  const isOnline = healthData?.ollama_available ?? null
  const modelName = healthData?.ollama_model || "Runtime status unavailable"
  return (
    <aside className="sidebar" aria-label="Main navigation">
      {/* Brand Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: "8px 4px 24px 4px",
          borderBottom: `1px solid var(--color-border)`,
          marginBottom: "var(--space-6)",
        }}
      >
        <div
          style={{
            width: 42,
            height: 42,
            borderRadius: "var(--radius-md)",
            background: "linear-gradient(135deg, rgba(139, 92, 246, 0.3) 0%, rgba(0, 240, 255, 0.3) 100%)",
            border: `1px solid rgba(139, 92, 246, 0.5)`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 0 16px rgba(139, 92, 246, 0.4)",
          }}
        >
          <BrainIcon size={24} color="#00f0ff" />
        </div>
        <div className="sidebar-text">
          <h2
            style={{
              fontSize: 15,
              fontWeight: 700,
              color: "var(--color-foreground)",
              letterSpacing: -0.2,
              lineHeight: 1.2,
            }}
          >
            AI Research Intelligence
          </h2>
          <span
            style={{
              fontSize: 11,
              color: "var(--text-muted)",
              fontWeight: 400,
            }}
          >
            Personal AI Tech Agent
          </span>
        </div>
      </div>

      {/* Navigation List */}
      <nav
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          gap: 4,
          overflowY: "auto",
        }}
        aria-label="Navigation"
      >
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
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: `var(--space-3) var(--space-4)`,
                borderRadius: "var(--radius-md)",
                border: "none",
                background: isActive
                  ? "linear-gradient(135deg, #7c3aed 0%, #6366f1 100%)"
                  : "transparent",
                color: isActive ? "#ffffff" : "var(--text-dim)",
                fontWeight: isActive ? 600 : 500,
                fontSize: 13.5,
                cursor: "pointer",
                textAlign: "left",
                transition: "all 0.15s ease",
                boxShadow: isActive ? "0 0 16px rgba(124, 58, 237, 0.45)" : "none",
                width: "100%",
                minHeight: 44, /* touch target */
              }}
              onMouseEnter={(e) => {
                if (!isActive) {
                  e.currentTarget.style.background = "rgba(255, 255, 255, 0.05)"
                  e.currentTarget.style.color = "var(--text-main)"
                }
              }}
              onMouseLeave={(e) => {
                if (!isActive) {
                  e.currentTarget.style.background = "transparent"
                  e.currentTarget.style.color = "var(--text-dim)"
                }
              }}
            >
              <Icon size={18} color={isActive ? "#ffffff" : "currentColor"} />
              <span className="sidebar-text">{item.label}</span>
            </button>
          )
            })}
          </div>
        ))}
      </nav>

      {/* Bottom System Status Widget */}
      <button
        type="button"
        className="glass-panel"
        onClick={() => onSelectTab?.("settings")}
        aria-label="Open runtime settings"
        title="Click to manage LLM runtime (Infospica Cloud vs Local System Ollama) in Settings"
        style={{
          padding: 12,
          borderRadius: "var(--radius-lg)",
          marginTop: 12,
          background: "rgba(10, 15, 28, 0.8)",
          cursor: "pointer",
          transition: "all 0.15s ease",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                background: isOnline === null ? "var(--text-muted)" : isOnline ? "var(--color-accent)" : "var(--color-destructive)",
              }}
            />
            <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--color-foreground)" }}>
              {isOnline === null ? "Checking runtime" : isOnline ? (healthData?.llm_provider === "local" ? "Local Ollama" : "Infospica Cloud") : "System Offline"}
            </span>
          </div>
          <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
            {healthData?.llm_provider === "local" ? "💻 Local" : "☁️ Cloud"}
          </span>
        </div>
        <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginBottom: 8, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {modelName}
        </div>
      </button>
    </aside>
  )
}
