import React, { useState, useEffect } from "react"
import {
  ShieldCheckIcon,
  AlertCircleIcon,
  CheckCircleIcon,
  RefreshIcon,
  ClockIcon,
  XIcon,
} from "../common/Icons"
import { fetchDeepAgentApprovals, decideDeepAgentApproval } from "../../services/api"

export function AgentApprovalsView({ onDecisionMade, onSelectRun }) {
  const [approvals, setApprovals] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [decidingId, setDecidingId] = useState(null)
  const [operatorNote, setOperatorNote] = useState("")

  const loadApprovals = async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await fetchDeepAgentApprovals()
      setApprovals(data.approvals || [])
    } catch (err) {
      console.error("Failed to load approvals", err)
      setError(err.message || "Failed to load approval records")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadApprovals()
  }, [])

  const handleDecide = async (approvalId, decision) => {
    setDecidingId(approvalId)
    try {
      await decideDeepAgentApproval(approvalId, decision, "founder", operatorNote)
      await loadApprovals()
      onDecisionMade?.(approvalId, decision)
    } catch (err) {
      alert("Approval decision failed: " + (err.message || err))
    } finally {
      setDecidingId(null)
      setOperatorNote("")
    }
  }

  const pendingApprovals = approvals.filter(
    (a) => (a.status || "").toLowerCase() === "awaiting_approval"
  )
  const resolvedApprovals = approvals.filter(
    (a) => (a.status || "").toLowerCase() !== "awaiting_approval"
  )

  return (
    <div className="agent-approvals-view">
      <div className="agent-approvals-header">
        <div>
          <h4>Human-in-the-Loop Governance & Approvals</h4>
          <p className="agent-approvals-sub">
            Review and authorise high-impact autonomous actions (system commands, file writes, codebase mutations).
          </p>
        </div>
        <button
          type="button"
          className="obsidian-icon-btn"
          onClick={loadApprovals}
          title="Refresh approvals"
          disabled={loading}
        >
          <RefreshIcon size={14} spinning={loading} />
        </button>
      </div>

      {loading ? (
        <div className="agent-approvals-loading">
          <RefreshIcon size={18} spinning />
          <span>Loading governance audit trail...</span>
        </div>
      ) : error ? (
        <div className="agent-approvals-error">
          <p>{error}</p>
        </div>
      ) : (
        <div className="agent-approvals-body">
          {/* Pending Section */}
          <div className="agent-approvals-section">
            <div className="agent-approvals-section__title is-pending">
              <AlertCircleIcon size={16} />
              <span>Pending Action Authorizations ({pendingApprovals.length})</span>
            </div>

            {pendingApprovals.length === 0 ? (
              <div className="agent-approvals-empty">
                <ShieldCheckIcon size={20} />
                <span>All autonomous operations have been authorized. Zero pending approvals.</span>
              </div>
            ) : (
              <div className="agent-approvals-list">
                {pendingApprovals.map((appr) => (
                  <div key={appr.approval_id} className="approval-card is-pending">
                    <div className="approval-card__top">
                      <div className="approval-card__tool">
                        <span className="approval-tool-badge">{appr.tool_name || "system_action"}</span>
                        <code className="approval-id-badge">{appr.approval_id}</code>
                      </div>
                      <span className="approval-status-pill is-pending">Awaiting Decision</span>
                    </div>

                    {appr.run_id && (
                      <div className="approval-card__run">
                        <span>Associated Run:</span>{" "}
                        <button
                          type="button"
                          className="approval-run-link"
                          onClick={() => onSelectRun?.(appr.run_id)}
                        >
                          {appr.run_id}
                        </button>
                      </div>
                    )}

                    {appr.tool_args && (
                      <div className="approval-card__params">
                        <span className="approval-params-label">Tool Payload:</span>
                        <pre>{typeof appr.tool_args === "object" ? JSON.stringify(appr.tool_args, null, 2) : appr.tool_args}</pre>
                      </div>
                    )}

                    <div className="approval-card__decision">
                      <input
                        type="text"
                        className="approval-note-input"
                        placeholder="Optional operator notes or guidance..."
                        value={operatorNote}
                        onChange={(e) => setOperatorNote(e.target.value)}
                      />
                      <div className="approval-decision-btns">
                        <button
                          type="button"
                          className="obsidian-btn obsidian-btn--danger"
                          disabled={decidingId === appr.approval_id}
                          onClick={() => handleDecide(appr.approval_id, "rejected")}
                        >
                          <XIcon size={12} />
                          <span>Deny Action</span>
                        </button>
                        <button
                          type="button"
                          className="obsidian-btn obsidian-btn--primary"
                          disabled={decidingId === appr.approval_id}
                          onClick={() => handleDecide(appr.approval_id, "approved")}
                        >
                          <CheckCircleIcon size={12} />
                          <span>Authorize & Resume</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Resolved Audit Trail */}
          <div className="agent-approvals-section">
            <div className="agent-approvals-section__title">
              <ClockIcon size={16} />
              <span>Resolved Approvals & Audit Trail ({resolvedApprovals.length})</span>
            </div>

            {resolvedApprovals.length === 0 ? (
              <p className="agent-approvals-empty-text">No past approvals in audit record.</p>
            ) : (
              <div className="agent-audit-table-wrapper">
                <table className="agent-audit-table">
                  <thead>
                    <tr>
                      <th>Status</th>
                      <th>Tool</th>
                      <th>Run ID</th>
                      <th>Decided By</th>
                      <th>Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resolvedApprovals.map((ra) => (
                      <tr key={ra.approval_id}>
                        <td>
                          <span className={`audit-badge is-${(ra.status || "").toLowerCase()}`}>
                            {ra.status}
                          </span>
                        </td>
                        <td><code>{ra.tool_name}</code></td>
                        <td>
                          <button
                            type="button"
                            className="audit-run-btn"
                            onClick={() => onSelectRun?.(ra.run_id)}
                          >
                            {ra.run_id}
                          </button>
                        </td>
                        <td>{ra.decided_by || "founder"}</td>
                        <td>{ra.note || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
