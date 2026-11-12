import React, { useState, useEffect, useRef, useCallback } from "react"
import {
  SendIcon,
  SparklesIcon,
  ExternalLinkIcon,
  RefreshIcon,
  GlobeIcon,
  SearchIcon,
  ShieldCheckIcon,
  BrainIcon,
  XIcon,
} from "../components/common/Icons"
import { runAgent, runOrchestrate, runDeepAgent, decideDeepAgentApproval, fetchConfig, fetchWebSourceContent } from "../services/api"
import { FormattedMessage } from "../components/common/FormattedMessage"
import { getSectionKicker } from "../components/layout/navigation"
import {
  SectionHeader,
  Card,
  Button,
  Pill,
  Skeleton,
  EmptyState,
  ErrorState,
  useConfirm,
  useToast,
} from "../components/common/ui"

const SUGGESTED_INQUIRIES = [
  "Search Google & Bing: Compare LangGraph vs AutoGen vs CrewAI for production 2025",
  "Review Architecture Scalability & Bottlenecks",
  "Google & Bing Search: Best Vector DB for 10M+ embeddings & pgvector benchmarks",
  "Suggest Security Guardrails & Tenant Isolation",
  "Search Google & Bing: DeepSeek-R1 local Ollama deployment benchmarks",
]

