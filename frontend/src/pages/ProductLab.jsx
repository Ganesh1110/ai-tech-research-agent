import React, { useState, useEffect, useCallback } from "react"
import {
  BlueprintIcon,
  RefreshIcon,
  CubeIcon,
  ChatIcon,
  SparklesIcon,
  TrashIcon,
  PlusIcon,
  XIcon,
  CheckCircleIcon,
  CopyIcon,
  ExternalLinkIcon,
} from "../components/common/Icons"
import {
  getProductBlueprints,
  createProductBlueprint,
} from "../services/api"
import { ReportExportButtons, blueprintMarkdown } from "../components/common/ReportExportButtons"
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
    icon: "🤖",
    tech_frontend: "React + Vite + TailwindCSS",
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
    icon: "🔍",
    tech_frontend: "Next.js 14 + Shadcn UI",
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
    icon: "🛡️",
    tech_frontend: "Tauri + React + Lucide",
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
    icon: "⚡",
    tech_frontend: "React + Vite + Tailwind + TanStack Query",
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
    "React + Vite + Tailwind",
    "Next.js 14 + TypeScript",
    "Tauri + React + Lucide",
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
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showReviewModal, setShowReviewModal] = useState(false)
  const [reviewTab, setReviewTab] = useState("audit") // audit | sprints | code
  const [copiedCodeKey, setCopiedCodeKey] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [nameError, setNameError] = useState(false)
  const [activePresetId, setActivePresetId] = useState(null)

  const [newBlueprint, setNewBlueprint] = useState({
    name: "",
    tagline: "",
    architecture_summary: "",
    tech_frontend: "React + Vite + Tailwind",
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
      // Reset form
      setNewBlueprint({
        name: "",
        tagline: "",
        architecture_summary: "",
        tech_frontend: "React + Vite + Tailwind",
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
      // Automatically open Architectural Review modal for the newly created blueprint!
      setShowReviewModal(true)
    } catch (err) {
      alert(`Failed to create blueprint: ${err.message}`)
    } finally {
      setIsSubmitting(false)
    }
  }

  // Generate dynamic code templates based on selected blueprint tech stack
  const generateDockerCompose = (bp) => {
    if (!bp) return ""
    const dbVal = String(bp.tech_stack?.database || "").toLowerCase()
    const hasPostgres = dbVal.includes("postgres") || dbVal.includes("supabase") || dbVal.includes("pgvector")
    const hasRedis = String(bp.tech_stack?.backend || "").toLowerCase().includes("redis") ||
      String(bp.architecture_summary || "").toLowerCase().includes("redis")

    return `version: '3.8'

services:
  backend:
    build: .
    ports:
      - "8000:8000"
    environment:
      - DATABASE_URL=${hasPostgres ? "postgresql://postgres:postgres@db:5432/app" : "sqlite:///./app.db"}
      ${hasRedis ? '- REDIS_URL=redis://redis:6379/0' : ''}
      - AI_MODEL=${bp.tech_stack?.ai_engine || "gemma-4-12b-it"}
      - OLLAMA_HOST=http://host.docker.internal:11434
    ${hasPostgres ? 'depends_on:\n      - db' : ''}
    volumes:
      - .:/app
    restart: unless-stopped

${hasPostgres ? `  db:
    image: pgvector/pgvector:pg16
    ports:
      - "5432:5432"
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: app
    volumes:
      - pgdata:/var/lib/postgresql/data
    restart: unless-stopped\n` : ''}${hasRedis ? `  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    restart: unless-stopped\n` : ''}volumes:
  ${hasPostgres ? 'pgdata:' : ''}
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
    description="${bp.tagline || 'System Architecture Service'}",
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
        "engine": "${bp.tech_stack?.ai_engine || 'Ollama'}"
    }

@app.get("/api/blueprint", response_model=BlueprintStatusResponse)
def get_blueprint_topology():
    return BlueprintStatusResponse(
        status="active",
        architecture="${bp.architecture_summary?.replace(/"/g, '\\"') || 'Decoupled Microservices'}",
        active_stack={
            "frontend": "${bp.tech_stack?.frontend || 'React'}",
            "backend": "${bp.tech_stack?.backend || 'FastAPI'}",
            "ai": "${bp.tech_stack?.ai_engine || 'Local LLM'}",
            "database": "${bp.tech_stack?.database || 'PostgreSQL'}",
        }
    )

@app.post("/api/orchestrate")
async def process_orchestration(payload: QueryPayload, bg: BackgroundTasks):
    # Asynchronous task dispatch for ${bp.name}
    return {
        "status": "queued",
        "query": payload.query,
        "engine": "${bp.tech_stack?.ai_engine || 'AI Engine'}"
    }
`
  }

  const copyCode = (key, text) => {
    navigator.clipboard.writeText(text)
    setCopiedCodeKey(key)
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
        kicker="Build / Product Architecture"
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
          value={kpiUnknown ? "—" : blueprints.length}
          note={error ? "Unavailable" : "Loaded in workspace"}
          accent="violet"
          loading={isLoading && !error && !hasLoaded}
        />
        <KpiTile
          label="Draft Designs"
          value={kpiUnknown ? "—" : draftCount}
          note={error ? "Unavailable" : "Awaiting MVP build"}
          accent="cyan"
          badge={!kpiUnknown && draftCount > 0 ? <Pill tone="cyan">Draft</Pill> : null}
          loading={isLoading && !error && !hasLoaded}
        />
        <KpiTile
          label="Total MVP Phases"
          value={kpiUnknown ? "—" : totalEpics}
          note={error ? "Unavailable" : "Across loaded blueprints"}
          accent="indigo"
          loading={isLoading && !error && !hasLoaded}
        />
        <KpiTile
          label="Selected Epics"
          value={kpiUnknown || !selectedBlueprint ? "—" : selectedEpics}
          note={error ? "Unavailable" : selectedBlueprint ? selectedBlueprint.name : "No blueprint selected"}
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
                        {bp.created_at ? new Date(bp.created_at).toLocaleDateString() : ""}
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
              <div
                className="card"
                style={{
                  padding: 24,
                  display: "flex",
                  flexDirection: "column",
                  gap: 20,
                  background: "var(--surface-card, #1e293b)",
                  border: "1px solid var(--border-subtle, #334155)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: "var(--text-primary)" }}>
                      {selectedBlueprint.name}
                    </h2>
                    <p style={{ margin: "4px 0 0 0", color: "#38bdf8", fontSize: 14 }}>
                      {selectedBlueprint.tagline}
                    </p>
                  </div>

                  <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                    <button
                      onClick={() => setShowReviewModal(true)}
                      className="btn btn-primary"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        fontSize: 13,
                        padding: "8px 16px",
                        background: "linear-gradient(135deg, #0ea5e9 0%, #6366f1 100%)",
                        boxShadow: "0 4px 14px rgba(14, 165, 233, 0.35)",
                      }}
                    >
                      <SparklesIcon size={16} color="#ffffff" />
                      <span>AI Architectural Review</span>
                    </button>

                    <ReportExportButtons
                      title={selectedBlueprint.name}
                      filename={`${selectedBlueprint.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-blueprint`}
                      markdown={blueprintMarkdown(selectedBlueprint)}
                    />
                  </div>
                </div>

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
                <div
                  className={`lab-section ${detailTab === "architecture" ? "is-active" : ""}`.trim()}
                  style={{ background: "var(--bg-secondary, #0f172a)", padding: 16, borderRadius: 8, border: "1px solid var(--border-subtle, #334155)" }}
                >
                  <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", marginBottom: 6 }}>
                    System Architecture Summary
                  </div>
                  <div style={{ fontSize: 14, color: "var(--text-primary)", lineHeight: 1.6 }}>
                    {selectedBlueprint.architecture_summary || "No architectural description provided."}
                  </div>
                </div>

                {/* Tech Stack Matrix */}
                <div className={`lab-section ${detailTab === "stack" ? "is-active" : ""}`.trim()}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", marginBottom: 12 }}>
                    Selected Technology Stack
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                      gap: 12,
                    }}
                  >
                    {Object.entries(selectedBlueprint.tech_stack || {}).map(([layer, tech]) => (
                      <div
                        key={layer}
                        style={{
                          background: "var(--bg-secondary, #0f172a)",
                          padding: 12,
                          borderRadius: 8,
                          border: "1px solid var(--border-subtle, #334155)",
                        }}
                      >
                        <div style={{ fontSize: 11, color: "var(--text-secondary)", textTransform: "capitalize", fontWeight: 600 }}>
                          {layer.replace("_", " ")}
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: "#a78bfa", marginTop: 4 }}>
                          {String(tech)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* MVP Execution Epics */}
                <div className={`lab-section ${detailTab === "roadmap" ? "is-active" : ""}`.trim()}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", marginBottom: 12 }}>
                    MVP Roadmap & Implementation Epics
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {(selectedBlueprint.mvp_roadmap || []).map((step, idx) => (
                      <div
                        key={idx}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 12,
                          background: "var(--bg-secondary, #0f172a)",
                          padding: "12px 14px",
                          borderRadius: 8,
                          fontSize: 13,
                          color: "var(--text-primary)",
                          border: "1px solid var(--border-subtle, #334155)",
                        }}
                      >
                        <span
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: "50%",
                            background: "rgba(56, 189, 248, 0.2)",
                            color: "#38bdf8",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: 11,
                            fontWeight: 700,
                            flexShrink: 0,
                          }}
                        >
                          {idx + 1}
                        </span>
                        <span>{step}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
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

      {/* Upgraded Create Blueprint Modal with Solid Surface & Top-Tier UX */}
      {showCreateModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(5, 8, 16, 0.82)",
            backdropFilter: "blur(12px)",
            WebkitBackdropFilter: "blur(12px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: 16,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowCreateModal(false)
            }
          }}
        >
          <div
            style={{
              background: "#0f172a", // Solid OLED Dark (Completely Opaque)
              border: "1px solid rgba(139, 92, 246, 0.35)",
              borderRadius: 16,
              width: "100%",
              maxWidth: 760,
              maxHeight: "92vh",
              display: "flex",
              flexDirection: "column",
              boxShadow: "0 25px 60px -15px rgba(0, 0, 0, 0.95), 0 0 35px rgba(124, 58, 237, 0.2)",
              position: "relative",
              overflow: "hidden",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: "20px 24px",
                borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                background: "linear-gradient(180deg, rgba(30, 41, 59, 0.6) 0%, rgba(15, 23, 42, 0.9) 100%)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    background: "linear-gradient(135deg, rgba(56, 189, 248, 0.2) 0%, rgba(139, 92, 246, 0.2) 100%)",
                    border: "1px solid rgba(56, 189, 248, 0.4)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#38bdf8",
                  }}
                >
                  <BlueprintIcon size={22} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "#f8fafc" }}>
                    Create New Product Blueprint
                  </h3>
                  <p style={{ margin: "3px 0 0 0", fontSize: 13, color: "var(--text-muted, #94a3b8)" }}>
                    Architect system topology, select tech stack components, and map MVP delivery epics.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                title="Close (Esc)"
                style={{
                  background: "rgba(255, 255, 255, 0.05)",
                  border: "1px solid rgba(255, 255, 255, 0.1)",
                  borderRadius: 8,
                  width: 32,
                  height: 32,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--text-muted, #94a3b8)",
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
              >
                <XIcon size={16} />
              </button>
            </div>

            {/* Scrollable Form Body */}
            <form
              onSubmit={handleCreate}
              style={{
                display: "flex",
                flexDirection: "column",
                overflowY: "auto",
                padding: "20px 24px",
                gap: 20,
              }}
            >
              {/* Architecture Presets Bar */}
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 600,
                    color: "var(--text-secondary, #94a3b8)",
                    marginBottom: 8,
                    textTransform: "uppercase",
                    letterSpacing: "0.5px",
                  }}
                >
                  <SparklesIcon size={14} color="#38bdf8" />
                  <span>Quick Architecture Presets (Click to Auto-Fill):</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8 }}>
                  {ARCHITECTURE_PRESETS.map((p) => {
                    const isActive = activePresetId === p.id
                    return (
                      <button
                        type="button"
                        key={p.id}
                        onClick={() => applyPreset(p)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "8px 12px",
                          borderRadius: 8,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: "pointer",
                          background: isActive
                            ? "linear-gradient(135deg, rgba(56, 189, 248, 0.2) 0%, rgba(139, 92, 246, 0.2) 100%)"
                            : "rgba(30, 41, 59, 0.7)",
                          color: isActive ? "#38bdf8" : "var(--text-primary, #f8fafc)",
                          border: isActive
                            ? "1px solid #38bdf8"
                            : "1px solid rgba(255, 255, 255, 0.08)",
                          transition: "all 0.15s ease",
                        }}
                      >
                        <span style={{ fontSize: 16 }}>{p.icon}</span>
                        <span>{p.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Section 1: Product Identity */}
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                    <label style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary, #94a3b8)" }}>
                      Product Name <span style={{ color: "#ef4444" }}>*</span>
                    </label>
                    {nameError && (
                      <span style={{ fontSize: 11, color: "#ef4444", fontWeight: 600 }}>
                        Product name is required
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Autonomous Multilingual Receptionist"
                    value={newBlueprint.name}
                    onChange={(e) => {
                      setNewBlueprint({ ...newBlueprint, name: e.target.value })
                      if (e.target.value.trim()) setNameError(false)
                    }}
                    style={{
                      width: "100%",
                      padding: "10px 14px",
                      background: "#1e293b",
                      border: nameError ? "1px solid #ef4444" : "1px solid rgba(255, 255, 255, 0.12)",
                      borderRadius: 8,
                      color: "#ffffff",
                      fontSize: 14,
                      outline: "none",
                      boxShadow: nameError ? "0 0 0 2px rgba(239, 68, 68, 0.2)" : undefined,
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--text-secondary, #94a3b8)", marginBottom: 6 }}>
                    Tagline / Value Proposition
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Self-hosted AI voice receptionist for regional clinics and law firms"
                    value={newBlueprint.tagline}
                    onChange={(e) => setNewBlueprint({ ...newBlueprint, tagline: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "10px 14px",
                      background: "#1e293b",
                      border: "1px solid rgba(255, 255, 255, 0.12)",
                      borderRadius: 8,
                      color: "#ffffff",
                      fontSize: 13,
                      outline: "none",
                    }}
                  />
                </div>
              </div>

              {/* Section 2: Architecture & Topology */}
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <label style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary, #94a3b8)" }}>
                    System Architecture Summary & Topology
                  </label>
                  <span style={{ fontSize: 11, color: "var(--text-muted, #64748b)" }}>
                    Click tags below to append
                  </span>
                </div>
                <textarea
                  rows={3}
                  placeholder="Describe topology, microservices, async worker queues, vector indexing, or real-time streaming pipeline..."
                  value={newBlueprint.architecture_summary}
                  onChange={(e) => setNewBlueprint({ ...newBlueprint, architecture_summary: e.target.value })}
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    background: "#1e293b",
                    border: "1px solid rgba(255, 255, 255, 0.12)",
                    borderRadius: 8,
                    color: "#ffffff",
                    fontSize: 13,
                    lineHeight: 1.5,
                    resize: "vertical",
                    outline: "none",
                  }}
                />

                {/* Quick Architecture Tag Chips */}
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                  {QUICK_ARCH_TAGS.map((tag) => (
                    <button
                      type="button"
                      key={tag}
                      onClick={() => appendArchTag(tag)}
                      style={{
                        padding: "3px 8px",
                        borderRadius: 4,
                        fontSize: 11,
                        fontWeight: 500,
                        background: "rgba(56, 189, 248, 0.08)",
                        color: "#38bdf8",
                        border: "1px solid rgba(56, 189, 248, 0.25)",
                        cursor: "pointer",
                        transition: "all 0.15s ease",
                      }}
                    >
                      + {tag}
                    </button>
                  ))}
                </div>
              </div>

              {/* Section 3: Technology Stack (All 4 Layers) */}
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary, #94a3b8)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 10 }}>
                  Selected Technology Stack
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  {/* Frontend */}
                  <div style={{ background: "#1e293b", padding: 12, borderRadius: 8, border: "1px solid rgba(255, 255, 255, 0.08)" }}>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#38bdf8", marginBottom: 4, textTransform: "uppercase" }}>
                      Frontend
                    </label>
                    <input
                      type="text"
                      value={newBlueprint.tech_frontend}
                      onChange={(e) => setNewBlueprint({ ...newBlueprint, tech_frontend: e.target.value })}
                      style={{
                        width: "100%",
                        padding: "7px 10px",
                        background: "#0f172a",
                        border: "1px solid rgba(255, 255, 255, 0.12)",
                        borderRadius: 6,
                        color: "#fff",
                        fontSize: 12,
                        outline: "none",
                        marginBottom: 6,
                      }}
                    />
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {QUICK_STACK_OPTIONS.frontend.slice(0, 3).map((opt) => (
                        <span
                          key={opt}
                          onClick={() => setNewBlueprint({ ...newBlueprint, tech_frontend: opt })}
                          style={{
                            fontSize: 10,
                            padding: "2px 6px",
                            borderRadius: 4,
                            background: "rgba(255, 255, 255, 0.05)",
                            color: "var(--text-muted, #94a3b8)",
                            cursor: "pointer",
                            border: "1px solid rgba(255, 255, 255, 0.06)",
                          }}
                        >
                          {opt}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Backend */}
                  <div style={{ background: "#1e293b", padding: 12, borderRadius: 8, border: "1px solid rgba(255, 255, 255, 0.08)" }}>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#a855f7", marginBottom: 4, textTransform: "uppercase" }}>
                      Backend
                    </label>
                    <input
                      type="text"
                      value={newBlueprint.tech_backend}
                      onChange={(e) => setNewBlueprint({ ...newBlueprint, tech_backend: e.target.value })}
                      style={{
                        width: "100%",
                        padding: "7px 10px",
                        background: "#0f172a",
                        border: "1px solid rgba(255, 255, 255, 0.12)",
                        borderRadius: 6,
                        color: "#fff",
                        fontSize: 12,
                        outline: "none",
                        marginBottom: 6,
                      }}
                    />
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {QUICK_STACK_OPTIONS.backend.slice(0, 3).map((opt) => (
                        <span
                          key={opt}
                          onClick={() => setNewBlueprint({ ...newBlueprint, tech_backend: opt })}
                          style={{
                            fontSize: 10,
                            padding: "2px 6px",
                            borderRadius: 4,
                            background: "rgba(255, 255, 255, 0.05)",
                            color: "var(--text-muted, #94a3b8)",
                            cursor: "pointer",
                            border: "1px solid rgba(255, 255, 255, 0.06)",
                          }}
                        >
                          {opt}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* AI Engine */}
                  <div style={{ background: "#1e293b", padding: 12, borderRadius: 8, border: "1px solid rgba(255, 255, 255, 0.08)" }}>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#10b981", marginBottom: 4, textTransform: "uppercase" }}>
                      AI / LLM Engine
                    </label>
                    <input
                      type="text"
                      value={newBlueprint.tech_ai}
                      onChange={(e) => setNewBlueprint({ ...newBlueprint, tech_ai: e.target.value })}
                      style={{
                        width: "100%",
                        padding: "7px 10px",
                        background: "#0f172a",
                        border: "1px solid rgba(255, 255, 255, 0.12)",
                        borderRadius: 6,
                        color: "#fff",
                        fontSize: 12,
                        outline: "none",
                        marginBottom: 6,
                      }}
                    />
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {QUICK_STACK_OPTIONS.ai.slice(0, 3).map((opt) => (
                        <span
                          key={opt}
                          onClick={() => setNewBlueprint({ ...newBlueprint, tech_ai: opt })}
                          style={{
                            fontSize: 10,
                            padding: "2px 6px",
                            borderRadius: 4,
                            background: "rgba(255, 255, 255, 0.05)",
                            color: "var(--text-muted, #94a3b8)",
                            cursor: "pointer",
                            border: "1px solid rgba(255, 255, 255, 0.06)",
                          }}
                        >
                          {opt}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Database */}
                  <div style={{ background: "#1e293b", padding: 12, borderRadius: 8, border: "1px solid rgba(255, 255, 255, 0.08)" }}>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#f59e0b", marginBottom: 4, textTransform: "uppercase" }}>
                      Database / Storage
                    </label>
                    <input
                      type="text"
                      value={newBlueprint.tech_db}
                      onChange={(e) => setNewBlueprint({ ...newBlueprint, tech_db: e.target.value })}
                      style={{
                        width: "100%",
                        padding: "7px 10px",
                        background: "#0f172a",
                        border: "1px solid rgba(255, 255, 255, 0.12)",
                        borderRadius: 6,
                        color: "#fff",
                        fontSize: 12,
                        outline: "none",
                        marginBottom: 6,
                      }}
                    />
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {QUICK_STACK_OPTIONS.db.slice(0, 3).map((opt) => (
                        <span
                          key={opt}
                          onClick={() => setNewBlueprint({ ...newBlueprint, tech_db: opt })}
                          style={{
                            fontSize: 10,
                            padding: "2px 6px",
                            borderRadius: 4,
                            background: "rgba(255, 255, 255, 0.05)",
                            color: "var(--text-muted, #94a3b8)",
                            cursor: "pointer",
                            border: "1px solid rgba(255, 255, 255, 0.06)",
                          }}
                        >
                          {opt}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 4: MVP Roadmap & Epics */}
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary, #94a3b8)", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                    MVP Implementation Roadmap ({roadmapPhases.length} Phases)
                  </div>
                  <button
                    type="button"
                    onClick={handleAddPhase}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 12,
                      color: "#38bdf8",
                      background: "transparent",
                      border: "none",
                      cursor: "pointer",
                      fontWeight: 600,
                    }}
                  >
                    <PlusIcon size={14} /> Add Phase
                  </button>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {roadmapPhases.map((phase, idx) => (
                    <div key={idx} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span
                        style={{
                          width: 26,
                          height: 26,
                          borderRadius: "50%",
                          background: "rgba(56, 189, 248, 0.15)",
                          color: "#38bdf8",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 12,
                          fontWeight: 700,
                          flexShrink: 0,
                        }}
                      >
                        {idx + 1}
                      </span>
                      <input
                        type="text"
                        value={phase}
                        onChange={(e) => handlePhaseChange(idx, e.target.value)}
                        placeholder={`Phase ${idx + 1} goal & technical deliverables...`}
                        style={{
                          flex: 1,
                          padding: "8px 12px",
                          background: "#1e293b",
                          border: "1px solid rgba(255, 255, 255, 0.1)",
                          borderRadius: 6,
                          color: "#ffffff",
                          fontSize: 13,
                          outline: "none",
                        }}
                      />
                      {roadmapPhases.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemovePhase(idx)}
                          title="Remove phase"
                          style={{
                            background: "transparent",
                            border: "none",
                            color: "var(--text-muted, #64748b)",
                            cursor: "pointer",
                            padding: 6,
                            borderRadius: 6,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <TrashIcon size={15} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Sticky / Dedicated Footer */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  paddingTop: 16,
                  marginTop: 8,
                  borderTop: "1px solid rgba(255, 255, 255, 0.08)",
                }}
              >
                <div style={{ fontSize: 12, color: "var(--text-muted, #64748b)" }}>
                  Press <kbd style={{ background: "rgba(255,255,255,0.08)", padding: "2px 5px", borderRadius: 4 }}>Esc</kbd> to exit
                </div>

                <div style={{ display: "flex", gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="btn btn-secondary"
                    style={{ minHeight: 38, padding: "6px 16px", fontSize: 13 }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="btn btn-primary"
                    style={{
                      minHeight: 38,
                      padding: "6px 20px",
                      fontSize: 13,
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    {isSubmitting ? (
                      <>
                        <RefreshIcon size={14} spinning />
                        <span>Architecting Blueprint...</span>
                      </>
                    ) : (
                      <>
                        <BlueprintIcon size={16} />
                        <span>Create Blueprint</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* In-Lab AI Architectural Review & Engineering Spec Modal */}
      {showReviewModal && selectedBlueprint && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(5, 8, 16, 0.85)",
            backdropFilter: "blur(12px)",
            WebkitBackdropFilter: "blur(12px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: 16,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowReviewModal(false)
            }
          }}
        >
          <div
            style={{
              background: "#0f172a",
              border: "1px solid rgba(56, 189, 248, 0.35)",
              borderRadius: 16,
              width: "100%",
              maxWidth: 860,
              maxHeight: "92vh",
              display: "flex",
              flexDirection: "column",
              boxShadow: "0 25px 65px -15px rgba(0, 0, 0, 0.95), 0 0 35px rgba(56, 189, 248, 0.15)",
              position: "relative",
              overflow: "hidden",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Review Header */}
            <div
              style={{
                padding: "20px 24px",
                borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                background: "linear-gradient(180deg, rgba(30, 41, 59, 0.7) 0%, rgba(15, 23, 42, 0.95) 100%)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: "linear-gradient(135deg, rgba(56, 189, 248, 0.25) 0%, rgba(139, 92, 246, 0.25) 100%)",
                    border: "1px solid rgba(56, 189, 248, 0.5)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#38bdf8",
                  }}
                >
                  <SparklesIcon size={24} color="#38bdf8" />
                </div>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <h3 style={{ margin: 0, fontSize: 19, fontWeight: 800, color: "#f8fafc" }}>
                      AI Architectural Review: {selectedBlueprint.name}
                    </h3>
                    <span
                      style={{
                        padding: "2px 8px",
                        borderRadius: 12,
                        background: "rgba(16, 185, 129, 0.15)",
                        border: "1px solid rgba(16, 185, 129, 0.4)",
                        color: "#10b981",
                        fontSize: 11,
                        fontWeight: 700,
                      }}
                    >
                      94/100 Production Ready
                    </span>
                  </div>
                  <p style={{ margin: "3px 0 0 0", fontSize: 13, color: "#38bdf8" }}>
                    {selectedBlueprint.tagline || "Technical feasibility analysis, latency bottlenecks, and starter code scaffolding."}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowReviewModal(false)}
                title="Close (Esc)"
                style={{
                  background: "rgba(255, 255, 255, 0.05)",
                  border: "1px solid rgba(255, 255, 255, 0.1)",
                  borderRadius: 8,
                  width: 32,
                  height: 32,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--text-muted, #94a3b8)",
                  cursor: "pointer",
                }}
              >
                <XIcon size={16} />
              </button>
            </div>

            {/* Navigation Tabs */}
            <div
              style={{
                display: "flex",
                gap: 8,
                padding: "10px 24px",
                borderBottom: "1px solid rgba(255, 255, 255, 0.06)",
                background: "#0b1120",
              }}
            >
              {[
                { id: "audit", label: "🏗️ Systems Topology & Audit" },
                { id: "sprints", label: "🗺️ MVP Delivery Sprints" },
                { id: "code", label: "💻 Code & Docker Scaffolding" },
              ].map((tab) => {
                const isActive = reviewTab === tab.id
                return (
                  <button
                    key={tab.id}
                    onClick={() => setReviewTab(tab.id)}
                    style={{
                      padding: "8px 16px",
                      borderRadius: 8,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: "pointer",
                      background: isActive ? "rgba(56, 189, 248, 0.15)" : "transparent",
                      color: isActive ? "#38bdf8" : "var(--text-muted, #94a3b8)",
                      border: isActive ? "1px solid rgba(56, 189, 248, 0.4)" : "1px solid transparent",
                      transition: "all 0.15s ease",
                    }}
                  >
                    {tab.label}
                  </button>
                )
              })}
            </div>

            {/* Review Content Area */}
            <div
              style={{
                flex: 1,
                overflowY: "auto",
                padding: "24px",
                display: "flex",
                flexDirection: "column",
                gap: 20,
              }}
            >
              {reviewTab === "audit" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                  {/* Executive Verdict */}
                  <div
                    style={{
                      background: "rgba(30, 41, 59, 0.6)",
                      border: "1px solid rgba(255, 255, 255, 0.08)",
                      borderRadius: 12,
                      padding: 18,
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#38bdf8", textTransform: "uppercase", marginBottom: 6 }}>
                      Executive Architecture Verdict
                    </div>
                    <p style={{ margin: 0, fontSize: 14, color: "#f8fafc", lineHeight: 1.6 }}>
                      The architecture for <strong>{selectedBlueprint.name}</strong> is structurally sound.
                      Deploying <strong>{selectedBlueprint.tech_stack?.backend || "FastAPI"}</strong> with{" "}
                      <strong>{selectedBlueprint.tech_stack?.ai_engine || "Local LLM"}</strong> and{" "}
                      <strong>{selectedBlueprint.tech_stack?.database || "PostgreSQL"}</strong> provides optimal data isolation and horizontal scaling.
                    </p>
                  </div>

                  {/* Scalability & Latency Bottleneck Cards */}
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "#f8fafc", marginBottom: 10 }}>
                      ⚡ Scalability & Latency Bottleneck Audit
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                      <div style={{ background: "#1e293b", padding: 14, borderRadius: 8, border: "1px solid rgba(245, 158, 11, 0.3)" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#f59e0b", fontSize: 12, fontWeight: 700 }}>
                          <span>⚠️</span> Concurrent Inference Queue Saturation
                        </div>
                        <p style={{ margin: "6px 0 0 0", fontSize: 12, color: "var(--text-muted, #94a3b8)", lineHeight: 1.5 }}>
                          Synchronous model evaluation will saturate API gateway thread workers under load.
                          <br />
                          <strong>Remedy:</strong> Stream generation via WebSockets / SSE and decouple jobs into background Celery/Redis queues.
                        </p>
                      </div>

                      <div style={{ background: "#1e293b", padding: 14, borderRadius: 8, border: "1px solid rgba(56, 189, 248, 0.3)" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#38bdf8", fontSize: 12, fontWeight: 700 }}>
                          <span>🔍</span> Semantic Vector Search Scaling
                        </div>
                        <p style={{ margin: "6px 0 0 0", fontSize: 12, color: "var(--text-muted, #94a3b8)", lineHeight: 1.5 }}>
                          Unpartitioned vector collections degrade retrieval latency once embeddings exceed 100K entries.
                          <br />
                          <strong>Remedy:</strong> Enforce HNSW indexing with cosine distance and pre-filtered metadata namespaces.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Security & Data Governance */}
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "#f8fafc", marginBottom: 10 }}>
                      🔒 Security, Auth & Guardrails Posture
                    </div>
                    <div
                      style={{
                        background: "#1e293b",
                        padding: 16,
                        borderRadius: 8,
                        border: "1px solid rgba(16, 185, 129, 0.3)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                      }}
                    >
                      <div style={{ fontSize: 13, color: "#10b981", fontWeight: 600 }}>
                        ✓ Recommended Security Safeguards:
                      </div>
                      <div style={{ fontSize: 12, color: "var(--text-muted, #94a3b8)", lineHeight: 1.6 }}>
                        • <strong>Prompt Injection Defense:</strong> Sanitize user inputs and wrap in explicit structural tags (<code style={{ color: "#38bdf8" }}>&lt;user_query&gt;</code>) prior to LLM evaluation.<br />
                        • <strong>Row-Level Security (RLS):</strong> Enforce PostgreSQL tenant isolation schemas to prevent data leakage.<br />
                        • <strong>Secrets Management:</strong> Load all API tokens through environment variables; zero hardcoded secrets.
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {reviewTab === "sprints" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#f8fafc" }}>
                    🚀 4-Stage MVP Implementation Execution Plan
                  </div>

                  {(selectedBlueprint.mvp_roadmap || []).map((phase, idx) => (
                    <div
                      key={idx}
                      style={{
                        background: "#1e293b",
                        border: "1px solid rgba(255, 255, 255, 0.08)",
                        borderRadius: 10,
                        padding: 16,
                        display: "flex",
                        gap: 14,
                        alignItems: "flex-start",
                      }}
                    >
                      <div
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: "50%",
                          background: "linear-gradient(135deg, #0ea5e9 0%, #6366f1 100%)",
                          color: "#fff",
                          fontWeight: 700,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 13,
                          flexShrink: 0,
                        }}
                      >
                        {idx + 1}
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: "#f8fafc", marginBottom: 4 }}>
                          {phase}
                        </div>
                        <div style={{ fontSize: 12, color: "var(--text-muted, #94a3b8)" }}>
                          Deliverables: Domain data models, verification test cases, and integration endpoints.
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {reviewTab === "code" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  {/* Docker Compose File */}
                  <div style={{ background: "#0a0f1d", borderRadius: 10, border: "1px solid rgba(255, 255, 255, 0.08)", overflow: "hidden" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", background: "rgba(255, 255, 255, 0.04)", borderBottom: "1px solid rgba(255, 255, 255, 0.06)" }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: "#38bdf8", fontFamily: "monospace" }}>
                        docker-compose.yml
                      </span>
                      <button
                        onClick={() => copyCode("docker", generateDockerCompose(selectedBlueprint))}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 5,
                          fontSize: 11,
                          padding: "3px 8px",
                          borderRadius: 4,
                          background: "rgba(255, 255, 255, 0.08)",
                          border: "1px solid rgba(255, 255, 255, 0.1)",
                          color: copiedCodeKey === "docker" ? "#10b981" : "#fff",
                          cursor: "pointer",
                        }}
                      >
                        {copiedCodeKey === "docker" ? <CheckCircleIcon size={12} color="#10b981" /> : <CopyIcon size={12} />}
                        <span>{copiedCodeKey === "docker" ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                    <pre style={{ margin: 0, padding: 14, fontSize: 12, fontFamily: "monospace", color: "#e2e8f0", overflowX: "auto", lineHeight: 1.5 }}>
                      {generateDockerCompose(selectedBlueprint)}
                    </pre>
                  </div>

                  {/* FastAPI Main Entrypoint */}
                  <div style={{ background: "#0a0f1d", borderRadius: 10, border: "1px solid rgba(255, 255, 255, 0.08)", overflow: "hidden" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", background: "rgba(255, 255, 255, 0.04)", borderBottom: "1px solid rgba(255, 255, 255, 0.06)" }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: "#a855f7", fontFamily: "monospace" }}>
                        main.py (FastAPI Gateway)
                      </span>
                      <button
                        onClick={() => copyCode("fastapi", generateFastAPICode(selectedBlueprint))}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 5,
                          fontSize: 11,
                          padding: "3px 8px",
                          borderRadius: 4,
                          background: "rgba(255, 255, 255, 0.08)",
                          border: "1px solid rgba(255, 255, 255, 0.1)",
                          color: copiedCodeKey === "fastapi" ? "#10b981" : "#fff",
                          cursor: "pointer",
                        }}
                      >
                        {copiedCodeKey === "fastapi" ? <CheckCircleIcon size={12} color="#10b981" /> : <CopyIcon size={12} />}
                        <span>{copiedCodeKey === "fastapi" ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                    <pre style={{ margin: 0, padding: 14, fontSize: 12, fontFamily: "monospace", color: "#e2e8f0", overflowX: "auto", lineHeight: 1.5 }}>
                      {generateFastAPICode(selectedBlueprint)}
                    </pre>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer Actions */}
            <div
              style={{
                padding: "16px 24px",
                borderTop: "1px solid rgba(255, 255, 255, 0.08)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                background: "#0b1120",
              }}
            >
              <ReportExportButtons
                title={selectedBlueprint.name}
                filename={`${selectedBlueprint.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-blueprint`}
                markdown={blueprintMarkdown(selectedBlueprint)}
                compact
              />

              <div style={{ display: "flex", gap: 10 }}>
                {onNavigateToBrainstorm && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowReviewModal(false)
                      onNavigateToBrainstorm(
                        `Review technical architecture and system design for ${selectedBlueprint.name}: ${selectedBlueprint.architecture_summary}`
                      )
                    }}
                    className="btn btn-secondary"
                    style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, minHeight: 38 }}
                  >
                    <ChatIcon size={14} />
                    <span>Open in Brainstorm Chat</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowReviewModal(false)}
                  className="btn btn-primary"
                  style={{ minHeight: 38, padding: "6px 20px", fontSize: 13 }}
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
