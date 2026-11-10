import React, { useState } from "react"
import { CopyIcon, CheckCircleIcon, ExternalLinkIcon, GlobeIcon, ShieldCheckIcon } from "./Icons"

function getShortDomain(url, domainHint, fallbackSource) {
  let host = domainHint || ""
  if (!host && url) {
    try {
      host = new URL(url).hostname.replace(/^www\./, "")
    } catch (_) {
      host = ""
    }
  }
  if (!host) return fallbackSource || "web"
  // Keep concise domain label like Perplexity (e.g., "ibm.com" -> "ibm", "ai.meta.com" -> "ai.meta")
  const parts = host.split(".")
  if (parts.length >= 2 && ["com", "org", "io", "ai", "dev", "net", "edu", "gov"].includes(parts[parts.length - 1])) {
    return parts.slice(0, -1).join(".")
  }
  return host
}

export function FormattedMessage({
  content,
  isUser = false,
  onFollowUp,
  sources = [],
  onSelectSource,
  onOpenSourcesDrawer,
}) {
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

  // Parse sources section into structured objects if not provided by API
  const sourceLines = sourcesText ? sourcesText.split("\n").filter((l) => l.trim()) : []
  const parsedSources = []
  let currentSource = null

  for (const sLine of sourceLines) {
    const trimmed = sLine.trim()
    if (trimmed.startsWith("- **[") || trimmed.startsWith("[") || /^\d+\./.test(trimmed)) {
      if (currentSource) parsedSources.push(currentSource)
      const cleanedTitle = trimmed
        .replace(/^-\s*\*\*\[?\d+\]?\s*/, "")
        .replace(/\*\*$/, "")
        .trim()
      currentSource = { title: cleanedTitle || trimmed, url: "", source: "Web Search" }
    } else if (trimmed.startsWith("http") || trimmed.startsWith("<http")) {
      if (currentSource) {
        currentSource.url = trimmed.replace(/[<>]/g, "")
        try {
          const host = new URL(currentSource.url).hostname.replace(/^www\./, "")
          currentSource.domain = host
          currentSource.favicon = `https://www.google.com/s2/favicons?domain=${host}&sz=64`
        } catch (_) {}
      }
    } else if (currentSource && !currentSource.title.includes(trimmed)) {
      currentSource.snippet = currentSource.snippet ? `${currentSource.snippet} ${trimmed}` : trimmed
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
    // Regex for **bold**, `code`, grouped or single citations [1] or [1][2], or URLs
    const regex = /(\*\*[^*]+\*\*|`[^`]+`|(?:\[\d+\])+(?:\s*(?:\[\d+\]))*|<https?:\/\/[^>]+>|https?:\/\/[^\s]+)/g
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
            {renderInlineElements(matchText.slice(2, -2))}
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
      } else if (/^(\[\d+\]\s*)+$/.test(matchText)) {
        // Perplexity-style inline domain pill e.g. [ibm +1]
        const nums = [...matchText.matchAll(/\[(\d+)\]/g)].map((m) => parseInt(m[1], 10))
        const firstNum = nums[0]
        const matchedSrc = activeSources[firstNum - 1]
        const shortDomain = matchedSrc
          ? getShortDomain(matchedSrc.url, matchedSrc.domain, matchedSrc.source)
          : `source ${firstNum}`
        const extraCount = nums.length > 1 ? ` +${nums.length - 1}` : ""
        const pillLabel = `${shortDomain}${extraCount}`
        const targetUrl = matchedSrc?.url || ""
        const targetTitle = matchedSrc?.title || `Source ${firstNum}`

        parts.push(
          <button
            key={match.index}
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              if (onSelectSource && matchedSrc) {
                onSelectSource(matchedSrc, firstNum - 1)
              } else if (onOpenSourcesDrawer && activeSources.length > 0) {
                onOpenSourcesDrawer(activeSources, matchedSrc || activeSources[0])
              } else if (targetUrl) {
                window.open(targetUrl, "_blank", "noopener,noreferrer")
              }
            }}
            title={`${targetTitle}${matchedSrc?.domain ? ` (${matchedSrc.domain})` : ""}\nClick to inspect source data`}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              fontSize: "11px",
              fontWeight: 600,
              color: "#cbd5e1",
              background: "rgba(148, 163, 184, 0.14)",
              border: "1px solid rgba(148, 163, 184, 0.25)",
              borderRadius: 999,
              padding: "1px 7px",
              margin: "0 3px",
              cursor: matchedSrc || targetUrl ? "pointer" : "default",
              verticalAlign: "middle",
              lineHeight: "16px",
              transition: "all 0.15s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "rgba(56, 189, 248, 0.22)"
              e.currentTarget.style.borderColor = "rgba(56, 189, 248, 0.5)"
              e.currentTarget.style.color = "#ffffff"
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "rgba(148, 163, 184, 0.14)"
              e.currentTarget.style.borderColor = "rgba(148, 163, 184, 0.25)"
              e.currentTarget.style.color = "#cbd5e1"
            }}
          >
            {matchedSrc?.favicon ? (
              <img
                src={matchedSrc.favicon}
                alt=""
                style={{ width: 11, height: 11, borderRadius: 2 }}
                onError={(e) => { e.target.style.display = "none" }}
              />
            ) : (
              <ShieldCheckIcon size={11} color="#38bdf8" />
            )}
            <span>{pillLabel}</span>
          </button>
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
            {cleanUrl.length > 42 ? cleanUrl.substring(0, 39) + "..." : cleanUrl}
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

  // Parse blocks including Markdown tables, code blocks, and regular lines
  const renderContentBlocks = () => {
    const rawLines = mainText.split("\n")
    const blocks = []
    let i = 0

    while (i < rawLines.length) {
      const line = rawLines[i]
      const trimmed = line.trim()

      // Code block
      if (trimmed.startsWith("```")) {
        const lang = trimmed.slice(3).trim()
        const codeLines = []
        i++
        while (i < rawLines.length && !rawLines[i].trim().startsWith("```")) {
          codeLines.push(rawLines[i])
          i++
        }
        blocks.push(
          <pre
            key={`code-${i}`}
            style={{
              background: "rgba(9, 13, 24, 0.9)",
              border: "1px solid rgba(255, 255, 255, 0.1)",
              borderRadius: 8,
              padding: "12px 14px",
              overflowX: "auto",
              fontSize: 12,
              fontFamily: "monospace",
              color: "#e2e8f0",
              margin: "8px 0",
            }}
          >
            {lang && (
              <div style={{ fontSize: 10, color: "#64748b", marginBottom: 6, textTransform: "uppercase", fontWeight: 700 }}>
                {lang}
              </div>
            )}
            <code>{codeLines.join("\n")}</code>
          </pre>
        )
        i++
        continue
      }

      // Markdown table block detection
      if (
        trimmed.startsWith("|") &&
        i + 1 < rawLines.length &&
        /^\|?[\s:-]+\|/.test(rawLines[i + 1].trim())
      ) {
        const parseRow = (r) =>
          r
            .trim()
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split("|")
            .map((cell) => cell.trim())

        const headers = parseRow(trimmed)
        i += 2 // Skip header + separator
        const rows = []
        while (i < rawLines.length && rawLines[i].trim().startsWith("|")) {
          rows.push(parseRow(rawLines[i]))
          i++
        }

        blocks.push(
          <div
            key={`table-${i}`}
            style={{
              overflowX: "auto",
              margin: "10px 0",
              borderRadius: 10,
              border: "1px solid rgba(255, 255, 255, 0.1)",
              background: "rgba(15, 23, 42, 0.65)",
            }}
          >
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ background: "rgba(30, 41, 59, 0.7)", borderBottom: "1px solid rgba(255, 255, 255, 0.12)" }}>
                  {headers.map((h, hIdx) => (
                    <th
                      key={hIdx}
                      style={{
                        padding: "10px 12px",
                        textAlign: "left",
                        fontWeight: 700,
                        color: "#f8fafc",
                        fontSize: 12.5,
                      }}
                    >
                      {renderInlineElements(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    style={{
                      borderBottom: rIdx < rows.length - 1 ? "1px solid rgba(255, 255, 255, 0.06)" : "none",
                    }}
                  >
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        style={{
                          padding: "10px 12px",
                          color: cIdx === 0 ? "#e2e8f0" : "#cbd5e1",
                          fontWeight: cIdx === 0 ? 600 : 400,
                          verticalAlign: "top",
                          lineHeight: 1.5,
                        }}
                      >
                        {renderInlineElements(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
        continue
      }

      blocks.push(renderFormattedLine(line, i))
      i++
    }

    return blocks
  }

  const renderFormattedLine = (line, idx) => {
    const trimmed = line.trim()

    if (!trimmed) {
      return <div key={idx} style={{ height: 7 }} />
    }

    if (trimmed.startsWith("# ")) {
      return (
        <h1
          key={idx}
          style={{
            fontSize: 19,
            fontWeight: 800,
            margin: "12px 0 8px 0",
            color: "#ffffff",
            display: "flex",
            alignItems: "center",
            gap: 8,
            borderBottom: "1px solid rgba(255, 255, 255, 0.1)",
            paddingBottom: 6,
          }}
        >
          {renderInlineElements(trimmed.replace("# ", ""))}
        </h1>
      )
    }

    if (trimmed.startsWith("## ")) {
      return (
        <h2
          key={idx}
          style={{
            fontSize: 15.5,
            fontWeight: 700,
            margin: "14px 0 6px 0",
            color: "#38bdf8",
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          {renderInlineElements(trimmed.replace("## ", ""))}
        </h2>
      )
    }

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
          {renderInlineElements(trimmed.replace("### ", ""))}
        </h3>
      )
    }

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
          {renderInlineElements(trimmed.replace("> ", ""))}
        </div>
      )
    }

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
          <span style={{ color: "#38bdf8", fontSize: 15, lineHeight: "20px" }}>•</span>
          <span style={{ flex: 1, fontSize: 13.5, lineHeight: 1.55 }}>
            {renderInlineElements(text)}
          </span>
        </div>
      )
    }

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
              lineHeight: "21px",
            }}
          >
            {match[1]}
          </span>
          <span style={{ flex: 1, fontSize: 13.5, lineHeight: 1.55 }}>
            {renderInlineElements(match[2])}
          </span>
        </div>
      )
    }

    return (
      <div key={idx} style={{ margin: "2px 0", fontSize: 13.5, lineHeight: 1.6 }}>
        {renderInlineElements(line)}
      </div>
    )
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, width: "100%" }}>
      {/* Main Formatted Answer Content */}
      <div>{renderContentBlocks()}</div>

      {/* Perplexity Bottom Action Bar & Sources Pill */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 10,
          marginTop: 6,
          paddingTop: 10,
          borderTop: "1px solid rgba(255, 255, 255, 0.08)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            type="button"
            onClick={handleCopy}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "5px 10px",
              background: "rgba(255, 255, 255, 0.04)",
              border: "1px solid rgba(255, 255, 255, 0.1)",
              borderRadius: 999,
              fontSize: 11.5,
              color: copied ? "#10b981" : "var(--text-muted, #94a3b8)",
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}
          >
            {copied ? <CheckCircleIcon size={13} color="#10b981" /> : <CopyIcon size={13} />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>

          {activeSources.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (onOpenSourcesDrawer) {
                  onOpenSourcesDrawer(activeSources, null)
                } else {
                  setExpandedSources(!expandedSources)
                }
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                padding: "4px 12px 4px 8px",
                background: "rgba(30, 41, 59, 0.7)",
                border: "1px solid rgba(56, 189, 248, 0.25)",
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 600,
                color: "#e2e8f0",
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "rgba(56, 189, 248, 0.15)"
                e.currentTarget.style.borderColor = "rgba(56, 189, 248, 0.5)"
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "rgba(30, 41, 59, 0.7)"
                e.currentTarget.style.borderColor = "rgba(56, 189, 248, 0.25)"
              }}
            >
              <div style={{ display: "flex", alignItems: "center" }}>
                {activeSources.slice(0, 3).map((s, sIdx) => (
                  <span
                    key={sIdx}
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: "50%",
                      background: "#0f172a",
                      border: "1px solid rgba(255,255,255,0.2)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      marginLeft: sIdx > 0 ? -5 : 0,
                      overflow: "hidden",
                    }}
                  >
                    {s.favicon ? (
                      <img
                        src={s.favicon}
                        alt=""
                        style={{ width: 12, height: 12, borderRadius: "50%" }}
                        onError={(e) => { e.target.style.display = "none" }}
                      />
                    ) : (
                      <GlobeIcon size={10} color="#38bdf8" />
                    )}
                  </span>
                ))}
              </div>
              <span>{activeSources.length} {activeSources.length === 1 ? "source" : "sources"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline fallback collapsible sources (if no side drawer callback) */}
      {!onOpenSourcesDrawer && expandedSources && activeSources.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr",
            gap: 6,
            marginTop: 4,
            maxHeight: 280,
            overflowY: "auto",
            padding: 4,
          }}
        >
          {activeSources.map((src, i) => (
            <div
              key={i}
              onClick={() => onSelectSource && onSelectSource(src, i)}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
                padding: "8px 12px",
                background: "#0f172a",
                border: "1px solid rgba(255, 255, 255, 0.08)",
                borderRadius: 8,
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              <span style={{ color: "#f8fafc", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                [{i + 1}] {src.title}
              </span>
              {src.url && (
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  style={{ color: "#38bdf8", fontSize: 11, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 4 }}
                >
                  Open <ExternalLinkIcon size={11} />
                </a>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Perplexity Style Related Questions with ↳ arrow */}
      {followUpLines.length > 0 && onFollowUp && (
        <div style={{ marginTop: 8, paddingTop: 10, borderTop: "1px solid rgba(255, 255, 255, 0.08)" }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-muted, #94a3b8)", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 6 }}>
            Related
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            {followUpLines.slice(0, 3).map((item, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onFollowUp(item)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  padding: "9px 6px",
                  background: "transparent",
                  border: "none",
                  borderBottom: idx < Math.min(followUpLines.length, 3) - 1 ? "1px solid rgba(255, 255, 255, 0.06)" : "none",
                  color: "#cbd5e1",
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: "pointer",
                  textAlign: "left",
                  transition: "color 0.15s ease",
                }}
                onMouseEnter={(e) => { e.currentTarget.style.color = "#38bdf8" }}
                onMouseLeave={(e) => { e.currentTarget.style.color = "#cbd5e1" }}
              >
                <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ color: "#38bdf8", fontWeight: 700 }}>↳</span>
                  <span>{item}</span>
                </span>
                <span style={{ color: "#64748b", fontSize: 14 }}>+</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
