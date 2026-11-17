import React, { useState, useMemo, useEffect, useCallback } from "react";
import {
  SearchIcon,
  ExternalLinkIcon,
  StarIcon,
  GithubIcon,
  SparklesIcon,
  BrainIcon,
  CopyIcon,
  CheckCircleIcon,
  GridIcon,
  ListIcon,
  GlobeIcon,
  FlameIcon,
  XIcon,
  ShieldCheckIcon,
  BlueprintIcon,
  BoltIcon,
  TrashIcon,
  ClockIcon,
} from "../components/common/Icons";
import {
  runDeepRepoAnalysis,
  createProductBlueprint,
  connectDiscoveryMcp,
  getRepoExperiments,
  createRepoExperiment,
  updateRepoExperiment,
  deleteRepoExperiment,
} from "../services/api";
import { FeedbackButtons } from "../components/common/FeedbackButtons";
import { getSectionKicker } from "../components/layout/navigation";
import {
  parseUtcDate,
  formatUtcDate,
  formatRelativeTime,
  isDiscoveryNew,
  isDiscoveryToday,
} from "../utils/date";
import {
  SectionHeader,
  KpiTile,
  Card,
  Button,
  Pill,
  Skeleton,
  EmptyState,
  ErrorState,
  useToast,
} from "../components/common/ui";
import {
  CATEGORY_LABELS,
  formatCategoryLabel,
  getTechnologyTags,
} from "../utils/categories";

