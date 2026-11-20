import React, { useMemo } from "react"
import { CopyIcon, CheckCircleIcon, ExternalLinkIcon, LinkIcon } from "./Icons"

export function MarkdownRenderer({
  content = "",
  onWikiLinkClick,
  className = "",
}) {
  const [copiedCodeId, setCopiedCodeId] = React.useState(null)

  const handleCopyCode = (text, id) => {
    navigator.clipboard.writeText(text)
    setCopiedCodeId(id)
    setTimeout(() => setCopiedCodeId(null), 2000)
  }

  // Parse lines into structured tokens
  const renderedElements = useMemo(() => {
    if (!content || typeof content !== "string") {
      return <div className="obsidian-md-empty">No content to display.</div>
    }

    const lines = content.split("\n")
    const elements = []
    let inCodeBlock = false
    let codeLanguage = ""
    let codeLines = []
    let inTable = false
    let tableRows = []
    let inList = false
    let listItems = []
    let isOrderedList = false

    const flushList = () => {
      if (!inList) return
      const ListTag = isOrderedList ? "ol" : "ul"
      elements.push(
        <ListTag key={`list-${elements.length}`} className="obsidian-md-list">
          {listItems.map((item, idx) => (
            <li key={idx} className={item.isChecklist ? "obsidian-checklist-item" : ""}>
              {item.isChecklist && (
                <input
                  type="checkbox"
                  checked={item.checked}
                  readOnly
                  className="obsidian-checkbox"
                />
              )}
              {renderInline(item.text, onWikiLinkClick)}
            </li>
          ))}
        </ListTag>
      )
      inList = false
      listItems = []
    }

    const flushTable = () => {
      if (!inTable) return
      if (tableRows.length > 0) {
        const header = tableRows[0]
        const body = tableRows.slice(1)
        elements.push(
          <div key={`table-${elements.length}`} className="obsidian-table-wrap">
            <table className="obsidian-table">
              <thead>
                <tr>
                  {header.map((cell, idx) => (
                    <th key={idx}>{renderInline(cell.trim(), onWikiLinkClick)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {body.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx}>{renderInline(cell.trim(), onWikiLinkClick)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      }
      inTable = false
      tableRows = []
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]

      // Code blocks
      if (line.trim().startsWith("```")) {
        if (inCodeBlock) {
          const codeString = codeLines.join("\n")
          const blockId = `code-${elements.length}`
          elements.push(
            <div key={blockId} className="obsidian-codeblock">
              <div className="obsidian-codeblock__header">
                <span className="obsidian-codeblock__lang">{codeLanguage || "text"}</span>
                <button
                  type="button"
                  className="obsidian-codeblock__copy"
                  onClick={() => handleCopyCode(codeString, blockId)}
                  title="Copy code"
                >
                  {copiedCodeId === blockId ? <CheckCircleIcon size={12} color="#8ccf9b" /> : <CopyIcon size={12} />}
                  <span>{copiedCodeId === blockId ? "Copied!" : "Copy"}</span>
                </button>
              </div>
              <pre className="obsidian-codeblock__pre">
                <code>{codeString}</code>
              </pre>
            </div>
          )
          inCodeBlock = false
          codeLines = []
          codeLanguage = ""
        } else {
          flushList()
          flushTable()
          inCodeBlock = true
          codeLanguage = line.trim().slice(3).trim()
        }
        continue
      }

      if (inCodeBlock) {
        codeLines.push(line)
        continue
      }

      // Tables
      if (line.trim().startsWith("|") && line.trim().endsWith("|")) {
        flushList()
        const cells = line
          .trim()
          .slice(1, -1)
          .split("|")
        // Check if it's separator line |---|---|
        if (cells.every((c) => /^\s*:?-+:?\s*$/.test(c))) {
          // delimiter, skip
          continue
        }
        inTable = true
        tableRows.push(cells)
        continue
      } else if (inTable) {
        flushTable()
      }

      // Checklists & Lists
      const checklistMatch = line.match(/^(\s*)([-*]|\d+\.)\s+\[([ xX])\]\s+(.*)/)
      if (checklistMatch) {
        inList = true
        isOrderedList = false
        listItems.push({
          isChecklist: true,
          checked: checklistMatch[3].toLowerCase() === "x",
          text: checklistMatch[4],
        })
        continue
      }

      const listMatch = line.match(/^(\s*)([-*]|\d+\.)\s+(.*)/)
      if (listMatch) {
        inList = true
        isOrderedList = !isNaN(parseInt(listMatch[2]))
        listItems.push({
          isChecklist: false,
          text: listMatch[3],
        })
        continue
      } else if (inList) {
        flushList()
      }

      // Empty line
      if (!line.trim()) {
        continue
      }

      // Headings
      if (line.startsWith("# ")) {
        elements.push(
          <h1 key={`h1-${elements.length}`} className="obsidian-md-h1">
            {renderInline(line.slice(2), onWikiLinkClick)}
          </h1>
        )
        continue
      }
      if (line.startsWith("## ")) {
        elements.push(
          <h2 key={`h2-${elements.length}`} className="obsidian-md-h2">
            {renderInline(line.slice(3), onWikiLinkClick)}
          </h2>
        )
        continue
      }
      if (line.startsWith("### ")) {
        elements.push(
          <h3 key={`h3-${elements.length}`} className="obsidian-md-h3">
            {renderInline(line.slice(4), onWikiLinkClick)}
          </h3>
        )
        continue
      }
      if (line.startsWith("#### ")) {
        elements.push(
          <h4 key={`h4-${elements.length}`} className="obsidian-md-h4">
            {renderInline(line.slice(5), onWikiLinkClick)}
          </h4>
        )
        continue
      }

      // Blockquotes & Callouts
      if (line.startsWith("> ")) {
        const quoteContent = line.slice(2).trim()
        const calloutMatch = quoteContent.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)/i)
        if (calloutMatch) {
          const type = calloutMatch[1].toUpperCase()
          const rest = calloutMatch[2]
          elements.push(
            <div key={`callout-${elements.length}`} className={`obsidian-callout obsidian-callout--${type.toLowerCase()}`}>
              <div className="obsidian-callout__title">
                <span className="obsidian-callout__badge">{type}</span>
              </div>
              {rest && <p className="obsidian-callout__text">{renderInline(rest, onWikiLinkClick)}</p>}
            </div>
          )
        } else {
          elements.push(
            <blockquote key={`quote-${elements.length}`} className="obsidian-blockquote">
              {renderInline(quoteContent, onWikiLinkClick)}
            </blockquote>
          )
        }
        continue
      }

      // Horizontal divider
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
        elements.push(<hr key={`hr-${elements.length}`} className="obsidian-hr" />)
        continue
      }

      // Normal paragraph
      elements.push(
        <p key={`p-${elements.length}`} className="obsidian-md-p">
          {renderInline(line, onWikiLinkClick)}
        </p>
      )
    }

    flushList()
    flushTable()

    return elements
  }, [content, copiedCodeId, onWikiLinkClick])

  return <div className={`obsidian-markdown-body ${className}`}>{renderedElements}</div>
}

// Inline formatting: Wiki links [[...]], Markdown links [...](...), bold, italic, code
function renderInline(text, onWikiLinkClick) {
  if (!text) return null

  // Pattern for [[wiki link]] or [markdown](link) or `code` or **bold** or *italic*
  const tokenRegex = /(\[\[.*?\]\]|\[.*?\]\(.*?\)|\`.*?\`|\*\*.*?\*\*|\*.*?\*|#[a-zA-Z0-9_\-]+)/g
  const parts = text.split(tokenRegex)

  return parts.map((part, idx) => {
    if (!part) return null

    // Wiki Links [[Target]] or [[Target|Alias]]
    if (part.startsWith("[[") && part.endsWith("]]")) {
      const inner = part.slice(2, -2)
      const [target, alias] = inner.split("|")
      const displayText = alias ? alias.trim() : target.trim()
      return (
        <span
          key={idx}
          className="obsidian-wiki-link"
          onClick={() => onWikiLinkClick && onWikiLinkClick(target.trim())}
          title={`Open note: [[${target.trim()}]]`}
          role="button"
          tabIndex={0}
        >
          <span className="obsidian-wiki-link__brackets">[[</span>
          <span className="obsidian-wiki-link__target">{displayText}</span>
          <span className="obsidian-wiki-link__brackets">]]</span>
        </span>
      )
    }

    // Markdown Links [Label](URL)
    const mdLinkMatch = part.match(/^\[(.*?)\]\((.*?)\)$/)
    if (mdLinkMatch) {
      return (
        <a
          key={idx}
          href={mdLinkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="obsidian-md-link"
        >
          {mdLinkMatch[1]}
          <ExternalLinkIcon size={11} />
        </a>
      )
    }

    // Inline Code `code`
    if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
      return (
        <code key={idx} className="obsidian-inline-code">
          {part.slice(1, -1)}
        </code>
      )
    }

    // Bold **text**
    if (part.startsWith("**") && part.endsWith("**") && part.length >= 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>
    }

    // Italic *text*
    if (part.startsWith("*") && part.endsWith("*") && part.length >= 2) {
      return <em key={idx}>{part.slice(1, -1)}</em>
    }

    // Tag #tag
    if (part.startsWith("#") && part.length > 1 && !part.includes(" ")) {
      return (
        <span key={idx} className="obsidian-inline-tag">
          {part}
        </span>
      )
    }

    return part
  })
}
