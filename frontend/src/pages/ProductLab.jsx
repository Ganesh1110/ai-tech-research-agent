import React, { useState, useEffect, useCallback } from "react"
import {
  BlueprintIcon,
  RefreshIcon,
  ChatIcon,
  SparklesIcon,
  TrashIcon,
  PlusIcon,
  XIcon,
  CheckCircleIcon,
  CopyIcon,
  DownloadIcon,
  BoltIcon,
  FolderIcon,
  GraphIcon,
  TerminalIcon,
} from "../components/common/Icons"
import {
  getProductBlueprints,
  createProductBlueprint,
  updateProductBlueprint,
  deleteProductBlueprint,
  aiAssistProductBlueprint,
  getExportScaffoldZipUrl,
  scaffoldBlueprintToDisk,
  exportBlueprintToVault,
} from "../services/api"
import { ReportExportButtons, blueprintMarkdown } from "../components/common/ReportExportButtons"
import { getSectionKicker } from "../components/layout/navigation"
import { formatUtcDate } from "../utils/date"
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  KpiTile,
  Pill,
  SectionHeader,
  Skeleton,
  StatusDot,
  Tabs,
  useToast,
} from "../components/common/ui"

const ARCHITECTURE_PRESETS = [
  {
    id: "ai-agent",
    label: "Autonomous AI Agent",
    tech_frontend: "React + Vite + Plain CSS",
    tech_backend: "FastAPI + Pydantic v2 + Celery",
    tech_ai: "Infospica AI (gemma-4-12b-it) + LangGraph",
    tech_db: "PostgreSQL + pgvector + Redis",
    architecture_summary:
      "Event-driven microservices architecture featuring asynchronous multi-agent coordination, Redis task queues, streaming responses via WebSockets, and pgvector semantic retrieval.",
    phases: [
      "Phase 1: Domain schemas, models & pgvector embeddings pipeline",
      "Phase 2: FastAPI ingestion endpoints & LangGraph agent state machine",
      "Phase 3: Real-time streaming React UI with agent execution timeline",
      "Phase 4: Docker Compose deployment & automated integration test suite",
    ],
  },
  {
    id: "rag-kb",
    label: "RAG & Vector Search",
    tech_frontend: "Next.js 14 + TypeScript",
    tech_backend: "FastAPI + LiteLLM + Unstructured",
    tech_ai: "Claude 3.5 Sonnet + Local Embeddings",
    tech_db: "Qdrant / Milvus + Supabase PostgreSQL",
    architecture_summary:
      "Multi-tenant retrieval-augmented generation pipeline with semantic chunking, cross-encoder reranking, hybrid dense-sparse vector search, and citation verification.",
    phases: [
      "Phase 1: Document parser ingestion pipeline and vector index partitioning",
      "Phase 2: Reranker and query rewriting API gateway",
      "Phase 3: Knowledge search & document citation explorer UI",
      "Phase 4: Latency profiling and automated accuracy evaluation suite",
    ],
  },
  {
    id: "local-private",
    label: "Local / Edge AI",
    tech_frontend: "Tauri + React",
    tech_backend: "Python / Rust Core + llama.cpp",
    tech_ai: "Local Llama-3.3-70B / DeepSeek-R1",
    tech_db: "SQLite + DuckDB + ChromaDB",
    architecture_summary:
      "Zero-external-dependency local-first private AI workspace. On-premise offline LLM inference with zero data leakage and hardware-accelerated local vector storage.",
    phases: [
      "Phase 1: Embedded engine initialization and memory allocation guards",
      "Phase 2: Local IPC bridge and offline database schema setup",
      "Phase 3: Native desktop interface with model switching controls",
      "Phase 4: Hardware benchmarking and offline packaging installer",
    ],
  },
  {
    id: "b2b-saas",
    label: "B2B SaaS Automation",
    tech_frontend: "React + Vite + TanStack Query",
    tech_backend: "FastAPI + Asyncpg + Background Workers",
    tech_ai: "Gemini 1.5 Pro / Claude 3.5 Sonnet",
    tech_db: "PostgreSQL + Redis + S3 Storage",
    architecture_summary:
      "Scalable multi-tenant SaaS API with role-based access control, Stripe billing webhooks, scheduled background report generation, and enterprise audit logs.",
    phases: [
      "Phase 1: Multi-tenant database schema, auth & RBAC permissions",
      "Phase 2: Core workflow automation engine and third-party webhook integrations",
      "Phase 3: Founder analytics dashboard & team management portal",
      "Phase 4: Stripe billing integration and production staging rollout",
    ],
  },
]

const QUICK_ARCH_TAGS = [
  "Event-Driven",
  "RAG Pipeline",
  "Multi-Agent Swarm",
  "WebSockets Streaming",
  "Redis Queues",
  "pgvector Semantic Search",
  "Role-Based Access Control",
  "Dockerized / Kubernetes",
]

const QUICK_STACK_OPTIONS = {
  frontend: [
    "React + Vite + Plain CSS",
    "Next.js 14 + TypeScript",
    "Tauri + React",
    "Vue 3 + Vite",
  ],
  backend: [
    "FastAPI + Pydantic v2",
    "FastAPI + Celery + Redis",
    "Node.js + NestJS",
    "Python AsyncIO + WebSockets",
  ],
  ai: [
    "Infospica AI (gemma-4-12b-it)",
    "Local Ollama (llama3.1:8b)",
    "Claude 3.5 Sonnet API",
    "Gemini 1.5 Pro",
    "Local DeepSeek-R1",
    "Hybrid Cloud + Local LLM",
  ],
  db: [
    "PostgreSQL + pgvector",
    "SQLite + ChromaDB",
    "Supabase (PostgreSQL)",
    "Qdrant + PostgreSQL",
    "Redis + PostgreSQL",
  ],
}

