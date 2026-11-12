import React, { useState, useEffect, useCallback } from "react"
import { FlameIcon, GithubIcon, ExternalLinkIcon } from "../components/common/Icons"
import { TechFrameworksDirectory } from "../components/common/TechFrameworksDirectory"
import { Pagination } from "../components/common/Pagination"
import { getSectionKicker } from "../components/layout/navigation"
import {
  Card,
  EmptyState,
  ErrorState,
  Pill,
  SectionHeader,
  Skeleton,
  Tabs,
} from "../components/common/ui"
import { fetchTrending } from "../services/api"

export function Trending({ onBrainstormWithFramework, initialTab = "frameworks" }) {
  const [activeTab, setActiveTab] = useState(initialTab)

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab)
  }, [initialTab])

  const [trendingRepos, setTrendingRepos] = useState([])
  const [trendingTopics, setTrendingTopics] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [page, setPage] = useState(1)
  const PAGE_SIZE = 6

  const loadTrending = useCallback(async () => {
    setLoading(true)
    try {
      const [resR, resT] = await Promise.all([
        fetchTrending("repo"),
        fetchTrending("topic"),
      ])
      setTrendingRepos(resR.items || [])
      setTrendingTopics(resT.items || [])
      setError(null)
      setPage(1)
    } catch (err) {
      setError(err.message || "Failed to load trending data")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadTrending()
  }, [loadTrending])

  const totalPages = Math.max(1, Math.ceil(trendingRepos.length / PAGE_SIZE))
  const currentPage = Math.max(1, Math.min(page, totalPages))
  const start = (currentPage - 1) * PAGE_SIZE
  const paginatedRepos = trendingRepos.slice(start, start + PAGE_SIZE)

  return (
    <div className="page-stack">
      <SectionHeader
        kicker={getSectionKicker("trending", "Frameworks & Velocity")}
        icon={<FlameIcon size={22} color="var(--warning-text)" />}
        title="Technologies & Respective Frameworks"
        subtitle="Curated matrix of currently available technologies, runtime frameworks, and trending repositories"
        actions={
          <Tabs
            idPrefix="trending-tabs"
            ariaLabel="Trending workspace views"
            tabs={[
              { id: "frameworks", label: "Technology & Frameworks Matrix" },
              {
                id: "repos",
                label: `Trending Repositories & Velocity (${trendingRepos.length})`,
              },
            ]}
            value={activeTab}
            onChange={setActiveTab}
          />
        }
      />

      {loading ? (
        <div className="b3-card-grid" aria-busy="true" aria-label="Loading trending data">
          <Skeleton variant="card" lines={4} />
          <Skeleton variant="card" lines={4} />
          <Skeleton variant="card" lines={4} />
        </div>
      ) : activeTab === "frameworks" ? (
        <TechFrameworksDirectory
          onBrainstormWithFramework={(item) => {
            const prompt = `Evaluate the ${item.name} framework (${item.framework}) for building autonomous research tools. What are its architectural strengths, tradeoffs compared to alternatives, and local deployment viability?`
            if (onBrainstormWithFramework) {
              onBrainstormWithFramework(prompt)
            }
          }}
        />
      ) : error ? (
        <ErrorState
          title="Could not load trending repositories"
          message={error}
          onRetry={loadTrending}
        />
      ) : (
        <>
          <Card variant="glass" className="trending-topics-card">
            <h3 className="trending-topics-card__title">
              <FlameIcon size={16} color="var(--warning-text)" />
              <span>High-Velocity Research Categories</span>
            </h3>
            {trendingTopics.length === 0 ? (
              <p className="trending-topics-card__empty">No high-velocity categories recorded yet.</p>
            ) : (
              <div className="trending-topics-list">
                {trendingTopics.map((topic, i) => (
                  <div key={topic.id || i} className="trending-topic-chip">
                    <span className="trending-topic-chip__name">{topic.name}</span>
                    {topic.growth && <Pill tone="success">{topic.growth}</Pill>}
                    {topic.count && <span className="trending-topic-chip__count">{topic.count}</span>}
                  </div>
                ))}
              </div>
            )}
          </Card>

          {trendingRepos.length === 0 ? (
            <EmptyState
              icon={<GithubIcon size={24} />}
              title="No trending repositories available"
              description="Trending repositories appear here once velocity tracking completes."
            />
          ) : (
            <div className="b3-card-grid">
              {paginatedRepos.map((repo, i) => (
                <Card key={repo.id || i} variant="glass" className="b3-resource-card">
                  <div>
                    <div className="b3-resource-card__head">
                      <div className="trending-repo__title">
                        <GithubIcon size={18} color="var(--text)" />
                        <span>{repo.name}</span>
                      </div>
                      {repo.growth && <Pill tone="success">{repo.growth}</Pill>}
                    </div>

                    <p className="b3-resource-card__desc">{repo.desc}</p>
                  </div>

                  <div className="b3-resource-card__foot">
                    <div className="trending-repo__stats">
                      <span>★ <strong>{repo.stars}</strong></span>
                      <span>⑂ <strong>{repo.forks}</strong></span>
                    </div>

                    {repo.url && (
                      <a
                        href={repo.url}
                        target="_blank"
                        rel="noreferrer"
                        className="b3-ext-link"
                      >
                        <span>Inspect Repo</span>
                        <ExternalLinkIcon size={12} />
                      </a>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )}

          {trendingRepos.length > PAGE_SIZE && (
            <Pagination
              total={trendingRepos.length}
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
