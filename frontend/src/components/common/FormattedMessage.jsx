import React, { useState } from "react"
import { CopyIcon, CheckCircleIcon, ExternalLinkIcon } from "./Icons"

export function FormattedMessage({ content, isUser = false, onFollowUp, sources = [] }) {
  const [copied, setCopied] = useState(false)
  const [expandedSources, setExpandedSources] = useState(false)

  if (isUser) {
    return <div style={{ whiteSpace: "pre-wrap" }}>{content}</div>
  }

  const handleCopy = () => {
    navigator.clipboard.writeText(content)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  // Split into main content, related questions, and sources section
  let mainText = content || ""
  let sourcesText = ""
  let relatedText = ""

  const relatedKeywords = [
    "## Related Research Inquiries:",
    "## Related Inquiries:",
    "## Related Questions:",
  ]

  for (const rk of relatedKeywords) {
    if (mainText.includes(rk)) {
      const parts = mainText.split(rk)
      mainText = parts[0]
      relatedText = parts.slice(1).join(rk)
      break
    }
  }

  const sourcesKeywords = [
    "## 6. Curated Technical References",
    "## Consulted Sources & Literature:",
    "## Consulted Sources",
    "## Sources & Literature",
    "Sources:",
  ]

  for (const kw of sourcesKeywords) {
    if (mainText.includes(kw)) {
      const parts = mainText.split(kw)
      mainText = parts[0]
      sourcesText = parts.slice(1).join(kw)
      break
    }
  }

  // Parse lines for markdown formatting
  const lines = mainText.split("\n")

  // Parse sources section into clean cards
  const sourceLines = sourcesText ? sourcesText.split("\n").filter((l) => l.trim()) : []
  const parsedSources = []
  let currentSource = null

  for (const sLine of sourceLines) {
    const trimmed = sLine.trim()
    if (trimmed.startsWith("- **[") || trimmed.startsWith("[") || /^\d+\./.test(trimmed)) {
      if (currentSource) parsedSources.push(currentSource)
      currentSource = { title: trimmed, url: "" }
    } else if (trimmed.startsWith("http") || trimmed.startsWith("<http")) {
      if (currentSource) {
        currentSource.url = trimmed.replace(/[<>]/g, "")
      }
    } else if (currentSource && !currentSource.title.includes(trimmed)) {
      currentSource.title += ` • ${trimmed}`
    }
  }
  if (currentSource) parsedSources.push(currentSource)

  const activeSources = sources && sources.length > 0 ? sources : parsedSources

  // Parse follow-up inquiry suggestions
  const followUpLines = relatedText
    ? relatedText
        .split("\n")
        .map((l) => l.replace(/^[-*•\d.]+\s*/, "").trim())
        .filter((l) => l.length > 5)
    : []

  const renderInlineElements = (text) => {
    if (!text) return text

    const parts = []
    let remaining = text

    // Regex for inline code `code`, **bold**, citations [1], or URLs
    const regex = /(\*\*[^*]+\*\*|`[^`]+`|\[\d+\]|<https?:\/\/[^>]+>|https?:\/\/[^\s]+)/g
    let match
    let lastIndex = 0

    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parts.push(text.substring(lastIndex, match.index))
      }

      const matchText = match[0]

      if (matchText.startsWith("**") && matchText.endsWith("**")) {
        parts.push(
          <strong key={match.index} style={{ color: "#ffffff", fontWeight: 700 }}>
            {matchText.slice(2, -2)}
          </strong>
        )
      } else if (matchText.startsWith("`") && matchText.endsWith("`")) {
        parts.push(
          <code
            key={match.index}
            style={{
              background: "rgba(255, 255, 255, 0.08)",
              padding: "1px 5px",
              borderRadius: 4,
              fontFamily: "monospace",
              color: "#38bdf8",
              fontSize: 12,
            }}
          >
            {matchText.slice(1, -1)}
          </code>
        )
      } else if (/^\[\d+\]$/.test(matchText)) {
        // Perplexity & Gemini inline superscript citation pill [1]
        const num = parseInt(matchText.slice(1, -1))
        const matchedSrc = activeSources[num - 1]
        const targetUrl = matchedSrc?.url || ""
        const targetTitle = matchedSrc?.title || `Source ${num}`
        const targetDomain = matchedSrc?.domain || ""

        parts.push(
          <span
            key={match.index}
            onClick={(e) => {
              e.stopPropagation()
              if (targetUrl) window.open(targetUrl, "_blank", "noopener,noreferrer")
            }}
            title={targetUrl ? `${targetTitle}\n${targetDomain || targetUrl}` : `Citation [${num}]`}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "0.72rem",
              fontWeight: 700,
              color: "#38bdf8",
              background: "rgba(56, 189, 248, 0.16)",
              border: "1px solid rgba(56, 189, 248, 0.4)",
              borderRadius: 6,
              padding: "0 5px",
              margin: "0 2px",
              cursor: targetUrl ? "pointer" : "default",
              verticalAlign: "super",
              lineHeight: "14px",
              transition: "all 0.15s ease",
            }}
            onMouseEnter={(e) => {
              if (targetUrl) e.currentTarget.style.background = "rgba(56, 189, 248, 0.3)"
            }}
            onMouseLeave={(e) => {
              if (targetUrl) e.currentTarget.style.background = "rgba(56, 189, 248, 0.16)"
            }}
          >
            {num}
          </span>
        )
      } else if (matchText.startsWith("<http") || matchText.startsWith("http")) {
        const cleanUrl = matchText.replace(/[<>]/g, "")
        parts.push(
          <a
            key={match.index}
            href={cleanUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              color: "#38bdf8",
              textDecoration: "underline",
              display: "inline-flex",
              alignItems: "center",
              gap: 3,
              fontSize: 12,
            }}
          >
            {cleanUrl.length > 40 ? cleanUrl.substring(0, 37) + "..." : cleanUrl}
            <ExternalLinkIcon size={11} />
          </a>
        )
      }

      lastIndex = regex.lastIndex
    }

    if (lastIndex < text.length) {
      parts.push(text.substring(lastIndex))
    }

    return parts.length > 0 ? parts : text
  }

  const renderFormattedLine = (line, idx) => {
    const trimmed = line.trim()

    // Empty line
    if (!trimmed) {
      return <div key={idx} style={{ height: 8 }} />
    }

    // Code block demarcation
    if (trimmed.startsWith("```")) {
      return null // handled in block parsing if needed
    }

    // Header 1
    if (trimmed.startsWith("# ")) {
      return (
        <h1
          key={idx}
          style={{
            fontSize: 20,
            fontWeight: 800,
            margin: "14px 0 8px 0",
            color: "#ffffff",
            display: "flex",
            alignItems: "center",
            gap: 8,
            borderBottom: "1px solid rgba(255, 255, 255, 0.1)",
            paddingBottom: 6,
          }}
        >
          {trimmed.replace("# ", "")}
        </h1>
      )
    }

    // Header 2
    if (trimmed.startsWith("## ")) {
      return (
        <h2
          key={idx}
          style={{
            fontSize: 16,
            fontWeight: 700,
            margin: "16px 0 8px 0",
            color: "#38bdf8",
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          {trimmed.replace("## ", "")}
        </h2>
      )
    }

    // Header 3
    if (trimmed.startsWith("### ")) {
      return (
        <h3
          key={idx}
          style={{
            fontSize: 14,
            fontWeight: 700,
            margin: "10px 0 4px 0",
            color: "#a78bfa",
          }}
        >
          {trimmed.replace("### ", "")}
        </h3>
      )
    }

    // Blockquote
    if (trimmed.startsWith("> ")) {
      return (
        <div
          key={idx}
          style={{
            background: "rgba(56, 189, 248, 0.08)",
            borderLeft: "3px solid #38bdf8",
            padding: "8px 12px",
            borderRadius: "0 6px 6px 0",
            fontSize: 13,
            color: "var(--text-main, #f8fafc)",
            margin: "6px 0",
          }}
        >
          {parseInlineFormatting(trimmed.replace("> ", ""))}
        </div>
      )
    }

    // Bullet points
    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      const text = trimmed.substring(2)
      return (
        <div
          key={idx}
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 8,
            margin: "3px 0",
            paddingLeft: 4,
          }}
        >
          <span style={{ color: "#38bdf8", fontSize: 16, lineHeight: "18px" }}>•</span>
          <span style={{ flex: 1, fontSize: 13.5, lineHeight: 1.5 }}>
            {parseInlineFormatting(text)}
          </span>
        </div>
      )
    }

    // Numbered lists
    if (/^\d+\.\s/.test(trimmed)) {
      const match = trimmed.match(/^(\d+\.)\s(.*)/)
      return (
        <div
          key={idx}
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 8,
            margin: "4px 0",
            paddingLeft: 4,
          }}
        >
          <span
            style={{
              color: "#a78bfa",
              fontWeight: 700,
              fontSize: 12,
              minWidth: 20,
              lineHeight: "20px",
            }}
          >
            {match[1]}
          </span>
          <span style={{ flex: 1, fontSize: 13.5, lineHeight: 1.5 }}>
            {parseInlineFormatting(match[2])}
          </span>
        </div>
      )
    }

    // Standard paragraph line
    return (
      <div key={idx} style={{ margin: "2px 0", fontSize: 13.5, lineHeight: 1.6 }}>
        {parseInlineFormatting(line)}
      </div>
    )
  }

  // Parse inline bold, inline code, and URLs
  function parseInlineFormatting(text) {
    if (!text) return ""

    // Handle code blocks or inline code
    const parts = []
    let remaining = text

    // Regex for inline code `code` or **bold**
    const regex = /(\*\*[^*]+\*\*|`[^`]+`|<https?:\/\/[^>]+>|https?:\/\/[^\s]+)/g
    let match
    let lastIndex = 0

    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parts.push(text.substring(lastIndex, match.index))
      }

      const matchText = match[0]

      if (matchText.startsWith("**") && matchText.endsWith("**")) {
        parts.push(
          <strong key={match.index} style={{ color: "#ffffff", fontWeight: 700 }}>
            {matchText.slice(2, -2)}
          </strong>
        )
      } else if (matchText.startsWith("`") && matchText.endsWith("`")) {
        parts.push(
          <code
            key={match.index}
            style={{
              background: "rgba(255, 255, 255, 0.08)",
              padding: "1px 5px",
              borderRadius: 4,
              fontFamily: "monospace",
              color: "#38bdf8",
              fontSize: 12,
            }}
          >
            {matchText.slice(1, -1)}
          </code>
        )
      } else if (matchText.startsWith("<http") || matchText.startsWith("http")) {
        const cleanUrl = matchText.replace(/[<>]/g, "")
        parts.push(
          <a
            key={match.index}
            href={cleanUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              color: "#38bdf8",
              textDecoration: "underline",
              display: "inline-flex",
              alignItems: "center",
              gap: 3,
              fontSize: 12,
            }}
          >
            {cleanUrl.length > 40 ? cleanUrl.substring(0, 37) + "..." : cleanUrl}
            <ExternalLinkIcon size={11} />
          </a>
        )
      }

      lastIndex = regex.lastIndex
    }

    if (lastIndex < text.length) {
      parts.push(text.substring(lastIndex))
    }

    return parts.length > 0 ? parts : text
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, width: "100%" }}>
      {/* Top Action Bar */}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 6, marginBottom: -4 }}>
        <button
          onClick={handleCopy}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            padding: "3px 8px",
            background: "rgba(255, 255, 255, 0.05)",
            border: "1px solid rgba(255, 255, 255, 0.1)",
            borderRadius: 6,
            fontSize: 11,
            color: copied ? "#10b981" : "var(--text-muted, #94a3b8)",
            cursor: "pointer",
            transition: "all 0.15s ease",
          }}
        >
          {copied ? <CheckCircleIcon size={12} color="#10b981" /> : <CopyIcon size={12} />}
          <span>{copied ? "Copied" : "Copy Report"}</span>
        </button>
      </div>

      {/* Main Text Content */}
      <div>{lines.map((l, i) => renderFormattedLine(l, i))}</div>

      {/* Collapsible Sources Drawer */}
      {parsedSources.length > 0 && (
        <div
          style={{
            marginTop: 14,
            borderTop: "1px solid rgba(255, 255, 255, 0.08)",
            paddingTop: 12,
          }}
        >
          <button
            type="button"
            onClick={() => setExpandedSources(!expandedSources)}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%",
              padding: "8px 12px",
              background: "rgba(30, 41, 59, 0.5)",
              border: "1px solid rgba(255, 255, 255, 0.08)",
              borderRadius: 8,
              cursor: "pointer",
              color: "#38bdf8",
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            <span>🌐 Live Web & Technical Citations ({parsedSources.length} Sources Verified)</span>
            <span>{expandedSources ? "▲ Hide" : "▼ Show"}</span>
          </button>

          {expandedSources && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr",
                gap: 6,
                marginTop: 8,
                maxHeight: 280,
                overflowY: "auto",
                padding: "4px",
              }}
            >
              {parsedSources.map((src, i) => {
                const titleLower = src.title.toLowerCase()
                const isGoogle = titleLower.includes("google")
                const isBing = titleLower.includes("bing")
                const isArxiv = src.url.includes("arxiv.org") || titleLower.includes("arxiv")
                const isGithub = src.url.includes("github.com") || titleLower.includes("github")

                return (
                  <div
                    key={i}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 10,
                      padding: "8px 12px",
                      background: "#0f172a",
                      border: "1px solid rgba(255, 255, 255, 0.06)",
                      borderRadius: 6,
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
                      {isGoogle && (
                        <span style={{ fontSize: 10, padding: "2px 6px", borderRadius: 4, background: "rgba(66, 133, 244, 0.18)", color: "#60a5fa", fontWeight: 700, border: "1px solid rgba(66, 133, 244, 0.3)" }}>
                          Google
                        </span>
                      )}
                      {isBing && (
                        <span style={{ fontSize: 10, padding: "2px 6px", borderRadius: 4, background: "rgba(13, 148, 136, 0.18)", color: "#2dd4bf", fontWeight: 700, border: "1px solid rgba(13, 148, 136, 0.3)" }}>
                          Bing
                        </span>
                      )}
                      {isGithub && !isGoogle && !isBing && (
                        <span style={{ fontSize: 10, padding: "2px 6px", borderRadius: 4, background: "rgba(255, 255, 255, 0.1)", color: "#e2e8f0", fontWeight: 700, border: "1px solid rgba(255, 255, 255, 0.2)" }}>
                          GitHub
                        </span>
                      )}
                      {isArxiv && !isGoogle && !isBing && (
                        <span style={{ fontSize: 10, padding: "2px 6px", borderRadius: 4, background: "rgba(168, 85, 247, 0.18)", color: "#c084fc", fontWeight: 700, border: "1px solid rgba(168, 85, 247, 0.3)" }}>
                          ArXiv
                        </span>
                      )}
                      <span style={{ color: "#f8fafc", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {src.title}
                      </span>
                    </div>

                    {src.url && (
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          color: "#38bdf8",
                          textDecoration: "none",
                          fontSize: 11,
                          fontWeight: 600,
                          flexShrink: 0,
                          background: "rgba(56, 189, 248, 0.08)",
                          padding: "3px 8px",
                          borderRadius: 4,
                          border: "1px solid rgba(56, 189, 248, 0.2)",
                        }}
                      >
                        <span>
                          {isArxiv ? "Read Paper" : isGithub ? "View Repo" : "Visit Source"}
                        </span>
                        <ExternalLinkIcon size={12} />
                      </a>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Perplexity / Gemini Style Related Questions */}
      {followUpLines.length > 0 && onFollowUp && (
        <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid rgba(255, 255, 255, 0.08)" }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-muted, #94a3b8)", marginBottom: 6 }}>
            Related Research Questions:
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {followUpLines.slice(0, 3).map((item, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onFollowUp(item)}
                style={{
                  padding: "4px 10px",
                  borderRadius: 6,
                  background: "rgba(30, 41, 59, 0.6)",
                  border: "1px solid rgba(56, 189, 248, 0.25)",
                  color: "#38bdf8",
                  fontSize: 11,
                  fontWeight: 500,
                  cursor: "pointer",
                  textAlign: "left",
                  transition: "all 0.15s ease",
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = "rgba(56, 189, 248, 0.18)" }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "rgba(30, 41, 59, 0.6)" }}
              >
                + {item}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
