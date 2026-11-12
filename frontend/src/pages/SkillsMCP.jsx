import React, { useState, useEffect, useCallback, useMemo } from "react"
import { PuzzleIcon, RefreshIcon } from "../components/common/Icons"
import { getSkillMatrix, updateSkill } from "../services/api"
import { getSectionKicker } from "../components/layout/navigation"
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Pill,
  SectionHeader,
  Skeleton,
  useToast,
} from "../components/common/ui"
import { formatUtcDate } from "../utils/date"

export function SkillsMCP() {
  const toast = useToast()
  const [skills, setSkills] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(new Set())

  const loadSkills = useCallback(async () => {
    setLoading(true)
    try {
      const data = await getSkillMatrix()
      setSkills(data.skills || [])
      setError(null)
    } catch (err) {
      setError(err.message || "Failed to load skill matrix")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadSkills()
  }, [loadSkills])

  const handleUpdate = useCallback(
    async (skill, field, value) => {
      setSaving((prev) => new Set(prev).add(skill.id))
      try {
        const updated = await updateSkill(skill.id, { [field]: value })
        setSkills((prev) =>
          prev.map((s) => (s.id === skill.id ? { ...s, ...updated } : s))
        )
      } catch (err) {
        toast.error(err.message || "Failed to update skill", {
          title: "Skill update failed",
        })
      } finally {
        setSaving((prev) => {
          const n = new Set(prev)
          n.delete(skill.id)
          return n
        })
      }
    },
    [toast]
  )

  const categories = useMemo(() => [...new Set(skills.map((s) => s.category))], [skills])

  return (
    <div className="page-stack">
      <SectionHeader
        kicker={getSectionKicker("skills", "Skill Matrix & Capabilities")}
        icon={<PuzzleIcon size={22} color="var(--violet-soft)" />}
        title="Skill Matrix"
        subtitle={`Track proficiencies across ${skills.length} skills. Update levels to reflect your growth.`}
        actions={
          <Button
            variant="secondary"
            size="sm"
            pill
            loading={loading}
            onClick={loadSkills}
          >
            <RefreshIcon size={14} spinning={loading} />
            <span>Refresh</span>
          </Button>
        }
      />

      {loading ? (
        <div className="page-stack" aria-busy="true" aria-label="Loading skill matrix">
          <Skeleton variant="card" lines={4} />
          <Skeleton variant="card" lines={4} />
        </div>
      ) : error ? (
        <ErrorState
          title="Unable to load skills"
          message={error}
          onRetry={loadSkills}
        />
      ) : skills.length === 0 ? (
        <EmptyState
          icon={<PuzzleIcon size={24} />}
          title="No skills tracked yet"
          description="Skills populate here once capability tracking or weekly synthesis initializes your skill matrix."
          action={
            <Button variant="secondary" size="sm" onClick={loadSkills}>
              Refresh Matrix
            </Button>
          }
        />
      ) : (
        <>
          {categories.map((cat) => {
            const catSkills = skills.filter((s) => s.category === cat)
            return (
              <Card key={cat} variant="glass" className="skills-cat-card">
                <div className="skills-cat-card__head">
                  <Pill tone="violet">{cat}</Pill>
                  <span className="skills-cat-card__count">
                    {catSkills.length} skill{catSkills.length !== 1 ? "s" : ""}
                  </span>
                </div>

                <div className="skills-list">
                  {catSkills.map((s) => {
                    const pct = Math.round(
                      (s.proficiency_level / Math.max(s.target_level, 1)) * 100
                    )
                    const isUpdating = saving.has(s.id)
                    return (
                      <div key={s.id} className="skill-item">
                        <div className="skill-item__head">
                          <div className="skill-item__title-group">
                            <span className="skill-item__name">{s.skill_name}</span>
                            {s.last_assessed_at && (
                              <span className="skill-item__assessed">
                                assessed {formatUtcDate(s.last_assessed_at)}
                              </span>
                            )}
                          </div>
                          <div className="skill-item__ratio">
                            <span className="skill-item__current">{s.proficiency_level}</span>
                            <span className="skill-item__sep">/</span>
                            <span className="skill-item__target">{s.target_level}</span>
                          </div>
                        </div>

                        <div className="skill-item__bar-row">
                          <div className="skill-item__track">
                            <div
                              className="skill-item__fill"
                              style={{ width: `${Math.min(100, pct)}%` }}
                            />
                          </div>
                          <span className="skill-item__pct">{pct}% of target</span>
                        </div>

                        <div className="skill-item__inputs">
                          <label className="skill-item__field">
                            <span>Current</span>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              className="ui-input skill-item__input"
                              aria-label={`Proficiency level for ${s.skill_name}`}
                              value={s.proficiency_level}
                              onChange={(e) =>
                                handleUpdate(
                                  s,
                                  "proficiency_level",
                                  parseInt(e.target.value, 10) || 0
                                )
                              }
                              disabled={isUpdating}
                            />
                          </label>
                          <label className="skill-item__field">
                            <span>Target</span>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              className="ui-input skill-item__input"
                              aria-label={`Target level for ${s.skill_name}`}
                              value={s.target_level}
                              onChange={(e) =>
                                handleUpdate(
                                  s,
                                  "target_level",
                                  parseInt(e.target.value, 10) || 0
                                )
                              }
                              disabled={isUpdating}
                            />
                          </label>
                          {isUpdating && (
                            <span className="skill-item__saving">(updating)</span>
                          )}
                        </div>

                        {s.notes && (
                          <div className="skill-item__notes">
                            <em>{s.notes}</em>
                          </div>
                        )}

                        {s.actionable_recommendations &&
                          s.actionable_recommendations.length > 0 && (
                            <div className="skill-item__next">
                              <strong>Next steps:</strong>{" "}
                              {s.actionable_recommendations.join(" ")}
                            </div>
                          )}
                      </div>
                    )
                  })}
                </div>
              </Card>
            )
          })}

          <Card variant="glass" className="skills-footnote">
            <span>💡</span> Proficiency and target levels are persisted to the backend via{" "}
            <code>/growth/skills</code>. Changes save automatically.
          </Card>
        </>
      )}
    </div>
  )
}