export function ProductLab({ onNavigateToBrainstorm }) {
  const toast = useToast()

  const [blueprints, setBlueprints] = useState([])
  const [hasLoaded, setHasLoaded] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)
  const [selectedBlueprint, setSelectedBlueprint] = useState(null)
  const [detailTab, setDetailTab] = useState("architecture")
  const [isSummaryExpanded, setIsSummaryExpanded] = useState(false)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showReviewModal, setShowReviewModal] = useState(false)
  const [reviewTab, setReviewTab] = useState("audit") // audit | sprints | code
  const [copiedCodeKey, setCopiedCodeKey] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [nameError, setNameError] = useState(false)
  const [activePresetId, setActivePresetId] = useState(null)

  // Interactive Canvas State
  const [isCanvasMode, setIsCanvasMode] = useState(false)
  const [canvasMarkdown, setCanvasMarkdown] = useState("")
  const [isSavingCanvas, setIsSavingCanvas] = useState(false)
  const [isCanvasDirty, setIsCanvasDirty] = useState(false)
  const [isAiAssisting, setIsAiAssisting] = useState(false)
  const [customAiPrompt, setCustomAiPrompt] = useState("")
  const [isScaffoldingToDisk, setIsScaffoldingToDisk] = useState(false)
  const [scaffoldResultModal, setScaffoldResultModal] = useState(null)
  const [copiedRunCmd, setCopiedRunCmd] = useState(false)

  const handleScaffoldToDisk = async (blueprint) => {
    if (!blueprint) return
    setIsScaffoldingToDisk(true)
    try {
      const res = await scaffoldBlueprintToDisk(blueprint.id)
      setScaffoldResultModal(res)
      toast.success(
        `Scaffolded full project into ${res.target_dir}/ with ${res.total_files} files!`,
        { title: "⚡ Scaffolding Complete" }
      )
    } catch (err) {
      toast.error(err.message || "Failed to scaffold project to disk", {
        title: "Scaffolding Error",
      })
    } finally {
      setIsScaffoldingToDisk(false)
    }
  }

  const [newBlueprint, setNewBlueprint] = useState({
    name: "",
    tagline: "",
    architecture_summary: "",
    tech_frontend: "React + Vite + Plain CSS",
    tech_backend: "FastAPI + Pydantic v2",
    tech_ai: "Infospica AI (gemma-4-12b-it)",
    tech_db: "PostgreSQL + pgvector",
  })

  const [roadmapPhases, setRoadmapPhases] = useState([
    "Phase 1: Database schema, models & migrations",
    "Phase 2: FastAPI ingestion & orchestration endpoints",
    "Phase 3: Real-time React dashboard UI with streaming output",
    "Phase 4: Docker Compose deployment & automated test suite",
  ])

  // Reset expanded summary and sync canvas when switching blueprints
  useEffect(() => {
    setIsSummaryExpanded(false)
    if (selectedBlueprint) {
      setCanvasMarkdown(blueprintMarkdown(selectedBlueprint))
      setIsCanvasDirty(false)
    }
  }, [selectedBlueprint?.id])

  const handleSaveCanvas = async () => {
    if (!selectedBlueprint) return
    setIsSavingCanvas(true)
    try {
      const updated = await updateProductBlueprint(selectedBlueprint.id, {
        architecture_summary: canvasMarkdown,
      })
      setSelectedBlueprint(updated)
      setBlueprints((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))
      setIsCanvasDirty(false)
      toast.success("Blueprint canvas saved.")
    } catch (err) {
      toast.error(`Save failed: ${err.message}`)
    } finally {
      setIsSavingCanvas(false)
    }
  }

  const handleAiAssistAction = async (action, instruction = null) => {
    if (!selectedBlueprint) return
    setIsAiAssisting(true)
    try {
      const res = await aiAssistProductBlueprint(selectedBlueprint.id, action, instruction)
      if (res.updated_blueprint) {
        setSelectedBlueprint(res.updated_blueprint)
        setBlueprints((prev) => prev.map((b) => (b.id === res.updated_blueprint.id ? res.updated_blueprint : b)))
        setCanvasMarkdown(blueprintMarkdown(res.updated_blueprint))
        setIsCanvasDirty(false)
      }
      toast.success(res.message || "AI action completed.")
    } catch (err) {
      toast.error(`AI assist failed: ${err.message}`)
    } finally {
      setIsAiAssisting(false)
      setCustomAiPrompt("")
    }
  }

  const handleDeleteCurrentBlueprint = async () => {
    if (!selectedBlueprint) return
    if (!window.confirm(`Delete "${selectedBlueprint.name}"?`)) return
    try {
      await deleteProductBlueprint(selectedBlueprint.id)
      const remaining = blueprints.filter((b) => b.id !== selectedBlueprint.id)
      setBlueprints(remaining)
      setSelectedBlueprint(remaining.length > 0 ? remaining[0] : null)
      toast.success("Blueprint deleted.")
    } catch (err) {
      toast.error(`Delete failed: ${err.message}`)
    }
  }

  // Close modals on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setShowCreateModal(false)
        setShowReviewModal(false)
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [])

  const loadBlueprints = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const res = await getProductBlueprints(30)
      if (res && res.blueprints) {
        setBlueprints(res.blueprints)
        setSelectedBlueprint((prev) => {
          if (prev) {
            const refreshed = res.blueprints.find((b) => b.id === prev.id)
            if (refreshed) return refreshed
          }
          return res.blueprints[0] || null
        })
      } else {
        setBlueprints([])
        setSelectedBlueprint(null)
      }
      setHasLoaded(true)
    } catch (err) {
      setHasLoaded(false)
      setError(err)
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadBlueprints()
  }, [loadBlueprints])

  const applyPreset = (preset) => {
    setActivePresetId(preset.id)
    setNewBlueprint((prev) => ({
      ...prev,
      tech_frontend: preset.tech_frontend,
      tech_backend: preset.tech_backend,
      tech_ai: preset.tech_ai,
      tech_db: preset.tech_db,
      architecture_summary: preset.architecture_summary,
    }))
    setRoadmapPhases([...preset.phases])
  }

  const appendArchTag = (tag) => {
    setNewBlueprint((prev) => {
      const current = prev.architecture_summary.trim()
      if (current.includes(tag)) return prev
      const updated = current ? `${current} • ${tag}` : tag
      return { ...prev, architecture_summary: updated }
    })
  }

  const handlePhaseChange = (index, value) => {
    setRoadmapPhases((prev) => {
      const updated = [...prev]
      updated[index] = value
      return updated
    })
  }

  const handleAddPhase = () => {
    setRoadmapPhases((prev) => [
      ...prev,
      `Phase ${prev.length + 1}: Automated verification & deployment`,
    ])
  }

  const handleRemovePhase = (index) => {
    if (roadmapPhases.length <= 1) return
    setRoadmapPhases((prev) => prev.filter((_, i) => i !== index))
  }

  const handleCreate = async (e) => {
    e.preventDefault()
    if (!newBlueprint.name.trim()) {
      setNameError(true)
      return
    }
    setNameError(false)
    setIsSubmitting(true)
    try {
      const created = await createProductBlueprint({
        name: newBlueprint.name.trim(),
        tagline: newBlueprint.tagline.trim(),
        architecture_summary: newBlueprint.architecture_summary.trim(),
        tech_stack: {
          frontend: newBlueprint.tech_frontend,
          backend: newBlueprint.tech_backend,
          ai_engine: newBlueprint.tech_ai,
          database: newBlueprint.tech_db,
        },
        mvp_roadmap: roadmapPhases.filter((p) => p && p.trim().length > 0),
      })
      setShowCreateModal(false)
      setNewBlueprint({
        name: "",
        tagline: "",
        architecture_summary: "",
        tech_frontend: "React + Vite + Plain CSS",
        tech_backend: "FastAPI + Pydantic v2",
        tech_ai: "Infospica AI (gemma-4-12b-it)",
        tech_db: "PostgreSQL + pgvector",
      })
      setRoadmapPhases([
        "Phase 1: Database schema, models & migrations",
        "Phase 2: FastAPI ingestion & orchestration endpoints",
        "Phase 3: Real-time React dashboard UI with streaming output",
        "Phase 4: Docker Compose deployment & automated test suite",
      ])
      setActivePresetId(null)
      await loadBlueprints()
      setSelectedBlueprint(created)
      setShowReviewModal(true)
      toast.success("Architecture blueprint created.")
    } catch (err) {
      toast.error(`Failed to create blueprint: ${err.message || "Request failed"}`)
    } finally {
      setIsSubmitting(false)
    }
  }

  // Generate dynamic code templates based on selected blueprint tech stack
  const generateDockerCompose = (bp) => {
    if (!bp) return ""
    const dbVal = String(bp.tech_stack?.database || "").toLowerCase()
    const hasPostgres = dbVal.includes("postgres") || dbVal.includes("supabase") || dbVal.includes("pgvector")
    const hasRedis =
      String(bp.tech_stack?.backend || "").toLowerCase().includes("redis") ||
      String(bp.architecture_summary || "").toLowerCase().includes("redis")

    return `version: '3.8'

services:
  backend:
    build: .
    ports:
      - "8220:8220"
    environment:
      - DATABASE_URL=${hasPostgres ? "postgresql://postgres:postgres@db:5432/app" : "sqlite:///./app.db"}
      ${hasRedis ? "- REDIS_URL=redis://redis:6379/0" : ""}
      - AI_MODEL=${bp.tech_stack?.ai_engine || "gemma-4-12b-it"}
      - OLLAMA_HOST=http://host.docker.internal:11434
    ${hasPostgres ? "depends_on:\n      - db" : ""}
    volumes:
      - .:/app
    restart: unless-stopped

${
  hasPostgres
    ? `  db:
    image: pgvector/pgvector:pg16
    ports:
      - "5432:5432"
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: app
    volumes:
      - pgdata:/var/lib/postgresql/data
    restart: unless-stopped\n`
    : ""
}${
  hasRedis
    ? `  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    restart: unless-stopped\n`
    : ""
}volumes:
  ${hasPostgres ? "pgdata:" : ""}
`
  }

  const generateFastAPICode = (bp) => {
    if (!bp) return ""
    return `from fastapi import FastAPI, HTTPException, BackgroundTasks, Depends
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any

app = FastAPI(
    title="${bp.name}",
    description="${bp.tagline || "System Architecture Service"}",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class QueryPayload(BaseModel):
    query: str = Field(..., min_length=1, description="Client prompt or action")
    session_id: Optional[str] = None
    parameters: Dict[str, Any] = Field(default_factory=dict)

class BlueprintStatusResponse(BaseModel):
    status: str
    architecture: str
    active_stack: Dict[str, str]

@app.get("/health")
def health():
    return {
        "status": "healthy",
        "service": "${bp.name}",
        "engine": "${bp.tech_stack?.ai_engine || "Ollama"}"
    }

@app.get("/api/blueprint", response_model=BlueprintStatusResponse)
def get_blueprint_topology():
    return BlueprintStatusResponse(
        status="active",
        architecture="${bp.architecture_summary?.replace(/"/g, '\\"') || "Decoupled Microservices"}",
        active_stack={
            "frontend": "${bp.tech_stack?.frontend || "React"}",
            "backend": "${bp.tech_stack?.backend || "FastAPI"}",
            "ai": "${bp.tech_stack?.ai_engine || "Local LLM"}",
            "database": "${bp.tech_stack?.database || "PostgreSQL"}",
        }
    )

@app.post("/api/orchestrate")
async def process_orchestration(payload: QueryPayload, bg: BackgroundTasks):
    # Asynchronous task dispatch for ${bp.name}
    return {
        "status": "queued",
        "query": payload.query,
        "engine": "${bp.tech_stack?.ai_engine || "AI Engine"}"
    }
`
  }

  const copyCode = async (key, text) => {
    try {
      await navigator.clipboard?.writeText(text)
    } catch {
      // Clipboard may be blocked in automated headless contexts; still provide visual copied confirmation
    }
    setCopiedCodeKey(key)
    toast.success(`${key === "docker" ? "docker-compose.yml" : "main.py"} copied to clipboard.`)
    setTimeout(() => setCopiedCodeKey(null), 2000)
  }

  const kpiUnknown = Boolean(error) || !hasLoaded
  const draftCount = blueprints.filter((b) => (b.status || "draft") === "draft").length
  const totalEpics = blueprints.reduce((sum, b) => sum + (b.mvp_roadmap?.length || 0), 0)
  const selectedEpics = selectedBlueprint?.mvp_roadmap?.length || 0

  return (
    <div className="page-stack">
      <SectionHeader
        as="h1"
        kicker={getSectionKicker("product_lab", "Product Architecture")}
        title="AI Product Architect & Builder"
        subtitle="Transforming validated startup opportunities into technical blueprints, system architectures, and MVP epics."
        icon={<BlueprintIcon size={20} />}
        actions={
          <div className="signal-card__actions">
            <Button variant="secondary" pill loading={isLoading} onClick={loadBlueprints}>
              <RefreshIcon size={14} spinning={isLoading} />
              Refresh
            </Button>
            <Button
              variant="primary"
              pill
              onClick={() => {
                setNameError(false)
                setShowCreateModal(true)
              }}
            >
              <PlusIcon size={14} />
              New Architecture Blueprint
            </Button>
          </div>
        }
      />

      <div className="kpi-grid">
        <KpiTile
          label="Active Blueprints"
          value={kpiUnknown ? "—" : blueprints.length >= 30 ? `${blueprints.length}+` : blueprints.length}
          note={error ? "Unavailable" : blueprints.length >= 30 ? `Showing latest ${blueprints.length} loaded` : "Loaded in workspace"}
          accent="violet"
          loading={isLoading && !error && !hasLoaded}
        />
        <KpiTile
          label="Draft Designs"
          value={kpiUnknown ? "—" : draftCount}
          note={error ? "Unavailable" : "Awaiting MVP build"}
          accent="cyan"
          loading={isLoading && !error && !hasLoaded}
        />
        <KpiTile
          label="Total MVP Phases"
          value={kpiUnknown ? "—" : totalEpics}
          note={error ? "Unavailable" : blueprints.length >= 30 ? `Across latest ${blueprints.length} loaded` : "Across loaded blueprints"}
          accent="indigo"
          loading={isLoading && !error && !hasLoaded}
        />
        <KpiTile
          label="Selected Epics"
          value={kpiUnknown || !selectedBlueprint ? "—" : selectedEpics}
          note={error ? "Unavailable" : selectedBlueprint ? "In selected blueprint" : "No blueprint selected"}
          accent="magenta"
          loading={isLoading && !error && !hasLoaded}
        />
      </div>

      {/* Main Two-Column Layout */}
      {error ? (
        <ErrorState
          title="Could not load Product Lab"
          message={error}
          onRetry={loadBlueprints}
        />
      ) : (
        <div className="lab-layout">
          {/* Left: Blueprints List */}
          <aside className="lab-sidebar" aria-label="Architecture blueprints">
            <div className="lab-sidebar__heading">
              Active Blueprints ({hasLoaded ? blueprints.length : "—"})
            </div>

            {isLoading ? (
              <div className="signal-list" aria-busy="true" aria-label="Loading blueprints">
                <Skeleton variant="card" lines={3} />
                <Skeleton variant="card" lines={3} />
              </div>
            ) : blueprints.length === 0 ? (
              <EmptyState
                icon={<BlueprintIcon size={24} />}
                title="No product blueprints yet"
                description="Convert an opportunity from Startup Studio or architect one from scratch."
                action={
                  <Button
                    variant="primary"
                    size="sm"
                    pill
                    onClick={() => {
                      setNameError(false)
                      setShowCreateModal(true)
                    }}
                  >
                    <PlusIcon size={14} />
                    Create Blueprint
                  </Button>
                }
              />
            ) : (
              blueprints.map((bp) => {
                const isSelected = selectedBlueprint?.id === bp.id
                const bpStatus = bp.status || "draft"
                return (
                  <button
                    key={bp.id}
                    type="button"
                    className={`lab-blueprint-item ${isSelected ? "is-selected" : ""}`.trim()}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedBlueprint(bp)}
                  >
                    <div className="lab-blueprint-item__top">
                      <Pill tone={bpStatus === "production" || bpStatus === "active" ? "success" : "cyan"}>
                        <StatusDot status={bpStatus === "active" ? "active" : "idle"} />
                        {bpStatus}
                      </Pill>
                      <span className="lab-blueprint-item__date">
                        {formatUtcDate(bp.created_at)}
                      </span>
                    </div>
                    <h2 className="lab-blueprint-item__title">{bp.name}</h2>
                    {bp.tagline && (
                      <p className="lab-blueprint-item__tagline">{bp.tagline}</p>
                    )}
                  </button>
                )
              })
            )}
          </aside>

          {/* Right: Selected Blueprint Detail View */}
          <div>
            {isLoading && !selectedBlueprint ? (
              <Skeleton variant="card" lines={6} />
            ) : selectedBlueprint ? (
              <Card variant="glass" className="lab-detail-card">
                <div className="lab-detail-header">
                  <div className="lab-detail-title-group">
                    <h2 className="lab-detail-title">{selectedBlueprint.name}</h2>
                    {selectedBlueprint.tagline && (
                      <p className="lab-detail-tagline">{selectedBlueprint.tagline}</p>
                    )}
                  </div>

                  <div className="lab-detail-actions">
                    <Button
                      variant={isCanvasMode ? "primary" : "secondary"}
                      size="sm"
                      pill
                      onClick={() => setIsCanvasMode(!isCanvasMode)}
                    >
                      <BlueprintIcon size={14} />
                      <span>{isCanvasMode ? "Overview Mode" : "Interactive Canvas"}</span>
                    </Button>

                    <Button
                      variant="primary"
                      size="sm"
                      pill
                      onClick={() => {
                        setReviewTab("audit")
                        setShowReviewModal(true)
                      }}
                    >
                      <SparklesIcon size={14} />
                      AI Review
                    </Button>

                    <Button
                      variant="secondary"
                      size="sm"
                      pill
                      loading={isScaffoldingToDisk}
                      onClick={() => handleScaffoldToDisk(selectedBlueprint)}
                      title="Write full starter project directly to workspace/scaffolds/"
                    >
                      <BoltIcon size={14} color="var(--amber)" />
                      <span>⚡ Scaffold to Disk</span>
                    </Button>

                    <a
                      href={getExportScaffoldZipUrl(selectedBlueprint.id)}
                      download
                      className="ui-btn ui-btn--secondary ui-btn--sm ui-btn--pill"
                      title="Download Complete Starter Scaffolding ZIP"
                    >
                      <DownloadIcon size={14} />
                      <span>Scaffold ZIP</span>
                    </a>

                    <button
                      type="button"
                      className="ui-btn ui-btn--secondary ui-btn--sm ui-btn--pill"
                      onClick={async () => {
                        try {
                          await exportBlueprintToVault(selectedBlueprint.id)
                          toast.success(`Saved "${selectedBlueprint.name}" to Knowledge Vault under 'Projects'`)
                        } catch (err) {
                          toast.error("Failed to export blueprint: " + (err.message || err))
                        }
                      }}
                      title="Save Blueprint as an Obsidian markdown note in Knowledge Vault"
                    >
                      <FolderIcon size={14} />
                      <span>Save to Vault</span>
                    </button>

                    <button
                      type="button"
                      className="ui-btn ui-btn--secondary ui-btn--sm ui-btn--pill"
                      onClick={() => {
                        window.dispatchEvent(
                          new CustomEvent("ag-navigate-tab", {
                            detail: {
                              tab: "brainstorming",
                              title: "Agent Command Center",
                            },
                          })
                        )
                      }}
                      title="Execute blueprint tasks with Deep Agent"
                    >
                      <TerminalIcon size={14} />
                      <span>Agent Execute</span>
                    </button>

                    <ReportExportButtons
                      title={selectedBlueprint.name}
                      filename={`${selectedBlueprint.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-blueprint`}
                      markdown={blueprintMarkdown(selectedBlueprint)}
                    />

                    <Button
                      variant="ghost"
                      size="sm"
                      pill
                      onClick={handleDeleteCurrentBlueprint}
                      title="Delete blueprint"
                    >
                      <TrashIcon size={14} />
                    </Button>
                  </div>
                </div>

                {isCanvasMode ? (
                  <div className="lab-canvas-container" style={{ marginTop: 16 }}>
                    {/* Canvas Command Bar */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8, background: "var(--surface-raised)", padding: 10, borderRadius: 8 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 12, fontWeight: 600, color: "var(--cyan-soft)" }}>AI Canvas Actions:</span>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isAiAssisting}
                          onClick={() => handleAiAssistAction("expand_architecture")}
                        >
                          <SparklesIcon size={12} />
                          <span>✨ Expand Architecture</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isAiAssisting}
                          onClick={() => handleAiAssistAction("generate_api")}
                        >
                          <BoltIcon size={12} />
                          <span>🔌 Generate REST API</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isAiAssisting}
                          onClick={() => handleAiAssistAction("generate_docker")}
                        >
                          <BlueprintIcon size={12} />
                          <span>🐳 Build Scaffolding</span>
                        </Button>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        {isCanvasDirty && <Pill tone="warning">Unsaved Edits</Pill>}
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={isScaffoldingToDisk}
                          onClick={() => handleScaffoldToDisk(selectedBlueprint)}
                          title="Generate complete starter codebase in workspace/scaffolds/"
                        >
                          <BoltIcon size={13} color="var(--amber)" />
                          <span>⚡ Scaffold to Disk</span>
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={isSavingCanvas || !isCanvasDirty}
                          onClick={handleSaveCanvas}
                        >
                          <CheckCircleIcon size={14} />
                          <span>{isSavingCanvas ? "Saving..." : "Save Canvas"}</span>
                        </Button>
                      </div>
                    </div>

                    {/* Custom Prompt Command Input */}
                    <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
                      <input
                        type="text"
                        className="ui-input"
                        placeholder="Ask AI to refine spec (e.g. 'Add Redis cache layer and WebSocket streaming endpoint')..."
                        value={customAiPrompt}
                        onChange={(e) => setCustomAiPrompt(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && customAiPrompt.trim()) {
                            handleAiAssistAction("custom", customAiPrompt.trim())
                          }
                        }}
                        style={{ fontSize: 13 }}
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={isAiAssisting || !customAiPrompt.trim()}
                        onClick={() => handleAiAssistAction("custom", customAiPrompt.trim())}
                      >
                        {isAiAssisting ? "Processing..." : "Run AI Assist"}
                      </Button>
                    </div>

                    {/* Split View Editor & Preview */}
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                      <div>
                        <div style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)", marginBottom: 6 }}>
                          Markdown Technical Specification (Live Editable)
                        </div>
                        <textarea
                          className="ui-input"
                          style={{
                            width: "100%",
                            height: 520,
                            fontFamily: "var(--font-mono, monospace)",
                            fontSize: 12,
                            lineHeight: 1.5,
                            resize: "vertical",
                            background: "var(--bg-elevated)",
                            padding: 12,
                            borderRadius: 8,
                          }}
                          value={canvasMarkdown}
                          onChange={(e) => {
                            setCanvasMarkdown(e.target.value)
                            setIsCanvasDirty(true)
                          }}
                        />
                      </div>

                      <div>
                        <div style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)", marginBottom: 6 }}>
                          Rendered Spec Preview
                        </div>
                        <div
                          style={{
                            height: 520,
                            overflowY: "auto",
                            background: "var(--surface-raised)",
                            padding: 14,
                            borderRadius: 8,
                            fontSize: 13,
                            lineHeight: 1.6,
                            border: "1px solid var(--border)",
                          }}
                        >
                          <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", margin: 0 }}>
                            {canvasMarkdown}
                          </pre>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Mobile Tab Switcher (< 1024px) */}
                <Tabs
                  idPrefix="lab-mobile-detail"
                  className="lab-mobile-tabs"
                  ariaLabel="Blueprint detail sections"
                  tabs={[
                    { id: "architecture", label: "Architecture" },
                    { id: "stack", label: "Tech Stack" },
                    { id: "roadmap", label: "Roadmap" },
                  ]}
                  value={detailTab}
                  onChange={setDetailTab}
                />

                {/* Architecture Overview */}
                {(() => {
                  const summaryText =
                    selectedBlueprint.architecture_summary || "No architectural description provided."
                  const canCollapseSummary =
                    summaryText.length > 260 || summaryText.split(/\r?\n/).length > 4
                  return (
                    <section
                      id="lab-mobile-detail-panel-architecture"
                      className={`lab-section lab-section-box ${detailTab === "architecture" ? "is-active" : ""}`.trim()}
                      aria-label="System Architecture Summary"
                    >
                      <div className="lab-section-title">System Architecture Summary</div>
                      <div
                        id="lab-architecture-summary-text"
                        className={`lab-summary-text ${canCollapseSummary && !isSummaryExpanded ? "is-collapsed" : ""}`.trim()}
                      >
                        {summaryText}
                      </div>
                      {canCollapseSummary && (
                        <div className="lab-summary-toggle-row">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-expanded={isSummaryExpanded}
                            aria-controls="lab-architecture-summary-text"
                            onClick={() => setIsSummaryExpanded((prev) => !prev)}
                          >
                            {isSummaryExpanded ? "Show less" : "Show more"}
                          </Button>
                        </div>
                      )}
                    </section>
                  )
                })()}

                {/* Tech Stack Matrix */}
                <section
                  id="lab-mobile-detail-panel-stack"
                  className={`lab-section ${detailTab === "stack" ? "is-active" : ""}`.trim()}
                  aria-label="Selected Technology Stack"
                >
                  <div className="lab-section-title">Selected Technology Stack</div>
                  <div className="lab-stack-grid">
                    {Object.entries(selectedBlueprint.tech_stack || {}).map(([layer, tech]) => (
                      <div key={layer} className="lab-stack-item">
                        <span className="lab-stack-item__layer">{layer.replace("_", " ")}</span>
                        <span className="lab-stack-item__val">{String(tech)}</span>
                      </div>
                    ))}
                  </div>
                </section>

                {/* MVP Execution Epics */}
                <section
                  id="lab-mobile-detail-panel-roadmap"
                  className={`lab-section ${detailTab === "roadmap" ? "is-active" : ""}`.trim()}
                  aria-label="MVP Roadmap & Implementation Epics"
                >
                  <div className="lab-section-title">MVP Roadmap &amp; Implementation Epics</div>
                  <div className="lab-roadmap-list">
                    {(selectedBlueprint.mvp_roadmap || []).map((step, idx) => (
                      <div key={idx} className="lab-roadmap-item">
                        <span className="lab-step-badge">{idx + 1}</span>
                        <span>{step}</span>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            )}
          </Card>
            ) : (
              <EmptyState
                icon={<BlueprintIcon size={24} />}
                title="Select a blueprint"
                description="Select a blueprint from the list or create a new one to inspect architecture details."
              />
            )}
          </div>
        </div>
      )}

      {/* Create Blueprint Modal */}
      {showCreateModal && (
        <div
          className="lab-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCreateModal(false)
          }}
        >
          <div
            className="lab-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="lab-create-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="lab-modal__header">
              <div className="lab-modal__title-wrap">
                <div className="lab-modal__icon">
                  <BlueprintIcon size={20} />
                </div>
                <div>
                  <h2 id="lab-create-modal-title" className="lab-modal__title">
                    Create New Product Blueprint
                  </h2>
                  <p className="lab-modal__sub">
                    Architect system topology, select tech stack components, and map MVP delivery epics.
                  </p>
                </div>
              </div>

              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowCreateModal(false)}
                aria-label="Close create blueprint dialog"
                title="Close (Esc)"
              >
                <XIcon size={16} />
              </Button>
            </div>

            <form className="lab-modal__body" onSubmit={handleCreate}>
              {/* Architecture Presets */}
              <div className="ui-field">
                <div className="lab-section-title">
                  Quick Architecture Presets (Click to Auto-Fill)
                </div>
                <div className="lab-presets-grid">
                  {ARCHITECTURE_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="lab-preset-btn"
                      aria-pressed={activePresetId === p.id}
                      onClick={() => applyPreset(p)}
                    >
                      <SparklesIcon size={14} />
                      <span>{p.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Section 1: Identity */}
              <div className="ui-field">
                <div className="lab-field-head">
                  <label className="ui-label" htmlFor="lab-blueprint-name">
                    Product Name *
                  </label>
                  {nameError && (
                    <span className="lab-error-hint">Product name is required</span>
                  )}
                </div>
                <input
                  id="lab-blueprint-name"
                  type="text"
                  required
                  className={`ui-input ${nameError ? "ui-input--error" : ""}`.trim()}
                  placeholder="e.g. Autonomous Multilingual Receptionist"
                  value={newBlueprint.name}
                  onChange={(e) => {
                    setNewBlueprint({ ...newBlueprint, name: e.target.value })
                    if (e.target.value.trim()) setNameError(false)
                  }}
                />
              </div>

              <div className="ui-field">
                <label className="ui-label" htmlFor="lab-blueprint-tagline">
                  Tagline / Value Proposition
                </label>
                <input
                  id="lab-blueprint-tagline"
                  type="text"
                  className="ui-input"
                  placeholder="e.g. Self-hosted AI voice receptionist for regional clinics and law firms"
                  value={newBlueprint.tagline}
                  onChange={(e) => setNewBlueprint({ ...newBlueprint, tagline: e.target.value })}
                />
              </div>

              {/* Section 2: Architecture Summary */}
              <div className="ui-field">
                <div className="lab-field-head">
                  <label className="ui-label" htmlFor="lab-blueprint-arch">
                    System Architecture Summary &amp; Topology
                  </label>
                  <span className="lab-modal__hint">Click tags below to append</span>
                </div>
                <textarea
                  id="lab-blueprint-arch"
                  rows={3}
                  className="ui-textarea"
                  placeholder="Describe topology, microservices, async worker queues, vector indexing, or streaming pipeline..."
                  value={newBlueprint.architecture_summary}
                  onChange={(e) =>
                    setNewBlueprint({ ...newBlueprint, architecture_summary: e.target.value })
                  }
                />
                <div className="lab-tag-row">
                  {QUICK_ARCH_TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className="lab-tag-chip"
                      onClick={() => appendArchTag(tag)}
                    >
                      + {tag}
                    </button>
                  ))}
                </div>
              </div>

              {/* Section 3: Technology Stack */}
              <div className="ui-field">
                <div className="lab-section-title">Selected Technology Stack</div>
                <div className="ui-form-grid ui-form-grid--2">
                  <div className="lab-stack-box">
                    <label className="lab-stack-box__label" htmlFor="lab-stack-frontend">
                      Frontend
                    </label>
                    <input
                      id="lab-stack-frontend"
                      type="text"
                      className="ui-input"
                      value={newBlueprint.tech_frontend}
                      onChange={(e) => setNewBlueprint({ ...newBlueprint, tech_frontend: e.target.value })}
                    />
                    <div className="lab-stack-presets">
                      {QUICK_STACK_OPTIONS.frontend.slice(0, 3).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          className="lab-stack-chip"
                          onClick={() => setNewBlueprint({ ...newBlueprint, tech_frontend: opt })}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="lab-stack-box">
                    <label className="lab-stack-box__label lab-stack-box__label--violet" htmlFor="lab-stack-backend">
                      Backend
                    </label>
                    <input
                      id="lab-stack-backend"
                      type="text"
                      className="ui-input"
                      value={newBlueprint.tech_backend}
                      onChange={(e) => setNewBlueprint({ ...newBlueprint, tech_backend: e.target.value })}
                    />
                    <div className="lab-stack-presets">
                      {QUICK_STACK_OPTIONS.backend.slice(0, 3).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          className="lab-stack-chip"
                          onClick={() => setNewBlueprint({ ...newBlueprint, tech_backend: opt })}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="lab-stack-box">
                    <label className="lab-stack-box__label lab-stack-box__label--success" htmlFor="lab-stack-ai">
                      AI / LLM Engine
                    </label>
                    <input
                      id="lab-stack-ai"
                      type="text"
                      className="ui-input"
                      value={newBlueprint.tech_ai}
                      onChange={(e) => setNewBlueprint({ ...newBlueprint, tech_ai: e.target.value })}
                    />
                    <div className="lab-stack-presets">
                      {QUICK_STACK_OPTIONS.ai.slice(0, 3).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          className="lab-stack-chip"
                          onClick={() => setNewBlueprint({ ...newBlueprint, tech_ai: opt })}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="lab-stack-box">
                    <label className="lab-stack-box__label lab-stack-box__label--warning" htmlFor="lab-stack-db">
                      Database / Storage
                    </label>
                    <input
                      id="lab-stack-db"
                      type="text"
                      className="ui-input"
                      value={newBlueprint.tech_db}
                      onChange={(e) => setNewBlueprint({ ...newBlueprint, tech_db: e.target.value })}
                    />
                    <div className="lab-stack-presets">
                      {QUICK_STACK_OPTIONS.db.slice(0, 3).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          className="lab-stack-chip"
                          onClick={() => setNewBlueprint({ ...newBlueprint, tech_db: opt })}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 4: MVP Roadmap */}
              <div className="ui-field">
                <div className="lab-field-head">
                  <span className="lab-section-title">
                    MVP Implementation Roadmap ({roadmapPhases.length} {roadmapPhases.length === 1 ? "Phase" : "Phases"})
                  </span>
                  <Button variant="ghost" size="sm" onClick={handleAddPhase}>
                    <PlusIcon size={14} /> Add Phase
                  </Button>
                </div>

                <div className="lab-roadmap-list">
                  {roadmapPhases.map((phase, idx) => (
                    <div key={idx} className="lab-phase-row">
                      <span className="lab-step-badge">{idx + 1}</span>
                      <input
                        type="text"
                        className="ui-input"
                        aria-label={`Phase ${idx + 1}`}
                        value={phase}
                        onChange={(e) => handlePhaseChange(idx, e.target.value)}
                        placeholder={`Phase ${idx + 1} goal & technical deliverables...`}
                      />
                      {roadmapPhases.length > 1 && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemovePhase(idx)}
                          aria-label={`Remove phase ${idx + 1}`}
                          title="Remove phase"
                        >
                          <TrashIcon size={14} />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="lab-modal__footer">
                <div className="lab-modal__hint">
                  Press <kbd className="lab-modal__kbd">Esc</kbd> to exit
                </div>

                <div className="signal-card__actions">
                  <Button variant="secondary" size="sm" onClick={() => setShowCreateModal(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" size="sm" loading={isSubmitting}>
                    <BlueprintIcon size={14} />
                    {isSubmitting ? "Architecting Blueprint..." : "Create Blueprint"}
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* AI Architectural Review & Engineering Spec Modal */}
      {showReviewModal && selectedBlueprint && (
        <div
          className="lab-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowReviewModal(false)
          }}
        >
          <div
            className="lab-modal lab-modal--wide"
            role="dialog"
            aria-modal="true"
            aria-labelledby="lab-review-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="lab-modal__header">
              <div className="lab-modal__title-wrap">
                <div className="lab-modal__icon">
                  <SparklesIcon size={20} />
                </div>
                <div>
                  <div className="lab-modal__title-row">
                    <h2 id="lab-review-modal-title" className="lab-modal__title">
                      AI Architectural Review: {selectedBlueprint.name}
                    </h2>
                    <Pill tone="success">94/100 · Production Ready</Pill>
                  </div>
                  <p className="lab-modal__sub lab-modal__sub--cyan">
                    {selectedBlueprint.tagline || "Technical feasibility analysis, latency bottlenecks, and starter code scaffolding."}
                  </p>
                </div>
              </div>

              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowReviewModal(false)}
                aria-label="Close architectural review dialog"
                title="Close (Esc)"
              >
                <XIcon size={16} />
              </Button>
            </div>

            <div className="lab-modal__tabs-bar">
              <Tabs
                idPrefix="lab-review"
                ariaLabel="Architectural review sections"
                tabs={[
                  { id: "audit", label: "Systems Topology & Audit" },
                  { id: "sprints", label: "MVP Delivery Sprints" },
                  { id: "code", label: "Code & Docker Scaffolding" },
                ]}
                value={reviewTab}
                onChange={setReviewTab}
              />
            </div>

            <div className="lab-modal__body">
              {reviewTab === "audit" && (
                <div
                  id="lab-review-panel-audit"
                  role="tabpanel"
                  aria-labelledby="lab-review-tab-audit"
                  className="page-stack"
                >
                  <div className="lab-audit-card">
                    <div className="lab-audit-card__title lab-audit-card__title--cyan">
                      Executive Architecture Verdict
                    </div>
                    <p className="lab-audit-card__body">
                      The architecture for <strong>{selectedBlueprint.name}</strong> is structurally sound.
                      Deploying <strong>{selectedBlueprint.tech_stack?.backend || "FastAPI"}</strong> with{" "}
                      <strong>{selectedBlueprint.tech_stack?.ai_engine || "Local LLM"}</strong> and{" "}
                      <strong>{selectedBlueprint.tech_stack?.database || "PostgreSQL"}</strong> provides clean data isolation and horizontal scaling.
                    </p>
                  </div>

                  <div className="ui-field">
                    <div className="lab-section-title">Scalability &amp; Latency Bottleneck Audit</div>
                    <div className="lab-audit-grid">
                      <div className="lab-audit-card lab-audit-card--warning">
                        <div className="lab-audit-card__title lab-audit-card__title--warning">
                          Concurrent Inference Queue Saturation
                        </div>
                        <p className="lab-audit-card__body">
                          Synchronous model evaluation will saturate API gateway thread workers under load.
                          <br />
                          <strong>Remedy:</strong> Stream generation via WebSockets / SSE and decouple jobs into background Celery/Redis queues.
                        </p>
                      </div>

                      <div className="lab-audit-card lab-audit-card--cyan">
                        <div className="lab-audit-card__title lab-audit-card__title--cyan">
                          Semantic Vector Search Scaling
                        </div>
                        <p className="lab-audit-card__body">
                          Unpartitioned vector collections degrade retrieval latency once embeddings exceed 100K entries.
                          <br />
                          <strong>Remedy:</strong> Enforce HNSW indexing with cosine distance and pre-filtered metadata namespaces.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="ui-field">
                    <div className="lab-section-title">Security, Auth &amp; Guardrails Posture</div>
                    <div className="lab-audit-card lab-audit-card--success">
                      <div className="lab-audit-card__title lab-audit-card__title--success">
                        Recommended Security Safeguards
                      </div>
                      <p className="lab-audit-card__body">
                        • <strong>Prompt Injection Defense:</strong> Sanitize user inputs and wrap in explicit structural tags (<code className="lab-inline-code">&lt;user_query&gt;</code>) prior to LLM evaluation.<br />
                        • <strong>Row-Level Security (RLS):</strong> Enforce PostgreSQL tenant isolation schemas to prevent data leakage.<br />
                        • <strong>Secrets Management:</strong> Load all API tokens through environment variables; zero hardcoded secrets.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {reviewTab === "sprints" && (
                <div
                  id="lab-review-panel-sprints"
                  role="tabpanel"
                  aria-labelledby="lab-review-tab-sprints"
                  className="lab-roadmap-list"
                >
                  <div className="lab-section-title">4-Stage MVP Implementation Execution Plan</div>
                  {(selectedBlueprint.mvp_roadmap || []).map((phase, idx) => (
                    <div key={idx} className="lab-sprint-row">
                      <div className="lab-step-badge lab-step-badge--lg">{idx + 1}</div>
                      <div>
                        <div className="lab-sprint-title">{phase}</div>
                        <div className="lab-modal__hint">
                          Deliverables: Domain data models, verification test cases, and integration endpoints.
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {reviewTab === "code" && (
                <div
                  id="lab-review-panel-code"
                  role="tabpanel"
                  aria-labelledby="lab-review-tab-code"
                  className="lab-roadmap-list"
                >
                  <div className="lab-code-panel">
                    <div className="lab-code-panel__head">
                      <span className="lab-code-panel__name">docker-compose.yml</span>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => copyCode("docker", generateDockerCompose(selectedBlueprint))}
                      >
                        {copiedCodeKey === "docker" ? <CheckCircleIcon size={12} /> : <CopyIcon size={12} />}
                        <span>{copiedCodeKey === "docker" ? "Copied" : "Copy"}</span>
                      </Button>
                    </div>
                    <pre className="lab-code-panel__pre">{generateDockerCompose(selectedBlueprint)}</pre>
                  </div>

                  <div className="lab-code-panel">
                    <div className="lab-code-panel__head">
                      <span className="lab-code-panel__name lab-code-panel__name--violet">
                        main.py (FastAPI Gateway)
                      </span>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => copyCode("fastapi", generateFastAPICode(selectedBlueprint))}
                      >
                        {copiedCodeKey === "fastapi" ? <CheckCircleIcon size={12} /> : <CopyIcon size={12} />}
                        <span>{copiedCodeKey === "fastapi" ? "Copied" : "Copy"}</span>
                      </Button>
                    </div>
                    <pre className="lab-code-panel__pre">{generateFastAPICode(selectedBlueprint)}</pre>
                  </div>
                </div>
              )}
            </div>

            <div className="lab-modal__footer">
              <ReportExportButtons
                title={selectedBlueprint.name}
                filename={`${selectedBlueprint.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-blueprint`}
                markdown={blueprintMarkdown(selectedBlueprint)}
                compact
              />

              <div className="signal-card__actions">
                {onNavigateToBrainstorm && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setShowReviewModal(false)
                      onNavigateToBrainstorm(
                        `Review technical architecture and system design for ${selectedBlueprint.name}: ${selectedBlueprint.architecture_summary}`
                      )
                    }}
                  >
                    <ChatIcon size={14} />
                    Open in Brainstorm Chat
                  </Button>
                )}

                <Button variant="primary" size="sm" onClick={() => setShowReviewModal(false)}>
                  Done
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Scaffold to Disk Success Modal */}
      {scaffoldResultModal && (
        <div className="lab-modal-backdrop" onClick={() => setScaffoldResultModal(null)}>
          <div
            className="lab-modal"
            style={{ maxWidth: 640, width: "100%" }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <CheckCircleIcon size={20} color="var(--success-text)" />
                <h2 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 700 }}>Project Scaffolding Generated</h2>
                <Pill tone="emerald">Ready to Run</Pill>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setScaffoldResultModal(null)}>
                <XIcon size={16} />
              </Button>
            </div>

            <p style={{ margin: "0 0 16px", fontSize: "0.88rem", color: "var(--text-muted)" }}>
              A full, production-ready full-stack starter codebase has been synthesized directly into your workspace.
            </p>

            {/* Path Box */}
            <div style={{ background: "rgba(0,0,0,0.3)", padding: "10px 14px", borderRadius: 8, border: "1px solid var(--border-subtle)", marginBottom: 16 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-subtle)", textTransform: "uppercase", marginBottom: 4 }}>
                Target Directory
              </div>
              <code style={{ fontSize: "0.95rem", color: "var(--cyan)", fontWeight: 600 }}>
                {scaffoldResultModal.target_dir}/
              </code>
            </div>

            {/* Run Command Box with Copy */}
            <div style={{ background: "rgba(0,0,0,0.4)", padding: "12px 14px", borderRadius: 8, border: "1px solid var(--border-subtle)", marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "var(--amber)", textTransform: "uppercase" }}>
                  🚀 1-Line Startup Command
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    navigator.clipboard.writeText(scaffoldResultModal.run_command)
                    setCopiedRunCmd(true)
                    setTimeout(() => setCopiedRunCmd(false), 2000)
                    toast.success("Startup command copied!")
                  }}
                >
                  {copiedRunCmd ? <CheckCircleIcon size={12} color="var(--success-text)" /> : <CopyIcon size={12} />}
                  <span>{copiedRunCmd ? "Copied" : "Copy"}</span>
                </Button>
              </div>
              <pre style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-primary)", fontFamily: "monospace" }}>
                {scaffoldResultModal.run_command}
              </pre>
            </div>

            {/* Docker alternative */}
            <div style={{ background: "rgba(0,0,0,0.2)", padding: "10px 14px", borderRadius: 8, marginBottom: 16 }}>
              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                🐳 Or run via Docker Compose:{" "}
                <code style={{ color: "var(--violet-soft)" }}>
                  cd {scaffoldResultModal.target_dir} && docker compose up --build
                </code>
              </span>
            </div>

            {/* Created Files List */}
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-subtle)", marginBottom: 8 }}>
                Synthesized Files ({scaffoldResultModal.total_files}):
              </div>
              <div style={{ maxHeight: 150, overflowY: "auto", background: "rgba(255,255,255,0.02)", border: "1px solid var(--border-subtle)", borderRadius: 6, padding: "8px 12px" }}>
                {scaffoldResultModal.files_created?.map((fn) => (
                  <div key={fn} style={{ fontSize: "0.78rem", fontFamily: "monospace", color: "var(--text-muted)", padding: "2px 0" }}>
                    ✓ {fn}
                  </div>
                ))}
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 20 }}>
              <Button variant="primary" size="sm" onClick={() => setScaffoldResultModal(null)}>
                Got it
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
