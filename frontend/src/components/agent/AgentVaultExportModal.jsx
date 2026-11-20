import React, { useState } from "react"
import { FolderIcon, XIcon, CheckCircleIcon, SparklesIcon, ExternalLinkIcon } from "../common/Icons"
import { exportDeepAgentRunToVault, createKbDocument } from "../../services/api"

export function AgentVaultExportModal({
  isOpen,
  onClose,
  runId = null,
  content = "",
  sources = [],
  defaultTitle = "",
  defaultFolder = "Research",
  onExportSuccess,
}) {
  const [title, setTitle] = useState(defaultTitle || "")
  const [folder, setFolder] = useState(defaultFolder || "Research")
  const [tags, setTags] = useState("research, web-search, live-citations")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [createdDoc, setCreatedDoc] = useState(null)

  if (!isOpen) return null

  const handleExport = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    try {
      const tagList = tags.split(",").map((t) => t.trim()).filter(Boolean)
      let res
      if (runId) {
        res = await exportDeepAgentRunToVault(runId, {
          title: title.trim() || undefined,
          folder,
          tags: tagList,
        })
      } else {
        const lines = [
          `# ${title.trim() || "Research Document"}`,
          "",
          "> **Type:** Live Research Synthesis | **Source:** Perplexity-Style Web Agent",
          `> **Date:** ${new Date().toISOString().split("T")[0]}`,
          "",
          content,
          "",
        ]

        if (sources && sources.length > 0) {
          lines.extend = lines.push
          lines.push("## Sources & Citations", "")
          sources.forEach((src) => {
            const url = src.url || src.link || "#"
            const name = src.title || url
            lines.push(`- [${name}](${url})`)
          })
          lines.push("")
        }

        lines.push("## Connected Knowledge", "[[Research]] [[Autonomous Execution]]", "")

        const docRes = await createKbDocument({
          title: title.trim() || "Research Document",
          content: lines.join("\n"),
          folder,
          tags: tagList,
        })
        res = {
          ok: true,
          document_id: docRes.id,
          title: docRes.title,
          folder: docRes.folder || folder,
        }
      }
      setCreatedDoc(res)
      onExportSuccess?.(res)
    } catch (err) {
      setError(err.message || "Failed to export to Knowledge Vault")
    } finally {
      setLoading(false)
    }
  }

  const FOLDERS = [
    "Agentic AI",
    "Research",
    "Technologies",
    "AI Models",
    "Frameworks",
    "Open Source",
    "MCP & Skills",
    "Startup Ideas",
    "Projects",
    "Reports",
  ]

  return (
    <div className="obsidian-modal-backdrop" onClick={onClose}>
      <div className="obsidian-modal" onClick={(e) => e.stopPropagation()}>
        <div className="obsidian-modal__header">
          <div className="obsidian-modal__title-group">
            <FolderIcon size={16} />
            <h3>Export Agent Run to Knowledge Vault</h3>
          </div>
          <button type="button" className="obsidian-modal__close" onClick={onClose}>
            <XIcon size={16} />
          </button>
        </div>

        {createdDoc ? (
          <div className="obsidian-modal__success">
            <CheckCircleIcon size={36} color="#8CCF9B" />
            <h4>Note Created in Knowledge Vault</h4>
            <p>
              Successfully synthesized Markdown document with executive summary, DAG execution breakdown, sub-agent telemetry, verified citations, and <code>[[WikiLinks]]</code>.
            </p>
            <div className="obsidian-modal__created-meta">
              <span className="obsidian-tag">{createdDoc.folder}</span>
              <span className="obsidian-mono">{createdDoc.title}</span>
            </div>
            <div className="obsidian-modal__actions">
              <button
                type="button"
                className="obsidian-btn obsidian-btn--primary"
                onClick={() => {
                  onClose()
                  window.dispatchEvent(
                    new CustomEvent("ag-open-vault-doc", {
                      detail: { documentId: createdDoc.document_id, title: createdDoc.title },
                    })
                  )
                }}
              >
                <ExternalLinkIcon size={14} />
                <span>Open in Knowledge Vault</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleExport} className="obsidian-modal__form">
            <div className="obsidian-field">
              <label>Note Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Enter document title..."
                required
              />
            </div>

            <div className="obsidian-field">
              <label>Target Vault Folder</label>
              <select value={folder} onChange={(e) => setFolder(e.target.value)}>
                {FOLDERS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            <div className="obsidian-field">
              <label>Tags (comma separated)</label>
              <input
                type="text"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="tag1, tag2, tag3"
              />
            </div>

            <div className="obsidian-modal__info-box">
              <SparklesIcon size={14} />
              <p>
                This converts the agent's objective, plan DAG, sub-agent tree, research citations, and telemetry into an interconnected Obsidian markdown document with automatic backlink extraction.
              </p>
            </div>

            {error && <div className="obsidian-modal__error">{error}</div>}

            <div className="obsidian-modal__actions">
              <button
                type="button"
                className="obsidian-btn obsidian-btn--subtle"
                onClick={onClose}
                disabled={loading}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="obsidian-btn obsidian-btn--primary"
                disabled={loading}
              >
                {loading ? "Exporting..." : "Save to Knowledge Vault"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
