import React, { useState, useRef } from "react"
import { MarkdownRenderer } from "./MarkdownRenderer"
import {
  LinkIcon,
  SplitIcon,
  ListIcon,
  CheckCircleIcon,
} from "./Icons"

export function MarkdownEditor({
  value = "",
  onChange,
  onWikiLinkClick,
  placeholder = "Write Markdown note... Use [[WikiLinks]] to connect ideas...",
  minHeight = "360px",
}) {
  const [mode, setMode] = useState("split") // "edit" | "preview" | "split"
  const textareaRef = useRef(null)

  const insertSyntax = (before, after = "") => {
    const textarea = textareaRef.current
    if (!textarea) return
    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const selected = value.substring(start, end)
    const replacement = `${before}${selected || "text"}${after}`
    const newValue = value.substring(0, start) + replacement + value.substring(end)
    onChange(newValue)

    setTimeout(() => {
      textarea.focus()
      textarea.setSelectionRange(
        start + before.length,
        start + before.length + (selected ? selected.length : 4)
      )
    }, 20)
  }

  const handleKeyDown = (e) => {
    // Tab key inserts 2 spaces
    if (e.key === "Tab") {
      e.preventDefault()
      const textarea = textareaRef.current
      if (!textarea) return
      const start = textarea.selectionStart
      const end = textarea.selectionEnd
      const newValue = value.substring(0, start) + "  " + value.substring(end)
      onChange(newValue)
      setTimeout(() => {
        textarea.selectionStart = textarea.selectionEnd = start + 2
      }, 0)
    }

    // Ctrl+B: Bold
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
      e.preventDefault()
      insertSyntax("**", "**")
    }

    // Ctrl+I: Italic
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "i") {
      e.preventDefault()
      insertSyntax("*", "*")
    }

    // Ctrl+K: Wiki Link
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault()
      insertSyntax("[[", "]]")
    }
  }

  const wordsCount = value.trim() ? value.trim().split(/\s+/).length : 0
  const charCount = value.length

  return (
    <div className="obsidian-editor">
      {/* Formatting Toolbar */}
      <div className="obsidian-editor__toolbar">
        <div className="obsidian-editor__tools">
          <button
            type="button"
            className="obsidian-editor__tool"
            onClick={() => insertSyntax("**", "**")}
            title="Bold (⌘B)"
          >
            <strong>B</strong>
          </button>
          <button
            type="button"
            className="obsidian-editor__tool"
            onClick={() => insertSyntax("*", "*")}
            title="Italic (⌘I)"
          >
            <em>I</em>
          </button>
          <button
            type="button"
            className="obsidian-editor__tool"
            onClick={() => insertSyntax("# ")}
            title="Heading 1"
          >
            H1
          </button>
          <button
            type="button"
            className="obsidian-editor__tool"
            onClick={() => insertSyntax("## ")}
            title="Heading 2"
          >
            H2
          </button>
          <button
            type="button"
            className="obsidian-editor__tool"
            onClick={() => insertSyntax("### ")}
            title="Heading 3"
          >
            H3
          </button>
          <span className="obsidian-editor__divider" />
          <button
            type="button"
            className="obsidian-editor__tool obsidian-editor__tool--accent"
            onClick={() => insertSyntax("[[", "]]")}
            title="Wiki Link (⌘K)"
          >
            [[Link]]
          </button>
          <button
            type="button"
            className="obsidian-editor__tool"
            onClick={() => insertSyntax("`", "`")}
            title="Inline Code"
          >
            `code`
          </button>
          <button
            type="button"
            className="obsidian-editor__tool"
            onClick={() => insertSyntax("```\n", "\n```")}
            title="Code Block"
          >
            ```
          </button>
          <span className="obsidian-editor__divider" />
          <button
            type="button"
            className="obsidian-editor__tool"
            onClick={() => insertSyntax("- [ ] ")}
            title="Checklist Item"
          >
            ☑
          </button>
          <button
            type="button"
            className="obsidian-editor__tool"
            onClick={() => insertSyntax("- ")}
            title="Bullet List"
          >
            • List
          </button>
          <button
            type="button"
            className="obsidian-editor__tool"
            onClick={() => insertSyntax("> [!NOTE] ")}
            title="Obsidian Callout"
          >
            [!] Note
          </button>
          <button
            type="button"
            className="obsidian-editor__tool"
            onClick={() => insertSyntax("| Column 1 | Column 2 |\n|---|---|\n| Item 1 | Item 2 |")}
            title="Table"
          >
            Table
          </button>
        </div>

        {/* View Mode Switcher */}
        <div className="obsidian-editor__modes">
          <button
            type="button"
            className={`obsidian-mode-btn ${mode === "edit" ? "is-active" : ""}`}
            onClick={() => setMode("edit")}
          >
            Source
          </button>
          <button
            type="button"
            className={`obsidian-mode-btn ${mode === "split" ? "is-active" : ""}`}
            onClick={() => setMode("split")}
          >
            Live Split
          </button>
          <button
            type="button"
            className={`obsidian-mode-btn ${mode === "preview" ? "is-active" : ""}`}
            onClick={() => setMode("preview")}
          >
            Preview
          </button>
        </div>
      </div>

      {/* Editor Body */}
      <div className={`obsidian-editor__body obsidian-editor__body--${mode}`}>
        {(mode === "edit" || mode === "split") && (
          <div className="obsidian-editor__pane obsidian-editor__pane--source">
            <textarea
              ref={textareaRef}
              className="obsidian-editor__textarea"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={placeholder}
              style={{ minHeight }}
              spellCheck="false"
            />
          </div>
        )}

        {(mode === "preview" || mode === "split") && (
          <div className="obsidian-editor__pane obsidian-editor__pane--preview" style={{ minHeight }}>
            <MarkdownRenderer
              content={value}
              onWikiLinkClick={onWikiLinkClick}
            />
          </div>
        )}
      </div>

      {/* Footer Info */}
      <div className="obsidian-editor__footer">
        <span className="obsidian-editor__stats">
          {wordsCount} words · {charCount} characters
        </span>
        <span className="obsidian-editor__hint">
          Markdown + Obsidian WikiLinks <code>[[Title]]</code> supported
        </span>
      </div>
    </div>
  )
}
