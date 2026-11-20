import React, { useState, useEffect, useCallback } from "react"
import { TrophyIcon, RefreshIcon, TerminalIcon, GraphIcon } from "../components/common/Icons"
import { getSectionKicker } from "../components/layout/navigation"
import {
  getFounderProfile,
  updateFounderProfile,
  getSkillMatrix,
  updateSkill,
} from "../services/api"
import {
  SectionHeader,
  KpiTile,
  Card,
  Button,
  Pill,
  Skeleton,
  EmptyState,
  ErrorState,
  useToast,
} from "../components/common/ui"

export function GrowthCenter({ backendReachable = true, onRetry }) {
  const toast = useToast()
  const [profile, setProfile] = useState(null)
  const [skills, setSkills] = useState([])
  const [hasLoaded, setHasLoaded] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)
  const [isSaving, setIsSaving] = useState(false)
  const [busySkillId, setBusySkillId] = useState(null)

  const loadData = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const [profData, skillsData] = await Promise.all([
        getFounderProfile(),
        getSkillMatrix(),
      ])
      setProfile(profData || null)
      setSkills(skillsData?.skills || [])
      setHasLoaded(true)
    } catch (err) {
      setError(err)
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  const handleUpdateLevel = async (skillId, delta) => {
    const targetSkill = skills.find((s) => s.id === skillId)
    if (!targetSkill) return
    const newLevel = Math.min(100, Math.max(0, targetSkill.proficiency_level + delta))
    setBusySkillId(skillId)
    try {
      await updateSkill(skillId, { proficiency_level: newLevel })
      setSkills((prev) =>
        prev.map((s) => (s.id === skillId ? { ...s, proficiency_level: newLevel } : s))
      )
      toast.success(`${targetSkill.skill_name} updated to ${newLevel}%.`)
    } catch (err) {
      toast.error(`Failed to update skill: ${err.message || "Request failed"}`)
    } finally {
      setBusySkillId(null)
    }
  }

  const handleSaveProfile = async (e) => {
    if (e?.preventDefault) e.preventDefault()
    if (!profile) return
    setIsSaving(true)
    try {
      const updated = await updateFounderProfile({
        name: profile.name,
        title: profile.title,
        bio: profile.bio,
        weekly_hours: profile.weekly_hours,
        target_domains: profile.target_domains,
        primary_goals: profile.primary_goals,
      })
      setProfile(updated)
      toast.success("Founder profile updated successfully!")
    } catch (err) {
      toast.error(`Failed to update profile: ${err.message || "Request failed"}`)
    } finally {
      setIsSaving(false)
    }
  }

  // Group skills by category
  const skillsByCategory = skills.reduce((acc, skill) => {
    acc[skill.category] = acc[skill.category] || []
    acc[skill.category].push(skill)
    return acc
  }, {})

  const avgProficiency = skills.length
    ? Math.round(skills.reduce((sum, s) => sum + s.proficiency_level, 0) / skills.length)
    : null
  const masteredCount = skills.filter((s) => s.proficiency_level >= 80).length

  const isOffline = Boolean(error) || backendReachable === false
  const kpiUnknown = isOffline || (!hasLoaded && isLoading)

  const getToneClass = (level) => {
    if (level >= 80) return "is-high"
    if (level >= 60) return "is-mid"
    return "is-low"
  }

  return (
    <div className="page-stack">
      <SectionHeader
        kicker={getSectionKicker("growth_center", "Founder Capabilities")}
        icon={<TrophyIcon size={22} color="var(--warning-text)" />}
        title="Personal Self-Growth & Skill Matrix"
        subtitle="Continuous technical mentorship and founder capability tracking linked to your product builds."
        actions={
          <Button
            variant="secondary"
            size="sm"
            pill
            loading={isLoading}
            onClick={loadData}
          >
            <RefreshIcon size={14} spinning={isLoading} />
            <span>Refresh Matrix</span>
          </Button>
        }
      />

      {/* Top KPI Row */}
      <div className="kpi-grid">
        <KpiTile
          label="Competency Index"
          value={kpiUnknown || avgProficiency == null ? "—" : `${avgProficiency}/100`}
          note={isOffline ? "Unavailable" : `Across ${skills.length} disciplines`}
          accent="cyan"
          loading={isLoading && !error && !hasLoaded}
        />
        <KpiTile
          label="Weekly Commitment"
          value={kpiUnknown || !profile ? "—" : `${profile.weekly_hours ?? 20} hrs`}
          note={isOffline ? "Unavailable" : "Dedicated deep-work target"}
          accent="violet"
          loading={isLoading && !error && !hasLoaded}
        />
        <KpiTile
          label="Focus Domains"
          value={kpiUnknown || !profile ? "—" : profile.target_domains?.length ?? 0}
          note={isOffline ? "Unavailable" : "High-leverage startup areas"}
          accent="indigo"
          loading={isLoading && !error && !hasLoaded}
        />
        <KpiTile
          label="Skills Mastered (≥80%)"
          value={kpiUnknown ? "—" : masteredCount}
          note={isOffline ? "Unavailable" : `${skills.length} total tracked skills`}
          accent="magenta"
          loading={isLoading && !error && !hasLoaded}
        />
      </div>

      {error ? (
        <ErrorState
          title="Could not load Growth Center"
          message={error}
          onRetry={() => {
            loadData()
            onRetry?.()
          }}
        />
      ) : isLoading && !hasLoaded ? (
        <div className="growth-layout" aria-busy="true" aria-label="Loading skill matrix">
          <div className="page-stack">
            <Skeleton variant="card" lines={4} />
            <Skeleton variant="card" lines={4} />
          </div>
          <Skeleton variant="card" lines={6} />
        </div>
      ) : (
        <div className="growth-layout">
          {/* Left: Skill Matrix by Categories */}
          <div className="page-stack">
            {skills.length === 0 ? (
              <EmptyState
                icon={<TrophyIcon size={24} />}
                title="No competencies tracked yet"
                description="Refresh the matrix or register founder skill tracks via the backend growth API."
                action={
                  <Button variant="primary" size="sm" onClick={loadData}>
                    Refresh Matrix
                  </Button>
                }
              />
            ) : (
              Object.entries(skillsByCategory).map(([category, catSkills]) => (
                <Card key={category} variant="glass" className="growth-cat-card">
                  <div className="growth-cat-card__head">
                    <h3 className="growth-cat-card__title">{category}</h3>
                    <Pill tone="neutral">
                      {catSkills.length === 1
                        ? "1 competency"
                        : `${catSkills.length} competencies`}
                    </Pill>
                  </div>

                  <div className="growth-skill-list">
                    {catSkills.map((s) => {
                      const toneClass = getToneClass(s.proficiency_level)
                      return (
                        <div key={s.id} className="growth-skill-item">
                          <div className="growth-skill-item__top">
                            <div className="growth-skill-item__info">
                              <div className="growth-skill-item__name">{s.skill_name}</div>
                              {s.notes && <div className="growth-skill-item__notes">{s.notes}</div>}
                            </div>

                            <div className="growth-skill-item__controls">
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled={busySkillId === s.id || s.proficiency_level <= 0}
                                aria-label={`Decrease ${s.skill_name} proficiency by 5 percent`}
                                title="Decrease proficiency"
                                onClick={() => handleUpdateLevel(s.id, -5)}
                              >
                                -5%
                              </Button>
                              <span className={`growth-skill-item__pct ${toneClass}`}>
                                {s.proficiency_level}%
                              </span>
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled={busySkillId === s.id || s.proficiency_level >= 100}
                                aria-label={`Increase ${s.skill_name} proficiency by 5 percent`}
                                title="Level up proficiency"
                                onClick={() => handleUpdateLevel(s.id, 5)}
                              >
                                +5%
                              </Button>
                            </div>
                          </div>

                          <progress
                            className={`growth-progress ${toneClass}`}
                            max={100}
                            value={s.proficiency_level}
                            aria-label={`${s.skill_name} proficiency`}
                          />

                          <div className="growth-skill-item__meta" style={{ display: "flex", alignItems: "center" }}>
                            <span>Current: {s.proficiency_level}%</span>
                            <span style={{ marginLeft: "8px" }}>Target Goal: {s.target_level}%</span>
                            <div style={{ marginLeft: "auto", display: "flex", gap: "6px" }}>
                              <button
                                type="button"
                                className="obsidian-btn obsidian-btn--subtle"
                                style={{ padding: "1px 6px", fontSize: "10px" }}
                                onClick={() => {
                                  window.dispatchEvent(
                                    new CustomEvent("ag-navigate-tab", {
                                      detail: {
                                        tab: "brainstorming",
                                        title: "Agent Command Center",
                                      },
                                    })
                                  )
                                }}
                                title={`Research ${s.skill_name} architectures with Deep Agent`}
                              >
                                <TerminalIcon size={10} />
                                <span>Agent Research</span>
                              </button>
                              <button
                                type="button"
                                className="obsidian-btn obsidian-btn--subtle"
                                style={{ padding: "1px 6px", fontSize: "10px" }}
                                onClick={() => {
                                  window.dispatchEvent(
                                    new CustomEvent("ag-navigate-tab", {
                                      detail: { tab: "graph", title: "Graph Explorer" },
                                    })
                                  )
                                }}
                                title={`Explore ${s.skill_name} in Graph Explorer`}
                              >
                                <GraphIcon size={10} />
                                <span>Graph</span>
                              </button>
                            </div>
                          </div>

                          {s.actionable_recommendations?.length > 0 && (
                            <div className="growth-recs">
                              <div className="growth-recs__label">
                                Recommended Micro-Learning Activity:
                              </div>
                              {s.actionable_recommendations.map((rec, idx) => (
                                <div key={idx} className="growth-recs__item">
                                  <span className="growth-recs__bullet" aria-hidden="true">›</span>
                                  <span>{rec}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </Card>
              ))
            )}
          </div>

          {/* Right: Founder Profile & Objectives */}
          <Card variant="glass" className="growth-profile-card">
            <h3 className="growth-profile-card__title">Founder Profile &amp; Goals</h3>

            {profile ? (
              <form onSubmit={handleSaveProfile} className="growth-profile-form">
                <div className="growth-field-group">
                  <label htmlFor="growth-profile-name" className="growth-field-label">
                    Name &amp; Role
                  </label>
                  <input
                    id="growth-profile-name"
                    type="text"
                    className="ui-input"
                    value={profile.name || ""}
                    onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                    placeholder="Founder name"
                  />
                  <label htmlFor="growth-profile-title" className="sr-only">
                    Founder role or title
                  </label>
                  <input
                    id="growth-profile-title"
                    type="text"
                    className="ui-input"
                    value={profile.title || ""}
                    onChange={(e) => setProfile({ ...profile, title: e.target.value })}
                    placeholder="Role / Title"
                  />
                </div>

                <div className="growth-field-group">
                  <label htmlFor="growth-profile-hours" className="growth-field-label">
                    Weekly Deep-Work Hours
                  </label>
                  <input
                    id="growth-profile-hours"
                    type="number"
                    min="1"
                    max="80"
                    className="ui-input"
                    value={profile.weekly_hours ?? 20}
                    onChange={(e) => setProfile({ ...profile, weekly_hours: Number(e.target.value) })}
                  />
                </div>

                <div className="growth-field-group">
                  <span className="growth-field-label">Strategic Focus Domains</span>
                  <div className="growth-domains-row">
                    {(profile.target_domains || []).map((d, i) => (
                      <Pill key={i} tone="violet">
                        {d}
                      </Pill>
                    ))}
                  </div>
                </div>

                <div className="growth-field-group">
                  <span className="growth-field-label">Core Startup Objectives</span>
                  <div className="growth-goals-list">
                    {(profile.primary_goals || []).map((g, i) => (
                      <div key={i} className="growth-goal-item">
                        <span className="growth-goal-item__check" aria-hidden="true">✓</span>
                        <span>{g}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <Button type="submit" variant="primary" loading={isSaving}>
                  {isSaving ? "Saving Profile..." : "Save Profile"}
                </Button>
              </form>
            ) : (
              <EmptyState
                icon={<TrophyIcon size={20} />}
                title="No founder profile loaded"
                description="Configure a founder profile via the backend API or refresh."
              />
            )}
          </Card>
        </div>
      )}
    </div>
  )
}
