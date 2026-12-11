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
  TerminalIcon,
  BookOpenIcon,
  BookmarkIcon,
} from "../components/common/Icons";
import {
  runDeepRepoAnalysis,
  createProductBlueprint,
  connectDiscoveryMcp,
  getRepoExperiments,
  createRepoExperiment,
  updateRepoExperiment,
  deleteRepoExperiment,
  liveSearchDiscoveries,
  createKbDocument,
  discoveryTopicClusters,
  semanticSearchDiscoveries,
  compareDiscoveries,
  saveDiscoveryToIdeaVault,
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
  normalizeCategory,
} from "../utils/categories";
import { getSetupGuide, parseRepoInfo } from "../utils/setupGuide";

const LANGUAGE_COLORS = {
  python: "#3572A5",
  typescript: "#3178c6",
  javascript: "#f7df1e",
  react: "#61dafb",
  "c++": "#f34b7d",
  c: "#555555",
  "c#": "#178600",
  go: "#00ADD8",
  rust: "#dea584",
  java: "#b07219",
  php: "#4F5D95",
  ruby: "#701516",
  swift: "#F05138",
  kotlin: "#A97BFF",
  shell: "#89e051",
  bash: "#89e051",
  html: "#e34c26",
  css: "#563d7c",
};

function getLanguageColor(lang) {
  if (!lang) return "#94a3b8";
  const key = String(lang).toLowerCase();
  return LANGUAGE_COLORS[key] || "#94a3b8";
}

function formatStatCount(num) {
  if (num == null) return null;
  const n = Number(num);
  if (isNaN(n)) return num;
  if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  return n.toLocaleString();
}

