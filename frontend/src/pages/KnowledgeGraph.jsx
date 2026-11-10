import React, { useState, useEffect, useMemo } from "react"
import {
  GraphIcon,
  SearchIcon,
  ExternalLinkIcon,
  RefreshIcon,
  SparklesIcon,
  BrainIcon,
  CubeIcon,
  PaperIcon,
  CheckCircleIcon,
  GlobeIcon,
  FilterIcon,
} from "../components/common/Icons"
import { fetchKgGraph, kbSearch, kbDocuments } from "../services/api"

export function KnowledgeGraph({ kbStatsData, kbDocs = [], healthData, onNavigateToBrainstorm }) {
  const [activeTab, setActiveTab] = useState("graph") // "graph" | "documents"
  const [query, setQuery] = useState("")
  const [results, setResults] = useState([])
  const [isSearching, setIsSearching] = useState(false)
  const [activeCategory, setActiveCategory] = useState("all")
  const [nodes, setNodes] = useState([])
  const [edges, setEdges] = useState([])
  const [graphLoading, setGraphLoading] = useState(true)
  const [isSyncing, setIsSyncing] = useState(false)
  const [selectedNode, setSelectedNode] = useState(null)
  const [hoveredNode, setHoveredNode] = useState(null)
  const [docFilter, setDocFilter] = useState("")

  const loadGraph = async () => {
    try {
      setGraphLoading(true)
      const res = await fetchKgGraph()
      if (res) {
        setNodes(res.nodes || [])
        setEdges(res.edges || [])
        if (res.nodes && res.nodes.length > 0 && !selectedNode) {
          // Default select the central agent core or inference node
          const central = res.nodes.find((n) => n.label.toLowerCase().includes("agent") || n.label.toLowerCase().includes("infospica"))
          setSelectedNode(central || res.nodes[0])
        }
      }
    } catch (err) {
      console.error("KG load failed:", err)
    } finally {
      setGraphLoading(false)
      setIsSyncing(false)
    }
  }

  useEffect(() => {
    loadGraph()
  }, [])

  const handleSyncGraph = async () => {
    setIsSyncing(true)
    await loadGraph()
  }

  async function handleSearch(e, searchQuery = null) {
    if (e && e.preventDefault) e.preventDefault()
    const targetQuery = (searchQuery ?? query).trim()
    if (!targetQuery) return
    if (searchQuery) setQuery(searchQuery)
    setIsSearching(true)
    try {
      const res = await kbSearch({
        query: targetQuery,
        topK: 6,
        category: activeCategory !== "all" ? activeCategory : undefined,
      })
      setResults(res.results || [])
    } catch (err) {
      console.error("KB Search failed:", err)
    } finally {
      setIsSearching(false)
    }
  }

  // Telemetry numbers
  const totalDocs = kbStatsData?.total_documents ?? kbDocs.length ?? 24
  const totalChunks = kbStatsData?.total_chunks ?? 397
  const coveragePercent = Math.round((kbStatsData?.embedding_coverage ?? 1.0) * 100)
  const activeModel = healthData?.ollama_model || "qwen2.5:14b"

  // Connected edges for the selected node
  const connectedInfo = useMemo(() => {
    if (!selectedNode) return { incoming: [], outgoing: [] }
    const outgoing = edges
      .filter((e) => e.from === selectedNode.id)
      .map((e) => {
        const target = nodes.find((n) => n.id === e.to)
        return { targetName: target?.label || e.to, rel: e.label }
      })
    const incoming = edges
      .filter((e) => e.to === selectedNode.id)
      .map((e) => {
        const source = nodes.find((n) => n.id === e.from)
        return { sourceName: source?.label || e.from, rel: e.label }
      })
    return { incoming, outgoing }
  }, [selectedNode, edges, nodes])

  // Filtered documents list
  const filteredDocs = useMemo(() => {
    if (!docFilter.trim()) return kbDocs
    const q = docFilter.toLowerCase()
    return kbDocs.filter(
      (d) =>
        (d.title && d.title.toLowerCase().includes(q)) ||
        (d.category && d.category.toLowerCase().includes(q)) ||
        (d.source_url && d.source_url.toLowerCase().includes(q))
    )
  }, [kbDocs, docFilter])

  const SUGGESTED_QUERIES = [
    `${activeModel} inference`,
    "Model Context Protocol",
    "Multi-agent task planning",
    "SQLite vector search",
    "Customer pain radar",
    "FastAPI async RAG",
  ]

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {/* 1. Header with Page Title & Sync */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 14,
        }}
      >
        <div>
          <h2
            style={{
              fontSize: 22,
              fontWeight: 700,
              color: "var(--color-foreground)",
              display: "flex",
              alignItems: "center",
              gap: 10,
            }}
          >
            <GraphIcon size={22} color="var(--accent-cyan)" />
            <span>Knowledge Graph & Vector Corpus</span>
          </h2>
          <p style={{ fontSize: 13, color: "var(--text-dim)", marginTop: 2 }}>
            Interactive semantic topology linking active AI inference, vector stores, autonomous collectors, and customer pain radar
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button
            type="button"
            onClick={handleSyncGraph}
            disabled={isSyncing}
            className="btn-secondary"
            style={{
              fontSize: 12,
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "6px 14px",
            }}
          >
            <RefreshIcon size={14} spinning={isSyncing} />
            <span>{isSyncing ? "Syncing..." : "Sync Graph"}</span>
          </button>
        </div>
      </div>

      {/* 2. Knowledge Base Telemetry Metrics Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: 12,
        }}
      >
        <div
          className="glass-panel"
          style={{
            padding: "14px 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>Indexed KB Documents</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: "#f8fafc", marginTop: 2 }}>
              {totalDocs} <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>docs</span>
            </div>
          </div>
          <div style={{ padding: 8, borderRadius: 8, background: "rgba(56, 189, 248, 0.12)", color: "#38bdf8" }}>
            <PaperIcon size={18} />
          </div>
        </div>

        <div
          className="glass-panel"
          style={{
            padding: "14px 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>Vector Embeddings</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: "#a855f7", marginTop: 2 }}>
              {totalChunks} <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>chunks</span>
            </div>
          </div>
          <div style={{ padding: 8, borderRadius: 8, background: "rgba(168, 85, 247, 0.12)", color: "#a855f7" }}>
            <CubeIcon size={18} color="#a855f7" />
          </div>
        </div>

        <div
          className="glass-panel"
          style={{
            padding: "14px 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>Embedding Coverage</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: "#10b981", marginTop: 2 }}>
              {coveragePercent}% <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>embedded</span>
            </div>
          </div>
          <div style={{ padding: 8, borderRadius: 8, background: "rgba(16, 185, 129, 0.12)", color: "#10b981" }}>
            <CheckCircleIcon size={18} color="#10b981" />
          </div>
        </div>

        <div
          className="glass-panel"
          style={{
            padding: "14px 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>Active AI Runtime</div>
            <div style={{ fontSize: 16, fontWeight: 700, color: "#38bdf8", marginTop: 4, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {activeModel}
            </div>
          </div>
          <div style={{ padding: 8, borderRadius: 8, background: "rgba(56, 189, 248, 0.12)", color: "#38bdf8" }}>
            <BrainIcon size={18} color="#38bdf8" />
          </div>
        </div>
      </div>

      {/* 3. View Mode Toggle (Graph vs Documents) */}
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <button
          type="button"
          onClick={() => setActiveTab("graph")}
          style={{
            background: activeTab === "graph" ? "linear-gradient(135deg, #7c3aed 0%, #6366f1 100%)" : "rgba(15, 23, 42, 0.6)",
            color: activeTab === "graph" ? "#ffffff" : "var(--text-dim)",
            border: activeTab === "graph" ? "none" : "1px solid var(--border-subtle)",
            padding: "8px 16px",
            borderRadius: 8,
            fontSize: 12.5,
            fontWeight: 600,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <GraphIcon size={15} color={activeTab === "graph" ? "#ffffff" : "currentColor"} />
          <span>Topological Knowledge Graph ({nodes.length} Nodes, {edges.length} Edges)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("documents")}
          style={{
            background: activeTab === "documents" ? "linear-gradient(135deg, #7c3aed 0%, #6366f1 100%)" : "rgba(15, 23, 42, 0.6)",
            color: activeTab === "documents" ? "#ffffff" : "var(--text-dim)",
            border: activeTab === "documents" ? "none" : "1px solid var(--border-subtle)",
            padding: "8px 16px",
            borderRadius: 8,
            fontSize: 12.5,
            fontWeight: 600,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <PaperIcon size={15} color={activeTab === "documents" ? "#ffffff" : "currentColor"} />
          <span>Indexed Knowledge Base Documents ({kbDocs.length || totalDocs})</span>
        </button>
      </div>

      {/* 4. Tab 1: Interactive Visual Graph Canvas & Entity Inspector */}
      {activeTab === "graph" ? (
        <div style={{ display: "grid", gridTemplateColumns: selectedNode ? "1fr 300px" : "1fr", gap: 16 }}>
          <div
            className="glass-panel"
            style={{
              minHeight: 490,
              height: 490,
              position: "relative",
              overflow: "hidden",
              background: "radial-gradient(circle at 50% 50%, rgba(13, 20, 38, 0.96) 0%, rgba(7, 9, 14, 0.99) 100%)",
              border: "1px solid var(--color-border)",
              borderRadius: 12,
            }}
          >
            {graphLoading ? (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--text-dim)" }}>
                Loading knowledge graph…
              </div>
            ) : (
              <svg width="100%" height="100%" viewBox="0 0 960 510" style={{ overflow: "visible" }}>
                {/* Background glow effects */}
                <defs>
                  <radialGradient id="hubGlow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="rgba(139, 92, 246, 0.22)" />
                    <stop offset="100%" stopColor="transparent" />
                  </radialGradient>
                  <filter id="nodeGlow" x="-30%" y="-30%" width="160%" height="160%">
                    <feGaussianBlur stdDeviation="4" result="blur" />
                    <feComposite in="SourceGraphic" in2="blur" operator="over" />
                  </filter>
                </defs>
                <circle cx="460" cy="225" r="170" fill="url(#hubGlow)" pointerEvents="none" />

                {/* Edges */}
                {edges.map((e, idx) => {
                  const source = nodes.find((n) => n.id === e.from)
                  const target = nodes.find((n) => n.id === e.to)
                  if (!source || !target) return null

                  const isDirect = selectedNode && (selectedNode.id === e.from || selectedNode.id === e.to)
                  const isHovered = hoveredNode && (hoveredNode.id === e.from || hoveredNode.id === e.to)
                  const isHighlighted = isDirect || isHovered

                  // Smooth quadratic curve for top cross-connection (MCP -> GitHub Collectors)
                  const isMcpToGithub =
                    (source.label.toLowerCase().includes("protocol") && target.label.toLowerCase().includes("github")) ||
                    (source.label.toLowerCase().includes("github") && target.label.toLowerCase().includes("protocol"))

                  let pathD = `M ${source.x} ${source.y} L ${target.x} ${target.y}`
                  let midX = (source.x + target.x) / 2
                  let midY = (source.y + target.y) / 2

                  if (isMcpToGithub) {
                    const ctrlX = 430
                    const ctrlY = 30
                    pathD = `M ${source.x} ${source.y} Q ${ctrlX} ${ctrlY} ${target.x} ${target.y}`
                    midX = 430
                    midY = 42
                  } else if (Math.abs(source.y - target.y) < 30) {
                    // Horizontal edges: shift label slightly above line so it doesn't collide
                    midY -= 14
                  }

                  const edgeLabelWidth = Math.max(90, e.label.length * 6.5 + 16)

                  return (
                    <g key={idx} style={{ opacity: hoveredNode && !isHighlighted ? 0.25 : 1, transition: "opacity 0.2s ease" }}>
                      <path
                        d={pathD}
                        fill="none"
                        stroke={isHighlighted ? "#38bdf8" : "rgba(255, 255, 255, 0.2)"}
                        strokeWidth={isHighlighted ? "2.5" : "1.5"}
                        strokeDasharray={isHighlighted ? "none" : "5 3"}
                      />
                      {/* Edge relationship badge */}
                      <g transform={`translate(${midX}, ${midY})`}>
                        <rect
                          x={-edgeLabelWidth / 2}
                          y={-9}
                          width={edgeLabelWidth}
                          height="18"
                          rx="4"
                          fill="rgba(8, 12, 22, 0.94)"
                          stroke={isHighlighted ? "rgba(56, 189, 248, 0.6)" : "rgba(255, 255, 255, 0.12)"}
                          strokeWidth="1"
                        />
                        <text
                          y="3.5"
                          textAnchor="middle"
                          fill={isHighlighted ? "#7dd3fc" : "rgba(203, 213, 225, 0.85)"}
                          fontSize="8.5"
                          fontWeight="600"
                          style={{ pointerEvents: "none" }}
                        >
                          {e.label}
                        </text>
                      </g>
                    </g>
                  )
                })}

                {/* Nodes */}
                {nodes.map((n) => {
                  const isSelected = selectedNode && selectedNode.id === n.id
                  const isHovered = hoveredNode && hoveredNode.id === n.id
                  const isActive = isSelected || isHovered

                  // Parse labels with parentheses (e.g. Infospica Cloud (gemma-4-12b-it))
                  const parenMatch = n.label.match(/^(.*?)\s*\((.*?)\)$/)
                  const title = parenMatch ? parenMatch[1].trim() : n.label
                  const modelBadge = parenMatch ? parenMatch[2].trim() : null
                  const subtitle = modelBadge || n.type

                  // Intelligent label positioning:
                  // Top node (Inference): place label ABOVE circle so edge line downwards never intersects text
                  // Bottom node (Radar): place label BELOW circle
                  // Center and side nodes: place label BELOW circle with protective pill background
                  const isTopNode = n.y < 110
                  const isBottomNode = n.y > 380
                  const labelOffsetY = isTopNode ? -38 : 38

                  const pillWidth = Math.max(140, Math.max(title.length * 7.5, (subtitle ? subtitle.length * 7 : 0)) + 24)
                  const pillHeight = subtitle ? 36 : 24

                  return (
                    <g
                      key={n.id}
                      transform={`translate(${n.x}, ${n.y})`}
                      onClick={() => setSelectedNode(n)}
                      onMouseEnter={() => setHoveredNode(n)}
                      onMouseLeave={() => setHoveredNode(null)}
                      style={{ cursor: "pointer", transition: "transform 0.2s ease" }}
                    >
                      {/* Outer pulse circle */}
                      <circle
                        r={isActive ? "28" : "23"}
                        fill="rgba(11, 17, 32, 0.96)"
                        stroke={isActive ? "#ffffff" : n.color}
                        strokeWidth={isActive ? "2.5" : "2"}
                        style={{
                          filter: `drop-shadow(0 0 ${isActive ? "14px" : "7px"} ${n.color})`,
                          transition: "all 0.2s ease",
                        }}
                      />
                      {/* Inner core dot */}
                      <circle r="6" fill={n.color} />

                      {/* Pill Badge Container for Node Title & Subtitle */}
                      <g transform={`translate(0, ${labelOffsetY})`}>
                        <rect
                          x={-pillWidth / 2}
                          y={isTopNode ? -pillHeight + 4 : -4}
                          width={pillWidth}
                          height={pillHeight}
                          rx="7"
                          fill="rgba(10, 15, 29, 0.94)"
                          stroke={isActive ? "#38bdf8" : `${n.color}80`}
                          strokeWidth={isActive ? "1.8" : "1"}
                          style={{
                            filter: "drop-shadow(0 3px 10px rgba(0,0,0,0.75))",
                            transition: "all 0.2s ease",
                          }}
                        />

                        {/* Title Line */}
                        <text
                          y={isTopNode ? -pillHeight + 17 : 10}
                          textAnchor="middle"
                          fontSize={isActive ? "11.5" : "11"}
                          fontWeight="700"
                          fill={isActive ? "#38bdf8" : "#f8fafc"}
                          style={{ pointerEvents: "none" }}
                        >
                          {title}
                        </text>

                        {/* Subtitle / Model Line */}
                        {subtitle && (
                          <text
                            y={isTopNode ? -pillHeight + 29 : 24}
                            textAnchor="middle"
                            fontSize="9"
                            fontWeight={modelBadge ? "700" : "500"}
                            fill={modelBadge ? "#38bdf8" : "var(--text-dim)"}
                            style={{ pointerEvents: "none" }}
                          >
                            {modelBadge ? `⚡ ${modelBadge}` : subtitle}
                          </text>
                        )}
                      </g>
                    </g>
                  )
                })}
              </svg>
            )}

            <div style={{ position: "absolute", top: 14, right: 18, fontSize: 11, color: "var(--text-muted)" }}>
              Interactive topological projection · Click any node to inspect
            </div>
          </div>

          {/* Selected Node Inspector Drawer */}
          {selectedNode && (
            <div
              className="glass-panel"
              style={{
                padding: "16px",
                display: "flex",
                flexDirection: "column",
                gap: 12,
                borderRadius: 12,
                background: "rgba(15, 23, 42, 0.85)",
                border: "1px solid rgba(56, 189, 248, 0.3)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      textTransform: "uppercase",
                      padding: "2px 6px",
                      borderRadius: 4,
                      background: `${selectedNode.color}25`,
                      color: selectedNode.color,
                      border: `1px solid ${selectedNode.color}50`,
                    }}
                  >
                    {selectedNode.type}
                  </span>
                  <h3 style={{ fontSize: 15, fontWeight: 700, color: "#ffffff", marginTop: 6, margin: 0 }}>
                    {selectedNode.label}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedNode(null)}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "var(--text-muted)",
                    fontSize: 14,
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  ✕
                </button>
              </div>

              {selectedNode.description && (
                <p style={{ fontSize: 12, color: "var(--text-dim)", lineHeight: 1.5, margin: 0 }}>
                  {selectedNode.description}
                </p>
              )}

              {/* Connections summary */}
              <div style={{ borderTop: "1px solid rgba(255, 255, 255, 0.08)", paddingTop: 10 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-muted)", marginBottom: 6 }}>
                  Relationships ({connectedInfo.outgoing.length + connectedInfo.incoming.length}):
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 11.5 }}>
                  {connectedInfo.outgoing.map((rel, i) => (
                    <div key={`out-${i}`} style={{ color: "#38bdf8" }}>
                      ↳ <span style={{ color: "var(--text-muted)" }}>{rel.rel}</span> <strong>{rel.targetName}</strong>
                    </div>
                  ))}
                  {connectedInfo.incoming.map((rel, i) => (
                    <div key={`in-${i}`} style={{ color: "#a855f7" }}>
                      ↰ <strong>{rel.sourceName}</strong> <span style={{ color: "var(--text-muted)" }}>{rel.rel}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 1-Click Search with this entity */}
              <button
                type="button"
                onClick={() => handleSearch(null, selectedNode.label)}
                className="btn-primary"
                style={{
                  fontSize: 11.5,
                  padding: "6px 12px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  marginTop: "auto",
                }}
              >
                <SearchIcon size={13} />
                <span>Search in Vector KB</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        /* 5. Tab 2: Indexed Knowledge Base Documents Catalog */
        <div className="glass-panel" style={{ padding: "20px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
            <div>
              <h3 style={{ fontSize: 15, fontWeight: 700, color: "#ffffff", margin: 0 }}>
                Indexed Vector Knowledge Base Documents
              </h3>
              <p style={{ fontSize: 12, color: "var(--text-dim)", margin: "2px 0 0 0" }}>
                Corpus partition chunks stored in SQLite Vector Store for local RAG retrieval
              </p>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 6, background: "rgba(15, 23, 42, 0.6)", padding: "4px 10px", borderRadius: 8, border: "1px solid var(--border-subtle)" }}>
              <SearchIcon size={14} color="var(--text-muted)" />
              <input
                type="text"
                value={docFilter}
                onChange={(e) => setDocFilter(e.target.value)}
                placeholder="Filter documents..."
                style={{
                  background: "transparent",
                  border: "none",
                  outline: "none",
                  color: "#ffffff",
                  fontSize: 12,
                  width: 180,
                }}
              />
            </div>
          </div>

          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, textAlign: "left" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid rgba(255, 255, 255, 0.08)", background: "rgba(15, 23, 42, 0.6)" }}>
                  <th style={{ padding: "10px 14px", color: "var(--text-muted)", fontWeight: 600 }}>ID</th>
                  <th style={{ padding: "10px 14px", color: "var(--text-muted)", fontWeight: 600 }}>Document Title</th>
                  <th style={{ padding: "10px 14px", color: "var(--text-muted)", fontWeight: 600 }}>Category</th>
                  <th style={{ padding: "10px 14px", color: "var(--text-muted)", fontWeight: 600 }}>Chunks</th>
                  <th style={{ padding: "10px 14px", color: "var(--text-muted)", fontWeight: 600, textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredDocs.map((doc) => (
                  <tr
                    key={doc.id}
                    style={{ borderBottom: "1px solid rgba(255, 255, 255, 0.05)" }}
                  >
                    <td style={{ padding: "10px 14px", color: "var(--text-muted)", width: 50 }}>
                      #{doc.id}
                    </td>
                    <td style={{ padding: "10px 14px", color: "#f8fafc", fontWeight: 600, maxWidth: 360 }}>
                      <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {doc.title || "Untitled Document"}
                      </div>
                    </td>
                    <td style={{ padding: "10px 14px" }}>
                      <span
                        style={{
                          fontSize: 11,
                          padding: "2px 7px",
                          borderRadius: 4,
                          background: "rgba(139, 92, 246, 0.15)",
                          color: "var(--accent-purple-light)",
                          border: "1px solid rgba(139, 92, 246, 0.3)",
                        }}
                      >
                        {doc.category || "General"}
                      </span>
                    </td>
                    <td style={{ padding: "10px 14px", color: "#38bdf8", fontWeight: 600 }}>
                      {doc.chunk_count || 1} chunks
                    </td>
                    <td style={{ padding: "10px 14px", textAlign: "right" }}>
                      <button
                        type="button"
                        onClick={() => handleSearch(null, doc.title)}
                        className="btn-secondary"
                        style={{ fontSize: 11, padding: "4px 8px" }}
                      >
                        Explore Chunks
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. Semantic KB Retrieval Exploration */}
      <div className="glass-panel" style={{ padding: "20px 24px" }}>
        <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--color-foreground)", marginBottom: 10 }}>
          Semantic Query Explorer
        </h3>

        {/* Quick query chips */}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
          <span style={{ fontSize: 11, color: "var(--text-muted)", alignSelf: "center", marginRight: 4 }}>
            Suggestions:
          </span>
          {SUGGESTED_QUERIES.map((sq) => (
            <button
              key={sq}
              type="button"
              onClick={() => handleSearch(null, sq)}
              style={{
                fontSize: 11,
                padding: "3px 8px",
                borderRadius: 12,
                background: "rgba(255, 255, 255, 0.04)",
                border: "1px solid rgba(255, 255, 255, 0.08)",
                color: "#94a3b8",
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = "#38bdf8")}
              onMouseLeave={(e) => (e.currentTarget.style.color = "#94a3b8")}
            >
              {sq}
            </button>
          ))}
        </div>

        <form onSubmit={handleSearch} style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              gap: 8,
              background: "var(--bg-input)",
              border: "1px solid var(--color-border)",
              borderRadius: 8,
              padding: "8px 14px",
              minWidth: 260,
            }}
          >
            <SearchIcon size={16} color="var(--text-muted)" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Query knowledge base (e.g. LLM quantization, MCP servers, agent memory)..."
              style={{
                background: "transparent",
                border: "none",
                outline: "none",
                color: "var(--color-foreground)",
                fontSize: 13,
                width: "100%",
              }}
            />
          </div>

          <button type="submit" disabled={isSearching} className="btn-primary" style={{ padding: "8px 16px" }}>
            <RefreshIcon size={14} spinning={isSearching} />
            <span>{isSearching ? "Searching..." : "Retrieve Entities"}</span>
          </button>
        </form>

        {results.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 14 }}>
            {results.map((r, i) => (
              <div
                key={i}
                style={{
                  background: "rgba(255, 255, 255, 0.02)",
                  border: "1px solid var(--color-border)",
                  borderRadius: 12,
                  padding: "16px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{ fontSize: 11, color: "var(--accent-purple-light)", fontWeight: 600 }}>
                    {r.category || "General"}
                  </span>
                  {r.rrf_score && (
                    <span style={{ fontSize: 10, color: "var(--accent-cyan)", fontFamily: "var(--font-mono)" }}>
                      RRF: {r.rrf_score.toFixed(3)}
                    </span>
                  )}
                </div>
                <h4 style={{ fontSize: 14, fontWeight: 600, color: "var(--color-foreground)", margin: 0 }}>
                  {r.title}
                </h4>
                <p style={{ fontSize: 12, color: "var(--text-dim)", lineHeight: 1.5, margin: 0 }}>
                  {r.content}
                </p>
                {r.source_url && (
                  <a
                    href={r.source_url}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      fontSize: 11.5,
                      color: "var(--accent-cyan)",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      textDecoration: "none",
                      marginTop: 4,
                    }}
                  >
                    <span>Source document</span>
                    <ExternalLinkIcon size={11} />
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
