import React, { memo, useMemo } from "react"
import { ErrorState, Pill, Skeleton, StatusDot } from "../common/ui"
import { formatUtcShortTime, getQueuedJobCount, getWorkerStateMeta } from "../../utils/worker"

/**
 * Data source map for every node in the Founder OS Agent hub (matching BottomTicker source of truth):
 * - Founder OS Agent (center): `schedulerStatus.running` (`/api/autonomous/status`), `recentJobs` pending/running (`/api/autonomous/jobs`), `cycles` (`/api/autonomous/cycles`)
 * - Memory (top): `kbStatsData.total_documents` (`/api/kb/stats` -> `knowledge_documents` table)
 * - Tools (top): Not loaded on Overview (lives on `/api/skills` in Skills & MCP); explicitly marked "not loaded here"
 * - Vector Store (top): `kbStatsData.embedded_chunks` (`/api/kb/stats` -> vector chunk embeddings)
 * - GitHub / arXiv / RSS (left inputs): counts filtered by `source` from `discoveries` (GET `/api/autonomous/discoveries` -> `discovered_items` table, NOT `research_items`)
 * - Hacker News / Reddit (left inputs): exact `total` DB record counts per source from `GET /api/problems?source=...&limit=1` (`global_problems` table), routing to `?tab=problem_radar`
 * - Ollama / Infospica (left input): `healthData` (`/api/health`) and `backendReachable`
 * - Ideas (right output): `ideasSummary.all` / `ideasTotal` from `/api/ideas?limit=1` (`ideas` table)
 * - Opportunities / Blueprints / Briefing / Skills (right outputs): `/api/startup/briefings/latest`
 */