export function Discoveries({
  publicMode = false,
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
  onBulkDeleteDiscoveries,
  onTriageDiscovery,
  onFetchDiscoveries,
  initialSearch = "",
  initialCategory = "all",
}) {
  const toast = useToast();
  const [filterCategory, setFilterCategory] = useState(initialCategory || "all");
  useEffect(() => {
    if (initialCategory) {
      setFilterCategory(initialCategory);
    }
  }, [initialCategory]);
  const [filterSource, setFilterSource] = useState("all");
  const [techFilter, setTechFilter] = useState("all"); // "all" | "react_native" | "qa_testing" | "php" | "typescript" | "javascript" | "python" | "ui_ux" | "mcp" | "web_apps" | "ai_agents"
  const [scoreTier, setScoreTier] = useState("all"); // "all" | "breakthrough" | "high" | "emerging"
  const [triageFilter, setTriageFilter] = useState("all"); // "all" | "bookmarked" | "unreviewed"
  const [sortBy, setSortBy] = useState("score_desc"); // "score_desc" | "score_asc" | "newest" | "title"
  const [search, setSearch] = useState(initialSearch);
  const [viewMode, setViewMode] = useState("grid"); // "grid" | "list"
  const [selectedItem, setSelectedItem] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const [radarLimit, setRadarLimit] = useState(100);
  const [isDeletingId, setIsDeletingId] = useState(null);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [feedbackBusyId, setFeedbackBusyId] = useState(null);
  const [isLiveSearching, setIsLiveSearching] = useState(false);
  const [liveDiscoveredItems, setLiveDiscoveredItems] = useState([]);
  const [isSemanticSearching, setIsSemanticSearching] = useState(false);
  const [semanticResults, setSemanticResults] = useState(null);
  const [momentumOnly, setMomentumOnly] = useState(false);
  const [topicClusters, setTopicClusters] = useState([]);
  const [showClusters, setShowClusters] = useState(false);
  const [compareModalData, setCompareModalData] = useState(null);
  const [isComparing, setIsComparing] = useState(false);
  const [savingIdeaId, setSavingIdeaId] = useState(null);
  const [copiedSnippetId, setCopiedSnippetId] = useState(null);

  // Deep Repo Investigation Dossier state
  const [dossierModalItem, setDossierModalItem] = useState(null);
  const [dossierData, setDossierData] = useState(null);
  const [isDossierLoading, setIsDossierLoading] = useState(false);
  const [dossierError, setDossierError] = useState(null);
  const [dossierActiveTab, setDossierActiveTab] = useState("architecture");
  const [isPromoting, setIsPromoting] = useState(false);
  const [copiedCodeSnippet, setCopiedCodeSnippet] = useState(false);

  // Multi-OS Setup & Quickstart Guide state
  const [setupGuideExp, setSetupGuideExp] = useState(null);
  const [setupGuideOs, setSetupGuideOs] = useState("macos"); // "macos" | "linux" | "windows" | "docker"
  const [copiedStepIndex, setCopiedStepIndex] = useState(null);
  const [copiedAllScript, setCopiedAllScript] = useState(false);
  const [isMarkingStageProgress, setIsMarkingStageProgress] = useState(false);

  // Close modals on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setSelectedItem(null);
        setDossierModalItem(null);
        setSetupGuideExp(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Reset pagination when any filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [filterCategory, filterSource, techFilter, scoreTier, sortBy, search]);

  useEffect(() => setSearch(initialSearch), [initialSearch]);

  // Merge discoveries, live searched items, and raw research items ensuring normalized schema
  const allItems = useMemo(() => {
    const base = semanticResults !== null ? semanticResults : (discoveries.length > 0 ? discoveries : rawItems);
    // Combine liveDiscoveredItems at the top and deduplicate
    const merged = semanticResults !== null ? [...base] : [...liveDiscoveredItems, ...base];
    const seen = new Set();
    const uniqueBase = [];
    for (const it of merged) {
      const key = it.id ? `id:${it.id}` : it.url ? `url:${it.url}` : it.title;
      if (!seen.has(key)) {
        seen.add(key);
        uniqueBase.push(it);
      }
    }

    return uniqueBase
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
        const isOfficialApp =
          String(r.category || "").toLowerCase() === "applications" ||
          Boolean(meta.official_site && !(r.url && r.url.includes("github.com")));
        const isRepo =
          !isOfficialApp &&
          (sourceName === "github" ||
            Boolean(r.url && r.url.includes("github.com")));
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
          category: normalizeCategory(r.category || r.ai_category || "AI/LLM"),
          source: sourceName,
          sourceDisplay: r.source || "Web Search",
          url: r.url || r.source_url || "",
          overall_score: score,
          recommendation_level:
            r.recommendation_level ||
            (score >= 90 ? "breakthrough" : score >= 82 ? "high" : "keep"),
          first_seen_at:
            r.first_seen_at || r.discovered_at || r.published_at || null,
          last_changed_at: r.last_changed_at || null,
          has_momentum: Boolean(r.has_momentum || (meta.change_log && meta.change_log.length > 0) || r.last_changed_at),
          install_snippet: r.install_snippet || null,
          fit_match: r.fit_match || null,
          feedback_vote: r.feedback_vote ?? null,
          feedbackEnabled: discoveries.length > 0,
          metadata: meta,
          isRepo,
          isOfficialApp,
          isBookmarked: Boolean(meta.bookmarked),
          isReviewed: Boolean(meta.reviewed),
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

      const matchTriage =
        triageFilter === "all" ||
        (triageFilter === "bookmarked" && item.isBookmarked) ||
        (triageFilter === "unreviewed" && !item.isReviewed);

      const sLower = search.trim().toLowerCase();
      const matchSearch = (() => {
        if (!sLower) return true;
        const corpus = `${item.title || ""} ${item.description || ""} ${item.category || ""} ${item.source || ""} ${(item.topics || []).join(" ")} ${item.language || ""}`.toLowerCase();
        if (corpus.includes(sLower)) return true;

        // Tokenized word matching (handles multi-word queries like "testcase documentation agent")
        const rawWords = sLower.split(/[\s,+/_-]+/).filter((w) => w.length > 1);
        if (rawWords.length === 0) return true;

        // 1. If all individual search words appear in the item corpus
        if (rawWords.every((w) => corpus.includes(w))) return true;

        // 2. Sub-token matching (handles compound words: "testcase" matches "test" + "case", "doc" matches "documentation")
        const subTokens = [];
        rawWords.forEach((w) => {
          subTokens.push(w);
          if (w.includes("testcase")) subTokens.push("test", "case");
          if (w.startsWith("doc")) subTokens.push("doc");
          if (w.endsWith("s") && w.length > 3) subTokens.push(w.slice(0, -1));
        });
        const matched = subTokens.filter((w) => corpus.includes(w));
        return matched.length >= Math.min(2, rawWords.length);
      })();

      let matchTech = true;
      if (techFilter !== "all") {
        const text = `${item.title || ""} ${item.description || ""} ${(item.topics || []).join(" ")} ${item.language || ""} ${item.category || ""}`.toLowerCase();
        if (techFilter === "react_native") {
          matchTech =
            text.includes("react-native") ||
            text.includes("react native") ||
            text.includes("expo") ||
            text.includes("mobile_react_native");
        } else if (techFilter === "react") {
          matchTech =
            (text.includes("react") && !text.includes("react-native") && !text.includes("react native")) ||
            text.includes("nextjs") ||
            text.includes("next.js") ||
            text.includes("vite");
        } else if (techFilter === "qa_testing") {
          matchTech =
            text.includes("qa") ||
            text.includes("playwright") ||
            text.includes("cypress") ||
            text.includes("selenium") ||
            text.includes("appium") ||
            text.includes("testng") ||
            text.includes("junit") ||
            text.includes("vitest") ||
            text.includes("jest") ||
            text.includes("pytest") ||
            text.includes("testing") ||
            text.includes("bruno") ||
            text.includes("e2e");
        } else if (techFilter === "java") {
          matchTech =
            text.includes("java") && !text.includes("javascript") ||
            text.includes("spring boot") ||
            text.includes("spring-boot") ||
            text.includes("maven") ||
            text.includes("gradle") ||
            String(item.language).toLowerCase() === "java";
        } else if (techFilter === "php") {
          matchTech =
            text.includes("php") ||
            text.includes("laravel") ||
            text.includes("symfony") ||
            text.includes("wordpress") ||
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
            text.includes("django") ||
            text.includes("flask");
        } else if (techFilter === "ml_dl") {
          matchTech =
            text.includes("machine learning") ||
            text.includes("deep learning") ||
            text.includes("deep-learning") ||
            text.includes("pytorch") ||
            text.includes("tensorflow") ||
            text.includes("keras") ||
            text.includes("scikit") ||
            text.includes("neural") ||
            text.includes("ml_deep_learning");
        } else if (techFilter === "seo") {
          matchTech =
            text.includes("seo") ||
            text.includes("search engine") ||
            text.includes("core web vitals") ||
            text.includes("sitemap") ||
            text.includes("lighthouse") ||
            text.includes("seo_growth");
        } else if (techFilter === "devops") {
          matchTech =
            text.includes("docker") ||
            text.includes("kubernetes") ||
            text.includes("terraform") ||
            text.includes("ci/cd") ||
            text.includes("devops") ||
            text.includes("devops_cloud");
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

      const matchMomentum = !momentumOnly || item.has_momentum;

      return matchCat && matchSource && matchScore && matchTriage && matchSearch && matchTech && matchMomentum;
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
  }, [allItems, filterCategory, filterSource, techFilter, scoreTier, triageFilter, sortBy, search, momentumOnly]);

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
    momentumOnly ||
    semanticResults !== null ||
    search.trim() !== "" ||
    sortBy !== "score_desc";

  const handleResetFilters = () => {
    setFilterCategory("all");
    setFilterSource("all");
    setTechFilter("all");
    setScoreTier("all");
    setTriageFilter("all");
    setMomentumOnly(false);
    setSemanticResults(null);
    setSortBy("score_desc");
    setSearch("");
    setCurrentPage(1);
    onFetchDiscoveries?.(radarLimit, null);
  };

  const handleTriggerLiveSearch = async () => {
    const q = search.trim();
    if (!q) {
      toast.info("Please enter a keyword to search live sources.");
      return;
    }
    setIsLiveSearching(true);
    try {
      const res = await liveSearchDiscoveries(q, 15);
      if (res.items && res.items.length > 0) {
        setLiveDiscoveredItems((prev) => {
          const prevKeys = new Set(prev.map((i) => i.id || i.external_id || i.url));
          const fresh = res.items.filter((i) => !prevKeys.has(i.id || i.external_id || i.url));
          return [...fresh, ...prev];
        });
      }
      if (res.new_count > 0) {
        toast.success(
          `Found ${res.total_found} live sources (${res.new_count} newly indexed to your feed)!`,
          { title: "⚡ Live Discovery Complete" }
        );
      } else if (res.total_found > 0) {
        toast.info(
          `Synced ${res.total_found} matching live sources to your feed.`,
          { title: "⚡ Live Search Synced" }
        );
      } else {
        toast.warning(
          `No live repositories found for "${q}". Try another keyword or broader query.`,
          { title: "No Live Results" }
        );
      }
      if (onFetchDiscoveries) {
        await onFetchDiscoveries(radarLimit, q);
      }
    } catch (err) {
      toast.error(err.message || "Live search failed. Please verify network access.");
    } finally {
      setIsLiveSearching(false);
    }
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
      setSelectedIds((prev) => {
        if (!prev.has(item.id)) return prev;
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
      toast.success("Repository removed from discoveries");
    } catch (err) {
      toast.error(err?.message || "Failed to delete discovery");
    } finally {
      setIsDeletingId(null);
    }
  };

  const toggleSelectItem = (id, e) => {
    if (e) e.stopPropagation();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allOnPageSelected =
    paginatedItems.length > 0 &&
    paginatedItems.every((item) => selectedIds.has(item.id));

  const toggleSelectAllOnPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) {
        paginatedItems.forEach((item) => next.delete(item.id));
      } else {
        paginatedItems.forEach((item) => next.add(item.id));
      }
      return next;
    });
  };

  const clearSelection = () => setSelectedIds(new Set());

  const handleToggleBookmark = async (item, e) => {
    if (e) e.stopPropagation();
    if (!item?.id || !onTriageDiscovery) return;
    const next = !item.isBookmarked;
    try {
      await onTriageDiscovery(item.id, { bookmarked: next });
      toast.success(next ? "Saved to bookmarks" : "Removed from bookmarks");
    } catch (err) {
      toast.error(err?.message || "Failed to update bookmark");
    }
  };

  const handleToggleReviewed = async (item, e) => {
    if (e) e.stopPropagation();
    if (!item?.id || !onTriageDiscovery) return;
    const next = !item.isReviewed;
    try {
      await onTriageDiscovery(item.id, { reviewed: next });
      toast.success(next ? "Marked as reviewed" : "Marked as unreviewed");
    } catch (err) {
      toast.error(err?.message || "Failed to update reviewed status");
    }
  };

  const handleBulkDeleteSelected = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const confirmed = window.confirm(
      `Delete ${ids.length} selected discover${ids.length === 1 ? "y" : "ies"}? This action cannot be undone.`
    );
    if (!confirmed) return;
    setIsBulkDeleting(true);
    try {
      if (onBulkDeleteDiscoveries) {
        await onBulkDeleteDiscoveries(ids);
      } else if (onDeleteDiscovery) {
        for (const id of ids) {
          await onDeleteDiscovery(id);
        }
      }
      if (selectedItem && selectedIds.has(selectedItem.id)) {
        setSelectedItem(null);
      }
      setSelectedIds(new Set());
      toast.success(`Deleted ${ids.length} discover${ids.length === 1 ? "y" : "ies"}`);
    } catch (err) {
      toast.error(err?.message || "Failed to delete selected discoveries");
    } finally {
      setIsBulkDeleting(false);
    }
  };

  useEffect(() => {
    let active = true;
    discoveryTopicClusters(8)
      .then((res) => {
        if (active && res?.clusters) setTopicClusters(res.clusters);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleSemanticSearch = async () => {
    const q = search.trim();
    if (!q) return;
    setIsSemanticSearching(true);
    try {
      const res = await semanticSearchDiscoveries(q, 40);
      setSemanticResults(res?.items || []);
      toast.success(`Semantic search found ${res?.count || 0} matching discoveries`);
    } catch (err) {
      toast.error(err?.message || "Semantic search failed");
    } finally {
      setIsSemanticSearching(false);
    }
  };

  const handleCompareSelected = async () => {
    const ids = Array.from(selectedIds).slice(0, 4);
    if (ids.length < 2) {
      toast.error("Select 2 to 4 discoveries to compare");
      return;
    }
    setIsComparing(true);
    try {
      const res = await compareDiscoveries(ids);
      setCompareModalData(res);
    } catch (err) {
      toast.error(err?.message || "Failed to compare discoveries");
    } finally {
      setIsComparing(false);
    }
  };

  const handleSaveToIdeaVault = async (item, e) => {
    if (e) e.stopPropagation();
    if (!item?.id) return;
    setSavingIdeaId(item.id);
    try {
      const res = await saveDiscoveryToIdeaVault(item.id);
      toast.success(`Saved "${res?.idea?.title || item.title}" to Idea Vault`);
    } catch (err) {
      toast.error(err?.message || "Failed to save to Idea Vault");
    } finally {
      setSavingIdeaId(null);
    }
  };

  const handleCopyInstallSnippet = async (item, e) => {
    if (e) e.stopPropagation();
    const cmd = item?.install_snippet?.command;
    if (!cmd) return;
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedSnippetId(item.id);
      setTimeout(() => setCopiedSnippetId((prev) => (prev === item.id ? null : prev)), 1800);
      toast.success("Install command copied");
    } catch {
      toast.error("Failed to copy command");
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
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && search.trim() && !isLiveSearching) {
                      e.preventDefault();
                      handleTriggerLiveSearch();
                    }
                  }}
                  placeholder="Search discoveries or type keyword and press Enter for Live Search…"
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
                {search.trim() && (
                  <>
                    <button
                      type="button"
                      className="disc-search-live-trigger"
                      title={`Query all indexed discoveries in database for "${search}"`}
                      onClick={() =>
                        onFetchDiscoveries?.(radarLimit || 250, search.trim(), {
                          source: filterSource,
                          category: filterCategory,
                          sortBy,
                        })
                      }
                    >
                      <SearchIcon size={12} color="#a78bfa" />
                      <span>Search DB</span>
                    </button>
                    <button
                      type="button"
                      className="disc-search-live-trigger"
                      title={`Semantic intent search across all indexed discoveries for "${search}"`}
                      onClick={handleSemanticSearch}
                      disabled={isSemanticSearching}
                    >
                      <BrainIcon size={12} color="#34d399" />
                      <span>{isSemanticSearching ? "Matching…" : "Semantic"}</span>
                    </button>
                    {!publicMode && (
                      <button
                        type="button"
                        className="disc-search-live-trigger"
                        title={`Search live GitHub & Web sources for "${search}"`}
                        onClick={handleTriggerLiveSearch}
                        disabled={isLiveSearching}
                      >
                        {isLiveSearching ? (
                          <span className="disc-live-spinner" />
                        ) : (
                          <SparklesIcon size={12} color="#06b6d4" />
                        )}
                        <span>{isLiveSearching ? "Searching…" : "Live Search"}</span>
                      </button>
                    )}
                  </>
                )}
              </div>

              <div className="disc-select-group">
                <label className="disc-select-field">
                  <span className="disc-select-field__label">Tech Stack</span>
                  <select
                    aria-label="Filter by tech stack or framework"
                    className="ui-select ui-select--compact disc-select"
                    value={techFilter}
                    onChange={(e) => setTechFilter(e.target.value)}
                  >
                    <option value="all">All Tech Stacks</option>
                    <option value="qa_testing">🧪 QA, Selenium &amp; Testing</option>
                    <option value="python">🐍 Python / FastAPI / Django</option>
                    <option value="java">☕ Java &amp; Spring Boot</option>
                    <option value="php">🐘 PHP / Laravel / Symfony</option>
                    <option value="react">⚛️ React &amp; Next.js</option>
                    <option value="react_native">📱 React Native / Expo</option>
                    <option value="typescript">⚡ TypeScript</option>
                    <option value="javascript">🟡 JavaScript</option>
                    <option value="ml_dl">🧠 AI / ML / Deep Learning</option>
                    <option value="ai_agents">🤖 AI Agents &amp; LLMs</option>
                    <option value="seo">📈 SEO &amp; Growth Analytics</option>
                    <option value="devops">🐳 DevOps, Docker &amp; Cloud</option>
                    <option value="ui_ux">🎨 UI / UX &amp; Design Systems</option>
                    <option value="web_apps">🌐 Web Apps &amp; SaaS</option>
                    <option value="mcp">🔌 MCP Protocol</option>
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

                {!publicMode && (
                  <>
                    <Button
                      variant={triageFilter === "bookmarked" ? "primary" : "secondary"}
                      size="sm"
                      onClick={() => setTriageFilter((prev) => (prev === "bookmarked" ? "all" : "bookmarked"))}
                      title="Show only bookmarked discoveries"
                    >
                      <BookmarkIcon size={12} />
                      <span>Saved</span>
                    </Button>

                    <Button
                      variant={triageFilter === "unreviewed" ? "primary" : "secondary"}
                      size="sm"
                      onClick={() => setTriageFilter((prev) => (prev === "unreviewed" ? "all" : "unreviewed"))}
                      title="Hide discoveries marked as reviewed"
                    >
                      <CheckCircleIcon size={12} />
                      <span>Hide Reviewed</span>
                    </Button>
                  </>
                )}

                <Button
                  variant={momentumOnly ? "warning" : "secondary"}
                  size="sm"
                  onClick={() => {
                    const next = !momentumOnly;
                    setMomentumOnly(next);
                    onFetchDiscoveries?.(radarLimit || 100, search.trim() || null, {
                      source: filterSource,
                      category: filterCategory,
                      sortBy,
                      momentumOnly: next,
                    });
                  }}
                  title="Show discoveries with star surges or major release updates"
                >
                  <FlameIcon size={12} />
                  <span>Surges &amp; Releases</span>
                </Button>

                {topicClusters.length > 0 && (
                  <Button
                    variant={showClusters ? "primary" : "secondary"}
                    size="sm"
                    onClick={() => setShowClusters((prev) => !prev)}
                    title="Browse emerging topic clusters and weekly velocity"
                  >
                    <BoltIcon size={12} />
                    <span>Topic Clusters ({topicClusters.length})</span>
                  </Button>
                )}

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
            search.trim() ? (
              <Card variant="glass" className="disc-live-fallback-card">
                <div className="disc-live-fallback-body">
                  <div className="disc-live-fallback-icon-wrap">
                    <SparklesIcon size={24} color="#06b6d4" />
                  </div>
                  <div className="disc-live-fallback-copy">
                    <h3 className="disc-live-fallback-title">
                      No local discoveries found for &quot;{search}&quot;
                    </h3>
                    <p className="disc-live-fallback-desc">
                      This topic or repository isn&apos;t in your local index yet. Click below to trigger a live on-demand scan across GitHub and live web sources, evaluate matching tools, and pull them directly into your feed.
                    </p>
                  </div>
                </div>
                <div className="disc-live-fallback-actions">
                  <Button
                    variant="primary"
                    size="md"
                    loading={isLiveSearching}
                    onClick={handleTriggerLiveSearch}
                  >
                    <SparklesIcon size={14} />
                    <span>Search Live on GitHub &amp; Web</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleResetFilters}
                  >
                    Clear Filters
                  </Button>
                </div>
              </Card>
            ) : hasActiveFilters ? (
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
          ) : (
            <>
              {(onBulkDeleteDiscoveries || onDeleteDiscovery || publicMode) && paginatedItems.length > 0 && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "0.75rem",
                    flexWrap: "wrap",
                    padding: "0.55rem 0.9rem",
                    marginBottom: "0.75rem",
                    borderRadius: "var(--radius-control, 12px)",
                    background: selectedIds.size > 0 ? "rgba(167, 139, 250, 0.1)" : "rgba(28, 30, 36, 0.72)",
                    border: selectedIds.size > 0 ? "1px solid rgba(167, 139, 250, 0.35)" : "1px solid var(--border-subtle, #30323a)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem", cursor: "pointer", fontSize: "0.82rem", color: "var(--text)" }}>
                      <input
                        type="checkbox"
                        checked={allOnPageSelected}
                        onChange={toggleSelectAllOnPage}
                        aria-label="Select all discoveries on current page"
                        style={{ accentColor: "var(--obsidian-accent, #a78bfa)", width: 15, height: 15, cursor: "pointer" }}
                      />
                      <span>{allOnPageSelected ? "Deselect Page" : `Select Page (${paginatedItems.length})`}</span>
                    </label>
                    {selectedIds.size > 0 && (
                      <Pill tone="violet">{selectedIds.size} selected</Pill>
                    )}
                  </div>

                  {selectedIds.size > 0 && (
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      {selectedIds.size >= 2 && selectedIds.size <= 4 && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={handleCompareSelected}
                          loading={isComparing}
                        >
                          <BoltIcon size={13} color="#34d399" />
                          <span>Compare ({selectedIds.size})</span>
                        </Button>
                      )}
                      <Button variant="ghost" size="sm" onClick={clearSelection} disabled={isBulkDeleting}>
                        Clear
                      </Button>
                      {(onBulkDeleteDiscoveries || onDeleteDiscovery) && (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={handleBulkDeleteSelected}
                          loading={isBulkDeleting}
                        >
                          <TrashIcon size={13} />
                          <span>Delete Selected ({selectedIds.size})</span>
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {viewMode === "grid" ? (
            /* GRID VIEW */
            <div className="disc-grid">
              {paginatedItems.map((item) => {
                const score = item.overall_score;
                const isBreakthrough = score >= 90;
                const isHigh = score >= 80;
                const isToday = isDiscoveryToday(item.first_seen_at);
                const timeAgo = formatRelativeTime(item.first_seen_at);

                let ownerPart = null;
                let namePart = item.title;
                if (item.isRepo && item.title && item.title.includes("/")) {
                  const parts = item.title.split("/");
                  ownerPart = parts[0] + " / ";
                  namePart = parts.slice(1).join("/");
                }

                // Filter out any tech tags that duplicate the repo's primary language
                const rawTags = getTechnologyTags(item);
                const capabilityTags = rawTags.filter(
                  (t) =>
                    !item.language ||
                    t.label.toLowerCase() !== String(item.language).toLowerCase()
                );

                const isSelected = selectedIds.has(item.id);
                return (
                  <Card
                    key={item.id}
                    variant="glass"
                    className={`disc-card ${isBreakthrough ? "is-breakthrough" : ""} ${isToday ? "disc-card--today disc-card--new" : ""}`.trim()}
                    style={isSelected ? { borderColor: "var(--obsidian-accent, #a78bfa)", boxShadow: "0 0 0 1px rgba(167, 139, 250, 0.45)" } : undefined}
                    onClick={() => setSelectedItem(item)}
                  >
                    <div className="disc-card__header">
                      <div className="disc-card__header-left">
                        {(onBulkDeleteDiscoveries || onDeleteDiscovery) && (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => toggleSelectItem(item.id, e)}
                            aria-label={`Select ${item.title}`}
                            title="Select for bulk delete"
                            style={{ accentColor: "var(--obsidian-accent, #a78bfa)", width: 15, height: 15, cursor: "pointer", flexShrink: 0 }}
                          />
                        )}
                        <button
                          type="button"
                          className="disc-cat-tag"
                          title={`Filter by category: ${formatCategoryLabel(item.category)}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setFilterCategory(item.category);
                          }}
                        >
                          {formatCategoryLabel(item.category)}
                        </button>
                        <span className="disc-source-badge">
                          {getSourceIcon(item.source)}
                          <span>{item.source}</span>
                        </span>

                        {/* Newly Discovered Indicators */}
                        {isToday && (
                          <span
                            className="disc-badge-new disc-badge-new--today"
                            title="Discovered today"
                          >
                            <span className="disc-badge-pulse" />
                            <span>NEW TODAY</span>
                          </span>
                        )}
                        {item.has_momentum && (
                          <Pill tone="amber" size="sm" title="Star surge or recent release update detected">
                            🔥 SURGE
                          </Pill>
                        )}
                        {!publicMode && item.fit_match?.fit_score > 0 && (
                          <Pill
                            tone="green"
                            size="sm"
                            title={item.fit_match.reason || "Matches your founder stack & Idea Vault"}
                          >
                            Fit {Math.round(item.fit_match.fit_score)}%
                          </Pill>
                        )}
                      </div>

                      <div className="disc-card__header-right">
                        <div
                          className={`disc-score-badge ${isBreakthrough ? "is-breakthrough" : isHigh ? "is-high" : "is-mid"}`}
                          title={`Overall Score: ${score ?? "Unscored"}`}
                        >
                          <span className="disc-score-num">
                            {score == null ? "—" : score}
                          </span>
                          <span className="disc-score-max">/100</span>
                        </div>
                      </div>
                    </div>

                    <div className="disc-card__body">
                      <button
                        type="button"
                        className="disc-card__title"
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
                          <span className="disc-card__title-name">{namePart}</span>
                        )}
                      </button>

                      {/* Clean meta bar with language dot, stars, forks, and relative time */}
                      <div className="disc-card__meta-bar">
                        {item.language && (
                          <span className="disc-meta-item disc-meta-item--lang">
                            <span
                              className="disc-lang-dot"
                              style={{
                                backgroundColor: getLanguageColor(item.language),
                              }}
                            />
                            <span>{item.language}</span>
                          </span>
                        )}
                        {item.stars != null && (
                          <span
                            className="disc-meta-item disc-meta-item--stars"
                            title={`${item.stars.toLocaleString()} GitHub stars`}
                          >
                            <StarIcon size={12} color="#fbbf24" />
                            <span>{formatStatCount(item.stars)}</span>
                          </span>
                        )}
                        {item.forks != null && (
                          <span
                            className="disc-meta-item"
                            title={`${item.forks.toLocaleString()} forks`}
                          >
                            <span style={{ fontSize: "11px", opacity: 0.7 }}>⑂</span>
                            <span>{formatStatCount(item.forks)}</span>
                          </span>
                        )}
                        {timeAgo && (
                          <span
                            className="disc-time-ago"
                            title={`Discovered: ${item.first_seen_at || ""}`}
                          >
                            <ClockIcon size={11} />
                            <span>{timeAgo}</span>
                          </span>
                        )}
                      </div>

                      {/* Capability / Framework Tags */}
                      {capabilityTags.length > 0 && (
                        <div
                          className="disc-card__tags"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {capabilityTags.map((t) => (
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
                      )}

                      <p className="disc-card__desc">{item.description}</p>

                      {!publicMode && item.fit_match?.matched_ideas?.length > 0 && (
                        <div style={{ marginTop: "0.35rem", fontSize: "0.75rem", color: "#34d399" }}>
                          Matches Idea: <strong>{item.fit_match.matched_ideas[0].title}</strong>
                        </div>
                      )}

                      {item.install_snippet?.command && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          style={{
                            marginTop: "0.5rem",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "0.4rem",
                            padding: "0.3rem 0.5rem",
                            borderRadius: "8px",
                            background: "rgba(15, 17, 23, 0.75)",
                            border: "1px solid rgba(255,255,255,0.08)",
                            fontFamily: "var(--font-mono, monospace)",
                            fontSize: "0.72rem",
                            color: "var(--text-muted)",
                          }}
                        >
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            <strong style={{ color: "#38bdf8", marginRight: "0.35rem" }}>
                              {item.install_snippet.label}
                            </strong>
                            {item.install_snippet.command}
                          </span>
                          <button
                            type="button"
                            className="disc-icon-btn"
                            onClick={(e) => handleCopyInstallSnippet(item, e)}
                            title="Copy quick-try command"
                            style={{ flexShrink: 0 }}
                          >
                            {copiedSnippetId === item.id ? (
                              <CheckCircleIcon size={12} color="#34d399" />
                            ) : (
                              <CopyIcon size={12} />
                            )}
                          </button>
                        </div>
                      )}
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
                            className="disc-visit-btn"
                            title={
                              item.isOfficialApp
                                ? "Open official website in new tab"
                                : "Open repository or article link in new tab"
                            }
                          >
                            <span>{item.isOfficialApp ? "Official Site" : "Visit"}</span>
                            <ExternalLinkIcon size={11} />
                          </a>
                        )}
                      </div>

                      <div className="disc-card__footer-right">
                        {!publicMode && isMcpItem(item) && (
                          <button
                            type="button"
                            className="disc-cta-btn disc-cta-btn--mcp"
                            onClick={(e) => handleConnectMcp(item, e)}
                            disabled={connectingMcpId === item.id}
                            title="Connect this repository as an active MCP server runtime"
                          >
                            <BoltIcon size={12} color="#fbbf24" />
                            <span>Connect MCP</span>
                          </button>
                        )}
                        {!publicMode && item.isRepo && (
                          <button
                            type="button"
                            className="disc-cta-btn disc-cta-btn--primary"
                            onClick={(e) => handleDeepInvestigation(item, e)}
                            title="Run Deep Repo Investigation & Technical Dossier"
                          >
                            <SparklesIcon size={12} color="#38bdf8" />
                            <span>Investigate</span>
                          </button>
                        )}
                        {!publicMode && item.isRepo && (
                          <button
                            type="button"
                            className="disc-cta-btn disc-cta-btn--secondary"
                            onClick={(e) => handleAddToExperiments(item, e)}
                            disabled={addingExperimentId === item.id}
                            title="Add to 'Try This Repo' Experiment Pipeline"
                          >
                            <span style={{ fontSize: "11px" }}>🧪</span>
                            <span>Try</span>
                          </button>
                        )}

                        {/* Symmetrical, compact icon buttons for secondary actions */}
                        <div className="disc-icon-group">
                          {onTriageDiscovery && (
                            <>
                              <button
                                type="button"
                                className="disc-icon-btn"
                                onClick={(e) => handleToggleBookmark(item, e)}
                                title={item.isBookmarked ? "Remove bookmark" : "Save / Bookmark"}
                                style={item.isBookmarked ? { color: "#fbbf24", borderColor: "rgba(251, 191, 36, 0.4)" } : undefined}
                              >
                                <BookmarkIcon size={13} color={item.isBookmarked ? "#fbbf24" : undefined} />
                              </button>
                              <button
                                type="button"
                                className="disc-icon-btn"
                                onClick={(e) => handleToggleReviewed(item, e)}
                                title={item.isReviewed ? "Mark unreviewed" : "Mark reviewed"}
                                style={item.isReviewed ? { color: "var(--success-text, #34d399)" } : undefined}
                              >
                                <CheckCircleIcon size={13} color={item.isReviewed ? "var(--success-text, #34d399)" : undefined} />
                              </button>
                            </>
                          )}
                          {onNavigateToBrainstorm && (
                            <button
                              type="button"
                              className="disc-icon-btn"
                              onClick={(e) => handleTriggerBrainstorm(item, e)}
                              title="Open in Brainstorming Studio"
                            >
                              <BrainIcon size={13} color="var(--violet-soft)" />
                            </button>
                          )}
                          <button
                            type="button"
                            className="disc-icon-btn"
                            onClick={(e) => handleCopyCitation(item, e)}
                            title={
                              copiedId === item.id
                                ? "Copied citation!"
                                : "Copy discovery citation"
                            }
                          >
                            {copiedId === item.id ? (
                              <CheckCircleIcon
                                size={13}
                                color="var(--success-text, #34d399)"
                              />
                            ) : (
                              <CopyIcon size={13} />
                            )}
                          </button>
                          {!publicMode && (
                            <button
                              type="button"
                              className="disc-icon-btn"
                              onClick={(e) => handleSaveToIdeaVault(item, e)}
                              title="Save to Idea Vault"
                              disabled={savingIdeaId === item.id}
                            >
                              <SparklesIcon size={13} color="#fbbf24" />
                            </button>
                          )}
                          {onDeleteDiscovery && (
                            <button
                              type="button"
                              className="disc-icon-btn disc-icon-btn--danger"
                              onClick={(e) => handleDeleteItem(item, e)}
                              title="Delete this discovery"
                              disabled={isDeletingId === item.id}
                            >
                              <TrashIcon size={13} color="#ef4444" />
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
                      {(onBulkDeleteDiscoveries || onDeleteDiscovery) && (
                        <th style={{ width: 34 }}>
                          <input
                            type="checkbox"
                            checked={allOnPageSelected}
                            onChange={toggleSelectAllOnPage}
                            aria-label="Select all discoveries on current page"
                            style={{ accentColor: "var(--obsidian-accent, #a78bfa)", width: 15, height: 15, cursor: "pointer" }}
                          />
                        </th>
                      )}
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
                          {(onBulkDeleteDiscoveries || onDeleteDiscovery) && (
                            <td onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={selectedIds.has(item.id)}
                                onChange={(e) => toggleSelectItem(item.id, e)}
                                aria-label={`Select ${item.title}`}
                                style={{ accentColor: "var(--obsidian-accent, #a78bfa)", width: 15, height: 15, cursor: "pointer" }}
                              />
                            </td>
                          )}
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
                              {isDiscoveryToday(item.first_seen_at) && (
                                <span className="disc-badge-new disc-badge-new--today" style={{ fontSize: 9, padding: "1px 5px" }}>NEW TODAY</span>
                              )}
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
                              {!publicMode && (
                            <button
                              type="button"
                              className="disc-icon-btn"
                              onClick={(e) => handleSaveToIdeaVault(item, e)}
                              title="Save to Idea Vault"
                              disabled={savingIdeaId === item.id}
                            >
                              <SparklesIcon size={13} color="#fbbf24" />
                            </button>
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
            </>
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
                                gap: "0.4rem",
                              }}
                            >
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                  setSetupGuideExp(exp);
                                  setSetupGuideOs("macos");
                                  setCopiedStepIndex(null);
                                  setCopiedAllScript(false);
                                }}
                                title="Open Multi-OS Setup & Quickstart Guide (macOS, Linux, Windows, Docker)"
                              >
                                <TerminalIcon size={12} color="var(--cyan)" />
                                <span style={{ fontSize: "0.75rem", fontWeight: 600 }}>
                                  Setup Guide
                                </span>
                              </Button>

                              <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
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

                {!publicMode && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={async () => {
                      try {
                        await createKbDocument({
                          title: selectedItem.title,
                          category: formatCategoryLabel(selectedItem.category),
                          content: `# ${selectedItem.title}\n\n- **Category:** [[${formatCategoryLabel(selectedItem.category)}]]\n- **Source:** ${selectedItem.source}\n- **URL:** ${selectedItem.url}\n- **Score:** ${selectedItem.overall_score ?? "Unscored"}/100\n\n## Summary\n\n${selectedItem.description || "No summary provided."}\n`,
                          tags: [selectedItem.category, selectedItem.source].filter(Boolean),
                        });
                        toast.success(`Saved "${selectedItem.title}" to Knowledge Vault`);
                      } catch (err) {
                        toast.error(err?.message || "Failed to save to Knowledge Vault");
                      }
                    }}
                  >
                    <BookOpenIcon size={14} />
                    <span>Save to Vault</span>
                  </Button>
                )}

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
                      setSetupGuideExp({
                        repo_name: selectedItem.title,
                        repo_url: selectedItem.url,
                        primary_language: selectedItem.language,
                        description: selectedItem.description,
                        stage: "backlog",
                        checklist: {},
                      });
                      setSetupGuideOs("macos");
                      setCopiedStepIndex(null);
                      setCopiedAllScript(false);
                    }}
                    title="Open Multi-OS Setup & Quickstart Guide"
                  >
                    <TerminalIcon size={14} color="var(--cyan)" />
                    <span>Setup Guide</span>
                  </Button>
                )}

                {!publicMode && selectedItem.isRepo && (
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

                {!publicMode && isMcpItem(selectedItem) && (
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

                {!publicMode && selectedItem.isRepo && (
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

      {/* 9. Multi-OS Setup & Quickstart Guide Modal */}
      {setupGuideExp && (() => {
        const guide = getSetupGuide(setupGuideExp, setupGuideOs);
        const info = parseRepoInfo(setupGuideExp);
        const isClonedDone = !!(setupGuideExp.checklist?.cloned);

        const handleCopyCode = (text, idx) => {
          navigator.clipboard.writeText(text);
          setCopiedStepIndex(idx);
          toast.success("Command copied to clipboard!");
          setTimeout(() => setCopiedStepIndex(null), 2000);
        };

        const handleCopyAll = () => {
          navigator.clipboard.writeText(guide.allCommandsScript);
          setCopiedAllScript(true);
          toast.success(`Copied all ${guide.osName} setup commands!`);
          setTimeout(() => setCopiedAllScript(false), 2200);
        };

        const handleAdvanceStage = async () => {
          if (!setupGuideExp.id) return;
          setIsMarkingStageProgress(true);
          try {
            await handleUpdateExperimentChecklist(setupGuideExp.id, "cloned", true);
            if (setupGuideExp.stage === "backlog") {
              await handleUpdateExperimentStage(setupGuideExp.id, "cloned");
            }
            setSetupGuideExp((prev) => ({
              ...prev,
              stage: prev.stage === "backlog" ? "cloned" : prev.stage,
              checklist: { ...(prev.checklist || {}), cloned: true },
            }));
            toast.success(`"Clone repo & setup env" marked complete! Moved to "Cloned & Local" stage.`, {
              title: "Setup Verified",
            });
          } catch (err) {
            toast.error(err.message || "Failed to update experiment progress");
          } finally {
            setIsMarkingStageProgress(false);
          }
        };

        return (
          <div
            className="lab-modal-backdrop"
            onClick={() => setSetupGuideExp(null)}
          >
            <div
              className="lab-modal disc-modal disc-modal--setup-guide"
              role="dialog"
              aria-modal="true"
              aria-labelledby="setup-guide-modal-title"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header Top */}
              <div className="disc-modal__top">
                <div className="disc-modal__badges">
                  <Pill tone="cyan">
                    <TerminalIcon size={13} />
                    <span>Setup & Quickstart Guide</span>
                  </Pill>
                  <Pill tone="neutral">
                    <span>{info.language}</span>
                  </Pill>
                  {setupGuideExp.stage && (
                    <Pill tone={setupGuideExp.stage === "cloned" ? "cyan" : "amber"}>
                      Stage: {setupGuideExp.stage}
                    </Pill>
                  )}
                  {info.isBrowserOrQA && (
                    <Pill tone="violet">Browser / QA Tool</Pill>
                  )}
                  {info.isAgentOrLLM && (
                    <Pill tone="violet">AI / Agentic Stack</Pill>
                  )}
                </div>

                <Button
                  variant="ghost"
                  size="sm"
                  pill
                  onClick={() => setSetupGuideExp(null)}
                  aria-label="Close setup guide"
                >
                  <XIcon size={16} />
                </Button>
              </div>

              {/* Title & Description */}
              <div>
                <h2
                  id="setup-guide-modal-title"
                  className="disc-modal__title"
                  style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}
                >
                  <span>{info.rawName || info.folderName}</span>
                </h2>
                <p className="disc-modal__summary" style={{ marginTop: 8, marginBottom: 0 }}>
                  {setupGuideExp.description || "Follow these reproducible, copy-paste terminal steps to clone, configure virtual environment, and run this repository on your workstation."}
                </p>
              </div>

              {/* OS Selection Ribbon */}
              <div className="disc-setup__os-bar">
                <div className="disc-setup__os-tabs">
                  {[
                    { id: "macos", label: "macOS", icon: "🍏", hint: "brew / zsh" },
                    { id: "linux", label: "Linux", icon: "🐧", hint: "apt / bash" },
                    { id: "windows", label: "Windows", icon: "🪟", hint: "PowerShell" },
                    { id: "docker", label: "Docker", icon: "🐳", hint: "Container" },
                  ].map((osItem) => (
                    <button
                      key={osItem.id}
                      type="button"
                      className={`disc-setup__os-btn ${setupGuideOs === osItem.id ? "is-active" : ""}`}
                      onClick={() => setSetupGuideOs(osItem.id)}
                    >
                      <span>{osItem.icon}</span>
                      <span>{osItem.label}</span>
                      <span style={{ fontSize: "10.5px", opacity: 0.75 }}>({osItem.hint})</span>
                    </button>
                  ))}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleCopyAll}
                    title={`Copy complete terminal script for ${guide.osName}`}
                  >
                    {copiedAllScript ? (
                      <CheckCircleIcon size={13} color="var(--success-text)" />
                    ) : (
                      <CopyIcon size={13} />
                    )}
                    <span>{copiedAllScript ? `Copied ${guide.osName} Script!` : `Copy All (${guide.osName})`}</span>
                  </Button>

                  {setupGuideExp.id && (
                    <Button
                      variant={isClonedDone ? "secondary" : "success"}
                      size="sm"
                      onClick={handleAdvanceStage}
                      loading={isMarkingStageProgress}
                      disabled={isClonedDone}
                      title={isClonedDone ? "Already marked cloned" : "Mark checklist item 'Clone repo & setup env' as done and advance to Cloned & Local"}
                    >
                      {isClonedDone ? (
                        <>
                          <CheckCircleIcon size={13} color="var(--success-text)" />
                          <span>Cloned & Local</span>
                        </>
                      ) : (
                        <>
                          <span>✓ Mark Setup Done</span>
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </div>

              {/* Step-by-Step Instructions */}
              <div className="disc-setup__step-list">
                {guide.steps.map((st, idx) => (
                  <div key={st.step} className="disc-setup__step-card">
                    <div className="disc-setup__step-header">
                      <span className="disc-setup__step-num">Step {st.step}</span>
                      <span className="disc-setup__step-title">{st.title}</span>
                    </div>

                    <div className="disc-setup__step-desc">{st.explanation}</div>

                    <div className="disc-setup__terminal">
                      <div className="disc-setup__terminal-bar">
                        <span>{guide.shell}</span>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleCopyCode(st.command, idx)}
                          style={{ padding: "2px 8px", fontSize: "11px", height: "auto" }}
                        >
                          {copiedStepIndex === idx ? (
                            <>
                              <CheckCircleIcon size={12} color="var(--success-text)" />
                              <span style={{ color: "var(--success-text)" }}>Copied</span>
                            </>
                          ) : (
                            <>
                              <CopyIcon size={12} />
                              <span>Copy</span>
                            </>
                          )}
                        </Button>
                      </div>
                      <pre className="disc-setup__terminal-code">
                        <code>{st.command}</code>
                      </pre>
                    </div>

                    {st.tip && (
                      <div className="disc-setup__step-tip">
                        <span>💡</span>
                        <span>{st.tip}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Troubleshooting / Gotchas */}
              {guide.troubleshooting && guide.troubleshooting.length > 0 && (
                <div className="disc-setup__troubleshoot">
                  <div className="disc-setup__troubleshoot-title">
                    <span>⚠️</span>
                    <span>{guide.osName} Gotchas & Quick Fixes</span>
                  </div>
                  <ul className="disc-setup__troubleshoot-list">
                    {guide.troubleshooting.map((item, tIdx) => (
                      <li key={tIdx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Footer */}
              <div className="disc-modal__footer">
                <a
                  href={info.url}
                  target="_blank"
                  rel="noreferrer"
                  className="ui-btn ui-btn--ghost ui-btn--sm"
                >
                  <GithubIcon size={14} />
                  <span>View Repository on GitHub</span>
                  <ExternalLinkIcon size={12} />
                </a>

                <div className="disc-modal__footer-right">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      handleDeepInvestigation({
                        title: info.rawName,
                        url: info.url,
                        source: "github",
                        isRepo: true,
                        language: info.language,
                        description: setupGuideExp.description,
                      });
                    }}
                  >
                    <SparklesIcon size={14} color="var(--cyan)" />
                    <span>Deep Architecture Dossier</span>
                  </Button>

                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setSetupGuideExp(null)}
                  >
                    <span>Close</span>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Topic Clusters Drawer */}
      {showClusters && topicClusters.length > 0 && (
        <div
          className="disc-modal-backdrop"
          onClick={() => setShowClusters(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Topic Velocity Clusters"
        >
          <div
            className="disc-modal"
            style={{ maxWidth: "820px" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="disc-modal__header">
              <div>
                <h2 className="disc-modal__title">Topic &amp; Velocity Clusters</h2>
                <p style={{ margin: "0.25rem 0 0", fontSize: "0.82rem", color: "var(--text-muted)" }}>
                  Emerging themes ranked by 7-day discovery velocity and star surges. Click a cluster to search.
                </p>
              </div>
              <button
                type="button"
                className="disc-icon-btn"
                onClick={() => setShowClusters(false)}
                aria-label="Close topic clusters"
              >
                <XIcon size={16} />
              </button>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))",
                gap: "0.75rem",
                padding: "1rem 1.25rem",
                maxHeight: "65vh",
                overflowY: "auto",
              }}
            >
              {topicClusters.map((cluster) => (
                <div
                  key={cluster.slug}
                  onClick={() => {
                    const kw = cluster.label.split("&")[0].trim();
                    setSearch(kw);
                    setShowClusters(false);
                    semanticSearchDiscoveries(kw, 40)
                      .then((res) => setSemanticResults(res?.items || []))
                      .catch(() => {});
                  }}
                  style={{
                    cursor: "pointer",
                    padding: "0.85rem",
                    borderRadius: "12px",
                    background: "rgba(28, 30, 38, 0.85)",
                    border: "1px solid var(--border-subtle, #30323a)",
                  }}
                >
                  <div style={{ fontWeight: 600, fontSize: "0.9rem", marginBottom: "0.35rem" }}>
                    {cluster.label}
                  </div>
                  <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", marginBottom: "0.5rem" }}>
                    <Pill tone="violet" size="sm">{cluster.total_count} items</Pill>
                    <Pill tone="green" size="sm">+{cluster.new_7d_count} (7d)</Pill>
                    {cluster.surge_count > 0 && (
                      <Pill tone="amber" size="sm">🔥 {cluster.surge_count} surges</Pill>
                    )}
                  </div>
                  <div style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>
                    Avg score: <strong>{cluster.avg_score}</strong>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Side-by-Side Comparison Matrix Modal */}
      {compareModalData && (
        <div
          className="disc-modal-backdrop"
          onClick={() => setCompareModalData(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Discovery Comparison Matrix"
        >
          <div
            className="disc-modal"
            style={{ maxWidth: "960px" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="disc-modal__header">
              <div>
                <h2 className="disc-modal__title">Side-by-Side Comparison Matrix</h2>
                <p style={{ margin: "0.25rem 0 0", fontSize: "0.82rem", color: "var(--text-muted)" }}>
                  Comparing {compareModalData.count} selected discoveries across quality, stack fit, and effort.
                </p>
              </div>
              <button
                type="button"
                className="disc-icon-btn"
                onClick={() => setCompareModalData(null)}
                aria-label="Close comparison modal"
              >
                <XIcon size={16} />
              </button>
            </div>
            <div style={{ padding: "1rem 1.25rem", overflowX: "auto" }}>
              <table className="disc-table" style={{ width: "100%" }}>
                <thead>
                  <tr>
                    <th>Metric</th>
                    {(compareModalData.items || []).map((c) => (
                      <th key={c.id}>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
                          <span>{c.title}</span>
                          {compareModalData.recommended_id === c.id && (
                            <Pill tone="green" size="sm">Top Pick</Pill>
                          )}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><strong>Overall Score</strong></td>
                    {(compareModalData.items || []).map((c) => (
                      <td key={c.id}>{Math.round(c.overall_score || 0)}/100</td>
                    ))}
                  </tr>
                  <tr>
                    <td><strong>Stack / Language</strong></td>
                    {(compareModalData.items || []).map((c) => (
                      <td key={c.id}>{c.language}</td>
                    ))}
                  </tr>
                  <tr>
                    <td><strong>Stars / Forks</strong></td>
                    {(compareModalData.items || []).map((c) => (
                      <td key={c.id}>{c.stars.toLocaleString()} ★ / {c.forks.toLocaleString()}</td>
                    ))}
                  </tr>
                  <tr>
                    <td><strong>Integration Effort</strong></td>
                    {(compareModalData.items || []).map((c) => (
                      <td key={c.id}>{c.integration_effort}</td>
                    ))}
                  </tr>
                  <tr>
                    <td><strong>Personalized Fit</strong></td>
                    {(compareModalData.items || []).map((c) => (
                      <td key={c.id}>
                        {c.fit_match?.fit_score ? `${Math.round(c.fit_match.fit_score)}%` : "—"}
                        {c.fit_match?.reason ? ` (${c.fit_match.reason})` : ""}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td><strong>Install Command</strong></td>
                    {(compareModalData.items || []).map((c) => (
                      <td key={c.id} style={{ fontFamily: "var(--font-mono, monospace)", fontSize: "0.75rem" }}>
                        {c.install_snippet?.command || "—"}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
