import React, { useState, useEffect, useMemo, useCallback } from "react"
import {
  GraphIcon,
  SearchIcon,
  ExternalLinkIcon,
  RefreshIcon,
  PaperIcon,
  XIcon,
  ListIcon,
} from "../components/common/Icons"
import { fetchKgGraph, kbSearch } from "../services/api"
import { getSectionKicker } from "../components/layout/navigation"
import {
  SectionHeader,
  KpiTile,
  Card,
  Button,
  Pill,
  Tabs,
  Skeleton,
  EmptyState,
  ErrorState,
  useToast,
} from "../components/common/ui"

const MAX_SVG_NODES = 60
const MAX_SVG_EDGES = 120

export function KnowledgeGraph({
  kbStatsData,
  kbDocs = [],
  healthData,
  initialLoading = false,
  backendReachable = true,
  onNavigateToBrainstorm,
}) {
  const toast = useToast()
  const [activeTab, setActiveTab] = useState("graph") // "graph" | "documents"
  const [graphViewMode, setGraphViewMode] = useState("canvas") // "canvas" | "accessible"
  const [query, setQuery] = useState("")
  const [results, setResults] = useState([])
  const [isSearching, setIsSearching] = useState(false)
  const [activeCategory] = useState("all")
  const [nodes, setNodes] = useState([])
  const [edges, setEdges] = useState([])
  const [graphLoading, setGraphLoading] = useState(true)
  const [graphError, setGraphError] = useState(null)
  const [isSyncing, setIsSyncing] = useState(false)
  const [selectedNode, setSelectedNode] = useState(null)
  const [hoveredNode, setHoveredNode] = useState(null)
  const [docFilter, setDocFilter] = useState("")

  const loadGraph = useCallback(async () => {
    try {
      setGraphLoading(true)
      setGraphError(null)
      const res = await fetchKgGraph()
      if (res) {
        const loadedNodes = res.nodes || []
        const loadedEdges = res.edges || []
        setNodes(loadedNodes)
        setEdges(loadedEdges)
        if (loadedNodes.length > 0) {
          setSelectedNode((prev) => {
            if (prev && loadedNodes.some((n) => n.id === prev.id)) return prev
            const central = loadedNodes.find(
              (n) =>
                n.label?.toLowerCase().includes("agent") ||
                n.label?.toLowerCase().includes("infospica")
            )
            return central || loadedNodes[0]
          })
        } else {
          setSelectedNode(null)
        }
      }
    } catch (err) {
      setGraphError(err)
      setNodes([])
      setEdges([])
      setSelectedNode(null)
    } finally {
      setGraphLoading(false)
      setIsSyncing(false)
    }
  }, [])

  useEffect(() => {
    loadGraph()
  }, [loadGraph])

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
      toast.error(`KB search failed: ${err.message || "Request failed"}`)
    } finally {
      setIsSearching(false)
    }
  }

  // Honest telemetry values ("—" when loading or unreachable)
  const isOffline = backendReachable === false || Boolean(graphError)
  const kpiUnknown = isOffline || (initialLoading && !kbStatsData && kbDocs.length === 0)
  const totalDocs = kbStatsData?.total_documents ?? kbDocs.length
  const totalChunks = kbStatsData?.total_chunks ?? 0
  const coveragePercent =
    kbStatsData?.embedding_coverage != null
      ? Math.round(kbStatsData.embedding_coverage * 100)
      : kbDocs.length > 0
      ? 100
      : 0
  const activeModel = isOffline ? "—" : healthData?.ollama_model || "—"

  // Cap SVG rendering for large graphs while preserving full keyboard/SR list access
  const isGraphCapped = nodes.length > MAX_SVG_NODES || edges.length > MAX_SVG_EDGES
  const visibleSvgNodes = useMemo(() => nodes.slice(0, MAX_SVG_NODES), [nodes])
  const visibleNodeIdSet = useMemo(
    () => new Set(visibleSvgNodes.map((n) => n.id)),
    [visibleSvgNodes]
  )
  const visibleSvgEdges = useMemo(
    () =>
      edges
        .filter((e) => visibleNodeIdSet.has(e.from) && visibleNodeIdSet.has(e.to))
        .slice(0, MAX_SVG_EDGES),
    [edges, visibleNodeIdSet]
  )

  const nodeMap = useMemo(() => {
    const map = new Map()
    for (const n of nodes) map.set(n.id, n)
    return map
  }, [nodes])

  // Connected edges for the selected node
  const connectedInfo = useMemo(() => {
    if (!selectedNode) return { incoming: [], outgoing: [] }
    const outgoing = edges
      .filter((e) => e.from === selectedNode.id)
      .map((e) => {
        const target = nodeMap.get(e.to)
        return { id: e.to, node: target, targetName: target?.label || e.to, rel: e.label }
      })
    const incoming = edges
      .filter((e) => e.to === selectedNode.id)
      .map((e) => {
        const source = nodeMap.get(e.from)
        return { id: e.from, node: source, sourceName: source?.label || e.from, rel: e.label }
      })
    return { incoming, outgoing }
  }, [selectedNode, edges, nodeMap])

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
    `${healthData?.ollama_model || "gemma-4"} inference`,
    "Model Context Protocol",
    "Multi-agent task planning",
    "SQLite vector search",
    "Customer pain radar",
    "FastAPI async RAG",
  ]

  return (
    <div className="page-stack">
      <SectionHeader
        kicker={getSectionKicker("graph", "Memory & Topology")}
        icon={<GraphIcon size={22} color="var(--cyan)" />}
        title="Knowledge Graph & Vector Corpus"
        subtitle="Interactive semantic topology linking active AI inference, vector stores, autonomous collectors, and customer pain radar."
        actions={
          <Button
            variant="secondary"
            size="sm"
            pill
            loading={isSyncing}
            onClick={handleSyncGraph}
          >
            <RefreshIcon size={14} spinning={isSyncing} />
            <span>{isSyncing ? "Syncing..." : "Sync Graph"}</span>
          </Button>
        }
      />

      {/* KPI Row */}
      <div className="kpi-grid">
        <KpiTile
          label="Indexed KB Documents"
          value={kpiUnknown ? "—" : totalDocs}
          note={isOffline ? "Unavailable" : "Documents in SQLite KB"}
          accent="cyan"
          loading={initialLoading && !kbStatsData && !isOffline}
        />
        <KpiTile
          label="Vector Embeddings"
          value={kpiUnknown ? "—" : totalChunks}
          note={isOffline ? "Unavailable" : "Indexed retrieval chunks"}
          accent="violet"
          loading={initialLoading && !kbStatsData && !isOffline}
        />
        <KpiTile
          label="Embedding Coverage"
          value={kpiUnknown ? "—" : `${coveragePercent}%`}
          note={isOffline ? "Unavailable" : "Vectorized corpus ratio"}
          accent="indigo"
          loading={initialLoading && !kbStatsData && !isOffline}
        />
        <KpiTile
          label="Active AI Runtime"
          value={activeModel}
          note={isOffline ? "Unavailable" : "Current synthesis model"}
          accent="magenta"
          loading={initialLoading && !healthData && !isOffline}
        />
      </div>

      {/* View Mode Tabs */}
      <Tabs
        idPrefix="kg-main-tabs"
        ariaLabel="Knowledge Graph views"
        tabs={[
          {
            id: "graph",
            label: `Topological Knowledge Graph (${nodes.length} Nodes, ${edges.length} Edges)`,
          },
          {
            id: "documents",
            label: `Indexed Knowledge Base Documents (${kbDocs.length || totalDocs})`,
          },
        ]}
        value={activeTab}
        onChange={setActiveTab}
      />

      {activeTab === "graph" ? (
        <div
          id="kg-main-tabs-panel-graph"
          role="tabpanel"
          aria-labelledby="kg-main-tabs-tab-graph"
          className="page-stack"
        >
          {graphError ? (
            <ErrorState
              title="Could not load Knowledge Graph"
              message={graphError}
              onRetry={loadGraph}
            />
          ) : graphLoading ? (
            <Card variant="glass" className="kg-loading-card">
              <div className="page-stack" aria-busy="true" aria-label="Loading knowledge graph">
                <Skeleton variant="title" />
                <Skeleton variant="card" lines={5} />
              </div>
            </Card>
          ) : nodes.length === 0 ? (
            <EmptyState
              icon={<GraphIcon size={24} />}
              title="Knowledge graph has no entities yet"
              description="Run a discovery cycle or ingest documents into your Knowledge Base, then sync the graph."
              action={
                <Button variant="primary" size="sm" onClick={handleSyncGraph}>
                  Sync Graph
                </Button>
              }
            />
          ) : (
            <div className="page-stack">
              {/* Visual Canvas vs Keyboard/Screen-Reader Alternative Toggle */}
              <div className="kg-view-controls">
                <div className="kg-view-controls__left">
                  <Tabs
                    idPrefix="kg-mode-tabs"
                    ariaLabel="Topology representation"
                    tabs={[
                      { id: "canvas", label: "Visual Graph Map" },
                      { id: "accessible", label: `Accessible Node & Edge List (${nodes.length})` },
                    ]}
                    value={graphViewMode}
                    onChange={setGraphViewMode}
                  />
                  {isGraphCapped && (
                    <Pill tone="warning">
                      Showing {visibleSvgNodes.length} of {nodes.length} nodes in map — full set in list
                    </Pill>
                  )}
                </div>

                <span className="kg-canvas-hint">
                  Use Tab + Enter on nodes or switch to the Accessible List for keyboard/screen-reader browsing.
                </span>
              </div>

              <div className={`kg-layout ${selectedNode ? "has-inspector" : ""}`.trim()}>
                {graphViewMode === "canvas" ? (
                  <Card variant="glass" className="kg-canvas-card">
                    <svg
                      className="kg-svg"
                      viewBox="0 0 960 510"
                      role="img"
                      aria-label={`Knowledge graph topology with ${nodes.length} entities and ${edges.length} relationships`}
                    >
                      <defs>
                        <radialGradient id="hubGlow" cx="50%" cy="50%" r="50%">
                          <stop offset="0%" stopColor="rgba(139, 92, 246, 0.22)" />
                          <stop offset="100%" stopColor="transparent" />
                        </radialGradient>
                      </defs>
                      <circle cx="460" cy="225" r="170" fill="url(#hubGlow)" pointerEvents="none" />

                      {/* Edges (capped at MAX_SVG_EDGES) */}
                      {visibleSvgEdges.map((e, idx) => {
                        const source = nodeMap.get(e.from)
                        const target = nodeMap.get(e.to)
                        if (!source || !target) return null

                        const isDirect =
                          selectedNode && (selectedNode.id === e.from || selectedNode.id === e.to)
                        const isHovered =
                          hoveredNode && (hoveredNode.id === e.from || hoveredNode.id === e.to)
                        const isHighlighted = Boolean(isDirect || isHovered)
                        const isDimmed = Boolean(hoveredNode && !isHighlighted)

                        const isMcpToGithub =
                          (source.label.toLowerCase().includes("protocol") &&
                            target.label.toLowerCase().includes("github")) ||
                          (source.label.toLowerCase().includes("github") &&
                            target.label.toLowerCase().includes("protocol"))

                        let pathD = `M ${source.x} ${source.y} L ${target.x} ${target.y}`
                        let midX = (source.x + target.x) / 2
                        let midY = (source.y + target.y) / 2

                        if (isMcpToGithub) {
                          pathD = `M ${source.x} ${source.y} Q 430 30 ${target.x} ${target.y}`
                          midX = 430
                          midY = 42
                        } else if (Math.abs(source.y - target.y) < 30) {
                          midY -= 14
                        }

                        const edgeLabelWidth = Math.max(90, e.label.length * 6.5 + 16)

                        return (
                          <g key={idx} className={`kg-edge ${isDimmed ? "is-dimmed" : ""}`.trim()}>
                            <path
                              d={pathD}
                              fill="none"
                              stroke={isHighlighted ? "#22d3ee" : "rgba(255, 255, 255, 0.22)"}
                              strokeWidth={isHighlighted ? "2.5" : "1.5"}
                              strokeDasharray={isHighlighted ? "none" : "5 3"}
                            />
                            <g transform={`translate(${midX}, ${midY})`}>
                              <rect
                                x={-edgeLabelWidth / 2}
                                y={-9}
                                width={edgeLabelWidth}
                                height="18"
                                rx="4"
                                fill="rgba(8, 12, 22, 0.94)"
                                stroke={isHighlighted ? "rgba(34, 211, 238, 0.6)" : "rgba(255, 255, 255, 0.14)"}
                                strokeWidth="1"
                              />
                              <text
                                y="3.5"
                                textAnchor="middle"
                                fill={isHighlighted ? "#7dd3fc" : "rgba(203, 213, 225, 0.85)"}
                                fontSize="8.5"
                                fontWeight="600"
                                className="kg-svg-text"
                              >
                                {e.label}
                              </text>
                            </g>
                          </g>
                        )
                      })}

                      {/* Nodes (capped at MAX_SVG_NODES, keyboard accessible) */}
                      {visibleSvgNodes.map((n) => {
                        const isSelected = selectedNode && selectedNode.id === n.id
                        const isHovered = hoveredNode && hoveredNode.id === n.id
                        const isActive = Boolean(isSelected || isHovered)

                        const parenMatch = n.label.match(/^(.*?)\s*\((.*?)\)$/)
                        const title = parenMatch ? parenMatch[1].trim() : n.label
                        const modelBadge = parenMatch ? parenMatch[2].trim() : null
                        const subtitle = modelBadge || n.type

                        const isTopNode = n.y < 110
                        const labelOffsetY = isTopNode ? -38 : 38
                        const pillWidth = Math.max(
                          140,
                          Math.max(title.length * 7.5, subtitle ? subtitle.length * 7 : 0) + 24
                        )
                        const pillHeight = subtitle ? 36 : 24

                        return (
                          <g
                            key={n.id}
                            transform={`translate(${n.x}, ${n.y})`}
                            role="button"
                            tabIndex={0}
                            aria-label={`${n.label} (${n.type})`}
                            aria-pressed={isSelected}
                            className="kg-node"
                            onClick={() => setSelectedNode(n)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault()
                                setSelectedNode(n)
                              }
                            }}
                            onMouseEnter={() => setHoveredNode(n)}
                            onMouseLeave={() => setHoveredNode(null)}
                          >
                            <circle
                              r={isActive ? "28" : "23"}
                              fill="rgba(11, 17, 32, 0.96)"
                              stroke={isActive ? "#ffffff" : n.color || "#8b5cf6"}
                              strokeWidth={isActive ? "2.5" : "2"}
                              className={`kg-node__ring ${isActive ? "is-active" : ""}`.trim()}
                            />
                            <circle r="6" fill={n.color || "#22d3ee"} />

                            <g transform={`translate(0, ${labelOffsetY})`}>
                              <rect
                                x={-pillWidth / 2}
                                y={isTopNode ? -pillHeight + 4 : -4}
                                width={pillWidth}
                                height={pillHeight}
                                rx="7"
                                fill="rgba(10, 15, 29, 0.94)"
                                stroke={isActive ? "#22d3ee" : n.color || "rgba(255, 255, 255, 0.25)"}
                                strokeWidth={isActive ? "1.8" : "1"}
                                className="kg-node__pill"
                              />
                              <text
                                y={isTopNode ? -pillHeight + 17 : 10}
                                textAnchor="middle"
                                fontSize={isActive ? "11.5" : "11"}
                                fontWeight="700"
                                fill={isActive ? "#22d3ee" : "#f4f4f8"}
                                className="kg-svg-text"
                              >
                                {title}
                              </text>
                              {subtitle && (
                                <text
                                  y={isTopNode ? -pillHeight + 29 : 24}
                                  textAnchor="middle"
                                  fontSize="9"
                                  fontWeight={modelBadge ? "700" : "500"}
                                  fill={modelBadge ? "#22d3ee" : "#a5abc2"}
                                  className="kg-svg-text"
                                >
                                  {modelBadge ? `⚡ ${modelBadge}` : subtitle}
                                </text>
                              )}
                            </g>
                          </g>
                        )
                      })}
                    </svg>
                  </Card>
                ) : (
                  /* Accessible Keyboard & Screen-Reader Text Representation */
                  <Card variant="glass" className="kg-accessible-panel">
                    <div className="kg-accessible-panel__section">
                      <h3 className="kg-accessible-panel__title">
                        <ListIcon size={15} />
                        <span>Graph Entities ({nodes.length})</span>
                      </h3>
                      <div className="kg-accessible-nodes" role="list" aria-label="Knowledge graph nodes">
                        {nodes.map((n) => {
                          const isSelected = selectedNode && selectedNode.id === n.id
                          return (
                            <button
                              key={n.id}
                              type="button"
                              role="listitem"
                              aria-pressed={isSelected}
                              className={`kg-accessible-node-btn ${isSelected ? "is-selected" : ""}`.trim()}
                              onClick={() => setSelectedNode(n)}
                            >
                              <div className="kg-accessible-node-btn__top">
                                <span className="kg-accessible-node-btn__label">{n.label}</span>
                                <Pill tone={isSelected ? "cyan" : "neutral"}>{n.type}</Pill>
                              </div>
                              {n.description && (
                                <span className="kg-accessible-node-btn__desc">{n.description}</span>
                              )}
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    <div className="kg-accessible-panel__section">
                      <h3 className="kg-accessible-panel__title">
                        <span>Relationships ({edges.length})</span>
                      </h3>
                      <ul className="kg-accessible-edges">
                        {edges.map((e, idx) => {
                          const src = nodeMap.get(e.from)
                          const dst = nodeMap.get(e.to)
                          return (
                            <li key={idx} className="kg-accessible-edge-item">
                              <strong>{src?.label || e.from}</strong>{" "}
                              <span className="kg-accessible-edge-item__rel">—[{e.label}]→</span>{" "}
                              <strong>{dst?.label || e.to}</strong>
                            </li>
                          )
                        })}
                      </ul>
                    </div>
                  </Card>
                )}

                {/* Selected Node Inspector Drawer */}
                {selectedNode && (
                  <Card variant="glass" className="kg-inspector" aria-label="Selected entity inspector">
                    <div className="kg-inspector__top">
                      <div>
                        <Pill tone="cyan">{selectedNode.type}</Pill>
                        <h3 className="kg-inspector__title">{selectedNode.label}</h3>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label="Close entity inspector"
                        onClick={() => setSelectedNode(null)}
                      >
                        <XIcon size={14} />
                      </Button>
                    </div>

                    {selectedNode.description && (
                      <p className="kg-inspector__desc">{selectedNode.description}</p>
                    )}

                    <div className="kg-inspector__rels">
                      <div className="kg-inspector__rels-label">
                        Relationships ({connectedInfo.outgoing.length + connectedInfo.incoming.length})
                      </div>
                      <div className="kg-inspector__rels-list">
                        {connectedInfo.outgoing.map((rel, i) => (
                          <div key={`out-${i}`} className="kg-inspector__rel is-out">
                            ↳ <span className="kg-inspector__rel-verb">{rel.rel}</span>{" "}
                            <strong>{rel.targetName}</strong>
                          </div>
                        ))}
                        {connectedInfo.incoming.map((rel, i) => (
                          <div key={`in-${i}`} className="kg-inspector__rel is-in">
                            ↰ <strong>{rel.sourceName}</strong>{" "}
                            <span className="kg-inspector__rel-verb">{rel.rel}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="kg-inspector__actions">
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => handleSearch(null, selectedNode.label)}
                      >
                        <SearchIcon size={13} />
                        <span>Search in Vector KB</span>
                      </Button>
                      {onNavigateToBrainstorm && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            onNavigateToBrainstorm(
                              `Explain how ${selectedNode.label} (${selectedNode.type}) connects to our research pipeline.`
                            )
                          }
                        >
                          <span>Brainstorm Entity</span>
                        </Button>
                      )}
                    </div>
                  </Card>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Tab 2: Indexed Knowledge Base Documents Catalog */
        <div
          id="kg-main-tabs-panel-documents"
          role="tabpanel"
          aria-labelledby="kg-main-tabs-tab-documents"
        >
          <Card variant="glass" className="kg-docs-card">
            <div className="kg-docs-card__header">
              <div>
                <h3 className="kg-docs-card__title">Indexed Vector Knowledge Base Documents</h3>
                <p className="kg-docs-card__sub">
                  Corpus partition chunks stored in SQLite Vector Store for local RAG retrieval
                </p>
              </div>

              <div className="disc-search-box kg-doc-filter-box">
                <SearchIcon size={14} color="var(--text-faint)" aria-hidden="true" />
                <label htmlFor="kg-doc-filter" className="sr-only">
                  Filter documents
                </label>
                <input
                  id="kg-doc-filter"
                  type="text"
                  className="disc-search-input"
                  value={docFilter}
                  onChange={(e) => setDocFilter(e.target.value)}
                  placeholder="Filter documents…"
                />
              </div>
            </div>

            {filteredDocs.length === 0 ? (
              <EmptyState
                icon={<PaperIcon size={24} />}
                title={docFilter ? "No documents match your filter" : "No indexed documents yet"}
                description={
                  docFilter
                    ? "Try clearing the filter text to inspect all documents."
                    : "Ingest technical documentation or run discovery cycles to populate the vector corpus."
                }
                action={
                  docFilter ? (
                    <Button variant="secondary" size="sm" onClick={() => setDocFilter("")}>
                      Clear Filter
                    </Button>
                  ) : null
                }
              />
            ) : (
              <div className="disc-table-scroll">
                <table className="disc-table" aria-label="Knowledge base documents">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Document Title</th>
                      <th>Category</th>
                      <th>Chunks</th>
                      <th className="is-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredDocs.map((doc) => (
                      <tr key={doc.id}>
                        <td className="kg-doc-id">#{doc.id}</td>
                        <td className="kg-doc-title">{doc.title || "Untitled Document"}</td>
                        <td>
                          <Pill tone="violet">{doc.category || "General"}</Pill>
                        </td>
                        <td className="kg-doc-chunks">{doc.chunk_count || 1} chunks</td>
                        <td className="is-right">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => handleSearch(null, doc.title)}
                          >
                            Explore Chunks
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Semantic KB Retrieval Exploration */}
      <Card variant="glass" className="kg-search-card">
        <h3 className="kg-search-card__title">Semantic Query Explorer</h3>

        <div className="kg-suggestions-row">
          <span className="kg-suggestions-row__label">Suggestions:</span>
          {SUGGESTED_QUERIES.map((sq) => (
            <button
              key={sq}
              type="button"
              onClick={() => handleSearch(null, sq)}
              className="brain-prompt-chip"
            >
              {sq}
            </button>
          ))}
        </div>

        <form onSubmit={handleSearch} className="kg-search-form">
          <div className="disc-search-box kg-search-input-wrap">
            <SearchIcon size={16} color="var(--text-faint)" aria-hidden="true" />
            <label htmlFor="kg-kb-query" className="sr-only">
              Query knowledge base
            </label>
            <input
              id="kg-kb-query"
              type="text"
              className="disc-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Query knowledge base (e.g. LLM quantization, MCP servers, agent memory)…"
            />
          </div>

          <Button type="submit" variant="primary" size="sm" loading={isSearching}>
            <RefreshIcon size={14} spinning={isSearching} />
            <span>{isSearching ? "Searching..." : "Retrieve Entities"}</span>
          </Button>
        </form>

        {results.length > 0 && (
          <div className="kg-results-grid">
            {results.map((r, i) => (
              <div key={i} className="kg-result-card">
                <div className="kg-result-card__top">
                  <Pill tone="violet">{r.category || "General"}</Pill>
                  {r.rrf_score != null && (
                    <span className="kg-result-card__score">RRF: {r.rrf_score.toFixed(3)}</span>
                  )}
                </div>
                <h4 className="kg-result-card__title">{r.title}</h4>
                <p className="kg-result-card__body">{r.content}</p>
                {r.source_url && (
                  <a
                    href={r.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="disc-ext-link"
                  >
                    <span>Source document</span>
                    <ExternalLinkIcon size={11} />
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
