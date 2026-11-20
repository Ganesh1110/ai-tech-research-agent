import React, { useState, useEffect, useMemo } from "react"
import {
  BrainIcon,
  SearchIcon,
  PlusIcon,
  RefreshIcon,
  ShieldCheckIcon,
  CheckCircleIcon,
  AlertCircleIcon,
  ClockIcon,
  FileTextIcon,
  TrashIcon,
  ExternalLinkIcon,
  XIcon,
} from "../common/Icons"
import {
  fetchAgentMemories,
  fetchAgentMemoryStats,
  createAgentMemory,
  updateAgentMemory,
  promoteAgentMemory,
  deleteAgentMemory,
} from "../../services/api"
import { formatUtcDateTime } from "../../utils/date"

export function AgentMemoryView({ onSelectRun }) {
  const [memories, setMemories] = useState([])
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // Filters
  const [selectedType, setSelectedType] = useState("all")
  const [selectedTrust, setSelectedTrust] = useState("all")
  const [selectedStatus, setSelectedStatus] = useState("active")
  const [searchQuery, setSearchQuery] = useState("")

  // Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [editingMemory, setEditingMemory] = useState(null)
  const [actionLoadingId, setActionLoadingId] = useState(null)

  // New Memory Form State
  const [newTitle, setNewTitle] = useState("")
  const [newContent, setNewContent] = useState("")
  const [newType, setNewType] = useState("semantic")
  const [newTrust, setNewTrust] = useState("user_approved")
  const [newImportance, setNewImportance] = useState(0.8)
  const [newTags, setNewTags] = useState("")
  const [newEvidenceUrls, setNewEvidenceUrls] = useState("")

  const loadData = async () => {
    setLoading(true)
    setError(null)
    try {
      const [memRes, statsRes] = await Promise.all([
        fetchAgentMemories({
          memoryType: selectedType === "all" ? null : selectedType,
          trustLevel: selectedTrust === "all" ? null : selectedTrust,
          status: selectedStatus === "all" ? null : selectedStatus,
          search: searchQuery.trim() || null,
          limit: 100,
        }),
        fetchAgentMemoryStats(),
      ])
      setMemories(memRes.memories || [])
      setStats(statsRes)
    } catch (err) {
      console.error("Failed to load agent memory:", err)
      setError(err.message || "Failed to load agent memories")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [selectedType, selectedTrust, selectedStatus, searchQuery])

  const handlePromote = async (memoryId) => {
    setActionLoadingId(memoryId)
    try {
      await promoteAgentMemory(memoryId)
      await loadData()
    } catch (err) {
      alert("Failed to promote memory: " + (err.message || err))
    } finally {
      setActionLoadingId(null)
    }
  }

  const handleArchive = async (memoryId) => {
    if (!window.confirm("Archive this memory record?")) return
    setActionLoadingId(memoryId)
    try {
      await deleteAgentMemory(memoryId, true)
      await loadData()
    } catch (err) {
      alert("Failed to archive memory: " + (err.message || err))
    } finally {
      setActionLoadingId(null)
    }
  }

  const handleDelete = async (memoryId) => {
    if (!window.confirm("Permanently delete this memory record from the database?")) return
    setActionLoadingId(memoryId)
    try {
      await deleteAgentMemory(memoryId, false)
      await loadData()
    } catch (err) {
      alert("Failed to delete memory: " + (err.message || err))
    } finally {
      setActionLoadingId(null)
    }
  }

  const handleCreateSubmit = async (e) => {
    e.preventDefault()
    if (!newTitle.trim() || !newContent.trim()) {
      alert("Title and content are required")
      return
    }
    try {
      await createAgentMemory({
        title: newTitle.trim(),
        content: newContent.trim(),
        memory_type: newType,
        trust_level: newTrust,
        importance: parseFloat(newImportance) || 0.8,
        tags: newTags.split(",").map((t) => t.trim()).filter(Boolean),
        evidence_urls: newEvidenceUrls.split("\n").map((u) => u.trim()).filter(Boolean),
      })
      setIsCreateModalOpen(false)
      setNewTitle("")
      setNewContent("")
      setNewTags("")
      setNewEvidenceUrls("")
      await loadData()
    } catch (err) {
      alert("Failed to create memory: " + (err.message || err))
    }
  }

  const handleEditSubmit = async (e) => {
    e.preventDefault()
    if (!editingMemory) return
    try {
      await updateAgentMemory(editingMemory.memory_id, {
        title: editingMemory.title,
        content: editingMemory.content,
        importance: parseFloat(editingMemory.importance) || 0.5,
        status: editingMemory.status,
        tags: Array.isArray(editingMemory.tags)
          ? editingMemory.tags
          : String(editingMemory.tags || "").split(",").map((t) => t.trim()).filter(Boolean),
      })
      setEditingMemory(null)
      await loadData()
    } catch (err) {
      alert("Failed to update memory: " + (err.message || err))
    }
  }

  return (
    <div className="agent-memory-view">
      {/* Header */}
      <div className="agent-memory-header">
        <div>
          <div className="agent-memory-title-row">
            <BrainIcon size={18} color="var(--obsidian-accent, #A78BFA)" />
            <h4>Persistent Agent Memory Engine</h4>
          </div>
          <p className="agent-memory-sub">
            Episodic, Semantic, Procedural & Working Context. Multi-factor ranked memories injected into autonomous agent runs.
          </p>
        </div>
        <div className="agent-memory-header-actions">
          <button
            type="button"
            className="obsidian-btn-sm obsidian-btn-sm--accent"
            onClick={() => setIsCreateModalOpen(true)}
            title="Add user-approved fact or project constraint"
          >
            <PlusIcon size={13} />
            <span>New Memory</span>
          </button>
          <button
            type="button"
            className="obsidian-icon-btn"
            onClick={loadData}
            title="Refresh memories"
            disabled={loading}
          >
            <RefreshIcon size={14} spinning={loading} />
          </button>
        </div>
      </div>

      {/* Stats Cards */}
      {stats && (
        <div className="agent-memory-stats-grid">
          <div className="agent-memory-stat-card">
            <span className="agent-memory-stat-num">{stats.total_memories}</span>
            <span className="agent-memory-stat-lbl">Total Memories</span>
          </div>
          <div className="agent-memory-stat-card is-user-approved">
            <span className="agent-memory-stat-num">{stats.user_approved_count}</span>
            <span className="agent-memory-stat-lbl">User-Approved Facts</span>
          </div>
          <div className="agent-memory-stat-card is-verified">
            <span className="agent-memory-stat-num">{stats.verified_evidence_count}</span>
            <span className="agent-memory-stat-lbl">Verified Evidence</span>
          </div>
          <div className="agent-memory-stat-card">
            <span className="agent-memory-stat-num">{stats.active_count}</span>
            <span className="agent-memory-stat-lbl">Active in Context</span>
          </div>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="agent-memory-toolbar">
        {/* Category Tabs */}
        <div className="agent-memory-type-tabs">
          {[
            { id: "all", label: "All Types" },
            { id: "semantic", label: "Semantic Facts" },
            { id: "episodic", label: "Episodic Runs" },
            { id: "procedural", label: "Workflow Recipes" },
            { id: "working", label: "Working Context" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`agent-memory-tab ${selectedType === tab.id ? "is-active" : ""}`}
              onClick={() => setSelectedType(tab.id)}
            >
              {tab.label}
              {stats?.by_type?.[tab.id] != null && (
                <span className="agent-memory-tab-count">{stats.by_type[tab.id]}</span>
              )}
            </button>
          ))}
        </div>

        {/* Filters & Search */}
        <div className="agent-memory-filter-row">
          <div className="agent-memory-search-wrap">
            <SearchIcon size={14} color="var(--obsidian-muted, #727681)" />
            <input
              type="text"
              placeholder="Search memories by keyword..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="agent-memory-search-input"
            />
          </div>

          <select
            className="agent-memory-select"
            value={selectedTrust}
            onChange={(e) => setSelectedTrust(e.target.value)}
            title="Filter by trust level"
          >
            <option value="all">All Trust Levels</option>
            <option value="user_approved">User Approved</option>
            <option value="verified_evidence">Verified Evidence</option>
            <option value="agent_assumption">Agent Assumption</option>
          </select>

          <select
            className="agent-memory-select"
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            title="Filter by status"
          >
            <option value="active">Active Only</option>
            <option value="archived">Archived</option>
            <option value="superseded">Superseded</option>
            <option value="all">All Statuses</option>
          </select>
        </div>
      </div>

      {/* Memory List */}
      <div className="agent-memory-list-wrap">
        {loading ? (
          <div className="agent-memory-loading">
            <RefreshIcon size={18} spinning />
            <span>Scanning memory vector store and episodic records...</span>
          </div>
        ) : error ? (
          <div className="agent-memory-error">
            <p>{error}</p>
          </div>
        ) : memories.length === 0 ? (
          <div className="agent-memory-empty">
            <BrainIcon size={28} color="var(--obsidian-muted, #727681)" />
            <h5>No memories found</h5>
            <p>
              Autonomous runs will automatically extract episodic outcomes and verified technical knowledge. You can also add user-approved facts and guidelines above.
            </p>
          </div>
        ) : (
          <div className="agent-memory-grid">
            {memories.map((mem) => {
              const isUserApproved = mem.trust_level === "user_approved"
              const isVerified = mem.trust_level === "verified_evidence"
              const isActioning = actionLoadingId === mem.memory_id

              return (
                <div
                  key={mem.memory_id}
                  className={`agent-memory-card ${isUserApproved ? "is-user-approved" : isVerified ? "is-verified" : ""} ${mem.status !== "active" ? "is-inactive" : ""}`}
                >
                  <div className="agent-memory-card__head">
                    <div className="agent-memory-card__badges">
                      <span className={`agent-memory-trust-badge is-${mem.trust_level}`}>
                        {isUserApproved && <ShieldCheckIcon size={12} />}
                        {isVerified && <CheckCircleIcon size={12} />}
                        {mem.trust_level.replace("_", " ")}
                      </span>
                      <span className="agent-memory-type-pill">[{mem.memory_type}]</span>
                      {mem.status !== "active" && (
                        <span className={`agent-memory-status-badge is-${mem.status}`}>
                          {mem.status}
                        </span>
                      )}
                    </div>

                    <div className="agent-memory-card__scores">
                      <span className="agent-memory-score-tag" title="Relevance / Importance">
                        Imp: {(mem.importance * 100).toFixed(0)}%
                      </span>
                      <span className="agent-memory-score-tag" title="Confidence">
                        Conf: {(mem.confidence * 100).toFixed(0)}%
                      </span>
                    </div>
                  </div>

                  <h5 className="agent-memory-card__title">{mem.title}</h5>

                  <p className="agent-memory-card__content">{mem.content}</p>

                  {/* Metadata and provenance */}
                  <div className="agent-memory-card__meta">
                    {mem.source_run_id && (
                      <span
                        className="agent-memory-provenance-link"
                        onClick={() => onSelectRun?.(mem.source_run_id)}
                        title="View source agent run"
                      >
                        Run: {mem.source_run_id.slice(0, 14)}...
                      </span>
                    )}
                    <span className="agent-memory-meta-item">
                      Accessed: {mem.access_count}x
                    </span>
                    <span className="agent-memory-meta-item">
                      {formatUtcDateTime(mem.updated_at || mem.created_at, "Recent")}
                    </span>
                  </div>

                  {/* Tags */}
                  {Array.isArray(mem.tags) && mem.tags.length > 0 && (
                    <div className="agent-memory-tags">
                      {mem.tags.map((t, i) => (
                        <span key={i} className="agent-memory-tag">
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Evidence URLs */}
                  {Array.isArray(mem.evidence_urls) && mem.evidence_urls.length > 0 && (
                    <div className="agent-memory-evidence-list">
                      {mem.evidence_urls.slice(0, 2).map((url, i) => (
                        <a
                          key={i}
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="agent-memory-evidence-link"
                          title={url}
                        >
                          <ExternalLinkIcon size={11} />
                          <span>{url.replace(/^https?:\/\//, "").slice(0, 35)}...</span>
                        </a>
                      ))}
                    </div>
                  )}

                  {/* Card actions toolbar */}
                  <div className="agent-memory-card__actions">
                    {!isUserApproved && mem.status === "active" && (
                      <button
                        type="button"
                        className="agent-memory-action-btn is-promote"
                        onClick={() => handlePromote(mem.memory_id)}
                        disabled={isActioning}
                        title="Promote this observation to permanent user-approved truth"
                      >
                        <ShieldCheckIcon size={12} />
                        <span>Promote to Approved</span>
                      </button>
                    )}

                    <button
                      type="button"
                      className="agent-memory-action-btn"
                      onClick={() => setEditingMemory(mem)}
                      disabled={isActioning}
                      title="Edit memory content or tags"
                    >
                      <span>Edit</span>
                    </button>

                    {mem.status === "active" ? (
                      <button
                        type="button"
                        className="agent-memory-action-btn"
                        onClick={() => handleArchive(mem.memory_id)}
                        disabled={isActioning}
                        title="Archive this memory"
                      >
                        <span>Archive</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="agent-memory-action-btn is-danger"
                        onClick={() => handleDelete(mem.memory_id)}
                        disabled={isActioning}
                        title="Permanently delete from database"
                      >
                        <TrashIcon size={12} />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Quick Create Memory Modal */}
      {isCreateModalOpen && (
        <div className="obsidian-modal-backdrop" onClick={() => setIsCreateModalOpen(false)}>
          <div className="obsidian-modal" onClick={(e) => e.stopPropagation()}>
            <div className="obsidian-modal__header">
              <div className="obsidian-modal__title-group">
                <BrainIcon size={16} color="var(--obsidian-accent, #A78BFA)" />
                <h4>Add User-Approved Fact or Preference</h4>
              </div>
              <button
                type="button"
                className="obsidian-icon-btn"
                onClick={() => setIsCreateModalOpen(false)}
              >
                <XIcon size={14} />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="obsidian-modal__form">
              <div className="obsidian-modal__field">
                <label className="obsidian-modal__label">Fact / Guideline Title</label>
                <input
                  type="text"
                  className="obsidian-modal__input"
                  placeholder="e.g. Always use Tailwind with Vite for Frontend Blueprints"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  required
                />
              </div>

              <div className="obsidian-modal__field">
                <label className="obsidian-modal__label">Memory Content / Detail</label>
                <textarea
                  className="obsidian-modal__textarea"
                  rows={4}
                  placeholder="Detailed guidelines, technical constraints, or architectural facts that the Deep Agent must respect in future runs..."
                  value={newContent}
                  onChange={(e) => setNewContent(e.target.value)}
                  required
                />
              </div>

              <div className="obsidian-modal__row">
                <div className="obsidian-modal__field" style={{ flex: 1 }}>
                  <label className="obsidian-modal__label">Memory Type</label>
                  <select
                    className="obsidian-modal__input"
                    value={newType}
                    onChange={(e) => setNewType(e.target.value)}
                  >
                    <option value="semantic">Semantic (Fact / Constraint)</option>
                    <option value="procedural">Procedural (Workflow Pattern)</option>
                    <option value="episodic">Episodic (Outcome / Milestone)</option>
                  </select>
                </div>

                <div className="obsidian-modal__field" style={{ flex: 1 }}>
                  <label className="obsidian-modal__label">Importance (0.1 - 1.0)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    max="1.0"
                    className="obsidian-modal__input"
                    value={newImportance}
                    onChange={(e) => setNewImportance(e.target.value)}
                  />
                </div>
              </div>

              <div className="obsidian-modal__field">
                <label className="obsidian-modal__label">Tags (comma-separated)</label>
                <input
                  type="text"
                  className="obsidian-modal__input"
                  placeholder="architecture, frontend, constraint, preference"
                  value={newTags}
                  onChange={(e) => setNewTags(e.target.value)}
                />
              </div>

              <div className="obsidian-modal__field">
                <label className="obsidian-modal__label">Evidence URLs (one per line, optional)</label>
                <textarea
                  className="obsidian-modal__textarea"
                  rows={2}
                  placeholder="https://github.com/..."
                  value={newEvidenceUrls}
                  onChange={(e) => setNewEvidenceUrls(e.target.value)}
                />
              </div>

              <div className="obsidian-modal__actions">
                <button
                  type="button"
                  className="obsidian-btn-sm"
                  onClick={() => setIsCreateModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="obsidian-btn-sm obsidian-btn-sm--accent"
                >
                  Save Fact to Memory
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Memory Modal */}
      {editingMemory && (
        <div className="obsidian-modal-backdrop" onClick={() => setEditingMemory(null)}>
          <div className="obsidian-modal" onClick={(e) => e.stopPropagation()}>
            <div className="obsidian-modal__header">
              <div className="obsidian-modal__title-group">
                <BrainIcon size={16} color="var(--obsidian-accent, #A78BFA)" />
                <h4>Edit Agent Memory Record</h4>
              </div>
              <button
                type="button"
                className="obsidian-icon-btn"
                onClick={() => setEditingMemory(null)}
              >
                <XIcon size={14} />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="obsidian-modal__form">
              <div className="obsidian-modal__field">
                <label className="obsidian-modal__label">Title</label>
                <input
                  type="text"
                  className="obsidian-modal__input"
                  value={editingMemory.title}
                  onChange={(e) =>
                    setEditingMemory({ ...editingMemory, title: e.target.value })
                  }
                  required
                />
              </div>

              <div className="obsidian-modal__field">
                <label className="obsidian-modal__label">Content</label>
                <textarea
                  className="obsidian-modal__textarea"
                  rows={4}
                  value={editingMemory.content}
                  onChange={(e) =>
                    setEditingMemory({ ...editingMemory, content: e.target.value })
                  }
                  required
                />
              </div>

              <div className="obsidian-modal__row">
                <div className="obsidian-modal__field" style={{ flex: 1 }}>
                  <label className="obsidian-modal__label">Importance (0.1 - 1.0)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    max="1.0"
                    className="obsidian-modal__input"
                    value={editingMemory.importance}
                    onChange={(e) =>
                      setEditingMemory({
                        ...editingMemory,
                        importance: parseFloat(e.target.value) || 0.5,
                      })
                    }
                  />
                </div>

                <div className="obsidian-modal__field" style={{ flex: 1 }}>
                  <label className="obsidian-modal__label">Status</label>
                  <select
                    className="obsidian-modal__input"
                    value={editingMemory.status}
                    onChange={(e) =>
                      setEditingMemory({ ...editingMemory, status: e.target.value })
                    }
                  >
                    <option value="active">Active</option>
                    <option value="archived">Archived</option>
                    <option value="superseded">Superseded</option>
                  </select>
                </div>
              </div>

              <div className="obsidian-modal__actions">
                <button
                  type="button"
                  className="obsidian-btn-sm"
                  onClick={() => setEditingMemory(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="obsidian-btn-sm obsidian-btn-sm--accent"
                >
                  Update Memory
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
