import React, { useState, useEffect, useRef } from "react"
import {
  SendIcon,
  SparklesIcon,
  BrainIcon,
  ExternalLinkIcon,
  RefreshIcon,
  GlobeIcon,
  SearchIcon,
} from "../components/common/Icons"
import { runAgent, runOrchestrate } from "../services/api"
import { fetchConfig } from "../services/api"
import { FormattedMessage } from "../components/common/FormattedMessage"

export function Brainstorming({ initialQuery = "", onGenerateFeasibility, initialRuntimeProvider = "hosted" }) {
  const [config, setConfig] = useState(null)
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState("")
  const [isSending, setIsSending] = useState(false)
  const [mode, setMode] = useState("agent")
  const [runtimeProvider, setRuntimeProvider] = useState(initialRuntimeProvider)

  useEffect(() => { setRuntimeProvider(initialRuntimeProvider) }, [initialRuntimeProvider])
  const [webSearchEnabled, setWebSearchEnabled] = useState(true)
  const [searchEngine, setSearchEngine] = useState("all") // "all" | "google" | "bing"
  const messagesEndRef = useRef(null)
  const [searchPhase, setSearchPhase] = useState(0)
  const [expandedActivity, setExpandedActivity] = useState({}) // msgId -> boolean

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

      if (mode === "orchestrate") {
        const data = await runOrchestrate({
          objective: text.trim(),
          specialists: "ai_llm,agentic_ai,developer_tools",
          parallel: true,
          enableWebSearch: webSearchEnabled,
          searchEngine: searchEngine,
          provider: runtimeProvider,
        })
        responseText = data.final_answer || "Orchestration synthesis complete."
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

  function handleClear() {
    if (confirm("Clear brainstorming session history?")) {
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

      {/* Messages Scroll Area */}
      <div
        className="glass-panel"
        style={{
          flex: 1,
          overflowY: "auto",
          padding: "24px",
          display: "flex",
          flexDirection: "column",
          gap: 18,
        }}
      >
        {messages.map((m) => {
          const isUser = m.role === "user"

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
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, color: "var(--text-muted)" }}>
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
                    🌐 {m.searchEngine === "google" ? "Google" : m.searchEngine === "bing" ? "Bing" : "Google & Bing"}
                  </span>
                )}

                {m.sourcesCount > 0 && (
                  <span
                    style={{
                      background: "rgba(0, 240, 255, 0.12)",
                      color: "var(--accent-cyan)",
                      padding: "1px 6px",
                      borderRadius: 4,
                      fontSize: 10,
                      fontWeight: 600,
                    }}
                  >
                    {m.sourcesCount} citations verified
                  </span>
                )}
              </div>

              <div
                style={{
                  maxWidth: isUser ? "75%" : "94%",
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
                {/* Perplexity & Gemini Style Top Source Cards Carousel */}
                {!isUser && m.sourceItems && m.sourceItems.length > 0 && (
                  <div style={{ width: "100%", marginBottom: 14 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, color: "var(--accent-cyan)" }}>
                        <GlobeIcon size={13} color="var(--accent-cyan)" />
                        <span>Sources & Literature ({m.sourceItems.length})</span>
                      </div>
                      {m.searchQueries && m.searchQueries.length > 0 && (
                        <span style={{ fontSize: 10, color: "var(--text-muted)", maxWidth: 300, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          Query: "{m.searchQueries[0]}"
                        </span>
                      )}
                    </div>

                    <div
                      style={{
                        display: "flex",
                        gap: 8,
                        overflowX: "auto",
                        paddingBottom: 6,
                        scrollbarWidth: "thin",
                      }}
                    >
                      {m.sourceItems.slice(0, 6).map((src, sIdx) => {
                        let domain = src.domain
                        if (!domain && src.url) {
                          try {
                            domain = new URL(src.url).hostname.replace("www.", "")
                          } catch (_) {
                            domain = "web"
                          }
                        }
                        return (
                          <a
                            key={sIdx}
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              gap: 4,
                              padding: "8px 12px",
                              background: "rgba(15, 23, 42, 0.8)",
                              border: "1px solid rgba(255, 255, 255, 0.08)",
                              borderRadius: 8,
                              minWidth: 150,
                              maxWidth: 220,
                              textDecoration: "none",
                              flexShrink: 0,
                              transition: "all 0.15s ease",
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.borderColor = "rgba(56, 189, 248, 0.4)"
                              e.currentTarget.style.background = "rgba(15, 23, 42, 0.95)"
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.08)"
                              e.currentTarget.style.background = "rgba(15, 23, 42, 0.8)"
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              {src.favicon ? (
                                <img
                                  src={src.favicon}
                                  alt=""
                                  style={{ width: 14, height: 14, borderRadius: 3 }}
                                  onError={(e) => { e.target.style.display = 'none' }}
                                />
                              ) : (
                                <GlobeIcon size={13} color="#38bdf8" />
                              )}
                              <span style={{ fontSize: 11, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>
                                {domain || src.source || "web"}
                              </span>
                              <span style={{ fontSize: 10, background: "rgba(56, 189, 248, 0.2)", color: "#38bdf8", padding: "1px 5px", borderRadius: 4, fontWeight: 700 }}>
                                {sIdx + 1}
                              </span>
                            </div>
                            <div style={{ fontSize: 11.5, fontWeight: 600, color: "#f8fafc", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {src.title}
                            </div>
                          </a>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Perplexity & Gemini Style Search Activity Steps */}
                {!isUser && m.searchActivity && m.searchActivity.length > 0 && (
                  <div style={{ width: "100%", marginBottom: 12 }}>
                    <button
                      type="button"
                      onClick={() => setExpandedActivity((prev) => ({ ...prev, [m.id]: !prev[m.id] }))}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        background: "rgba(30, 41, 59, 0.4)",
                        border: "1px solid rgba(255, 255, 255, 0.08)",
                        borderRadius: 6,
                        padding: "3px 8px",
                        fontSize: 11,
                        color: "#94a3b8",
                        cursor: "pointer",
                      }}
                    >
                      <SearchIcon size={12} color="#38bdf8" />
                      <span>
                        {m.searchActivity.length} research steps completed
                      </span>
                      <span style={{ fontSize: 10, color: "#38bdf8" }}>
                        {expandedActivity[m.id] ? "▲ Hide" : "▼ View Steps"}
                      </span>
                    </button>

                    {expandedActivity[m.id] && (
                      <div style={{ marginTop: 6, padding: "8px 12px", background: "rgba(15, 23, 42, 0.7)", border: "1px solid rgba(255, 255, 255, 0.06)", borderRadius: 8, display: "flex", flexDirection: "column", gap: 6 }}>
                        {m.searchActivity.map((act, actIdx) => (
                          <div key={actIdx} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, color: "#cbd5e1" }}>
                            <span style={{ color: "#10b981", fontSize: 12 }}>✓</span>
                            <span style={{ fontWeight: 600, color: "#38bdf8" }}>{act.step.toUpperCase()}:</span>
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{act.title}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <FormattedMessage
                  content={m.content}
                  isUser={isUser}
                  sources={m.sourceItems || []}
                  onFollowUp={(prompt) => handleSend(prompt)}
                />
                {!isUser && !m.isError && (
                  <button type="button" className="btn-secondary assess-answer-button"
                    onClick={() => onGenerateFeasibility?.(m.content)}>
                    Assess this answer for feasibility
                  </button>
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

      {/* Input box */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          handleSend()
        }}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          background: "var(--bg-card)",
          border: "1px solid var(--color-border)",
          borderRadius: 12,
          padding: "8px 12px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", color: webSearchEnabled ? "#38bdf8" : "var(--text-muted)", paddingLeft: 4 }}>
          <SearchIcon size={16} />
        </div>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={`Ask a technical question, evaluate architectures, or research across ${webSearchEnabled ? engineLabel + " & database" : "local database"}...`}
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
            minHeight: 40,
          }}
        >
          <span>Send</span>
          <SendIcon size={14} />
        </button>
      </form>
    </div>
  )
}

