import React, { useState } from "react"
import {
  CheckCircleIcon,
  ClockIcon,
  AlertCircleIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  FilterIcon,
  TerminalIcon,
} from "../common/Icons"

export function AgentDAGViewer({ plan, todos = [], onSelectTask, selectedTaskId }) {
  const [statusFilter, setStatusFilter] = useState("all")
  const [expandedTasks, setExpandedTasks] = useState({})

  const toggleTaskExpand = (id) => {
    setExpandedTasks((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const filteredTodos = todos.filter((t) => {
    if (statusFilter === "all") return true
    return (t.status || "pending").toLowerCase() === statusFilter.toLowerCase()
  })

  const counts = {
    total: todos.length,
    completed: todos.filter((t) => (t.status || "").toLowerCase() === "completed").length,
    in_progress: todos.filter((t) => (t.status || "").toLowerCase() === "in_progress" || (t.status || "").toLowerCase() === "executing").length,
    blocked: todos.filter((t) => (t.status || "").toLowerCase() === "blocked").length,
    failed: todos.filter((t) => (t.status || "").toLowerCase() === "failed").length,
    pending: todos.filter((t) => !(t.status) || (t.status || "").toLowerCase() === "pending").length,
  }

  const getStatusBadge = (status = "pending") => {
    const s = status.toLowerCase()
    switch (s) {
      case "completed":
        return <span className="dag-status-badge is-completed"><CheckCircleIcon size={12} /> Done</span>
      case "in_progress":
      case "executing":
        return <span className="dag-status-badge is-in-progress"><ClockIcon size={12} className="spin-slow" /> Running</span>
      case "blocked":
        return <span className="dag-status-badge is-blocked"><AlertCircleIcon size={12} /> Blocked</span>
      case "failed":
        return <span className="dag-status-badge is-failed"><AlertCircleIcon size={12} /> Failed</span>
      default:
        return <span className="dag-status-badge is-pending"><ClockIcon size={12} /> Pending</span>
    }
  }

  return (
    <div className="agent-dag-viewer">
      {/* Plan Header */}
      {plan && (
        <div className="agent-dag-header">
          <div className="agent-dag-header__title">
            <span className="agent-dag-header__badge">Execution Plan · Rev {plan.revision || 1}</span>
            {plan.strategy && <p className="agent-dag-header__strategy">{plan.strategy}</p>}
          </div>
        </div>
      )}

      {/* Filter and stats bar */}
      <div className="agent-dag-filters">
        <div className="agent-dag-filters__pills">
          <button
            type="button"
            className={`dag-filter-btn ${statusFilter === "all" ? "is-active" : ""}`}
            onClick={() => setStatusFilter("all")}
          >
            All ({counts.total})
          </button>
          <button
            type="button"
            className={`dag-filter-btn is-completed ${statusFilter === "completed" ? "is-active" : ""}`}
            onClick={() => setStatusFilter("completed")}
          >
            Completed ({counts.completed})
          </button>
          <button
            type="button"
            className={`dag-filter-btn is-in-progress ${statusFilter === "in_progress" ? "is-active" : ""}`}
            onClick={() => setStatusFilter("in_progress")}
          >
            In-Progress ({counts.in_progress})
          </button>
          {counts.blocked > 0 && (
            <button
              type="button"
              className={`dag-filter-btn is-blocked ${statusFilter === "blocked" ? "is-active" : ""}`}
              onClick={() => setStatusFilter("blocked")}
            >
              Blocked ({counts.blocked})
            </button>
          )}
          {counts.failed > 0 && (
            <button
              type="button"
              className={`dag-filter-btn is-failed ${statusFilter === "failed" ? "is-active" : ""}`}
              onClick={() => setStatusFilter("failed")}
            >
              Failed ({counts.failed})
            </button>
          )}
          <button
            type="button"
            className={`dag-filter-btn is-pending ${statusFilter === "pending" ? "is-active" : ""}`}
            onClick={() => setStatusFilter("pending")}
          >
            Pending ({counts.pending})
          </button>
        </div>
      </div>

      {/* Task List (DAG Steps) */}
      <div className="agent-dag-list">
        {filteredTodos.length === 0 ? (
          <div className="agent-dag-empty">
            <p>No tasks found for current filter.</p>
          </div>
        ) : (
          filteredTodos.map((task, idx) => {
            const isExpanded = Boolean(expandedTasks[task.id])
            const isSelected = selectedTaskId === task.id
            const deps = Array.isArray(task.dependencies) ? task.dependencies : []

            return (
              <div
                key={task.id || idx}
                className={`agent-dag-item is-${task.status || "pending"} ${isSelected ? "is-selected" : ""}`}
                onClick={() => onSelectTask?.(task)}
              >
                <div className="agent-dag-item__top">
                  <button
                    type="button"
                    className="agent-dag-item__expander"
                    onClick={(e) => {
                      e.stopPropagation()
                      toggleTaskExpand(task.id)
                    }}
                    title={isExpanded ? "Collapse" : "Expand"}
                  >
                    {isExpanded ? <ChevronDownIcon size={14} /> : <ChevronRightIcon size={14} />}
                  </button>

                  <div className="agent-dag-item__meta">
                    <span className="agent-dag-item__id">T{idx + 1}</span>
                    {task.priority && (
                      <span className={`agent-dag-item__priority is-p${task.priority}`}>
                        P{task.priority}
                      </span>
                    )}
                  </div>

                  <span className="agent-dag-item__title">{task.title}</span>

                  <div className="agent-dag-item__status">
                    {getStatusBadge(task.status)}
                  </div>
                </div>

                {/* Sub details: agent, dependencies */}
                <div className="agent-dag-item__chips">
                  {task.assigned_agent_id && (
                    <span className="agent-dag-chip">
                      <TerminalIcon size={11} />
                      Agent: <code>{task.assigned_agent_id}</code>
                    </span>
                  )}
                  {deps.length > 0 && (
                    <span className="agent-dag-chip is-deps">
                      Depends on: {deps.join(", ")}
                    </span>
                  )}
                </div>

                {/* Expanded details */}
                {isExpanded && (
                  <div className="agent-dag-item__details">
                    {task.description && (
                      <p className="agent-dag-item__desc">{task.description}</p>
                    )}
                    {task.notes && (
                      <div className="agent-dag-item__notes">
                        <span className="dag-notes-label">Execution Notes:</span>
                        <pre>{task.notes}</pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
