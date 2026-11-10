import React, { useState, useEffect, useRef } from "react"
import {
  SendIcon,
  SparklesIcon,
  BrainIcon,
  ExternalLinkIcon,
  RefreshIcon,
  GlobeIcon,
  SearchIcon,
  ShieldCheckIcon,
  XIcon,
} from "../components/common/Icons"
import { runAgent, runOrchestrate, fetchConfig, fetchWebSourceContent } from "../services/api"
import { FormattedMessage } from "../components/common/FormattedMessage"
import { useConfirm } from "../components/common/ui"

export function Brainstorming({ initialQuery = "", onGenerateFeasibility, initialRuntimeProvider = "hosted" }) {
  const confirmDialog = useConfirm()
  const [config, setConfig] = useState(null)
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState("")
  const [isSending, setIsSending] = useState(false)
  const [mode, setMode] = useState("agent")
  const [searchMode, setSearchMode] = useState("standard") // "standard" | "pro" | "deep" | "internal"
  const [sourceFocus, setSourceFocus] = useState("all") // "all" | "academic" | "code" | "government" | "internal"
  const [runtimeProvider, setRuntimeProvider] = useState(initialRuntimeProvider)

  useEffect(() => { setRuntimeProvider(initialRuntimeProvider) }, [initialRuntimeProvider])
  const [webSearchEnabled, setWebSearchEnabled] = useState(true)
  const [searchEngine, setSearchEngine] = useState("all") // "all" | "google" | "bing"
  const messagesEndRef = useRef(null)
  const [searchPhase, setSearchPhase] = useState(0)
  const [expandedActivity, setExpandedActivity] = useState({}) // msgId -> boolean
  const [messageTabs, setMessageTabs] = useState({}) // msgId -> "answer" | "links" | "steps"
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

  const engineLabel = searchEngine === "google" ? "Google" : searchEngine === "bing" ? "Bing" : "Google & Bing"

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
    `Reading web articles and extracting technical benchmarks...`,
    `Synthesizing findings with inline verified citations [1], [2]...`,
  ]

  useEffect(() => {
    let cancelled = false
    const loadConfig = async () => {
      try {
        const res = await fetchConfig("brainstorm_welcome_message")
        if (!cancelled && res.value) {
          setConfig(res.value)
          if (messages.length === 0) {
            setMessages([
              {
                id: 1,
                role: "agent",
                content: res.value,
                timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
                citations: [],
              },
            ])
          }
        }
      } catch (err) {
        console.warn("Config load failed:", err)
      }
    }
    loadConfig()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (initialQuery) {
      handleSend(initialQuery)
    }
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

      if (mode === "orchestrate" || searchMode === "deep") {
        const data = await runOrchestrate({
          objective: text.trim(),
          specialists: "ai_llm,agentic_ai,developer_tools",
          parallel: true,
          enableWebSearch: webSearchEnabled,
          searchEngine: searchEngine,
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
          searchEngine: searchEngine,
          searchMode: searchMode,
          sourceFocus: sourceFocus,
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
      const resetMsg = config || "Brainstorming workspace reset. What technology, architecture, or repository should we explore next?"
      const initial = [
        {
          id: 1,
          role: "agent",
          content: resetMsg,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      ]
      setMessages(initial)
      localStorage.setItem("ai_brainstorm_history", JSON.stringify(initial))
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "calc(100vh - 170px)", gap: 16 }}>
      {/* Header bar */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: "var(--color-foreground)", display: "flex", alignItems: "center", gap: 10 }}>
            <SparklesIcon size={22} color="var(--accent-purple-light)" />
            <span>Interactive Research Brainstorming</span>
          </h2>
          <p style={{ fontSize: 13, color: "var(--text-dim)", marginTop: 2 }}>
            Real-time technical dialogue powered by live Google & Bing search engines, repository intelligence, and multi-agent reasoning
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          {/* Live Search Engines Toolbar */}
          <div style={{ display: "flex", alignItems: "center", background: "var(--bg-card)", padding: "3px 6px", borderRadius: 8, border: "1px solid var(--color-border)", gap: 6 }}>
            <button
              type="button"
              onClick={() => setWebSearchEnabled(!webSearchEnabled)}
              title="Toggle Live Web Search on Google and Bing"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                background: webSearchEnabled ? "rgba(16, 185, 129, 0.15)" : "transparent",
                color: webSearchEnabled ? "#10b981" : "var(--text-muted)",
                border: webSearchEnabled ? "1px solid rgba(16, 185, 129, 0.3)" : "1px solid transparent",
                padding: "4px 8px",
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <GlobeIcon size={14} color={webSearchEnabled ? "#10b981" : "var(--text-muted)"} />
              <span>Web Search: {webSearchEnabled ? "ON" : "OFF"}</span>
            </button>

            {webSearchEnabled && (
              <div style={{ display: "flex", gap: 3, paddingLeft: 4, borderLeft: "1px solid var(--color-border)" }}>
                {[
                  { id: "all", label: "Google + Bing" },
                  { id: "google", label: "Google" },
                  { id: "bing", label: "Bing" },
                ].map((eng) => (
                  <button
                    key={eng.id}
                    type="button"
                    onClick={() => setSearchEngine(eng.id)}
                    style={{
                      background: searchEngine === eng.id ? "rgba(56, 189, 248, 0.2)" : "transparent",
                      color: searchEngine === eng.id ? "#38bdf8" : "var(--text-dim)",
                      border: searchEngine === eng.id ? "1px solid rgba(56, 189, 248, 0.4)" : "1px solid transparent",
                      padding: "3px 8px",
                      borderRadius: 4,
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {eng.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* AI Runtime Selector */}
          <div style={{ display: "flex", alignItems: "center", background: "var(--bg-card)", padding: "3px 6px", borderRadius: 8, border: "1px solid var(--color-border)", gap: 4 }}>
            <span style={{ fontSize: 11, color: "var(--text-muted)", paddingLeft: 4, fontWeight: 600 }}>AI:</span>
            <button
              type="button"
              onClick={() => setRuntimeProvider("hosted")}
              title="Use Infospica Cloud AI (https://chatbot.infospica.in)"
              style={{
                background: runtimeProvider === "hosted" ? "rgba(124, 58, 237, 0.25)" : "transparent",
                color: runtimeProvider === "hosted" ? "#a78bfa" : "var(--text-dim)",
                border: runtimeProvider === "hosted" ? "1px solid #7c3aed" : "1px solid transparent",
                padding: "3px 8px",
                borderRadius: 4,
                fontSize: 11,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              ☁️ Infospica
            </button>
            <button
              type="button"
              onClick={() => setRuntimeProvider("local")}
              title="Use Local System Ollama (http://localhost:11434)"
              style={{
                background: runtimeProvider === "local" ? "rgba(16, 185, 129, 0.25)" : "transparent",
                color: runtimeProvider === "local" ? "#34d399" : "var(--text-dim)",
                border: runtimeProvider === "local" ? "1px solid #10b981" : "1px solid transparent",
                padding: "3px 8px",
                borderRadius: 4,
                fontSize: 11,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              💻 Local Ollama
            </button>
          </div>

          {/* Mode Switcher */}
          <div style={{ display: "flex", background: "var(--bg-card)", padding: 3, borderRadius: 8, border: "1px solid var(--color-border)" }}>
            <button
              onClick={() => setMode("agent")}
              style={{
                background: mode === "agent" ? "linear-gradient(135deg, #7c3aed 0%, #6366f1 100%)" : "transparent",
                color: mode === "agent" ? "#ffffff" : "var(--text-dim)",
                border: "none",
                padding: "5px 12px",
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                minHeight: 34,
              }}
            >
              Single Agent
            </button>
            <button
              onClick={() => setMode("orchestrate")}
              style={{
                background: mode === "orchestrate" ? "linear-gradient(135deg, #7c3aed 0%, #6366f1 100%)" : "transparent",
                color: mode === "orchestrate" ? "#ffffff" : "var(--text-dim)",
                border: "none",
                padding: "5px 12px",
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                minHeight: 34,
              }}
            >
              Multi-Specialist
            </button>
          </div>

          <button onClick={handleClear} className="btn-secondary" style={{ padding: "6px 12px", fontSize: 12 }}>
            Clear Chat
          </button>
        </div>
      </div>

      {/* Main Perplexity Dual-Pane Workspace (Answers + Right Sources & Data Reader) */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "grid",
          gridTemplateColumns: sourcesDrawer.isOpen ? "minmax(0, 1fr) 365px" : "minmax(0, 1fr)",
          gap: 16,
        }}
      >
        {/* Left/Center: Messages Scroll Area */}
        <div
          className="glass-panel"
          style={{
            overflowY: "auto",
            padding: "24px",
            display: "flex",
            flexDirection: "column",
            gap: 18,
          }}
        >
          {messages.map((m) => {
            const isUser = m.role === "user"
            const activeMsgTab = messageTabs[m.id] || "answer"
            const msgSources = m.sourceItems || []

            return (
              <div
                key={m.id}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: isUser ? "flex-end" : "flex-start",
                  gap: 6,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, color: "var(--text-muted)", flexWrap: "wrap" }}>
                  <span>{isUser ? "You" : "AI Research Agent"}</span>
                  <span>•</span>
                  <span>{m.timestamp}</span>

                  {!isUser && (m.providerUsed || m.modelUsed) && (
                    <span
                      style={{
                        background: m.providerUsed === "hosted" ? "rgba(124, 58, 237, 0.15)" : "rgba(16, 185, 129, 0.15)",
                        color: m.providerUsed === "hosted" ? "#a78bfa" : "#34d399",
                        border: `1px solid ${m.providerUsed === "hosted" ? "rgba(124, 58, 237, 0.3)" : "rgba(16, 185, 129, 0.3)"}`,
                        padding: "1px 6px",
                        borderRadius: 4,
                        fontSize: 10,
                        fontWeight: 600,
                      }}
                    >
                      {m.providerUsed === "hosted" ? "☁️ Infospica" : "💻 Local"}
                      {m.modelUsed ? ` (${m.modelUsed})` : ""}
                    </span>
                  )}

                  {m.searchEngine && m.searchEngine !== "disabled" && (
                    <span
                      style={{
                        background: "rgba(56, 189, 248, 0.12)",
                        color: "#38bdf8",
                        border: "1px solid rgba(56, 189, 248, 0.25)",
                        padding: "1px 6px",
                        borderRadius: 4,
                        fontSize: 10,
                        fontWeight: 600,
                      }}
                    >
                      🌐 Searched: {m.searchEngine === "google" ? "Google" : m.searchEngine === "bing" ? "Bing" : "Google & Bing"}
                    </span>
                  )}

                  {m.sourcesCount > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        handleOpenSourcesDrawer(msgSources, null, null, {
                          searchQueries: m.searchQueries,
                          searchActivity: m.searchActivity,
                          searchEngine: m.searchEngine,
                        })
                      }
                      style={{
                        background: "rgba(0, 240, 255, 0.12)",
                        color: "var(--accent-cyan)",
                        border: "1px solid rgba(0, 240, 255, 0.25)",
                        padding: "1px 7px",
                        borderRadius: 4,
                        fontSize: 10,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      {m.sourcesCount} verified sources →
                    </button>
                  )}
                </div>

                <div
                  style={{
                    maxWidth: isUser ? "75%" : "100%",
                    padding: "18px 22px",
                    borderRadius: 16,
                    borderTopRightRadius: isUser ? 4 : 16,
                    borderTopLeftRadius: !isUser ? 4 : 16,
                    background: isUser
                      ? "linear-gradient(135deg, #6366f1 0%, #7c3aed 100%)"
                      : m.isError
                      ? "rgba(244, 63, 94, 0.15)"
                      : "rgba(18, 26, 45, 0.95)",
                    border: isUser
                      ? "1px solid rgba(124, 58, 237, 0.4)"
                      : m.isError
                      ? "1px solid rgba(244, 63, 94, 0.4)"
                      : "1px solid rgba(255, 255, 255, 0.1)",
                    color: isUser ? "#ffffff" : m.isError ? "var(--accent-rose)" : "var(--color-foreground)",
                    fontSize: 13.5,
                    lineHeight: 1.6,
                    boxShadow: isUser ? "0 4px 18px rgba(124, 58, 237, 0.3)" : "0 4px 20px rgba(0, 0, 0, 0.4)",
                    width: isUser ? "auto" : "100%",
                  }}
                >
                  {/* Perplexity Top Tabs (Answer | Links/Sources | Search Trail) */}
                  {!isUser && !m.isError && (msgSources.length > 0 || (m.searchActivity && m.searchActivity.length > 0)) && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                        paddingBottom: 10,
                        marginBottom: 14,
                        flexWrap: "wrap",
                        gap: 8,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                        <button
                          type="button"
                          onClick={() => setMessageTabs((prev) => ({ ...prev, [m.id]: "answer" }))}
                          style={{
                            background: "transparent",
                            border: "none",
                            borderBottom: activeMsgTab === "answer" ? "2px solid #38bdf8" : "2px solid transparent",
                            padding: "4px 2px",
                            color: activeMsgTab === "answer" ? "#ffffff" : "var(--text-muted)",
                            fontSize: 12.5,
                            fontWeight: 700,
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                          }}
                        >
                          <SparklesIcon size={13} color={activeMsgTab === "answer" ? "#38bdf8" : "currentColor"} />
                          <span>Answer</span>
                        </button>

                        {msgSources.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setMessageTabs((prev) => ({ ...prev, [m.id]: "links" }))}
                            style={{
                              background: "transparent",
                              border: "none",
                              borderBottom: activeMsgTab === "links" ? "2px solid #38bdf8" : "2px solid transparent",
                              padding: "4px 2px",
                              color: activeMsgTab === "links" ? "#ffffff" : "var(--text-muted)",
                              fontSize: 12.5,
                              fontWeight: 700,
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 5,
                            }}
                          >
                            <GlobeIcon size={13} color={activeMsgTab === "links" ? "#38bdf8" : "currentColor"} />
                            <span>Links & Sources ({msgSources.length})</span>
                          </button>
                        )}

                        {m.searchActivity && m.searchActivity.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setMessageTabs((prev) => ({ ...prev, [m.id]: "steps" }))}
                            style={{
                              background: "transparent",
                              border: "none",
                              borderBottom: activeMsgTab === "steps" ? "2px solid #38bdf8" : "2px solid transparent",
                              padding: "4px 2px",
                              color: activeMsgTab === "steps" ? "#ffffff" : "var(--text-muted)",
                              fontSize: 12.5,
                              fontWeight: 700,
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 5,
                            }}
                          >
                            <SearchIcon size={13} color={activeMsgTab === "steps" ? "#38bdf8" : "currentColor"} />
                            <span>Search Trail ({m.searchActivity.length})</span>
                          </button>
                        )}
                      </div>

                      {m.searchQueries && m.searchQueries.length > 0 && (
                        <span
                          style={{
                            fontSize: 11,
                            color: "#94a3b8",
                            background: "rgba(15, 23, 42, 0.7)",
                            padding: "2px 8px",
                            borderRadius: 6,
                            border: "1px solid rgba(255, 255, 255, 0.06)",
                            maxWidth: 280,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                          title={`Searched for: ${m.searchQueries.join(", ")}`}
                        >
                          Query: "{m.searchQueries[0]}"
                        </span>
                      )}
                    </div>
                  )}

                  {/* TAB 1: ANSWER + COMPACT CLICKABLE SOURCE STRIP */}
                  {activeMsgTab === "answer" && (
                    <>
                      {!isUser && msgSources.length > 0 && (
                        <div style={{ width: "100%", marginBottom: 14 }}>
                          <div
                            style={{
                              display: "flex",
                              gap: 8,
                              overflowX: "auto",
                              paddingBottom: 4,
                              scrollbarWidth: "thin",
                            }}
                          >
                            {msgSources.slice(0, 6).map((src, sIdx) => {
                              let domain = src.domain
                              if (!domain && src.url) {
                                try {
                                  domain = new URL(src.url).hostname.replace("www.", "")
                                } catch (_) {
                                  domain = "web"
                                }
                              }
                              const isSelectedHere =
                                sourcesDrawer.isOpen && sourcesDrawer.selectedSource?.url === src.url
                              return (
                                <button
                                  key={sIdx}
                                  type="button"
                                  onClick={() =>
                                    handleOpenSourcesDrawer(msgSources, src, sIdx, {
                                      searchQueries: m.searchQueries,
                                      searchActivity: m.searchActivity,
                                      searchEngine: m.searchEngine,
                                    })
                                  }
                                  style={{
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: 4,
                                    padding: "8px 11px",
                                    background: isSelectedHere ? "rgba(56, 189, 248, 0.16)" : "rgba(15, 23, 42, 0.85)",
                                    border: isSelectedHere
                                      ? "1px solid rgba(56, 189, 248, 0.6)"
                                      : "1px solid rgba(255, 255, 255, 0.09)",
                                    borderRadius: 10,
                                    minWidth: 160,
                                    maxWidth: 215,
                                    textAlign: "left",
                                    flexShrink: 0,
                                    cursor: "pointer",
                                    transition: "all 0.15s ease",
                                  }}
                                  onMouseEnter={(e) => {
                                    e.currentTarget.style.borderColor = "rgba(56, 189, 248, 0.5)"
                                    e.currentTarget.style.background = "rgba(30, 41, 59, 0.9)"
                                  }}
                                  onMouseLeave={(e) => {
                                    e.currentTarget.style.borderColor = isSelectedHere
                                      ? "rgba(56, 189, 248, 0.6)"
                                      : "rgba(255, 255, 255, 0.09)"
                                    e.currentTarget.style.background = isSelectedHere
                                      ? "rgba(56, 189, 248, 0.16)"
                                      : "rgba(15, 23, 42, 0.85)"
                                  }}
                                >
                                  <div style={{ display: "flex", alignItems: "center", gap: 6, width: "100%" }}>
                                    {src.favicon ? (
                                      <img
                                        src={src.favicon}
                                        alt=""
                                        style={{ width: 14, height: 14, borderRadius: 3 }}
                                        onError={(e) => { e.target.style.display = "none" }}
                                      />
                                    ) : (
                                      <GlobeIcon size={13} color="#38bdf8" />
                                    )}
                                    <span style={{ fontSize: 10.5, color: "#94a3b8", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>
                                      {domain || src.source || "web"}
                                    </span>
                                    <span style={{ fontSize: 9.5, background: "rgba(56, 189, 248, 0.2)", color: "#38bdf8", padding: "1px 5px", borderRadius: 4, fontWeight: 700 }}>
                                      {sIdx + 1}
                                    </span>
                                  </div>
                                  <div style={{ fontSize: 11.5, fontWeight: 600, color: "#f8fafc", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", width: "100%" }}>
                                    {src.title}
                                  </div>
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )}

                      <FormattedMessage
                        content={m.content}
                        isUser={isUser}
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

                      {!isUser && !m.isError && (
                        <div style={{ marginTop: 10 }}>
                          <button
                            type="button"
                            className="btn-secondary assess-answer-button"
                            onClick={() => onGenerateFeasibility?.(m.content)}
                          >
                            Assess this answer for feasibility
                          </button>
                        </div>
                      )}
                    </>
                  )}

                  {/* TAB 2: LINKS & SOURCES FULL LIST */}
                  {activeMsgTab === "links" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <div style={{ fontSize: 12, color: "#94a3b8" }}>
                        Click any source below to view its extracted content & full details in the Source Reader:
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 10 }}>
                        {msgSources.map((src, sIdx) => (
                          <div
                            key={sIdx}
                            onClick={() =>
                              handleOpenSourcesDrawer(msgSources, src, sIdx, {
                                searchQueries: m.searchQueries,
                                searchActivity: m.searchActivity,
                                searchEngine: m.searchEngine,
                              })
                            }
                            style={{
                              padding: "12px",
                              borderRadius: 10,
                              background: "rgba(15, 23, 42, 0.85)",
                              border: "1px solid rgba(255, 255, 255, 0.08)",
                              cursor: "pointer",
                              display: "flex",
                              flexDirection: "column",
                              gap: 6,
                              transition: "border-color 0.15s ease",
                            }}
                            onMouseEnter={(e) => { e.currentTarget.style.borderColor = "rgba(56, 189, 248, 0.5)" }}
                            onMouseLeave={(e) => { e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.08)" }}
                          >
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                                {src.favicon ? (
                                  <img src={src.favicon} alt="" style={{ width: 14, height: 14, borderRadius: 3 }} onError={(e) => { e.target.style.display = "none" }} />
                                ) : (
                                  <GlobeIcon size={13} color="#38bdf8" />
                                )}
                                <span style={{ fontSize: 11, color: "#94a3b8", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                  {src.domain || src.source || "web"}
                                </span>
                                <ShieldCheckIcon size={12} color="#10b981" />
                              </div>
                              <span style={{ fontSize: 10, padding: "1px 6px", borderRadius: 4, background: "rgba(56, 189, 248, 0.15)", color: "#38bdf8", fontWeight: 700 }}>
                                {src.source || src.engine || `#${sIdx + 1}`}
                              </span>
                            </div>
                            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#f8fafc", lineHeight: 1.35 }}>
                              {src.title}
                            </div>
                            {(src.snippet || src.summary) && (
                              <div style={{ fontSize: 11.5, color: "#94a3b8", lineHeight: 1.45, display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                                {src.snippet || src.summary}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* TAB 3: SEARCH TRAIL / WHERE IT SEARCHED */}
                  {activeMsgTab === "steps" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <div style={{ fontSize: 12, color: "#94a3b8" }}>
                        Execution trace showing exact search engines, queries, and web sources consulted:
                      </div>
                      {m.searchQueries && m.searchQueries.length > 0 && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {m.searchQueries.map((q, qIdx) => (
                            <span
                              key={qIdx}
                              style={{
                                fontSize: 11.5,
                                padding: "4px 10px",
                                borderRadius: 999,
                                background: "rgba(56, 189, 248, 0.12)",
                                border: "1px solid rgba(56, 189, 248, 0.3)",
                                color: "#38bdf8",
                              }}
                            >
                              🔍 "{q}"
                            </span>
                          ))}
                        </div>
                      )}
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        {(m.searchActivity || []).map((act, actIdx) => (
                          <div
                            key={actIdx}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 10,
                              padding: "8px 12px",
                              borderRadius: 8,
                              background: "rgba(15, 23, 42, 0.75)",
                              border: "1px solid rgba(255, 255, 255, 0.06)",
                              fontSize: 12,
                              color: "#cbd5e1",
                            }}
                          >
                            <span style={{ color: "#10b981", fontWeight: 700 }}>✓</span>
                            <span style={{ fontWeight: 700, color: "#38bdf8", minWidth: 64, fontSize: 11 }}>
                              {act.step.toUpperCase()}
                            </span>
                            <span style={{ flex: 1 }}>{act.title}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )
          })}

          {isSending && (
            <div style={{ display: "flex", alignItems: "center", gap: 12, color: "var(--accent-cyan)", fontSize: 13, padding: "12px 16px", background: "rgba(15, 23, 42, 0.85)", borderRadius: 10, border: "1px solid rgba(56, 189, 248, 0.25)" }}>
              <RefreshIcon size={18} spinning={true} color="var(--accent-cyan)" />
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ fontWeight: 600, color: "#f8fafc" }}>
                  {webSearchEnabled ? searchPhaseMessages[searchPhase] : "AI Research Agent analyzing database and reasoning..."}
                </span>
                <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  {webSearchEnabled ? `Real-time search across ${engineLabel} & developer ecosystems` : "Querying local repository vector indexes"}
                </span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Right Side Panel: Perplexity-Style Sources & Data Reader */}
        {sourcesDrawer.isOpen && (
          <aside
            className="glass-panel"
            style={{
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              borderRadius: 12,
              background: "rgba(12, 18, 34, 0.96)",
              border: "1px solid rgba(56, 189, 248, 0.25)",
            }}
          >
            {/* Panel Header */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "14px 16px",
                borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                background: "rgba(15, 23, 42, 0.8)",
              }}
            >
              {sourcesDrawer.selectedSource ? (
                <button
                  type="button"
                  onClick={() => setSourcesDrawer((prev) => ({ ...prev, selectedSource: null, selectedIndex: null }))}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "#38bdf8",
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: 0,
                  }}
                >
                  <span>← All {sourcesDrawer.sources.length} Sources</span>
                </button>
              ) : (
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <GlobeIcon size={15} color="#38bdf8" />
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: "#f8fafc" }}>
                    Sources ({sourcesDrawer.sources.length})
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={() => setSourcesDrawer((prev) => ({ ...prev, isOpen: false }))}
                aria-label="Close sources panel"
                style={{
                  background: "rgba(255, 255, 255, 0.06)",
                  border: "none",
                  borderRadius: 6,
                  padding: "4px 6px",
                  color: "#94a3b8",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                }}
              >
                <XIcon size={14} />
              </button>
            </div>

            {/* Panel Body */}
            <div style={{ flex: 1, overflowY: "auto", padding: "14px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
              {sourcesDrawer.selectedSource ? (
                /* VIEW B: SELECTED SOURCE PROPER DATA READER */
                (() => {
                  const src = sourcesDrawer.selectedSource
                  const cached = fetchedContentCache[src.url] || {}
                  const fullContent = src.content || cached.content || ""
                  const isLoadingContent = cached.loading
                  const fetchError = cached.error
                  let domain = src.domain
                  if (!domain && src.url) {
                    try {
                      domain = new URL(src.url).hostname.replace("www.", "")
                    } catch (_) {
                      domain = "web"
                    }
                  }

                  return (
                    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                      {/* Source Origin Metadata */}
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                          {src.favicon ? (
                            <img src={src.favicon} alt="" style={{ width: 18, height: 18, borderRadius: 4 }} onError={(e) => { e.target.style.display = "none" }} />
                          ) : (
                            <GlobeIcon size={16} color="#38bdf8" />
                          )}
                          <span style={{ fontSize: 12.5, fontWeight: 700, color: "#e2e8f0" }}>
                            {domain || "web"}
                          </span>
                          <ShieldCheckIcon size={14} color="#10b981" />
                        </div>

                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: "rgba(56, 189, 248, 0.15)",
                            color: "#38bdf8",
                            border: "1px solid rgba(56, 189, 248, 0.3)",
                          }}
                        >
                          via {src.source || src.engine || "Web Search"}
                        </span>
                      </div>

                      {/* Title & Direct Link */}
                      <div>
                        <h3 style={{ fontSize: 15, fontWeight: 700, color: "#ffffff", lineHeight: 1.4, margin: "0 0 8px 0" }}>
                          {src.title}
                        </h3>
                        {src.url && (
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 5,
                                fontSize: 11.5,
                                fontWeight: 600,
                                color: "#38bdf8",
                                background: "rgba(56, 189, 248, 0.12)",
                                border: "1px solid rgba(56, 189, 248, 0.3)",
                                padding: "5px 10px",
                                borderRadius: 6,
                                textDecoration: "none",
                              }}
                            >
                              <span>Open Original Page</span>
                              <ExternalLinkIcon size={12} />
                            </a>
                            {src.relevance_score && (
                              <span style={{ fontSize: 11, color: "#10b981", fontWeight: 600 }}>
                                {src.relevance_score}% relevance
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Search Snippet */}
                      {(src.snippet || src.summary) && (
                        <div
                          style={{
                            padding: "10px 12px",
                            borderRadius: 8,
                            background: "rgba(56, 189, 248, 0.08)",
                            borderLeft: "3px solid #38bdf8",
                          }}
                        >
                          <div style={{ fontSize: 10.5, fontWeight: 700, color: "#38bdf8", textTransform: "uppercase", marginBottom: 4 }}>
                            Search Snippet
                          </div>
                          <div style={{ fontSize: 12.5, color: "#e2e8f0", lineHeight: 1.5 }}>
                            {src.snippet || src.summary}
                          </div>
                        </div>
                      )}

                      {/* Full Extracted Page Data */}
                      <div
                        style={{
                          padding: "12px",
                          borderRadius: 8,
                          background: "rgba(15, 23, 42, 0.75)",
                          border: "1px solid rgba(255, 255, 255, 0.08)",
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                          <span style={{ fontSize: 11, fontWeight: 700, color: "#a78bfa", textTransform: "uppercase" }}>
                            Extracted Page Data
                          </span>
                          {!fullContent && !isLoadingContent && src.url && (
                            <button
                              type="button"
                              onClick={() => loadSourceContent(src)}
                              style={{
                                fontSize: 11,
                                color: "#38bdf8",
                                background: "transparent",
                                border: "none",
                                cursor: "pointer",
                                fontWeight: 600,
                              }}
                            >
                              ↻ Reload Content
                            </button>
                          )}
                        </div>

                        {isLoadingContent ? (
                          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#94a3b8", fontSize: 12, padding: "12px 0" }}>
                            <RefreshIcon size={14} spinning={true} color="#38bdf8" />
                            <span>Fetching readable text from {domain}...</span>
                          </div>
                        ) : fullContent ? (
                          <div
                            style={{
                              fontSize: 12.5,
                              color: "#cbd5e1",
                              lineHeight: 1.65,
                              whiteSpace: "pre-wrap",
                              wordBreak: "break-word",
                              maxHeight: 380,
                              overflowY: "auto",
                              paddingRight: 4,
                            }}
                          >
                            {fullContent}
                          </div>
                        ) : (
                          <div style={{ fontSize: 12, color: "#94a3b8", lineHeight: 1.5 }}>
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
                /* VIEW A: PERPLEXITY ALL SOURCES LIST */
                <>
                  {sourcesDrawer.searchQueries && sourcesDrawer.searchQueries.length > 0 && (
                    <div
                      style={{
                        padding: "8px 10px",
                        borderRadius: 8,
                        background: "rgba(30, 41, 59, 0.55)",
                        border: "1px solid rgba(255, 255, 255, 0.06)",
                        fontSize: 11,
                        color: "#94a3b8",
                      }}
                    >
                      <span style={{ fontWeight: 700, color: "#cbd5e1" }}>Searched via: </span>
                      <span>
                        {sourcesDrawer.searchEngine === "google"
                          ? "Google"
                          : sourcesDrawer.searchEngine === "bing"
                          ? "Bing"
                          : "Google & Bing"}
                      </span>
                      <div style={{ marginTop: 3, color: "#38bdf8", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        "{sourcesDrawer.searchQueries[0]}"
                      </div>
                    </div>
                  )}

                  {sourcesDrawer.sources.map((src, sIdx) => {
                    let domain = src.domain
                    if (!domain && src.url) {
                      try {
                        domain = new URL(src.url).hostname.replace("www.", "")
                      } catch (_) {
                        domain = "web"
                      }
                    }

                    return (
                      <div
                        key={sIdx}
                        onClick={() => {
                          setSourcesDrawer((prev) => ({
                            ...prev,
                            selectedSource: src,
                            selectedIndex: sIdx,
                          }))
                          loadSourceContent(src)
                        }}
                        style={{
                          padding: "12px 14px",
                          borderRadius: 10,
                          background: "rgba(15, 23, 42, 0.8)",
                          border: "1px solid rgba(255, 255, 255, 0.08)",
                          cursor: "pointer",
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                          transition: "all 0.15s ease",
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.borderColor = "rgba(56, 189, 248, 0.45)"
                          e.currentTarget.style.background = "rgba(30, 41, 59, 0.8)"
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.08)"
                          e.currentTarget.style.background = "rgba(15, 23, 42, 0.8)"
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                            {src.favicon ? (
                              <img src={src.favicon} alt="" style={{ width: 14, height: 14, borderRadius: 3 }} onError={(e) => { e.target.style.display = "none" }} />
                            ) : (
                              <GlobeIcon size={13} color="#38bdf8" />
                            )}
                            <span style={{ fontSize: 11.5, color: "#cbd5e1", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {domain || src.source || "web"}
                            </span>
                            <ShieldCheckIcon size={12} color="#10b981" />
                            {src.source_label && src.source_label !== "Web" && (
                              <span
                                style={{
                                  fontSize: 9.5,
                                  fontWeight: 700,
                                  padding: "1px 5px",
                                  borderRadius: 4,
                                  background:
                                    src.source_label === "Academic"
                                      ? "rgba(168, 85, 247, 0.2)"
                                      : src.source_label === "Government"
                                      ? "rgba(245, 158, 11, 0.2)"
                                      : src.source_label === "Internal KB"
                                      ? "rgba(16, 185, 129, 0.2)"
                                      : "rgba(56, 189, 248, 0.16)",
                                  color:
                                    src.source_label === "Academic"
                                      ? "#c084fc"
                                      : src.source_label === "Government"
                                      ? "#fbbf24"
                                      : src.source_label === "Internal KB"
                                      ? "#34d399"
                                      : "#38bdf8",
                                }}
                              >
                                {src.source_label}
                              </span>
                            )}
                          </div>

                          <span style={{ fontSize: 10, color: "#38bdf8", fontWeight: 700, flexShrink: 0 }}>
                            {src.source || `#${sIdx + 1}`}
                          </span>
                        </div>

                        <div style={{ fontSize: 13, fontWeight: 700, color: "#ffffff", lineHeight: 1.35 }}>
                          {src.title}
                        </div>

                        {(src.snippet || src.summary) && (
                          <div
                            style={{
                              fontSize: 12,
                              color: "#94a3b8",
                              lineHeight: 1.45,
                              display: "-webkit-box",
                              WebkitLineClamp: 3,
                              WebkitBoxOrient: "vertical",
                              overflow: "hidden",
                            }}
                          >
                            {src.snippet || src.summary}
                          </div>
                        )}

                        <div style={{ fontSize: 10.5, color: "#38bdf8", fontWeight: 600, marginTop: 2 }}>
                          Click to read full source data →
                        </div>
                      </div>
                    )
                  })}
                </>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Quick Prompts Bar */}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ fontSize: 11, color: "var(--text-muted, #64748b)", fontWeight: 600 }}>
          Suggested Inquiries:
        </span>
        {[
          "Search Google & Bing: Compare LangGraph vs AutoGen vs CrewAI for production 2025",
          "Review Architecture Scalability & Bottlenecks",
          "Google & Bing Search: Best Vector DB for 10M+ embeddings & pgvector benchmarks",
          "Suggest Security Guardrails & Tenant Isolation",
          "Search Google & Bing: DeepSeek-R1 local Ollama deployment benchmarks",
        ].map((promptText) => (
          <button
            key={promptText}
            type="button"
            disabled={isSending}
            onClick={() => handleSend(promptText)}
            style={{
              padding: "4px 10px",
              borderRadius: 6,
              background: "rgba(30, 41, 59, 0.6)",
              border: "1px solid rgba(255, 255, 255, 0.08)",
              color: "#38bdf8",
              fontSize: 11,
              fontWeight: 500,
              cursor: isSending ? "not-allowed" : "pointer",
              transition: "all 0.15s ease",
            }}
            onMouseEnter={(e) => {
              if (!isSending) e.currentTarget.style.background = "rgba(56, 189, 248, 0.15)"
            }}
            onMouseLeave={(e) => {
              if (!isSending) e.currentTarget.style.background = "rgba(30, 41, 59, 0.6)"
            }}
          >
            + {promptText}
          </button>
        ))}
      </div>

      {/* Perplexity-Style Input Box with Search Mode & Focus Selectors */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          handleSend()
        }}
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 8,
          background: "var(--bg-card)",
          border: "1px solid var(--color-border)",
          borderRadius: 12,
          padding: "10px 12px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", color: webSearchEnabled ? "#38bdf8" : "var(--text-muted)", paddingLeft: 4 }}>
            <SearchIcon size={16} />
          </div>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask anything across ${webSearchEnabled ? engineLabel + (sourceFocus !== "all" ? ` (${sourceFocus})` : "") : "local knowledge base"}...`}
            style={{
              flex: 1,
              background: "transparent",
              border: "none",
              outline: "none",
              color: "var(--color-foreground)",
              fontSize: 13.5,
              padding: "6px 8px",
            }}
            disabled={isSending}
          />

          <button
            type="submit"
            disabled={isSending || !input.trim()}
            className="btn-primary"
            style={{
              padding: "8px 18px",
              opacity: isSending || !input.trim() ? 0.5 : 1,
              minHeight: 38,
            }}
          >
            <span>Send</span>
            <SendIcon size={14} />
          </button>
        </div>

        {/* Search Mode & Focus Toolbar */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, paddingTop: 6, borderTop: "1px solid rgba(255, 255, 255, 0.06)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
            <span style={{ fontSize: 10.5, color: "var(--text-muted)", fontWeight: 700, marginRight: 4 }}>Mode:</span>
            {[
              { id: "standard", label: "Standard" },
              { id: "pro", label: "Pro Search" },
              { id: "deep", label: "Deep Research" },
              { id: "internal", label: "Internal KB" },
            ].map((mOpt) => (
              <button
                key={mOpt.id}
                type="button"
                onClick={() => setSearchMode(mOpt.id)}
                style={{
                  padding: "3px 9px",
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                  background: searchMode === mOpt.id ? "rgba(56, 189, 248, 0.2)" : "transparent",
                  color: searchMode === mOpt.id ? "#38bdf8" : "var(--text-dim)",
                  border: searchMode === mOpt.id ? "1px solid rgba(56, 189, 248, 0.45)" : "1px solid rgba(255, 255, 255, 0.08)",
                }}
              >
                {mOpt.label}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
            <span style={{ fontSize: 10.5, color: "var(--text-muted)", fontWeight: 700, marginRight: 4 }}>Focus:</span>
            {[
              { id: "all", label: "All Web" },
              { id: "academic", label: "Academic" },
              { id: "code", label: "Code & GitHub" },
              { id: "government", label: "Gov & Official" },
            ].map((fOpt) => (
              <button
                key={fOpt.id}
                type="button"
                onClick={() => setSourceFocus(fOpt.id)}
                style={{
                  padding: "3px 9px",
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                  background: sourceFocus === fOpt.id ? "rgba(168, 85, 247, 0.2)" : "transparent",
                  color: sourceFocus === fOpt.id ? "#c084fc" : "var(--text-dim)",
                  border: sourceFocus === fOpt.id ? "1px solid rgba(168, 85, 247, 0.45)" : "1px solid rgba(255, 255, 255, 0.08)",
                }}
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

