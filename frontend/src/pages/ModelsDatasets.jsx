import React, { useState, useEffect, useMemo, useCallback } from "react"
import { CubeIcon, ExternalLinkIcon } from "../components/common/Icons"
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
import { fetchTechResources } from "../services/api"

export function ModelsDatasets() {
  const [activeTab, setActiveTab] = useState("models")
  const [models, setModels] = useState([])
  const [datasets, setDatasets] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [page, setPage] = useState(1)
  const PAGE_SIZE = 8

  const loadResources = useCallback(async () => {
    setLoading(true)
    try {
      const [resM, resD] = await Promise.all([
        fetchTechResources("model"),
        fetchTechResources("dataset"),
      ])
      setModels(resM.items || [])
      setDatasets(resD.items || [])
      setError(null)
      setPage(1)
    } catch (err) {
      setError(err.message || "Failed to load models & datasets")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadResources()
  }, [loadResources])

  const activeItems = useMemo(() => (activeTab === "models" ? models : datasets), [
    activeTab,
    models,
    datasets,
  ])

  const totalPages = Math.max(1, Math.ceil(activeItems.length / PAGE_SIZE))
  const currentPage = Math.max(1, Math.min(page, totalPages))
  const start = (currentPage - 1) * PAGE_SIZE
  const paginatedItems = activeItems.slice(start, start + PAGE_SIZE)

  useEffect(() => {
    setPage(1)
  }, [activeTab])

  return (
    <div className="page-stack">
      <SectionHeader
        kicker={getSectionKicker("models", "Models & Benchmarks")}
        icon={<CubeIcon size={22} color="var(--cyan)" />}
        title="AI Models & Datasets"
        subtitle="Indexed foundation models, reasoning engines, and agent evaluation benchmarks"
        actions={
          <Tabs
            idPrefix="models-tabs"
            ariaLabel="Models and datasets tabs"
            tabs={[
              { id: "models", label: `Models (${models.length})` },
              { id: "datasets", label: `Datasets & Benchmarks (${datasets.length})` },
            ]}
            value={activeTab}
            onChange={setActiveTab}
          />
        }
      />

      {loading ? (
        <div className="b3-card-grid" aria-busy="true" aria-label="Loading models and datasets">
          <Skeleton variant="card" lines={4} />
          <Skeleton variant="card" lines={4} />
          <Skeleton variant="card" lines={4} />
        </div>
      ) : error ? (
        <ErrorState
          title="Could not load Models & Datasets"
          message={error}
          onRetry={loadResources}
        />
      ) : activeItems.length === 0 ? (
        <EmptyState
          icon={<CubeIcon size={24} />}
          title={activeTab === "models" ? "No foundation models indexed" : "No datasets indexed"}
          description={
            activeTab === "models"
              ? "Model profiles appear here once discovery indexes local and frontier weights."
              : "Benchmark datasets appear here once dataset discovery syncs."
          }
        />
      ) : (
        <>
          <div className="b3-card-grid">
            {activeTab === "models" ? (
              paginatedItems.map((m, i) => (
                <Card key={m.id || i} variant="glass" className="b3-resource-card">
                  <div>
                    <div className="b3-resource-card__head">
                      <span className="b3-resource-card__org">{m.org}</span>
                      {m.context && <Pill tone="cyan">{m.context}</Pill>}
                    </div>
                    <h3 className="b3-resource-card__title">{m.name}</h3>
                    <div className="b3-resource-card__meta">
                      <strong>Strengths:</strong> {m.strengths}
                    </div>
                    <div className="b3-resource-card__suitability">
                      <strong>Local Suitability:</strong>{" "}
                      <span>{m.suitability}</span>
                    </div>
                  </div>

                  <div className="b3-resource-card__foot">
                    <span className="b3-resource-card__bench">{m.benchmark}</span>
                    {m.url && (
                      <a
                        href={m.url}
                        target="_blank"
                        rel="noreferrer"
                        className="b3-ext-link"
                      >
                        <span>Weights</span>
                        <ExternalLinkIcon size={12} />
                      </a>
                    )}
                  </div>
                </Card>
              ))
            ) : (
              paginatedItems.map((d, i) => (
                <Card key={d.id || i} variant="glass" className="b3-resource-card">
                  <div>
                    <div className="b3-resource-card__head">
                      <span className="b3-resource-card__org">{d.org}</span>
                      {d.size && <Pill tone="success">{d.size}</Pill>}
                    </div>
                    <h3 className="b3-resource-card__title">{d.name}</h3>
                    <p className="b3-resource-card__desc">{d.desc}</p>
                  </div>

                  {d.url && (
                    <div className="b3-resource-card__foot">
                      <a
                        href={d.url}
                        target="_blank"
                        rel="noreferrer"
                        className="b3-ext-link"
                      >
                        <span>View Dataset</span>
                        <ExternalLinkIcon size={12} />
                      </a>
                    </div>
                  )}
                </Card>
              ))
            )}
          </div>

          {activeItems.length > PAGE_SIZE && (
            <Pagination
              total={activeItems.length}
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
