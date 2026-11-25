import React, { useState, useEffect, useCallback, useMemo, useRef } from "react"
import "./styles/theme.css"

import { AppShell } from "./components/layout/AppShell"
import { Header, getRuntimeChipState } from "./components/layout/Header"
import { MobileDrawer, MobileNavigation } from "./components/layout/MobileDrawer"
import { BottomTicker } from "./components/layout/BottomTicker"

import { ErrorBoundary } from "./components/common/ErrorBoundary"
import { Button, Skeleton, useToast } from "./components/common/ui"
import { parseUtcDate } from "./utils/date"
import { getQueuedJobCount } from "./utils/worker"

const Overview = React.lazy(() => import("./pages/Overview").then((m) => ({ default: m.Overview })))
const Discoveries = React.lazy(() => import("./pages/Discoveries").then((m) => ({ default: m.Discoveries })))
const Trending = React.lazy(() => import("./pages/Trending").then((m) => ({ default: m.Trending })))
const ModelsDatasets = React.lazy(() => import("./pages/ModelsDatasets").then((m) => ({ default: m.ModelsDatasets })))
const SkillsMCP = React.lazy(() => import("./pages/SkillsMCP").then((m) => ({ default: m.SkillsMCP })))
const Brainstorming = React.lazy(() => import("./pages/Brainstorming").then((m) => ({ default: m.Brainstorming })))
const Feasibility = React.lazy(() => import("./pages/Feasibility").then((m) => ({ default: m.Feasibility })))
const KnowledgeGraph = React.lazy(() => import("./pages/KnowledgeGraph").then((m) => ({ default: m.KnowledgeGraph })))
const ActivityMetrics = React.lazy(() => import("./pages/ActivityMetrics").then((m) => ({ default: m.ActivityMetrics })))
const Settings = React.lazy(() => import("./pages/Settings").then((m) => ({ default: m.Settings })))
const StartupStudio = React.lazy(() => import("./pages/StartupStudio").then((m) => ({ default: m.StartupStudio })))
const ProductLab = React.lazy(() => import("./pages/ProductLab").then((m) => ({ default: m.ProductLab })))
const GrowthCenter = React.lazy(() => import("./pages/GrowthCenter").then((m) => ({ default: m.GrowthCenter })))
const IdeaVault = React.lazy(() => import("./pages/IdeaVault"))
const ProblemRadar = React.lazy(() => import("./pages/ProblemRadar"))
const KnowledgeVault = React.lazy(() => import("./pages/KnowledgeVault").then((m) => ({ default: m.KnowledgeVault })))

function PageLoadingFallback() {
  return (
    <div className="page-skeleton-fallback" aria-label="Loading view">
      <Skeleton variant="title" />
      <div className="kpi-grid">
        <Skeleton variant="kpi" />
        <Skeleton variant="kpi" />
        <Skeleton variant="kpi" />
        <Skeleton variant="kpi" />
      </div>
      <Skeleton variant="card" />
    </div>
  )
}

import {
  health,
  autonomousStatus,
  autonomousStart,
  autonomousStop,
  autonomousDiscoveries,
  deleteDiscovery,
  bulkDeleteDiscoveries,
  submitDiscoveryFeedback,
  triageDiscovery,
  autonomousRecommendations,
  autonomousCycles,
  autonomousJobs,
  autonomousProcess,
  kbStats,
  kbDocuments,
  setUnauthorizedHandler,
} from "./services/api"

const DevStyleGuide = import.meta.env.DEV
  ? React.lazy(() => import("./pages/DevStyleGuide").then((m) => ({ default: m.DevStyleGuide })))
  : null

const VALID_TABS = new Set(["overview", "knowledge_vault", "discoveries", "trending", "models", "skills", "brainstorming", "feasibility", "graph", "metrics", "settings", "startup_studio", "product_lab", "growth_center", "idea_vault", "problem_radar"])

