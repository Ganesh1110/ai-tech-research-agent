import React, { useCallback, useEffect, useMemo, useState } from "react"
import {
  fetchIdeas,
  createIdeaMilestone,
  createMvpTask,
  deleteMvpMilestone,
  deleteMvpTask,
  getIdeaMilestones,
  updateMvpMilestone,
  updateMvpTask,
} from "../services/api"
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
  useConfirm,
} from "../components/common/ui"

const MILESTONE_STATUSES = ["planned", "in_progress", "completed", "blocked"]
const TASK_STATUSES = ["todo", "in_progress", "done", "blocked"]

export function MvpMilestoneTracker() {
  const confirmDialog = useConfirm()
  const [ideas, setIdeas] = useState([])
  const [selectedIdeaId, setSelectedIdeaId] = useState("")
  const [milestones, setMilestones] = useState([])
  const [milestoneTitle, setMilestoneTitle] = useState("")
  const [taskTitles, setTaskTitles] = useState({})
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState("")

  useEffect(() => {
    let active = true
    fetchIdeas("", 100, 0)
      .then((result) => {
        const trackable = (result.ideas || []).filter((idea) => ["validated", "promoted"].includes(idea.status))
        if (!active) return
        setIdeas(trackable)
        if (trackable.length) setSelectedIdeaId(String(trackable[0].id))
      })
      .catch((error) => {
        if (active) setMessage(`Could not load validated ideas: ${error.message}`)
      })
    return () => { active = false }
  }, [])

  const selectedIdea = useMemo(
    () => ideas.find((idea) => String(idea.id) === selectedIdeaId),
    [ideas, selectedIdeaId],
  )

  const loadMilestones = useCallback(async () => {
    if (!selectedIdeaId) {
      setMilestones([])
      return
    }
    setLoading(true)
    setMessage("")
    try {
      const result = await getIdeaMilestones(selectedIdeaId)
      setMilestones(result.milestones || [])
    } catch (error) {
      setMilestones([])
      setMessage(error.message || "Could not load MVP milestones")
    } finally {
      setLoading(false)
    }
  }, [selectedIdeaId])

  useEffect(() => { loadMilestones() }, [loadMilestones])

  const handleAddMilestone = async (event) => {
    event.preventDefault()
    if (!milestoneTitle.trim() || !selectedIdeaId) return
    setSaving(true)
    try {
      await createIdeaMilestone(selectedIdeaId, {
        title: milestoneTitle.trim(),
        position: milestones.length + 1,
      })
      setMilestoneTitle("")
      await loadMilestones()
    } catch (error) {
      setMessage(error.message || "Could not create milestone")
    } finally {
      setSaving(false)
    }
  }

  const handleMilestoneStatus = async (milestone, status) => {
    try {
      const updated = await updateMvpMilestone(milestone.id, { status })
      setMilestones((items) => items.map((item) => item.id === milestone.id ? { ...item, ...updated } : item))
    } catch (error) {
      setMessage(error.message || "Could not update milestone")
    }
  }

  const handleDeleteMilestone = async (milestone) => {
    const ok = await confirmDialog({
      title: "Delete milestone",
      description: `Delete “${milestone.title}” and all of its tasks?`,
      confirmLabel: "Delete milestone",
      cancelLabel: "Cancel",
      variant: "danger",
    })
    if (!ok) return
    try {
      await deleteMvpMilestone(milestone.id)
      setMilestones((items) => items.filter((item) => item.id !== milestone.id))
    } catch (error) {
      setMessage(error.message || "Could not delete milestone")
    }
  }

  const handleAddTask = async (event, milestone) => {
    event.preventDefault()
    const title = taskTitles[milestone.id]?.trim()
    if (!title) return
    try {
      const task = await createMvpTask(milestone.id, { title })
      setMilestones((items) => items.map((item) => item.id === milestone.id
        ? { ...item, tasks: [...(item.tasks || []), task] }
        : item))
      setTaskTitles((items) => ({ ...items, [milestone.id]: "" }))
    } catch (error) {
      setMessage(error.message || "Could not create task")
    }
  }

  const handleTaskStatus = async (task, status) => {
    try {
      const updated = await updateMvpTask(task.id, { status })
      setMilestones((items) => items.map((milestone) => ({
        ...milestone,
        tasks: (milestone.tasks || []).map((item) => item.id === task.id ? { ...item, ...updated } : item),
      })))
    } catch (error) {
      setMessage(error.message || "Could not update task")
    }
  }

  const handleDeleteTask = async (task) => {
    try {
      await deleteMvpTask(task.id)
      setMilestones((items) => items.map((milestone) => ({
        ...milestone,
        tasks: (milestone.tasks || []).filter((item) => item.id !== task.id),
      })))
    } catch (error) {
      setMessage(error.message || "Could not delete task")
    }
  }

  const allTasks = milestones.flatMap((milestone) => milestone.tasks || [])
  const completedTasks = allTasks.filter((task) => task.status === "done").length
  const progress = allTasks.length ? Math.round(completedTasks / allTasks.length * 100) : 0

  return (
    <Card as="section" variant="glass" className="mvp-shell">
      <div className="mvp-head">
        <div>
          <div className="mvp-kicker">Execution tracker</div>
          <h2 className="mvp-title">MVP Milestones &amp; Tasks</h2>
          <p className="mvp-sub">Turn a validated idea into a visible, manageable build plan.</p>
        </div>
        <div className="mvp-idea-picker">
          <label htmlFor="mvp-idea-select" className="mvp-idea-picker__label">
            Validated idea
          </label>
          <select
            id="mvp-idea-select"
            value={selectedIdeaId}
            onChange={(event) => setSelectedIdeaId(event.target.value)}
            className="ui-select ui-select--compact"
          >
            {ideas.length === 0 && <option value="">No validated ideas yet</option>}
            {ideas.map((idea) => (
              <option key={idea.id} value={idea.id}>
                {idea.title} · {idea.status}
              </option>
            ))}
          </select>
        </div>
      </div>

      {selectedIdea && (
        <div className="mvp-summary">
          <div className="mvp-summary__copy">
            <strong>{selectedIdea.title}</strong> · Validation {Math.round(selectedIdea.validation_score || 0)}/100
          </div>
          <span className="mvp-summary__tasks">
            {completedTasks}/{allTasks.length} tasks
          </span>
          <div className="mvp-progress">
            <div className="mvp-progress__fill" style={{ width: `${progress}%` }} />
          </div>
          <span className="mvp-summary__pct">{progress}%</span>
        </div>
      )}

      {selectedIdea && (
        <form onSubmit={handleAddMilestone} className="mvp-add-form">
          <input
            value={milestoneTitle}
            onChange={(event) => setMilestoneTitle(event.target.value)}
            placeholder="Add a milestone, e.g. Validate with 5 target users"
            aria-label="New milestone title"
            className="ui-input mvp-add-form__input"
          />
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={saving || !milestoneTitle.trim()}
            loading={saving}
          >
            {saving ? "Adding…" : "Add milestone"}
          </Button>
        </form>
      )}

      {message && (
        <ErrorState
          title="Milestone sync notice"
          message={message}
          onRetry={selectedIdeaId ? loadMilestones : undefined}
        />
      )}

      {loading ? (
        <div className="mvp-grid" aria-busy="true" aria-label="Loading build plan">
          <Skeleton variant="card" lines={3} />
          <Skeleton variant="card" lines={3} />
        </div>
      ) : !selectedIdea ? (
        <EmptyState
          title="No validated ideas yet"
          description="Validate or promote an idea in the Idea Vault to start tracking its MVP."
        />
      ) : milestones.length === 0 ? (
        <EmptyState
          title="No milestones yet"
          description="Add the first step of this MVP plan above."
        />
      ) : (
        <div className="mvp-grid">
          {milestones.map((milestone, index) => (
            <article key={milestone.id} className="mvp-card">
              <div className="mvp-card__head">
                <span className="mvp-card__num">{String(index + 1).padStart(2, "0")}</span>
                <div className="mvp-card__titles">
                  <div className="mvp-card__title">{milestone.title}</div>
                  {milestone.description && (
                    <div className="mvp-card__desc">{milestone.description}</div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteMilestone(milestone)}
                  aria-label={`Delete ${milestone.title}`}
                  title="Delete milestone"
                  className="mvp-icon-btn"
                >
                  ×
                </button>
              </div>

              <select
                value={milestone.status}
                onChange={(event) => handleMilestoneStatus(milestone, event.target.value)}
                aria-label="Milestone status"
                className="ui-select ui-select--compact"
              >
                {MILESTONE_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status.replace("_", " ")}
                  </option>
                ))}
              </select>

              <div className="mvp-task-list">
                {(milestone.tasks || []).map((task) => (
                  <div key={task.id} className="mvp-task-row">
                    <span className={`mvp-task-row__title ${task.status === "done" ? "is-done" : ""}`.trim()}>
                      {task.title}
                    </span>
                    <select
                      value={task.status}
                      onChange={(event) => handleTaskStatus(task, event.target.value)}
                      aria-label={`Status of ${task.title}`}
                      className="ui-select ui-select--compact mvp-task-row__select"
                    >
                      {TASK_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {status.replace("_", " ")}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleDeleteTask(task)}
                      aria-label={`Delete ${task.title}`}
                      className="mvp-icon-btn"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>

              <form onSubmit={(event) => handleAddTask(event, milestone)} className="mvp-task-form">
                <input
                  value={taskTitles[milestone.id] || ""}
                  onChange={(event) =>
                    setTaskTitles((items) => ({ ...items, [milestone.id]: event.target.value }))
                  }
                  placeholder="Add task"
                  aria-label={`New task for ${milestone.title}`}
                  className="ui-input mvp-task-form__input"
                />
                <Button
                  type="submit"
                  variant="secondary"
                  size="sm"
                  disabled={!taskTitles[milestone.id]?.trim()}
                >
                  Add task
                </Button>
              </form>
            </article>
          ))}
        </div>
      )}
    </Card>
  )
}