function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`
}

function countByDiscoverySource(discoveries, sourceName) {
  const target = sourceName.toLowerCase()
  return discoveries.filter((d) => (d.source || "").toLowerCase() === target).length
}

function countByProblemSource(problems, sourceName) {
  const target = sourceName.toLowerCase().replace(/\s+/g, "")
  return problems.filter(
    (p) => (p.source || "").toLowerCase().replace(/\s+/g, "") === target
  ).length
}

function resolveCategoryOutcomeState(outcome, fallbackCountText, fallbackStatus) {
  if (!outcome) {
    return { status: fallbackStatus, countText: fallbackCountText, tooltip: null }
  }
  const s = String(outcome.status || "").toLowerCase()
  const timeText = formatUtcShortTime(outcome.finished_at)
  const workerLabel = outcome.worker_type ? ` (${outcome.worker_type})` : ""

  if (s === "not_implemented") {
    return {
      status: "idle",
      countText: "not implemented",
      tooltip: `Collector${workerLabel}: not implemented`,
    }
  }
  if (s === "failed" || s === "error") {
    return {
      status: "error",
      countText: timeText ? `failed · ${timeText}` : "failed",
      tooltip: `Last attempt failed${timeText ? ` at ${timeText}` : ""}${
        outcome.error ? ` — ${outcome.error}` : ""
      }`,
    }
  }
  if (s === "completed" || s === "done" || s === "success") {
    return {
      status: "active",
      countText: timeText ? `${fallbackCountText} · ${timeText}` : fallbackCountText,
      tooltip: `Last success${timeText ? ` at ${timeText}` : ""}${workerLabel}`,
    }
  }
  if (s === "running") {
    return {
      status: "active",
      countText: `${fallbackCountText} · running`,
      tooltip: `Collector running${workerLabel}`,
    }
  }
  if (s === "pending" || s === "queued") {
    return {
      status: "warning",
      countText: `${fallbackCountText} · pending`,
      tooltip: `Collector pending${workerLabel}`,
    }
  }
  return {
    status: "idle",
    countText: s ? `${s}${timeText ? ` · ${timeText}` : ""}` : fallbackCountText,
    tooltip: `Status: ${s || "unknown"}${workerLabel}`,
  }
}

function buildHubModel({
  stats,
  schedulerStatus,
  discoveries,
  discoveriesLoaded,
  cycles,
  recentJobs,
  briefing,
  briefingLoaded,
  healthData,
  kbStatsData,
  ideasSummary,
  problemCounts,
  problemsList,
  problemsLoaded,
  backendReachable,
}) {
  const isRunning = Boolean(schedulerStatus?.running)
  const queuedInfo = getQueuedJobCount(schedulerStatus, recentJobs)
  const pendingJobs = queuedInfo.count
  const pendingJobsLabel = queuedInfo.exact ? `${pendingJobs}` : `${pendingJobs}+`
  const kbLoaded = kbStatsData !== null && kbStatsData !== undefined
  const totalDocs = kbStatsData?.total_documents ?? stats?.totalDocuments ?? 0
  const embeddedChunks = kbStatsData?.embedded_chunks ?? 0

  const githubCount = countByDiscoverySource(discoveries, "github")
  const openSourceCount = discoveries.filter((d) => {
    const src = (d.source || "").toLowerCase()
    const cat = (d.category || "").toLowerCase()
    return cat === "open_source" || src === "open_source" || src === "github_trending"
  }).length
  const rssCount = countByDiscoverySource(discoveries, "rss")

  const hnCount = problemCounts?.hn ?? countByProblemSource(problemsList, "hackernews")
  const redditCount = problemCounts?.reddit ?? countByProblemSource(problemsList, "reddit")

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
      : healthData?.ollama_model || "not loaded here"

  const categoryOutcomes = schedulerStatus?.category_outcomes || {}
  const workerMeta = getWorkerStateMeta(schedulerStatus?.worker)

  const githubBaseCount = !discoveriesLoaded
    ? "not loaded here"
    : discoveries.length > 0
    ? `${githubCount} of latest ${discoveries.length}`
    : "0 discovered"
  const githubState = resolveCategoryOutcomeState(
    categoryOutcomes.github,
    githubBaseCount,
    githubCount > 0 ? "active" : "idle"
  )

  const openSourceBaseCount = !discoveriesLoaded
    ? "not loaded here"
    : discoveries.length > 0
    ? `${openSourceCount} of latest ${discoveries.length}`
    : "0 discovered"
  const openSourceState = resolveCategoryOutcomeState(
    categoryOutcomes.open_source,
    openSourceBaseCount,
    openSourceCount > 0 ? "active" : "idle"
  )

  const rssBaseCount = !discoveriesLoaded
    ? "not loaded here"
    : discoveries.length > 0
    ? `${rssCount} of latest ${discoveries.length}`
    : "0 discovered"
  const rssState = resolveCategoryOutcomeState(
    categoryOutcomes.ai_automation,
    rssBaseCount,
    rssCount > 0 ? "active" : "idle"
  )

  const inputs = [
    {
      id: "github",
      label: "GitHub",
      tab: "discoveries",
      countText: githubState.countText,
      status: githubState.status,
      tooltip: githubState.tooltip,
      y: 50,
    },
    {
      id: "open_source",
      label: "Open Source",
      tab: "trending",
      countText: openSourceState.countText,
      status: openSourceState.status,
      tooltip: openSourceState.tooltip,
      y: 122,
    },
    {
      id: "rss",
      label: "RSS",
      tab: "discoveries",
      countText: rssState.countText,
      status: rssState.status,
      tooltip: rssState.tooltip,
      y: 194,
    },
    {
      id: "hn",
      label: "Hacker News",
      tab: "problem_radar",
      countText: !problemsLoaded
        ? "not loaded here"
        : pluralize(hnCount, "signal"),
      status: hnCount > 0 ? "active" : "idle",
      y: 266,
    },
    {
      id: "reddit",
      label: "Reddit",
      tab: "problem_radar",
      countText: !problemsLoaded
        ? "not loaded here"
        : pluralize(redditCount, "signal"),
      status: redditCount > 0 ? "active" : "idle",
      y: 338,
    },
    {
      id: "ollama",
      label: runtimeProvider,
      tab: "settings",
      countText: runtimeValue,
      status: runtimeStatus,
      y: 410,
    },
  ]

  const topNodes = [
    {
      id: "memory",
      label: "Memory",
      tab: "graph",
      countText: !kbLoaded && totalDocs === 0 ? "not loaded here" : pluralize(totalDocs, "doc"),
      status: totalDocs > 0 ? "active" : "idle",
      x: 350,
    },
    {
      id: "tools",
      label: "Tools",
      tab: "skills",
      countText: "not loaded here",
      status: "idle",
      x: 500,
    },
    {
      id: "vector_store",
      label: "Vector Store",
      tab: "graph",
      countText: !kbLoaded ? "not loaded here" : pluralize(embeddedChunks, "vector"),
      status: embeddedChunks > 0 ? "active" : "idle",
      x: 650,
    },
  ]

  const ideasTotal = ideasSummary?.all
  const ideasLoaded = ideasTotal !== null && ideasTotal !== undefined
  const oppCount = briefing?.top_opportunities?.length || 0
  const hasBlueprint = Boolean(briefing?.recommended_mvp?.name)
  const hasSkill = Boolean(briefing?.skill_focus?.skill_name)

  const outputs = [
    {
      id: "ideas",
      label: "Ideas",
      tab: "idea_vault",
      countText: !ideasLoaded ? "not loaded here" : pluralize(ideasTotal, "idea"),
      status: ideasTotal > 0 ? "active" : "idle",
      y: 66,
    },
    {
      id: "opportunities",
      label: "Opportunities",
      tab: "startup_studio",
      countText: !briefingLoaded
        ? "not loaded here"
        : oppCount > 0
        ? `${oppCount} in brief`
        : "0 in brief",
      status: oppCount > 0 ? "active" : "idle",
      y: 160,
    },
    {
      id: "blueprints",
      label: "Blueprints",
      tab: "product_lab",
      countText: !briefingLoaded
        ? "not loaded here"
        : hasBlueprint
        ? "1 MVP ready"
        : "0 in brief",
      status: hasBlueprint ? "active" : "idle",
      y: 254,
    },
    {
      id: "briefing",
      label: "Briefing",
      tab: "startup_studio",
      countText: !briefingLoaded
        ? "not loaded here"
        : briefing?.week_identifier || "0 generated",
      status: briefing ? "active" : "idle",
      y: 348,
    },
    {
      id: "skills",
      label: "Skills",
      tab: "growth_center",
      countText: !briefingLoaded
        ? "not loaded here"
        : hasSkill
        ? "1 focus skill"
        : "0 in brief",
      status: hasSkill ? "active" : "idle",
      y: 424,
    },
  ]

  const startedCycles = cycles.length
  const startedCyclesLabel = startedCycles >= 20 ? `${startedCycles}+` : `${startedCycles}`
  const completedCycles = cycles.filter((c) => c.status === "completed").length
  const centerStatus =
    backendReachable === false
      ? "error"
      : workerMeta.state === "blocked"
      ? "warning"
      : workerMeta.state === "disabled"
      ? "idle"
      : isRunning
      ? "active"
      : "idle"

  const categoryOutcomeItems = Object.entries(categoryOutcomes)
    .filter(([category]) => category !== "research_papers" && category !== "arxiv" && category !== "datasets")
    .map(([category, outcome]) => {
    const s = String(outcome?.status || "").toLowerCase()
    const timeText = formatUtcShortTime(outcome?.finished_at)
    const label = category.replace(/_/g, " ")
    let dotStatus = "idle"
    let statusText = s || "unknown"
    if (s === "not_implemented") {
      dotStatus = "idle"
      statusText = "not implemented"
    } else if (s === "failed" || s === "error") {
      dotStatus = "error"
      statusText = timeText ? `failed · ${timeText}` : "failed"
    } else if (s === "completed" || s === "done" || s === "success") {
      dotStatus = "active"
      statusText = timeText ? `completed · ${timeText}` : "completed"
    } else if (s === "running") {
      dotStatus = "active"
      statusText = "running"
    } else if (s === "pending" || s === "queued") {
      dotStatus = "warning"
      statusText = "pending"
    }
    const tooltip = [
      `${label}: ${s || "unknown"}`,
      outcome?.worker_type ? `worker ${outcome.worker_type}` : null,
      timeText ? `at ${timeText}` : null,
      outcome?.error ? outcome.error : null,
    ]
      .filter(Boolean)
      .join(" · ")
    return { category, label, dotStatus, statusText, tooltip }
  })

  const center = {
    id: "founder_agent",
    label: "Founder OS Agent",
    tab: "brainstorming",
    status: centerStatus,
    countText:
      backendReachable === false
        ? "backend offline"
        : workerMeta.state === "blocked"
        ? `worker blocked · ${pendingJobsLabel} queued`
        : workerMeta.state === "disabled"
        ? `worker disabled · ${pendingJobsLabel} queued`
        : isRunning
        ? `${pendingJobsLabel} queued · ${startedCyclesLabel} started (${completedCycles} done)`
        : `paused · ${pendingJobsLabel} queued · ${startedCyclesLabel} started`,
  }

  return {
    inputs,
    topNodes,
    outputs,
    center,
    categoryOutcomeItems,
    isActiveFlow: isRunning || pendingJobs > 0,
  }
}

function HubNodeLink({ node, groupName, onNavigate, className = "", style }) {
  const href = `/?tab=${node.tab}`
  return (
    <a
      href={href}
      className={`hub-node ${className}`.trim()}
      style={style}
      title={node.tooltip || node.countText || undefined}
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
      <span className="hub-node__count" title={node.tooltip || node.countText || undefined}>
        {node.countText}
      </span>
    </a>
  )
}

export const FounderOsNodeHub = memo(function FounderOsNodeHub({
  stats,
  schedulerStatus,
  discoveries = [],
  discoveriesLoaded = false,
  cycles = [],
  recentJobs = [],
  briefing = null,
  briefingLoaded = false,
  healthData = null,
  kbStatsData = null,
  ideasSummary = null,
  problemCounts = null,
  problemsList = [],
  problemsLoaded = false,
  backendReachable = null,
  loading = false,
  error = "",
  onRetry,
  onNavigate,
  onSelectCategory,
}) {
  const model = useMemo(
    () =>
      buildHubModel({
        stats,
        schedulerStatus,
        discoveries,
        discoveriesLoaded,
        cycles,
        recentJobs,
        briefing,
        briefingLoaded,
        healthData,
        kbStatsData,
        ideasSummary,
        problemCounts,
        problemsList,
        problemsLoaded,
        backendReachable,
      }),
    [
      stats,
      schedulerStatus,
      discoveries,
      discoveriesLoaded,
      cycles,
      recentJobs,
      briefing,
      briefingLoaded,
      healthData,
      kbStatsData,
      ideasSummary,
      problemCounts,
      problemsList,
      problemsLoaded,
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

  const allNodes = [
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
          <Pill tone="cyan">{pluralize(discoveries.length, "signal")} loaded</Pill>
        </div>
      </div>

      {/* Desktop Inline SVG Hub + Primary Interactive <a> Nodes (single SR announcement path) */}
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

        <div role="group" aria-label="Input sources">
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
        </div>

        <div role="group" aria-label="Agent modules">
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
        </div>

        <HubNodeLink
          node={model.center}
          groupName="Core Hub"
          onNavigate={onNavigate}
          className="hub-node--center"
          style={{ top: `${(260 / 460) * 100}%`, left: "50%" }}
        />

        <div role="group" aria-label="Output artifacts">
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

      {model.categoryOutcomeItems.length > 0 && (
        <div className="hub-category-strip" aria-label="Latest collector category outcomes">
          <span className="hub-category-strip__label">Collectors</span>
          <div className="hub-category-strip__items">
            {model.categoryOutcomeItems.map((item) => (
              <button
                type="button"
                key={item.category}
                className="hub-category-chip"
                title={`${item.tooltip || item.label} — Click to view in Discoveries`}
                onClick={() => {
                  if (onSelectCategory) onSelectCategory(item.category)
                  else onNavigate?.("discoveries")
                }}
                style={{ cursor: "pointer" }}
              >
                <StatusDot status={item.dotStatus} />
                <span className="hub-category-chip__name">{item.label}</span>
                <span className="hub-category-chip__status">{item.statusText}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/*
        Screen-reader strategy: keep the 15 interactive <a> node links (which carry full
        group/count/status aria-labels inside semantic role="group" containers) as the
        single announced interaction path; mark the visual summary table aria-hidden to
        prevent duplicate announcements of all 15 nodes.
      */}
      <table className="sr-only" aria-hidden="true">
        <tbody>
          {allNodes.map((row) => (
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
