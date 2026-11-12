import React, { useState } from "react"
import { PaperIcon, ExternalLinkIcon, SearchIcon } from "../components/common/Icons"
import { getSectionKicker } from "../components/layout/navigation"
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Pill,
  SectionHeader,
  Skeleton,
} from "../components/common/ui"
import { formatUtcDate } from "../utils/date"

export function ResearchPapers({
  rawItems = [],
  isLoading = false,
  backendReachable = true,
  onRetry,
}) {
  const [search, setSearch] = useState("")

  const papers = rawItems.filter((i) => i.source === "arxiv" || i.url?.includes("arxiv"))
  const q = search.trim().toLowerCase()
  const filtered = papers.filter((p) =>
    !q ||
    p.title?.toLowerCase().includes(q) ||
    p.description?.toLowerCase().includes(q)
  )

  return (
    <div className="page-stack">
      <SectionHeader
        kicker={getSectionKicker("papers", "Literature Index")}
        icon={<PaperIcon size={22} color="var(--violet-soft)" />}
        title="arXiv & Research Papers"
        subtitle={`Curated papers analyzed and summarized by our local LLM pipeline (${filtered.length} indexed)`}
        actions={
          <div className="fw-dir-search-wrap">
            <SearchIcon size={14} className="fw-dir-search-icon" aria-hidden="true" />
            <input
              type="text"
              className="ui-input fw-dir-search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search papers or abstracts..."
              aria-label="Search papers or abstracts"
            />
          </div>
        }
      />

      {backendReachable === false ? (
        <ErrorState
          title="Could not load Research Papers"
          message="Backend API is unreachable. Check your connection and retry."
          onRetry={onRetry}
        />
      ) : isLoading && rawItems.length === 0 ? (
        <div className="page-stack" aria-busy="true" aria-label="Loading research papers">
          <Skeleton variant="card" lines={3} />
          <Skeleton variant="card" lines={3} />
          <Skeleton variant="card" lines={3} />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<PaperIcon size={24} />}
          title={papers.length ? "No papers match this search" : "No indexed papers yet"}
          description={
            papers.length
              ? "Try a different title or abstract term."
              : "Papers appear here after research collection indexes arXiv results."
          }
          action={
            search ? (
              <Button variant="secondary" size="sm" onClick={() => setSearch("")}>
                Clear search
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="papers-list">
          {filtered.map((paper, idx) => (
            <Card key={paper.id || idx} variant="glass" className="papers-card">
              <div className="papers-card__top">
                <div className="papers-card__meta">
                  <Pill tone="success">{paper.category || "Research"}</Pill>
                  <span className="papers-card__date">
                    {formatUtcDate(paper.published_at, "Recent")}
                  </span>
                </div>

                {paper.url && (
                  <a
                    href={paper.url}
                    target="_blank"
                    rel="noreferrer"
                    className="b3-ext-link"
                  >
                    <span>arXiv PDF / Abstract</span>
                    <ExternalLinkIcon size={12} />
                  </a>
                )}
              </div>

              <h3 className="papers-card__title">{paper.title}</h3>

              {paper.authors && (
                <div className="papers-card__authors">Authors: {paper.authors}</div>
              )}

              <p className="papers-card__desc">{paper.description || paper.ai_summary}</p>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
