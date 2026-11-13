import React, { useState, useEffect, useRef } from "react"
import { CopyIcon, CheckCircleIcon, ExternalLinkIcon, GlobeIcon, ShieldCheckIcon } from "./Icons"

function MermaidDiagram({ code }) {
  const [svg, setSvg] = useState("")

  useEffect(() => {
    let isMounted = true
    const render = async () => {
      try {
        if (!window.mermaid) {
          const mod = await import(/* @vite-ignore */ "https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.esm.min.mjs")
          window.mermaid = mod.default || mod
          window.mermaid.initialize({
            startOnLoad: false,
            theme: "dark",
            securityLevel: "loose",
            themeVariables: {
              darkMode: true,
              background: "#0b1220",
              primaryColor: "#0284c7",
              primaryTextColor: "#f1f5f9",
              primaryBorderColor: "#38bdf8",
              lineColor: "#64748b",
            },
          })
        }
        const id = `mermaid_${Math.random().toString(36).substr(2, 9)}`
        const { svg: renderedSvg } = await window.mermaid.render(id, code)
        if (isMounted) setSvg(renderedSvg)
      } catch (_) {
        // Fallback gracefully to codeblock view if offline or script unavailable
      }
    }
    render()
    return () => {
      isMounted = false
    }
  }, [code])

  if (svg) {
    return (
      <div
        className="ui-fmt-mermaid-wrap"
        dangerouslySetInnerHTML={{ __html: svg }}
        style={{
          margin: "18px 0",
          background: "rgba(15, 23, 42, 0.75)",
          border: "1px solid rgba(56, 189, 248, 0.2)",
          borderRadius: "10px",
          padding: "20px",
          overflowX: "auto",
          display: "flex",
          justifyContent: "center",
        }}
      />
    )
  }

  return (
    <pre className="ui-fmt-codeblock">
      <div className="ui-fmt-codeblock__lang">mermaid</div>
      <code>{code}</code>
    </pre>
  )
}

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
  hideActions = false,
  onFollowUp,
  sources = [],
  onSelectSource,
  onOpenSourcesDrawer,
}) {
  const [copied, setCopied] = useState(false)
  const [expandedSources, setExpandedSources] = useState(false)

  if (isUser) {
    return <div className="ui-fmt-user">{content}</div>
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
          <strong key={match.index} className="ui-fmt-strong">
            {renderInlineElements(matchText.slice(2, -2))}
          </strong>
        )
      } else if (matchText.startsWith("`") && matchText.endsWith("`")) {
        parts.push(
          <code key={match.index} className="ui-fmt-inline-code">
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
            className={`ui-fmt-citation ${matchedSrc || targetUrl ? "is-clickable" : ""}`.trim()}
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
          >
            {matchedSrc?.favicon ? (
              <img
                src={matchedSrc.favicon}
                alt=""
                className="ui-fmt-citation__favicon"
                onError={(e) => { e.currentTarget.hidden = true }}
              />
            ) : (
              <ShieldCheckIcon size={11} color="var(--cyan)" />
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
            className="ui-fmt-link"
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
        const codeContent = codeLines.join("\n")
        if (lang.toLowerCase() === "mermaid") {
          blocks.push(<MermaidDiagram key={`mermaid-${i}`} code={codeContent} />)
        } else {
          blocks.push(
            <pre key={`code-${i}`} className="ui-fmt-codeblock">
              {lang && <div className="ui-fmt-codeblock__lang">{lang}</div>}
              <code>{codeContent}</code>
            </pre>
          )
        }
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
          <div key={`table-${i}`} className="ui-fmt-table-wrap">
            <table className="ui-fmt-table">
              <thead>
                <tr>
                  {headers.map((h, hIdx) => (
                    <th key={hIdx}>{renderInlineElements(h)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className={cIdx === 0 ? "is-lead" : undefined}>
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
      return <div key={idx} className="ui-fmt-spacer" />
    }

    if (trimmed.startsWith("# ")) {
      return (
        <h1 key={idx} className="ui-fmt-h1">
          {renderInlineElements(trimmed.replace("# ", ""))}
        </h1>
      )
    }

    if (trimmed.startsWith("## ")) {
      return (
        <h2 key={idx} className="ui-fmt-h2">
          {renderInlineElements(trimmed.replace("## ", ""))}
        </h2>
      )
    }

    if (trimmed.startsWith("### ")) {
      return (
        <h3 key={idx} className="ui-fmt-h3">
          {renderInlineElements(trimmed.replace("### ", ""))}
        </h3>
      )
    }

    if (trimmed.startsWith("> ")) {
      return (
        <div key={idx} className="ui-fmt-quote">
          {renderInlineElements(trimmed.replace("> ", ""))}
        </div>
      )
    }

    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      const text = trimmed.substring(2)
      return (
        <div key={idx} className="ui-fmt-list-item">
          <span className="ui-fmt-bullet">•</span>
          <span className="ui-fmt-list-text">{renderInlineElements(text)}</span>
        </div>
      )
    }

    if (/^\d+\.\s/.test(trimmed)) {
      const match = trimmed.match(/^(\d+\.)\s(.*)/)
      return (
        <div key={idx} className="ui-fmt-list-item ui-fmt-list-item--ordered">
          <span className="ui-fmt-num">{match[1]}</span>
          <span className="ui-fmt-list-text">{renderInlineElements(match[2])}</span>
        </div>
      )
    }

    return (
      <div key={idx} className="ui-fmt-para">
        {renderInlineElements(line)}
      </div>
    )
  }

  return (
    <div className="ui-fmt-root">
      {/* Main Formatted Answer Content */}
      <div>{renderContentBlocks()}</div>

      {/* Perplexity Bottom Action Bar & Sources Pill */}
      {!hideActions && (
      <>
      <div className="ui-fmt-actions">
        <div className="ui-fmt-actions__group">
          <button
            type="button"
            onClick={handleCopy}
            className={`ui-fmt-copy-btn ${copied ? "is-copied" : ""}`.trim()}
          >
            {copied ? <CheckCircleIcon size={13} color="var(--success-text)" /> : <CopyIcon size={13} />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>

          {activeSources.length > 0 && (
            <button
              type="button"
              className="ui-fmt-sources-btn"
              onClick={() => {
                if (onOpenSourcesDrawer) {
                  onOpenSourcesDrawer(activeSources, null)
                } else {
                  setExpandedSources(!expandedSources)
                }
              }}
            >
              <div className="ui-fmt-sources-avatars">
                {activeSources.slice(0, 3).map((s, sIdx) => (
                  <span key={sIdx} className="ui-fmt-sources-avatar">
                    {s.favicon ? (
                      <img
                        src={s.favicon}
                        alt=""
                        className="ui-fmt-sources-avatar__img"
                        onError={(e) => { e.currentTarget.hidden = true }}
                      />
                    ) : (
                      <GlobeIcon size={10} color="var(--cyan)" />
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
        <div className="ui-fmt-sources-drawer">
          {activeSources.map((src, i) => (
            <div
              key={i}
              onClick={() => onSelectSource && onSelectSource(src, i)}
              className="ui-fmt-source-row"
            >
              <span className="ui-fmt-source-row__title">
                [{i + 1}] {src.title}
              </span>
              {src.url && (
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="ui-fmt-source-row__link"
                >
                  Open <ExternalLinkIcon size={11} />
                </a>
              )}
            </div>
          ))}
        </div>
      )}
      </>
      )}

      {/* Perplexity Style Related Questions with ↳ arrow */}
      {followUpLines.length > 0 && onFollowUp && (
        <div className="ui-fmt-related">
          <div className="ui-fmt-related__title">Related</div>
          <div className="ui-fmt-related__list">
            {followUpLines.slice(0, 3).map((item, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onFollowUp(item)}
                className="ui-fmt-followup-btn"
              >
                <span className="ui-fmt-followup-btn__copy">
                  <span className="ui-fmt-followup-btn__arrow">↳</span>
                  <span>{item}</span>
                </span>
                <span className="ui-fmt-followup-btn__plus">+</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
