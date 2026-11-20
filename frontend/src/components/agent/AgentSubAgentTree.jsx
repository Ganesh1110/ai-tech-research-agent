import React from "react"
import {
  BrainIcon,
  TerminalIcon,
  CheckCircleIcon,
  ClockIcon,
  AlertCircleIcon,
  MetricsIcon,
} from "../common/Icons"

export function AgentSubAgentTree({ subAgents = [], supervisor = null, usageByAgent = {} }) {
  const getSubAgentStatus = (status = "active") => {
    switch (status.toLowerCase()) {
      case "completed":
        return <span className="agent-badge is-completed"><CheckCircleIcon size={12} /> Completed</span>
      case "active":
      case "running":
        return <span className="agent-badge is-running"><ClockIcon size={12} className="spin-slow" /> Active</span>
      case "failed":
        return <span className="agent-badge is-failed"><AlertCircleIcon size={12} /> Failed</span>
      default:
        return <span className="agent-badge is-idle">{status}</span>
    }
  }

  return (
    <div className="agent-subagents-view">
      <div className="agent-subagents-header">
        <h4>Sub-Agent Orchestration & Hierarchy</h4>
        <span className="agent-subagents-count">{subAgents.length + 1} Agents in Hierarchy</span>
      </div>

      {/* Root: Deep Agent Supervisor */}
      <div className="agent-hierarchy-tree">
        <div className="agent-node is-supervisor">
          <div className="agent-node__icon">
            <BrainIcon size={18} />
          </div>
          <div className="agent-node__content">
            <div className="agent-node__top">
              <span className="agent-node__role">Lead Supervisor</span>
              <span className="agent-node__type">Deep Agent 2.0 Core</span>
              <span className="agent-badge is-supervisor">Root Coordinator</span>
            </div>
            <p className="agent-node__desc">
              Owns top-level goal decomposition, dynamic DAG replanning, tool execution policies, and human approval checkpoints.
            </p>
          </div>
        </div>

        {/* Children: Specialists */}
        <div className="agent-hierarchy-children">
          {subAgents.length === 0 ? (
            <div className="agent-no-subagents">
              <p>No specialist sub-agents dispatched for this run. Execution handled directly by the Root Supervisor.</p>
            </div>
          ) : (
            subAgents.map((sa, idx) => {
              const agentId = sa.agent_id || sa.id || `agent-${idx}`
              const usage = usageByAgent[agentId] || {}
              const tokens = usage.total_tokens ?? sa.tokens_used
              const cost = usage.estimated_api_cost_usd ?? sa.cost_usd

              return (
                <div key={agentId} className="agent-node is-specialist">
                  <div className="agent-node__branch-line" aria-hidden="true" />
                  <div className="agent-node__icon">
                    <TerminalIcon size={16} />
                  </div>
                  <div className="agent-node__content">
                    <div className="agent-node__top">
                      <span className="agent-node__role">{sa.role || "Specialist Agent"}</span>
                      <span className="agent-node__type obsidian-mono">
                        {sa.specialist_type || "autonomous_worker"}
                      </span>
                      {getSubAgentStatus(sa.status || "active")}
                    </div>

                    <div className="agent-node__meta">
                      <span className="agent-node__id">ID: <code>{agentId}</code></span>
                      {tokens !== undefined && (
                        <span className="agent-node__metric">
                          <MetricsIcon size={12} /> {Number(tokens).toLocaleString()} tokens
                        </span>
                      )}
                      {cost !== undefined && Number(cost) > 0 && (
                        <span className="agent-node__metric is-cost">
                          ${Number(cost).toFixed(5)}
                        </span>
                      )}
                    </div>

                    {sa.current_task && (
                      <div className="agent-node__task">
                        <span className="agent-task-label">Active Task:</span>
                        <span>{sa.current_task}</span>
                      </div>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
