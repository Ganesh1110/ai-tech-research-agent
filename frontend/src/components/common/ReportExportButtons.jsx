import React from "react"

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

function inlineMarkdown(value) {
  return escapeHtml(value)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
}

function markdownToHtml(markdown) {
  const lines = String(markdown || "").split(/\r?\n/)
  const blocks = []
  let paragraph = []
  let listType = null
  let listItems = []

  const flushParagraph = () => {
    if (!paragraph.length) return
    blocks.push(`<p>${paragraph.map(inlineMarkdown).join("<br>")}</p>`)
    paragraph = []
  }
  const flushList = () => {
    if (!listItems.length) return
    blocks.push(`<${listType}>${listItems.map((item) => `<li>${inlineMarkdown(item)}</li>`).join("")}</${listType}>`)
    listItems = []
    listType = null
  }

  for (const line of lines) {
    const heading = line.match(/^(#{1,3})\s+(.+)$/)
    const bullet = line.match(/^\s*[-*]\s+(.+)$/)
    const numbered = line.match(/^\s*\d+[.)]\s+(.+)$/)
    const quote = line.match(/^>\s?(.*)$/)
    if (!line.trim()) {
      flushParagraph()
      flushList()
    } else if (heading) {
      flushParagraph()
      flushList()
      const level = heading[1].length
      blocks.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`)
    } else if (bullet || numbered) {
      flushParagraph()
      const nextType = bullet ? "ul" : "ol"
      if (listType && listType !== nextType) flushList()
      listType = nextType
      listItems.push((bullet || numbered)[1])
    } else if (quote) {
      flushParagraph()
      flushList()
      blocks.push(`<blockquote>${inlineMarkdown(quote[1])}</blockquote>`)
    } else {
      flushList()
      paragraph.push(line)
    }
  }
  flushParagraph()
  flushList()
  return blocks.join("\n")
}

export function downloadMarkdown(filename, markdown) {
  const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = filename.endsWith(".md") ? filename : `${filename}.md`
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

export function printMarkdownPdf(title, markdown) {
  const popup = window.open("", "_blank")
  if (!popup) return false
  popup.opener = null
  popup.document.open()
  popup.document.write(`<!doctype html>
<html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
  @page { margin: 18mm; }
  body { color: #172033; font: 11pt/1.55 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; max-width: 850px; margin: 32px auto; padding: 0 28px; }
  h1 { font-size: 25pt; line-height: 1.2; margin: 0 0 18px; border-bottom: 2px solid #dbe2ea; padding-bottom: 10px; }
  h2 { font-size: 16pt; margin: 24px 0 8px; page-break-after: avoid; }
  h3 { font-size: 12pt; margin: 18px 0 6px; page-break-after: avoid; }
  p { margin: 8px 0; } li { margin: 4px 0; padding-left: 3px; }
  blockquote { margin: 12px 0; padding: 4px 14px; border-left: 3px solid #64748b; color: #475569; }
  code { font: 9.5pt ui-monospace, SFMono-Regular, Menlo, monospace; background: #f1f5f9; padding: 1px 4px; border-radius: 3px; }
  @media print { body { margin: 0; max-width: none; padding: 0; } }
</style></head><body>${markdownToHtml(markdown)}</body></html>`)
  popup.document.close()
  popup.onload = () => {
    popup.focus()
    popup.print()
  }
  return true
}

export function ReportExportButtons({ title, filename, markdown, compact = false }) {
  const buttonStyle = {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: compact ? "6px 9px" : "7px 11px",
    borderRadius: 7,
    border: "1px solid var(--border-subtle, rgba(148,163,184,.25))",
    background: "var(--bg-secondary, rgba(255,255,255,.04))",
    color: "var(--text-primary, #e2e8f0)",
    fontSize: 11,
    fontWeight: 600,
    cursor: "pointer",
  }
  const handlePdf = () => {
    if (!printMarkdownPdf(title, markdown)) {
      window.alert("Allow pop-ups for this site to open the PDF print view.")
    }
  }
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <button type="button" style={buttonStyle} onClick={() => downloadMarkdown(filename, markdown)}>
        Markdown
      </button>
      <button type="button" style={buttonStyle} onClick={handlePdf}>
        PDF
      </button>
    </div>
  )
}

export function weeklyBriefingMarkdown(briefing) {
  if (!briefing) return ""
  const technologies = (briefing.top_technologies || []).map((item) =>
    `- **${item.name || "Technology"}** (${item.category || "General"}, score ${item.score ?? "n/a"})\n  ${item.why_it_matters || ""}${item.url ? `\n  Source: ${item.url}` : ""}`
  ).join("\n") || "- No technology recommendations."
  const opportunities = (briefing.top_opportunities || []).map((item) =>
    `- **${item.title || "Opportunity"}** — ${item.tagline || ""}\n  Problem: ${item.problem || ""}\n  Solution: ${item.solution || ""}\n  Score: ${item.overall_score ?? "n/a"}`
  ).join("\n") || "- No startup opportunities."
  const mvp = briefing.recommended_mvp || {}
  const skill = briefing.skill_focus || {}
  return `# ${briefing.title || "Weekly Founder Briefing"}\n\n> Week: ${briefing.week_identifier || "n/a"} · Generated: ${briefing.generated_at || "n/a"}\n\n${briefing.summary || ""}\n\n## Technologies to Explore\n${technologies}\n\n## Startup Opportunities\n${opportunities}\n\n## Recommended MVP\n### ${mvp.name || "MVP recommendation"}\n${mvp.tagline || ""}\n\n${mvp.architecture_summary || ""}\n\n### Tech Stack\n${Object.entries(mvp.tech_stack || {}).map(([key, value]) => `- **${key}:** ${value}`).join("\n") || "- Not specified."}\n\n### MVP Epics\n${(mvp.mvp_epics || []).map((item, index) => `${index + 1}. ${item}`).join("\n") || "No epics specified."}\n\n## Skill Focus\n### ${skill.skill_name || "Skill"}\n${skill.why_critical || ""}\n\n${(skill.micro_learning_exercises || []).map((item, index) => `${index + 1}. ${item}`).join("\n")}`
}

export function blueprintMarkdown(blueprint) {
  if (!blueprint) return ""
  return `# ${blueprint.name || "Product Blueprint"}\n\n> ${blueprint.tagline || ""}\n> Status: ${blueprint.status || "draft"} · Created: ${blueprint.created_at || "n/a"}\n\n## Architecture\n${blueprint.architecture_summary || "No architecture summary."}\n\n## Technology Stack\n${Object.entries(blueprint.tech_stack || {}).map(([key, value]) => `- **${key}:** ${value}`).join("\n") || "- Not specified."}\n\n## System Components\n${(blueprint.system_components || []).map((item) => `- **${item.name || item.title || "Component"}:** ${item.description || ""}`).join("\n") || "- No components specified."}\n\n## API Outline\n${(blueprint.api_spec_outline || []).map((item) => `- **${item.method || ""} ${item.path || item.endpoint || ""}:** ${item.description || ""}`).join("\n") || "- No API outline specified."}\n\n## MVP Roadmap\n${(blueprint.mvp_roadmap || []).map((item, index) => `${index + 1}. ${typeof item === "string" ? item : item.title || JSON.stringify(item)}`).join("\n") || "No roadmap specified."}`
}

export function feasibilityMarkdown(report) {
  if (!report) return ""
  const sourceDetails = Array.isArray(report.sources)
    ? report.sources.map((source) => `- [${source.title || source.source || "Source"}](${source.url || ""})`).join("\n")
    : ""
  const sourceCount = Number.isFinite(report.sources) ? report.sources : (Array.isArray(report.sources) ? report.sources.length : 0)
  return `# Feasibility Report: ${report.idea || "Project"}\n\n> Generated: ${report.createdAt || new Date().toISOString()} · Duration: ${report.duration ?? "n/a"} seconds\n\n## Executive Assessment\n${report.finalAnswer || "No assessment content."}\n\n## Run Summary\n- Specialists: ${report.specialists || "n/a"}\n- Tasks completed: ${report.completed ?? 0}/${report.tasks ?? 0}\n- Tasks failed: ${report.failed ?? 0}\n- Sources consulted: ${sourceCount}\n\n## Sources\n${sourceDetails || "Individual source links are not available in this report."}`
}
