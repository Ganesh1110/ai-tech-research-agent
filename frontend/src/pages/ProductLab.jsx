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
} from "../components/common/Icons"
import {
  getProductBlueprints,
  createProductBlueprint,
} from "../services/api"

const ARCHITECTURE_PRESETS = [
  {
    id: "ai-agent",
    label: "Autonomous AI Agent",
    icon: "🤖",
    tech_frontend: "React + Vite + TailwindCSS",
    tech_backend: "FastAPI + Pydantic v2 + Celery",
    tech_ai: "Ollama (qwen2.5:14b) + LangGraph",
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
    "Ollama (qwen2.5:14b)",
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
  const [blueprints, setBlueprints] = useState([])
  const [isLoading, setIsLoading] = useState(false)
  const [selectedBlueprint, setSelectedBlueprint] = useState(null)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [nameError, setNameError] = useState(false)
  const [activePresetId, setActivePresetId] = useState(null)

  const [newBlueprint, setNewBlueprint] = useState({
    name: "",
    tagline: "",
    architecture_summary: "",
    tech_frontend: "React + Vite + Tailwind",
    tech_backend: "FastAPI + Pydantic v2",
    tech_ai: "Ollama (qwen2.5:14b)",
    tech_db: "PostgreSQL + pgvector",
  })

  const [roadmapPhases, setRoadmapPhases] = useState([
    "Phase 1: Database schema, models & migrations",
    "Phase 2: FastAPI ingestion & orchestration endpoints",
    "Phase 3: Real-time React dashboard UI with streaming output",
    "Phase 4: Docker Compose deployment & automated test suite",
  ])

  // Close modal on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && showCreateModal) {
        setShowCreateModal(false)
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [showCreateModal])

  const loadBlueprints = useCallback(async () => {
    setIsLoading(true)
    try {
      const res = await getProductBlueprints(30)
      if (res && res.blueprints) {
        setBlueprints(res.blueprints)
        if (res.blueprints.length > 0 && !selectedBlueprint) {
          setSelectedBlueprint(res.blueprints[0])
        }
      }
    } catch (err) {
      console.error("Failed to load blueprints:", err)
    } finally {
      setIsLoading(false)
    }
  }, [selectedBlueprint])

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
        tech_ai: "Ollama (qwen2.5:14b)",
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
    } catch (err) {
      alert(`Failed to create blueprint: ${err.message}`)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 16 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              style={{
                display: "inline-flex",
                padding: 8,
                borderRadius: 10,
                background: "rgba(56, 189, 248, 0.15)",
                color: "#38bdf8",
              }}
            >
              <BlueprintIcon size={22} />
            </span>
            <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0, color: "var(--text-primary)" }}>
              AI Product Architect & Builder
            </h1>
          </div>
          <p style={{ margin: "6px 0 0 0", color: "var(--text-secondary)", fontSize: 14 }}>
            Transforming validated startup opportunities into technical blueprints, system architectures, and MVP epics.
          </p>
        </div>

        <div style={{ display: "flex", gap: 12 }}>
          <button
            onClick={() => {
              setNameError(false)
              setShowCreateModal(true)
            }}
            className="btn btn-primary"
            style={{ display: "flex", alignItems: "center", gap: 8 }}
          >
            <PlusIcon size={16} />
            New Architecture Blueprint
          </button>
        </div>
      </div>

      {/* Main Two-Column Layout */}
      <div style={{ display: "grid", gridTemplateColumns: "360px 1fr", gap: 24, alignItems: "start" }}>
        {/* Left: Blueprints List */}
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase" }}>
            Active Blueprints ({blueprints.length})
          </div>

          {isLoading ? (
            <div style={{ color: "var(--text-secondary)", fontSize: 13, padding: 20 }}>
              Loading blueprints...
            </div>
          ) : blueprints.length === 0 ? (
            <div
              className="card"
              style={{
                padding: 28,
                textAlign: "center",
                background: "var(--surface-card, #1e293b)",
                border: "1px dashed var(--border-subtle, #334155)",
                borderRadius: 12,
              }}
            >
              <div style={{ color: "var(--text-secondary)", fontSize: 13, marginBottom: 14 }}>
                No product blueprints yet. Convert an opportunity from Startup Studio or architect one from scratch.
              </div>
              <button
                onClick={() => setShowCreateModal(true)}
                className="btn btn-primary"
                style={{ fontSize: 12, padding: "6px 14px" }}
              >
                + Create Blueprint
              </button>
            </div>
          ) : (
            blueprints.map((bp) => {
              const isSelected = selectedBlueprint?.id === bp.id
              return (
                <div
                  key={bp.id}
                  onClick={() => setSelectedBlueprint(bp)}
                  className="card"
                  style={{
                    padding: 16,
                    cursor: "pointer",
                    border: isSelected ? "1px solid #38bdf8" : "1px solid var(--border-subtle, #334155)",
                    background: isSelected ? "rgba(56, 189, 248, 0.08)" : "var(--surface-card, #1e293b)",
                    transition: "all 0.2s",
                    boxShadow: isSelected ? "0 4px 16px rgba(56, 189, 248, 0.15)" : undefined,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        padding: "2px 8px",
                        borderRadius: 4,
                        background: "rgba(56, 189, 248, 0.15)",
                        color: "#38bdf8",
                        textTransform: "uppercase",
                      }}
                    >
                      {bp.status || "draft"}
                    </span>
                    <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                      {bp.created_at ? new Date(bp.created_at).toLocaleDateString() : ""}
                    </span>
                  </div>
                  <h4 style={{ margin: "8px 0 4px 0", fontSize: 15, fontWeight: 700, color: "var(--text-primary)" }}>
                    {bp.name}
                  </h4>
                  {bp.tagline && (
                    <p style={{ margin: 0, fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.4 }}>
                      {bp.tagline}
                    </p>
                  )}
                </div>
              )
            })
          )}
        </div>

        {/* Right: Selected Blueprint Detail View */}
        <div>
          {selectedBlueprint ? (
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

                <button
                  onClick={() =>
                    onNavigateToBrainstorm &&
                    onNavigateToBrainstorm(
                      `Review technical architecture and system design for ${selectedBlueprint.name}: ${selectedBlueprint.architecture_summary}`
                    )
                  }
                  className="btn btn-secondary"
                  style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}
                >
                  <ChatIcon size={14} />
                  Architectural Review
                </button>
              </div>

              {/* Architecture Overview */}
              <div style={{ background: "var(--bg-secondary, #0f172a)", padding: 16, borderRadius: 8, border: "1px solid var(--border-subtle, #334155)" }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", marginBottom: 6 }}>
                  System Architecture Summary
                </div>
                <div style={{ fontSize: 14, color: "var(--text-primary)", lineHeight: 1.6 }}>
                  {selectedBlueprint.architecture_summary || "No architectural description provided."}
                </div>
              </div>

              {/* Tech Stack Matrix */}
              <div>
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
              <div>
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
            <div
              className="card"
              style={{
                padding: 48,
                textAlign: "center",
                color: "var(--text-secondary)",
                background: "var(--surface-card, #1e293b)",
                border: "1px dashed var(--border-subtle, #334155)",
              }}
            >
              Select a blueprint from the left or create a new one to inspect architecture details.
            </div>
          )}
        </div>
      </div>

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
                onMouseEnter={(e) => {
                  e.currentTarget.style.color = "#ffffff"
                  e.currentTarget.style.background = "rgba(239, 68, 68, 0.2)"
                  e.currentTarget.style.borderColor = "rgba(239, 68, 68, 0.4)"
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.color = "#94a3b8"
                  e.currentTarget.style.background = "rgba(255, 255, 255, 0.05)"
                  e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.1)"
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
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = "rgba(56, 189, 248, 0.2)"
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = "rgba(56, 189, 248, 0.08)"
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
                          onMouseEnter={(e) => (e.currentTarget.style.color = "#ef4444")}
                          onMouseLeave={(e) => (e.currentTarget.style.color = "#64748b")}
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
    </div>
  )
}
