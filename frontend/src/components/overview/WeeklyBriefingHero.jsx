import React, { useState } from "react"
import { RefreshIcon, FileTextIcon } from "../common/Icons"
import { ReportExportButtons, weeklyBriefingMarkdown } from "../common/ReportExportButtons"
import { Button, Card, Pill } from "../common/ui"
import { exportBriefingToVault } from "../../services/api"

export function WeeklyBriefingHero({
  briefing,
  loading,
  onRegenerate,
  onNavigate,
}) {
  const [savingVault, setSavingVault] = useState(false)
  const [vaultSaved, setVaultSaved] = useState(false)

  const handleSaveToVault = async () => {
    if (!briefing?.id) return
    setSavingVault(true)
    try {
      await exportBriefingToVault(briefing.id)
      setVaultSaved(true)
      setTimeout(() => setVaultSaved(false), 3000)
    } catch (e) {
      console.error("Failed to export briefing to vault", e)
    } finally {
      setSavingVault(false)
    }
  }
  if (!briefing) {
    return (
      <section className="briefing-empty" aria-label="Weekly founder briefing">
        <div>
          <h2>Your weekly founder brief</h2>
          <p>
            {loading
              ? "Preparing a brief from your research and opportunities…"
              : "Generate a concise view of what to explore and build next."}
          </p>
        </div>
        <Button variant="secondary" onClick={onRegenerate} disabled={loading} loading={loading}>
          <RefreshIcon size={14} spinning={loading} />
          <span>{loading ? "Preparing…" : "Generate briefing"}</span>
        </Button>
      </section>
    )
  }

  return (
    <Card as="section" variant="elevated" aria-label="Weekly Founder Intelligence Briefing">
      <div className="briefing-hero-header">
        <div>
          <div className="briefing-hero-meta">
            <Pill tone="violet">Personal AI Founder OS</Pill>
            <span className="briefing-hero-week">
              {briefing.week_identifier} · Autonomous Synthesis
            </span>
          </div>
          <h2 className="briefing-hero-title">
            What Should I Build Next? Weekly Briefing
          </h2>
        </div>

        <div className="briefing-hero-actions">
          {briefing.id && (
            <Button
              variant="secondary"
              size="sm"
              onClick={handleSaveToVault}
              disabled={savingVault || vaultSaved}
              title="Save weekly briefing as permanent markdown report in Knowledge Vault"
            >
              <FileTextIcon size={13} color="var(--obsidian-accent, #A78BFA)" />
              <span>{vaultSaved ? "Saved to Vault!" : savingVault ? "Saving..." : "Save to Vault"}</span>
            </Button>
          )}
          <ReportExportButtons
            title={briefing.title || "Weekly Founder Briefing"}
            filename={`weekly-briefing-${briefing.week_identifier || "latest"}`}
            markdown={weeklyBriefingMarkdown(briefing)}
            compact
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={onRegenerate}
            disabled={loading}
            loading={loading}
            aria-label="Regenerate weekly intelligence briefing"
          >
            <RefreshIcon size={14} spinning={loading} />
            <span>{loading ? "Synthesizing..." : "Regenerate Briefing"}</span>
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => onNavigate && onNavigate("startup_studio")}
            aria-label="Navigate to Startup Studio"
          >
            Open Startup Studio →
          </Button>
        </div>
      </div>

      <p className="briefing-hero-summary">{briefing.summary}</p>

      <div className="briefing-pillars">
        <div className="briefing-pillar">
          <div className="briefing-pillar__head">
            <span className="briefing-pillar__num" aria-hidden="true">01</span>
            <span className="briefing-pillar__title">3 Tech to Explore</span>
          </div>
          {(briefing.top_technologies || []).length === 0 ? (
            <div className="briefing-empty-slot">
              <span>Briefing not generated yet.</span>
              <Button variant="secondary" size="sm" onClick={onRegenerate} disabled={loading}>
                Generate it
              </Button>
            </div>
          ) : (
            (briefing.top_technologies || []).slice(0, 3).map((tech, idx) => (
              <div key={idx} className="briefing-item">
                <div className="briefing-item__row">
                  <span className="briefing-item__name" title={tech.name || ""}>
                    {tech.name}
                  </span>
                  <span className="briefing-item__score">{tech.score}/100</span>
                </div>
                <div className="briefing-item__sub" title={tech.category || ""}>
                  {tech.category}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="briefing-pillar">
          <div className="briefing-pillar__head">
            <span className="briefing-pillar__num" aria-hidden="true">02</span>
            <span className="briefing-pillar__title">3 Startup Ideas</span>
          </div>
          {(briefing.top_opportunities || []).length === 0 ? (
            <div className="briefing-empty-slot">
              <span>Briefing not generated yet.</span>
              <Button variant="secondary" size="sm" onClick={onRegenerate} disabled={loading}>
                Generate it
              </Button>
            </div>
          ) : (
            (briefing.top_opportunities || []).slice(0, 3).map((opp, idx) => {
              const subText = [opp.business_model, opp.target_audience].filter(Boolean).join(" · ")
              return (
                <div key={idx} className="briefing-item">
                  <div className="briefing-item__row">
                    <span className="briefing-item__name" title={opp.title || ""}>
                      {opp.title}
                    </span>
                    <span className="briefing-item__score">{opp.overall_score}/100</span>
                  </div>
                  <div className="briefing-item__sub" title={subText}>
                    {subText}
                  </div>
                </div>
              )
            })
          )}
        </div>

        <div className="briefing-pillar">
          <div className="briefing-pillar__head">
            <span className="briefing-pillar__num" aria-hidden="true">03</span>
            <span className="briefing-pillar__title">1 Recommended MVP</span>
          </div>
          {!briefing.recommended_mvp?.name ? (
            <div className="briefing-empty-slot">
              <span>Briefing not generated yet.</span>
              <Button variant="secondary" size="sm" onClick={onRegenerate} disabled={loading}>
                Generate it
              </Button>
            </div>
          ) : (
            <div className="briefing-item">
              <div className="briefing-item__name">{briefing.recommended_mvp?.name}</div>
              <div className="briefing-item__sub">"{briefing.recommended_mvp?.tagline}"</div>
              <div className="briefing-item__stack">
                Stack: {briefing.recommended_mvp?.tech_stack?.backend || "FastAPI"} +{" "}
                {briefing.recommended_mvp?.tech_stack?.frontend || "React"}
              </div>
              <div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onNavigate && onNavigate("product_lab")}
                  aria-label="Inspect MVP blueprint in Product Lab"
                >
                  View Blueprint Epics →
                </Button>
              </div>
            </div>
          )}
        </div>

        <div className="briefing-pillar">
          <div className="briefing-pillar__head">
            <span className="briefing-pillar__num" aria-hidden="true">04</span>
            <span className="briefing-pillar__title">1 Skill to Develop</span>
          </div>
          {!briefing.skill_focus?.skill_name ? (
            <div className="briefing-empty-slot">
              <span>Briefing not generated yet.</span>
              <Button variant="secondary" size="sm" onClick={onRegenerate} disabled={loading}>
                Generate it
              </Button>
            </div>
          ) : (
            <div className="briefing-item">
              <div className="briefing-item__name">{briefing.skill_focus?.skill_name}</div>
              <div className="briefing-item__sub">{briefing.skill_focus?.category}</div>
              <div className="briefing-item__score">
                Target: {briefing.skill_focus?.target_proficiency || 90}% · ~
                {briefing.skill_focus?.estimated_hours || 4} hrs
              </div>
              <div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onNavigate && onNavigate("growth_center")}
                  aria-label="Navigate to Growth Center for skill practice"
                >
                  Practice Micro-Tasks →
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </Card>
  )
}