export function Brainstorming({
  initialQuery = "",
  onGenerateFeasibility,
  initialRuntimeProvider = "hosted",
  backendReachable = true,
  onRetry,
}) {
  const confirmDialog = useConfirm()
  const toast = useToast()
  const [config, setConfig] = useState(null)
  const [isLoadingConfig, setIsLoadingConfig] = useState(true)
  const [configError, setConfigError] = useState(null)
  const [showAllMobilePrompts, setShowAllMobilePrompts] = useState(false)
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState("")
  const [isSending, setIsSending] = useState(false)
  const [mode, setMode] = useState("deep_agent")
  const [searchMode, setSearchMode] = useState("standard") // "standard" | "pro" | "deep" | "internal"
  const [sourceFocus, setSourceFocus] = useState("all") // "all" | "academic" | "code" | "government" | "internal"
  const [runtimeProvider, setRuntimeProvider] = useState(initialRuntimeProvider)
  const [webSearchEnabled, setWebSearchEnabled] = useState(true)
  const [searchEngine, setSearchEngine] = useState("all") // "all" | "google" | "bing"
  const messagesEndRef = useRef(null)
  const textareaRef = useRef(null)
  const [searchPhase, setSearchPhase] = useState(0)
  const [messageTabs, setMessageTabs] = useState({}) // msgId -> "answer" | "links"
  const [expandedThoughts, setExpandedThoughts] = useState({}) // msgId -> boolean
  const [failedFavicons, setFailedFavicons] = useState({})
  const [sourcesDrawer, setSourcesDrawer] = useState({
    isOpen: false,
    sources: [],
    selectedSource: null,
    selectedIndex: null,
    searchQueries: [],
    searchActivity: [],
    searchEngine: "all",
  })
  const [fetchedContentCache, setFetchedContentCache] = useState({})

  useEffect(() => {
    setRuntimeProvider(initialRuntimeProvider)
  }, [initialRuntimeProvider])

  async function loadSourceContent(src) {
    if (!src || !src.url) return
    if (src.content && src.content.trim().length > 40) return
    const existing = fetchedContentCache[src.url]
    if (existing && (existing.loading || existing.content)) return

    setFetchedContentCache((prev) => ({
      ...prev,
      [src.url]: { loading: true, content: "", title: src.title || "", error: null },
    }))

    try {
      const res = await fetchWebSourceContent(src.url)
      setFetchedContentCache((prev) => ({
        ...prev,
        [src.url]: {
          loading: false,
          content: res?.content || "",
          title: res?.title || src.title || "",
          error: res?.success === false ? res.error || "Could not extract full page text" : null,
        },
      }))
    } catch (err) {
      setFetchedContentCache((prev) => ({
        ...prev,
        [src.url]: {
          loading: false,
          content: "",
          title: src.title || "",
          error: err.message || "Failed to load webpage content",
        },
      }))
    }
  }

  function handleOpenSourcesDrawer(sourcesList, selectedSrc = null, selectedIdx = null, meta = {}) {
    setSourcesDrawer({
      isOpen: true,
      sources: sourcesList || [],
      selectedSource: selectedSrc,
      selectedIndex: selectedIdx,
      searchQueries: meta.searchQueries || [],
      searchActivity: meta.searchActivity || [],
      searchEngine: meta.searchEngine || "all",
    })
    if (selectedSrc) {
      loadSourceContent(selectedSrc)
    }
  }

  const engineLabel =
    searchEngine === "google" ? "Google" : searchEngine === "bing" ? "Bing" : "Google & Bing"

  useEffect(() => {
    let interval
    if (isSending) {
      setSearchPhase(0)
      interval = setInterval(() => {
        setSearchPhase((prev) => (prev + 1) % 3)
      }, 1800)
    }
    return () => clearInterval(interval)
  }, [isSending])

  const searchPhaseMessages = [
    `Searching ${engineLabel} across live web, GitHub, and research repositories...`,
    "Reading web articles and extracting technical benchmarks...",
    "Synthesizing findings with inline verified citations [1], [2]...",
  ]

  const loadConfig = useCallback(async () => {
    setIsLoadingConfig(true)
    setConfigError(null)
    try {
      const res = await fetchConfig("brainstorm_welcome_message")
      if (res?.value) {
        setConfig(res.value)
        setMessages((prev) =>
          prev.length === 0
            ? [
                {
                  id: 1,
                  role: "agent",
                  content: res.value,
                  timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
                  citations: [],
                },
              ]
            : prev
        )
      }
    } catch (err) {
      setConfigError(err)
    } finally {
      setIsLoadingConfig(false)
    }
  }, [])

  useEffect(() => {
    loadConfig()
  }, [loadConfig])

  useEffect(() => {
    if (initialQuery) {
      handleSend(initialQuery)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery])

  useEffect(() => {
    localStorage.setItem("ai_brainstorm_history", JSON.stringify(messages))
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages])

  async function handleSend(textToSend) {
    const text = textToSend || input
    if (!text.trim() || isSending) return

    const userMsg = {
      id: Date.now(),
      role: "user",
      content: text.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    }

    setMessages((prev) => [...prev, userMsg])
    if (!textToSend) setInput("")
    setIsSending(true)

    try {
      let responseText = ""
      let sourcesCount = 0
      let sourceItems = []
      let searchQueries = []
      let searchActivity = []
      let suggestedFollowups = []

      let modelUsed = null
      let providerUsed = runtimeProvider
      let deepAgentMeta = null

      if (mode === "deep_agent") {
        const data = await runDeepAgent({
          objective: text.trim(),
          enableWebSearch: webSearchEnabled,
          searchEngine,
          provider: runtimeProvider,
        })
        responseText = data.final_answer || "Deep Agent execution complete."
        sourceItems = data.sources || []
        sourcesCount = sourceItems.length
        deepAgentMeta = {
          runId: data.run_id,
          objective: data.objective || text.trim(),
          status: data.status,
          totalSteps: data.total_steps,
          plan: data.plan,
          todos: data.todos || [],
          subAgents: data.sub_agents || [],
          workspaceArtifacts: data.workspace_artifacts || [],
          pendingApprovals: data.pending_approvals || [],
          selfCorrection: data.self_correction || null,
          usage: data.usage || null,
        }
      } else if (mode === "orchestrate" || searchMode === "deep") {
        const data = await runOrchestrate({
          objective: text.trim(),
          specialists: "ai_llm,agentic_ai,developer_tools",
          parallel: true,
          enableWebSearch: webSearchEnabled,
          searchEngine,
          provider: runtimeProvider,
        })
        responseText = data.final_answer || "Deep Research synthesis complete."
        sourcesCount = data.sources || 0
        sourceItems = data.source_items || []
        searchQueries = data.search_queries || []
        searchActivity = data.search_activity || []
        suggestedFollowups = data.suggested_followups || []
        modelUsed = data.model_used
        providerUsed = data.provider_used || runtimeProvider
      } else {
        const data = await runAgent(text.trim(), {
          enableWebSearch: webSearchEnabled,
          searchEngine,
          searchMode,
          sourceFocus,
          provider: runtimeProvider,
        })
        responseText = data.final_answer || "Research analysis complete."
        sourcesCount = data.sources || 0
        sourceItems = data.source_items || []
        searchQueries = data.search_queries || []
        searchActivity = data.search_activity || []
        suggestedFollowups = data.suggested_followups || []
        modelUsed = data.model_used
        providerUsed = data.provider_used || runtimeProvider
      }

      const agentMsg = {
        id: Date.now() + 1,
        role: "agent",
        content: responseText,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        sourcesCount,
        sourceItems,
        searchQueries,
        searchActivity,
        suggestedFollowups,
        searchEngine: webSearchEnabled ? searchEngine : "disabled",
        modelUsed,
        providerUsed,
        deepAgentMeta,
      }

      setMessages((prev) => [...prev, agentMsg])
      if (sourceItems && sourceItems.length > 0) {
        setSourcesDrawer({
          isOpen: true,
          sources: sourceItems,
          selectedSource: null,
          selectedIndex: null,
          searchQueries,
          searchActivity,
          searchEngine: webSearchEnabled ? searchEngine : "disabled",
        })
      }
    } catch (err) {
      const errorMsg = {
        id: Date.now() + 1,
        role: "agent",
        content: `Error communicating with research agent: ${err.message || String(err)}. Check that the FastAPI backend and Ollama are reachable.`,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        isError: true,
      }
      setMessages((prev) => [...prev, errorMsg])
      toast.error(`Research query failed: ${err.message || "Request error"}`)
    } finally {
      setIsSending(false)
    }
  }

  const handleApprovalDecision = async (msg, approval, decision) => {
    if (isSending) return
    setIsSending(true)
    try {
      await decideDeepAgentApproval(approval.approval_id, decision, "founder")
      setMessages((prev) =>
        prev.map((item) =>
          item.id === msg.id && item.deepAgentMeta
            ? {
                ...item,
                deepAgentMeta: {
                  ...item.deepAgentMeta,
                  pendingApprovals: (item.deepAgentMeta.pendingApprovals || []).filter(
                    (a) => a.approval_id !== approval.approval_id
                  ),
                },
              }
            : item
        )
      )
      if (decision === "approved") {
        const resumed = await runDeepAgent({
          objective: msg.deepAgentMeta.objective,
          resumeRunId: msg.deepAgentMeta.runId,
          approvalId: approval.approval_id,
          enableWebSearch: webSearchEnabled,
          searchEngine,
          provider: runtimeProvider,
        })
        const resumedItems = resumed.sources || []
        setMessages((prev) => [
          ...prev,
          {
            id: Date.now() + 2,
            role: "agent",
            content: resumed.final_answer || "Approved action executed and run resumed.",
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            sourcesCount: resumedItems.length,
            sourceItems: resumedItems,
            providerUsed: runtimeProvider,
            deepAgentMeta: {
              runId: resumed.run_id,
              objective: resumed.objective,
              status: resumed.status,
              totalSteps: resumed.total_steps,
              plan: resumed.plan,
              todos: resumed.todos || [],
              subAgents: resumed.sub_agents || [],
              workspaceArtifacts: resumed.workspace_artifacts || [],
              pendingApprovals: resumed.pending_approvals || [],
            },
          },
        ])
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now() + 3,
          role: "agent",
          content: `Approval action failed: ${humanizeError(err)}`,
          isError: true,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      ])
    } finally {
      setIsSending(false)
    }
  }

  async function handleClear() {
    const ok = await confirmDialog({
      title: "Clear brainstorming session",
      description: "Clear all messages from your local brainstorming session history?",
      confirmLabel: "Clear history",
      cancelLabel: "Keep history",
      variant: "danger",
    })
    if (ok) {
      const resetMsg =
        config ||
        "Brainstorming workspace reset. What technology, architecture, or repository should we explore next?"
      const initial = [
        {
          id: 1,
          role: "agent",
          content: resetMsg,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      ]
      setMessages(initial)
      setSourcesDrawer((prev) => ({ ...prev, isOpen: false, selectedSource: null }))
      localStorage.setItem("ai_brainstorm_history", JSON.stringify(initial))
      toast.info("Brainstorming session cleared.")
    }
  }

  const getDomain = (src) => {
    if (src?.domain) return src.domain
    if (src?.url) {
      try {
        return new URL(src.url).hostname.replace("www.", "")
      } catch {
        return "web"
      }
    }
    return "web"
  }

  const renderFavicon = (src, sizeClass = "sm") => {
    if (src?.favicon && !failedFavicons[src.favicon]) {
      return (
        <img
          src={src.favicon}
          alt=""
          className={`brain-favicon brain-favicon--${sizeClass}`}
          onError={() =>
            setFailedFavicons((prev) => ({ ...prev, [src.favicon]: true }))
          }
        />
      )
    }
    return <GlobeIcon size={sizeClass === "lg" ? 16 : 13} color="var(--cyan)" />
  }

  const getSourceLabelTone = (label) => {
    if (label === "Academic") return "violet"
    if (label === "Government") return "warning"
    if (label === "Internal KB") return "success"
    return "cyan"
  }

  const isBackendOffline = backendReachable === false
  const isFreshChat = messages.length === 0 || (messages.length === 1 && messages[0]?.id === 1)

  const offlineErrorObj = (() => {
    const err = new Error("Failed to fetch /api/health")
    err.isNetworkError = true
    return err
  })()

  const renderSuggestedInquiries = (inPanel = false) => (
    <div
      className={`brain-prompts-bar ${inPanel ? "is-in-panel" : ""} ${
        showAllMobilePrompts ? "is-expanded" : ""
      }`.trim()}
    >
      <span className="brain-prompts-bar__label">Suggested Inquiries:</span>
      {SUGGESTED_INQUIRIES.map((promptText, idx) => (
        <button
          key={promptText}
          type="button"
          disabled={isSending || isBackendOffline}
          onClick={() => handleSend(promptText)}
          className={`brain-prompt-chip ${idx >= 3 ? "is-extra" : ""}`.trim()}
        >
          + {promptText}
        </button>
      ))}
      {SUGGESTED_INQUIRIES.length > 3 && (
        <button
          type="button"
          className="brain-prompts-more-btn"
          aria-expanded={showAllMobilePrompts}
          onClick={() => setShowAllMobilePrompts((v) => !v)}
        >
          {showAllMobilePrompts ? "Less" : `More (${SUGGESTED_INQUIRIES.length - 3})`}
        </button>
      )}
    </div>
  )

  return (
    <div className="brain-shell">
      <SectionHeader
        kicker={getSectionKicker("brainstorming", "Research Dialogue")}
        icon={<SparklesIcon size={22} color="var(--violet-soft)" />}
        title="Interactive Research Brainstorming"
        subtitle="Real-time technical dialogue powered by live Google & Bing search engines, repository intelligence, and multi-agent reasoning."
        actions={
          <div className="brain-toolbar">
            {/* Live Search Engines Toolbar */}
            <div className="brain-toolbar-group" role="group" aria-label="Web search engine controls">
              <button
                type="button"
                onClick={() => setWebSearchEnabled((v) => !v)}
                aria-pressed={webSearchEnabled}
                title="Toggle Live Web Search on Google and Bing"
                className={`brain-chip-btn ${webSearchEnabled ? "is-success" : ""}`.trim()}
              >
                <GlobeIcon size={14} color={webSearchEnabled ? "var(--success-text)" : "var(--text-faint)"} />
                <span>Web Search: {webSearchEnabled ? "ON" : "OFF"}</span>
              </button>

              {webSearchEnabled && (
                <div className="brain-toolbar-divider">
                  {[
                    { id: "all", label: "Google + Bing" },
                    { id: "google", label: "Google" },
                    { id: "bing", label: "Bing" },
                  ].map((eng) => (
                    <button
                      key={eng.id}
                      type="button"
                      aria-pressed={searchEngine === eng.id}
                      onClick={() => setSearchEngine(eng.id)}
                      className={`brain-chip-btn ${searchEngine === eng.id ? "is-cyan" : ""}`.trim()}
                    >
                      {eng.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* AI Runtime Selector */}
            <div className="brain-toolbar-group" role="group" aria-label="AI runtime selector">
              <span className="brain-toolbar-label">AI:</span>
              <button
                type="button"
                aria-pressed={runtimeProvider === "hosted"}
                onClick={() => setRuntimeProvider("hosted")}
                title="Use Infospica Cloud AI"
                className={`brain-chip-btn ${runtimeProvider === "hosted" ? "is-violet" : ""}`.trim()}
              >
                Infospica
              </button>
              <button
                type="button"
                aria-pressed={runtimeProvider === "local"}
                onClick={() => setRuntimeProvider("local")}
                title="Use Local System Ollama (http://localhost:11434)"
                className={`brain-chip-btn ${runtimeProvider === "local" ? "is-success" : ""}`.trim()}
              >
                Local Ollama
              </button>
            </div>

            {/* Mode Switcher */}
            <div className="brain-toolbar-group" role="group" aria-label="Agent orchestration mode">
              <button
                type="button"
                aria-pressed={mode === "deep_agent"}
                onClick={() => setMode("deep_agent")}
                className={`brain-mode-btn ${mode === "deep_agent" ? "is-active" : ""}`.trim()}
              >
                Deep Agent
              </button>
              <button
                type="button"
                aria-pressed={mode === "agent"}
                onClick={() => setMode("agent")}
                className={`brain-mode-btn ${mode === "agent" ? "is-active" : ""}`.trim()}
              >
                Single Agent
              </button>
              <button
                type="button"
                aria-pressed={mode === "orchestrate"}
                onClick={() => setMode("orchestrate")}
                className={`brain-mode-btn ${mode === "orchestrate" ? "is-active" : ""}`.trim()}
              >
                Multi-Specialist
              </button>
            </div>

            <Button variant="ghost" size="sm" onClick={handleClear}>
              New Chat
            </Button>
          </div>
        }
      />

      {/* Main Dual-Pane Workspace */}
      <div className={`brain-workspace ${sourcesDrawer.isOpen ? "has-drawer" : ""}`.trim()}>
        {/* Left/Center: Messages Scroll Area */}
        <div className="brain-messages-pane">
          {isBackendOffline && messages.length === 0 ? (
            <ErrorState
              title="Brainstorming unavailable offline"
              message={configError || offlineErrorObj}
              onRetry={() => {
                loadConfig()
                onRetry?.()
              }}
            />
          ) : isLoadingConfig && messages.length === 0 ? (
            <div className="page-stack" aria-busy="true" aria-label="Loading brainstorming workspace">
              <Skeleton variant="card" lines={3} />
              <Skeleton variant="line" lines={2} />
            </div>
          ) : (
            <>
              <div className="ag-stream">
                {configError && !isBackendOffline && (
                  <div className="brain-inline-notice" role="status">
                    <span>Welcome prompt config unavailable — ready for your research questions.</span>
                    <Button variant="ghost" size="sm" onClick={loadConfig}>
                      Retry
                    </Button>
                  </div>
                )}

                {messages.length === 0 ? (
                  <EmptyState
                    icon={<BrainIcon size={24} />}
                    title="Start a technical brainstorming session"
                    description="Ask a question below or pick a suggested inquiry to search live web sources, GitHub, and internal KB."
                  />
                ) : (
                  messages.map((m) => {
                const isUser = m.role === "user"
                const activeMsgTab = messageTabs[m.id] || "answer"
                const msgSources = m.sourceItems || []
                const hasThoughtData =
                  !isUser &&
                  !m.isError &&
                  Boolean(
                    (m.searchActivity && m.searchActivity.length > 0) ||
                      (m.searchQueries && m.searchQueries.length > 0) ||
                      m.deepAgentMeta
                  )
                const isThoughtExpanded = Boolean(expandedThoughts[m.id])
                const thoughtStepCount =
                  (m.deepAgentMeta?.totalSteps || 0) || (m.searchActivity?.length || 0)

                return (
                  <div key={m.id} className={`brain-msg ${isUser ? "is-user" : "is-agent"}`}>
                    <div className="brain-msg__meta">
                      {!isUser && (
                        <span className="ag-agent-avatar" aria-hidden="true">
                          <SparklesIcon size={12} color="var(--cyan)" />
                        </span>
                      )}
                      <span className="ag-msg-author">{isUser ? "You" : "AI Research Agent"}</span>
                      <span aria-hidden="true">·</span>
                      <span>{m.timestamp}</span>

                      {!isUser && (m.providerUsed || m.modelUsed) && (
                        <Pill tone={m.providerUsed === "hosted" ? "violet" : "success"}>
                          {m.providerUsed === "hosted" ? "Infospica" : "Local"}
                          {m.modelUsed ? ` · ${m.modelUsed}` : ""}
                        </Pill>
                      )}

                      {m.searchEngine && m.searchEngine !== "disabled" && (
                        <Pill tone="cyan">
                          {m.searchEngine === "google" ? "Google" : m.searchEngine === "bing" ? "Bing" : "Google & Bing"}
                        </Pill>
                      )}

                      {m.sourcesCount > 0 && (
                        <button
                          type="button"
                          className="brain-sources-trigger"
                          onClick={() =>
                            handleOpenSourcesDrawer(msgSources, null, null, {
                              searchQueries: m.searchQueries,
                              searchActivity: m.searchActivity,
                              searchEngine: m.searchEngine,
                            })
                          }
                        >
                          {m.sourcesCount} sources →
                        </button>
                      )}
                    </div>

                    <div
                      className={`brain-bubble ${
                        isUser ? "is-user" : m.isError ? "is-error" : "is-agent"
                      }`}
                    >
                      {/* Antigravity-style Collapsible Thought & Execution Trace */}
                      {hasThoughtData && (
                        <div className={`ag-thought-card ${isThoughtExpanded ? "is-open" : ""}`}>
                          <button
                            type="button"
                            className="ag-thought-card__toggle"
                            aria-expanded={isThoughtExpanded}
                            onClick={() =>
                              setExpandedThoughts((prev) => ({
                                ...prev,
                                [m.id]: !prev[m.id],
                              }))
                            }
                          >
                            <span className="ag-thought-card__dot" aria-hidden="true" />
                            <span className="ag-thought-card__label">
                              {m.deepAgentMeta
                                ? `Deep Agent · ${m.deepAgentMeta.status || "done"}`
                                : "Thought & Search Process"}
                            </span>
                            <span className="ag-thought-card__summary">
                              {[
                                thoughtStepCount > 0 ? `${thoughtStepCount} steps` : null,
                                msgSources.length > 0 ? `${msgSources.length} sources` : null,
                                m.deepAgentMeta?.usage?.total_tokens
                                  ? `${Number(m.deepAgentMeta.usage.total_tokens).toLocaleString()} tok`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                            <span className="ag-thought-card__chevron" aria-hidden="true">
                              {isThoughtExpanded ? "▾" : "▸"}
                            </span>
                          </button>

                          {isThoughtExpanded && (
                            <div className="ag-thought-card__body">
                              {m.searchQueries && m.searchQueries.length > 0 && (
                                <div className="ag-thought-section">
                                  <div className="ag-thought-section__title">Search Queries</div>
                                  <div className="brain-queries-row">
                                    {m.searchQueries.map((q, qIdx) => (
                                      <Pill key={qIdx} tone="cyan">
                                        &quot;{q}&quot;
                                      </Pill>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {m.searchActivity && m.searchActivity.length > 0 && (
                                <div className="ag-thought-section">
                                  <div className="ag-thought-section__title">Execution Steps</div>
                                  <div className="brain-steps-list">
                                    {m.searchActivity.map((act, actIdx) => (
                                      <div key={actIdx} className="brain-step-row">
                                        <span className="brain-step-row__check" aria-hidden="true">✓</span>
                                        <span className="brain-step-row__tag">{act.step.toUpperCase()}</span>
                                        <span className="brain-step-row__title">{act.title}</span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {m.deepAgentMeta && (
                                <div className="ag-thought-section">
                                  <div className="ag-thought-section__head">
                                    <span className="ag-thought-section__title">
                                      Deep Agent Run · <code>{m.deepAgentMeta.runId}</code>
                                    </span>
                                    <span className="ag-thought-section__meta">
                                      {m.deepAgentMeta.totalSteps} steps · {m.deepAgentMeta.status}
                                    </span>
                                  </div>

                                  {m.deepAgentMeta.plan?.strategy && (
                                    <div className="ag-plan-box">
                                      <strong>Plan (rev {m.deepAgentMeta.plan.revision || 1}):</strong>{" "}
                                      {m.deepAgentMeta.plan.strategy}
                                    </div>
                                  )}

                                  {m.deepAgentMeta.todos?.length > 0 && (
                                    <ul className="ag-todo-list">
                                      {m.deepAgentMeta.todos.map((t) => (
                                        <li key={t.id} className={`ag-todo-item is-${t.status || "pending"}`}>
                                          <span className="ag-todo-item__badge">{t.status}</span>
                                          <span>{t.title}</span>
                                        </li>
                                      ))}
                                    </ul>
                                  )}

                                  {m.deepAgentMeta.subAgents?.length > 0 && (
                                    <div className="ag-meta-line">
                                      <strong>Sub-agents ({m.deepAgentMeta.subAgents.length}):</strong>{" "}
                                      {m.deepAgentMeta.subAgents
                                        .map((sa) => `${sa.role} (${sa.specialist_type}: ${sa.status})`)
                                        .join(" · ")}
                                    </div>
                                  )}

                                  {m.deepAgentMeta.workspaceArtifacts?.length > 0 && (
                                    <div className="ag-meta-line">
                                      <strong>Workspace Artifacts:</strong>{" "}
                                      {m.deepAgentMeta.workspaceArtifacts.map((p) => (
                                        <code key={p} className="ag-artifact-chip">{p}</code>
                                      ))}
                                    </div>
                                  )}

                                  {m.deepAgentMeta.selfCorrection?.total_failures > 0 && (
                                    <div className="ag-meta-line">
                                      <strong>Self-Correction:</strong>{" "}
                                      {m.deepAgentMeta.selfCorrection.total_failures} failure(s),{" "}
                                      {m.deepAgentMeta.selfCorrection.recoveries_succeeded} recovered,{" "}
                                      {m.deepAgentMeta.selfCorrection.budget_remaining} budget left
                                    </div>
                                  )}

                                  {m.deepAgentMeta.usage && (
                                    <div className="ag-usage-bar">
                                      <span>
                                        {m.deepAgentMeta.usage.total_tokens} tokens ({m.deepAgentMeta.usage.llm_calls} LLM calls)
                                      </span>
                                      <span>
                                        API: ${Number(m.deepAgentMeta.usage.actual_cost_usd || 0).toFixed(5)} · Est: $
                                        {Number(m.deepAgentMeta.usage.estimated_cost_usd || 0).toFixed(5)}
                                        {m.deepAgentMeta.usage.has_estimated_tokens ? " (estimated)" : ""}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Pending Human Approval Card (always surfaced clearly) */}
                      {!isUser && m.deepAgentMeta?.pendingApprovals?.length > 0 && (
                        <div className="ag-approval-card" role="region" aria-label="Pending human approval">
                          <div className="ag-approval-card__title">Human Approval Required</div>
                          {m.deepAgentMeta.pendingApprovals.map((appr) => (
                            <div key={appr.approval_id} className="ag-approval-card__row">
                              <span className="ag-approval-card__info">
                                <code>{appr.tool_name}</code> · <code>{appr.approval_id}</code>
                              </span>
                              <div className="ag-approval-card__actions">
                                <Button
                                  variant="primary"
                                  size="sm"
                                  disabled={isSending}
                                  onClick={() => handleApprovalDecision(m, appr, "approved")}
                                >
                                  Approve &amp; Resume
                                </Button>
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  disabled={isSending}
                                  onClick={() => handleApprovalDecision(m, appr, "rejected")}
                                >
                                  Reject
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Compact Response Tabs (Answer | Links & Sources) */}
                      {!isUser && !m.isError && msgSources.length > 0 && (
                        <div className="brain-msg-tabs-row">
                          <div className="brain-msg-tabs" role="tablist" aria-label="Message response views">
                            <button
                              type="button"
                              role="tab"
                              aria-selected={activeMsgTab === "answer"}
                              className={`brain-msg-tab ${activeMsgTab === "answer" ? "is-active" : ""}`.trim()}
                              onClick={() => setMessageTabs((prev) => ({ ...prev, [m.id]: "answer" }))}
                            >
                              <SparklesIcon size={13} color={activeMsgTab === "answer" ? "var(--cyan)" : "currentColor"} />
                              <span>Answer</span>
                            </button>

                            <button
                              type="button"
                              role="tab"
                              aria-selected={activeMsgTab === "links"}
                              className={`brain-msg-tab ${activeMsgTab === "links" ? "is-active" : ""}`.trim()}
                              onClick={() => setMessageTabs((prev) => ({ ...prev, [m.id]: "links" }))}
                            >
                              <GlobeIcon size={13} color={activeMsgTab === "links" ? "var(--cyan)" : "currentColor"} />
                              <span>Sources ({msgSources.length})</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {/* TAB 1: ANSWER + COMPACT CLICKABLE SOURCE STRIP */}
                      {activeMsgTab === "answer" && (
                        <>
                          {!isUser && msgSources.length > 0 && (
                            <div className="brain-source-strip-wrap">
                              <div className="brain-source-strip">
                                {msgSources.slice(0, 6).map((src, sIdx) => {
                                  const domain = getDomain(src)
                                  const isSelectedHere =
                                    sourcesDrawer.isOpen && sourcesDrawer.selectedSource?.url === src.url
                                  return (
                                    <button
                                      key={sIdx}
                                      type="button"
                                      className={`brain-source-mini ${isSelectedHere ? "is-selected" : ""}`.trim()}
                                      onClick={() =>
                                        handleOpenSourcesDrawer(msgSources, src, sIdx, {
                                          searchQueries: m.searchQueries,
                                          searchActivity: m.searchActivity,
                                          searchEngine: m.searchEngine,
                                        })
                                      }
                                    >
                                      <div className="brain-source-mini__head">
                                        {renderFavicon(src, "sm")}
                                        <span className="brain-source-mini__domain">
                                          {domain || src.source || "web"}
                                        </span>
                                        <span className="brain-source-mini__idx">{sIdx + 1}</span>
                                      </div>
                                      <div className="brain-source-mini__title">{src.title}</div>
                                    </button>
                                  )
                                })}
                              </div>
                            </div>
                          )}

                          <FormattedMessage
                            content={m.content}
                            isUser={isUser}
                            hideActions={m.id === 1}
                            sources={msgSources}
                            onFollowUp={(prompt) => handleSend(prompt)}
                            onSelectSource={(src, idx) =>
                              handleOpenSourcesDrawer(msgSources, src, idx, {
                                searchQueries: m.searchQueries,
                                searchActivity: m.searchActivity,
                                searchEngine: m.searchEngine,
                              })
                            }
                            onOpenSourcesDrawer={(srcs, selected) =>
                              handleOpenSourcesDrawer(srcs, selected || null, null, {
                                searchQueries: m.searchQueries,
                                searchActivity: m.searchActivity,
                                searchEngine: m.searchEngine,
                              })
                            }
                          />

                          {!isUser && !m.isError && m.id !== 1 && (
                            <div className="brain-assess-row">
                              <Button
                                variant="secondary"
                                size="sm"
                                className="assess-answer-button"
                                onClick={() => onGenerateFeasibility?.(m.content)}
                              >
                                Assess this answer for feasibility
                              </Button>
                            </div>
                          )}
                        </>
                      )}

                      {/* TAB 2: LINKS & SOURCES FULL LIST */}
                      {activeMsgTab === "links" && (
                        <div className="brain-tab-stack">
                          <div className="brain-tab-hint">
                            Click any source below to view its extracted content &amp; full details in the Source Reader:
                          </div>
                          <div className="brain-links-grid">
                            {msgSources.map((src, sIdx) => (
                              <button
                                key={sIdx}
                                type="button"
                                className="brain-link-card"
                                onClick={() =>
                                  handleOpenSourcesDrawer(msgSources, src, sIdx, {
                                    searchQueries: m.searchQueries,
                                    searchActivity: m.searchActivity,
                                    searchEngine: m.searchEngine,
                                  })
                                }
                              >
                                <div className="brain-link-card__top">
                                  <div className="brain-link-card__origin">
                                    {renderFavicon(src, "sm")}
                                    <span className="brain-link-card__domain">
                                      {src.domain || src.source || "web"}
                                    </span>
                                    <ShieldCheckIcon size={12} color="var(--success-text)" />
                                  </div>
                                  <Pill tone="cyan">{src.source || src.engine || `#${sIdx + 1}`}</Pill>
                                </div>
                                <div className="brain-link-card__title">{src.title}</div>
                                {(src.snippet || src.summary) && (
                                  <div className="brain-link-card__snippet">
                                    {src.snippet || src.summary}
                                  </div>
                                )}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })
                )}

                {isFreshChat && !isBackendOffline && renderSuggestedInquiries(true)}

                {isSending && (
                  <div className="brain-sending-box" role="status" aria-live="polite">
                    <RefreshIcon size={16} spinning={true} color="var(--cyan)" />
                    <div className="brain-sending-box__text">
                      <span className="brain-sending-box__title">
                        {webSearchEnabled
                          ? searchPhaseMessages[searchPhase]
                          : "AI Research Agent analyzing database and reasoning..."}
                      </span>
                      <span className="brain-sending-box__sub">
                        {webSearchEnabled
                          ? `Real-time search across ${engineLabel} & developer ecosystems`
                          : "Querying local repository vector indexes"}
                      </span>
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>
            </>
          )}
        </div>

        {/* Right Side Panel: Sources & Data Reader */}
        {sourcesDrawer.isOpen && (
          <aside className="brain-sources-aside" aria-label="Sources & data reader">
            <div className="brain-sources-aside__head">
              {sourcesDrawer.selectedSource ? (
                <button
                  type="button"
                  className="brain-sources-back"
                  onClick={() =>
                    setSourcesDrawer((prev) => ({
                      ...prev,
                      selectedSource: null,
                      selectedIndex: null,
                    }))
                  }
                >
                  ← All {sourcesDrawer.sources.length} Sources
                </button>
              ) : (
                <div className="brain-sources-aside__title-row">
                  <GlobeIcon size={15} color="var(--cyan)" />
                  <span className="brain-sources-aside__title">
                    Sources ({sourcesDrawer.sources.length})
                  </span>
                </div>
              )}

              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSourcesDrawer((prev) => ({ ...prev, isOpen: false }))}
                aria-label="Close sources panel"
              >
                <XIcon size={14} />
              </Button>
            </div>

            <div className="brain-sources-aside__body">
              {sourcesDrawer.selectedSource ? (
                (() => {
                  const src = sourcesDrawer.selectedSource
                  const cached = fetchedContentCache[src.url] || {}
                  const fullContent = src.content || cached.content || ""
                  const isLoadingContent = cached.loading
                  const fetchError = cached.error
                  const domain = getDomain(src)

                  return (
                    <div className="brain-reader">
                      <div className="brain-reader__origin-row">
                        <div className="brain-reader__origin">
                          {renderFavicon(src, "lg")}
                          <span className="brain-reader__domain">{domain}</span>
                          <ShieldCheckIcon size={14} color="var(--success-text)" />
                        </div>
                        <Pill tone="cyan">via {src.source || src.engine || "Web Search"}</Pill>
                      </div>

                      <div>
                        <h3 className="brain-reader__title">{src.title}</h3>
                        {src.url && (
                          <div className="brain-reader__link-row">
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="brain-reader__open-link"
                            >
                              <span>Open Original Page</span>
                              <ExternalLinkIcon size={12} />
                            </a>
                            {src.relevance_score && (
                              <span className="brain-reader__relevance">
                                {src.relevance_score}% relevance
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {(src.snippet || src.summary) && (
                        <div className="brain-reader__snippet-box">
                          <div className="brain-reader__box-kicker">Search Snippet</div>
                          <div className="brain-reader__snippet-text">
                            {src.snippet || src.summary}
                          </div>
                        </div>
                      )}

                      <div className="brain-reader__content-box">
                        <div className="brain-reader__content-head">
                          <span className="brain-reader__content-kicker">Extracted Page Data</span>
                          {!fullContent && !isLoadingContent && src.url && (
                            <button
                              type="button"
                              className="brain-reader__reload-btn"
                              onClick={() => loadSourceContent(src)}
                            >
                              ↻ Reload Content
                            </button>
                          )}
                        </div>

                        {isLoadingContent ? (
                          <div className="brain-reader__loading">
                            <RefreshIcon size={14} spinning={true} color="var(--cyan)" />
                            <span>Fetching readable text from {domain}...</span>
                          </div>
                        ) : fullContent ? (
                          <div className="brain-reader__full-text">{fullContent}</div>
                        ) : (
                          <div className="brain-reader__fallback">
                            {fetchError
                              ? `Direct page fetch note: ${fetchError}. Use "Open Original Page" above to view in your browser.`
                              : "Summary snippet displayed above. Click 'Open Original Page' to view full media/interactive content."}
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })()
              ) : (
                <>
                  {sourcesDrawer.searchQueries && sourcesDrawer.searchQueries.length > 0 && (
                    <div className="brain-drawer-query-box">
                      <span className="brain-drawer-query-box__label">Searched via: </span>
                      <span>
                        {sourcesDrawer.searchEngine === "google"
                          ? "Google"
                          : sourcesDrawer.searchEngine === "bing"
                          ? "Bing"
                          : "Google & Bing"}
                      </span>
                      <div className="brain-drawer-query-box__q">
                        &quot;{sourcesDrawer.searchQueries[0]}&quot;
                      </div>
                    </div>
                  )}

                  {sourcesDrawer.sources.map((src, sIdx) => {
                    const domain = getDomain(src)
                    return (
                      <button
                        key={sIdx}
                        type="button"
                        className="brain-drawer-source-item"
                        onClick={() => {
                          setSourcesDrawer((prev) => ({
                            ...prev,
                            selectedSource: src,
                            selectedIndex: sIdx,
                          }))
                          loadSourceContent(src)
                        }}
                      >
                        <div className="brain-drawer-source-item__top">
                          <div className="brain-drawer-source-item__origin">
                            {renderFavicon(src, "sm")}
                            <span className="brain-drawer-source-item__domain">
                              {domain || src.source || "web"}
                            </span>
                            <ShieldCheckIcon size={12} color="var(--success-text)" />
                            {src.source_label && src.source_label !== "Web" && (
                              <Pill tone={getSourceLabelTone(src.source_label)}>
                                {src.source_label}
                              </Pill>
                            )}
                          </div>
                          <span className="brain-drawer-source-item__src">
                            {src.source || `#${sIdx + 1}`}
                          </span>
                        </div>
                        <div className="brain-drawer-source-item__title">{src.title}</div>
                        {(src.snippet || src.summary) && (
                          <div className="brain-drawer-source-item__snippet">
                            {src.snippet || src.summary}
                          </div>
                        )}
                        <div className="brain-drawer-source-item__cta">
                          Click to read full source data →
                        </div>
                      </button>
                    )
                  })}
                </>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Quick Prompts Bar (compact below chat once conversation starts) */}
      {!isFreshChat && !isBackendOffline && renderSuggestedInquiries(false)}

      {/* Prompt Input Form */}
      <form
        className="brain-input-form"
        onSubmit={(e) => {
          e.preventDefault()
          handleSend()
        }}
      >
        {isBackendOffline && (
          <div className="brain-offline-note" role="status">
            Backend offline — Send is disabled until the server on :8000 responds.
          </div>
        )}
        <div className="brain-input-form__row">
          <div className={`brain-input-form__icon ${webSearchEnabled ? "is-active" : ""}`.trim()}>
            <SparklesIcon size={16} />
          </div>

          <label htmlFor="brain-query-input" className="sr-only">
            Ask a research question
          </label>
          <textarea
            ref={textareaRef}
            id="brain-query-input"
            rows={1}
            className="brain-input-form__field brain-input-form__textarea"
            value={input}
            onChange={(e) => {
              setInput(e.target.value)
              e.target.style.height = "auto"
              e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault()
                if (!isSending && !isBackendOffline && input.trim()) {
                  handleSend()
                  if (textareaRef.current) textareaRef.current.style.height = "auto"
                }
              }
            }}
            placeholder={
              isBackendOffline
                ? "Backend offline — reconnect to send research queries…"
                : `Ask anything across ${
                    webSearchEnabled
                      ? engineLabel + (sourceFocus !== "all" ? ` (${sourceFocus})` : "")
                      : "local knowledge base"
                  }…`
            }
            disabled={isSending || isBackendOffline}
          />

          <Button
            type="submit"
            variant="primary"
            size="sm"
            className="ag-send-btn"
            disabled={isSending || isBackendOffline || !input.trim()}
            title={isBackendOffline ? "Send disabled while backend is offline" : "Send"}
            aria-label="Send message"
          >
            <SendIcon size={14} />
          </Button>
        </div>

        <div className="brain-input-form__footer">
          <div className="brain-pill-group" role="group" aria-label="Search depth mode">
            <span className="brain-pill-group__label">Mode:</span>
            {[
              { id: "standard", label: "Standard" },
              { id: "pro", label: "Pro Search" },
              { id: "deep", label: "Deep Research" },
              { id: "internal", label: "Internal KB" },
            ].map((mOpt) => (
              <button
                key={mOpt.id}
                type="button"
                aria-pressed={searchMode === mOpt.id}
                onClick={() => setSearchMode(mOpt.id)}
                className={`brain-pill-btn ${searchMode === mOpt.id ? "is-cyan" : ""}`.trim()}
              >
                {mOpt.label}
              </button>
            ))}
          </div>

          <div className="brain-pill-group" role="group" aria-label="Source focus">
            <span className="brain-pill-group__label">Focus:</span>
            {[
              { id: "all", label: "All Web" },
              { id: "academic", label: "Academic" },
              { id: "code", label: "Code & GitHub" },
              { id: "government", label: "Gov & Official" },
            ].map((fOpt) => (
              <button
                key={fOpt.id}
                type="button"
                aria-pressed={sourceFocus === fOpt.id}
                onClick={() => setSourceFocus(fOpt.id)}
                className={`brain-pill-btn ${sourceFocus === fOpt.id ? "is-violet" : ""}`.trim()}
              >
                {fOpt.label}
              </button>
            ))}
          </div>
        </div>
      </form>
    </div>
  )
}
