import React, { useCallback, useEffect, useMemo, useState } from "react"
import { fetchIdeas } from "../services/api"
import {
  createIdeaMilestone,
  createMvpTask,
  deleteMvpMilestone,
  deleteMvpTask,
  getIdeaMilestones,
  updateMvpMilestone,
  updateMvpTask,
} from "../services/api"
import { useConfirm } from "../components/common/ui"

const MILESTONE_STATUSES = ["planned", "in_progress", "completed", "blocked"]
const TASK_STATUSES = ["todo", "in_progress", "done", "blocked"]

const selectStyle = {
  background: "var(--bg-secondary, #111827)",
  color: "var(--text-primary, #e2e8f0)",
  border: "1px solid var(--border-subtle, #334155)",
  borderRadius: 6,
  padding: "6px 8px",
  fontSize: 11,
}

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
    <section className="glass-panel" style={{ padding: 22, display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
        <div>
          <div style={{ color: "var(--accent-cyan)", fontSize: 10, fontWeight: 700, letterSpacing: ".12em", textTransform: "uppercase" }}>Execution tracker</div>
          <h2 style={{ margin: "5px 0", color: "var(--text-primary)", fontSize: 19 }}>MVP Milestones & Tasks</h2>
          <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 12 }}>Turn a validated idea into a visible, manageable build plan.</p>
        </div>
        <div style={{ minWidth: 220, display: "flex", flexDirection: "column", gap: 7 }}>
          <label htmlFor="mvp-idea-select" style={{ fontSize: 10, color: "var(--text-muted)", fontWeight: 700, textTransform: "uppercase" }}>Validated idea</label>
          <select id="mvp-idea-select" value={selectedIdeaId} onChange={(event) => setSelectedIdeaId(event.target.value)} style={selectStyle}>
            {ideas.length === 0 && <option value="">No validated ideas yet</option>}
            {ideas.map((idea) => <option key={idea.id} value={idea.id}>{idea.title} · {idea.status}</option>)}
          </select>
        </div>
      </div>

      {selectedIdea && (
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 13px", borderRadius: 9, background: "rgba(34,211,238,.06)", border: "1px solid rgba(34,211,238,.16)" }}>
          <div style={{ flex: 1, color: "var(--text-secondary)", fontSize: 12 }}><strong style={{ color: "var(--text-primary)" }}>{selectedIdea.title}</strong> · Validation {Math.round(selectedIdea.validation_score || 0)}/100</div>
          <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{completedTasks}/{allTasks.length} tasks</span>
          <div style={{ width: 100, height: 5, borderRadius: 8, background: "rgba(255,255,255,.08)", overflow: "hidden" }}><div style={{ width: `${progress}%`, height: "100%", background: "var(--accent-cyan)" }} /></div>
          <span style={{ fontSize: 11, color: "var(--accent-cyan)", fontWeight: 700 }}>{progress}%</span>
        </div>
      )}

      {selectedIdea && (
        <form onSubmit={handleAddMilestone} style={{ display: "flex", gap: 8 }}>
          <input value={milestoneTitle} onChange={(event) => setMilestoneTitle(event.target.value)} placeholder="Add a milestone, e.g. Validate with 5 target users" aria-label="New milestone title" style={{ ...selectStyle, flex: 1, fontSize: 12 }} />
          <button type="submit" disabled={saving || !milestoneTitle.trim()} className="btn btn-primary" style={{ padding: "7px 12px", fontSize: 11 }}>{saving ? "Adding…" : "Add milestone"}</button>
        </form>
      )}

      {message && <div role="status" style={{ color: "#fda4af", fontSize: 12 }}>{message}</div>}
      {loading ? (
        <div style={{ padding: 22, color: "var(--text-muted)", fontSize: 12 }}>Loading build plan…</div>
      ) : !selectedIdea ? (
        <div style={{ padding: 22, color: "var(--text-muted)", fontSize: 12 }}>Validate or promote an idea in the Idea Vault to start tracking its MVP.</div>
      ) : milestones.length === 0 ? (
        <div style={{ padding: 22, border: "1px dashed var(--border-subtle)", borderRadius: 10, color: "var(--text-muted)", fontSize: 12 }}>No milestones yet. Add the first step of this MVP plan above.</div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", gap: 12 }}>
          {milestones.map((milestone, index) => (
            <article key={milestone.id} style={{ padding: 15, border: "1px solid var(--border-subtle)", borderRadius: 10, background: "rgba(255,255,255,.018)", display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 9 }}>
                <span style={{ color: "var(--accent-cyan)", fontFamily: "var(--font-mono)", fontSize: 11, fontWeight: 700, paddingTop: 5 }}>{String(index + 1).padStart(2, "0")}</span>
                <div style={{ flex: 1 }}>
                  <div style={{ color: "var(--text-primary)", fontWeight: 650, fontSize: 13 }}>{milestone.title}</div>
                  {milestone.description && <div style={{ color: "var(--text-muted)", fontSize: 11, marginTop: 3 }}>{milestone.description}</div>}
                </div>
                <button type="button" onClick={() => handleDeleteMilestone(milestone)} aria-label={`Delete ${milestone.title}`} title="Delete milestone" style={{ background: "transparent", border: 0, color: "var(--text-muted)", cursor: "pointer" }}>×</button>
              </div>
              <select value={milestone.status} onChange={(event) => handleMilestoneStatus(milestone, event.target.value)} aria-label="Milestone status" style={selectStyle}>
                {MILESTONE_STATUSES.map((status) => <option key={status} value={status}>{status.replace("_", " ")}</option>)}
              </select>
              <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                {(milestone.tasks || []).map((task) => (
                  <div key={task.id} style={{ display: "flex", alignItems: "center", gap: 7, padding: "7px 8px", background: "rgba(15,23,42,.5)", borderRadius: 7 }}>
                    <span style={{ flex: 1, color: task.status === "done" ? "var(--text-muted)" : "var(--text-secondary)", fontSize: 11, textDecoration: task.status === "done" ? "line-through" : "none" }}>{task.title}</span>
                    <select value={task.status} onChange={(event) => handleTaskStatus(task, event.target.value)} aria-label={`Status of ${task.title}`} style={{ ...selectStyle, padding: "4px 5px", fontSize: 10 }}>
                      {TASK_STATUSES.map((status) => <option key={status} value={status}>{status.replace("_", " ")}</option>)}
                    </select>
                    <button type="button" onClick={() => handleDeleteTask(task)} aria-label={`Delete ${task.title}`} style={{ background: "transparent", border: 0, color: "var(--text-muted)", cursor: "pointer" }}>×</button>
                  </div>
                ))}
              </div>
              <form onSubmit={(event) => handleAddTask(event, milestone)} style={{ display: "flex", gap: 6, marginTop: "auto" }}>
                <input value={taskTitles[milestone.id] || ""} onChange={(event) => setTaskTitles((items) => ({ ...items, [milestone.id]: event.target.value }))} placeholder="Add task" aria-label={`New task for ${milestone.title}`} style={{ ...selectStyle, flex: 1, minWidth: 0, padding: "6px 8px" }} />
                <button type="submit" disabled={!taskTitles[milestone.id]?.trim()} className="btn btn-secondary" style={{ padding: "5px 8px", fontSize: 10 }}>Add task</button>
              </form>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
