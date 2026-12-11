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
  PlusIcon,
  TrashIcon,
  ChatIcon,
  SettingsIcon,
  CopyIcon,
  CheckCircleIcon,
  GridIcon,
  TrophyIcon,
  FolderIcon,
  TerminalIcon,
  CheckReportIcon,
  MetricsIcon,
  ClockIcon,
  ChevronRightIcon,
} from "../components/common/Icons"
import { ModelArena } from "../components/brainstorming/ModelArena"
import {
  runAgent,
  runOrchestrate,
  runDeepAgent,
  streamDeepAgent,
  decideDeepAgentApproval,
  fetchConfig,
  fetchWebSourceContent,
  fetchDeepAgentRun,
  fetchDeepAgentRunHierarchy,
  exportDeepAgentRunToVault,
} from "../services/api"
import { AgentDAGViewer } from "../components/agent/AgentDAGViewer"
import { AgentSubAgentTree } from "../components/agent/AgentSubAgentTree"
import { AgentTelemetryCard } from "../components/agent/AgentTelemetryCard"
import { AgentRunsHistory } from "../components/agent/AgentRunsHistory"
import { AgentApprovalsView } from "../components/agent/AgentApprovalsView"
import { AgentMemoryView } from "../components/agent/AgentMemoryView"
import { AgentVaultExportModal } from "../components/agent/AgentVaultExportModal"
import { FormattedMessage } from "../components/common/FormattedMessage"
import { FeedbackButtons } from "../components/common/FeedbackButtons"
import { detectSuitableSpecialists } from "./Feasibility"
import {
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
  "Audit ethical hacking & security tools in my Discoveries for Kali/OSINT workflows",
  "Synthesize today's Websites & Apps discoveries into product opportunities & MVP plans",
]

const STORAGE_SESSIONS_KEY = "ag_brainstorm_sessions"

