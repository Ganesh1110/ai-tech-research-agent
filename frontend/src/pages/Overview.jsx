import React, { useState, useEffect } from "react"
import {
  RocketIcon,
  CheckCircleIcon,
  ClockIcon,
  SparklesIcon,
  ExternalLinkIcon,
  GithubIcon,
  BlueprintIcon,
  TrophyIcon,
  StarIcon,
  RefreshIcon,
} from "../components/common/Icons"
import { WeeklyBriefingHero } from "../components/overview/WeeklyBriefingHero"
import { KpiCards } from "../components/overview/KpiCards"
import { QuickBrainstormBar } from "../components/overview/QuickBrainstormBar"
import { getLatestWeeklyBriefing, generateWeeklyBriefing } from "../services/api"

export function Overview({
  stats,
  schedulerStatus,
  discoveries = [],
  recommendations = [],
  cycles = [],
  recentJobs = [],
  onNavigate,
  onQuickBrainstorm,
  onTriggerProcess,
  isProcessing,
}) {
  const isRunning = schedulerStatus?.running ?? false

  const [briefing, setBriefing] = useState(null)
  const [briefingLoading, setBriefingLoading] = useState(false)
  const [briefingError, setBriefingError] = useState("")

  useEffect(() => {
    let isMounted = true
    getLatestWeeklyBriefing()
      .then((data) => {
        if (isMounted && data) setBriefing(data)
      })
      .catch((err) => console.warn("Failed to load weekly briefing:", err))

    return () => {
      isMounted = false
    }
  }, [])

  const handleRegenerateBriefing = async () => {
    setBriefingLoading(true)
    setBriefingError("")
    try {
      const data = await generateWeeklyBriefing(true)
      setBriefing(data)
    } catch (err) {
      console.error("Failed to generate briefing:", err)
      setBriefingError("Could not generate the briefing. Check the backend and try again.")
    } finally {
      setBriefingLoading(false)
    }
  }

  const displayDiscoveries = discoveries.length > 0
    ? discoveries.slice(0, 3)
    : []

  const displayRecommendations = recommendations.length > 0
    ? recommendations.slice(0, 3)
    : []

  const activityItems = recentJobs.slice(0, 5).map((job) => ({
    title: `${job.worker_type || job.job_type || "Research"} job`,
    status: job.status || "unknown",
    time: job.updated_at || job.completed_at || job.created_at || null,
  }))

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <section className="command-center-heading">
        <div>
          <div className="command-center-kicker">AI RESEARCH SYSTEM / OVERVIEW</div>
          <h1>Command Center</h1>
          <p>Control autonomous research, inspect new signals, and decide what deserves your attention.</p>
        </div>
        <div className={`command-state ${isRunning ? "is-active" : "is-paused"}`}>
          <span aria-hidden="true" />
          <div><strong>{isRunning ? "Scheduler active" : "Scheduler paused"}</strong><small>{recentJobs.filter((job) => job.status === "pending").length} queued jobs</small></div>
        </div>
      </section>

      {/* KPI Cards Row */}
      <KpiCards stats={stats} />

      {/* Live operations and event stream */}
      <div className="operations-grid">
        {/* Left: Autonomous Research Engine */}
        <div className="glass-panel command-center-panel" style={{ padding: "24px 28px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: "50%",
                    background: "var(--color-accent)",
                  }}
                />
                <h3 style={{ fontSize: 17, fontWeight: 700, color: "var(--color-foreground)" }}>
                  Autonomous Research Engine
                </h3>
                <span
                  style={{
                    background: isRunning ? "rgba(16, 185, 129, 0.15)" : "rgba(244, 63, 94, 0.15)",
                    color: isRunning ? "var(--color-accent)" : "var(--accent-rose)",
                    border: `1px solid ${isRunning ? "rgba(16, 185, 129, 0.3)" : "rgba(244, 63, 94, 0.3)"}`,
                    padding: "2px 8px",
                    borderRadius: 12,
                    fontSize: 11,
                    fontWeight: 600,
                  }}
                >
                  {isRunning ? "Active" : "Paused"}
                </span>
              </div>

              <button
                onClick={onTriggerProcess}
                disabled={isProcessing}
                className="btn-secondary"
                style={{ padding: "4px 10px", fontSize: 12 }}
                title="Trigger immediate job worker processing"
              >
                <RefreshIcon size={12} spinning={isProcessing} />
                <span>{isProcessing ? "Processing..." : "Process Next"}</span>
              </button>
            </div>
            <p style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 4 }}>
              Scheduled collection every 5 minutes. The latest completed cycle is summarized below.
            </p>
          </div>

          <div className="execution-summary">
            {cycles[0] ? (
              <><strong>Latest cycle</strong><span>{cycles[0].items_collected ?? 0} collected · {cycles[0].items_new ?? 0} new · {cycles[0].high_potential_count ?? 0} high potential</span></>
            ) : <span>No collection cycle has completed yet.</span>}
          </div>

          {/* Bottom countdown bar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              borderTop: "1px solid var(--color-border)",
              paddingTop: 14,
              fontSize: 12.5,
              color: "var(--text-muted)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <ClockIcon size={15} color="var(--accent-cyan)" />
              <span>Discovery runs every 5 minutes while the scheduler is active.</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                Queue: {recentJobs.filter((j) => j.status === "pending").length} pending
              </span>
            </div>
          </div>
        </div>

        {/* Right: Recent Activity */}
        <div className="glass-panel" style={{ padding: "24px 20px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
            <h3 style={{ fontSize: 16, fontWeight: 700, color: "var(--color-foreground)" }}>
              Recent Activity
            </h3>
            <button
              onClick={() => onNavigate("metrics")}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--accent-purple-light)",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <span>View All</span>
              <span>→</span>
            </button>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {activityItems.length === 0 && <p className="empty-copy">No recent jobs are available.</p>}
            {activityItems.map((item, idx) => {
              return (
                <div key={idx} style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: "50%",
                      background: "var(--color-accent)",
                      marginTop: 6,
                      flexShrink: 0,
                    }}
                  />
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: "var(--color-foreground)" }}>
                        {item.title}
                      </div>
                      <span
                        style={{
                          background: "var(--color-muted)",
                          color: "var(--text-dim)",
                          border: "1px solid var(--color-border)",
                          fontSize: 10,
                          fontWeight: 600,
                          padding: "2px 6px",
                          borderRadius: 4,
                        }}
                      >
                        {item.status}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                      {item.time ? new Date(item.time).toLocaleString() : "Time unavailable"}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Founder briefing is available without displacing live system controls. */}
      <WeeklyBriefingHero
        briefing={briefing}
        loading={briefingLoading}
        onRegenerate={handleRegenerateBriefing}
        onNavigate={onNavigate}
      />
      {briefingError && <p className="inline-error" role="alert">{briefingError}</p>}

      {/* Lower Row: Discoveries, Knowledge Base, Brainstorm */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
          gap: 18,
        }}
      >
        {/* Card 1: Top Technology Discoveries */}
        <div className="glass-panel" style={{ padding: "20px 22px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--color-foreground)" }}>
              Top Technology Discoveries
            </h3>
            <button
              onClick={() => onNavigate("discoveries")}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--accent-purple-light)",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              View All →
            </button>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {displayDiscoveries.length > 0 ? (
              displayDiscoveries.map((item, idx) => (
                <div
                  key={item.id || idx}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    background: "rgba(255, 255, 255, 0.02)",
                    border: "1px solid var(--color-border)",
                    borderRadius: 12,
                    padding: "10px 14px",
                    transition: "all 0.15s ease",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <div
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 8,
                        background: "rgba(255, 255, 255, 0.06)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <GithubIcon size={18} color="#f8fafc" />
                    </div>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: "var(--color-foreground)", maxWidth: 170, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {item.title}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
                        {item.category}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span
                      style={{
                        background: "rgba(16, 185, 129, 0.15)",
                        color: "#22c55e",
                        border: "1px solid rgba(16, 185, 129, 0.3)",
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "3px 8px",
                        borderRadius: 6,
                      }}
                    >
                      {item.overall_score ?? "Unscored"}{item.overall_score != null ? "/100" : ""}
                    </span>
                    {item.url && (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: "var(--text-muted)", display: "flex" }}
                      >
                        <ExternalLinkIcon size={13} />
                      </a>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <div style={{ padding: 20, textAlign: "center", color: "var(--text-muted)" }}>
                <p>No discoveries yet. Start the autonomous scheduler to begin collecting research.</p>
              </div>
            )}
          </div>
        </div>

        {/* Card 2: Knowledge Base */}
        <div className="glass-panel" style={{ padding: "20px 22px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--color-foreground)" }}>
              Knowledge Base
            </h3>
            <button
              onClick={() => onNavigate("graph")}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--accent-purple-light)",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              View All →
            </button>
          </div>

          <p style={{ fontSize: 28, fontWeight: 650 }}>{Number(stats.totalDocuments || 0).toLocaleString()}</p>
          <p style={{ color: "var(--text-dim)", fontSize: 12 }}>Documents indexed in the knowledge base</p>
        </div>

        {/* Card 3: Quick Brainstorming */}
        <QuickBrainstormBar onQuickBrainstorm={onQuickBrainstorm} />
      </div>

      {/* Bottom Row: Top Recommendations & Autonomous Status */}
      <div className="command-bottom-grid">
        {/* Top Recommendations */}
        <div className="glass-panel" style={{ padding: "18px 22px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <StarIcon size={16} color="#f59e0b" />
              <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--color-foreground)" }}>
                Top Recommendations
              </h3>
            </div>
            <button
              onClick={() => onNavigate("trending")}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--accent-purple-light)",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              View All →
            </button>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
            {displayRecommendations.length > 0 ? (
              displayRecommendations.map((rec) => (
                <div
                  key={rec.id}
                  style={{
                    background: "rgba(255, 255, 255, 0.02)",
                    border: "1px solid var(--color-border)",
                    borderRadius: 12,
                    padding: "12px 14px",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    gap: 10,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                    <span
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: "50%",
                        background: "#f59e0b",
                        color: "#080b14",
                        fontSize: 11,
                        fontWeight: 700,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      {rec.num}
                    </span>
                    <div>
                      <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--color-foreground)" }}>
                        {rec.title}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
                        {rec.subtitle}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 4 }}>
                    <span
                      style={{
                        background: "rgba(16, 185, 129, 0.15)",
                        color: "#22c55e",
                        border: "1px solid rgba(16, 185, 129, 0.3)",
                        fontSize: 10,
                        fontWeight: 700,
                        padding: "2px 6px",
                        borderRadius: 4,
                      }}
                    >
                      {rec.score}
                    </span>
                    <span style={{ fontSize: 14, color: "var(--accent-purple-light)", cursor: "pointer" }}>→</span>
                  </div>
                </div>
              ))
            ) : (
              <div style={{ padding: 20, textAlign: "center", color: "var(--text-muted)" }}>
                <p>No recommendations yet. Generate opportunities from discoveries.</p>
              </div>
            )}
          </div>
        </div>

        {/* Autonomous Status */}
        <div className="glass-panel" style={{ padding: "18px 20px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: isRunning ? "var(--color-accent)" : "var(--accent-rose)",
                  }}
                />
                <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--color-foreground)" }}>
                  Autonomous Status
                </h3>
              </div>
              <span
                style={{
                  background: isRunning ? "rgba(16, 185, 129, 0.15)" : "rgba(244, 63, 94, 0.15)",
                  color: isRunning ? "var(--color-accent)" : "var(--accent-rose)",
                  fontSize: 11,
                  fontWeight: 600,
                  padding: "2px 8px",
                  borderRadius: 10,
                }}
              >
                {isRunning ? "Running" : "Paused"}
              </span>
            </div>
            <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 6 }}>
              {cycles[0]?.started_at ? `Last cycle: ${new Date(cycles[0].started_at).toLocaleString()} · ${(cycles[0].duration_seconds || 0).toFixed(0)}s` : "No discovery cycle recorded yet."}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
