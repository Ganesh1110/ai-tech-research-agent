import React, { memo, useMemo } from "react"
import { ErrorState, Pill, Skeleton, StatusDot } from "../common/ui"

function countBySource(discoveries, sourceName) {
  const target = sourceName.toLowerCase()
  return discoveries.filter((d) => (d.source || "").toLowerCase() === target).length
}

function buildHubModel({
  stats,
  schedulerStatus,
  discoveries,
  cycles,
  recentJobs,
  briefing,
  healthData,
  kbStatsData,
  backendReachable,
}) {
  const isRunning = Boolean(schedulerStatus?.running)
  const pendingJobs = recentJobs.filter((j) => j.status === "pending" || j.status === "running").length
  const totalDocs = kbStatsData?.total_documents ?? stats?.totalDocuments ?? 0
  const embeddedChunks = kbStatsData?.embedded_chunks ?? 0

  const githubCount = countBySource(discoveries, "github")
  const arxivCount = countBySource(discoveries, "arxiv")
  const rssCount = countBySource(discoveries, "rss")
  const hnCount = countBySource(discoveries, "hackernews")
  const redditCount = countBySource(discoveries, "reddit")

  const runtimeOnline = Boolean(healthData?.ollama_available) && backendReachable !== false
  const runtimeProvider =
    healthData?.llm_provider === "local"
      ? "Local Ollama"
      : healthData?.llm_provider === "custom"
      ? "Custom LLM"
      : "Ollama / Infospica"

  const runtimeStatus =
    backendReachable === false
      ? "error"
      : healthData && !healthData.ollama_available
      ? "warning"
      : runtimeOnline
      ? "active"
      : "idle"

  const runtimeValue =
    backendReachable === false
      ? "offline"
      : healthData && !healthData.ollama_available
      ? "unreachable"
      : healthData?.ollama_model || "no data"

  const inputs = [
    {
      id: "github",
      label: "GitHub",
      tab: "discoveries",
      countText: githubCount > 0 ? `${githubCount} items` : "no data",
      status: githubCount > 0 ? "active" : "idle",
      tone: "cyan",
      y: 50,
    },
    {
      id: "arxiv",
      label: "arXiv",
      tab: "papers",
      countText: arxivCount > 0 ? `${arxivCount} papers` : "no data",
      status: arxivCount > 0 ? "active" : "idle",
      tone: "violet",
      y: 122,
    },
    {
      id: "rss",
      label: "RSS",
      tab: "discoveries",
      countText: rssCount > 0 ? `${rssCount} items` : "no data",
      status: rssCount > 0 ? "active" : "idle",
      tone: "indigo",
      y: 194,
    },
    {
      id: "hn",
      label: "Hacker News",
      tab: "problem_radar",
      countText: hnCount > 0 ? `${hnCount} signals` : "no data",
      status: hnCount > 0 ? "active" : "idle",
      tone: "magenta",
      y: 266,
    },
    {
      id: "reddit",
      label: "Reddit",
      tab: "problem_radar",
      countText: redditCount > 0 ? `${redditCount} signals` : "no data",
      status: redditCount > 0 ? "active" : "idle",
      tone: "magenta",
      y: 338,
    },
    {
      id: "ollama",
      label: runtimeProvider,
      tab: "settings",
      countText: runtimeValue,
      status: runtimeStatus,
      tone: "cyan",
      y: 410,
    },
  ]

  const topNodes = [
    {
      id: "memory",
      label: "Memory",
      tab: "graph",
      countText: totalDocs > 0 ? `${totalDocs} docs` : "no data",
      status: totalDocs > 0 ? "active" : "idle",
      x: 350,
    },
    {
      id: "tools",
      label: "Tools",
      tab: "skills",
      countText: "no data",
      status: "idle",
      x: 500,
    },
    {
      id: "vector_store",
      label: "Vector Store",
      tab: "graph",
      countText: embeddedChunks > 0 ? `${embeddedChunks} vectors` : "no data",
      status: embeddedChunks > 0 ? "active" : "idle",
      x: 650,
    },
  ]

  const oppCount = briefing?.top_opportunities?.length || 0
  const hasBlueprint = Boolean(briefing?.recommended_mvp?.name)
  const hasSkill = Boolean(briefing?.skill_focus?.skill_name)

  const outputs = [
    {
      id: "ideas",
      label: "Ideas",
      tab: "idea_vault",
      countText: "no data",
      status: "idle",
      tone: "violet",
      y: 66,
    },
    {
      id: "opportunities",
      label: "Opportunities",
      tab: "startup_studio",
      countText: oppCount > 0 ? `${oppCount} in brief` : "no data",
      status: oppCount > 0 ? "active" : "idle",
      tone: "cyan",
      y: 160,
    },
    {
      id: "blueprints",
      label: "Blueprints",
      tab: "product_lab",
      countText: hasBlueprint ? "1 MVP ready" : "no data",
      status: hasBlueprint ? "active" : "idle",
      tone: "indigo",
      y: 254,
    },
    {
      id: "briefing",
      label: "Briefing",
      tab: "startup_studio",
      countText: briefing?.week_identifier || "no data",
      status: briefing ? "active" : "idle",
      tone: "magenta",
      y: 348,
    },
    {
      id: "skills",
      label: "Skills",
      tab: "growth_center",
      countText: hasSkill ? "1 focus skill" : "no data",
      status: hasSkill ? "active" : "idle",
      tone: "violet",
      y: 424,
    },
  ]

  const centerStatus =
    backendReachable === false
      ? "error"
      : isRunning
      ? "active"
      : "idle"

  const center = {
    id: "founder_agent",
    label: "Founder OS Agent",
    tab: "brainstorming",
    status: centerStatus,
    countText:
      backendReachable === false
        ? "backend offline"
        : isRunning
        ? `${pendingJobs} queued · ${cycles.length} cycles`
        : `paused · ${pendingJobs} queued`,
  }

  return { inputs, topNodes, outputs, center, isActiveFlow: isRunning || pendingJobs > 0 }
}

