import React, { useState, useEffect } from "react"
import {
  fetchProblems,
  scanProblems,
  createProblem,
  createIdea,
  fetchProblemCategories,
  fetchProblemSources,
} from "../services/api"
import {
  RadarIcon,
  PlusIcon,
  ExternalLinkIcon,
  LightbulbIcon,
  CheckCircleIcon,
} from "../components/common/Icons"
import { Pagination } from "../components/common/Pagination"
import { getSectionKicker } from "../components/layout/navigation"
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  KpiTile,
  Pill,
  SectionHeader,
  Skeleton,
  StatusDot,
  useConfirm,
  useToast,
} from "../components/common/ui"

const SOURCE_TONE = {
  GitHub: "violet",
  HackerNews: "magenta",
  Reddit: "indigo",
  AppStore: "cyan",
  "Dev.to": "violet",
  "G2 / Reviews": "indigo",
  "X / Social": "cyan",
  StackOverflow: "magenta",
  Manual: "neutral",
}

function getPainSeverityMeta(score) {
  const n = Number(score) || 0
  if (n >= 80) return { tier: "Critical", valueClass: "score-badge__value--danger", pillTone: "danger" }
  if (n >= 60) return { tier: "High", valueClass: "score-badge__value--warning", pillTone: "warning" }
  return { tier: "Moderate", valueClass: "", pillTone: "neutral" }
}

function getMeterTone(score) {
  const n = Number(score) || 0
  if (n >= 8) return { label: "High", progressClass: "ui-progress--danger" }
  if (n >= 5.5) return { label: "Elevated", progressClass: "ui-progress--warning" }
  return { label: "Steady", progressClass: "ui-progress--success" }
}

const STOP_WORDS = new Set([
  "about", "after", "could", "every", "first", "found", "great", "might",
  "other", "should", "still", "their", "there", "these", "thing", "think",
  "those", "using", "where", "which", "while", "would", "people", "anyone",
])

function findRelatedDiscoveries(problem, discoveries) {
  if (!discoveries || discoveries.length === 0) return { count: 0, keyword: "" }
  const rawTerms = [
    ...(problem.suggested_tech_stack || []),
    ...(problem.title || "").split(/\W+/),
  ]
    .map((w) => String(w).toLowerCase().trim())
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w))
  const uniqueTerms = Array.from(new Set(rawTerms)).slice(0, 5)
  if (uniqueTerms.length === 0) return { count: 0, keyword: "" }
  let matches = 0
  let topKeyword = uniqueTerms[0]
  for (const d of discoveries) {
    const text = `${d.title || ""} ${d.description || ""}`.toLowerCase()
    const hit = uniqueTerms.find((t) => text.includes(t))
    if (hit) {
      matches += 1
      if (matches === 1) topKeyword = hit
    }
  }
  return { count: matches, keyword: topKeyword }
}

