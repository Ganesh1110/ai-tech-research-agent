import React, { useState, useEffect } from "react"
import {
  SearchIcon,
  RefreshIcon,
  TerminalIcon,
  CheckCircleIcon,
  ClockIcon,
  AlertCircleIcon,
  FolderIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
} from "../common/Icons"
import { fetchDeepAgentRuns } from "../../services/api"

export function AgentRunsHistory({ onSelectRun, onExportToVault, activeRunId }) {
  const [runs, setRuns] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [totalCount, setTotalCount] = useState(0)

  const loadRuns = async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await fetchDeepAgentRuns({ limit: 100 })
      setRuns(data.runs || [])
      setTotalCount(data.total || 0)
    } catch (err) {
      console.error("Failed to fetch deep agent runs", err)
      setError(err.message || "Failed to load agent runs")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadRuns()
  }, [])

  const filteredRuns = runs.filter((r) => {
    if (statusFilter !== "all" && (r.status || "").toLowerCase() !== statusFilter.toLowerCase()) {
      return false
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      const matchObj = (r.objective || "").toLowerCase().includes(q)
      const matchId = (r.run_id || "").toLowerCase().includes(q)
      if (!matchObj && !matchId) return false
    }
    return true
  })

  const getStatusBadge = (status = "unknown") => {
    const s = status.toLowerCase()
    switch (s) {
      case "completed":
        return <span className="run-badge is-completed"><CheckCircleIcon size={11} /> Completed</span>
      case "executing":
      case "in_progress":
        return <span className="run-badge is-executing"><ClockIcon size={11} className="spin-slow" /> Executing</span>
      case "awaiting_approval":
        return <span className="run-badge is-approval"><AlertCircleIcon size={11} /> Approval Needed</span>
      case "failed":
        return <span className="run-badge is-failed"><AlertCircleIcon size={11} /> Failed</span>
      case "interrupted":
        return <span className="run-badge is-interrupted">Interrupted</span>
      default:
        return <span className="run-badge is-default">{status}</span>
    }
  }

  return (
    <div className="agent-runs-history">
      <div className="agent-runs-history__top">
        <div className="agent-runs-history__heading">
          <h4>Agent Execution Runs</h4>
          <span className="agent-runs-count">{totalCount} total runs recorded</span>
        </div>
        <button
          type="button"
          className="obsidian-icon-btn"
          onClick={loadRuns}
          title="Refresh run history"
          disabled={loading}
        >
          <RefreshIcon size={14} spinning={loading} />
        </button>
      </div>

      {/* Search and Filters */}
      <div className="agent-runs-toolbar">
        <div className="agent-runs-search">
          <SearchIcon size={14} />
          <input
            type="text"
            placeholder="Search runs by objective or ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="clear-search-btn"
              onClick={() => setSearchQuery("")}
            >
              ×
            </button>
          )}
        </div>

        <div className="agent-runs-filter-pills">
          {["all", "completed", "executing", "failed", "interrupted"].map((status) => (
            <button
              key={status}
              type="button"
              className={`agent-run-filter-pill ${statusFilter === status ? "is-active" : ""}`}
              onClick={() => setStatusFilter(status)}
            >
              {status.charAt(0).toUpperCase() + status.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Runs Table / Cards */}
      <div className="agent-runs-container">
        {loading ? (
          <div className="agent-runs-loading">
            <RefreshIcon size={20} spinning />
            <p>Loading agent execution history...</p>
          </div>
        ) : error ? (
          <div className="agent-runs-error">
            <p>{error}</p>
            <button type="button" className="obsidian-btn obsidian-btn--subtle" onClick={loadRuns}>
              Retry
            </button>
          </div>
        ) : filteredRuns.length === 0 ? (
          <div className="agent-runs-empty">
            <p>No agent runs match the selected criteria.</p>
          </div>
        ) : (
          <div className="agent-runs-list">
            {filteredRuns.map((r) => {
              const isActive = activeRunId === r.run_id
              const createdDate = r.created_at ? new Date(r.created_at).toLocaleString() : "Recent"

              return (
                <div
                  key={r.run_id}
                  className={`agent-run-card ${isActive ? "is-active" : ""}`}
                  onClick={() => onSelectRun?.(r.run_id)}
                >
                  <div className="agent-run-card__header">
                    <div className="agent-run-card__id obsidian-mono">
                      <TerminalIcon size={12} />
                      <span>{r.run_id}</span>
                    </div>
                    {getStatusBadge(r.status)}
                  </div>

                  <p className="agent-run-card__objective">
                    {r.objective}
                  </p>

                  <div className="agent-run-card__footer">
                    <div className="agent-run-card__meta">
                      <span>{r.total_steps || 0} steps</span>
                      <span>·</span>
                      <span>{r.sub_agents_count || 0} sub-agents</span>
                      <span>·</span>
                      <span>{r.sources_count || 0} sources</span>
                      <span>·</span>
                      <span className="agent-run-card__date">{createdDate}</span>
                    </div>

                    <div className="agent-run-card__actions" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="agent-run-action-btn"
                        onClick={() => onExportToVault?.(r.run_id, r.objective)}
                        title="Export this run as an Obsidian Markdown note in Knowledge Vault"
                      >
                        <FolderIcon size={12} />
                        <span>Save to Vault</span>
                      </button>
                      <button
                        type="button"
                        className="agent-run-action-btn is-primary"
                        onClick={() => onSelectRun?.(r.run_id)}
                      >
                        <span>Inspect</span>
                        <ChevronRightIcon size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