function HubNodeLink({ node, groupName, onNavigate, className = "", style }) {
  const href = `/?tab=${node.tab}`
  return (
    <a
      href={href}
      className={`hub-node ${className}`.trim()}
      style={style}
      aria-label={`${groupName}: ${node.label}, ${node.countText}, status ${node.status}`}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        onNavigate?.(node.tab)
      }}
    >
      <span className="hub-node__head">
        <StatusDot status={node.status} pulse={node.status === "active"} />
        <span className="hub-node__label">{node.label}</span>
      </span>
      <span className="hub-node__count">{node.countText}</span>
    </a>
  )
}

export const FounderOsNodeHub = memo(function FounderOsNodeHub({
  stats,
  schedulerStatus,
  discoveries = [],
  cycles = [],
  recentJobs = [],
  briefing = null,
  healthData = null,
  kbStatsData = null,
  backendReachable = null,
  loading = false,
  error = "",
  onRetry,
  onNavigate,
}) {
  const model = useMemo(
    () =>
      buildHubModel({
        stats,
        schedulerStatus,
        discoveries,
        cycles,
        recentJobs,
        briefing,
        healthData,
        kbStatsData,
        backendReachable,
      }),
    [
      stats,
      schedulerStatus,
      discoveries,
      cycles,
      recentJobs,
      briefing,
      healthData,
      kbStatsData,
      backendReachable,
    ]
  )

  if (loading) {
    return (
      <section className="hub-shell" aria-label="Founder OS Agent pipeline loading">
        <div className="hub-header-row">
          <div>
            <div className="ui-section-header__kicker">AGENT TOPOLOGY / LIVE ROUTING</div>
            <h2 className="panel-title">Discover → Think → Build → Learn → Grow</h2>
          </div>
          <Pill tone="neutral">Loading topology…</Pill>
        </div>
        <Skeleton variant="card" className="hub-loading-skeleton" />
      </section>
    )
  }

  if (error || backendReachable === false) {
    return (
      <section className="hub-shell" aria-label="Founder OS Agent pipeline unavailable">
        <ErrorState
          title="Agent topology unavailable"
          message={error || "Backend API is unreachable. Live source and queue telemetry cannot be loaded."}
          onRetry={onRetry}
        />
      </section>
    )
  }

  const allNodesForSr = [
    ...model.inputs.map((n) => ({ group: "Input", ...n })),
    ...model.topNodes.map((n) => ({ group: "Runtime Module", ...n })),
    { group: "Core Hub", ...model.center },
    ...model.outputs.map((n) => ({ group: "Output", ...n })),
  ]

  const flowClass = model.isActiveFlow ? "hub-connector hub-connector--active" : "hub-connector"

  return (
    <section className="hub-shell" aria-label="Founder OS Agent architecture hub">
      <div className="hub-header-row">
        <div>
          <div className="ui-section-header__kicker">AGENT TOPOLOGY / LIVE ROUTING</div>
          <h2 className="panel-title">Discover → Think → Build → Learn → Grow</h2>
        </div>
        <div className="hub-header-pills">
          <Pill tone={model.isActiveFlow ? "success" : "neutral"}>
            {model.isActiveFlow ? "Flow active" : "Flow idle"}
          </Pill>
          <Pill tone="cyan">{discoveries.length} signals loaded</Pill>
        </div>
      </div>

      {/* Desktop Inline SVG Hub + Real Interactive <a> Nodes */}
      <div className="hub-desktop-stage">
        <svg
          className="hub-svg"
          viewBox="0 0 1000 460"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="hub-center-halo" cx="50%" cy="56%" r="34%">
              <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.28" />
              <stop offset="55%" stopColor="#22d3ee" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#07080c" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="hub-grad-in-cyan" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#22d3ee" />
              <stop offset="100%" stopColor="#8b5cf6" />
            </linearGradient>
            <linearGradient id="hub-grad-in-magenta" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#ec4899" />
              <stop offset="100%" stopColor="#6366f1" />
            </linearGradient>
            <linearGradient id="hub-grad-top" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#22d3ee" />
              <stop offset="100%" stopColor="#8b5cf6" />
            </linearGradient>
            <linearGradient id="hub-grad-out-cyan" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#8b5cf6" />
              <stop offset="100%" stopColor="#22d3ee" />
            </linearGradient>
            <linearGradient id="hub-grad-out-magenta" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#6366f1" />
              <stop offset="100%" stopColor="#ec4899" />
            </linearGradient>
          </defs>

          <rect x="0" y="0" width="1000" height="460" fill="url(#hub-center-halo)" />

          {/* Left Inputs -> Center */}
          {model.inputs.map((node, idx) => {
            const grad = idx % 2 === 0 ? "url(#hub-grad-in-cyan)" : "url(#hub-grad-in-magenta)"
            const d = `M 192,${node.y} C 292,${node.y} 308,260 398,260`
            return (
              <path
                key={node.id}
                d={d}
                stroke={grad}
                className={flowClass}
                opacity={node.status === "idle" ? 0.35 : 0.85}
              />
            )
          })}

          {/* Top Capabilities -> Center */}
          {model.topNodes.map((node) => {
            const d = `M ${node.x},82 C ${node.x},146 500,152 500,214`
            return (
              <path
                key={node.id}
                d={d}
                stroke="url(#hub-grad-top)"
                className={flowClass}
                opacity={node.status === "idle" ? 0.35 : 0.85}
              />
            )
          })}

          {/* Center -> Right Outputs */}
          {model.outputs.map((node, idx) => {
            const grad = idx % 2 === 0 ? "url(#hub-grad-out-cyan)" : "url(#hub-grad-out-magenta)"
            const d = `M 602,260 C 696,260 708,${node.y} 808,${node.y}`
            return (
              <path
                key={node.id}
                d={d}
                stroke={grad}
                className={flowClass}
                opacity={node.status === "idle" ? 0.35 : 0.85}
              />
            )
          })}
        </svg>

        {/* Left Inputs */}
        {model.inputs.map((node) => (
          <HubNodeLink
            key={node.id}
            node={node}
            groupName="Input"
            onNavigate={onNavigate}
            className="hub-node--input"
            style={{ top: `${(node.y / 460) * 100}%`, left: "1.5%" }}
          />
        ))}

        {/* Top Capabilities */}
        {model.topNodes.map((node) => (
          <HubNodeLink
            key={node.id}
            node={node}
            groupName="Module"
            onNavigate={onNavigate}
            className="hub-node--top"
            style={{ top: "4%", left: `${(node.x / 1000) * 100}%` }}
          />
        ))}

        {/* Central Founder OS Agent Node */}
        <HubNodeLink
          node={model.center}
          groupName="Core Hub"
          onNavigate={onNavigate}
          className="hub-node--center"
          style={{ top: `${(260 / 460) * 100}%`, left: "50%" }}
        />

        {/* Right Outputs */}
        {model.outputs.map((node) => (
          <HubNodeLink
            key={node.id}
            node={node}
            groupName="Output"
            onNavigate={onNavigate}
            className="hub-node--output"
            style={{ top: `${(node.y / 460) * 100}%`, right: "1.5%" }}
          />
        ))}
      </div>

      {/* Simplified Stacked Layout for <= 768px */}
      <div className="hub-mobile-stack">
        <div className="hub-mobile-group">
          <div className="hub-mobile-group__title">Core Agent</div>
          <HubNodeLink
            node={model.center}
            groupName="Core Hub"
            onNavigate={onNavigate}
            className="hub-node--mobile-center"
          />
        </div>

        <div className="hub-mobile-group">
          <div className="hub-mobile-group__title">Capabilities</div>
          <div className="hub-mobile-grid">
            {model.topNodes.map((node) => (
              <HubNodeLink
                key={node.id}
                node={node}
                groupName="Module"
                onNavigate={onNavigate}
                className="hub-node--mobile"
              />
            ))}
          </div>
        </div>

        <div className="hub-mobile-group">
          <div className="hub-mobile-group__title">Inputs</div>
          <div className="hub-mobile-grid">
            {model.inputs.map((node) => (
              <HubNodeLink
                key={node.id}
                node={node}
                groupName="Input"
                onNavigate={onNavigate}
                className="hub-node--mobile"
              />
            ))}
          </div>
        </div>

        <div className="hub-mobile-group">
          <div className="hub-mobile-group__title">Outputs</div>
          <div className="hub-mobile-grid">
            {model.outputs.map((node) => (
              <HubNodeLink
                key={node.id}
                node={node}
                groupName="Output"
                onNavigate={onNavigate}
                className="hub-node--mobile"
              />
            ))}
          </div>
        </div>
      </div>

      {/* Text-equivalent table for screen readers */}
      <table className="sr-only">
        <caption>Founder OS Agent topology nodes, live counts, and statuses</caption>
        <thead>
          <tr>
            <th>Group</th>
            <th>Node</th>
            <th>Count / Value</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {allNodesForSr.map((row) => (
            <tr key={`${row.group}-${row.id}`}>
              <td>{row.group}</td>
              <td>{row.label}</td>
              <td>{row.countText}</td>
              <td>{row.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
})
