import React from "react"
import {
  PanelRightIcon,
  XIcon,
  LinkIcon,
  SparklesIcon,
  ShieldCheckIcon,
  BrainIcon,
  MetricsIcon,
  RocketIcon,
  LightbulbIcon,
  GraphIcon,
  PlayIcon,
  ClockIcon,
} from "../common/Icons"

export function ContextInspector({
  activeTab,
  open = true,
  onToggle,
  healthData = null,
  schedulerStatus = null,
  vaultStats = null,
  totalDiscoveriesCount = 0,
  onNavigateToTab,
}) {
  if (!open) {
    return null
  }

  const renderContextualBody = () => {
    switch (activeTab) {
      case "knowledge_vault":
        return (
          <div className="obsidian-inspector__content">
            <div className="obsidian-inspector__section">
              <span className="obsidian-inspector__label">VAULT KNOWLEDGE CONTEXT</span>
              <div className="obsidian-inspector__card">
                <div className="obsidian-inspector__row">
                  <span>Format</span>
                  <span className="obsidian-inspector__value obsidian-inspector__value--accent">Markdown Notes</span>
                </div>
                <div className="obsidian-inspector__row">
                  <span>Link Style</span>
                  <span className="obsidian-inspector__value">Obsidian [[WikiLinks]]</span>
                </div>
                <div className="obsidian-inspector__row">
                  <span>Indexed Documents</span>
                  <span className="obsidian-inspector__value">{vaultStats?.total_documents ?? "38+"}</span>
                </div>
                <div className="obsidian-inspector__row">
                  <span>Vector Chunks</span>
                  <span className="obsidian-inspector__value">{vaultStats?.total_chunks ?? "—"}</span>
                </div>
              </div>
            </div>

            <div className="obsidian-inspector__section">
              <span className="obsidian-inspector__label">VAULT NAVIGATION RULES</span>
              <p className="obsidian-inspector__desc">
                Click any <code>[[WikiLink]]</code> in a note to jump directly to the target document. If a link does not exist yet, you can create it with one click.
              </p>
            </div>

            <div className="obsidian-inspector__section">
              <span className="obsidian-inspector__label">CONNECTED WORKSPACE</span>
              <div className="obsidian-inspector__actions">
                <button
                  type="button"
                  className="obsidian-action-btn"
                  onClick={() => onNavigateToTab?.("graph")}
                >
                  <GraphIcon size={13} />
                  <span>Inspect Visual Graph</span>
                </button>
                <button
                  type="button"
                  className="obsidian-action-btn"
                  onClick={() => onNavigateToTab?.("brainstorming")}
                >
                  <SparklesIcon size={13} />
                  <span>Research in Deep Agent</span>
                </button>
                <button
                  type="button"
                  className="obsidian-action-btn"
                  onClick={() => onNavigateToTab?.("idea_vault")}
                >
                  <LightbulbIcon size={13} />
                  <span>Synthesize Startup Idea</span>
                </button>
              </div>
            </div>
          </div>
        )

      case "brainstorming":
      case "feasibility":
        return (
          <div className="obsidian-inspector__content">
            <div className="obsidian-inspector__section">
              <span className="obsidian-inspector__label">AGENT EXECUTION CONTEXT</span>
              <div className="obsidian-inspector__card">
                <div className="obsidian-inspector__row">
                  <span>Engine</span>
                  <span className="obsidian-inspector__value obsidian-inspector__value--accent">
                    Deep Agent 2.0
                  </span>
                </div>
                <div className="obsidian-inspector__row">
                  <span>Runtime</span>
                  <span className="obsidian-inspector__value">
                    {healthData?.llm_provider === "local" ? "Ollama Local" : "Infospica Cloud"}
                  </span>
                </div>
                <div className="obsidian-inspector__row">
                  <span>Model</span>
                  <span className="obsidian-inspector__value obsidian-mono">
                    {healthData?.ollama_model || "qwen3:8b"}
                  </span>
                </div>
                <div className="obsidian-inspector__row">
                  <span>Status</span>
                  <span className="obsidian-inspector__badge obsidian-inspector__badge--active">
                    Ready
                  </span>
                </div>
              </div>
            </div>

            <div className="obsidian-inspector__section">
              <span className="obsidian-inspector__label">SPECIALIST AGENTS</span>
              <div className="obsidian-inspector__tag-cloud">
                <span className="obsidian-tag">Architecture Specialist</span>
                <span className="obsidian-tag">Security & Guardrails</span>
                <span className="obsidian-tag">Performance Benchmarker</span>
                <span className="obsidian-tag">Ecosystem Scanner</span>
              </div>
            </div>

            <div className="obsidian-inspector__section">
              <span className="obsidian-inspector__label">CONNECTED TOOLS</span>
              <ul className="obsidian-inspector__tool-list">
                <li><span>✓</span> Web Search (Google + Bing)</li>
                <li><span>✓</span> Knowledge Base Retriever (BM25 + Vector)</li>
                <li><span>✓</span> Deep Repository Analyzer</li>
                <li><span>✓</span> MCP Server Protocol Hub</li>
              </ul>
            </div>
          </div>
        )

      case "discoveries":
      case "problem_radar":
      case "trending":
      case "models":
        return (
          <div className="obsidian-inspector__content">
            <div className="obsidian-inspector__section">
              <span className="obsidian-inspector__label">INTELLIGENCE CONTEXT</span>
              <div className="obsidian-inspector__card">
                <div className="obsidian-inspector__row">
                  <span>Total Signals</span>
                  <span className="obsidian-inspector__value">{totalDiscoveriesCount}</span>
                </div>
                <div className="obsidian-inspector__row">
                  <span>Autonomous Scan</span>
                  <span className="obsidian-inspector__value">
                    {schedulerStatus?.running ? "Active (Every 5m)" : "Paused"}
                  </span>
                </div>
                <div className="obsidian-inspector__row">
                  <span>Sources</span>
                  <span className="obsidian-inspector__value">GitHub, ArXiv, RSS, ProductHunt</span>
                </div>
              </div>
            </div>

            <div className="obsidian-inspector__section">
              <span className="obsidian-inspector__label">DISCOVERY ACTIONS</span>
              <div className="obsidian-inspector__actions">
                <button
                  type="button"
                  className="obsidian-action-btn"
                  onClick={() => onNavigateToTab?.("brainstorming")}
                >
                  <SparklesIcon size={13} />
                  <span>Deep Agent Investigation</span>
                </button>
                <button
                  type="button"
                  className="obsidian-action-btn"
                  onClick={() => onNavigateToTab?.("idea_vault")}
                >
                  <LightbulbIcon size={13} />
                  <span>Synthesize Startup Idea</span>
                </button>
                <button
                  type="button"
                  className="obsidian-action-btn"
                  onClick={() => onNavigateToTab?.("graph")}
                >
                  <GraphIcon size={13} />
                  <span>Explore in Knowledge Graph</span>
                </button>
              </div>
            </div>
          </div>
        )

      case "idea_vault":
      case "startup_studio":
      case "product_lab":
        return (
          <div className="obsidian-inspector__content">
            <div className="obsidian-inspector__section">
              <span className="obsidian-inspector__label">FOUNDER OS PIPELINE</span>
              <div className="obsidian-inspector__card">
                <div className="obsidian-inspector__row">
                  <span>Stage 1</span>
                  <span className="obsidian-inspector__value">Discovery & Pain Point</span>
                </div>
                <div className="obsidian-inspector__row">
                  <span>Stage 2</span>
                  <span className="obsidian-inspector__value">Idea Validation & Scoring</span>
                </div>
                <div className="obsidian-inspector__row">
                  <span>Stage 3</span>
                  <span className="obsidian-inspector__value">Startup Opportunity Promotion</span>
                </div>
                <div className="obsidian-inspector__row">
                  <span>Stage 4</span>
                  <span className="obsidian-inspector__value obsidian-inspector__value--accent">
                    Product Lab MVP Scaffold
                  </span>
                </div>
              </div>
            </div>

            <div className="obsidian-inspector__section">
              <span className="obsidian-inspector__label">PRODUCT BLUEPRINT HUB</span>
              <p className="obsidian-inspector__desc">
                Blueprints generate complete fullstack project scaffolds to disk with Docker, CI, and test runners.
              </p>
              <button
                type="button"
                className="obsidian-action-btn"
                onClick={() => onNavigateToTab?.("product_lab")}
              >
                <RocketIcon size={13} />
                <span>Open Product Lab Sprints</span>
              </button>
            </div>
          </div>
        )

      case "graph":
        return (
          <div className="obsidian-inspector__content">
            <div className="obsidian-inspector__section">
              <span className="obsidian-inspector__label">KNOWLEDGE GRAPH STATS</span>
              <div className="obsidian-inspector__card">
                <div className="obsidian-inspector__row">
                  <span>Total Entities</span>
                  <span className="obsidian-inspector__value">{vaultStats?.total_entities || "60+"}</span>
                </div>
                <div className="obsidian-inspector__row">
                  <span>Relationships</span>
                  <span className="obsidian-inspector__value">{vaultStats?.total_relationships || "120+"}</span>
                </div>
                <div className="obsidian-inspector__row">
                  <span>Graph Model</span>
                  <span className="obsidian-inspector__value">Explicit Traversable Edges</span>
                </div>
              </div>
            </div>

            <div className="obsidian-inspector__section">
              <span className="obsidian-inspector__label">GRAPH SHORTCUTS</span>
              <div className="obsidian-inspector__actions">
                <button
                  type="button"
                  className="obsidian-action-btn"
                  onClick={() => onNavigateToTab?.("brainstorming")}
                >
                  <SparklesIcon size={13} />
                  <span>Research Node Concept</span>
                </button>
              </div>
            </div>
          </div>
        )

      case "overview":
      default:
        return (
          <div className="obsidian-inspector__content">
            <div className="obsidian-inspector__section">
              <span className="obsidian-inspector__label">VAULT INTELLIGENCE</span>
              <div className="obsidian-inspector__card">
                <div className="obsidian-inspector__row">
                  <span>Knowledge Documents</span>
                  <span className="obsidian-inspector__value">
                    {vaultStats?.total_documents ?? vaultStats?.total_items ?? "—"}
                  </span>
                </div>
                <div className="obsidian-inspector__row">
                  <span>Tech Discoveries</span>
                  <span className="obsidian-inspector__value">{totalDiscoveriesCount}</span>
                </div>
                <div className="obsidian-inspector__row">
                  <span>Autonomous Worker</span>
                  <span className="obsidian-inspector__value">
                    {schedulerStatus?.running ? "Running (300s cycle)" : "Inactive"}
                  </span>
                </div>
              </div>
            </div>

            <div className="obsidian-inspector__section">
              <span className="obsidian-inspector__label">QUICK VAULT ACTIONS</span>
              <div className="obsidian-inspector__actions">
                <button
                  type="button"
                  className="obsidian-action-btn"
                  onClick={() => onNavigateToTab?.("brainstorming")}
                >
                  <SparklesIcon size={13} />
                  <span>Launch Deep Agent</span>
                </button>
                <button
                  type="button"
                  className="obsidian-action-btn"
                  onClick={() => onNavigateToTab?.("discoveries")}
                >
                  <BrainIcon size={13} />
                  <span>View Tech Discoveries</span>
                </button>
                <button
                  type="button"
                  className="obsidian-action-btn"
                  onClick={() => onNavigateToTab?.("graph")}
                >
                  <GraphIcon size={13} />
                  <span>Open Knowledge Graph</span>
                </button>
              </div>
            </div>
          </div>
        )
    }
  }

  return (
    <aside className="obsidian-inspector" aria-label="Context Inspector">
      <div className="obsidian-inspector__header">
        <div className="obsidian-inspector__title-wrap">
          <PanelRightIcon size={14} color="var(--obsidian-accent, #A78BFA)" />
          <span className="obsidian-inspector__title">INSPECTOR</span>
        </div>
        <button
          type="button"
          className="obsidian-icon-btn"
          onClick={onToggle}
          title="Collapse inspector (⌘B)"
          aria-label="Collapse inspector"
        >
          <XIcon size={14} />
        </button>
      </div>

      {renderContextualBody()}
    </aside>
  )
}