export default function ProblemRadar({ publicMode = false, onNavigate, discoveries = [], onOpenDiscoverySearch }) {
  const confirmDialog = useConfirm()
  const toast = useToast()

  const [problems, setProblems] = useState([])
  const [loading, setLoading] = useState(true)
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState(null)
  const [selectedCategory, setSelectedCategory] = useState("All")
  const [selectedSource, setSelectedSource] = useState("All")
  const [showAddModal, setShowAddModal] = useState(false)
  const [convertingId, setConvertingId] = useState(null)

  // Manual problem form
  const [formTitle, setFormTitle] = useState("")
  const [formDesc, setFormDesc] = useState("")
  const [formCat, setFormCat] = useState("SaaS")
  const [formSeverity, setFormSeverity] = useState(7.0)
  const [formQuotes, setFormQuotes] = useState("")
  const [savingProblem, setSavingProblem] = useState(false)

  // Dynamic filter options from DB
  const [dbCategories, setDbCategories] = useState([])
  const [dbSources, setDbSources] = useState([])

  // Pagination state
  const [page, setPage] = useState(1)
  const PAGE_SIZE = 10
  const [totalProblems, setTotalProblems] = useState(0)

  useEffect(() => {
    let cancelled = false
    const loadFilters = async () => {
      try {
        const [cats, srcs] = await Promise.all([
          fetchProblemCategories(),
          fetchProblemSources(),
        ])
        if (!cancelled) {
          setDbCategories(cats.categories || [])
          setDbSources(srcs.sources || [])
          if (cats.categories && cats.categories.length > 0) {
            setFormCat(cats.categories[0])
          }
          setSelectedCategory("All")
          setSelectedSource("All")
        }
      } catch (err) {
        console.warn("Filter options load failed:", err)
      }
    }
    loadFilters()
    return () => { cancelled = true }
  }, [])

  const handleCategoryChange = (cat) => {
    setSelectedCategory(cat)
    setPage(1)
  }

  const handleSourceChange = (src) => {
    setSelectedSource(src)
    setPage(1)
  }

  useEffect(() => {
    loadProblems()
  }, [selectedCategory, selectedSource, page])

  async function loadProblems(targetPage = page, targetCat = selectedCategory, targetSrc = selectedSource) {
    setLoading(true)
    setError(null)
    try {
      const data = await fetchProblems({
        category: targetCat,
        source: targetSrc,
        limit: PAGE_SIZE,
        offset: (targetPage - 1) * PAGE_SIZE,
      })
      setProblems(data.problems || [])
      setTotalProblems(data.total || 0)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }

  async function handleScan() {
    setScanning(true)
    try {
      await scanProblems(15)
      const [cats, srcs] = await Promise.all([
        fetchProblemCategories(),
        fetchProblemSources(),
      ])
      setDbCategories(cats.categories || [])
      setDbSources(srcs.sources || [])
      setPage(1)
      await loadProblems(1, selectedCategory, selectedSource)
      toast.success("Problem feeds scanned and refreshed.")
    } catch (err) {
      toast.error("Radar scan failed: " + (err.message || "Unknown error"))
    } finally {
      setScanning(false)
    }
  }

  async function handleCreateManual(e) {
    e.preventDefault()
    if (!formTitle.trim()) return

    setSavingProblem(true)
    try {
      const quotesArray = formQuotes
        .split("\n")
        .map((q) => q.trim())
        .filter(Boolean)

      const payload = {
        title: formTitle.trim(),
        description: formDesc.trim(),
        category: formCat,
        source: "Manual",
        severity_score: parseFloat(formSeverity),
        frequency_score: 7.0,
        commercial_viability: 8.0,
        sentiment_quotes: quotesArray,
      }

      await createProblem(payload)
      setFormTitle("")
      setFormDesc("")
      setFormQuotes("")
      setShowAddModal(false)
      setPage(1)
      await loadProblems(1, selectedCategory, selectedSource)
      toast.success("Pain point logged to radar.")
    } catch (err) {
      toast.error("Failed to save pain point: " + (err.message || "Unknown error"))
    } finally {
      setSavingProblem(false)
    }
  }

  async function handleConvertToIdea(problem) {
    setConvertingId(problem.id)
    try {
      const ideaPayload = {
        title: `Solution for: ${problem.title.slice(0, 80)}`,
        problem_statement: problem.description || problem.title,
        proposed_solution: `Autonomous system utilizing ${(problem.suggested_tech_stack || ["AI", "FastAPI"]).join(", ")} to solve ${problem.category} friction.`,
        target_audience: `${problem.category} professionals & teams`,
        monetization_hypothesis: "B2B SaaS / Usage-based tier",
        tags: [problem.category, "Problem-Driven", "Radar-Validated"],
      }

      await createIdea(ideaPayload)
      const openVault = await confirmDialog({
        title: "Draft saved to Idea Vault",
        description: "Pain point converted into a draft in your Idea Vault. Open Idea Vault now?",
        confirmLabel: "Open Idea Vault",
        cancelLabel: "Stay here",
      })
      if (openVault && onNavigate) {
        onNavigate("idea-vault")
      }
    } catch (err) {
      toast.error("Failed to convert to idea: " + (err.message || "Unknown error"))
    } finally {
      setConvertingId(null)
    }
  }

  const categories = ["All", ...dbCategories]
  const sources = ["All", ...dbSources]

  // KPI Calculations (explicitly scoped to matching total vs loaded page)
  const totalCount = totalProblems
  const criticalCount = problems.filter((p) => p.severity_score >= 8.0).length
  const matchedCount = problems.filter((p) => p.matched_ideas_count > 0).length
  const avgPainScore = problems.length > 0
    ? Math.round(problems.reduce((acc, curr) => acc + (curr.composite_pain_score || 0), 0) / problems.length)
    : 0

  return (
    <div className="page-stack">
      <SectionHeader
        as="h1"
        kicker={getSectionKicker("problem_radar", "Pain Signals")}
        title="Global Problem & Pain-Point Radar"
        subtitle="Autonomous discovery scanning Reddit, Hacker News, and public developer channels for friction, complaints, and unmet needs."
        icon={<RadarIcon size={20} />}
        actions={
          !publicMode ? (
            <div className="signal-card__actions">
              <Button
                variant="primary"
                pill
                loading={scanning}
                onClick={handleScan}
              >
                <RadarIcon size={14} />
                {scanning ? "Scanning Feeds..." : "Scan Problem Feeds"}
              </Button>
              <Button
                variant="secondary"
                pill
                onClick={() => setShowAddModal((v) => !v)}
                aria-expanded={showAddModal}
              >
                <PlusIcon size={14} />
                Log Pain Point
              </Button>
            </div>
          ) : null
        }
      />

      {/* KPI Summary Strip */}
      <div className="kpi-grid">
        <KpiTile
          label="Matching Pain Points"
          value={error ? "—" : totalCount}
          note={error ? "Unavailable" : "Across active filters"}
          accent="violet"
          loading={loading && problems.length === 0}
        />
        <KpiTile
          label="Critical Severity"
          value={error ? "—" : criticalCount}
          note={error ? "Unavailable" : "Severity >= 8.0 on page"}
          accent="magenta"
          badge={!error && problems.length > 0 ? <Pill tone={criticalCount > 0 ? "danger" : "neutral"}>{criticalCount > 0 ? "Urgent" : "Calm"}</Pill> : null}
          loading={loading && problems.length === 0}
        />
        <KpiTile
          label="Idea Matches"
          value={error ? "—" : matchedCount}
          note={error ? "Unavailable" : "Linked on current page"}
          accent="cyan"
          badge={!error && problems.length > 0 ? <Pill tone={matchedCount > 0 ? "success" : "neutral"}>{matchedCount > 0 ? "Mapped" : "Unmapped"}</Pill> : null}
          loading={loading && problems.length === 0}
        />
        <KpiTile
          label="Average Pain Index"
          value={error || problems.length === 0 ? "—" : `${avgPainScore}%`}
          note={error ? "Unavailable" : problems.length === 0 ? "No problems loaded" : "Mean score on page"}
          accent="indigo"
          loading={loading && problems.length === 0}
        />
      </div>

      {/* Manual Entry Form */}
      {showAddModal && (
        <Card as="form" variant="solid" className="ui-form-card" onSubmit={handleCreateManual}>
          <div className="ui-form-head">
            <h2 className="ui-form-title">Log Observed Pain Point / Complaint</h2>
            <Button variant="ghost" size="sm" onClick={() => setShowAddModal(false)} aria-label="Close form">
              Close
            </Button>
          </div>

          <div className="ui-field">
            <label className="ui-label" htmlFor="radar-title-input">
              Problem Headline *
            </label>
            <input
              id="radar-title-input"
              className="ui-input"
              type="text"
              required
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="e.g. Stripe webhook failures silently dropped during high traffic bursts"
            />
          </div>

          <div className="ui-field">
            <label className="ui-label" htmlFor="radar-desc-input">
              Description & Context
            </label>
            <textarea
              id="radar-desc-input"
              className="ui-textarea"
              rows={3}
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              placeholder="Explain how users suffer from this and why existing tools fail..."
            />
          </div>

          <div className="ui-form-grid ui-form-grid--2">
            <div className="ui-field">
              <label className="ui-label" htmlFor="radar-category-select">
                Category
              </label>
              <select
                id="radar-category-select"
                className="ui-select"
                value={formCat}
                onChange={(e) => setFormCat(e.target.value)}
              >
                {(dbCategories.length > 0 ? dbCategories : ["SaaS"]).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="ui-field">
              <label className="ui-label" htmlFor="radar-severity-range">
                Frustration Severity ({formSeverity} / 10)
              </label>
              <input
                id="radar-severity-range"
                className="ui-range"
                type="range"
                min="1"
                max="10"
                step="0.5"
                value={formSeverity}
                onChange={(e) => setFormSeverity(e.target.value)}
              />
            </div>
          </div>

          <div className="ui-field">
            <label className="ui-label" htmlFor="radar-quotes-input">
              User Quote / Verbatim Complaint (one per line)
            </label>
            <textarea
              id="radar-quotes-input"
              className="ui-textarea"
              rows={2}
              value={formQuotes}
              onChange={(e) => setFormQuotes(e.target.value)}
              placeholder='"We lost $8,000 in subscription renewals because webhooks timed out"'
            />
          </div>

          <div className="ui-form-actions">
            <Button variant="ghost" onClick={() => setShowAddModal(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={savingProblem}>
              {savingProblem ? "Saving..." : "Save Pain Point"}
            </Button>
          </div>
        </Card>
      )}

      {/* Filter Bar */}
      <Card variant="glass" compact className="filter-bar">
        <div className="filter-row" role="group" aria-label="Filter by category">
          <span className="filter-label">Category:</span>
          <div className="filter-pills">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className="filter-pill"
                aria-pressed={selectedCategory === cat}
                onClick={() => handleCategoryChange(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="filter-row filter-row--divided" role="group" aria-label="Filter by source">
          <span className="filter-label">Source:</span>
          <div className="filter-pills">
            {sources.map((src) => {
              const active = selectedSource === src
              return (
                <button
                  key={src}
                  type="button"
                  className="filter-pill"
                  aria-pressed={active}
                  onClick={() => handleSourceChange(src)}
                >
                  <StatusDot status={active ? "active" : "idle"} />
                  <span>{src}</span>
                </button>
              )
            })}
          </div>
        </div>
      </Card>

      {/* Main Content Area: Error -> Loading -> Empty -> Populated */}
      {error ? (
        <ErrorState
          title="Could not load Problem Radar"
          message={error}
          onRetry={() => loadProblems()}
        />
      ) : loading ? (
        <div className="signal-list" aria-busy="true" aria-label="Loading pain points">
          <Skeleton variant="card" lines={4} />
          <Skeleton variant="card" lines={4} />
          <Skeleton variant="card" lines={3} />
        </div>
      ) : problems.length === 0 ? (
        <EmptyState
          icon={<RadarIcon size={28} />}
          title="No pain points found for this filter"
          description="Trigger a live scan to pull the latest complaint threads from Reddit, Hacker News, and developer channels."
          action={
            <Button variant="primary" pill loading={scanning} onClick={handleScan}>
              <RadarIcon size={14} />
              Scan Problem Feeds Now
            </Button>
          }
        />
      ) : (
        <div className="signal-list">
          {problems.map((prob) => {
            const isConverting = convertingId === prob.id
            const painMeta = getPainSeverityMeta(prob.composite_pain_score)
            const sevMeter = getMeterTone(prob.severity_score)
            const freqMeter = getMeterTone(prob.frequency_score)
            const srcTone = SOURCE_TONE[prob.source] || "neutral"
            const related = findRelatedDiscoveries(prob, discoveries)

            return (
              <Card key={prob.id} variant="glass" interactive className="signal-card">
                <div className="signal-card__head">
                  <div className="signal-card__main">
                    <div className="signal-card__badges">
                      <Pill tone="indigo">{prob.category}</Pill>
                      <Pill tone={srcTone}>{prob.source}</Pill>
                      {prob.matched_ideas_count > 0 && (
                        <Pill tone="success">
                          <CheckCircleIcon size={12} />
                          {prob.matched_ideas_count} Idea Match{prob.matched_ideas_count > 1 ? "es" : ""}
                        </Pill>
                      )}
                    </div>

                    <h2 className="signal-card__title">{prob.title}</h2>
                    <p className="signal-card__desc">{prob.description}</p>
                  </div>

                  <div className="score-badge">
                    <span className="score-badge__label">Pain Score</span>
                    <span className={`score-badge__value ${painMeta.valueClass}`}>
                      {prob.composite_pain_score}%
                    </span>
                    <Pill tone={painMeta.pillTone}>{painMeta.tier} pain</Pill>
                  </div>
                </div>

                {/* Sub-scores with numeric label, rating text, and progress meter */}
                <div className="score-meter-grid">
                  <div className="score-meter">
                    <div className="score-meter__top">
                      <span className="score-meter__label">Frustration Severity</span>
                      <span className="score-meter__val">
                        {prob.severity_score} / 10 · {sevMeter.label}
                      </span>
                    </div>
                    <progress
                      className={`ui-progress ${sevMeter.progressClass}`}
                      max={10}
                      value={Number(prob.severity_score) || 0}
                      aria-label={`Frustration severity ${prob.severity_score} out of 10 (${sevMeter.label})`}
                    />
                  </div>

                  <div className="score-meter">
                    <div className="score-meter__top">
                      <span className="score-meter__label">Complaint Frequency</span>
                      <span className="score-meter__val">
                        {prob.frequency_score} / 10 · {freqMeter.label}
                      </span>
                    </div>
                    <progress
                      className={`ui-progress ${freqMeter.progressClass}`}
                      max={10}
                      value={Number(prob.frequency_score) || 0}
                      aria-label={`Complaint frequency ${prob.frequency_score} out of 10 (${freqMeter.label})`}
                    />
                  </div>

                  <div className="score-meter">
                    <div className="score-meter__top">
                      <span className="score-meter__label">Commercial Viability</span>
                      <span className="score-meter__val">
                        {prob.commercial_viability} / 10
                      </span>
                    </div>
                    <progress
                      className="ui-progress ui-progress--success"
                      max={10}
                      value={Number(prob.commercial_viability) || 0}
                      aria-label={`Commercial viability ${prob.commercial_viability} out of 10`}
                    />
                  </div>
                </div>

                {prob.sentiment_quotes && prob.sentiment_quotes.length > 0 && (
                  <blockquote className="signal-quote">
                    "{prob.sentiment_quotes[0]}"
                  </blockquote>
                )}

                <div className="signal-card__footer">
                  <div className="signal-card__tags">
                    <span className="filter-label">Solvable with:</span>
                    {(prob.suggested_tech_stack || []).map((t, idx) => (
                      <Pill key={idx} tone="neutral">
                        {t}
                      </Pill>
                    ))}
                  </div>

                  <div className="signal-card__actions">
                    {related.count > 0 && onOpenDiscoverySearch && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => onOpenDiscoverySearch(related.keyword)}
                        title={`View ${related.count} related discoveries matching "${related.keyword}"`}
                      >
                        <span>{related.count} related in Discoveries →</span>
                      </Button>
                    )}
                    {prob.source_url && (
                      <a
                        href={prob.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="ui-btn ui-btn--ghost ui-btn--sm"
                      >
                        Source <ExternalLinkIcon size={12} />
                      </a>
                    )}

                    {!publicMode && (
                      <Button
                        variant="primary"
                        size="sm"
                        loading={isConverting}
                        onClick={() => handleConvertToIdea(prob)}
                      >
                        <LightbulbIcon size={14} />
                        {isConverting ? "Converting..." : "Turn into Idea"}
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            )
          })}

          {totalProblems > PAGE_SIZE && (
            <Pagination
              total={totalProblems}
              page={page}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          )}
        </div>
      )}
    </div>
  )
}