export default function App() {
  const toast = useToast()
  const tabFromLocation = () => {
    if (import.meta.env.DEV && (window.location.pathname === "/dev" || new URLSearchParams(window.location.search).get("tab") === "dev")) {
      return "dev"
    }
    const tab = new URLSearchParams(window.location.search).get("tab")
    return VALID_TABS.has(tab) ? tab : "overview"
  }
  const [activeTab, setActiveTab] = useState(tabFromLocation)
  const [tabs, setTabs] = useState(() => {
    try {
      const saved = localStorage.getItem("obsidian_workspace_tabs")
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) return parsed
      }
    } catch (e) {}
    const initial = tabFromLocation()
    return [{ id: initial }]
  })
  const [authRequired, setAuthRequired] = useState(false)
  const [globalSearch, setGlobalSearch] = useState("")
  const [healthData, setHealthData] = useState(null)
  const [schedulerStatus, setSchedulerStatus] = useState(null)
  const [discoveries, setDiscoveries] = useState([])
  const [totalDiscoveriesCount, setTotalDiscoveriesCount] = useState(0)
  const [recommendations, setRecommendations] = useState([])
  const [recommendationsError, setRecommendationsError] = useState(null)
  const [cycles, setCycles] = useState([])
  const [jobs, setJobs] = useState([])
  const [kbStatsData, setKbStatsData] = useState(null)
  const [kbDocs, setKbDocs] = useState([])
  const [isProcessing, setIsProcessing] = useState(false)
  const [brainstormPrompt, setBrainstormPrompt] = useState("")
  const [discoverySearch, setDiscoverySearch] = useState("")
  const [discoveryCategory, setDiscoveryCategory] = useState("all")
  const [feasibilityIdea, setFeasibilityIdea] = useState("")
  const [feasibilitySpecialists, setFeasibilitySpecialists] = useState("")
  const [trendingTab, setTrendingTab] = useState("frameworks")
  const [backendReachable, setBackendReachable] = useState(null)
  const [schedulerStartError, setSchedulerStartError] = useState(null)
  const [telemetryUpdatedAt, setTelemetryUpdatedAt] = useState(null)
  const [initialLoading, setInitialLoading] = useState(true)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [drawerFocusTarget, setDrawerFocusTarget] = useState("nav")
  const drawerTriggerRef = useRef(null)
  const statusRequestInFlight = useRef(false)
  const countdownRefreshInFlight = useRef(false)

  const navigateToTab = useCallback((tab, customTitle = null) => {
    if (tab !== "dev" && !VALID_TABS.has(tab)) return
    setActiveTab(tab)
    setTabs((prev) => {
      const exists = prev.some((t) => t.id === tab)
      const nextTabs = exists
        ? prev.map((t) => (t.id === tab && customTitle ? { ...t, title: customTitle } : t))
        : [...prev, { id: tab, title: customTitle }]
      try {
        localStorage.setItem("obsidian_workspace_tabs", JSON.stringify(nextTabs))
      } catch (e) {}
      return nextTabs
    })
    const url = new URL(window.location.href)
    if (url.pathname === "/dev" && tab !== "dev") url.pathname = "/"
    if (tab === "overview") url.searchParams.delete("tab")
    else url.searchParams.set("tab", tab)
    window.history.pushState({}, "", url)
  }, [])

  const handleCloseTab = useCallback((tabId) => {
    setTabs((prev) => {
      if (prev.length <= 1) return prev
      const nextTabs = prev.filter((t) => t.id !== tabId)
      try {
        localStorage.setItem("obsidian_workspace_tabs", JSON.stringify(nextTabs))
      } catch (e) {}
      if (activeTab === tabId) {
        const closedIdx = prev.findIndex((t) => t.id === tabId)
        const nextActive = nextTabs[Math.max(0, closedIdx - 1)] || nextTabs[0]
        setActiveTab(nextActive.id)
        const url = new URL(window.location.href)
        if (nextActive.id === "overview") url.searchParams.delete("tab")
        else url.searchParams.set("tab", nextActive.id)
        window.history.pushState({}, "", url)
      }
      return nextTabs
    })
  }, [activeTab])

  useEffect(() => {
    const syncTab = () => {
      const current = tabFromLocation()
      setActiveTab(current)
      setTabs((prev) => {
        if (prev.some((t) => t.id === current)) return prev
        const nextTabs = [...prev, { id: current }]
        try {
          localStorage.setItem("obsidian_workspace_tabs", JSON.stringify(nextTabs))
        } catch (e) {}
        return nextTabs
      })
    }
    window.addEventListener("popstate", syncTab)

    const handleNavTab = (e) => {
      const { tab, title } = e.detail || {}
      if (tab) navigateToTab(tab, title)
    }
    const handleOpenVaultDoc = (e) => {
      const { title } = e.detail || {}
      navigateToTab("knowledge_vault", title)
    }

    window.addEventListener("ag-navigate-tab", handleNavTab)
    window.addEventListener("ag-open-vault-doc", handleOpenVaultDoc)

    return () => {
      window.removeEventListener("popstate", syncTab)
      window.removeEventListener("ag-navigate-tab", handleNavTab)
      window.removeEventListener("ag-open-vault-doc", handleOpenVaultDoc)
    }
  }, [navigateToTab])

  const loadSchedulerStatus = useCallback(async (signal) => {
    if (statusRequestInFlight.current) return null
    statusRequestInFlight.current = true
    try {
      return await autonomousStatus({ signal, timeoutMs: 12000 })
    } finally {
      statusRequestInFlight.current = false
    }
  }, [])

  // Countdown timer for next scan (5 minutes)
  const [secondsRemaining, setSecondsRemaining] = useState(240)

  // Fetch initial telemetry and data
  const loadInitialData = useCallback(async (signal) => {
    setInitialLoading(true)
    try {
      const options = { signal }
      const h = await health(options).catch(() => null)
      if (signal?.aborted) return
      setBackendReachable(Boolean(h))
      if (h) setHealthData(h)

      const s = await loadSchedulerStatus(signal).catch(() => null)
      if (signal?.aborted) return
      setSchedulerStatus(s || null)

      const d = await autonomousDiscoveries(100, 0.0, options).catch(() => ({ items: [], total_count: 0 }))
      if (signal?.aborted) return
      if (d && d.items) setDiscoveries(d.items)
      if (d && d.total_count != null) setTotalDiscoveriesCount(d.total_count)

      // Fetch qualifying recommendation levels in parallel to avoid low_priority crowding them out
      const recResults = await Promise.allSettled([
        autonomousRecommendations("high_priority", 20, options),
        autonomousRecommendations("worth_investigating", 20, options),
        autonomousRecommendations("keep_in_kb", 20, options),
      ])
      if (signal?.aborted) return
      const rejectedRec = recResults.find((r) => r.status === "rejected")
      if (rejectedRec && recResults.every((r) => r.status === "rejected")) {
        setRecommendationsError(
          rejectedRec.reason || new Error("Failed to fetch /api/autonomous/recommendations")
        )
        setRecommendations([])
      } else {
        setRecommendationsError(
          rejectedRec
            ? rejectedRec.reason || new Error("Partial failure loading recommendations")
            : null
        )
        const qualifyingRecs = recResults.flatMap((r) =>
          r.status === "fulfilled" && Array.isArray(r.value?.items) ? r.value.items : []
        )
        setRecommendations(qualifyingRecs)
      }

      const c = await autonomousCycles(20, options).catch(() => ({ cycles: [] }))
      if (signal?.aborted) return
      if (c && c.cycles) setCycles(c.cycles)

      const j = await autonomousJobs({ limit: 30 }, options).catch(() => [])
      if (signal?.aborted) return
      if (Array.isArray(j)) setJobs(j)

      const k = await kbStats(options).catch(() => null)
      if (signal?.aborted) return
      if (k) setKbStatsData(k)

      const docs = await kbDocuments(50, options).catch(() => ({ documents: [] }))
      if (signal?.aborted) return
      if (docs && docs.documents) setKbDocs(docs.documents)
      if (h) setTelemetryUpdatedAt(new Date())
    } catch (e) {
      console.warn("Initial data load encountered a non-fatal error:", e)
    } finally {
      if (!signal?.aborted) setInitialLoading(false)
    }
  }, [loadSchedulerStatus])

  useEffect(() => {
    setUnauthorizedHandler(() => setAuthRequired(true))
    const controller = new AbortController()
    loadInitialData(controller.signal)
    return () => controller.abort()
  }, [loadInitialData])

  // Periodic polling for live autonomous status & telemetry (pauses when tab hidden; no overlapping polls)
  useEffect(() => {
    let active = true
    const controller = new AbortController()
    const poll = async () => {
      if (!active || document.hidden || statusRequestInFlight.current) return
      try {
        const s = await loadSchedulerStatus(controller.signal)
        if (active && s) {
          setSchedulerStatus(s)
          setBackendReachable(true)
          setTelemetryUpdatedAt(new Date())
        }
      } catch {
        const h = await health({ signal: controller.signal }).catch(() => null)
        if (!active || controller.signal.aborted) return
        setBackendReachable(Boolean(h))
        if (!h) {
          setSchedulerStatus(null)
        } else {
          setHealthData(h)
          setTelemetryUpdatedAt(new Date())
        }
      }
    }
    const interval = setInterval(poll, 12000)

    return () => {
      active = false
      clearInterval(interval)
      controller.abort()
    }
  }, [loadSchedulerStatus])

  // Scan countdown timer (pauses when tab is hidden)
  useEffect(() => {
    if (!schedulerStatus?.running) return

    const refreshController = new AbortController()
    const timer = setInterval(() => {
      if (document.hidden) return
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          // Refresh cycles and discoveries on countdown completion
          const options = { signal: refreshController.signal, timeoutMs: 15000 }
          if (!countdownRefreshInFlight.current) {
            countdownRefreshInFlight.current = true
            Promise.all([
              autonomousCycles(10, options)
                .then((res) => {
                  if (!refreshController.signal.aborted && res?.cycles) setCycles(res.cycles)
                })
                .catch(() => {}),
              autonomousDiscoveries(100, 0.0, options)
                .then((res) => {
                  if (!refreshController.signal.aborted && res?.items) {
                    setDiscoveries(res.items)
                    if (res.total_count != null) setTotalDiscoveriesCount(res.total_count)
                  }
                })
                .catch(() => {}),
            ]).finally(() => {
              countdownRefreshInFlight.current = false
            })
          }
          return schedulerStatus?.interval_seconds || 300
        }
        return prev - 1
      })
    }, 1000)

    return () => {
      clearInterval(timer)
      refreshController.abort()
    }
  }, [schedulerStatus?.running, schedulerStatus?.interval_seconds])

  // Format countdown
  const minutes = Math.floor(secondsRemaining / 60)
  const seconds = secondsRemaining % 60
  const countdownText = `${minutes}m ${seconds < 10 ? "0" : ""}${seconds}s`

  // Scheduler Controls
  async function handleToggleScheduler() {
    const currentlyRunning = Boolean(schedulerStatus?.running)
    setSchedulerStartError(null)
    try {
      if (currentlyRunning) {
        await autonomousStop()
        setSchedulerStatus((prev) => (prev ? { ...prev, running: false } : { running: false }))
      } else {
        await autonomousStart()
        setSchedulerStatus((prev) => (prev ? { ...prev, running: true } : { running: true }))
        setSecondsRemaining(schedulerStatus?.interval_seconds || 300)
      }
      const refreshedStatus = await loadSchedulerStatus().catch(() => null)
      if (refreshedStatus) setSchedulerStatus(refreshedStatus)
    } catch (err) {
      const detail = err?.message || String(err)
      if (err?.status === 409) {
        setSchedulerStartError({ status: 409, message: detail })
        const isDisabled = /disabled|WORKER_ENABLED/i.test(detail)
        toast.error(
          isDisabled ? "Worker disabled, see Worker card" : "Start blocked, see Worker card",
          {
            title: isDisabled ? "Worker Disabled (409)" : "Scheduler Start Blocked (409)",
            durationMs: 7000,
            action: activeTab !== "settings"
              ? { label: "Open Settings", onClick: () => navigateToTab("settings") }
              : undefined,
          }
        )
        const refreshedStatus = await loadSchedulerStatus().catch(() => null)
        if (refreshedStatus) setSchedulerStatus(refreshedStatus)
        return
      }
      toast.error(detail, { title: "Failed to toggle scheduler" })
    }
  }

  async function handleDiscoveryFeedback(itemId, vote) {
    const result = await submitDiscoveryFeedback(itemId, vote)
    const refreshed = await autonomousDiscoveries(100)
    if (refreshed?.items) setDiscoveries(refreshed.items)
    return result
  }

  const handleDeleteDiscovery = useCallback(async (itemId) => {
    await deleteDiscovery(itemId)
    setDiscoveries((prev) => prev.filter((d) => d.id !== itemId))
    setTotalDiscoveriesCount((prev) => Math.max(0, prev - 1))
  }, [])

  const handleBulkDeleteDiscoveries = useCallback(async (itemIds) => {
    const res = await bulkDeleteDiscoveries(itemIds)
    const idSet = new Set(itemIds)
    setDiscoveries((prev) => prev.filter((d) => !idSet.has(d.id)))
    const removed = res?.deleted_count ?? itemIds.length
    setTotalDiscoveriesCount((prev) => Math.max(0, prev - removed))
    return res
  }, [])

  const handleFetchDiscoveries = useCallback(async (limit = 100, search = null, filters = {}) => {
    try {
      const res = await autonomousDiscoveries(limit, 0.0, {}, {
        search,
        source: filters?.source,
        category: filters?.category,
        sortBy: filters?.sortBy,
        momentumOnly: filters?.momentumOnly,
      })
      if (res?.items) {
        setDiscoveries(res.items)
      }
      if (res?.total_count != null) {
        setTotalDiscoveriesCount(res.total_count)
      }
    } catch (err) {
      toast.error(err?.message || "Failed to load discoveries")
    }
  }, [toast])

  const handleTriageDiscovery = useCallback(async (itemId, payload) => {
    const res = await triageDiscovery(itemId, payload)
    setDiscoveries((prev) =>
      prev.map((d) =>
        d.id === itemId
          ? {
              ...d,
              metadata: {
                ...(d.metadata || d.metadata_json || {}),
                bookmarked: res.bookmarked,
                reviewed: res.reviewed,
              },
            }
          : d
      )
    )
    return res
  }, [])

  // Process next job
  async function handleTriggerProcess() {
    setIsProcessing(true)
    try {
      await autonomousProcess()
      // Refresh jobs & status
      const updatedJobs = await autonomousJobs({ limit: 20 })
      if (Array.isArray(updatedJobs)) setJobs(updatedJobs)
      const s = await autonomousStatus()
      if (s) setSchedulerStatus(s)
    } catch (err) {
      console.error("Job processing error:", err)
    } finally {
      setIsProcessing(false)
    }
  }

  // Quick brainstorm redirection from overview
  function handleQuickBrainstorm(prompt) {
    setBrainstormPrompt(prompt)
    navigateToTab("brainstorming")
  }

  function handleGlobalSearch(query) {
    const value = query.trim()
    if (!value) return
    setDiscoverySearch(value)
    navigateToTab("discoveries")
  }

  // Aggregate high level statistics for KPI cards (memoized so 1s countdown ticks don't re-render Overview hero)
  const stats = useMemo(
    () => ({
      totalDiscoveries: discoveries.length > 0 ? discoveries.length : 0,
      highPotential: discoveries.filter((d) => (d.overall_score || 0) >= 85).length,
      newToday: cycles[0]?.items_new || 0,
      totalDocuments: kbStatsData?.total_documents ?? kbDocs.length,
    }),
    [discoveries, cycles, kbStatsData, kbDocs.length]
  )

  const runtimeState = getRuntimeChipState(healthData, backendReachable)

  const lastCycleTime = useMemo(() => {
    if (backendReachable === false || (initialLoading && cycles.length === 0)) {
      return "—"
    }
    const dt = parseUtcDate(cycles[0]?.started_at)
    if (!dt) return "No cycles"
    const mins = Math.max(0, Math.round((Date.now() - dt.getTime()) / 60000))
    const rel = mins < 1 ? "just now" : mins < 60 ? `${mins}m ago` : `${Math.round(mins / 60)}h ago`
    const clock = dt.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "short",
    })
    return `${rel} (${clock})`
  }, [backendReachable, initialLoading, cycles])

  // Data sources shared cleanly across Overview hub & BottomTicker:
  // - `discoveries`: GET /api/autonomous/discoveries?limit=50 (SQL table `discovered_items`, latest 50 rows)
  // - `kbStatsData`: GET /api/kb/stats (SQL tables `knowledge_documents` & vector chunks)
  // - `jobs`: GET /api/autonomous/jobs?limit=30 (SQL table `autonomous_jobs`)
  const tickerInsight = useMemo(() => {
    if (backendReachable === false) {
      return "— · Offline (backend unreachable)"
    }
    if (initialLoading && discoveries.length === 0 && kbStatsData === null) {
      return "— discovered · — KB docs · — queued · worker: —"
    }
    const activeDiscoveries = discoveries.filter(
      (item) => String(item?.source || "").toLowerCase() !== "arxiv"
    )
    const sourceMap = activeDiscoveries.reduce((acc, item) => {
      const key = item?.source || "other"
      acc[key] = (acc[key] || 0) + 1
      return acc
    }, {})
    const sourceParts = Object.entries(sourceMap)
      .filter(([, count]) => count > 0)
      .map(([name, count]) => `${count} ${name}`)
    const queuedInfo = getQueuedJobCount(schedulerStatus, jobs, initialLoading)
    const queuedLabel = queuedInfo.label
    const workerState = schedulerStatus?.worker?.state
    const workerLabel = workerState ? `worker: ${workerState}` : "worker: —"
    const discoveredPart = activeDiscoveries.length > 0
      ? `Latest ${activeDiscoveries.length} (${sourceParts.join(" · ")})`
      : "0 discovered items"
    const updatedPart = telemetryUpdatedAt
      ? `updated ${telemetryUpdatedAt.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          timeZoneName: "short",
        })}`
      : null
    return [
      discoveredPart,
      `${stats.totalDocuments} KB ${stats.totalDocuments === 1 ? "doc" : "docs"}`,
      queuedLabel,
      workerLabel,
      updatedPart,
    ]
      .filter(Boolean)
      .join(" · ")
  }, [backendReachable, initialLoading, kbStatsData, discoveries, jobs, schedulerStatus, stats.totalDocuments, telemetryUpdatedAt])

  return (
    <AppShell
      tabs={tabs}
      activeTab={activeTab}
      onSelectTab={navigateToTab}
      onCloseTab={handleCloseTab}
      onNewTab={() => navigateToTab("brainstorming")}
      healthData={healthData}
      backendReachable={backendReachable}
      schedulerStatus={schedulerStatus}
      onToggleScheduler={handleToggleScheduler}
      nextScanCountdown={countdownText}
      vaultStats={kbStatsData}
      totalDiscoveriesCount={totalDiscoveriesCount}
      onGlobalSearchSubmit={handleGlobalSearch}
    >
      <a className="skip-link" href="#main-content">Skip to content</a>

      <div id="main-content" tabIndex={-1} className="content-body" style={{ minHeight: "100%", paddingBottom: "32px" }}>
        {authRequired && (
          <div className="auth-banner" role="alert">
            <div className="auth-banner__msg">
              <span aria-hidden="true">🔒</span>
              <span>
                <strong>Authentication Required</strong>: The server rejected requests with 401 Unauthorized. Configure your API key in Settings.
              </span>
            </div>
            <div className="auth-banner__actions">
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setAuthRequired(false)
                  navigateToTab("settings")
                }}
              >
                Configure in Settings →
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setAuthRequired(false)}
                aria-label="Dismiss auth alert"
              >
                ✕
              </Button>
            </div>
          </div>
        )}

        <ErrorBoundary>
          <React.Suspense fallback={<PageLoadingFallback />}>
            {import.meta.env.DEV && activeTab === "dev" && DevStyleGuide && (
              <DevStyleGuide onExit={() => navigateToTab("overview")} />
            )}
            {activeTab === "overview" && (
            <Overview
              stats={stats}
              schedulerStatus={schedulerStatus}
              discoveries={discoveries}
              recommendations={recommendations}
              recommendationsError={recommendationsError}
              cycles={cycles}
              recentJobs={jobs}
              healthData={healthData}
              kbStatsData={kbStatsData}
              backendReachable={backendReachable}
              initialLoading={initialLoading}
              onRetry={() => loadInitialData()}
              onNavigate={navigateToTab}
              onSelectDiscoveryCategory={(cat) => {
                setDiscoveryCategory(cat || "all")
                navigateToTab("discoveries")
              }}
              onQuickBrainstorm={handleQuickBrainstorm}
              onTriggerProcess={handleTriggerProcess}
              isProcessing={isProcessing}
            />
          )}

          {activeTab === "knowledge_vault" && (
            <KnowledgeVault
              onNavigateToBrainstorm={(prompt) => {
                setBrainstormPrompt(prompt)
                navigateToTab("brainstorming")
              }}
              onNavigateToIdeaVault={() => navigateToTab("idea_vault")}
              onNavigateToGraph={() => navigateToTab("graph")}
            />
          )}

          {activeTab === "idea_vault" && (
            <IdeaVault
              onNavigate={(tab) => {
                if (tab === "startup-studio") navigateToTab("startup_studio")
                else navigateToTab(tab)
              }}
            />
          )}

          {activeTab === "problem_radar" && (
            <ProblemRadar
              discoveries={discoveries}
              onOpenDiscoverySearch={(q) => handleQuickSearchDiscoveries(q)}
              onNavigate={(tab) => {
                if (tab === "idea-vault") navigateToTab("idea_vault")
                else navigateToTab(tab)
              }}
            />
          )}

          {activeTab === "startup_studio" && (
            <StartupStudio
              onNavigateToBrainstorm={(prompt) => {
                setBrainstormPrompt(prompt)
                navigateToTab("brainstorming")
              }}
              onNavigateToProductLab={() => navigateToTab("product_lab")}
            />
          )}

          {activeTab === "product_lab" && (
            <ProductLab
              onNavigateToBrainstorm={(prompt) => {
                setBrainstormPrompt(prompt)
                navigateToTab("brainstorming")
              }}
            />
          )}

          {activeTab === "growth_center" && (
            <GrowthCenter
              backendReachable={backendReachable}
              onRetry={() => loadInitialData()}
            />
          )}

          {activeTab === "discoveries" && (
            <Discoveries
              discoveries={discoveries}
              totalCount={totalDiscoveriesCount}
              initialSearch={discoverySearch}
              initialCategory={discoveryCategory}
              rawItems={kbDocs}
              isLoading={initialLoading}
              backendReachable={backendReachable}
              onRetry={() => loadInitialData()}
              onFeedback={handleDiscoveryFeedback}
              onSelectCategory={(cat) => console.log(cat)}
              onDeleteDiscovery={handleDeleteDiscovery}
              onBulkDeleteDiscoveries={handleBulkDeleteDiscoveries}
              onTriageDiscovery={handleTriageDiscovery}
              onFetchDiscoveries={handleFetchDiscoveries}
              onNavigateToBrainstorm={(prompt) => {
                setBrainstormPrompt(prompt)
                navigateToTab("brainstorming")
              }}
              onNavigateToTrending={(tab) => {
                setTrendingTab(tab || "repos")
                navigateToTab("trending")
              }}
            />
          )}

          {activeTab === "trending" && (
            <Trending
              initialTab={trendingTab}
              onBrainstormWithFramework={(prompt) => {
                setBrainstormPrompt(prompt)
                navigateToTab("brainstorming")
              }}
            />
          )}

          {activeTab === "models" && <ModelsDatasets />}

          {activeTab === "skills" && <SkillsMCP />}

          {activeTab === "brainstorming" && (
            <Brainstorming
              initialQuery={brainstormPrompt}
              initialRuntimeProvider={healthData?.llm_provider || "hosted"}
              backendReachable={backendReachable}
              onRetry={() => loadInitialData()}
              onGenerateFeasibility={(topic, specialists) => {
                setFeasibilityIdea(topic)
                if (specialists) setFeasibilitySpecialists(specialists)
                navigateToTab("feasibility")
              }}
            />
          )}

          {activeTab === "feasibility" && (
            <Feasibility
              initialIdea={feasibilityIdea}
              initialSpecialists={feasibilitySpecialists}
            />
          )}

          {activeTab === "graph" && (
            <KnowledgeGraph
              kbStatsData={kbStatsData}
              kbDocs={kbDocs}
              healthData={healthData}
              initialLoading={initialLoading}
              backendReachable={backendReachable}
              onNavigateToBrainstorm={(prompt) => {
                setBrainstormPrompt(prompt)
                navigateToTab("brainstorming")
              }}
              onNavigateToDoc={() => navigateToTab("knowledge_vault")}
              onNavigateToIdea={() => navigateToTab("idea_vault")}
              onNavigateToTrending={(tab) => {
                setTrendingTab(tab || "frameworks")
                navigateToTab("trending")
              }}
            />
          )}

          {activeTab === "metrics" && (
            <ActivityMetrics
              cycles={cycles}
              jobs={jobs}
              schedulerStatus={schedulerStatus}
              isLoading={initialLoading}
              backendReachable={backendReachable}
              onRefresh={loadInitialData}
            />
          )}

          {activeTab === "settings" && (
            <Settings
              healthData={healthData}
              schedulerStatus={schedulerStatus}
              schedulerStartError={schedulerStartError}
              onClearSchedulerError={() => setSchedulerStartError(null)}
              backendReachable={backendReachable}
              onStartScheduler={() => handleToggleScheduler()}
              onStopScheduler={() => handleToggleScheduler()}
              onRefreshHealth={loadInitialData}
            />
          )}
            </React.Suspense>
          </ErrorBoundary>
        </div>

        <BottomTicker
          lastRunText={lastCycleTime}
          insightText={tickerInsight}
          runtimeLabel={`${runtimeState.label} · ${runtimeState.detail}`}
          runtimeStatus={runtimeState.dotStatus}
          isOffline={backendReachable === false}
        />
    </AppShell>
  )
}
