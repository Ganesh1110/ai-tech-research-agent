import React, { useState, useEffect, useCallback, useMemo } from "react"
import {
  PuzzleIcon,
  RefreshIcon,
  BoltIcon,
  PlusIcon,
  TrashIcon,
  PlayIcon,
  CheckCircleIcon,
  AlertCircleIcon,
  XIcon,
} from "../components/common/Icons"
import {
  getSkillMatrix,
  updateSkill,
  getMcpServers,
  addMcpServer,
  toggleMcpServer,
  deleteMcpServer,
  executeMcpTool,
} from "../services/api"
import { getSectionKicker } from "../components/layout/navigation"
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Pill,
  SectionHeader,
  Skeleton,
  KpiTile,
  useToast,
} from "../components/common/ui"
import { formatUtcDate } from "../utils/date"

export function SkillsMCP() {
  const toast = useToast()
  const [activeTab, setActiveTab] = useState("mcp") // "mcp" | "skills"

  // MCP Servers State
  const [mcpServers, setMcpServers] = useState([])
  const [mcpLoading, setMcpLoading] = useState(true)
  const [mcpError, setMcpError] = useState(null)
  const [showAddServerModal, setShowAddServerModal] = useState(false)
  const [newServerForm, setNewServerForm] = useState({
    name: "",
    server_type: "stdio",
    command_or_url: "",
    description: "",
  })
  const [addingServer, setAddingServer] = useState(false)

  // MCP Tool Testing State
  const [testingTool, setTestingTool] = useState(null) // { server, tool }
  const [toolArgs, setToolArgs] = useState({})
  const [testResult, setTestResult] = useState(null)
  const [testExecuting, setTestExecuting] = useState(false)

  // Skills Matrix State
  const [skills, setSkills] = useState([])
  const [skillsLoading, setSkillsLoading] = useState(true)
  const [skillsError, setSkillsError] = useState(null)
  const [saving, setSaving] = useState(new Set())

  // Load MCP servers
  const loadMcpServers = useCallback(async () => {
    setMcpLoading(true)
    try {
      const data = await getMcpServers()
      setMcpServers(data.servers || [])
      setMcpError(null)
    } catch (err) {
      setMcpError(err.message || "Failed to load MCP servers")
    } finally {
      setMcpLoading(false)
    }
  }, [])

  // Load skill matrix
  const loadSkills = useCallback(async () => {
    setSkillsLoading(true)
    try {
      const data = await getSkillMatrix()
      setSkills(data.skills || [])
      setSkillsError(null)
    } catch (err) {
      setSkillsError(err.message || "Failed to load skill matrix")
    } finally {
      setSkillsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadMcpServers()
    loadSkills()
  }, [loadMcpServers, loadSkills])

  // Handle server toggle
  const handleToggleServer = async (serverId) => {
    try {
      const updated = await toggleMcpServer(serverId)
      setMcpServers((prev) =>
        prev.map((s) => (s.id === serverId ? { ...s, ...updated } : s))
      )
      toast.success(`Server "${updated.name}" is now ${updated.status}.`, {
        title: "MCP Status Updated",
      })
    } catch (err) {
      toast.error(err.message || "Failed to toggle server state", {
        title: "Toggle Failed",
      })
    }
  }

  // Handle delete server
  const handleDeleteServer = async (serverId) => {
    try {
      await deleteMcpServer(serverId)
      setMcpServers((prev) => prev.filter((s) => s.id !== serverId))
      toast.success("MCP server deleted successfully.", {
        title: "Server Removed",
      })
    } catch (err) {
      toast.error(err.message || "Failed to delete server", {
        title: "Delete Failed",
      })
    }
  }

  // Handle add server submit
  const handleAddServerSubmit = async (e) => {
    e.preventDefault()
    if (!newServerForm.name || !newServerForm.command_or_url) {
      toast.error("Please fill in both name and command/URL.", {
        title: "Validation Error",
      })
      return
    }
    setAddingServer(true)
    try {
      const created = await addMcpServer(newServerForm)
      setMcpServers((prev) => [...prev, created])
      setShowAddServerModal(false)
      setNewServerForm({
        name: "",
        server_type: "stdio",
        command_or_url: "",
        description: "",
      })
      toast.success(`Registered MCP server "${created.name}".`, {
        title: "Server Connected",
      })
    } catch (err) {
      toast.error(err.message || "Failed to register MCP server", {
        title: "Registration Failed",
      })
    } finally {
      setAddingServer(false)
    }
  }

  // Open tool testing modal
  const openToolTest = (server, tool) => {
    setTestingTool({ server, tool })
    setTestResult(null)
    const initialArgs = {}
    if (tool.input_schema && tool.input_schema.properties) {
      Object.keys(tool.input_schema.properties).forEach((k) => {
        initialArgs[k] = ""
      })
    }
    setToolArgs(initialArgs)
  }

  // Execute MCP tool test
  const handleExecuteTool = async () => {
    if (!testingTool) return
    setTestExecuting(true)
    setTestResult(null)
    try {
      const res = await executeMcpTool(testingTool.tool.name, toolArgs)
      setTestResult(res)
      if (res.isError) {
        toast.error("Tool executed with error response.", { title: "MCP Execution" })
      } else {
        toast.success("Tool executed successfully!", { title: "MCP Execution" })
      }
    } catch (err) {
      setTestResult({
        isError: true,
        content: [{ type: "text", text: `Execution Exception: ${err.message}` }],
      })
      toast.error(err.message || "Failed to execute tool", { title: "Execution Error" })
    } finally {
      setTestExecuting(false)
    }
  }

  // Skill matrix updates
  const handleSkillUpdate = useCallback(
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

  const skillCategories = useMemo(() => [...new Set(skills.map((s) => s.category))], [skills])

  const totalToolsCount = useMemo(() => {
    return mcpServers.reduce((acc, s) => acc + (s.tools ? s.tools.length : 0), 0)
  }, [mcpServers])

  const connectedServersCount = useMemo(() => {
    return mcpServers.filter((s) => s.enabled && s.status === "connected").length
  }, [mcpServers])

  return (
    <div className="page-stack">
      <SectionHeader
        kicker={getSectionKicker("skills", "Active Tool Runtime & Capabilities")}
        icon={<BoltIcon size={22} color="var(--amber)" />}
        title="Skills & MCP Tool Execution Hub"
        subtitle="Live Model Context Protocol (MCP) server integration, executable agent tool registry, and founder skill matrix."
        actions={
          <div style={{ display: "flex", gap: "0.5rem" }}>
            {activeTab === "mcp" && (
              <Button
                variant="primary"
                size="sm"
                pill
                onClick={() => setShowAddServerModal(true)}
              >
                <PlusIcon size={14} />
                <span>Add MCP Server</span>
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              pill
              loading={activeTab === "mcp" ? mcpLoading : skillsLoading}
              onClick={activeTab === "mcp" ? loadMcpServers : loadSkills}
            >
              <RefreshIcon size={14} spinning={activeTab === "mcp" ? mcpLoading : skillsLoading} />
              <span>Refresh</span>
            </Button>
          </div>
        }
      />

      {/* Navigation Tabs */}
      <div
        style={{
          display: "flex",
          gap: "0.5rem",
          borderBottom: "1px solid var(--border-subtle)",
          paddingBottom: "0.75rem",
          marginBottom: "0.5rem",
        }}
      >
        <button
          type="button"
          onClick={() => setActiveTab("mcp")}
          style={{
            background: activeTab === "mcp" ? "var(--surface-active, rgba(255,255,255,0.08))" : "transparent",
            color: activeTab === "mcp" ? "var(--text-primary)" : "var(--text-muted)",
            border: activeTab === "mcp" ? "1px solid var(--border-strong, rgba(255,255,255,0.15))" : "1px solid transparent",
            borderRadius: "9999px",
            padding: "0.45rem 1rem",
            fontSize: "0.85rem",
            fontWeight: 600,
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: "0.45rem",
            transition: "all 0.15s ease",
          }}
        >
          <BoltIcon size={15} color="var(--amber)" />
          <span>Active MCP Tool Runtime</span>
          <span
            style={{
              fontSize: "0.75rem",
              background: "rgba(245, 158, 11, 0.15)",
              color: "var(--amber)",
              borderRadius: "9999px",
              padding: "0.1rem 0.45rem",
              fontWeight: 700,
            }}
          >
            {mcpServers.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("skills")}
          style={{
            background: activeTab === "skills" ? "var(--surface-active, rgba(255,255,255,0.08))" : "transparent",
            color: activeTab === "skills" ? "var(--text-primary)" : "var(--text-muted)",
            border: activeTab === "skills" ? "1px solid var(--border-strong, rgba(255,255,255,0.15))" : "1px solid transparent",
            borderRadius: "9999px",
            padding: "0.45rem 1rem",
            fontSize: "0.85rem",
            fontWeight: 600,
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: "0.45rem",
            transition: "all 0.15s ease",
          }}
        >
          <PuzzleIcon size={15} color="var(--violet-soft)" />
          <span>Founder Skill Matrix</span>
          <span
            style={{
              fontSize: "0.75rem",
              background: "rgba(168, 85, 247, 0.15)",
              color: "var(--violet-soft)",
              borderRadius: "9999px",
              padding: "0.1rem 0.45rem",
              fontWeight: 700,
            }}
          >
            {skills.length}
          </span>
        </button>
      </div>

      {/* TAB 1: ACTIVE MCP TOOL RUNTIME */}
      {activeTab === "mcp" && (
        <>
          {/* KPI Summary Tiles */}
          <div className="kpi-grid">
            <KpiTile
              title="Active MCP Servers"
              value={`${connectedServersCount} / ${mcpServers.length}`}
              subtitle="Registered & online"
              tone="amber"
            />
            <KpiTile
              title="Exposed Agent Tools"
              value={totalToolsCount}
              subtitle="Callable by autonomous agents"
              tone="cyan"
            />
            <KpiTile
              title="Runtime Protocol"
              value="MCP 2024-11"
              subtitle="JSON-RPC stdio & SSE ready"
              tone="violet"
            />
            <KpiTile
              title="Odysseus Integration"
              value="Native"
              subtitle="Zero-telemetry tool dispatch"
              tone="emerald"
            />
          </div>

          {/* Intro Guidance Card */}
          <Card variant="glass" style={{ padding: "0.9rem 1.2rem" }}>
            <div style={{ display: "flex", gap: "0.75rem", alignItems: "flex-start" }}>
              <span style={{ fontSize: "1.25rem" }}>⚡</span>
              <div style={{ fontSize: "0.85rem", lineHeight: 1.5, color: "var(--text-muted)" }}>
                <strong style={{ color: "var(--text-primary)" }}>Model Context Protocol Runtime:</strong>{" "}
                Active MCP tools are automatically exposed to the autonomous research loop, Deep Agent, and brainstorming agents.
                You can also test tool execution live with the <strong>&quot;Test Tool&quot;</strong> runner below or connect newly discovered open-source MCP repositories directly from the <strong>Discoveries</strong> feed.
              </div>
            </div>
          </Card>

          {mcpLoading ? (
            <div className="page-stack" aria-busy="true">
              <Skeleton variant="card" lines={4} />
              <Skeleton variant="card" lines={4} />
            </div>
          ) : mcpError ? (
            <ErrorState title="Unable to load MCP servers" message={mcpError} onRetry={loadMcpServers} />
          ) : mcpServers.length === 0 ? (
            <EmptyState
              icon={<BoltIcon size={24} />}
              title="No MCP servers configured"
              description="Register an external MCP server or restore built-in presets to enable live tool execution."
              action={
                <Button variant="primary" size="sm" onClick={() => setShowAddServerModal(true)}>
                  Add MCP Server
                </Button>
              }
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              {mcpServers.map((server) => {
                const isPreset = server.server_type === "preset"
                return (
                  <Card key={server.id} variant="glass" style={{ padding: "1.25rem" }}>
                    {/* Header Row */}
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        flexWrap: "wrap",
                        gap: "0.75rem",
                        marginBottom: "0.75rem",
                      }}
                    >
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
                          <h3 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 700 }}>{server.name}</h3>
                          <Pill tone={server.server_type === "preset" ? "violet" : server.server_type === "sse" ? "cyan" : "amber"}>
                            {server.server_type.toUpperCase()}
                          </Pill>
                          <Pill tone={server.enabled && server.status === "connected" ? "emerald" : "neutral"}>
                            {server.enabled && server.status === "connected" ? "Connected" : "Disconnected"}
                          </Pill>
                        </div>
                        <p style={{ margin: "0.35rem 0 0", fontSize: "0.85rem", color: "var(--text-muted)" }}>
                          {server.description}
                        </p>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                        <Button
                          variant={server.enabled ? "secondary" : "primary"}
                          size="sm"
                          onClick={() => handleToggleServer(server.id)}
                        >
                          {server.enabled ? "Disable" : "Enable"}
                        </Button>
                        {!isPreset && (
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => handleDeleteServer(server.id)}
                            title="Remove MCP server"
                          >
                            <TrashIcon size={13} />
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Endpoint / Command pill */}
                    <div
                      style={{
                        background: "rgba(0,0,0,0.25)",
                        padding: "0.4rem 0.75rem",
                        borderRadius: "6px",
                        fontSize: "0.8rem",
                        fontFamily: "monospace",
                        color: "var(--text-subtle)",
                        marginBottom: "1rem",
                        display: "inline-block",
                      }}
                    >
                      <strong style={{ color: "var(--text-muted)" }}>Target:</strong> {server.command_or_url}
                    </div>

                    {/* Exposed Tools */}
                    <div>
                      <div
                        style={{
                          fontSize: "0.75rem",
                          fontWeight: 700,
                          textTransform: "uppercase",
                          letterSpacing: "0.05em",
                          color: "var(--text-subtle)",
                          marginBottom: "0.5rem",
                        }}
                      >
                        Exposed Tools ({server.tools ? server.tools.length : 0})
                      </div>

                      {server.tools && server.tools.length > 0 ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                          {server.tools.map((tool) => {
                            const reqProps = tool.input_schema?.required || []
                            return (
                              <div
                                key={tool.name}
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  background: "rgba(255, 255, 255, 0.03)",
                                  border: "1px solid var(--border-subtle)",
                                  borderRadius: "8px",
                                  padding: "0.6rem 0.85rem",
                                  gap: "0.75rem",
                                  flexWrap: "wrap",
                                }}
                              >
                                <div style={{ flex: 1, minWidth: "220px" }}>
                                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                                    <code
                                      style={{
                                        color: "var(--cyan)",
                                        fontWeight: 600,
                                        fontSize: "0.85rem",
                                      }}
                                    >
                                      {tool.name}
                                    </code>
                                    {reqProps.map((rp) => (
                                      <span
                                        key={rp}
                                        style={{
                                          fontSize: "0.7rem",
                                          background: "rgba(255,255,255,0.08)",
                                          padding: "0.1rem 0.35rem",
                                          borderRadius: "4px",
                                          color: "var(--text-subtle)",
                                        }}
                                      >
                                        arg: {rp}
                                      </span>
                                    ))}
                                  </div>
                                  <div
                                    style={{
                                      fontSize: "0.8rem",
                                      color: "var(--text-muted)",
                                      marginTop: "0.2rem",
                                    }}
                                  >
                                    {tool.description}
                                  </div>
                                </div>

                                <Button
                                  variant="secondary"
                                  size="sm"
                                  disabled={!server.enabled}
                                  onClick={() => openToolTest(server, tool)}
                                  title="Test MCP tool execution with sample inputs"
                                >
                                  <PlayIcon size={12} color="var(--emerald)" />
                                  <span>Test Tool</span>
                                </Button>
                              </div>
                            )
                          })}
                        </div>
                      ) : (
                        <div style={{ fontSize: "0.8rem", color: "var(--text-subtle)", fontStyle: "italic" }}>
                          No tools exposed by this server yet.
                        </div>
                      )}
                    </div>
                  </Card>
                )
              })}
            </div>
          )}
        </>
      )}

      {/* TAB 2: FOUNDER SKILL MATRIX */}
      {activeTab === "skills" && (
        <>
          {skillsLoading ? (
            <div className="page-stack" aria-busy="true" aria-label="Loading skill matrix">
              <Skeleton variant="card" lines={4} />
              <Skeleton variant="card" lines={4} />
            </div>
          ) : skillsError ? (
            <ErrorState title="Unable to load skills" message={skillsError} onRetry={loadSkills} />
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
              {skillCategories.map((cat) => {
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
                                    handleSkillUpdate(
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
                                    handleSkillUpdate(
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
        </>
      )}

      {/* MODAL: ADD MCP SERVER */}
      {showAddServerModal && (
        <div className="lab-modal-backdrop" onClick={() => setShowAddServerModal(false)}>
          <div
            className="lab-modal"
            style={{ maxWidth: "560px", width: "100%" }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <BoltIcon size={18} color="var(--amber)" />
                <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 700 }}>Register MCP Server</h2>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setShowAddServerModal(false)}>
                <XIcon size={16} />
              </Button>
            </div>

            <form onSubmit={handleAddServerSubmit} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, marginBottom: "0.35rem" }}>
                  Server Name *
                </label>
                <input
                  type="text"
                  className="ui-input"
                  placeholder="e.g. Postgres MCP or Brave Search MCP"
                  value={newServerForm.name}
                  onChange={(e) => setNewServerForm({ ...newServerForm, name: e.target.value })}
                  style={{ width: "100%" }}
                  required
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, marginBottom: "0.35rem" }}>
                  Transport Type
                </label>
                <select
                  className="ui-input"
                  value={newServerForm.server_type}
                  onChange={(e) => setNewServerForm({ ...newServerForm, server_type: e.target.value })}
                  style={{ width: "100%" }}
                >
                  <option value="stdio">stdio (Local Command / CLI)</option>
                  <option value="sse">SSE (Server-Sent Events / Remote URL)</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, marginBottom: "0.35rem" }}>
                  Command or SSE Endpoint URL *
                </label>
                <input
                  type="text"
                  className="ui-input"
                  placeholder={
                    newServerForm.server_type === "stdio"
                      ? "e.g. npx -y @modelcontextprotocol/server-postgres postgresql://localhost/mydb"
                      : "e.g. http://localhost:8080/sse"
                  }
                  value={newServerForm.command_or_url}
                  onChange={(e) => setNewServerForm({ ...newServerForm, command_or_url: e.target.value })}
                  style={{ width: "100%", fontFamily: "monospace", fontSize: "0.85rem" }}
                  required
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, marginBottom: "0.35rem" }}>
                  Description (Optional)
                </label>
                <textarea
                  className="ui-input"
                  rows={2}
                  placeholder="What capabilities does this MCP server provide to agents?"
                  value={newServerForm.description}
                  onChange={(e) => setNewServerForm({ ...newServerForm, description: e.target.value })}
                  style={{ width: "100%", resize: "vertical" }}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "0.5rem" }}>
                <Button variant="ghost" size="sm" onClick={() => setShowAddServerModal(false)}>
                  Cancel
                </Button>
                <Button variant="primary" size="sm" loading={addingServer} type="submit">
                  Connect Server
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: TEST MCP TOOL */}
      {testingTool && (
        <div className="lab-modal-backdrop" onClick={() => setTestingTool(null)}>
          <div
            className="lab-modal"
            style={{ maxWidth: "680px", width: "100%" }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <PlayIcon size={16} color="var(--emerald)" />
                  <h2 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 700 }}>
                    Execute Tool: <code style={{ color: "var(--cyan)" }}>{testingTool.tool.name}</code>
                  </h2>
                </div>
                <div style={{ fontSize: "0.85rem", color: "var(--text-muted)", marginTop: "0.25rem" }}>
                  {testingTool.tool.description}
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setTestingTool(null)}>
                <XIcon size={16} />
              </Button>
            </div>

            {/* Parameter inputs */}
            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", marginBottom: "1rem" }}>
              <div style={{ fontSize: "0.8rem", fontWeight: 700, textTransform: "uppercase", color: "var(--text-subtle)" }}>
                Tool Arguments
              </div>

              {testingTool.tool.input_schema?.properties &&
              Object.keys(testingTool.tool.input_schema.properties).length > 0 ? (
                Object.entries(testingTool.tool.input_schema.properties).map(([propName, propDef]) => {
                  const isRequired = (testingTool.tool.input_schema.required || []).includes(propName)
                  return (
                    <div key={propName}>
                      <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, marginBottom: "0.25rem" }}>
                        {propName} {isRequired && <span style={{ color: "var(--danger-text)" }}>*</span>}
                        <span style={{ fontSize: "0.75rem", color: "var(--text-subtle)", fontWeight: 400, marginLeft: "0.5rem" }}>
                          ({propDef.description || propDef.type})
                        </span>
                      </label>
                      <input
                        type="text"
                        className="ui-input"
                        placeholder={`Enter ${propName}...`}
                        value={toolArgs[propName] || ""}
                        onChange={(e) => setToolArgs({ ...toolArgs, [propName]: e.target.value })}
                        style={{ width: "100%", fontFamily: "monospace", fontSize: "0.85rem" }}
                      />
                    </div>
                  )
                })
              ) : (
                <div style={{ fontSize: "0.85rem", color: "var(--text-subtle)", fontStyle: "italic" }}>
                  This tool accepts no arguments (or empty arguments dictionary).
                </div>
              )}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginBottom: "1rem" }}>
              <Button variant="primary" size="sm" loading={testExecuting} onClick={handleExecuteTool}>
                <PlayIcon size={12} />
                <span>Execute Dispatch</span>
              </Button>
            </div>

            {/* Results Console */}
            {testResult && (
              <div
                style={{
                  background: "rgba(0,0,0,0.4)",
                  border: `1px solid ${testResult.isError ? "var(--danger-border, #ef4444)" : "var(--border-subtle)"}`,
                  borderRadius: "8px",
                  padding: "0.85rem",
                  marginTop: "0.5rem",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: "0.5rem",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontSize: "0.8rem", fontWeight: 700 }}>
                    {testResult.isError ? (
                      <>
                        <AlertCircleIcon size={14} color="var(--danger-text)" />
                        <span style={{ color: "var(--danger-text)" }}>Execution Returned Error</span>
                      </>
                    ) : (
                      <>
                        <CheckCircleIcon size={14} color="var(--success-text)" />
                        <span style={{ color: "var(--success-text)" }}>Execution Succeeded</span>
                      </>
                    )}
                  </div>
                  <span style={{ fontSize: "0.75rem", color: "var(--text-subtle)" }}>JSON-RPC Format</span>
                </div>

                <pre
                  style={{
                    margin: 0,
                    fontSize: "0.8rem",
                    fontFamily: "monospace",
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-all",
                    maxHeight: "220px",
                    overflowY: "auto",
                    color: "var(--text-primary)",
                  }}
                >
                  {testResult.content && testResult.content.length > 0
                    ? testResult.content.map((c) => c.text).join("\n")
                    : JSON.stringify(testResult, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
