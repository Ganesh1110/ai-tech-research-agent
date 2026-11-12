import React, { useState, useMemo, useEffect, useCallback } from "react"
import {
  SearchIcon,
  ExternalLinkIcon,
  SparklesIcon,
} from "./Icons"
import { Pagination } from "./Pagination"
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Pill,
  Skeleton,
} from "./ui"
import { fetchFrameworks } from "../../services/api"

function getMaturityTone(maturity, color) {
  const m = String(maturity || "").toLowerCase()
  const c = String(color || "").toLowerCase()
  if (m.includes("prod") || m.includes("stable") || c.includes("10b981") || c.includes("22c55e") || c.includes("34d399")) {
    return "success"
  }
  if (m.includes("beta") || m.includes("growing") || c.includes("f59e0b") || c.includes("fbbf24")) {
    return "warning"
  }
  if (m.includes("exp") || m.includes("alpha") || c.includes("ef4444") || c.includes("f87171")) {
    return "danger"
  }
  if (c.includes("22d3ee") || c.includes("38bdf8")) return "cyan"
  return "violet"
}

export function TechFrameworksDirectory({ onBrainstormWithFramework }) {
  const [selectedCategory, setSelectedCategory] = useState("all")
  const [search, setSearch] = useState("")
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [page, setPage] = useState(1)
  const PAGE_SIZE = 8

  const loadFrameworks = useCallback(async () => {
    setLoading(true)
    try {
      const result = await fetchFrameworks()
      setData(result.frameworks || [])
      setError(null)
      setPage(1)
    } catch (err) {
      setError(err.message || "Failed to load frameworks directory")
      setData([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadFrameworks()
  }, [loadFrameworks])

  const allFrameworks = useMemo(() => data || [], [data])

  const categories = useMemo(() => {
    const set = new Set(allFrameworks.map((item) => item.category))
    return ["all", ...Array.from(set)]
  }, [allFrameworks])

  const filtered = useMemo(() => {
    return allFrameworks.filter((item) => {
      const matchCat =
        selectedCategory === "all" || item.category === selectedCategory
      const q = search.trim().toLowerCase()
      const matchSearch =
        !q ||
        item.name?.toLowerCase().includes(q) ||
        item.framework?.toLowerCase().includes(q) ||
        item.tagline?.toLowerCase().includes(q) ||
        item.bestFor?.toLowerCase().includes(q)
      return matchCat && matchSearch
    })
  }, [selectedCategory, search, allFrameworks])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.max(1, Math.min(page, totalPages))
  const start = (currentPage - 1) * PAGE_SIZE
  const frameworks = filtered.slice(start, start + PAGE_SIZE)

  useEffect(() => {
    setPage(1)
  }, [selectedCategory, search])

  if (loading) {
    return (
      <div className="fw-dir-grid" aria-busy="true" aria-label="Loading frameworks directory">
        <Skeleton variant="card" lines={4} />
        <Skeleton variant="card" lines={4} />
        <Skeleton variant="card" lines={4} />
      </div>
    )
  }

  return (
    <div className="page-stack">
      {/* Search & Category Pills */}
      <div className="fw-dir-toolbar">
        <div className="fw-dir-cats">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              aria-pressed={selectedCategory === cat}
              className={`fw-dir-cat-btn ${selectedCategory === cat ? "is-active" : ""}`.trim()}
            >
              {cat === "all" ? "All Technologies" : cat}
            </button>
          ))}
        </div>

        <div className="fw-dir-search-wrap">
          <SearchIcon size={14} className="fw-dir-search-icon" aria-hidden="true" />
          <input
            type="text"
            className="ui-input fw-dir-search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter frameworks, runtimes, stacks..."
            aria-label="Filter frameworks, runtimes, and stacks"
          />
        </div>
      </div>

      {error ? (
        <ErrorState
          title="Framework directory unavailable"
          message={error}
          onRetry={loadFrameworks}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={allFrameworks.length > 0 ? "No frameworks match these filters" : "No frameworks indexed"}
          description={
            allFrameworks.length > 0
              ? "Try clearing your search term or switching back to All Technologies."
              : "Frameworks appear here once the technology catalog finishes syncing."
          }
          action={
            allFrameworks.length > 0 ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSelectedCategory("all")
                  setSearch("")
                }}
              >
                Reset filters
              </Button>
            ) : null
          }
        />
      ) : (
        <>
          <div className="fw-dir-grid">
            {frameworks.map((item) => (
              <Card key={item.id} variant="glass" className="fw-dir-card">
                <div className="fw-dir-card__body">
                  <div className="fw-dir-card__badges">
                    <Pill tone="violet">{item.category}</Pill>
                    <Pill tone={getMaturityTone(item.maturity, item.maturityColor)}>
                      {item.maturity}
                    </Pill>
                  </div>

                  <h3 className="fw-dir-card__title">{item.name}</h3>
                  <div className="fw-dir-card__meta">
                    {item.framework} • <span>{item.runtime}</span>
                  </div>

                  <p className="fw-dir-card__tagline">{item.tagline}</p>

                  <div className="fw-dir-features">
                    <div className="fw-dir-features__label">Key Architectural Strengths:</div>
                    <div className="fw-dir-features__list">
                      {(item.keyFeatures || []).map((feat, idx) => (
                        <div key={idx} className="fw-dir-features__item">
                          <span className="fw-dir-features__dot" aria-hidden="true" />
                          <span>{feat}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="fw-dir-bestfit">
                    <strong>Best Fit:</strong> {item.bestFor}
                  </div>
                </div>

                <div className="fw-dir-card__actions">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onBrainstormWithFramework && onBrainstormWithFramework(item)}
                  >
                    <SparklesIcon size={13} color="currentColor" />
                    <span>Brainstorm with Agent</span>
                  </Button>

                  {item.docsUrl && (
                    <a
                      href={item.docsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="fw-dir-docs-link"
                    >
                      <span>Docs</span>
                      <ExternalLinkIcon size={12} />
                    </a>
                  )}
                </div>
              </Card>
            ))}
          </div>

          {filtered.length > PAGE_SIZE && (
            <Pagination
              total={filtered.length}
              page={currentPage}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          )}
        </>
      )}
    </div>
  )
}