function formatRelativeTime(ts) {
  if (!ts) return ""
  if (typeof ts === "string" && (ts.includes(":") || ts.includes("ago"))) return ts
  const diffSec = Math.floor((Date.now() - Number(ts)) / 1000)
  if (diffSec < 60) return "Just now"
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m`
  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) return `${diffHours}h`
  const diffDays = Math.floor(diffHours / 24)
  return `${diffDays}d`
}

function extractCleanTopicOrTitle(content) {
  if (!content || typeof content !== "string") return ""
  const titleMatch = content.match(/^#+\s+(?:Executive\s+Technical\s+Architecture:\s*)?["'“”]?([^"\n\r#]+)["'“”]?/m)
  const objMatch = content.match(/\*\*Project Objective:\*\*\s*([^\n\r]+)/i) || content.match(/\*\*Objective:\*\*\s*([^\n\r]+)/i)

  const title = titleMatch ? titleMatch[1].trim() : ""
  const objective = objMatch ? objMatch[1].trim() : ""

  if (title && objective) {
    return `${title} — ${objective}`
  }
  if (title) return title
  if (objective) return objective
  return content.slice(0, 160)
}

function generateTopicTitle(userText, responseText = "") {
  if (!userText || typeof userText !== "string") return "New Conversation"

  // 1. If response text contains an architecture title like "# Executive Technical Architecture: CodexMirror...", extract it
  if (responseText && typeof responseText === "string") {
    const archMatch = responseText.match(/#+\s+(?:Executive\s+Technical\s+Architecture:\s*)?["'“”]?([^"\n\r#—–-]+)["'“”]?(?:\s*[-–—]\s*([^"\n\r#]+))?/i)
    if (archMatch) {
      const brand = (archMatch[1] || "").trim()
      const desc = (archMatch[2] || "").trim()
      if (brand && brand.toLowerCase() !== "executive technical architecture" && brand.length <= 26) {
        if (desc && brand.length + desc.length <= 32) {
          return `${brand}: ${desc.replace(/private|enterprise|agent/gi, "").trim() || desc}`.slice(0, 32)
        }
        return brand
      }
    }
  }

  // 2. Antigravity-style smart topic classification
  const lower = userText.toLowerCase()
  if (lower.includes("coding agent") && (lower.includes("gpu") || lower.includes("organisation") || lower.includes("organization"))) {
    return "Enterprise Coding Agent & GPU"
  }
  if (lower.includes("coding agent") || lower.includes("coding style") || lower.includes("pattern which i code")) {
    return "Style-Aware Coding Agent"
  }
  if (lower.includes("rag") || lower.includes("codebase")) {
    return "Private Codebase RAG"
  }
  if (lower.includes("mcp") || lower.includes("skills")) {
    return "MCP & Skills Research"
  }
  if (lower.includes("vllm") || lower.includes("ollama")) {
    return "GPU Inference Serving"
  }
  if (lower.includes("compare") || lower.includes("vs")) {
    return "Architecture Comparison"
  }
  if (lower.includes("vectordb") || lower.includes("vector db") || lower.includes("qdrant") || lower.includes("chroma")) {
    return "Vector DB Evaluation"
  }

  // 3. Fallback: Concise sentence extraction
  const clean = userText
    .replace(/^(i wanted to|i want to|can you|how to|build a|create a|design a|develop a|please|suggest a|recommend a)\s+/i, "")
    .replace(/[^\w\s-]/g, "")
    .trim()
  if (!clean) return "New Conversation"
  const words = clean.split(/\s+/).slice(0, 4).join(" ")
  const formatted = words.charAt(0).toUpperCase() + words.slice(1)
  return formatted.length > 30 ? formatted.slice(0, 28).trim() + "…" : formatted
}

function getInitialSessions(initialPrompt, initialProvider) {
  try {
    const raw = localStorage.getItem(STORAGE_SESSIONS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((s) => {
          if (!s.title || s.title === "New Conversation") {
            const firstUser = (s.messages || []).find((m) => m.role === "user")
            const firstAgent = (s.messages || []).find((m) => m.role === "agent" && m.id !== 1 && !m.isError)
            if (firstUser) {
              return {
                ...s,
                title: generateTopicTitle(firstUser.content, firstAgent?.content || ""),
              }
            }
          }
          return s
        })
      }
    }
  } catch (_) {}
  const id = "sess_" + Date.now()
  return [
    {
      id,
      title: initialPrompt ? generateTopicTitle(initialPrompt) : "New Conversation",
      updatedAt: Date.now(),
      messages: [],
      mode: "deep_agent",
      searchMode: "standard",
      sourceFocus: "all",
      searchEngine: "all",
      webSearchEnabled: true,
      runtimeProvider: initialProvider || "hosted",
    },
  ]
}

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

  // Antigravity 2-Sided Session State
  const [sessions, setSessions] = useState(() => getInitialSessions(initialQuery, initialRuntimeProvider))
  const [activeSessionId, setActiveSessionId] = useState(() => sessions[0]?.id || "sess_1")
  const [sidebarTab, setSidebarTab] = useState("sessions") // "sessions" | "props"
  const [workspaceView, setWorkspaceView] = useState("chat") // "chat" | "arena"
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)
  const [copiedMsgId, setCopiedMsgId] = useState(null)
  const [feedbackVotes, setFeedbackVotes] = useState({})

  // Find active session
  const activeSession = sessions.find((s) => s.id === activeSessionId) || sessions[0]

  // Active session parameters
  const [messages, setMessages] = useState(() => activeSession?.messages || [])
  const [input, setInput] = useState("")
  const [isSending, setIsSending] = useState(false)
  const [mode, setMode] = useState(() => activeSession?.mode || "deep_agent")
  const [searchMode, setSearchMode] = useState(() => activeSession?.searchMode || "standard")
  const [sourceFocus, setSourceFocus] = useState(() => activeSession?.sourceFocus || "all")
  const [runtimeProvider, setRuntimeProvider] = useState(() => activeSession?.runtimeProvider || initialRuntimeProvider)
  const [webSearchEnabled, setWebSearchEnabled] = useState(() => activeSession?.webSearchEnabled !== false)
  const [searchEngine, setSearchEngine] = useState(() => activeSession?.searchEngine || "all")

  const messagesEndRef = useRef(null)
  const textareaRef = useRef(null)
  const [searchPhase, setSearchPhase] = useState(0)
  const [liveProgress, setLiveProgress] = useState("")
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

  // Phase 4: Agent Operating System state
  const [activeRunData, setActiveRunData] = useState(() => {
    const lastWithMeta = [...(activeSession?.messages || [])].reverse().find((m) => m.deepAgentMeta)
    return lastWithMeta?.deepAgentMeta || null
  })
  const [exportModal, setExportModal] = useState({
    isOpen: false,
    runId: null,
    content: "",
    sources: [],
    defaultTitle: "",
    defaultFolder: "Research",
  })

  const handleSelectRun = async (runId) => {
    try {
      const data = await fetchDeepAgentRun(runId)
      const hierarchy = await fetchDeepAgentRunHierarchy(runId).catch(() => null)
      const meta = {
        runId: data.run_id,
        objective: data.objective,
        status: data.status,
        totalSteps: data.total_steps,
        plan: data.plan,
        todos: data.todos || [],
        subAgents: (hierarchy?.agents ? Object.values(hierarchy.agents) : data.sub_agents) || [],
        sources: data.sources || [],
        workspaceArtifacts: data.workspace_artifacts || [],
        pendingApprovals: data.pending_approvals || [],
        selfCorrection: data.self_correction || null,
        usage: data.usage || null,
        finalAnswer: data.final_answer,
      }
      setActiveRunData(meta)
      setWorkspaceView("dag")
      toast.info(`Loaded agent run ${runId}`)
    } catch (err) {
      console.error("Failed to load run", err)
      toast.error("Failed to load run: " + (err.message || err))
    }
  }

  const handleOpenVaultExport = (runId, defaultTitle = "", content = "", sources = [], defaultFolder = "Research") => {
    setExportModal({
      isOpen: true,
      runId: runId || (content ? null : activeRunData?.runId),
      content,
      sources,
      defaultTitle: defaultTitle || activeRunData?.objective || "",
      defaultFolder: defaultFolder || (runId ? "Agentic AI" : "Research"),
    })
  }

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
    setSessions((prev) => {
      const updated = prev.map((s) => {
        if (s.id === activeSessionId) {
          let title = s.title
          const firstUser = (messages || []).find((m) => m.role === "user")
          const firstAgent = (messages || []).find((m) => m.role === "agent" && m.id !== 1 && !m.isError)
          if ((!title || title === "New Conversation" || title.startsWith("sess_")) && firstUser) {
            title = generateTopicTitle(firstUser.content, firstAgent?.content || "")
          } else if (firstAgent && firstAgent.content && (!title || title === "New Conversation" || title.length > 25)) {
            const refined = generateTopicTitle(firstUser?.content || "", firstAgent.content)
            if (refined && refined !== "New Conversation") {
              title = refined
            }
          }

          return {
            ...s,
            title,
            updatedAt: Date.now(),
            messages,
            mode,
            searchMode,
            sourceFocus,
            searchEngine,
            webSearchEnabled,
            runtimeProvider,
          }
        }
        return s
      })
      try {
        localStorage.setItem(STORAGE_SESSIONS_KEY, JSON.stringify(updated))
      } catch (_) {}
      return updated
    })
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages, mode, searchMode, sourceFocus, searchEngine, webSearchEnabled, runtimeProvider, activeSessionId])

  const handleSwitchSession = (sess) => {
    if (!sess || sess.id === activeSessionId) return
    setActiveSessionId(sess.id)
    setMessages(sess.messages || [])
    setMode(sess.mode || "deep_agent")
    setSearchMode(sess.searchMode || "standard")
    setSourceFocus(sess.sourceFocus || "all")
    setRuntimeProvider(sess.runtimeProvider || initialRuntimeProvider)
    setWebSearchEnabled(sess.webSearchEnabled !== false)
    setSearchEngine(sess.searchEngine || "all")
    setSourcesDrawer((prev) => ({ ...prev, isOpen: false, selectedSource: null }))
  }

  const handleNewConversation = () => {
    const id = "sess_" + Date.now()
    const welcome =
      config ||
      "Hello! I am your AI Tech Research Agent. I continuously explore GitHub, open-source repositories, and developer ecosystems. Ask me to brainstorm new system architectures, evaluate MCP servers, analyze repository technical feasibility, or synthesize discoveries."
    const newSess = {
      id,
      title: "New Conversation",
      updatedAt: Date.now(),
      messages: [
        {
          id: 1,
          role: "agent",
          content: welcome,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          citations: [],
        },
      ],
      mode,
      searchMode,
      sourceFocus,
      searchEngine,
      webSearchEnabled,
      runtimeProvider,
    }
    setSessions((prev) => [newSess, ...prev])
    setActiveSessionId(id)
    setMessages(newSess.messages)
    setSourcesDrawer((prev) => ({ ...prev, isOpen: false, selectedSource: null }))
  }

  const handleDeleteSession = async (sessId, e) => {
    e.stopPropagation()
    const ok = await confirmDialog({
      title: "Delete conversation",
      description: "Permanently delete this research conversation from your history?",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
      variant: "danger",
    })
    if (!ok) return

    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== sessId)
      if (remaining.length === 0) {
        const freshId = "sess_" + Date.now()
        const fresh = {
          id: freshId,
          title: "New Conversation",
          updatedAt: Date.now(),
          messages: [
            {
              id: 1,
              role: "agent",
              content:
                config ||
                "Hello! I am your AI Tech Research Agent. What technology, architecture, or repository should we explore next?",
              timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            },
          ],
          mode,
          searchMode,
          sourceFocus,
          searchEngine,
          webSearchEnabled,
          runtimeProvider,
        }
        setActiveSessionId(freshId)
        setMessages(fresh.messages)
        return [fresh]
      }
      if (sessId === activeSessionId) {
        const next = remaining[0]
        setActiveSessionId(next.id)
        setMessages(next.messages || [])
        setMode(next.mode || "deep_agent")
        setSearchMode(next.searchMode || "standard")
        setSourceFocus(next.sourceFocus || "all")
        setRuntimeProvider(next.runtimeProvider || initialRuntimeProvider)
        setWebSearchEnabled(next.webSearchEnabled !== false)
        setSearchEngine(next.searchEngine || "all")
      }
      return remaining
    })
    toast.info("Conversation deleted.")
  }

  const handleCopyMessage = (m) => {
    navigator.clipboard.writeText(m.content || "")
    setCopiedMsgId(m.id)
    toast.info("Response copied to clipboard.")
    setTimeout(() => setCopiedMsgId(null), 2000)
  }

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
    const immediateTitle = generateTopicTitle(text.trim())
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id === activeSessionId && (!s.title || s.title === "New Conversation")) {
          return { ...s, title: immediateTitle }
        }
        return s
      })
    )
    if (!textToSend) setInput("")
    setIsSending(true)
    setLiveProgress("")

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
        let streamedResult = null
        try {
          streamedResult = await streamDeepAgent(
            {
              objective: text.trim(),
              enableWebSearch: webSearchEnabled,
              searchEngine,
              provider: runtimeProvider,
            },
            (evt) => {
              if (evt.type === "step_start") {
                setLiveProgress(`Executing Step ${evt.step} of ${evt.max_steps}... (stateless context flushed)`)
                setActiveRunData((prev) => ({
                  ...(prev || {}),
                  objective: text.trim(),
                  status: "executing",
                  totalSteps: evt.step,
                }))
              } else if (evt.type === "thought" && evt.thought) {
                setLiveProgress(`Reasoning: ${evt.thought.slice(0, 90)}...`)
              } else if (evt.type === "tool_executed") {
                setLiveProgress(`Tool ${evt.tool}: ${evt.summary || "done"}`)
              } else if (evt.type === "todo_updated" && evt.todos) {
                setActiveRunData((prev) => ({
                  ...(prev || {}),
                  todos: evt.todos,
                }))
              }
            }
          )
        } catch (streamErr) {
          console.warn("Deep Agent stream fallback to sync run", streamErr)
        }

        const data = streamedResult || (await runDeepAgent({
          objective: text.trim(),
          enableWebSearch: webSearchEnabled,
          searchEngine,
          provider: runtimeProvider,
        }))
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
          finalAnswer: data.final_answer,
        }
        setActiveRunData(deepAgentMeta)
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

      const refinedTitle = generateTopicTitle(text.trim(), responseText)
      if (refinedTitle && refinedTitle !== "New Conversation") {
        setSessions((prev) =>
          prev.map((s) => (s.id === activeSessionId ? { ...s, title: refinedTitle } : s))
        )
      }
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
      const errDetail = err.message || String(err)
      const hasHelpfulDetail = errDetail.toLowerCase().includes("ollama") ||
        errDetail.toLowerCase().includes("connection") ||
        errDetail.toLowerCase().includes("cannot connect")
      const errorMsg = {
        id: Date.now() + 1,
        role: "agent",
        content: `Error communicating with research agent: ${errDetail}${
          hasHelpfulDetail ? "" : ". Check that the FastAPI backend and Ollama or Infospica are reachable."
        }`,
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
    <div className="ag-shell">
      {/* 1. LEFT SIDEBAR: Sessions History & Research Configuration */}
      <aside
        className={`ag-sidebar ${isSidebarOpen ? "is-open" : "is-collapsed"}`}
        aria-label="Research sessions and configuration"
      >
        <div className="ag-sidebar__top">
          <button
            type="button"
            className="ag-new-chat-btn"
            onClick={handleNewConversation}
            title="Start a new research conversation"
          >
            <PlusIcon size={14} />
            <span>New Conversation</span>
          </button>

          <div className="ag-sidebar__nav" role="tablist" aria-label="Sidebar navigation">
            <button
              type="button"
              role="tab"
              aria-selected={sidebarTab === "sessions"}
              className={`ag-sidebar__nav-btn ${sidebarTab === "sessions" ? "is-active" : ""}`}
              onClick={() => setSidebarTab("sessions")}
            >
              <ChatIcon size={13} />
              <span>Chats ({sessions.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sidebarTab === "props"}
              className={`ag-sidebar__nav-btn ${sidebarTab === "props" ? "is-active" : ""}`}
              onClick={() => setSidebarTab("props")}
            >
              <SettingsIcon size={13} />
              <span>Options &amp; Props</span>
            </button>
          </div>
        </div>

        {sidebarTab === "sessions" ? (
          <div className="ag-sidebar__sessions-list" role="list" aria-label="Conversation history">
            {sessions.map((sess) => (
              <div
                key={sess.id}
                role="button"
                tabIndex={0}
                className={`ag-session-item ${sess.id === activeSessionId ? "is-active" : ""}`}
                onClick={() => handleSwitchSession(sess)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault()
                    handleSwitchSession(sess)
                  }
                }}
              >
                <div className="ag-session-item__content">
                  <span className="ag-session-item__title">{sess.title}</span>
                  <span className="ag-session-item__time">{formatRelativeTime(sess.updatedAt)}</span>
                </div>
                <button
                  type="button"
                  className="ag-session-item__del"
                  title="Delete conversation"
                  aria-label={`Delete ${sess.title}`}
                  onClick={(e) => handleDeleteSession(sess.id, e)}
                >
                  <TrashIcon size={12} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="ag-sidebar__props" role="region" aria-label="Research properties configuration">
            {/* AI Runtime */}
            <div className="ag-prop-group">
              <label className="ag-prop-label">AI Runtime &amp; Model</label>
              <div className="ag-prop-options">
                <button
                  type="button"
                  className={`ag-prop-chip is-violet ${runtimeProvider === "hybrid" ? "is-active" : ""}`}
                  onClick={() => setRuntimeProvider("hybrid")}
                  title="Cloud Infospica coordinates & synthesizes, Local Ollama executes fast parallel sub-agents"
                >
                  ⚡ Hybrid (Cloud + Local Llama)
                </button>
                <button
                  type="button"
                  className={`ag-prop-chip is-violet ${runtimeProvider === "hosted" ? "is-active" : ""}`}
                  onClick={() => setRuntimeProvider("hosted")}
                >
                  Infospica (Gemma 4)
                </button>
                <button
                  type="button"
                  className={`ag-prop-chip is-success ${runtimeProvider === "local" ? "is-active" : ""}`}
                  onClick={() => setRuntimeProvider("local")}
                >
                  Local Ollama (Llama 3.1)
                </button>
              </div>
            </div>

            {/* Agent Mode */}
            <div className="ag-prop-group">
              <label className="ag-prop-label">Orchestration Mode</label>
              <div className="ag-prop-options">
                <button
                  type="button"
                  className={`ag-prop-chip ${mode === "deep_agent" ? "is-active" : ""}`}
                  onClick={() => setMode("deep_agent")}
                >
                  Deep Agent (16-tool)
                </button>
                <button
                  type="button"
                  className={`ag-prop-chip ${mode === "agent" ? "is-active" : ""}`}
                  onClick={() => setMode("agent")}
                >
                  Single Agent
                </button>
                <button
                  type="button"
                  className={`ag-prop-chip ${mode === "orchestrate" ? "is-active" : ""}`}
                  onClick={() => setMode("orchestrate")}
                >
                  Multi-Specialist
                </button>
              </div>
            </div>

            {/* Web Search */}
            <div className="ag-prop-group">
              <label className="ag-prop-label">Live Web Search</label>
              <div className="ag-prop-options">
                <button
                  type="button"
                  className={`ag-prop-chip ${webSearchEnabled ? "is-active" : ""}`}
                  onClick={() => setWebSearchEnabled((v) => !v)}
                >
                  Web Search: {webSearchEnabled ? "ON" : "OFF"}
                </button>
              </div>
              {webSearchEnabled && (
                <div className="ag-prop-options" style={{ marginTop: "4px" }}>
                  {[
                    { id: "all", label: "Google + Bing" },
                    { id: "google", label: "Google" },
                    { id: "bing", label: "Bing" },
                  ].map((eng) => (
                    <button
                      key={eng.id}
                      type="button"
                      className={`ag-prop-chip ${searchEngine === eng.id ? "is-active" : ""}`}
                      onClick={() => setSearchEngine(eng.id)}
                    >
                      {eng.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Search Depth */}
            <div className="ag-prop-group">
              <label className="ag-prop-label">Search Depth</label>
              <div className="ag-prop-options">
                {[
                  { id: "standard", label: "Standard" },
                  { id: "pro", label: "Pro Search" },
                  { id: "deep", label: "Deep Research" },
                  { id: "internal", label: "Internal KB" },
                ].map((mOpt) => (
                  <button
                    key={mOpt.id}
                    type="button"
                    className={`ag-prop-chip ${searchMode === mOpt.id ? "is-active" : ""}`}
                    onClick={() => setSearchMode(mOpt.id)}
                  >
                    {mOpt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Source Focus */}
            <div className="ag-prop-group">
              <label className="ag-prop-label">Source Focus</label>
              <div className="ag-prop-options">
                {[
                  { id: "all", label: "All Web" },
                  { id: "academic", label: "Academic" },
                  { id: "code", label: "Code & GitHub" },
                  { id: "government", label: "Gov & Official" },
                ].map((fOpt) => (
                  <button
                    key={fOpt.id}
                    type="button"
                    className={`ag-prop-chip is-violet ${sourceFocus === fOpt.id ? "is-active" : ""}`}
                    onClick={() => setSourceFocus(fOpt.id)}
                  >
                    {fOpt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </aside>

      {/* 2. CENTER: FULL VIEW CHAT AREA */}
      <main className="ag-main">
        {/* Antigravity Minimal Header */}
        <header className="ag-header">
          <div className="ag-header__left">
            <button
              type="button"
              className="ag-toggle-sidebar-btn"
              onClick={() => setIsSidebarOpen((v) => !v)}
              title={isSidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
              aria-label={isSidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
            >
              <GridIcon size={14} />
            </button>
            <div className="ag-header__breadcrumb">
              <span>ai-tech-research-agent</span>
              <span aria-hidden="true">/</span>
              <span className="ag-header__title">{activeSession?.title || "Research Dialogue"}</span>
            </div>
          </div>

          <div className="ag-header__right">
            <div className="agent-view-switcher">
              <button
                type="button"
                className={`agent-view-pill ${workspaceView === "chat" ? "is-active" : ""}`}
                onClick={() => setWorkspaceView("chat")}
                title="Interactive Autonomous Execution"
              >
                <TerminalIcon size={12} />
                <span>Execution</span>
              </button>

              <button
                type="button"
                className={`agent-view-pill ${workspaceView === "dag" ? "is-active" : ""}`}
                onClick={() => setWorkspaceView("dag")}
                title="Task Plan & DAG Tree"
              >
                <CheckReportIcon size={12} />
                <span>Task DAG</span>
                {activeRunData?.todos?.length > 0 && (
                  <span className="agent-pill-badge">{activeRunData.todos.length}</span>
                )}
              </button>

              <button
                type="button"
                className={`agent-view-pill ${workspaceView === "hierarchy" ? "is-active" : ""}`}
                onClick={() => setWorkspaceView("hierarchy")}
                title="Sub-Agent Orchestration & Hierarchy"
              >
                <BrainIcon size={12} />
                <span>Sub-Agents</span>
                {activeRunData?.subAgents?.length > 0 && (
                  <span className="agent-pill-badge">{activeRunData.subAgents.length}</span>
                )}
              </button>

              <button
                type="button"
                className={`agent-view-pill ${workspaceView === "telemetry" ? "is-active" : ""}`}
                onClick={() => setWorkspaceView("telemetry")}
                title="Financial & Performance Telemetry"
              >
                <MetricsIcon size={12} />
                <span>Telemetry</span>
              </button>

              <button
                type="button"
                className={`agent-view-pill ${workspaceView === "runs" ? "is-active" : ""}`}
                onClick={() => setWorkspaceView("runs")}
                title="Agent Execution History"
              >
                <ClockIcon size={12} />
                <span>Run History</span>
              </button>

              <button
                type="button"
                className={`agent-view-pill ${workspaceView === "approvals" ? "is-active" : ""}`}
                onClick={() => setWorkspaceView("approvals")}
                title="Human-in-the-Loop Governance & Approvals"
              >
                <ShieldCheckIcon size={12} />
                <span>Approvals</span>
                {activeRunData?.pendingApprovals?.length > 0 && (
                  <span className="agent-pill-badge is-warning">{activeRunData.pendingApprovals.length}</span>
                )}
              </button>

              <button
                type="button"
                className={`agent-view-pill ${workspaceView === "memory" ? "is-active" : ""}`}
                onClick={() => setWorkspaceView("memory")}
                title="Persistent Agent Memory Engine (Episodic, Semantic, Procedural, Working)"
              >
                <BrainIcon size={12} color="var(--obsidian-accent, #A78BFA)" />
                <span>Memory</span>
              </button>

              <button
                type="button"
                className={`agent-view-pill ${workspaceView === "arena" ? "is-active" : ""}`}
                onClick={() => setWorkspaceView("arena")}
                title="Model Benchmark Arena"
              >
                <TrophyIcon size={12} color="var(--obsidian-warning, #e5b567)" />
                <span>Arena</span>
              </button>
            </div>

            {activeRunData?.runId && (
              <button
                type="button"
                className="agent-run-action-btn"
                onClick={() => handleOpenVaultExport(activeRunData.runId, activeRunData.objective)}
                title="Export active agent run to Knowledge Vault"
              >
                <FolderIcon size={12} />
                <span>Save to Vault</span>
              </button>
            )}

            <span className="ag-header-pill">
              {runtimeProvider === "hosted" ? "Infospica · gemma-4" : "Local · llama3.1"}
            </span>
            <span className="ag-header-pill">
              {mode === "deep_agent" ? "Deep Agent" : mode === "orchestrate" ? "Multi-Specialist" : "Single Agent"}
            </span>

            {sourcesDrawer.sources?.length > 0 && (
              <button
                type="button"
                className="ag-header-sources-btn"
                onClick={() => setSourcesDrawer((prev) => ({ ...prev, isOpen: !prev.isOpen }))}
              >
                <GlobeIcon size={13} />
                <span>Sources ({sourcesDrawer.sources.length})</span>
              </button>
            )}

            <Button variant="ghost" size="sm" onClick={handleNewConversation} title="Start new conversation">
              + New
            </Button>
          </div>
        </header>

        {workspaceView === "arena" ? (
          <ModelArena defaultPrompt={input || initialQuery} />
        ) : workspaceView === "dag" ? (
          <AgentDAGViewer
            plan={activeRunData?.plan}
            todos={activeRunData?.todos || []}
          />
        ) : workspaceView === "hierarchy" ? (
          <AgentSubAgentTree
            subAgents={activeRunData?.subAgents || []}
          />
        ) : workspaceView === "telemetry" ? (
          <AgentTelemetryCard
            usage={activeRunData?.usage}
            selfCorrection={activeRunData?.selfCorrection}
            totalSteps={activeRunData?.totalSteps}
            status={activeRunData?.status}
            runId={activeRunData?.runId}
          />
        ) : workspaceView === "runs" ? (
          <AgentRunsHistory
            onSelectRun={handleSelectRun}
            onExportToVault={handleOpenVaultExport}
            activeRunId={activeRunData?.runId}
          />
        ) : workspaceView === "approvals" ? (
          <AgentApprovalsView
            onSelectRun={handleSelectRun}
            onDecisionMade={() => {}}
          />
        ) : workspaceView === "memory" ? (
          <AgentMemoryView
            onSelectRun={handleSelectRun}
          />
        ) : (
          <>
            {/* Scrollable Messages Stream */}
            <div className="ag-messages-scroll">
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
                        <span>{formatRelativeTime(m.timestamp) || m.timestamp}</span>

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
                        {/* Antigravity Collapsible Thought & Execution Trace */}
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

                        {/* Pending Human Approval Card */}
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

                        {/* Tab Switcher: Answer vs Sources */}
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

                        {/* TAB 1: ANSWER + CLICKABLE MINI SOURCES */}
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
                              hideActions={true}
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

                            {/* One-click Recovery for Connection / Runtime Errors */}
                            {m.isError && (
                              <div
                                className="ag-error-actions"
                                style={{
                                  marginTop: "12px",
                                  display: "flex",
                                  gap: "8px",
                                  flexWrap: "wrap",
                                  alignItems: "center",
                                }}
                              >
                                <Button
                                  variant="primary"
                                  size="sm"
                                  onClick={() => {
                                    setRuntimeProvider("hosted")
                                    toast.success("Switched AI Provider to Infospica Cloud")
                                    const lastUser = [...messages].reverse().find((item) => item.role === "user")
                                    if (lastUser) {
                                      handleSend(lastUser.content)
                                    }
                                  }}
                                >
                                  ✦ Switch to Infospica Cloud &amp; Retry
                                </Button>
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => {
                                    const lastUser = [...messages].reverse().find((item) => item.role === "user")
                                    if (lastUser) {
                                      handleSend(lastUser.content)
                                    }
                                  }}
                                >
                                  ↺ Retry
                                </Button>
                              </div>
                            )}

                            {/* Antigravity Actions Row Below Response */}
                            {!isUser && !m.isError && m.id !== 1 && (
                              <div className="ag-msg-actions-row">
                                <span>{formatRelativeTime(m.timestamp) || m.timestamp}</span>
                                <button
                                  type="button"
                                  className={`ag-msg-action-btn ${copiedMsgId === m.id ? "is-copied" : ""}`}
                                  onClick={() => handleCopyMessage(m)}
                                  title="Copy response"
                                >
                                  {copiedMsgId === m.id ? (
                                    <CheckCircleIcon size={12} color="var(--success-text)" />
                                  ) : (
                                    <CopyIcon size={12} />
                                  )}
                                  <span>{copiedMsgId === m.id ? "Copied" : "Copy"}</span>
                                </button>
                                <FeedbackButtons
                                  value={feedbackVotes[m.id]}
                                  onVote={(vote) => {
                                    setFeedbackVotes((prev) => ({ ...prev, [m.id]: vote }))
                                    toast.info(vote === 1 ? "Marked as helpful" : "Feedback recorded")
                                  }}
                                  compact={true}
                                />

                                <button
                                  type="button"
                                  className="ag-msg-action-btn"
                                  onClick={() => {
                                    const runId = m.deepAgentMeta?.runId
                                    const title = extractCleanTopicOrTitle(m.content) || "Research Finding"
                                    handleOpenVaultExport(
                                      runId,
                                      title,
                                      m.content,
                                      m.sourceItems || [],
                                      m.deepAgentMeta ? "Agentic AI" : "Research"
                                    )
                                  }}
                                  title="Save this finding as an Obsidian Markdown note in Knowledge Vault"
                                >
                                  <FolderIcon size={12} />
                                  <span>Save to Vault</span>
                                </button>

                                {m.deepAgentMeta?.todos?.length > 0 && (
                                  <button
                                    type="button"
                                    className="ag-msg-action-btn"
                                    onClick={() => {
                                      setActiveRunData(m.deepAgentMeta)
                                      setWorkspaceView("dag")
                                    }}
                                    title="Inspect execution plan DAG tasks"
                                  >
                                    <CheckReportIcon size={12} />
                                    <span>DAG ({m.deepAgentMeta.todos.length})</span>
                                  </button>
                                )}

                                {m.deepAgentMeta?.subAgents?.length > 0 && (
                                  <button
                                    type="button"
                                    className="ag-msg-action-btn"
                                    onClick={() => {
                                      setActiveRunData(m.deepAgentMeta)
                                      setWorkspaceView("hierarchy")
                                    }}
                                    title="Inspect delegated sub-agents"
                                  >
                                    <BrainIcon size={12} />
                                    <span>Agents ({m.deepAgentMeta.subAgents.length})</span>
                                  </button>
                                )}
                                {onGenerateFeasibility && (
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    style={{ marginLeft: "auto", fontSize: "11px", padding: "2px 8px" }}
                                    onClick={() => {
                                      const cleanIdea = extractCleanTopicOrTitle(m.content) || m.content
                                      const suitableSpecs = detectSuitableSpecialists(m.content)
                                      onGenerateFeasibility(cleanIdea, suitableSpecs)
                                    }}
                                  >
                                    Assess Feasibility →
                                  </Button>
                                )}
                              </div>
                            )}
                          </>
                        )}

                        {/* TAB 2: FULL SOURCES LIST */}
                        {activeMsgTab === "links" && (
                          <div className="brain-tab-stack">
                            <div className="brain-tab-hint">
                              Click any source below to view extracted content &amp; full details:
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
                      {liveProgress || (webSearchEnabled
                        ? searchPhaseMessages[searchPhase]
                        : "AI Research Agent analyzing database and reasoning...")}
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
          )}
        </div>

        {/* Floating Composer */}
        <div className="ag-composer-wrap">
          <form
            className="brain-input-form"
            onSubmit={(e) => {
              e.preventDefault()
              handleSend()
            }}
          >
            {isBackendOffline && (
              <div className="brain-offline-note" role="status">
                Backend offline — Send is disabled until the server on :8220 responds.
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
                    : `Ask anything, @ to mention, / for actions... (${webSearchEnabled ? engineLabel : "local KB"})`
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

            {/* Antigravity Composer Status Bar */}
            <div className="ag-composer-bar">
              <div className="ag-composer-pills">
                <button
                  type="button"
                  className="ag-composer-pill"
                  onClick={() => setRuntimeProvider((p) => (p === "hosted" ? "local" : "hosted"))}
                  title="Toggle active AI provider"
                >
                  <SparklesIcon size={11} color="var(--violet-soft)" />
                  <span>{runtimeProvider === "hosted" ? "Infospica · gemma-4" : "Local · llama3.1"}</span>
                </button>

                <button
                  type="button"
                  className={`ag-composer-pill ${webSearchEnabled ? "is-active" : ""}`}
                  onClick={() => setWebSearchEnabled((v) => !v)}
                  title="Toggle live web search"
                >
                  <GlobeIcon size={11} color={webSearchEnabled ? "var(--cyan)" : "currentColor"} />
                  <span>{webSearchEnabled ? `Web ON (${engineLabel})` : "Web OFF"}</span>
                </button>

                <button
                  type="button"
                  className="ag-composer-pill"
                  onClick={() =>
                    setMode((m) =>
                      m === "deep_agent" ? "agent" : m === "agent" ? "orchestrate" : "deep_agent"
                    )
                  }
                  title="Cycle orchestration mode"
                >
                  <span>
                    {mode === "deep_agent"
                      ? "⚡ Deep Agent"
                      : mode === "orchestrate"
                      ? "👥 Multi-Specialist"
                      : "Single Agent"}
                  </span>
                </button>
              </div>

              <span style={{ fontSize: "11px", color: "var(--text-faint)", marginLeft: "auto" }}>
                Enter to send · Shift+Enter newline
              </span>
            </div>
          </form>
        </div>
      </>
    )}
  </main>

      {/* 3. RIGHT SIDEBAR: Sources & Data Reader Panel */}
      {sourcesDrawer.isOpen && (
        <aside className="ag-sources-panel" aria-label="Sources & data reader">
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

      {/* Phase 4 & 5: Export Agent Run or Research to Knowledge Vault Modal */}
      <AgentVaultExportModal
        isOpen={exportModal.isOpen}
        onClose={() =>
          setExportModal({
            isOpen: false,
            runId: null,
            content: "",
            sources: [],
            defaultTitle: "",
            defaultFolder: "Research",
          })
        }
        runId={exportModal.runId}
        content={exportModal.content}
        sources={exportModal.sources}
        defaultTitle={exportModal.defaultTitle}
        defaultFolder={exportModal.defaultFolder}
        onExportSuccess={() => {
          toast.success("Note saved to Knowledge Vault")
        }}
      />
    </div>
  )
}
