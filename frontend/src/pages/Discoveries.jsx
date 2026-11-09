import React, { useState, useMemo, useEffect } from "react"
import {
  SearchIcon,
  ExternalLinkIcon,
  StarIcon,
  FilterIcon,
  GithubIcon,
  SparklesIcon,
  BrainIcon,
  CopyIcon,
  CheckCircleIcon,
  GridIcon,
  ListIcon,
  GlobeIcon,
  PaperIcon,
  RefreshIcon,
  FlameIcon,
} from "../components/common/Icons"
import { FeedbackButtons } from "../components/common/FeedbackButtons"

export function Discoveries({
  discoveries = [],
  rawItems = [],
  onSelectCategory,
  onNavigateToBrainstorm,
  onNavigateToTrending,
  onFeedback,
  initialSearch = "",
}) {
  const [filterCategory, setFilterCategory] = useState("all")
  const [filterSource, setFilterSource] = useState("all")
  const [scoreTier, setScoreTier] = useState("all") // "all" | "breakthrough" | "high" | "emerging"
  const [sortBy, setSortBy] = useState("score_desc") // "score_desc" | "score_asc" | "newest" | "title"
  const [search, setSearch] = useState(initialSearch)
  const [viewMode, setViewMode] = useState("grid") // "grid" | "list"
  const [selectedItem, setSelectedItem] = useState(null)
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(12)
  const [copiedId, setCopiedId] = useState(null)
  const [feedbackBusyId, setFeedbackBusyId] = useState(null)

  // Close modal on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setSelectedItem(null)
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [])

  // Reset pagination when any filter changes
  useEffect(() => {
    setCurrentPage(1)
  }, [filterCategory, filterSource, scoreTier, sortBy, search])

  useEffect(() => setSearch(initialSearch), [initialSearch])

  // Merge discoveries and raw research items ensuring normalized schema
  const allItems = useMemo(() => {
    const base = discoveries.length > 0 ? discoveries : rawItems
    return base.map((r, i) => {
      const score = Number.isFinite(Number(r.overall_score ?? r.relevance_score))
        ? Math.round(Number(r.overall_score ?? r.relevance_score))
        : null
      let sourceName = (r.source || "web").toLowerCase()
      if (sourceName.includes("github")) sourceName = "github"
      else if (sourceName.includes("arxiv")) sourceName = "arxiv"
      else if (sourceName.includes("google")) sourceName = "google"
      else if (sourceName.includes("bing")) sourceName = "bing"
      else if (sourceName.includes("hacker")) sourceName = "hackernews"

      const meta = r.metadata || r.metadata_json || {}
      const isRepo = sourceName === "github" || Boolean(r.url && r.url.includes("github.com"))
      const stars = meta.stars ?? null
      const forks = meta.forks ?? null
      const language = meta.language ?? null
      const topics = Array.isArray(meta.topics) ? meta.topics : []

      return {
        id: r.id || i + 1,
        title: r.title || "Untitled Discovery",
        description:
          r.description ||
          r.ai_summary ||
          r.summary ||
          "No summary is available for this item yet.",
        category: r.category || r.ai_category || "AI/LLM",
        source: sourceName,
        sourceDisplay: r.source || "Web Search",
        url: r.url || r.source_url || "",
        overall_score: score,
        recommendation_level:
          r.recommendation_level ||
          (score >= 90 ? "breakthrough" : score >= 82 ? "high" : "keep"),
        first_seen_at:
          r.first_seen_at || r.discovered_at || r.published_at || null,
        feedback_vote: r.feedback_vote ?? null,
        feedbackEnabled: discoveries.length > 0,
        metadata: meta,
        isRepo,
        stars,
        forks,
        language,
        topics,
      }
    })
  }, [discoveries, rawItems])

  // Category counts
  const categoryStats = useMemo(() => {
    const counts = {}
    allItems.forEach((i) => {
      const cat = i.category || "General"
      counts[cat] = (counts[cat] || 0) + 1
    })
    return counts
  }, [allItems])

  const categories = useMemo(() => {
    return ["all", ...Object.keys(categoryStats).sort()]
  }, [categoryStats])

  // Source counts
  const sourceStats = useMemo(() => {
    const counts = {}
    allItems.forEach((i) => {
      const s = i.source || "web"
      counts[s] = (counts[s] || 0) + 1
    })
    return counts
  }, [allItems])

  const sources = useMemo(() => {
    return ["all", ...Object.keys(sourceStats).sort()]
  }, [sourceStats])

  // KPI metrics
  const metrics = useMemo(() => {
    const total = allItems.length
    const scored = allItems.filter((i) => i.overall_score != null)
    const breakthroughs = scored.filter((i) => i.overall_score >= 90).length
    const highImpact = scored.filter((i) => i.overall_score >= 80).length
    const avgScore = scored.length > 0 ? Math.round(scored.reduce((sum, i) => sum + i.overall_score, 0) / scored.length) : 0
    return { total, breakthroughs, highImpact, avgScore }
  }, [allItems])

  // Filtering & Sorting
  const filteredAndSorted = useMemo(() => {
    const result = allItems.filter((item) => {
      // Category match
      const matchCat =
        filterCategory === "all" ||
        item.category?.toLowerCase() === filterCategory.toLowerCase()

      // Source match
      const matchSource =
        filterSource === "all" ||
        item.source?.toLowerCase() === filterSource.toLowerCase()

      // Score tier match
      let matchScore = true
      if (scoreTier === "breakthrough") matchScore = item.overall_score != null && item.overall_score >= 90
      else if (scoreTier === "high") matchScore = item.overall_score != null && item.overall_score >= 80
      else if (scoreTier === "emerging") matchScore = item.overall_score != null && item.overall_score < 80

      // Search match across title, description, category, source
      const sLower = search.trim().toLowerCase()
      const matchSearch =
        !sLower ||
        item.title?.toLowerCase().includes(sLower) ||
        item.description?.toLowerCase().includes(sLower) ||
        item.category?.toLowerCase().includes(sLower) ||
        item.source?.toLowerCase().includes(sLower)

      return matchCat && matchSource && matchScore && matchSearch
    })

    // Sorting
    result.sort((a, b) => {
      if (sortBy === "score_desc") return (b.overall_score || 0) - (a.overall_score || 0)
      if (sortBy === "score_asc") return (a.overall_score || 0) - (b.overall_score || 0)
      if (sortBy === "newest") return new Date(b.first_seen_at || 0) - new Date(a.first_seen_at || 0)
      if (sortBy === "title") return a.title.localeCompare(b.title)
      return 0
    })

    return result
  }, [allItems, filterCategory, filterSource, scoreTier, sortBy, search])

  // Pagination slice
  const paginatedItems = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filteredAndSorted.slice(start, start + pageSize)
  }, [filteredAndSorted, currentPage, pageSize])

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize))

  const hasActiveFilters =
    filterCategory !== "all" ||
    filterSource !== "all" ||
    scoreTier !== "all" ||
    search.trim() !== "" ||
    sortBy !== "score_desc"

  const handleResetFilters = () => {
    setFilterCategory("all")
    setFilterSource("all")
    setScoreTier("all")
    setSortBy("score_desc")
    setSearch("")
    setCurrentPage(1)
  }

  const handleCopyCitation = (item, e) => {
    e.stopPropagation()
    const text = `[Discovery] ${item.title} (${item.category}, Score: ${item.overall_score}/100) - ${item.url}`
    navigator.clipboard.writeText(text)
    setCopiedId(item.id)
    setTimeout(() => setCopiedId(null), 2000)
  }

  const handleTriggerBrainstorm = (item, e) => {
    if (e) e.stopPropagation()
    if (onNavigateToBrainstorm) {
      const prompt = `Brainstorm practical architecture, tech stack, and execution roadmap for: ${item.title}. Context: ${item.description}`
      onNavigateToBrainstorm(prompt)
    }
  }

  const handleFeedback = async (item, vote) => {
    if (!onFeedback || !item.feedbackEnabled) return
    setFeedbackBusyId(item.id)
    try {
      await onFeedback(item.id, vote)
    } catch (error) {
      console.error("Could not save discovery feedback:", error)
    } finally {
      setFeedbackBusyId(null)
    }
  }

  const getSourceIcon = (source) => {
    const s = (source || "").toLowerCase()
    if (s.includes("github")) return <GithubIcon size={14} color="#a855f7" />
    if (s.includes("arxiv")) return <PaperIcon size={14} color="#f59e0b" />
    if (s.includes("google") || s.includes("bing") || s.includes("web"))
      return <GlobeIcon size={14} color="#38bdf8" />
    return <GlobeIcon size={14} color="var(--text-muted)" />
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* 1. Header Bar with Metrics & View Mode Switcher */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 14,
        }}
      >
        <div>
          <h2
            style={{
              fontSize: 22,
              fontWeight: 700,
              color: "var(--color-foreground)",
              display: "flex",
              alignItems: "center",
              gap: 10,
            }}
          >
            <SparklesIcon size={22} color="var(--accent-purple-light)" />
            <span>Technology Discoveries</span>
          </h2>
          <p style={{ fontSize: 13, color: "var(--text-dim)", marginTop: 2 }}>
            Autonomous radar indexing breakthroughs across GitHub, ArXiv, Google, Bing & tech ecosystems
          </p>
        </div>

        {/* View Mode & Actions */}
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {hasActiveFilters && (
            <button
              onClick={handleResetFilters}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "6px 12px",
                borderRadius: 8,
                background: "rgba(244, 63, 94, 0.12)",
                border: "1px solid rgba(244, 63, 94, 0.3)",
                color: "#fb7185",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              <span>Reset Filters</span>
              <span>✕</span>
            </button>
          )}

          {/* Grid vs List View Toggle */}
          <div
            style={{
              display: "flex",
              background: "var(--bg-card)",
              padding: 3,
              borderRadius: 8,
              border: "1px solid var(--color-border)",
            }}
          >
            <button
              onClick={() => setViewMode("grid")}
              title="Grid View"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                background: viewMode === "grid" ? "linear-gradient(135deg, #7c3aed 0%, #6366f1 100%)" : "transparent",
                color: viewMode === "grid" ? "#ffffff" : "var(--text-dim)",
                border: "none",
                padding: "6px 10px",
                borderRadius: 6,
                cursor: "pointer",
              }}
            >
              <GridIcon size={15} color={viewMode === "grid" ? "#ffffff" : "currentColor"} />
            </button>
            <button
              onClick={() => setViewMode("list")}
              title="List View"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                background: viewMode === "list" ? "linear-gradient(135deg, #7c3aed 0%, #6366f1 100%)" : "transparent",
                color: viewMode === "list" ? "#ffffff" : "var(--text-dim)",
                border: "none",
                padding: "6px 10px",
                borderRadius: 6,
                cursor: "pointer",
              }}
            >
              <ListIcon size={15} color={viewMode === "list" ? "#ffffff" : "currentColor"} />
            </button>
          </div>
        </div>
      </div>

      {/* 2. Top Metrics Overview Banner */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: 12,
        }}
      >
        <div
          className="glass-panel"
          style={{
            padding: "12px 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>Total Discoveries</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: "#f8fafc", marginTop: 2 }}>
              {metrics.total}
            </div>
          </div>
          <div style={{ padding: 8, borderRadius: 8, background: "rgba(56, 189, 248, 0.12)", color: "#38bdf8" }}>
            <GlobeIcon size={18} />
          </div>
        </div>

        <div
          className="glass-panel"
          style={{
            padding: "12px 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>Breakthroughs (≥90)</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: "#10b981", marginTop: 2 }}>
              {metrics.breakthroughs}
            </div>
          </div>
          <div style={{ padding: 8, borderRadius: 8, background: "rgba(16, 185, 129, 0.12)", color: "#10b981" }}>
            <SparklesIcon size={18} color="#10b981" />
          </div>
        </div>

        <div
          className="glass-panel"
          style={{
            padding: "12px 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>Indexed Domains</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: "#a855f7", marginTop: 2 }}>
              {categories.length - 1}
            </div>
          </div>
          <div style={{ padding: 8, borderRadius: 8, background: "rgba(168, 85, 247, 0.12)", color: "#a855f7" }}>
            <FilterIcon size={18} color="#a855f7" />
          </div>
        </div>

        <div
          className="glass-panel"
          style={{
            padding: "12px 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>Average Score</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: "#38bdf8", marginTop: 2 }}>
              {metrics.avgScore} <span style={{ fontSize: 12, color: "var(--text-muted)" }}>/ 100</span>
            </div>
          </div>
          <div style={{ padding: 8, borderRadius: 8, background: "rgba(56, 189, 248, 0.12)", color: "#38bdf8" }}>
            <StarIcon size={18} color="#38bdf8" />
          </div>
        </div>
      </div>

      {/* Trending Repositories Quick-Access Callout */}
      <div
        className="glass-panel"
        style={{
          padding: "14px 18px",
          background: "linear-gradient(135deg, rgba(245, 158, 11, 0.1) 0%, rgba(139, 92, 246, 0.08) 100%)",
          border: "1px solid rgba(245, 158, 11, 0.3)",
          borderRadius: 12,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div
            style={{
              padding: 9,
              borderRadius: 8,
              background: "rgba(245, 158, 11, 0.2)",
              color: "#fbbf24",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <FlameIcon size={20} color="#fbbf24" />
          </div>
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: "#f8fafc", display: "flex", alignItems: "center", gap: 8 }}>
              <span>Curated Trending Developer Repositories</span>
              <span style={{ fontSize: 10.5, padding: "2px 7px", borderRadius: 4, background: "rgba(245, 158, 11, 0.2)", color: "#fbbf24", fontWeight: 700 }}>
                ⚡ STAR VELOCITY
              </span>
            </div>
            <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 2 }}>
              Looking for curated high-growth repositories with live star counts and velocity? Explore the Trending Matrix or filter this discovery feed to GitHub repositories.
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => setFilterSource(filterSource === "github" ? "all" : "github")}
            className="btn-secondary"
            style={{
              fontSize: 12,
              padding: "6px 12px",
              display: "flex",
              alignItems: "center",
              gap: 6,
              background: filterSource === "github" ? "rgba(139, 92, 246, 0.25)" : undefined,
              borderColor: filterSource === "github" ? "var(--accent-purple-light)" : undefined,
              color: filterSource === "github" ? "#ffffff" : undefined,
            }}
          >
            <GithubIcon size={14} />
            <span>{filterSource === "github" ? "✓ Showing Repos" : `Filter to Repos (${sourceStats["github"] || 0})`}</span>
          </button>

          {onNavigateToTrending && (
            <button
              type="button"
              onClick={() => onNavigateToTrending("repos")}
              className="btn-primary"
              style={{
                fontSize: 12,
                padding: "6px 14px",
                display: "flex",
                alignItems: "center",
                gap: 6,
                background: "linear-gradient(135deg, #f59e0b 0%, #d97706 100%)",
                border: "none",
                color: "#000000",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              <span>Explore Trending Repositories & Velocity →</span>
            </button>
          )}
        </div>
      </div>

      {/* 3. Interactive Filter Bar */}
      <div
        className="glass-panel"
        style={{
          padding: "14px 18px",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        {/* Row 1: Search and Dropdowns */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          {/* Search Box */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              background: "rgba(15, 23, 42, 0.7)",
              border: "1px solid var(--color-border)",
              borderRadius: 8,
              padding: "7px 12px",
              flex: "1 1 240px",
              maxWidth: 420,
            }}
          >
            <SearchIcon size={14} color="var(--text-muted)" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search discoveries by title, topic, or source..."
              style={{
                background: "transparent",
                border: "none",
                outline: "none",
                color: "var(--color-foreground)",
                fontSize: 13,
                width: "100%",
              }}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--text-muted)",
                  cursor: "pointer",
                  fontSize: 12,
                  padding: 0,
                }}
              >
                ✕
              </button>
            )}
          </div>

          {/* Multi-Dimensional Filter Dropdowns */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {/* Source Selector */}
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>Source:</span>
              <select
                value={filterSource}
                onChange={(e) => setFilterSource(e.target.value)}
                style={{
                  background: "rgba(15, 23, 42, 0.7)",
                  border: "1px solid var(--color-border)",
                  borderRadius: 6,
                  color: "var(--color-foreground)",
                  padding: "6px 10px",
                  fontSize: 12,
                  outline: "none",
                  cursor: "pointer",
                }}
              >
                <option value="all">All Sources ({allItems.length})</option>
                {sources.filter((s) => s !== "all").map((s) => (
                  <option key={s} value={s}>
                    {s.toUpperCase()} ({sourceStats[s] || 0})
                  </option>
                ))}
              </select>
            </div>

            {/* Score Tier Selector */}
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>Quality:</span>
              <select
                value={scoreTier}
                onChange={(e) => setScoreTier(e.target.value)}
                style={{
                  background: "rgba(15, 23, 42, 0.7)",
                  border: "1px solid var(--color-border)",
                  borderRadius: 6,
                  color: "var(--color-foreground)",
                  padding: "6px 10px",
                  fontSize: 12,
                  outline: "none",
                  cursor: "pointer",
                }}
              >
                <option value="all">All Scores</option>
                <option value="breakthrough">🔥 Breakthrough (≥90)</option>
                <option value="high">⚡ High Impact (≥80)</option>
                <option value="emerging">💡 Emerging (&lt;80)</option>
              </select>
            </div>

            {/* Sort Selector */}
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>Sort:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                style={{
                  background: "rgba(15, 23, 42, 0.7)",
                  border: "1px solid var(--color-border)",
                  borderRadius: 6,
                  color: "var(--color-foreground)",
                  padding: "6px 10px",
                  fontSize: 12,
                  outline: "none",
                  cursor: "pointer",
                }}
              >
                <option value="score_desc">Highest Score</option>
                <option value="score_asc">Lowest Score</option>
                <option value="newest">Newest Discovered</option>
                <option value="title">Title (A - Z)</option>
              </select>
            </div>

            {/* Per Page */}
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              style={{
                background: "rgba(15, 23, 42, 0.7)",
                border: "1px solid var(--color-border)",
                borderRadius: 6,
                color: "var(--color-foreground)",
                padding: "6px 8px",
                fontSize: 12,
                outline: "none",
                cursor: "pointer",
              }}
            >
              <option value={12}>12 / page</option>
              <option value={24}>24 / page</option>
              <option value={48}>48 / page</option>
            </select>
          </div>
        </div>

        {/* Row 2: Category Quick-Pills Carousel */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            overflowX: "auto",
            paddingTop: 4,
            paddingBottom: 4,
            scrollbarWidth: "none",
          }}
        >
          <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600, flexShrink: 0 }}>
            Categories:
          </span>
          {categories.map((cat) => {
            const isSelected = filterCategory === cat
            const count = cat === "all" ? allItems.length : categoryStats[cat] || 0
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCategory(cat)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "4px 10px",
                  borderRadius: 16,
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                  background: isSelected
                    ? "linear-gradient(135deg, rgba(124, 58, 237, 0.35) 0%, rgba(99, 102, 241, 0.35) 100%)"
                    : "rgba(30, 41, 59, 0.5)",
                  color: isSelected ? "#38bdf8" : "var(--text-dim)",
                  border: isSelected
                    ? "1px solid rgba(56, 189, 248, 0.5)"
                    : "1px solid rgba(255, 255, 255, 0.08)",
                  transition: "all 0.15s ease",
                }}
              >
                <span>{cat === "all" ? "All Categories" : cat}</span>
                <span
                  style={{
                    fontSize: 9.5,
                    padding: "1px 5px",
                    borderRadius: 8,
                    background: isSelected ? "rgba(56, 189, 248, 0.25)" : "rgba(255, 255, 255, 0.08)",
                    color: isSelected ? "#ffffff" : "var(--text-muted)",
                  }}
                >
                  {count}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* 4. Results Count & Active Status */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12, color: "var(--text-muted)", padding: "0 4px" }}>
        <span>
          Showing <strong style={{ color: "#f8fafc" }}>{paginatedItems.length}</strong> of{" "}
          <strong style={{ color: "#f8fafc" }}>{filteredAndSorted.length}</strong> discoveries
          {hasActiveFilters && " (Filtered)"}
        </span>
        {totalPages > 1 && (
          <span>
            Page <strong style={{ color: "#f8fafc" }}>{currentPage}</strong> of{" "}
            <strong style={{ color: "#f8fafc" }}>{totalPages}</strong>
          </span>
        )}
      </div>

      {/* 5. Main Content: Grid View or List View */}
      {filteredAndSorted.length === 0 ? (
        <div
          className="glass-panel"
          style={{
            padding: "48px 20px",
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 12,
          }}
        >
          <div
            style={{
              width: 50,
              height: 50,
              borderRadius: "50%",
              background: "rgba(56, 189, 248, 0.12)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#38bdf8",
            }}
          >
            <SearchIcon size={24} />
          </div>
          <h3 style={{ fontSize: 16, fontWeight: 700, color: "#f8fafc", margin: 0 }}>
            No discoveries match your current filter criteria
          </h3>
          <p style={{ fontSize: 13, color: "var(--text-muted)", maxWidth: 420, margin: 0 }}>
            Try broadening your search term, clearing category filters, or resetting the quality score filter.
          </p>
          <button
            onClick={handleResetFilters}
            className="btn-primary"
            style={{ marginTop: 8, padding: "8px 16px", fontSize: 12 }}
          >
            <span>Reset All Filters</span>
          </button>
        </div>
      ) : viewMode === "grid" ? (
        /* GRID VIEW */
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))",
            gap: 16,
          }}
        >
          {paginatedItems.map((item) => {
            const score = item.overall_score
            const isBreakthrough = score >= 90
            const isHigh = score >= 80

            return (
              <div
                key={item.id}
                className="glass-panel"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  padding: "18px 20px",
                  borderRadius: 12,
                  cursor: "pointer",
                  transition: "all 0.2s ease",
                  position: "relative",
                  border: isBreakthrough
                    ? "1px solid rgba(16, 185, 129, 0.35)"
                    : "1px solid rgba(255, 255, 255, 0.08)",
                }}
                onClick={() => setSelectedItem(item)}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = "translateY(-2px)"
                  e.currentTarget.style.borderColor = isBreakthrough
                    ? "rgba(16, 185, 129, 0.6)"
                    : "rgba(56, 189, 248, 0.4)"
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = "translateY(0)"
                  e.currentTarget.style.borderColor = isBreakthrough
                    ? "rgba(16, 185, 129, 0.35)"
                    : "rgba(255, 255, 255, 0.08)"
                }}
              >
                <div>
                  {/* Card Header: Category & Score */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      marginBottom: 10,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span
                        style={{
                          background: "rgba(139, 92, 246, 0.15)",
                          color: "var(--accent-purple-light)",
                          border: "1px solid rgba(139, 92, 246, 0.3)",
                          fontSize: 11,
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: 6,
                        }}
                      >
                        {item.category}
                      </span>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          fontSize: 10.5,
                          color: "var(--text-muted)",
                          background: "rgba(255, 255, 255, 0.05)",
                          padding: "2px 6px",
                          borderRadius: 4,
                        }}
                      >
                        {getSourceIcon(item.source)}
                        <span>{item.source}</span>
                      </span>
                    </div>

                    <span
                      style={{
                        background: isBreakthrough
                          ? "rgba(16, 185, 129, 0.18)"
                          : isHigh
                          ? "rgba(56, 189, 248, 0.18)"
                          : "rgba(245, 158, 11, 0.18)",
                        color: isBreakthrough ? "#10b981" : isHigh ? "#38bdf8" : "#fbbf24",
                        border: `1px solid ${
                          isBreakthrough
                            ? "rgba(16, 185, 129, 0.35)"
                            : isHigh
                            ? "rgba(56, 189, 248, 0.35)"
                            : "rgba(245, 158, 11, 0.35)"
                        }`,
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "2px 8px",
                        borderRadius: 12,
                      }}
                    >
                      {score == null ? "Unscored" : `${score}/100`}
                    </span>
                  </div>

                  {/* Title */}
                  <h3
                    style={{
                      fontSize: 15,
                      fontWeight: 700,
                      color: "#f8fafc",
                      lineHeight: 1.4,
                      marginBottom: item.isRepo ? 6 : 8,
                    }}
                  >
                    {item.title}
                  </h3>

                  {/* GitHub Repo Metrics Badge */}
                  {item.isRepo && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        flexWrap: "wrap",
                        fontSize: 11,
                        color: "var(--text-muted)",
                        marginBottom: 10,
                        background: "rgba(255, 255, 255, 0.03)",
                        padding: "4px 8px",
                        borderRadius: 6,
                        border: "1px solid rgba(255, 255, 255, 0.06)",
                      }}
                    >
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "#e2e8f0", fontWeight: 600 }}>
                        <GithubIcon size={12} color="#e2e8f0" />
                        <span>Repo</span>
                      </span>
                      {item.stars != null && (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 3, color: "#fbbf24", fontWeight: 600 }}>
                          <StarIcon size={11} color="#fbbf24" />
                          <span>{typeof item.stars === "number" ? item.stars.toLocaleString() : item.stars} stars</span>
                        </span>
                      )}
                      {item.forks != null && (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                          <span>🍴 {typeof item.forks === "number" ? item.forks.toLocaleString() : item.forks}</span>
                        </span>
                      )}
                      {item.language && (
                        <span style={{ marginLeft: "auto", fontSize: 10, padding: "1px 5px", borderRadius: 4, background: "rgba(56, 189, 248, 0.15)", color: "#38bdf8", fontWeight: 600 }}>
                          {item.language}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Description preview */}
                  <p
                    style={{
                      fontSize: 12.5,
                      color: "var(--text-dim)",
                      lineHeight: 1.55,
                      display: "-webkit-box",
                      WebkitLineClamp: 3,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                      margin: 0,
                    }}
                  >
                    {item.description}
                  </p>
                </div>

                {/* Card Footer: Quick Actions */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    borderTop: "1px solid rgba(255, 255, 255, 0.06)",
                    paddingTop: 12,
                    marginTop: 14,
                    fontSize: 11.5,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    {item.feedbackEnabled && (
                      <FeedbackButtons
                        value={item.feedback_vote}
                        disabled={feedbackBusyId === item.id}
                        compact
                        onVote={(vote) => handleFeedback(item, vote)}
                      />
                    )}
                    {onNavigateToBrainstorm && (
                      <button
                        type="button"
                        onClick={(e) => handleTriggerBrainstorm(item, e)}
                        title="Open in Brainstorming Chat"
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          padding: "3px 8px",
                          borderRadius: 6,
                          background: "rgba(124, 58, 237, 0.15)",
                          border: "1px solid rgba(124, 58, 237, 0.3)",
                          color: "#c084fc",
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        <BrainIcon size={12} color="#c084fc" />
                        <span>Brainstorm</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={(e) => handleCopyCitation(item, e)}
                      title="Copy Discovery Citation"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        padding: "3px 8px",
                        borderRadius: 6,
                        background: "rgba(255, 255, 255, 0.05)",
                        border: "1px solid rgba(255, 255, 255, 0.1)",
                        color: copiedId === item.id ? "#10b981" : "var(--text-muted)",
                        fontSize: 11,
                        cursor: "pointer",
                      }}
                    >
                      {copiedId === item.id ? <CheckCircleIcon size={12} color="#10b981" /> : <CopyIcon size={12} />}
                      <span>{copiedId === item.id ? "Copied" : "Copy"}</span>
                    </button>
                  </div>

                  {item.url && (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        color: "var(--accent-cyan)",
                        textDecoration: "none",
                        fontWeight: 600,
                        fontSize: 11.5,
                      }}
                    >
                      <span>Visit</span>
                      <ExternalLinkIcon size={11} />
                    </a>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        /* LIST / TABLE VIEW */
        <div
          className="glass-panel"
          style={{
            overflowX: "auto",
            borderRadius: 12,
            padding: 0,
          }}
        >
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, textAlign: "left" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid rgba(255, 255, 255, 0.08)", background: "rgba(15, 23, 42, 0.6)" }}>
                <th style={{ padding: "12px 16px", color: "var(--text-muted)", fontWeight: 600 }}>Score</th>
                <th style={{ padding: "12px 16px", color: "var(--text-muted)", fontWeight: 600 }}>Title & Insight</th>
                <th style={{ padding: "12px 16px", color: "var(--text-muted)", fontWeight: 600 }}>Category</th>
                <th style={{ padding: "12px 16px", color: "var(--text-muted)", fontWeight: 600 }}>Source</th>
                <th style={{ padding: "12px 16px", color: "var(--text-muted)", fontWeight: 600, textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginatedItems.map((item) => {
                const isBreakthrough = item.overall_score >= 90
                return (
                  <tr
                    key={item.id}
                    onClick={() => setSelectedItem(item)}
                    style={{
                      borderBottom: "1px solid rgba(255, 255, 255, 0.05)",
                      cursor: "pointer",
                      transition: "background 0.15s ease",
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(30, 41, 59, 0.4)")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                  >
                    <td style={{ padding: "12px 16px", verticalAlign: "top", width: 90 }}>
                      <span
                        style={{
                          display: "inline-block",
                          padding: "2px 8px",
                          borderRadius: 10,
                          fontSize: 11,
                          fontWeight: 700,
                          color: isBreakthrough ? "#10b981" : "#38bdf8",
                          background: isBreakthrough ? "rgba(16, 185, 129, 0.15)" : "rgba(56, 189, 248, 0.15)",
                          border: `1px solid ${isBreakthrough ? "rgba(16, 185, 129, 0.3)" : "rgba(56, 189, 248, 0.3)"}`,
                        }}
                      >
                        {item.overall_score == null ? "Unscored" : `${item.overall_score}/100`}
                      </span>
                    </td>
                    <td style={{ padding: "12px 16px", verticalAlign: "top", maxWidth: 450 }}>
                      <div style={{ fontWeight: 600, color: "#f8fafc", marginBottom: 3, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span>{item.title}</span>
                        {item.isRepo && (
                          <span style={{ fontSize: 10, padding: "1px 6px", borderRadius: 4, background: "rgba(255, 255, 255, 0.08)", color: "#e2e8f0", display: "inline-flex", alignItems: "center", gap: 3 }}>
                            <GithubIcon size={10} color="#e2e8f0" />
                            <span>Repo</span>
                            {item.stars != null && <span style={{ color: "#fbbf24" }}>⭐ {typeof item.stars === "number" ? item.stars.toLocaleString() : item.stars}</span>}
                          </span>
                        )}
                      </div>
                      <div
                        style={{
                          fontSize: 11.5,
                          color: "var(--text-dim)",
                          lineHeight: 1.4,
                          display: "-webkit-box",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden",
                        }}
                      >
                        {item.description}
                      </div>
                    </td>
                    <td style={{ padding: "12px 16px", verticalAlign: "top", whiteSpace: "nowrap" }}>
                      <span
                        style={{
                          background: "rgba(139, 92, 246, 0.15)",
                          color: "var(--accent-purple-light)",
                          border: "1px solid rgba(139, 92, 246, 0.3)",
                          fontSize: 11,
                          fontWeight: 600,
                          padding: "2px 8px",
                          borderRadius: 6,
                        }}
                      >
                        {item.category}
                      </span>
                    </td>
                    <td style={{ padding: "12px 16px", verticalAlign: "top", whiteSpace: "nowrap" }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "var(--text-muted)", fontSize: 11.5 }}>
                        {getSourceIcon(item.source)}
                        <span>{item.source}</span>
                      </span>
                    </td>
                    <td style={{ padding: "12px 16px", verticalAlign: "top", textAlign: "right", whiteSpace: "nowrap" }}>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        {item.feedbackEnabled && (
                          <FeedbackButtons
                            value={item.feedback_vote}
                            disabled={feedbackBusyId === item.id}
                            compact
                            onVote={(vote) => handleFeedback(item, vote)}
                          />
                        )}
                        {onNavigateToBrainstorm && (
                          <button
                            type="button"
                            onClick={(e) => handleTriggerBrainstorm(item, e)}
                            style={{
                              padding: "3px 8px",
                              borderRadius: 6,
                              background: "rgba(124, 58, 237, 0.15)",
                              border: "1px solid rgba(124, 58, 237, 0.3)",
                              color: "#c084fc",
                              fontSize: 11,
                              cursor: "pointer",
                            }}
                          >
                            Brainstorm
                          </button>
                        )}
                        {item.url && (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 3,
                              color: "var(--accent-cyan)",
                              textDecoration: "none",
                              fontSize: 11.5,
                              fontWeight: 600,
                              padding: "3px 8px",
                              borderRadius: 6,
                              background: "rgba(56, 189, 248, 0.08)",
                            }}
                          >
                            <span>Link</span>
                            <ExternalLinkIcon size={11} />
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* 6. Pagination Footer */}
      {totalPages > 1 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
            padding: "8px 4px",
          }}
        >
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="btn-secondary"
            style={{
              padding: "6px 14px",
              fontSize: 12,
              opacity: currentPage <= 1 ? 0.4 : 1,
              cursor: currentPage <= 1 ? "not-allowed" : "pointer",
            }}
          >
            ← Previous
          </button>

          <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
            {Array.from({ length: Math.min(5, totalPages) }, (_, idx) => {
              let pageNum = idx + 1
              if (totalPages > 5 && currentPage > 3) {
                pageNum = currentPage - 2 + idx
                if (pageNum > totalPages) pageNum = totalPages - (4 - idx)
              }
              const isActive = currentPage === pageNum
              return (
                <button
                  key={pageNum}
                  type="button"
                  onClick={() => setCurrentPage(pageNum)}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                    background: isActive ? "linear-gradient(135deg, #7c3aed 0%, #6366f1 100%)" : "rgba(30, 41, 59, 0.5)",
                    color: isActive ? "#ffffff" : "var(--text-dim)",
                    border: isActive ? "1px solid rgba(124, 58, 237, 0.5)" : "1px solid rgba(255, 255, 255, 0.08)",
                  }}
                >
                  {pageNum}
                </button>
              )
            })}
          </div>

          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            className="btn-secondary"
            style={{
              padding: "6px 14px",
              fontSize: 12,
              opacity: currentPage >= totalPages ? 0.4 : 1,
              cursor: currentPage >= totalPages ? "not-allowed" : "pointer",
            }}
          >
            Next →
          </button>
        </div>
      )}

      {/* 7. Detailed Discovery Modal / Drawer */}
      {selectedItem && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(0, 0, 0, 0.75)",
            backdropFilter: "blur(8px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 100,
            padding: 20,
          }}
          onClick={() => setSelectedItem(null)}
        >
          <div
            className="glass-panel"
            style={{
              maxWidth: 680,
              width: "100%",
              maxHeight: "88vh",
              overflowY: "auto",
              padding: 28,
              borderRadius: 16,
              border: "1px solid rgba(255, 255, 255, 0.15)",
              boxShadow: "0 20px 50px rgba(0, 0, 0, 0.6)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: 12,
                marginBottom: 16,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span
                  style={{
                    background: "rgba(139, 92, 246, 0.2)",
                    color: "var(--accent-purple-light)",
                    border: "1px solid rgba(139, 92, 246, 0.4)",
                    fontSize: 11.5,
                    fontWeight: 700,
                    padding: "4px 10px",
                    borderRadius: 6,
                  }}
                >
                  {selectedItem.category}
                </span>

                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    fontSize: 11,
                    color: "var(--text-muted)",
                    background: "rgba(255, 255, 255, 0.06)",
                    padding: "4px 8px",
                    borderRadius: 6,
                  }}
                >
                  {getSourceIcon(selectedItem.source)}
                  <span>{selectedItem.sourceDisplay || selectedItem.source}</span>
                </span>

                <span
                  style={{
                    background:
                      selectedItem.overall_score >= 90
                        ? "rgba(16, 185, 129, 0.2)"
                        : "rgba(56, 189, 248, 0.2)",
                    color: selectedItem.overall_score >= 90 ? "#10b981" : "#38bdf8",
                    border: `1px solid ${
                      selectedItem.overall_score >= 90
                        ? "rgba(16, 185, 129, 0.4)"
                        : "rgba(56, 189, 248, 0.4)"
                    }`,
                    fontSize: 11.5,
                    fontWeight: 700,
                    padding: "3px 10px",
                    borderRadius: 12,
                  }}
                >
                  Relevance: {selectedItem.overall_score == null ? "Unscored" : `${selectedItem.overall_score}/100`}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                style={{
                  background: "rgba(255, 255, 255, 0.08)",
                  border: "none",
                  color: "var(--text-dim)",
                  width: 28,
                  height: 28,
                  borderRadius: 6,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 14,
                  cursor: "pointer",
                }}
              >
                ✕
              </button>
            </div>

            {/* Title */}
            <h2
              style={{
                fontSize: 20,
                fontWeight: 700,
                color: "#ffffff",
                lineHeight: 1.4,
                marginBottom: 14,
              }}
            >
              {selectedItem.title}
            </h2>

            {/* Description / Summary */}
            <div
              style={{
                fontSize: 14,
                color: "#cbd5e1",
                lineHeight: 1.65,
                background: "rgba(15, 23, 42, 0.6)",
                border: "1px solid rgba(255, 255, 255, 0.06)",
                borderRadius: 10,
                padding: "16px",
                marginBottom: 20,
              }}
            >
              {selectedItem.description}
            </div>

            {/* Technical Metadata Row */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                gap: 10,
                marginBottom: 22,
                fontSize: 12,
              }}
            >
              <div style={{ padding: "10px 12px", background: "rgba(30, 41, 59, 0.4)", borderRadius: 8, border: "1px solid rgba(255, 255, 255, 0.06)" }}>
                <div style={{ color: "var(--text-muted)", fontSize: 10.5, fontWeight: 600 }}>Priority</div>
                <div style={{ color: "#f8fafc", fontWeight: 700, textTransform: "capitalize", marginTop: 2 }}>
                  {selectedItem.recommendation_level || "Standard"}
                </div>
              </div>

              <div style={{ padding: "10px 12px", background: "rgba(30, 41, 59, 0.4)", borderRadius: 8, border: "1px solid rgba(255, 255, 255, 0.06)" }}>
                <div style={{ color: "var(--text-muted)", fontSize: 10.5, fontWeight: 600 }}>Source System</div>
                <div style={{ color: "#38bdf8", fontWeight: 700, textTransform: "capitalize", marginTop: 2 }}>
                  {selectedItem.source}
                </div>
              </div>

              <div style={{ padding: "10px 12px", background: "rgba(30, 41, 59, 0.4)", borderRadius: 8, border: "1px solid rgba(255, 255, 255, 0.06)" }}>
                <div style={{ color: "var(--text-muted)", fontSize: 10.5, fontWeight: 600 }}>Discovered Date</div>
                <div style={{ color: "#f8fafc", fontWeight: 600, marginTop: 2 }}>
                  {selectedItem.first_seen_at ? new Date(selectedItem.first_seen_at).toLocaleDateString() : "Date unavailable"}
                </div>
              </div>
            </div>

            {/* Repository Deep Details if GitHub */}
            {selectedItem.isRepo && (
              <div
                style={{
                  background: "rgba(30, 41, 59, 0.4)",
                  border: "1px solid rgba(255, 255, 255, 0.08)",
                  borderRadius: 10,
                  padding: "14px 16px",
                  marginBottom: 20,
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: "#f8fafc", display: "flex", alignItems: "center", gap: 6 }}>
                  <GithubIcon size={14} />
                  <span>GitHub Repository Telemetry</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", fontSize: 12 }}>
                  {selectedItem.stars != null && (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "#fbbf24", fontWeight: 700 }}>
                      <StarIcon size={14} color="#fbbf24" />
                      <span>{typeof selectedItem.stars === "number" ? selectedItem.stars.toLocaleString() : selectedItem.stars} Stars</span>
                    </span>
                  )}
                  {selectedItem.forks != null && (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "var(--text-main)" }}>
                      <span>🍴 {typeof selectedItem.forks === "number" ? selectedItem.forks.toLocaleString() : selectedItem.forks} Forks</span>
                    </span>
                  )}
                  {selectedItem.language && (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <span style={{ color: "var(--text-muted)" }}>Language:</span>
                      <strong style={{ color: "#38bdf8" }}>{selectedItem.language}</strong>
                    </span>
                  )}
                </div>
                {selectedItem.topics && selectedItem.topics.length > 0 && (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                    <span style={{ fontSize: 11, color: "var(--text-muted)" }}>Topics:</span>
                    {selectedItem.topics.map((t) => (
                      <span
                        key={t}
                        style={{
                          fontSize: 10.5,
                          padding: "2px 7px",
                          borderRadius: 4,
                          background: "rgba(255, 255, 255, 0.06)",
                          color: "#cbd5e1",
                        }}
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Action Buttons */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 10,
                borderTop: "1px solid rgba(255, 255, 255, 0.08)",
                paddingTop: 18,
              }}
            >
              <button
                type="button"
                onClick={(e) => handleCopyCitation(selectedItem, e)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "8px 14px",
                  borderRadius: 8,
                  background: "rgba(255, 255, 255, 0.06)",
                  border: "1px solid rgba(255, 255, 255, 0.12)",
                  color: copiedId === selectedItem.id ? "#10b981" : "var(--text-dim)",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {copiedId === selectedItem.id ? <CheckCircleIcon size={14} color="#10b981" /> : <CopyIcon size={14} />}
                <span>{copiedId === selectedItem.id ? "Citation Copied" : "Copy Citation"}</span>
              </button>

              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                {onNavigateToBrainstorm && (
                  <button
                    type="button"
                    onClick={() => {
                      const item = selectedItem
                      setSelectedItem(null)
                      handleTriggerBrainstorm(item)
                    }}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "8px 16px",
                      borderRadius: 8,
                      background: "linear-gradient(135deg, #7c3aed 0%, #6366f1 100%)",
                      color: "#ffffff",
                      border: "none",
                      fontSize: 12.5,
                      fontWeight: 600,
                      cursor: "pointer",
                      boxShadow: "0 4px 12px rgba(124, 58, 237, 0.3)",
                    }}
                  >
                    <BrainIcon size={14} color="#ffffff" />
                    <span>Brainstorm with AI</span>
                  </button>
                )}

                {selectedItem.url && (
                  <a
                    href={selectedItem.url}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-primary"
                    style={{
                      textDecoration: "none",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "8px 16px",
                      fontSize: 12.5,
                    }}
                  >
                    <span>Open Resource</span>
                    <ExternalLinkIcon size={13} />
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
