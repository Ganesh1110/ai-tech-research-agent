import React, { useState, useEffect, useMemo, useCallback, useRef } from "react"
import {
  GraphIcon,
  SearchIcon,
  ExternalLinkIcon,
  RefreshIcon,
  FileTextIcon,
  XIcon,
  ListIcon,
  SparklesIcon,
  LightbulbIcon,
  FlameIcon,
  PlusIcon,
  FilterIcon,
  ChevronRightIcon,
  CheckCircleIcon,
} from "../components/common/Icons"
import { fetchKgGraph, kbSearch } from "../services/api"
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

const ENTITY_TYPE_FILTERS = [
  { id: "all", label: "All Types" },
  { id: "Document", label: "Documents", color: "#A78BFA" },
  { id: "Framework", label: "Frameworks", color: "#F472B6" },
  { id: "Startup Idea", label: "Startup Ideas", color: "#E5B567" },
  { id: "Inference", label: "Inference & AI", color: "#38BDF8" },
  { id: "Core Architecture", label: "Core Architecture", color: "#C084FC" },
]

export function KnowledgeGraph({
  kbStatsData,
  kbDocs = [],
  healthData,
  initialLoading = false,
  backendReachable = true,
  onNavigateToBrainstorm,
  onNavigateToDoc,
  onNavigateToIdea,
  onNavigateToTrending,
}) {
  const toast = useToast()
  const svgRef = useRef(null)

  // Graph data & states
  const [nodes, setNodes] = useState([])
  const [edges, setEdges] = useState([])
  const [graphLoading, setGraphLoading] = useState(true)
  const [graphError, setGraphError] = useState(null)
  const [isSyncing, setIsSyncing] = useState(false)

  // View & Interactive controls
  const [graphMode, setGraphMode] = useState("global") // "global" | "local"
  const [viewFormat, setViewFormat] = useState("canvas") // "canvas" | "accessible"
  const [localDepth, setLocalDepth] = useState(1) // 1 | 2 | 3
  const [selectedTypeFilter, setSelectedTypeFilter] = useState("all")
  const [searchQuery, setSearchQuery] = useState("")

  // Focus & Selection
  const [selectedNode, setSelectedNode] = useState(null)
  const [hoveredNode, setHoveredNode] = useState(null)

  // Zoom & Pan transformation
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [isPanning, setIsPanning] = useState(false)
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 })
  const [draggingNodeId, setDraggingNodeId] = useState(null)
  const [nodePositions, setNodePositions] = useState({})

  // Load Graph Data from API
  const loadGraph = useCallback(
    async (focusId = null, depth = 2, typeFilter = null) => {
      try {
        setGraphLoading(true)
        setGraphError(null)

        const params = {
          limit: 120,
          depth,
        }
        if (focusId) params.focusId = focusId
        if (typeFilter && typeFilter !== "all") params.entityType = typeFilter

        const res = await fetchKgGraph(params)
        if (res) {
          const loadedNodes = res.nodes || []
          const loadedEdges = res.edges || []
          setNodes(loadedNodes)
          setEdges(loadedEdges)

          // Initialize node positions
          const initialPos = {}
          loadedNodes.forEach((n) => {
            initialPos[n.id] = { x: n.x, y: n.y }
          })
          setNodePositions(initialPos)

          if (loadedNodes.length > 0 && !selectedNode) {
            const defaultFocus = focusId
              ? loadedNodes.find((n) => n.id === focusId)
              : loadedNodes.find((n) => n.type === "Document" || n.label.toLowerCase().includes("agent")) || loadedNodes[0]
            setSelectedNode(defaultFocus || loadedNodes[0])
          }
        }
      } catch (err) {
        setGraphError(err.message || "Failed to load knowledge graph topology")
        setNodes([])
        setEdges([])
      } finally {
        setGraphLoading(false)
        setIsSyncing(false)
      }
    },
    [selectedNode]
  )

  useEffect(() => {
    const focusId = graphMode === "local" ? selectedNode?.id : null
    loadGraph(focusId, localDepth, selectedTypeFilter)
  }, [graphMode, localDepth, selectedTypeFilter])

  const handleSyncGraph = async () => {
    setIsSyncing(true)
    const focusId = graphMode === "local" ? selectedNode?.id : null
    await loadGraph(focusId, localDepth, selectedTypeFilter)
  }

  // Node Map for rapid edge lookups
  const nodeMap = useMemo(() => {
    const map = new Map()
    nodes.forEach((n) => {
      const pos = nodePositions[n.id] || { x: n.x, y: n.y }
      map.set(n.id, { ...n, x: pos.x, y: pos.y })
    })
    return map
  }, [nodes, nodePositions])

  // Filtered nodes by search
  const matchingNodeIds = useMemo(() => {
    if (!searchQuery.trim()) return null
    const q = searchQuery.toLowerCase()
    return new Set(
      nodes.filter((n) => n.label.toLowerCase().includes(q) || n.type.toLowerCase().includes(q)).map((n) => n.id)
    )
  }, [nodes, searchQuery])

  // Connected neighbors of selected node
  const connectedInfo = useMemo(() => {
    if (!selectedNode) return { incoming: [], outgoing: [], neighborIds: new Set() }
    const neighborIds = new Set()

    const outgoing = edges
      .filter((e) => e.from === selectedNode.id)
      .map((e) => {
        neighborIds.add(e.to)
        return {
          id: e.to,
          node: nodeMap.get(e.to),
          label: e.label,
        }
      })

    const incoming = edges
      .filter((e) => e.to === selectedNode.id)
      .map((e) => {
        neighborIds.add(e.from)
        return {
          id: e.from,
          node: nodeMap.get(e.from),
          label: e.label,
        }
      })

    return { incoming, outgoing, neighborIds }
  }, [selectedNode, edges, nodeMap])

  // Pan & Zoom controls
  const handleWheel = (e) => {
    e.preventDefault()
    const zoomFactor = e.deltaY < 0 ? 1.08 : 0.92
    setZoom((prev) => Math.min(2.5, Math.max(0.4, prev * zoomFactor)))
  }

  const handleMouseDownCanvas = (e) => {
    if (e.target.tagName === "svg" || e.target.classList.contains("obsidian-graph-canvas")) {
      setIsPanning(true)
      setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y })
    }
  }

  const handleMouseMoveCanvas = (e) => {
    if (isPanning) {
      setPan({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y,
      })
    } else if (draggingNodeId) {
      // Dragging a node in SVG coordinate space
      const svg = svgRef.current
      if (!svg) return
      const rect = svg.getBoundingClientRect()
      const svgX = (e.clientX - rect.left - pan.x) / zoom
      const svgY = (e.clientY - rect.top - pan.y) / zoom

      setNodePositions((prev) => ({
        ...prev,
        [draggingNodeId]: { x: Math.round(svgX), y: Math.round(svgY) },
      }))
    }
  }

  const handleMouseUpCanvas = () => {
    setIsPanning(false)
    setDraggingNodeId(null)
  }

  const resetView = () => {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }

  // Cross-workspace navigation from graph node
  const handleOpenNodeTarget = (node) => {
    if (!node) return
    if (node.type === "Document" && node.doc_id) {
      onNavigateToDoc ? onNavigateToDoc(node.doc_id) : onNavigateToBrainstorm?.(node.label)
    } else if (node.type === "Startup Idea" && node.idea_id) {
      onNavigateToIdea ? onNavigateToIdea(node.idea_id) : onNavigateToBrainstorm?.(node.label)
    } else if (node.type === "Framework") {
      onNavigateToTrending ? onNavigateToTrending("frameworks") : onNavigateToBrainstorm?.(node.label)
    } else {
      onNavigateToBrainstorm?.(`Investigate concept: ${node.label}`)
    }
  }

  return (
    <div className="obsidian-graph-page">
      {/* Top Controls Header */}
      <div className="obsidian-graph-toolbar">
        <div className="obsidian-graph-toolbar__left">
          <div className="obsidian-graph-toolbar__title">
            <GraphIcon size={16} color="var(--obsidian-accent, #A78BFA)" />
            <span>GRAPH EXPLORER</span>
            <span className="obsidian-badge-sm">{nodes.length} Nodes · {edges.length} Edges</span>
          </div>

          {/* Mode Switch: Global vs Local */}
          <div className="obsidian-graph-mode-toggle">
            <button
              type="button"
              className={`obsidian-mode-btn ${graphMode === "global" ? "is-active" : ""}`}
              onClick={() => setGraphMode("global")}
            >
              Global Graph
            </button>
            <button
              type="button"
              className={`obsidian-mode-btn ${graphMode === "local" ? "is-active" : ""}`}
              onClick={() => setGraphMode("local")}
              title="Focus on local neighborhood of active node"
            >
              Local Graph {selectedNode ? `(${selectedNode.label.slice(0, 15)}...)` : ""}
            </button>
          </div>

          {/* Local Depth Slider */}
          {graphMode === "local" && (
            <div className="obsidian-graph-depth">
              <span className="obsidian-graph-depth__label">Depth:</span>
              {[1, 2, 3].map((d) => (
                <button
                  key={d}
                  type="button"
                  className={`obsidian-depth-btn ${localDepth === d ? "is-active" : ""}`}
                  onClick={() => setLocalDepth(d)}
                >
                  {d}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Search & Filter Controls */}
        <div className="obsidian-graph-toolbar__right">
          {/* Real-time search */}
          <div className="obsidian-graph-search">
            <SearchIcon size={12} color="var(--obsidian-text-faint, #727681)" />
            <input
              type="text"
              className="obsidian-graph-search__input"
              placeholder="Search nodes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="obsidian-graph-search__clear"
                onClick={() => setSearchQuery("")}
              >
                <XIcon size={11} />
              </button>
            )}
          </div>

          {/* Filter by node type */}
          <select
            className="obsidian-select-sm"
            value={selectedTypeFilter}
            onChange={(e) => setSelectedTypeFilter(e.target.value)}
          >
            {ENTITY_TYPE_FILTERS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>

          {/* Sync Button */}
          <button
            type="button"
            className="obsidian-icon-btn"
            onClick={handleSyncGraph}
            title="Refresh Knowledge Graph"
          >
            <RefreshIcon size={14} spinning={isSyncing} />
          </button>
        </div>
      </div>

      {/* Main Graph Content Body: Canvas + Node Inspector */}
      <div className="obsidian-graph-body">
        {graphLoading ? (
          <div className="obsidian-graph-loading">
            <Skeleton variant="title" />
            <Skeleton variant="card" lines={6} />
          </div>
        ) : graphError ? (
          <ErrorState
            title="Graph Explorer Error"
            message={graphError}
            onRetry={handleSyncGraph}
          />
        ) : (
          <div
            className="obsidian-graph-canvas-wrap"
            onWheel={handleWheel}
            onMouseDown={handleMouseDownCanvas}
            onMouseMove={handleMouseMoveCanvas}
            onMouseUp={handleMouseUpCanvas}
            onMouseLeave={handleMouseUpCanvas}
          >
            {/* Zoom / Pan Controls Overlay */}
            <div className="obsidian-graph-controls-overlay">
              <button
                type="button"
                className="obsidian-zoom-btn"
                onClick={() => setZoom((z) => Math.min(2.5, z * 1.15))}
                title="Zoom In"
              >
                +
              </button>
              <button
                type="button"
                className="obsidian-zoom-btn"
                onClick={() => setZoom((z) => Math.max(0.4, z * 0.85))}
                title="Zoom Out"
              >
                −
              </button>
              <button
                type="button"
                className="obsidian-zoom-btn"
                onClick={resetView}
                title="Reset View (100%)"
              >
                1:1
              </button>
            </div>

            {/* SVG Interactive Canvas */}
            <svg
              ref={svgRef}
              className="obsidian-graph-canvas"
              viewBox="0 0 1000 600"
              role="img"
              aria-label={`Interactive knowledge graph with ${nodes.length} nodes and ${edges.length} relationships`}
            >
              <defs>
                <radialGradient id="graphGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="rgba(167, 139, 250, 0.18)" />
                  <stop offset="100%" stopColor="transparent" />
                </radialGradient>
              </defs>

              <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                <circle cx="500" cy="300" r="320" fill="url(#graphGlow)" pointerEvents="none" />

                {/* Edges */}
                {edges.map((e, idx) => {
                  const source = nodeMap.get(e.from)
                  const target = nodeMap.get(e.to)
                  if (!source || !target) return null

                  const isDirect =
                    selectedNode && (selectedNode.id === e.from || selectedNode.id === e.to)
                  const isHovered =
                    hoveredNode && (hoveredNode.id === e.from || hoveredNode.id === e.to)
                  const isHighlighted = Boolean(isDirect || isHovered)
                  const isDimmed = Boolean((selectedNode || hoveredNode) && !isHighlighted)

                  const midX = (source.x + target.x) / 2
                  const midY = (source.y + target.y) / 2

                  return (
                    <g key={idx} className={`obsidian-edge ${isDimmed ? "is-dimmed" : ""}`}>
                      <line
                        x1={source.x}
                        y1={source.y}
                        x2={target.x}
                        y2={target.y}
                        stroke={isHighlighted ? "var(--obsidian-accent, #A78BFA)" : "rgba(255, 255, 255, 0.15)"}
                        strokeWidth={isHighlighted ? "2" : "1"}
                        strokeDasharray={isHighlighted ? "none" : "3 3"}
                      />
                      {isHighlighted && e.label && (
                        <g transform={`translate(${midX}, ${midY})`}>
                          <rect
                            x={-e.label.length * 3.5 - 6}
                            y={-8}
                            width={e.label.length * 7 + 12}
                            height={16}
                            rx={3}
                            fill="#17181c"
                            stroke="rgba(167, 139, 250, 0.4)"
                            strokeWidth="1"
                          />
                          <text
                            y="3.5"
                            textAnchor="middle"
                            fill="#e6e7eb"
                            fontSize="8.5"
                            fontFamily="var(--font-mono)"
                            fontWeight="600"
                          >
                            {e.label}
                          </text>
                        </g>
                      )}
                    </g>
                  )
                })}

                {/* Nodes */}
                {nodes.map((n) => {
                  const pos = nodeMap.get(n.id) || { x: n.x, y: n.y }
                  const isSelected = selectedNode?.id === n.id
                  const isHovered = hoveredNode?.id === n.id
                  const isNeighbor = connectedInfo.neighborIds.has(n.id)
                  const isMatch = matchingNodeIds ? matchingNodeIds.has(n.id) : true
                  const isDimmed = Boolean(
                    (selectedNode && !isSelected && !isNeighbor) ||
                    (matchingNodeIds && !isMatch)
                  )

                  const radius = Math.min(22, Math.max(10, 8 + (n.connections_count || 1) * 2))
                  const shortLabel = n.label.length > 22 ? `${n.label.slice(0, 20)}...` : n.label

                  return (
                    <g
                      key={n.id}
                      transform={`translate(${pos.x}, ${pos.y})`}
                      className={`obsidian-node ${isSelected ? "is-selected" : ""} ${isDimmed ? "is-dimmed" : ""}`}
                      onClick={() => setSelectedNode(n)}
                      onMouseEnter={() => setHoveredNode(n)}
                      onMouseLeave={() => setHoveredNode(null)}
                      onMouseDown={(e) => {
                        e.stopPropagation()
                        setDraggingNodeId(n.id)
                      }}
                      style={{ cursor: "pointer" }}
                    >
                      {/* Node Halo */}
                      {isSelected && (
                        <circle
                          r={radius + 8}
                          fill="none"
                          stroke={n.color || "var(--obsidian-accent, #A78BFA)"}
                          strokeWidth="2"
                          opacity="0.6"
                          className="obsidian-pulse-ring"
                        />
                      )}

                      {/* Main Node Body */}
                      <circle
                        r={radius}
                        fill="#1c1e24"
                        stroke={isSelected ? "#ffffff" : n.color || "#a78bfa"}
                        strokeWidth={isSelected ? "2.5" : "1.5"}
                      />
                      <circle r={Math.max(3, radius * 0.4)} fill={n.color || "#a78bfa"} />

                      {/* Node Label */}
                      <text
                        y={radius + 12}
                        textAnchor="middle"
                        fill={isSelected ? "#ffffff" : "var(--obsidian-text, #e6e7eb)"}
                        fontSize="9.5"
                        fontWeight={isSelected ? "700" : "500"}
                        fontFamily="var(--font-sans)"
                        className="obsidian-node-text"
                      >
                        {shortLabel}
                      </text>
                    </g>
                  )
                })}
              </g>
            </svg>
          </div>
        )}

        {/* Selected Node Inspector Drawer (Right Pane) */}
        {selectedNode && (
          <aside className="obsidian-graph-inspector">
            <div className="obsidian-graph-inspector__header">
              <span className="obsidian-graph-inspector__type-tag" style={{ color: selectedNode.color }}>
                {selectedNode.type}
              </span>
              <button
                type="button"
                className="obsidian-icon-btn"
                onClick={() => setSelectedNode(null)}
                title="Close Inspector"
              >
                <XIcon size={13} />
              </button>
            </div>

            <div className="obsidian-graph-inspector__content">
              <h3 className="obsidian-graph-inspector__title">{selectedNode.label}</h3>

              {selectedNode.description && (
                <p className="obsidian-graph-inspector__desc">{selectedNode.description}</p>
              )}

              {/* Node Metadata Cards */}
              <div className="obsidian-graph-inspector__meta">
                <div className="obsidian-inspector__row">
                  <span>Category</span>
                  <span className="obsidian-inspector__value">{selectedNode.category || "General"}</span>
                </div>
                <div className="obsidian-inspector__row">
                  <span>Connections</span>
                  <span className="obsidian-inspector__value obsidian-inspector__value--accent">
                    {selectedNode.connections_count || connectedInfo.neighborIds.size} edges
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="obsidian-graph-inspector__actions">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => handleOpenNodeTarget(selectedNode)}
                >
                  {selectedNode.type === "Document" && "Open in Knowledge Vault →"}
                  {selectedNode.type === "Startup Idea" && "Open in Idea Vault →"}
                  {selectedNode.type === "Framework" && "Explore Tech Framework →"}
                  {selectedNode.type !== "Document" &&
                    selectedNode.type !== "Startup Idea" &&
                    selectedNode.type !== "Framework" &&
                    "Research in Deep Agent →"}
                </Button>

                {graphMode === "global" ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setGraphMode("local")
                      setLocalDepth(1)
                    }}
                  >
                    Focus Local Graph
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setGraphMode("global")}
                  >
                    Return to Global Graph
                  </Button>
                )}
              </div>

              {/* Connected Neighbors List */}
              <div className="obsidian-graph-inspector__neighbors">
                <span className="obsidian-inspector__label">
                  CONNECTED NODES ({connectedInfo.neighborIds.size})
                </span>

                <div className="obsidian-graph-inspector__neighbor-list">
                  {connectedInfo.outgoing.map((out, idx) => (
                    <div
                      key={`out-${idx}`}
                      className="obsidian-neighbor-item"
                      onClick={() => out.node && setSelectedNode(out.node)}
                    >
                      <span className="obsidian-neighbor-arrow">→</span>
                      <span className="obsidian-neighbor-name">{out.node?.label || out.id}</span>
                      <span className="obsidian-neighbor-rel">{out.label}</span>
                    </div>
                  ))}

                  {connectedInfo.incoming.map((inc, idx) => (
                    <div
                      key={`inc-${idx}`}
                      className="obsidian-neighbor-item"
                      onClick={() => inc.node && setSelectedNode(inc.node)}
                    >
                      <span className="obsidian-neighbor-arrow">←</span>
                      <span className="obsidian-neighbor-name">{inc.node?.label || inc.id}</span>
                      <span className="obsidian-neighbor-rel">{inc.label}</span>
                    </div>
                  ))}

                  {connectedInfo.neighborIds.size === 0 && (
                    <div className="obsidian-text-faint">Isolated node without explicit connections.</div>
                  )}
                </div>
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  )
}
