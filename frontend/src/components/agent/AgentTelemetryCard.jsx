import React from "react"
import { MetricsIcon, SparklesIcon, ShieldCheckIcon, ClockIcon } from "../common/Icons"

export function AgentTelemetryCard({ usage, selfCorrection, totalSteps, status, runId }) {
  const totalTokens = usage?.total_tokens ?? 0
  const promptTokens = usage?.prompt_tokens ?? 0
  const completionTokens = usage?.completion_tokens ?? 0
  const llmCalls = usage?.llm_calls ?? 0
  const actualCost = Number(usage?.actual_cost_usd || 0)
  const estimatedCost = Number(usage?.estimated_cost_usd || 0)
  const localCost = Number(usage?.local_inference_cost_usd || 0)

  const failures = selfCorrection?.total_failures ?? 0
  const recoveries = selfCorrection?.recoveries_succeeded ?? 0
  const budgetLeft = selfCorrection?.budget_remaining ?? null

  return (
    <div className="agent-telemetry-dashboard">
      <div className="telemetry-grid">
        {/* Run Status Card */}
        <div className="telemetry-card">
          <div className="telemetry-card__header">
            <span className="telemetry-card__title">RUN STATUS</span>
            <span className={`telemetry-pill is-${(status || "unknown").toLowerCase()}`}>
              {status || "Idle"}
            </span>
          </div>
          <div className="telemetry-card__body">
            <div className="telemetry-stat">
              <span className="telemetry-stat__value">{totalSteps || 0}</span>
              <span className="telemetry-stat__label">Total Steps Executed</span>
            </div>
            {runId && (
              <span className="telemetry-run-id obsidian-mono">
                ID: {runId}
              </span>
            )}
          </div>
        </div>

        {/* Tokens & LLM Calls */}
        <div className="telemetry-card">
          <div className="telemetry-card__header">
            <span className="telemetry-card__title">TOKEN CONSUMPTION</span>
            <span className="telemetry-badge">{llmCalls} LLM Calls</span>
          </div>
          <div className="telemetry-card__body">
            <div className="telemetry-stat">
              <span className="telemetry-stat__value obsidian-mono">
                {totalTokens > 0 ? Number(totalTokens).toLocaleString() : "0"}
              </span>
              <span className="telemetry-stat__label">Total Tokens</span>
            </div>
            {(promptTokens > 0 || completionTokens > 0) && (
              <div className="telemetry-breakdown">
                <span>Prompt: {Number(promptTokens).toLocaleString()}</span>
                <span>·</span>
                <span>Comp: {Number(completionTokens).toLocaleString()}</span>
              </div>
            )}
          </div>
        </div>

        {/* Cost & Budget */}
        <div className="telemetry-card">
          <div className="telemetry-card__header">
            <span className="telemetry-card__title">FINANCIAL TELEMETRY</span>
            <span className="telemetry-badge is-currency">USD</span>
          </div>
          <div className="telemetry-card__body">
            <div className="telemetry-stat">
              <span className="telemetry-stat__value obsidian-mono is-accent">
                ${(actualCost > 0 ? actualCost : estimatedCost).toFixed(5)}
              </span>
              <span className="telemetry-stat__label">
                {actualCost > 0 ? "Actual API Cost" : "Estimated Cost"}
              </span>
            </div>
            {localCost > 0 && (
              <div className="telemetry-substat">
                Local Ollama Savings: ${localCost.toFixed(5)}
              </div>
            )}
          </div>
        </div>

        {/* Self-Correction & Reliability */}
        <div className="telemetry-card">
          <div className="telemetry-card__header">
            <span className="telemetry-card__title">SELF-HEALING METRICS</span>
            <span className="telemetry-badge is-health">
              {failures === 0 ? "100% First-Pass" : `${recoveries}/${failures} Recovered`}
            </span>
          </div>
          <div className="telemetry-card__body">
            <div className="telemetry-stat">
              <span className="telemetry-stat__value">
                {recoveries}
              </span>
              <span className="telemetry-stat__label">Autonomous Self-Corrections</span>
            </div>
            {budgetLeft !== null && (
              <div className="telemetry-substat">
                Remaining Correction Budget: {budgetLeft}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