export function Discoveries({
  discoveries = [],
  totalCount = null,
  rawItems = [],
  isLoading = false,
  backendReachable = true,
  onRetry,
  onSelectCategory,
  onNavigateToBrainstorm,
  onNavigateToTrending,
  onFeedback,
  onDeleteDiscovery,
  onFetchDiscoveries,
  initialSearch = "",
}) {
  const toast = useToast();
  const [filterCategory, setFilterCategory] = useState("all");
  const [filterSource, setFilterSource] = useState("all");
  const [techFilter, setTechFilter] = useState("all"); // "all" | "react_native" | "qa_testing" | "php" | "typescript" | "javascript" | "python" | "ui_ux" | "mcp" | "web_apps" | "ai_agents"
  const [scoreTier, setScoreTier] = useState("all"); // "all" | "breakthrough" | "high" | "emerging"
  const [filterNewOnly, setFilterNewOnly] = useState(false); // Quick-filter for newly discovered
  const [sortBy, setSortBy] = useState("score_desc"); // "score_desc" | "score_asc" | "newest" | "title"
  const [search, setSearch] = useState(initialSearch);
  const [viewMode, setViewMode] = useState("grid"); // "grid" | "list"
  const [selectedItem, setSelectedItem] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const [radarLimit, setRadarLimit] = useState(100);
  const [isDeletingId, setIsDeletingId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [feedbackBusyId, setFeedbackBusyId] = useState(null);

  // Deep Repo Investigation Dossier state
  const [dossierModalItem, setDossierModalItem] = useState(null);
  const [dossierData, setDossierData] = useState(null);
  const [isDossierLoading, setIsDossierLoading] = useState(false);
  const [dossierError, setDossierError] = useState(null);
  const [dossierActiveTab, setDossierActiveTab] = useState("architecture");
  const [isPromoting, setIsPromoting] = useState(false);
  const [copiedCodeSnippet, setCopiedCodeSnippet] = useState(false);

  // Close modals on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setSelectedItem(null);
        setDossierModalItem(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Reset pagination when any filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [filterCategory, filterSource, techFilter, scoreTier, filterNewOnly, sortBy, search]);

  useEffect(() => setSearch(initialSearch), [initialSearch]);

  // Merge discoveries and raw research items ensuring normalized schema (filtering out legacy arXiv preprints)
  const allItems = useMemo(() => {
    const base = discoveries.length > 0 ? discoveries : rawItems;
    return base
      .filter(
        (r) =>
          !String(r.source || "")
            .toLowerCase()
            .includes("arxiv"),
      )
      .map((r, i) => {
        const score = Number.isFinite(
          Number(r.overall_score ?? r.relevance_score),
        )
          ? Math.round(Number(r.overall_score ?? r.relevance_score))
          : null;
        let sourceName = (r.source || "web").toLowerCase();
        if (sourceName.includes("github")) sourceName = "github";
        else if (sourceName.includes("arxiv")) sourceName = "arxiv";
        else if (sourceName.includes("google")) sourceName = "google";
        else if (sourceName.includes("bing")) sourceName = "bing";
        else if (sourceName.includes("hacker")) sourceName = "hackernews";

        const meta = r.metadata || r.metadata_json || {};
        const isRepo =
          sourceName === "github" ||
          Boolean(r.url && r.url.includes("github.com"));
        const stars = meta.stars ?? null;
        const forks = meta.forks ?? null;
        const language = meta.language ?? null;
        const topics = Array.isArray(meta.topics) ? meta.topics : [];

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
        };
      });
  }, [discoveries, rawItems]);

  // Category counts
  const categoryStats = useMemo(() => {
    const counts = {};
    allItems.forEach((i) => {
      let cat = i.category || "General";
      if (cat === "mobile_react_native") cat = "react_native";
      counts[cat] = (counts[cat] || 0) + 1;
    });
    return counts;
  }, [allItems]);

  const categories = useMemo(() => {
    return ["all", ...Object.keys(categoryStats).sort()];
  }, [categoryStats]);

  // Source counts
  const sourceStats = useMemo(() => {
    const counts = {};
    allItems.forEach((i) => {
      const s = i.source || "web";
      counts[s] = (counts[s] || 0) + 1;
    });
    return counts;
  }, [allItems]);

  const sources = useMemo(() => {
    return ["all", ...Object.keys(sourceStats).sort()];
  }, [sourceStats]);

  // KPI metrics
  const metrics = useMemo(() => {
    const total = allItems.length;
    const scored = allItems.filter((i) => i.overall_score != null);
    const breakthroughs = scored.filter((i) => i.overall_score >= 90).length;
    const highImpact = scored.filter((i) => i.overall_score >= 80).length;
    const avgScore =
      scored.length > 0
        ? Math.round(
            scored.reduce((sum, i) => sum + i.overall_score, 0) / scored.length,
          )
        : null;
    return { total, breakthroughs, highImpact, avgScore };
  }, [allItems]);

  // Count of items discovered recently (past 48 hours)
  const newDiscoveriesCount = useMemo(() => {
    return allItems.filter((i) => isDiscoveryNew(i.first_seen_at)).length;
  }, [allItems]);

  // Filtering & Sorting
  const filteredAndSorted = useMemo(() => {
    const result = allItems.filter((item) => {
      const matchCat = (() => {
        if (filterCategory === "all") return true;
        const itemCat = String(item.category || "").toLowerCase();
        const target = filterCategory.toLowerCase();
        if (itemCat === target) return true;
        if (
          (target === "react_native" || target === "mobile_react_native") &&
          (itemCat === "react_native" || itemCat === "mobile_react_native")
        )
          return true;
        if (
          (target === "mcp_skills" || target === "mcp_ecosystem") &&
          (itemCat === "mcp_skills" || itemCat === "mcp_ecosystem")
        )
          return true;
        return false;
      })();

      const matchSource =
        filterSource === "all" ||
        item.source?.toLowerCase() === filterSource.toLowerCase();

      let matchScore = true;
      if (scoreTier === "breakthrough")
        matchScore = item.overall_score != null && item.overall_score >= 90;
      else if (scoreTier === "high")
        matchScore = item.overall_score != null && item.overall_score >= 80;
      else if (scoreTier === "emerging")
        matchScore = item.overall_score != null && item.overall_score < 80;

      const sLower = search.trim().toLowerCase();
      const matchSearch =
        !sLower ||
        item.title?.toLowerCase().includes(sLower) ||
        item.description?.toLowerCase().includes(sLower) ||
        item.category?.toLowerCase().includes(sLower) ||
        item.source?.toLowerCase().includes(sLower) ||
        (Array.isArray(item.topics) && item.topics.some((t) => String(t).toLowerCase().includes(sLower))) ||
        (item.language && String(item.language).toLowerCase().includes(sLower));

      const matchNew = !filterNewOnly || isDiscoveryNew(item.first_seen_at);

      let matchTech = true;
      if (techFilter !== "all") {
        const text = `${item.title || ""} ${item.description || ""} ${(item.topics || []).join(" ")} ${item.language || ""} ${item.category || ""}`.toLowerCase();
        if (techFilter === "react_native") {
          matchTech =
            text.includes("react-native") ||
            text.includes("react native") ||
            text.includes("expo") ||
            text.includes("mobile_react_native");
        } else if (techFilter === "qa_testing") {
          matchTech =
            text.includes("qa") ||
            text.includes("playwright") ||
            text.includes("cypress") ||
            text.includes("selenium") ||
            text.includes("vitest") ||
            text.includes("jest") ||
            text.includes("pytest") ||
            text.includes("testing") ||
            text.includes("bruno") ||
            text.includes("e2e");
        } else if (techFilter === "php") {
          matchTech =
            text.includes("php") ||
            text.includes("laravel") ||
            text.includes("symfony") ||
            String(item.language).toLowerCase() === "php";
        } else if (techFilter === "typescript") {
          matchTech =
            text.includes("typescript") ||
            text.includes(".ts") ||
            text.includes("tsx") ||
            String(item.language).toLowerCase() === "typescript";
        } else if (techFilter === "javascript") {
          matchTech =
            text.includes("javascript") ||
            text.includes(".js") ||
            text.includes("jsx") ||
            String(item.language).toLowerCase() === "javascript";
        } else if (techFilter === "python") {
          matchTech =
            text.includes("python") ||
            String(item.language).toLowerCase() === "python" ||
            text.includes("fastapi") ||
            text.includes("django");
        } else if (techFilter === "ui_ux") {
          matchTech =
            text.includes("ui") ||
            text.includes("tailwind") ||
            text.includes("shadcn") ||
            text.includes("design system") ||
            text.includes("css") ||
            text.includes("ui_ux");
        } else if (techFilter === "mcp") {
          matchTech =
            text.includes("mcp") ||
            text.includes("model-context-protocol") ||
            text.includes("mcp_server");
        } else if (techFilter === "web_apps") {
          matchTech =
            text.includes("web app") ||
            text.includes("web-app") ||
            text.includes("saas") ||
            text.includes("dashboard") ||
            text.includes("fullstack");
        } else if (techFilter === "ai_agents") {
          matchTech =
            text.includes("agent") ||
            text.includes("crewai") ||
            text.includes("autogen") ||
            text.includes("langgraph");
        }
      }

      return matchCat && matchSource && matchScore && matchSearch && matchTech && matchNew;
    });

    result.sort((a, b) => {
      if (sortBy === "score_desc")
        return (b.overall_score || 0) - (a.overall_score || 0);
      if (sortBy === "score_asc")
        return (a.overall_score || 0) - (b.overall_score || 0);
      if (sortBy === "newest") {
        return (
          (parseUtcDate(b.first_seen_at)?.getTime() || 0) -
          (parseUtcDate(a.first_seen_at)?.getTime() || 0)
        );
      }
      if (sortBy === "title") return a.title.localeCompare(b.title);
      return 0;
    });

    return result;
  }, [allItems, filterCategory, filterSource, techFilter, scoreTier, filterNewOnly, sortBy, search]);

  // Pagination slice
  const paginatedItems = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredAndSorted.slice(start, start + pageSize);
  }, [filteredAndSorted, currentPage, pageSize]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredAndSorted.length / pageSize),
  );

  const hasActiveFilters =
    filterCategory !== "all" ||
    filterSource !== "all" ||
    techFilter !== "all" ||
    scoreTier !== "all" ||
    filterNewOnly ||
    search.trim() !== "" ||
    sortBy !== "score_desc";

  const handleResetFilters = () => {
    setFilterCategory("all");
    setFilterSource("all");
    setTechFilter("all");
    setScoreTier("all");
    setFilterNewOnly(false);
    setSortBy("score_desc");
    setSearch("");
    setCurrentPage(1);
  };

  const handleCopyCitation = async (item, e) => {
    e.stopPropagation();
    const text = `[Discovery] ${item.title} (${item.category}, Score: ${item.overall_score ?? "Unscored"}/100) - ${item.url}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(item.id);
      toast.success("Discovery citation copied.");
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      toast.error("Could not copy citation to clipboard.");
    }
  };

  const handleTriggerBrainstorm = (item, e) => {
    if (e) e.stopPropagation();
    if (onNavigateToBrainstorm) {
      const prompt = `Brainstorm practical architecture, tech stack, and execution roadmap for: ${item.title}. Context: ${item.description}`;
      onNavigateToBrainstorm(prompt);
    }
  };

  const handleDeleteItem = async (item, e) => {
    if (e) e.stopPropagation();
    if (!item?.id) return;
    const confirmed = window.confirm(
      `Remove "${item.title}" from indexed discoveries? This action cannot be undone.`
    );
    if (!confirmed) return;
    setIsDeletingId(item.id);
    try {
      await onDeleteDiscovery?.(item.id);
      if (selectedItem?.id === item.id) {
        setSelectedItem(null);
      }
      toast.success("Repository removed from discoveries");
    } catch (err) {
      toast.error(err?.message || "Failed to delete discovery");
    } finally {
      setIsDeletingId(null);
    }
  };

  const [connectingMcpId, setConnectingMcpId] = useState(null);

  const isMcpItem = (item) => {
    if (!item) return false;
    const cat = String(item.category || "").toLowerCase();
    const title = String(item.title || "").toLowerCase();
    const desc = String(item.description || "").toLowerCase();
    const topics = Array.isArray(item.topics)
      ? item.topics.map((t) => String(t).toLowerCase())
      : [];
    return (
      cat.includes("mcp") ||
      title.includes("mcp") ||
      desc.includes("model context protocol") ||
      topics.some((t) => t.includes("mcp"))
    );
  };

  const handleConnectMcp = async (item, e) => {
    if (e) e.stopPropagation();
    setConnectingMcpId(item.id);
    try {
      const res = await connectDiscoveryMcp(item.id);
      toast.success(
        `Connected "${res.name}" as an active MCP server with executable agent tools!`,
        { title: "⚡ MCP Server Active" },
      );
    } catch (err) {
      toast.error(err.message || "Failed to connect MCP server", {
        title: "MCP Connection Error",
      });
    } finally {
      setConnectingMcpId(null);
    }
  };

  const [activeMainTab, setActiveMainTab] = useState("radar"); // "radar" | "experiments"
  const [experiments, setExperiments] = useState([]);
  const [experimentsLoading, setExperimentsLoading] = useState(false);
  const [addingExperimentId, setAddingExperimentId] = useState(null);

  const loadExperiments = useCallback(async () => {
    setExperimentsLoading(true);
    try {
      const data = await getRepoExperiments();
      setExperiments(data.experiments || []);
    } catch (err) {
      console.debug("Failed to load repo experiments:", err);
    } finally {
      setExperimentsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadExperiments();
  }, [loadExperiments]);

  const handleAddToExperiments = async (item, e) => {
    if (e) e.stopPropagation();
    setAddingExperimentId(item.id);
    try {
      const res = await createRepoExperiment({
        discovery_id: item.id,
        repo_name: item.title,
        repo_url: item.url,
        description: item.description,
        primary_language: item.metadata?.language || item.category,
      });
      await loadExperiments();
      toast.success(
        `Added "${res.repo_name}" to the "Try This Repo" Experiment Pipeline!`,
        { title: "🧪 Experiment Queued" },
      );
    } catch (err) {
      toast.error(err.message || "Failed to add to experiment pipeline", {
        title: "Experiment Error",
      });
    } finally {
      setAddingExperimentId(null);
    }
  };

  const handleUpdateExperimentChecklist = async (expId, key, value) => {
    try {
      const updated = await updateRepoExperiment(expId, {
        checklist: { [key]: value },
      });
      setExperiments((prev) =>
        prev.map((exp) => (exp.id === expId ? updated : exp)),
      );
    } catch (err) {
      toast.error(err.message || "Failed to update checklist item");
    }
  };

  const handleUpdateExperimentStage = async (expId, newStage) => {
    try {
      const updated = await updateRepoExperiment(expId, { stage: newStage });
      setExperiments((prev) =>
        prev.map((exp) => (exp.id === expId ? updated : exp)),
      );
      toast.success(`Moved experiment to ${newStage.toUpperCase()}.`);
    } catch (err) {
      toast.error(err.message || "Failed to update stage");
    }
  };

  const handleDeleteExperiment = async (expId) => {
    try {
      await deleteRepoExperiment(expId);
      setExperiments((prev) => prev.filter((exp) => exp.id !== expId));
      toast.success("Removed repo from experiment pipeline.");
    } catch (err) {
      toast.error(err.message || "Failed to delete experiment");
    }
  };

  const handleDeepInvestigation = async (item, e) => {
    if (e) e.stopPropagation();
    setDossierModalItem(item);
    setDossierData(null);
    setDossierError(null);
    setDossierActiveTab("architecture");
    setIsDossierLoading(true);

    try {
      const slug = item.url
        ? item.url
            .replace(/https?:\/\/(www\.)?github\.com\//, "")
            .split("/")
            .slice(0, 2)
            .join("/")
        : item.title;
      const res = await runDeepRepoAnalysis({
        repo: slug,
        discoveryId: item.id,
        cachedReadme: item.description,
        cachedMeta: item.metadata,
      });
      setDossierData(res);
    } catch (err) {
      setDossierError(
        err.message || "Failed to complete deep repository investigation.",
      );
    } finally {
      setIsDossierLoading(false);
    }
  };

  const handlePromoteToBlueprint = async (dossier) => {
    if (!dossier) return;
    setIsPromoting(true);
    try {
      const rec = dossier.mvp_blueprint_recommendation || {};
      const created = await createProductBlueprint({
        name: rec.name || `${dossier.repo_name} MVP Platform`,
        tagline: rec.tagline || dossier.description,
        architecture_summary:
          rec.architecture_summary ||
          dossier.architecture_blueprint?.summary ||
          "",
        tech_stack: rec.tech_stack || {
          frontend: "React + Vite",
          backend: "FastAPI",
        },
        mvp_roadmap: rec.mvp_roadmap || [
          "Phase 1: Core domain schema and models",
          "Phase 2: FastAPI integration endpoints",
          "Phase 3: Interactive user interface prototype",
          "Phase 4: Automated evaluation and release",
        ],
      });
      toast.success(
        `Promoted to Product Blueprint: "${created.name}"! Open Product Lab to inspect.`,
      );
    } catch (err) {
      toast.error(`Promotion failed: ${err.message}`);
    } finally {
      setIsPromoting(false);
    }
  };

  const handleCopyCodeSnippet = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCodeSnippet(true);
      toast.success("Code snippet copied to clipboard.");
      setTimeout(() => setCopiedCodeSnippet(false), 2000);
    } catch {
      toast.error("Could not copy code snippet.");
    }
  };

  const handleFeedback = async (item, vote) => {
    if (!onFeedback || !item.feedbackEnabled) return;
    setFeedbackBusyId(item.id);
    try {
      await onFeedback(item.id, vote);
      toast.success(
        vote > 0
          ? "Marked discovery as useful."
          : "Recorded negative discovery signal.",
      );
    } catch (error) {
      toast.error(
        `Could not save feedback: ${error.message || "Request failed"}`,
      );
    } finally {
      setFeedbackBusyId(null);
    }
  };

  const getSourceIcon = (source) => {
    const s = (source || "").toLowerCase();
    if (s.includes("github"))
      return <GithubIcon size={14} color="var(--violet-soft)" />;
    if (s.includes("rss") || s.includes("news") || s.includes("decoder") || s.includes("marktechpost"))
      return <FlameIcon size={14} color="var(--amber, #f59e0b)" />;
    if (s.includes("huggingface") || s.includes("model"))
      return <span style={{ fontSize: 13, lineHeight: 1 }} aria-hidden="true">🤗</span>;
    if (s.includes("google") || s.includes("bing") || s.includes("web")) {
      return <GlobeIcon size={14} color="var(--cyan)" />;
    }
    return <GlobeIcon size={14} color="var(--text-faint)" />;
  };

  const isOfflineError =
    backendReachable === false && allItems.length === 0 && !isLoading;
  const showInitialSkeleton = isLoading && allItems.length === 0;
  const kpiUnknown = isOfflineError || showInitialSkeleton;

  const offlineErrorObj = useMemo(() => {
    const err = new Error("Failed to fetch /api/autonomous/discoveries");
    err.isNetworkError = true;
    return err;
  }, []);

  return (
    <div className="page-stack">
      <SectionHeader
        kicker={getSectionKicker("discoveries", "Autonomous Radar")}
        icon={<SparklesIcon size={22} color="var(--violet-soft)" />}
        title="Technology Discoveries"
        subtitle="Autonomous radar indexing breakthroughs across GitHub, open-source repositories, and tech ecosystems."
        actions={
          <div className="disc-header-actions">
            {hasActiveFilters && (
              <Button
                variant="danger"
                size="sm"
                pill
                onClick={handleResetFilters}
              >
                <span>Reset Filters</span>
                <span aria-hidden="true">✕</span>
              </Button>
            )}

            <div
              className="disc-view-switch"
              role="group"
              aria-label="Display layout"
            >
              <button
                type="button"
                className={`disc-view-btn ${viewMode === "grid" ? "is-active" : ""}`.trim()}
                onClick={() => setViewMode("grid")}
                aria-label="Grid View"
                aria-pressed={viewMode === "grid"}
                title="Grid View"
              >
                <GridIcon size={15} />
              </button>
              <button
                type="button"
                className={`disc-view-btn ${viewMode === "list" ? "is-active" : ""}`.trim()}
                onClick={() => setViewMode("list")}
                aria-label="List View"
                aria-pressed={viewMode === "list"}
                title="List View"
              >
                <ListIcon size={15} />
              </button>
            </div>
          </div>
        }
      />

      {/* Top Switcher: Radar Discoveries vs Experiment Pipeline */}
      <div
        style={{
          display: "flex",
          gap: "0.5rem",
          borderBottom: "1px solid var(--border-subtle)",
          paddingBottom: "0.75rem",
          marginBottom: "0.5rem",
        }}
      >
        <button
          type="button"
          onClick={() => setActiveMainTab("radar")}
          style={{
            background:
              activeMainTab === "radar"
                ? "var(--surface-active, rgba(255,255,255,0.08))"
                : "transparent",
            color:
              activeMainTab === "radar"
                ? "var(--text-primary)"
                : "var(--text-muted)",
            border:
              activeMainTab === "radar"
                ? "1px solid var(--border-strong, rgba(255,255,255,0.15))"
                : "1px solid transparent",
            borderRadius: "9999px",
            padding: "0.4rem 1rem",
            fontSize: "0.85rem",
            fontWeight: 600,
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: "0.45rem",
            transition: "all 0.15s ease",
          }}
        >
          <SparklesIcon size={14} color="var(--cyan)" />
          <span>Autonomous Radar Discoveries</span>
          <span
            style={{
              fontSize: "0.75rem",
              background: "rgba(6, 182, 212, 0.15)",
              color: "var(--cyan)",
              borderRadius: "9999px",
              padding: "0.1rem 0.45rem",
              fontWeight: 700,
            }}
          >
            {totalCount
              ? totalCount.toLocaleString()
              : metrics.total.toLocaleString()}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveMainTab("experiments")}
          style={{
            background:
              activeMainTab === "experiments"
                ? "var(--surface-active, rgba(255,255,255,0.08))"
                : "transparent",
            color:
              activeMainTab === "experiments"
                ? "var(--text-primary)"
                : "var(--text-muted)",
            border:
              activeMainTab === "experiments"
                ? "1px solid var(--border-strong, rgba(255,255,255,0.15))"
                : "1px solid transparent",
            borderRadius: "9999px",
            padding: "0.4rem 1rem",
            fontSize: "0.85rem",
            fontWeight: 600,
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: "0.45rem",
            transition: "all 0.15s ease",
          }}
        >
          <span style={{ fontSize: "14px" }}>🧪</span>
          <span>&quot;Try This Repo&quot; Experiment Tracker</span>
          <span
            style={{
              fontSize: "0.75rem",
              background: "rgba(245, 158, 11, 0.15)",
              color: "var(--amber)",
              borderRadius: "9999px",
              padding: "0.1rem 0.45rem",
              fontWeight: 700,
            }}
          >
            {experiments.length}
          </span>
        </button>
      </div>

      {activeMainTab === "radar" && (
        <>
          {/* 2. Top Metrics Overview Banner */}
          <div className="kpi-grid">
            <KpiTile
              label="Indexed Discoveries"
              value={
                kpiUnknown
                  ? "—"
                  : totalCount
                    ? totalCount.toLocaleString()
                    : metrics.total.toLocaleString()
              }
              note={
                isOfflineError
                  ? "Unavailable"
                  : totalCount
                    ? `Top ${metrics.total} active in view · Live radar`
                    : "Indexed in workspace feed"
              }
              accent="cyan"
              loading={showInitialSkeleton}
            />
            <KpiTile
              label="Breakthroughs (≥90)"
              value={kpiUnknown ? "—" : metrics.breakthroughs}
              note={
                isOfflineError
                  ? "Unavailable"
                  : `${metrics.highImpact} high impact (≥80)`
              }
              accent="violet"
              loading={showInitialSkeleton}
            />
            <KpiTile
              label="Indexed Domains"
              value={kpiUnknown ? "—" : Math.max(0, categories.length - 1)}
              note={
                isOfflineError
                  ? "Unavailable"
                  : `${Math.max(0, sources.length - 1)} active sources`
              }
              accent="indigo"
              loading={showInitialSkeleton}
            />
            <KpiTile
              label="Average Score"
              value={
                kpiUnknown || metrics.avgScore == null
                  ? "—"
                  : `${metrics.avgScore}/100`
              }
              note={
                isOfflineError
                  ? "Unavailable"
                  : metrics.total >= 50
                    ? `Across latest ${metrics.total} loaded`
                    : "Across scored discoveries"
              }
              accent="magenta"
              loading={showInitialSkeleton}
            />
          </div>

          {/* Trending Repositories Quick-Access Callout */}
          <Card variant="glass" className="disc-trending-callout">
            <div className="disc-trending-callout__info">
              <div className="disc-trending-callout__icon" aria-hidden="true">
                <FlameIcon size={20} color="var(--warning-text)" />
              </div>
              <div className="disc-trending-callout__copy">
                <div className="disc-trending-callout__title">
                  <span>Curated Trending Developer Repositories</span>
                  <Pill tone="warning">STAR VELOCITY</Pill>
                </div>
                <p className="disc-trending-callout__desc">
                  Looking for curated high-growth repositories with live star
                  counts and velocity? Explore the Trending Matrix or filter
                  this discovery feed to GitHub repositories.
                </p>
              </div>
            </div>

            <div className="disc-trending-callout__actions">
              <Button
                variant={filterSource === "github" ? "primary" : "secondary"}
                size="sm"
                pill
                onClick={() =>
                  setFilterSource(filterSource === "github" ? "all" : "github")
                }
              >
                <GithubIcon size={14} />
                <span>
                  {filterSource === "github"
                    ? "✓ Showing Repos"
                    : `Filter to Repos (${sourceStats["github"] || 0})`}
                </span>
              </Button>

              {onNavigateToTrending && (
                <Button
                  variant="warning"
                  size="sm"
                  pill
                  onClick={() => onNavigateToTrending("repos")}
                >
                  <span>Explore Trending Repositories &amp; Velocity →</span>
                </Button>
              )}
            </div>
          </Card>

          {/* 3. Interactive Filter Bar */}
          <Card variant="glass" className="disc-filter-bar">
            <div className="disc-filter-bar__row">
              <div className="disc-search-box">
                <SearchIcon
                  size={14}
                  color="var(--text-faint)"
                  aria-hidden="true"
                />
                <label htmlFor="disc-search-input" className="sr-only">
                  Search discoveries
                </label>
                <input
                  id="disc-search-input"
                  type="text"
                  className="disc-search-input"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search discoveries by title, topic, or source…"
                />
                {search && (
                  <button
                    type="button"
                    className="disc-search-clear"
                    aria-label="Clear discovery search"
                    onClick={() => setSearch("")}
                  >
                    <XIcon size={13} />
                  </button>
                )}
              </div>

              <div className="disc-select-group">
                <label className="disc-select-field">
                  <span className="disc-select-field__label">Category</span>
                  <select
                    aria-label="Filter by category"
                    className="ui-select ui-select--compact disc-select"
                    value={filterCategory}
                    onChange={(e) => {
                      setFilterCategory(e.target.value);
                      onSelectCategory?.(e.target.value);
                    }}
                  >
                    <option value="all">All Categories ({allItems.length})</option>
                    {categories
                      .filter((c) => c !== "all")
                      .map((c) => (
                        <option key={c} value={c}>
                          {formatCategoryLabel(c)} ({categoryStats[c] || 0})
                        </option>
                      ))}
                  </select>
                </label>

                <label className="disc-select-field">
                  <span className="disc-select-field__label">Tech Stack</span>
                  <select
                    aria-label="Filter by tech stack or framework"
                    className="ui-select ui-select--compact disc-select"
                    value={techFilter}
                    onChange={(e) => setTechFilter(e.target.value)}
                  >
                    <option value="all">All Tech Stacks</option>
                    <option value="react_native">📱 React Native / Expo</option>
                    <option value="qa_testing">🧪 QA & Testing (Playwright, Jest, Vitest)</option>
                    <option value="php">🐘 PHP / Laravel / Symfony</option>
                    <option value="typescript">⚡ TypeScript</option>
                    <option value="javascript">🟡 JavaScript</option>
                    <option value="python">🐍 Python / FastAPI</option>
                    <option value="ui_ux">🎨 UI / UX & Design Systems</option>
                    <option value="web_apps">🌐 Web Apps & SaaS</option>
                    <option value="mcp">🔌 MCP Protocol</option>
                    <option value="ai_agents">🤖 AI Agents</option>
                  </select>
                </label>

                <label className="disc-select-field">
                  <span className="disc-select-field__label">Source</span>
                  <select
                    aria-label="Filter by source"
                    className="ui-select ui-select--compact disc-select"
                    value={filterSource}
                    onChange={(e) => setFilterSource(e.target.value)}
                  >
                    <option value="all">All Sources ({allItems.length})</option>
                    {sources
                      .filter((s) => s !== "all")
                      .map((s) => (
                        <option key={s} value={s}>
                          {s.toUpperCase()} ({sourceStats[s] || 0})
                        </option>
                      ))}
                  </select>
                </label>

                <label className="disc-select-field">
                  <span className="disc-select-field__label">Quality</span>
                  <select
                    aria-label="Filter by score tier"
                    className="ui-select ui-select--compact disc-select"
                    value={scoreTier}
                    onChange={(e) => setScoreTier(e.target.value)}
                  >
                    <option value="all">All Scores</option>
                    <option value="breakthrough">Breakthrough (≥90)</option>
                    <option value="high">High Impact (≥80)</option>
                    <option value="emerging">Emerging (&lt;80)</option>
                  </select>
                </label>

                <label className="disc-select-field">
                  <span className="disc-select-field__label">Sort</span>
                  <select
                    aria-label="Sort discoveries"
                    className="ui-select ui-select--compact disc-select"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                  >
                    <option value="score_desc">Highest Score</option>
                    <option value="score_asc">Lowest Score</option>
                    <option value="newest">Newest Discovered</option>
                    <option value="title">Title (A - Z)</option>
                  </select>
                </label>

                <select
                  aria-label="Discoveries per page"
                  className="ui-select ui-select--compact disc-select"
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                >
                  <option value={12}>12 / page</option>
                  <option value={24}>24 / page</option>
                  <option value={48}>48 / page</option>
                </select>

                <label className="disc-select-field">
                  <span className="disc-select-field__label">Radar Limit</span>
                  <select
                    aria-label="Radar scan fetch limit"
                    className="ui-select ui-select--compact disc-select"
                    value={radarLimit}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setRadarLimit(val);
                      onFetchDiscoveries?.(val);
                    }}
                  >
                    <option value={50}>Top 50</option>
                    <option value={100}>Top 100</option>
                    <option value={250}>Top 250</option>
                    <option value={500}>Top 500</option>
                    <option value={0}>All Repos (Unlimited)</option>
                  </select>
                </label>

                {hasActiveFilters && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleResetFilters}
                    className="disc-clear-filters-btn"
                    title="Reset all search, category, tech stack, and quality filters"
                  >
                    <XIcon size={12} />
                    <span>Clear Filters</span>
                  </Button>
                )}
              </div>
            </div>

            {/* Active Filters Bar */}
            {hasActiveFilters && (
              <div className="disc-active-filters-bar" aria-label="Active filters summary">
                <span className="disc-active-filters-bar__label">Filtered by:</span>
                <div className="disc-active-filters-bar__chips">
                  {filterCategory !== "all" && (
                    <span className="disc-active-chip">
                      <span>Category: {formatCategoryLabel(filterCategory)}</span>
                      <button
                        type="button"
                        onClick={() => setFilterCategory("all")}
                        aria-label="Remove category filter"
                      >
                        ✕
                      </button>
                    </span>
                  )}
                  {techFilter !== "all" && (
                    <span className="disc-active-chip">
                      <span>Tech: {techFilter.replace(/_/g, " ").toUpperCase()}</span>
                      <button
                        type="button"
                        onClick={() => setTechFilter("all")}
                        aria-label="Remove tech stack filter"
                      >
                        ✕
                      </button>
                    </span>
                  )}
                  {filterSource !== "all" && (
                    <span className="disc-active-chip">
                      <span>Source: {filterSource.toUpperCase()}</span>
                      <button
                        type="button"
                        onClick={() => setFilterSource("all")}
                        aria-label="Remove source filter"
                      >
                        ✕
                      </button>
                    </span>
                  )}
                  {scoreTier !== "all" && (
                    <span className="disc-active-chip">
                      <span>Score: {scoreTier}</span>
                      <button
                        type="button"
                        onClick={() => setScoreTier("all")}
                        aria-label="Remove score tier filter"
                      >
                        ✕
                      </button>
                    </span>
                  )}
                  {filterNewOnly && (
                    <span className="disc-active-chip" style={{ background: "rgba(245, 158, 11, 0.15)", borderColor: "rgba(245, 158, 11, 0.4)", color: "#fbbf24" }}>
                      <span>🔥 Newly Discovered</span>
                      <button
                        type="button"
                        onClick={() => setFilterNewOnly(false)}
                        aria-label="Remove newly discovered filter"
                        style={{ color: "#fbbf24" }}
                      >
                        ✕
                      </button>
                    </span>
                  )}
                  {search.trim() && (
                    <span className="disc-active-chip">
                      <span>Search: "{search}"</span>
                      <button
                        type="button"
                        onClick={() => setSearch("")}
                        aria-label="Remove search filter"
                      >
                        ✕
                      </button>
                    </span>
                  )}
                  <button
                    type="button"
                    className="disc-active-filters-clear-all"
                    onClick={handleResetFilters}
                  >
                    Reset All
                  </button>
                </div>
              </div>
            )}

            {/* Category Quick-Pills Carousel */}
            <div
              className="disc-category-row"
              role="group"
              aria-label="Category filter pills"
            >
              <span className="disc-category-row__label">Categories:</span>
              {newDiscoveriesCount > 0 && (
                <button
                  type="button"
                  className={`disc-filter-pill-new ${filterNewOnly ? "is-active" : ""}`}
                  onClick={() => {
                    setFilterNewOnly(!filterNewOnly);
                    setCurrentPage(1);
                  }}
                  title="Filter to freshly discovered items (past 48 hours)"
                >
                  <span className="disc-badge-pulse" />
                  <span>🔥 Newly Discovered ({newDiscoveriesCount})</span>
                </button>
              )}
              {categories.map((cat) => {
                const isSelected = filterCategory === cat;
                const count =
                  cat === "all" ? allItems.length : categoryStats[cat] || 0;
                return (
                  <button
                    key={cat}
                    type="button"
                    className={`disc-cat-pill ${isSelected ? "is-active" : ""}`.trim()}
                    aria-pressed={isSelected}
                    onClick={() => {
                      setFilterCategory(cat);
                      onSelectCategory?.(cat);
                    }}
                  >
                    <span>
                      {cat === "all"
                        ? "All Categories"
                        : formatCategoryLabel(cat)}
                    </span>
                    <span className="disc-cat-pill__count">{count}</span>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* 4. Results Count & Active Status */}
          <div className="disc-results-meta">
            <span>
              Showing <strong>{paginatedItems.length}</strong> of{" "}
              <strong>{filteredAndSorted.length}</strong> discoveries
              {hasActiveFilters && " (Filtered)"}
            </span>
            {totalPages > 1 && (
              <span>
                Page <strong>{currentPage}</strong> of{" "}
                <strong>{totalPages}</strong>
              </span>
            )}
          </div>

          {/* 5. Main Content: Error / Loading / Empty / Grid / List */}
          {isOfflineError ? (
            <ErrorState
              title="Could not load Discoveries"
              message={offlineErrorObj}
              onRetry={onRetry}
            />
          ) : showInitialSkeleton ? (
            <div
              className="disc-grid"
              aria-busy="true"
              aria-label="Loading discoveries"
            >
              <Skeleton variant="card" lines={4} />
              <Skeleton variant="card" lines={4} />
              <Skeleton variant="card" lines={4} />
            </div>
          ) : filteredAndSorted.length === 0 ? (
            hasActiveFilters ? (
              <EmptyState
                icon={<SearchIcon size={24} />}
                title="No discoveries match your current filter criteria"
                description="Try broadening your search term, clearing category filters, or resetting the quality score filter."
                action={
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleResetFilters}
                  >
                    Reset All Filters
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={<SparklesIcon size={24} />}
                title="No discoveries indexed yet"
                description="Start the autonomous scheduler or trigger a scan to populate GitHub and open-source discoveries."
              />
            )
          ) : viewMode === "grid" ? (
            /* GRID VIEW */
            <div className="disc-grid">
              {paginatedItems.map((item) => {
                const score = item.overall_score;
                const isBreakthrough = score >= 90;
                const isHigh = score >= 80;
                const isNew = isDiscoveryNew(item.first_seen_at);
                const isToday = isDiscoveryToday(item.first_seen_at);
                const timeAgo = formatRelativeTime(item.first_seen_at);

                let ownerPart = null;
                let namePart = item.title;
                if (item.isRepo && item.title && item.title.includes("/")) {
                  const parts = item.title.split("/");
                  ownerPart = parts[0] + "/";
                  namePart = parts.slice(1).join("/");
                }

                return (
                  <Card
                    key={item.id}
                    variant="glass"
                    className={`disc-card ${isBreakthrough ? "is-breakthrough" : ""} ${isToday ? "disc-card--today disc-card--new" : isNew ? "disc-card--new" : ""}`.trim()}
                    onClick={() => setSelectedItem(item)}
                  >
                    <div className="disc-card__top">
                      <div className="disc-card__badges">
                        <div className="disc-card__badge-left">
                          <button
                            type="button"
                            className="disc-badge-clickable"
                            title={`Filter by category: ${formatCategoryLabel(item.category)}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setFilterCategory(item.category);
                            }}
                          >
                            <Pill tone="violet">
                              {formatCategoryLabel(item.category)}
                            </Pill>
                          </button>
                          <Pill tone={item.source === "rss" ? "amber" : "neutral"}>
                            {getSourceIcon(item.source)}
                            <span>{item.source}</span>
                          </Pill>

                          {/* Newly Discovered Indicators */}
                          {isToday ? (
                            <span className="disc-badge-new disc-badge-new--today" title="Discovered today (last 24 hours)">
                              <span className="disc-badge-pulse" />
                              <span>NEW TODAY</span>
                            </span>
                          ) : isNew ? (
                            <span className="disc-badge-new" title="Discovered recently (last 48 hours)">
                              <span className="disc-badge-pulse" />
                              <span>NEW</span>
                            </span>
                          ) : null}

                          {timeAgo && (
                            <span className="disc-time-ago" title={`Discovered: ${item.first_seen_at || ""}`}>
                              <ClockIcon size={11} />
                              <span>{timeAgo}</span>
                            </span>
                          )}
                        </div>

                        <Pill
                          tone={
                            isBreakthrough
                              ? "success"
                              : isHigh
                                ? "cyan"
                                : "warning"
                          }
                        >
                          {score == null ? "Unscored" : `${score}/100`}
                        </Pill>
                      </div>

                      <button
                        type="button"
                        className="disc-card__title-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedItem(item);
                        }}
                      >
                        {ownerPart ? (
                          <>
                            <span className="disc-card__title-owner">{ownerPart}</span>
                            <span className="disc-card__title-name">{namePart}</span>
                          </>
                        ) : (
                          namePart
                        )}
                      </button>

                      {/* Tech / Framework Tags on the Card */}
                      {(() => {
                        const tags = getTechnologyTags(item);
                        return tags.length > 0 ? (
                          <div
                            className="disc-card__tech-tags"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {tags.map((t) => (
                              <button
                                key={t.label}
                                type="button"
                                className="disc-tech-pill-btn"
                                title={`Filter by ${t.label}`}
                                onClick={() => setTechFilter(t.techKey)}
                              >
                                <Pill tone={t.tone} size="sm">
                                  {t.label}
                                </Pill>
                              </button>
                            ))}
                          </div>
                        ) : null;
                      })()}

                      {item.isRepo && (
                        <div className="disc-repo-strip">
                          <span className="disc-repo-strip__tag">
                            <GithubIcon size={12} color="var(--text)" />
                            <span>Repo</span>
                          </span>
                          {item.stars != null && (
                            <span className="disc-repo-strip__stars">
                              <StarIcon size={11} color="var(--warning-text)" />
                              <span>
                                {typeof item.stars === "number"
                                  ? item.stars.toLocaleString()
                                  : item.stars}{" "}
                                stars
                              </span>
                            </span>
                          )}
                          {item.forks != null && (
                            <span>
                              {typeof item.forks === "number"
                                ? item.forks.toLocaleString()
                                : item.forks}{" "}
                              forks
                            </span>
                          )}
                          {item.language && (
                            <Pill tone="cyan">{item.language}</Pill>
                          )}
                        </div>
                      )}

                      <p className="disc-card__desc">{item.description}</p>
                    </div>

                    <div className="disc-card__footer">
                      <div className="disc-card__footer-left">
                        {item.feedbackEnabled && (
                          <FeedbackButtons
                            value={item.feedback_vote}
                            disabled={feedbackBusyId === item.id}
                            compact
                            onVote={(vote) => handleFeedback(item, vote)}
                          />
                        )}
                        {item.url && (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="disc-ext-link-btn"
                            title="Open external project link"
                          >
                            <span>Visit</span>
                            <ExternalLinkIcon size={11} />
                          </a>
                        )}
                      </div>

                      <div className="disc-card__footer-right">
                        {item.isRepo && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={(e) => handleDeepInvestigation(item, e)}
                            title="Run Deep Repo Investigation & Technical Dossier"
                          >
                            <SparklesIcon size={12} color="var(--cyan)" />
                            <span>Investigate</span>
                          </Button>
                        )}
                        {item.isRepo && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => handleAddToExperiments(item, e)}
                            loading={addingExperimentId === item.id}
                            title="Add to 'Try This Repo' Experiment Pipeline"
                          >
                            <span style={{ fontSize: "12px" }}>🧪</span>
                            <span>Experiment</span>
                          </Button>
                        )}
                        {isMcpItem(item) && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={(e) => handleConnectMcp(item, e)}
                            loading={connectingMcpId === item.id}
                            title="Connect this repository as an active MCP server runtime"
                          >
                            <BoltIcon size={12} color="var(--amber)" />
                            <span>Connect MCP</span>
                          </Button>
                        )}

                        {/* Symmetrical, compact icon buttons for secondary actions */}
                        <div className="disc-card__icon-actions">
                          {onNavigateToBrainstorm && (
                            <button
                              type="button"
                              className="disc-icon-action-btn"
                              onClick={(e) => handleTriggerBrainstorm(item, e)}
                              title="Open in Brainstorming Chat"
                            >
                              <BrainIcon size={13} color="var(--violet-soft)" />
                            </button>
                          )}
                          <button
                            type="button"
                            className="disc-icon-action-btn"
                            onClick={(e) => handleCopyCitation(item, e)}
                            title={copiedId === item.id ? "Copied citation!" : "Copy discovery citation"}
                          >
                            {copiedId === item.id ? (
                              <CheckCircleIcon size={13} color="var(--success-text)" />
                            ) : (
                              <CopyIcon size={13} />
                            )}
                          </button>
                          {onDeleteDiscovery && (
                            <button
                              type="button"
                              className="disc-icon-action-btn disc-icon-action-btn--danger"
                              onClick={(e) => handleDeleteItem(item, e)}
                              title="Delete this discovery"
                              disabled={isDeletingId === item.id}
                            >
                              <TrashIcon size={13} color="var(--danger-text, #ef4444)" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          ) : (
            /* LIST / TABLE VIEW */
            <Card variant="glass" className="disc-table-card">
              <div className="disc-table-scroll">
                <table className="disc-table" aria-label="Discoveries list">
                  <thead>
                    <tr>
                      <th>Score</th>
                      <th>Title &amp; Insight</th>
                      <th>Category</th>
                      <th>Source</th>
                      <th className="is-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedItems.map((item) => {
                      const isBreakthrough = item.overall_score >= 90;
                      return (
                        <tr key={item.id} onClick={() => setSelectedItem(item)}>
                          <td className="disc-table__score-cell">
                            <Pill tone={isBreakthrough ? "success" : "cyan"}>
                              {item.overall_score == null
                                ? "Unscored"
                                : `${item.overall_score}/100`}
                            </Pill>
                          </td>
                          <td className="disc-table__title-cell">
                            <button
                              type="button"
                              className="disc-table__row-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedItem(item);
                              }}
                            >
                              <span>{item.title}</span>
                              {isDiscoveryToday(item.first_seen_at) ? (
                                <span className="disc-badge-new disc-badge-new--today" style={{ fontSize: 9, padding: "1px 5px" }}>NEW TODAY</span>
                              ) : isDiscoveryNew(item.first_seen_at) ? (
                                <span className="disc-badge-new" style={{ fontSize: 9, padding: "1px 5px" }}>NEW</span>
                              ) : null}
                              {item.isRepo && (
                                <Pill tone="neutral">
                                  <GithubIcon size={10} />
                                  <span>Repo</span>
                                  {item.stars != null && (
                                    <span className="disc-table__stars">
                                      ★{" "}
                                      {typeof item.stars === "number"
                                        ? item.stars.toLocaleString()
                                        : item.stars}
                                    </span>
                                  )}
                                </Pill>
                              )}
                              {(() => {
                                const tags = getTechnologyTags(item);
                                return tags.length > 0 ? (
                                  <span className="disc-table__tech-tags">
                                    {tags.map((t) => (
                                      <Pill key={t.label} tone={t.tone} size="sm">
                                        {t.label}
                                      </Pill>
                                    ))}
                                  </span>
                                ) : null;
                              })()}
                            </button>
                            <div className="disc-table__desc">
                              {item.description}
                            </div>
                          </td>
                          <td className="disc-table__nowrap">
                            <button
                              type="button"
                              className="disc-badge-clickable"
                              title={`Filter by ${formatCategoryLabel(item.category)}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setFilterCategory(item.category);
                              }}
                            >
                              <Pill tone="violet">
                                {formatCategoryLabel(item.category)}
                              </Pill>
                            </button>
                          </td>
                          <td className="disc-table__nowrap">
                            <span className="disc-table__source">
                              {getSourceIcon(item.source)}
                              <span>{item.source}</span>
                            </span>
                          </td>
                          <td className="disc-table__nowrap is-right">
                            <div className="disc-table__actions">
                              {item.feedbackEnabled && (
                                <FeedbackButtons
                                  value={item.feedback_vote}
                                  disabled={feedbackBusyId === item.id}
                                  compact
                                  onVote={(vote) => handleFeedback(item, vote)}
                                />
                              )}
                              {item.isRepo && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={(e) =>
                                    handleDeepInvestigation(item, e)
                                  }
                                  title="Deep Repo Dossier"
                                >
                                  <SparklesIcon size={12} color="var(--cyan)" />
                                  <span>Dossier</span>
                                </Button>
                              )}
                              {item.isRepo && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={(e) =>
                                    handleAddToExperiments(item, e)
                                  }
                                  loading={addingExperimentId === item.id}
                                  title="Add to Experiment Pipeline"
                                >
                                  <span style={{ fontSize: "12px" }}>🧪</span>
                                  <span>Try</span>
                                </Button>
                              )}
                              {isMcpItem(item) && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={(e) => handleConnectMcp(item, e)}
                                  loading={connectingMcpId === item.id}
                                  title="Connect this repo as active MCP server"
                                >
                                  <BoltIcon size={12} color="var(--amber)" />
                                  <span>MCP</span>
                                </Button>
                              )}
                              {onNavigateToBrainstorm && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={(e) =>
                                    handleTriggerBrainstorm(item, e)
                                  }
                                >
                                  Brainstorm
                                </Button>
                              )}
                              {onDeleteDiscovery && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={(e) => handleDeleteItem(item, e)}
                                  title="Delete discovery"
                                  disabled={isDeletingId === item.id}
                                >
                                  <TrashIcon size={12} color="var(--danger-text, #ef4444)" />
                                </Button>
                              )}
                              {item.url && (
                                <a
                                  href={item.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="disc-ext-link"
                                >
                                  <span>Link</span>
                                  <ExternalLinkIcon size={11} />
                                </a>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* 6. Pagination Footer */}
          {totalPages > 1 && (
            <div className="disc-pagination">
              <Button
                variant="secondary"
                size="sm"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              >
                ← Previous
              </Button>

              <div className="disc-pagination__pages">
                {Array.from({ length: Math.min(5, totalPages) }, (_, idx) => {
                  let pageNum = idx + 1;
                  if (totalPages > 5 && currentPage > 3) {
                    pageNum = currentPage - 2 + idx;
                    if (pageNum > totalPages) pageNum = totalPages - (4 - idx);
                  }
                  const isActive = currentPage === pageNum;
                  return (
                    <button
                      key={pageNum}
                      type="button"
                      className={`disc-page-num ${isActive ? "is-active" : ""}`.trim()}
                      aria-label={`Page ${pageNum}`}
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => setCurrentPage(pageNum)}
                    >
                      {pageNum}
                    </button>
                  );
                })}
              </div>

              <Button
                variant="secondary"
                size="sm"
                disabled={currentPage >= totalPages}
                onClick={() =>
                  setCurrentPage((p) => Math.min(totalPages, p + 1))
                }
              >
                Next →
              </Button>
            </div>
          )}
        </>
      )}

      {/* 8. Actionable "Try This Repo" Experiment Pipeline (Odysseus Inspired) */}
      {activeMainTab === "experiments" && (
        <div
          style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}
        >
          {/* Banner */}
          <Card variant="glass" style={{ padding: "1rem 1.25rem" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                flexWrap: "wrap",
                gap: "1rem",
              }}
            >
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem",
                    marginBottom: "0.25rem",
                  }}
                >
                  <span style={{ fontSize: "1.2rem" }}>🧪</span>
                  <h2
                    style={{ margin: 0, fontSize: "1.15rem", fontWeight: 700 }}
                  >
                    &quot;Try This Repo&quot; Experiment Tracker
                  </h2>
                  <Pill tone="amber">Hands-On Testing Pipeline</Pill>
                </div>
                <p
                  style={{
                    margin: 0,
                    fontSize: "0.85rem",
                    color: "var(--text-muted)",
                  }}
                >
                  Move open-source repositories through a disciplined 5-stage
                  evaluation workflow: clone &rarr; demo validation &rarr;
                  dependency audit &rarr; performance benchmarking &rarr; stack
                  adoption.
                </p>
              </div>

              <Button
                variant="secondary"
                size="sm"
                pill
                onClick={loadExperiments}
                loading={experimentsLoading}
              >
                <span>Refresh Pipeline</span>
              </Button>
            </div>
          </Card>

          {experiments.length === 0 ? (
            <EmptyState
              icon={<BlueprintIcon size={24} />}
              title="No repositories in experiment pipeline yet"
              description="Browse the Autonomous Radar Discoveries and click '🧪 Experiment' or 'Try' on any repository to queue it for hands-on evaluation."
              action={
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setActiveMainTab("radar")}
                >
                  Browse Radar Discoveries
                </Button>
              }
            />
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
                gap: "1rem",
                alignItems: "flex-start",
              }}
            >
              {[
                {
                  id: "backlog",
                  title: "📋 Backlog / Queued",
                  tone: "neutral",
                },
                { id: "cloned", title: "💻 Cloned & Local", tone: "cyan" },
                { id: "benchmarking", title: "⚡ Benchmarking", tone: "amber" },
                {
                  id: "adopted",
                  title: "🚀 Adopted into Stack",
                  tone: "emerald",
                },
                { id: "archived", title: "📦 Archived", tone: "neutral" },
              ].map((col) => {
                const colItems = experiments.filter(
                  (e) => (e.stage || "backlog").toLowerCase() === col.id,
                );
                return (
                  <div
                    key={col.id}
                    style={{
                      background: "rgba(255, 255, 255, 0.02)",
                      border: "1px solid var(--border-subtle)",
                      borderRadius: "10px",
                      padding: "0.85rem",
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.75rem",
                      minHeight: "350px",
                    }}
                  >
                    {/* Column Header */}
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        paddingBottom: "0.5rem",
                        borderBottom: "1px solid var(--border-subtle)",
                      }}
                    >
                      <span style={{ fontSize: "0.85rem", fontWeight: 700 }}>
                        {col.title}
                      </span>
                      <Pill tone={col.tone}>{colItems.length}</Pill>
                    </div>

                    {/* Column Cards */}
                    {colItems.length === 0 ? (
                      <div
                        style={{
                          textAlign: "center",
                          padding: "2rem 0",
                          color: "var(--text-faint)",
                          fontSize: "0.8rem",
                          fontStyle: "italic",
                        }}
                      >
                        No repos in this stage
                      </div>
                    ) : (
                      colItems.map((exp) => {
                        const cl = exp.checklist || {};
                        const steps = [
                          { key: "cloned", label: "Clone repo & setup env" },
                          {
                            key: "demo_running",
                            label: "Run demo & test suite",
                          },
                          {
                            key: "dependencies_audited",
                            label: "Audit dependencies & license",
                          },
                          {
                            key: "benchmarked",
                            label: "Benchmark latency & tok/s",
                          },
                          {
                            key: "integrated_or_archived",
                            label: "Adoption decision",
                          },
                        ];
                        const doneCount = steps.filter((s) => cl[s.key]).length;
                        const progressPct = Math.round(
                          (doneCount / steps.length) * 100,
                        );

                        return (
                          <Card
                            key={exp.id}
                            variant="glass"
                            style={{
                              padding: "0.85rem",
                              display: "flex",
                              flexDirection: "column",
                              gap: "0.6rem",
                              border: "1px solid var(--border-subtle)",
                            }}
                          >
                            {/* Title & Language */}
                            <div>
                              <div
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "flex-start",
                                  gap: "0.5rem",
                                }}
                              >
                                <a
                                  href={exp.repo_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  style={{
                                    fontSize: "0.9rem",
                                    fontWeight: 700,
                                    color: "var(--cyan)",
                                    textDecoration: "none",
                                    wordBreak: "break-all",
                                  }}
                                >
                                  {exp.repo_name}
                                </a>
                                <Pill tone="neutral">
                                  {exp.primary_language || "Code"}
                                </Pill>
                              </div>
                              {exp.description && (
                                <p
                                  style={{
                                    margin: "0.3rem 0 0",
                                    fontSize: "0.78rem",
                                    color: "var(--text-muted)",
                                    lineHeight: 1.4,
                                  }}
                                >
                                  {exp.description.slice(0, 100)}...
                                </p>
                              )}
                            </div>

                            {/* Stage Selector */}
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "0.4rem",
                              }}
                            >
                              <span
                                style={{
                                  fontSize: "0.72rem",
                                  color: "var(--text-subtle)",
                                  fontWeight: 600,
                                }}
                              >
                                Stage:
                              </span>
                              <select
                                className="ui-input"
                                value={exp.stage}
                                onChange={(e) =>
                                  handleUpdateExperimentStage(
                                    exp.id,
                                    e.target.value,
                                  )
                                }
                                style={{
                                  padding: "0.2rem 0.4rem",
                                  fontSize: "0.75rem",
                                  borderRadius: "4px",
                                }}
                              >
                                <option value="backlog">
                                  Backlog / Queued
                                </option>
                                <option value="cloned">Cloned & Local</option>
                                <option value="benchmarking">
                                  Benchmarking
                                </option>
                                <option value="adopted">
                                  Adopted into Stack
                                </option>
                                <option value="archived">Archived</option>
                              </select>
                            </div>

                            {/* Progress Bar */}
                            <div>
                              <div
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  fontSize: "0.72rem",
                                  color: "var(--text-subtle)",
                                  marginBottom: "0.2rem",
                                }}
                              >
                                <span>Checklist Progress</span>
                                <span>
                                  {doneCount} / {steps.length} ({progressPct}%)
                                </span>
                              </div>
                              <div
                                style={{
                                  background: "rgba(255,255,255,0.08)",
                                  height: "4px",
                                  borderRadius: "9999px",
                                  overflow: "hidden",
                                }}
                              >
                                <div
                                  style={{
                                    background:
                                      progressPct === 100
                                        ? "var(--emerald)"
                                        : "var(--cyan)",
                                    height: "100%",
                                    width: `${progressPct}%`,
                                    transition: "width 0.2s ease",
                                  }}
                                />
                              </div>
                            </div>

                            {/* Interactive Checklist */}
                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: "0.3rem",
                                background: "rgba(0,0,0,0.2)",
                                padding: "0.5rem",
                                borderRadius: "6px",
                              }}
                            >
                              {steps.map((st) => (
                                <label
                                  key={st.key}
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "0.4rem",
                                    fontSize: "0.75rem",
                                    color: cl[st.key]
                                      ? "var(--text-primary)"
                                      : "var(--text-muted)",
                                    textDecoration: cl[st.key]
                                      ? "line-through"
                                      : "none",
                                    cursor: "pointer",
                                  }}
                                >
                                  <input
                                    type="checkbox"
                                    checked={!!cl[st.key]}
                                    onChange={(e) =>
                                      handleUpdateExperimentChecklist(
                                        exp.id,
                                        st.key,
                                        e.target.checked,
                                      )
                                    }
                                    style={{ cursor: "pointer" }}
                                  />
                                  <span>{st.label}</span>
                                </label>
                              ))}
                            </div>

                            {/* Footer Actions */}
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                marginTop: "0.25rem",
                              }}
                            >
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={async () => {
                                  try {
                                    await createProductBlueprint({
                                      name: `${exp.repo_name} MVP`,
                                      tagline:
                                        exp.description ||
                                        `Platform MVP derived from ${exp.repo_name}`,
                                      architecture_summary: `Derived from hands-on experimentation with ${exp.repo_name} (${exp.repo_url}).`,
                                      tech_stack: {
                                        primary: exp.primary_language,
                                        base: exp.repo_name,
                                      },
                                      mvp_roadmap: [
                                        "Phase 1: Environment and container setup",
                                        "Phase 2: Core service integration",
                                        "Phase 3: Automated tests and telemetry",
                                        "Phase 4: Production deployment",
                                      ],
                                    });
                                    toast.success(
                                      `Promoted "${exp.repo_name}" to Product Blueprint!`,
                                      {
                                        title: "Blueprint Created",
                                      },
                                    );
                                  } catch (err) {
                                    toast.error(
                                      err.message || "Failed to promote",
                                      { title: "Error" },
                                    );
                                  }
                                }}
                                title="Promote experiment into Product Lab Blueprint"
                              >
                                <BlueprintIcon size={12} />
                                <span style={{ fontSize: "0.75rem" }}>
                                  Blueprint
                                </span>
                              </Button>

                              <Button
                                variant="danger"
                                size="sm"
                                onClick={() => handleDeleteExperiment(exp.id)}
                                title="Delete from experiment pipeline"
                              >
                                <TrashIcon size={12} />
                              </Button>
                            </div>
                          </Card>
                        );
                      })
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 7. Detailed Discovery Modal */}
      {selectedItem && (
        <div
          className="lab-modal-backdrop"
          onClick={() => setSelectedItem(null)}
        >
          <div
            className="lab-modal disc-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="disc-detail-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="disc-modal__top">
              <div className="disc-modal__badges">
                <Pill tone="violet">
                  {formatCategoryLabel(selectedItem.category)}
                </Pill>
                <Pill tone="neutral">
                  {getSourceIcon(selectedItem.source)}
                  <span>
                    {selectedItem.sourceDisplay || selectedItem.source}
                  </span>
                </Pill>
                <Pill
                  tone={selectedItem.overall_score >= 90 ? "success" : "cyan"}
                >
                  Relevance:{" "}
                  {selectedItem.overall_score == null
                    ? "Unscored"
                    : `${selectedItem.overall_score}/100`}
                </Pill>
                {(() => {
                  const tags = getTechnologyTags(selectedItem);
                  return tags.map((t) => (
                    <Pill key={t.label} tone={t.tone}>
                      {t.label}
                    </Pill>
                  ));
                })()}
              </div>

              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedItem(null)}
                aria-label="Close discovery details"
              >
                <XIcon size={16} />
              </Button>
            </div>

            <h2 id="disc-detail-modal-title" className="disc-modal__title">
              {selectedItem.title}
            </h2>

            <div className="disc-modal__summary">
              {selectedItem.description}
            </div>

            <div className="disc-modal__meta-grid">
              <div className="disc-modal__meta-box">
                <div className="disc-modal__meta-label">Priority</div>
                <div className="disc-modal__meta-val is-capitalize">
                  {selectedItem.recommendation_level || "Standard"}
                </div>
              </div>

              <div className="disc-modal__meta-box">
                <div className="disc-modal__meta-label">Source System</div>
                <div className="disc-modal__meta-val is-cyan is-capitalize">
                  {selectedItem.source}
                </div>
              </div>

              <div className="disc-modal__meta-box">
                <div className="disc-modal__meta-label">Discovered Date</div>
                <div className="disc-modal__meta-val">
                  {formatUtcDate(
                    selectedItem.first_seen_at,
                    "Date unavailable",
                  )}
                </div>
              </div>
            </div>

            {selectedItem.isRepo && (
              <div className="disc-modal__repo-box">
                <div className="disc-modal__repo-title">
                  <GithubIcon size={14} />
                  <span>GitHub Repository Telemetry</span>
                </div>
                <div className="disc-modal__repo-stats">
                  {selectedItem.stars != null && (
                    <span className="disc-repo-strip__stars">
                      <StarIcon size={14} color="var(--warning-text)" />
                      <span>
                        {typeof selectedItem.stars === "number"
                          ? selectedItem.stars.toLocaleString()
                          : selectedItem.stars}{" "}
                        Stars
                      </span>
                    </span>
                  )}
                  {selectedItem.forks != null && (
                    <span>
                      {typeof selectedItem.forks === "number"
                        ? selectedItem.forks.toLocaleString()
                        : selectedItem.forks}{" "}
                      Forks
                    </span>
                  )}
                  {selectedItem.language && (
                    <span>
                      Language:{" "}
                      <strong className="disc-modal__lang">
                        {selectedItem.language}
                      </strong>
                    </span>
                  )}
                </div>
                {selectedItem.topics && selectedItem.topics.length > 0 && (
                  <div className="disc-modal__topics">
                    <span className="disc-modal__topics-label">Topics:</span>
                    {selectedItem.topics.map((t) => (
                      <Pill key={t} tone="neutral">
                        #{t}
                      </Pill>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="disc-modal__footer">
              <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={(e) => handleCopyCitation(selectedItem, e)}
                >
                  {copiedId === selectedItem.id ? (
                    <CheckCircleIcon size={14} color="var(--success-text)" />
                  ) : (
                    <CopyIcon size={14} />
                  )}
                  <span>
                    {copiedId === selectedItem.id
                      ? "Citation Copied"
                      : "Copy Citation"}
                  </span>
                </Button>

                {onDeleteDiscovery && (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={(e) => {
                      const item = selectedItem;
                      handleDeleteItem(item, e);
                    }}
                    disabled={isDeletingId === selectedItem.id}
                  >
                    <TrashIcon size={13} />
                    <span>{isDeletingId === selectedItem.id ? "Deleting…" : "Delete"}</span>
                  </Button>
                )}
              </div>

              <div className="disc-modal__footer-right">
                {selectedItem.isRepo && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const itm = selectedItem;
                      handleDeepInvestigation(itm);
                    }}
                  >
                    <SparklesIcon size={14} color="var(--cyan)" />
                    <span>Deep Technical Dossier</span>
                  </Button>
                )}

                {isMcpItem(selectedItem) && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleConnectMcp(selectedItem)}
                    loading={connectingMcpId === selectedItem.id}
                  >
                    <BoltIcon size={14} color="var(--amber)" />
                    <span>Connect as MCP Server</span>
                  </Button>
                )}

                {selectedItem.isRepo && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleAddToExperiments(selectedItem)}
                    loading={addingExperimentId === selectedItem.id}
                  >
                    <span>🧪 Try This Repo</span>
                  </Button>
                )}
                {onNavigateToBrainstorm && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      const item = selectedItem;
                      setSelectedItem(null);
                      handleTriggerBrainstorm(item);
                    }}
                  >
                    <BrainIcon size={14} />
                    <span>Brainstorm with AI</span>
                  </Button>
                )}

                {selectedItem.url && (
                  <a
                    href={selectedItem.url}
                    target="_blank"
                    rel="noreferrer"
                    className="ui-btn ui-btn--primary ui-btn--sm disc-modal__open-link"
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

      {/* 8. Deep Technical Dossier Modal */}
      {dossierModalItem && (
        <div
          className="lab-modal-backdrop"
          onClick={() => setDossierModalItem(null)}
        >
          <div
            className="lab-modal disc-modal disc-modal--dossier"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dossier-modal-title"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 880, maxHeight: "90vh", overflowY: "auto" }}
          >
            <div className="disc-modal__top">
              <div className="disc-modal__badges">
                <Pill tone="cyan">
                  <GithubIcon size={13} />
                  <span>Deep Repository Dossier</span>
                </Pill>
                {dossierData && (
                  <Pill
                    tone={
                      dossierData.production_readiness?.readiness_score >= 80
                        ? "success"
                        : "warning"
                    }
                  >
                    <ShieldCheckIcon size={13} />
                    <span>
                      Readiness:{" "}
                      {dossierData.production_readiness?.readiness_score}/100
                    </span>
                  </Pill>
                )}
                {dossierData?.dependency_audit?.is_zero_dependency && (
                  <Pill tone="success">Zero Dependencies</Pill>
                )}
              </div>

              <Button
                variant="ghost"
                size="sm"
                pill
                onClick={() => setDossierModalItem(null)}
                aria-label="Close dossier"
              >
                <XIcon size={16} />
              </Button>
            </div>

            <h2
              id="dossier-modal-title"
              className="disc-modal__title"
              style={{ marginTop: 8 }}
            >
              {dossierData ? dossierData.full_name : dossierModalItem.title}
            </h2>
            <p className="disc-modal__summary">
              {dossierData
                ? dossierData.description
                : dossierModalItem.description}
            </p>

            {isDossierLoading && (
              <div style={{ padding: "36px 0", textAlign: "center" }}>
                <Skeleton variant="card" lines={7} />
                <p
                  style={{ marginTop: 12, color: "var(--muted)", fontSize: 13 }}
                >
                  Investigating manifests, dependencies, test suites, and
                  synthesizing architecture blueprint...
                </p>
              </div>
            )}

            {dossierError && (
              <ErrorState
                title="Investigation Failed"
                message={dossierError}
                actionLabel="Retry Analysis"
                onAction={() => handleDeepInvestigation(dossierModalItem)}
              />
            )}

            {dossierData && !isDossierLoading && (
              <>
                {/* Dossier Tabs */}
                <div
                  style={{
                    display: "flex",
                    gap: 8,
                    margin: "16px 0",
                    borderBottom: "1px solid var(--border)",
                    paddingBottom: 8,
                    flexWrap: "wrap",
                  }}
                >
                  {[
                    { id: "architecture", label: "Architecture & Blueprint" },
                    {
                      id: "dependencies",
                      label: `Dependencies (${dossierData.dependency_audit?.total_direct_dependencies || 0})`,
                    },
                    { id: "readiness", label: "Production Readiness" },
                    { id: "integration", label: "Integration Guide" },
                  ].map((tab) => (
                    <Button
                      key={tab.id}
                      variant={
                        dossierActiveTab === tab.id ? "primary" : "ghost"
                      }
                      size="sm"
                      onClick={() => setDossierActiveTab(tab.id)}
                    >
                      {tab.label}
                    </Button>
                  ))}
                </div>

                {/* Tab 1: Architecture & Data Flow */}
                {dossierActiveTab === "architecture" && (
                  <div className="dossier-panel">
                    <div
                      style={{
                        background: "var(--surface-raised)",
                        padding: 14,
                        borderRadius: 8,
                        marginBottom: 14,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          color: "var(--cyan-soft)",
                          marginBottom: 4,
                        }}
                      >
                        Pattern: {dossierData.architecture_blueprint?.pattern}
                      </div>
                      <p
                        style={{
                          fontSize: 13,
                          lineHeight: 1.5,
                          color: "var(--foreground)",
                        }}
                      >
                        {dossierData.architecture_blueprint?.summary}
                      </p>
                    </div>

                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: "var(--muted)",
                        marginBottom: 6,
                      }}
                    >
                      Mermaid Architectural Component Graph
                    </div>
                    <pre
                      style={{
                        background: "var(--bg-elevated)",
                        padding: 12,
                        borderRadius: 8,
                        fontSize: 12,
                        fontFamily: "var(--font-mono, monospace)",
                        overflowX: "auto",
                        border: "1px solid var(--border)",
                        color: "var(--violet-soft)",
                      }}
                    >
                      {dossierData.architecture_blueprint?.mermaid_diagram}
                    </pre>

                    {dossierData.architecture_blueprint?.key_modules?.length >
                      0 && (
                      <div style={{ marginTop: 14 }}>
                        <div
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            color: "var(--muted)",
                            marginBottom: 6,
                          }}
                        >
                          Identified Structural Modules
                        </div>
                        <div
                          style={{ display: "flex", gap: 6, flexWrap: "wrap" }}
                        >
                          {dossierData.architecture_blueprint.key_modules.map(
                            (m) => (
                              <Pill key={m} tone="neutral">
                                <code>{m}</code>
                              </Pill>
                            ),
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Tab 2: Dependency Audit */}
                {dossierActiveTab === "dependencies" && (
                  <div className="dossier-panel">
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns:
                          "repeat(auto-fit, minmax(200px, 1fr))",
                        gap: 12,
                        marginBottom: 14,
                      }}
                    >
                      <div
                        style={{
                          background: "var(--surface-raised)",
                          padding: 12,
                          borderRadius: 8,
                        }}
                      >
                        <div
                          style={{
                            fontSize: 11,
                            color: "var(--muted)",
                            textTransform: "uppercase",
                          }}
                        >
                          Manifest Detected
                        </div>
                        <div
                          style={{
                            fontSize: 14,
                            fontWeight: 600,
                            color: "var(--foreground)",
                          }}
                        >
                          {dossierData.dependency_audit?.manifest_detected}
                        </div>
                      </div>
                      <div
                        style={{
                          background: "var(--surface-raised)",
                          padding: 12,
                          borderRadius: 8,
                        }}
                      >
                        <div
                          style={{
                            fontSize: 11,
                            color: "var(--muted)",
                            textTransform: "uppercase",
                          }}
                        >
                          Surface Risk Tier
                        </div>
                        <div
                          style={{
                            fontSize: 14,
                            fontWeight: 600,
                            color: "var(--cyan-soft)",
                          }}
                        >
                          {dossierData.dependency_audit?.risk_level}
                        </div>
                      </div>
                    </div>

                    <p
                      style={{
                        fontSize: 13,
                        color: "var(--muted)",
                        marginBottom: 12,
                      }}
                    >
                      {dossierData.dependency_audit?.audit_summary}
                    </p>

                    {dossierData.dependency_audit?.direct_dependencies?.length >
                    0 ? (
                      <table
                        className="disc-table"
                        style={{ width: "100%", fontSize: 12 }}
                      >
                        <thead>
                          <tr>
                            <th>Dependency</th>
                            <th>Version</th>
                            <th>Role / Category</th>
                            <th>Risk Tier</th>
                          </tr>
                        </thead>
                        <tbody>
                          {dossierData.dependency_audit.direct_dependencies.map(
                            (dep, idx) => (
                              <tr key={idx}>
                                <td>
                                  <strong>{dep.name}</strong>
                                </td>
                                <td>
                                  <code>{dep.version}</code>
                                </td>
                                <td>
                                  <Pill tone="neutral">{dep.category}</Pill>
                                </td>
                                <td>
                                  <Pill tone="success">{dep.risk_tier}</Pill>
                                </td>
                              </tr>
                            ),
                          )}
                        </tbody>
                      </table>
                    ) : (
                      <div
                        style={{
                          padding: 16,
                          background: "var(--surface-raised)",
                          borderRadius: 8,
                          textAlign: "center",
                          color: "var(--success-text)",
                        }}
                      >
                        ✓ Zero runtime dependencies required. Standalone
                        library.
                      </div>
                    )}
                  </div>
                )}

                {/* Tab 3: Production Readiness */}
                {dossierActiveTab === "readiness" && (
                  <div className="dossier-panel">
                    <div
                      style={{
                        background: "var(--surface-raised)",
                        padding: 14,
                        borderRadius: 8,
                        marginBottom: 14,
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <div>
                        <div
                          style={{
                            fontSize: 16,
                            fontWeight: 700,
                            color: "var(--foreground)",
                          }}
                        >
                          {dossierData.production_readiness?.verdict}
                        </div>
                        <div style={{ fontSize: 12, color: "var(--muted)" }}>
                          License:{" "}
                          {dossierData.production_readiness?.license_spdx} (
                          {dossierData.production_readiness?.license_permissive
                            ? "Commercial Friendly"
                            : "Restricted"}
                          )
                        </div>
                      </div>
                      <div
                        style={{
                          fontSize: 24,
                          fontWeight: 800,
                          color:
                            dossierData.production_readiness?.readiness_score >=
                            80
                              ? "var(--success-text)"
                              : "var(--warning-text)",
                        }}
                      >
                        {dossierData.production_readiness?.readiness_score}/100
                      </div>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                      }}
                    >
                      {(dossierData.production_readiness?.checklist || []).map(
                        (chk, idx) => (
                          <div
                            key={idx}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              padding: "8px 12px",
                              background: "var(--bg-elevated)",
                              borderRadius: 6,
                            }}
                          >
                            <span style={{ fontSize: 13 }}>{chk.item}</span>
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 6,
                              }}
                            >
                              <span
                                style={{ fontSize: 11, color: "var(--muted)" }}
                              >
                                {chk.detail}
                              </span>
                              <Pill tone={chk.passed ? "success" : "neutral"}>
                                {chk.passed ? "✓ Passed" : "— Missing"}
                              </Pill>
                            </div>
                          </div>
                        ),
                      )}
                    </div>
                  </div>
                )}

                {/* Tab 4: Integration Guide */}
                {dossierActiveTab === "integration" && (
                  <div className="dossier-panel">
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: "var(--muted)",
                        marginBottom: 4,
                      }}
                    >
                      Quickstart Installation
                    </div>
                    <pre
                      style={{
                        background: "var(--bg-elevated)",
                        padding: 10,
                        borderRadius: 6,
                        fontSize: 12,
                        fontFamily: "monospace",
                        color: "var(--cyan-soft)",
                        marginBottom: 12,
                      }}
                    >
                      {dossierData.integration_guide?.install_cmd}
                    </pre>

                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: 4,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: "var(--muted)",
                        }}
                      >
                        Starter Integration Code (
                        {dossierData.integration_guide?.snippet_lang})
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          handleCopyCodeSnippet(
                            dossierData.integration_guide?.snippet,
                          )
                        }
                      >
                        {copiedCodeSnippet ? (
                          <CheckCircleIcon
                            size={12}
                            color="var(--success-text)"
                          />
                        ) : (
                          <CopyIcon size={12} />
                        )}
                        <span>
                          {copiedCodeSnippet ? "Copied" : "Copy Code"}
                        </span>
                      </Button>
                    </div>
                    <pre
                      style={{
                        background: "var(--bg-elevated)",
                        padding: 12,
                        borderRadius: 6,
                        fontSize: 12,
                        fontFamily: "monospace",
                        overflowX: "auto",
                        border: "1px solid var(--border)",
                        color: "var(--foreground)",
                      }}
                    >
                      {dossierData.integration_guide?.snippet}
                    </pre>
                  </div>
                )}

                {/* Dossier Footer Actions */}
                <div className="disc-modal__footer" style={{ marginTop: 20 }}>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={isPromoting}
                    onClick={() => handlePromoteToBlueprint(dossierData)}
                  >
                    <BlueprintIcon size={14} />
                    <span>
                      {isPromoting
                        ? "Promoting..."
                        : "⚡ Promote to Product Blueprint"}
                    </span>
                  </Button>

                  <div className="disc-modal__footer-right">
                    {dossierModalItem && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleAddToExperiments(dossierModalItem)}
                        loading={addingExperimentId === dossierModalItem.id}
                      >
                        <span>🧪 Add to Experiments</span>
                      </Button>
                    )}
                    {onNavigateToBrainstorm && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          const title = dossierData.full_name;
                          setDossierModalItem(null);
                          onNavigateToBrainstorm(
                            `Deep architecture brainstorm for ${title}: ${dossierData.architecture_blueprint?.summary}`,
                          );
                        }}
                      >
                        <BrainIcon size={14} />
                        <span>Brainstorm with AI</span>
                      </Button>
                    )}
                    <a
                      href={dossierData.html_url}
                      target="_blank"
                      rel="noreferrer"
                      className="ui-btn ui-btn--ghost ui-btn--sm"
                    >
                      <GithubIcon size={14} />
                      <span>GitHub</span>
                    </a>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
