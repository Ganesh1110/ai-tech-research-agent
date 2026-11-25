"""Phase 6.2/6.4 — Discovery manager: dedup, scoring, storage.

Handles deduplication of discovered items across cycles, compute
relevance scores, and persist new discoveries to the database.
"""

import logging
import math
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import select

from app.config import settings
from app.database.db import SessionLocal
from app.database.models import (
    DeletedDiscovery,
    DiscoveredItem,
    DiscoveryScore,
)
from app.services.feedback_learning import discovery_weights

logger = logging.getLogger(__name__)

# Scoring factor weights (total = 100)

WEIGHT_RELEVANCE = 30

WEIGHT_NOVELTY = 20

WEIGHT_TECHNICAL_USEFULNESS = 20

WEIGHT_MATURITY = 15

WEIGHT_APPLICATION_VALUE = 15

# Recommendation level thresholds

THRESHOLD_HIGH = 85

THRESHOLD_WORTH_INVESTIGATING = 70

THRESHOLD_KEEP = 50


class DiscoveryManager:

    """Manages discovered items: dedup, score, store, recommend."""

    def __init__(self):

        self.seen_keys: set = set()

        self.weights = discovery_weights()

    # ---- dedup & tracking ----------------------------------------------

    def is_duplicate(
        self,
        external_id: str,
        source: str,
        item_data: Optional[Dict[str, Any]] = None,
    ) -> bool:
        """Check if an item with this external_id+source already exists.

        Also tracks repository history, star changes, and major new releases.
        """
        key = f"{source}:{external_id}"
        now = datetime.now(timezone.utc)

        with SessionLocal() as db:
            tombstone = db.execute(
                select(DeletedDiscovery.id).where(
                    DeletedDiscovery.external_id == external_id,
                    DeletedDiscovery.source == source,
                )
            ).scalar_one_or_none()
            if tombstone is not None:
                return True

            stmt = select(DiscoveredItem).where(
                DiscoveredItem.external_id == external_id,
                DiscoveredItem.source == source,
            )
            existing = db.execute(stmt).scalar_one_or_none()

            if existing:
                item = db.get(DiscoveredItem, existing.id)
                if item:
                    item.last_checked_at = now

                    # Meaningful change detection: stars surge or new release
                    if item_data:
                        old_meta = dict(item.metadata_json or {})
                        new_meta = dict(item_data.get("metadata") or {})
                        old_stars = int(old_meta.get("stars") or 0)
                        new_stars = int(new_meta.get("stars") or 0)
                        old_tag = old_meta.get("tag_name") or old_meta.get("latest_release")
                        new_tag = new_meta.get("tag_name") or new_meta.get("latest_release")

                        changes = []
                        if new_stars and old_stars and (new_stars - old_stars >= 50 or (new_stars - old_stars) / max(old_stars, 1) >= 0.20):
                            changes.append(f"Star surge: {old_stars} -> {new_stars} (+{new_stars - old_stars} stars)")
                        if new_tag and old_tag and new_tag != old_tag:
                            changes.append(f"Major release update: {old_tag} -> {new_tag}")

                        if changes:
                            item.last_changed_at = now
                            change_log = old_meta.get("change_log", [])
                            change_log.append({
                                "detected_at": now.isoformat(),
                                "changes": changes,
                            })
                            old_meta["change_log"] = change_log
                            old_meta["stars"] = new_stars or old_stars
                            if new_tag:
                                old_meta["latest_release"] = new_tag
                            item.metadata_json = old_meta

                            # Re-score previously discovered item with new activity
                            try:
                                updated_scores = self.score_item(item_data)
                                item.overall_score = updated_scores["overall"]
                            except Exception:
                                pass

                    db.commit()

                return True

        self.seen_keys.add(key)
        return False

    # ---- scoring -------------------------------------------------------

    def score_item(

        self,

        item_data: Dict[str, Any],

    ) -> Dict[str, float]:

        """Compute factor scores and overall score (0-100)."""

        relevance = self._score_relevance(item_data)

        novelty = self._score_novelty(item_data)

        technical = self._score_technical_usefulness(item_data)

        maturity = self._score_maturity(item_data)

        application = self._score_application_value(item_data)

        overall = round(

            (relevance * self.weights["relevance"]

             + novelty * self.weights["novelty"]

             + technical * self.weights["technical_usefulness"]

             + maturity * self.weights["maturity"]

             + application * self.weights["application_value"])

            / 100.0,

            2,

        )

        return {

            "relevance": round(relevance, 2),

            "novelty": round(novelty, 2),

            "technical_usefulness": round(technical, 2),

            "maturity": round(maturity, 2),

            "application_value": round(application, 2),

            "overall": overall,

        }

    @staticmethod
    def _extract_text_corpus(data: Dict[str, Any]) -> tuple[str, Dict[str, Any]]:
        metadata = data.get("metadata") or {}
        topics = [str(t).lower() for t in (metadata.get("topics") or [])]
        lang = str(metadata.get("language") or "").lower()
        title = str(data.get("title") or "").lower()
        desc = str(data.get("description") or "").lower()
        cat = str(data.get("category") or "").lower()
        analysis = metadata.get("analysis") or {}
        analysis_text = f"{analysis.get('problem_solved', '')} {analysis.get('architecture', '')} {' '.join(analysis.get('standout_features', []))}".lower()
        corpus = f"{title} {desc} {cat} {lang} {' '.join(topics)} {analysis_text}".lower()
        return corpus, metadata

    @staticmethod
    def _score_relevance(data: Dict[str, Any]) -> float:
        """Relevance across the 14 AI & open-source target categories (0-100)."""
        corpus, metadata = DiscoveryManager._extract_text_corpus(data)
        ai_terms = [
            "llm", "ai", "agent", "mcp", "model", "inference", "quantization",
            "fine-tun", "transformer", "neural", "generative", "copilot",
            "assistant", "automation", "workflow", "tool", "framework",
            "library", "sdk", "api", "rag", "knowledge graph", "coding agent",
            "voice", "stt", "tts", "browser", "computer use", "react native",
            "open source", "explainer", "gguf", "vllm", "ollama", "memory",
            "deepseek", "onnx", "runtime", "orchestration", "multi-agent",
        ]
        hits = sum(1 for t in ai_terms if t in corpus)
        base = min(hits / 4.0 * 100.0, 100.0)
        cat = str(data.get("category") or "").lower()
        if cat and cat not in ("general", "none"):
            base = min(100.0, max(base, 60.0))
        return base

    @staticmethod
    def _score_novelty(data: Dict[str, Any]) -> float:
        """Technical innovation, novelty, architectural uniqueness, and star velocity (0-100)."""
        corpus, metadata = DiscoveryManager._extract_text_corpus(data)
        innovation_terms = [
            "new", "latest", "2026", "2025", "v2", "v3", "beta", "preview",
            "announce", "launch", "release", "introducing", "first",
            "simd", "zero-dependency", "quantization", "gguf", "mcp", "dag",
            "multi-agent", "graphrag", "webgpu", "wasm", "self-healing",
            "real-time", "explainer", "interactive", "visual", "deepseek",
            "inference", "engine", "runtime", "memory", "state machine",
        ]
        hits = sum(1 for t in innovation_terms if t in corpus)
        text_score = min(hits / 3.0 * 100.0, 100.0)

        stars = int(metadata.get("stars") or 0)
        landmark_score = min(90.0, 18.0 * math.log10(max(stars, 1))) if stars >= 5000 else 0.0

        try:
            stars_per_day = max(float(metadata.get("average_stars_per_day_since_creation") or 0), 0.0)
        except (TypeError, ValueError):
            stars_per_day = 0.0
        velocity_score = min(100.0, 20.0 * math.log1p(stars_per_day))

        emerging_bonus = 20.0 if (15 <= stars <= 500 and hits >= 2) else 0.0
        return min(100.0, max(text_score + emerging_bonus, velocity_score, landmark_score))

    @staticmethod
    def _score_technical_usefulness(data: Dict[str, Any]) -> float:
        """Practical usefulness, implementation quality, and developer ergonomics (0-100)."""
        corpus, metadata = DiscoveryManager._extract_text_corpus(data)
        usefulness_terms = [
            "python", "javascript", "typescript", "go", "rust", "c++", "c", "api",
            "sdk", "library", "framework", "integration", "server", "client",
            "tool", "utility", "open source", "cli", "drop-in", "docker",
            "standalone", "production-ready", "modular", "inference", "runtime",
            "engine", "pipeline", "benchmark", "bindings", "gpu", "cpu",
        ]
        hits = sum(1 for t in usefulness_terms if t in corpus)
        score = min(hits / 4.0 * 100.0, 100.0)

        stars = int(metadata.get("stars") or 0)
        if stars >= 5000:
            score = max(score, 75.0)
        elif stars >= 1000:
            score = max(score, 60.0)

        if metadata.get("license"):
            score = min(100.0, score + 10.0)
        if metadata.get("language"):
            score = min(100.0, score + 10.0)
        return min(100.0, score)

    @staticmethod
    def _score_maturity(data: Dict[str, Any]) -> float:
        """Project maturity, community adoption, and maintenance status (0-100)."""
        corpus, metadata = DiscoveryManager._extract_text_corpus(data)
        mature_terms = [
            "stable", "production", "v1", "v2", "v3", "maintained",
            "active", "documentation", "docs", "stars", "forks",
            "release", "tested", "benchmark", "specification", "rfc",
        ]
        hits = sum(1 for t in mature_terms if t in corpus)
        base_score = min(hits / 3.0 * 100.0, 100.0)
        if metadata.get("official_site"):
            base_score = max(base_score, 65.0)

        stars = int(metadata.get("stars") or 0)
        forks = int(metadata.get("forks") or 0)

        if stars > 0:
            star_score = min(95.0, max(20.0, 15.0 + 16.0 * math.log10(stars)))
        else:
            star_score = 0.0

        if forks > 0:
            fork_score = min(30.0, 8.0 * math.log10(forks))
        else:
            fork_score = 0.0

        adoption_score = min(100.0, star_score + fork_score * 0.2)
        return min(100.0, max(base_score, adoption_score, (base_score * 0.3 + adoption_score * 0.7)))

    @staticmethod
    def _score_application_value(data: Dict[str, Any]) -> float:
        """Potential application value and integration feasibility (0-100)."""
        corpus, metadata = DiscoveryManager._extract_text_corpus(data)
        value_terms = [
            "integration", "plugin", "extension", "automation", "deployment",
            "monitoring", "security", "performance", "scalability", "local",
            "research", "analysis", "development", "building", "workflow",
            "agent", "orchestration", "drop-in", "self-hosted", "app", "ui",
            "visualization", "chat", "copilot", "developer tools", "inference",
        ]
        hits = sum(1 for t in value_terms if t in corpus)
        score = min(hits / 4.0 * 100.0, 100.0)

        stars = int(metadata.get("stars") or 0)
        if stars >= 10000:
            score = max(score, 80.0)
        elif stars >= 2000:
            score = max(score, 65.0)

        return min(100.0, score)

    # ---- store ---------------------------------------------------------

    def store_discovered_item(

        self,

        cycle_id: int,

        category: str,

        item_data: Dict[str, Any],

        scores: Dict[str, float],

    ) -> Optional[DiscoveredItem]:

        """Store a new discovered item and its scores."""

        with SessionLocal() as db:

            tombstone = db.execute(
                select(DeletedDiscovery.id).where(
                    DeletedDiscovery.external_id == item_data["external_id"],
                    DeletedDiscovery.source == item_data["source"],
                )
            ).scalar_one_or_none()
            if tombstone is not None:
                return None

            item = DiscoveredItem(

                external_id=item_data["external_id"],

                source=item_data["source"],

                title=item_data["title"],

                description=item_data.get("description", ""),

                url=item_data["url"],

                category=category,

                metadata_json=item_data.get("metadata", {}),

                overall_score=scores["overall"],

            )

            db.add(item)

            db.flush()

            score = DiscoveryScore(

                discovered_item_id=item.id,

                relevance_score=scores["relevance"],

                novelty_score=scores["novelty"],

                technical_usefulness_score=scores["technical_usefulness"],

                maturity_score=scores["maturity"],

                application_value_score=scores["application_value"],

                overall_score=scores["overall"],

            )

            db.add(score)

            db.commit()

            db.refresh(item)

            return item

    # ---- top items -----------------------------------------------------

    def get_top_items(
        self,
        limit: int = 20,
        min_score: float = 0.0,
        source: Optional[str] = None,
        category: Optional[str] = None,
        sort_by: Optional[str] = None,
        search: Optional[str] = None,
        momentum_only: bool = False,
    ) -> List[Dict[str, Any]]:
        from sqlalchemy import func, or_

        with SessionLocal() as db:
            conditions = [
                (DiscoveredItem.overall_score.isnot(None)),
                (DiscoveredItem.overall_score >= min_score),
                (DiscoveredItem.category != "datasets"),
            ]
            if getattr(settings, "DISABLE_ARXIV_PRIMARY_DISCOVERY", True):
                conditions.append(DiscoveredItem.source != "arxiv")

            if source and source != "all":
                conditions.append(DiscoveredItem.source == source)
            if category and category != "all":
                conditions.append(DiscoveredItem.category == category)
            if momentum_only:
                conditions.append(DiscoveredItem.last_changed_at.isnot(None))

            if search and search.strip():
                clean_terms = [w.strip() for w in search.strip().split() if len(w.strip()) > 1]
                for term in clean_terms:
                    conditions.append(
                        or_(
                            DiscoveredItem.title.ilike(f"%{term}%"),
                            DiscoveredItem.description.ilike(f"%{term}%"),
                            DiscoveredItem.category.ilike(f"%{term}%"),
                        )
                    )

            if sort_by == "newest":
                order_clause = DiscoveredItem.first_seen_at.desc()
            elif sort_by == "momentum":
                order_clause = DiscoveredItem.last_changed_at.desc()
            elif sort_by == "score_asc":
                order_clause = DiscoveredItem.overall_score.asc()
            else:
                order_clause = DiscoveredItem.overall_score.desc()

            # If no specific source/category is filtered, ensure diverse multi-source inclusion
            # so high-volume GitHub repositories do not crowd out RSS feeds, Websites & Apps, or Ethical Hacking
            if (not source or source == "all") and (limit and limit > 0):
                rss_count = db.query(func.count(DiscoveredItem.id)).filter(
                    *conditions, DiscoveredItem.source == "rss"
                ).scalar() or 0
                apps_count = (
                    db.query(func.count(DiscoveredItem.id)).filter(
                        *conditions, DiscoveredItem.category == "applications"
                    ).scalar() or 0
                    if (not category or category == "all")
                    else 0
                )
                sec_count = (
                    db.query(func.count(DiscoveredItem.id)).filter(
                        *conditions, DiscoveredItem.category == "ethical_hacking"
                    ).scalar() or 0
                    if (not category or category == "all")
                    else 0
                )

                if rss_count > 0 or apps_count > 0 or sec_count > 0:
                    rss_quota = min(max(limit // 5, 10), rss_count) if rss_count > 0 else 0
                    apps_quota = min(max(limit // 5, 12), apps_count) if apps_count > 0 else 0
                    sec_quota = min(max(limit // 8, 8), sec_count) if sec_count > 0 else 0
                    main_quota = max(limit - rss_quota - apps_quota - sec_quota, 1)

                    reserved_rows = []
                    seen_ids = set()

                    def _add_rows(q_rows):
                        for r in q_rows:
                            if r.id not in seen_ids:
                                seen_ids.add(r.id)
                                reserved_rows.append(r)

                    if apps_quota > 0:
                        _add_rows(
                            db.execute(
                                select(DiscoveredItem)
                                .where(*conditions, DiscoveredItem.category == "applications")
                                .order_by(order_clause)
                                .limit(apps_quota)
                            ).scalars().all()
                        )
                    if sec_quota > 0:
                        _add_rows(
                            db.execute(
                                select(DiscoveredItem)
                                .where(*conditions, DiscoveredItem.category == "ethical_hacking")
                                .order_by(order_clause)
                                .limit(sec_quota)
                            ).scalars().all()
                        )
                    if rss_quota > 0:
                        _add_rows(
                            db.execute(
                                select(DiscoveredItem)
                                .where(*conditions, DiscoveredItem.source == "rss")
                                .order_by(order_clause)
                                .limit(rss_quota)
                            ).scalars().all()
                        )

                    main_rows = db.execute(
                        select(DiscoveredItem)
                        .where(
                            *conditions,
                            DiscoveredItem.source != "rss",
                            DiscoveredItem.category.notin_(["applications", "ethical_hacking"]),
                        )
                        .order_by(order_clause)
                        .limit(main_quota)
                    ).scalars().all()
                    _add_rows(main_rows)

                    combined = reserved_rows
                    if sort_by == "newest":
                        combined.sort(
                            key=lambda r: r.first_seen_at or datetime.min.replace(tzinfo=timezone.utc),
                            reverse=True,
                        )
                    elif sort_by == "score_asc":
                        combined.sort(key=lambda r: r.overall_score or 0.0)
                    else:
                        combined.sort(key=lambda r: r.overall_score or 0.0, reverse=True)
                    rows = combined[:limit]
                else:
                    stmt = select(DiscoveredItem).where(*conditions).order_by(order_clause).limit(limit)
                    rows = db.execute(stmt).scalars().all()
            else:
                stmt = select(DiscoveredItem).where(*conditions).order_by(order_clause)
                if limit and limit > 0:
                    stmt = stmt.limit(limit)
                rows = db.execute(stmt).scalars().all()

            return [

                {

                    "id": r.id,

                    "external_id": r.external_id,

                    "source": r.source,

                    "title": r.title,

                    "description": r.description,

                    "url": r.url,

                    "category": r.category,

                    "overall_score": r.overall_score,

                    "recommendation_level": r.recommendation_level,
                    "feedback_vote": r.feedback_vote,
                    "metadata": r.metadata_json or {},

                    "first_seen_at": r.first_seen_at.isoformat()

                    if r.first_seen_at else None,

                    "last_changed_at": r.last_changed_at.isoformat()

                    if r.last_changed_at else None,

                }

                for r in rows

            ]

    def ingest_live_search(self, query: str, limit: int = 15) -> Dict[str, Any]:
        """Perform on-demand live search on GitHub and web sources, evaluate, and persist new items."""
        from app.collectors.github import search_github_live
        from app.services.search_engine import SearchEngineService

        clean_query = query.strip()
        if not clean_query:
            return {"query": query, "new_count": 0, "total_found": 0, "items": []}

        # 1. GitHub Live Search
        github_items = search_github_live(clean_query, limit=limit)

        # 2. Web search fallback / complementary
        web_items = []
        try:
            se = SearchEngineService()
            web_results = se.search_web(clean_query, limit=5, focus="code")
            for w in web_results:
                w_url = w.get("url")
                if not w_url or "github.com" in w_url:
                    continue
                web_items.append({
                    "external_id": w_url,
                    "title": w.get("title") or clean_query,
                    "url": w_url,
                    "description": w.get("snippet") or w.get("content") or "",
                    "source": "web",
                    "category": "developer_tools",
                    "published_at": datetime.now(timezone.utc),
                    "metadata": {
                        "domain": w.get("domain", ""),
                        "author": w.get("author", ""),
                    },
                })
        except Exception as e:
            logger.debug(f"[LIVE SEARCH WEB] {e}")

        all_candidates = github_items + web_items
        new_stored = []

        for candidate in all_candidates:
            ext_id = candidate.get("external_id")
            source = candidate.get("source", "github")
            if not ext_id:
                continue

            scores = self.score_item(candidate)
            is_dup = self.is_duplicate(ext_id, source, candidate)

            if not is_dup:
                stored = self.store_discovered_item(
                    cycle_id=0,
                    category=candidate.get("category", "developer_tools"),
                    item_data=candidate,
                    scores=scores,
                )
                if stored:
                    new_stored.append(stored)

        logger.info(
            f"[LIVE SEARCH] '{clean_query}' yielded {len(all_candidates)} items, "
            f"{len(new_stored)} new discoveries persisted."
        )

        matching_items = []
        with SessionLocal() as db:
            ext_ids = [c["external_id"] for c in all_candidates if c.get("external_id")]
            if ext_ids:
                rows = db.query(DiscoveredItem).filter(DiscoveredItem.external_id.in_(ext_ids)).all()
                for r in rows:
                    matching_items.append({
                        "id": r.id,
                        "external_id": r.external_id,
                        "source": r.source,
                        "title": r.title,
                        "description": r.description,
                        "url": r.url,
                        "category": r.category,
                        "overall_score": r.overall_score,
                        "recommendation_level": r.recommendation_level,
                        "feedback_vote": r.feedback_vote,
                        "metadata": r.metadata_json or {},
                        "first_seen_at": r.first_seen_at.isoformat() if r.first_seen_at else None,
                    })

        return {
            "query": clean_query,
            "new_count": len(new_stored),
            "total_found": len(all_candidates),
            "stored_ids": [s.id for s in new_stored],
            "items": matching_items,
        }


__all__ = [

    "DiscoveryManager",

    "WEIGHT_RELEVANCE",

    "WEIGHT_NOVELTY",

    "WEIGHT_TECHNICAL_USEFULNESS",

    "WEIGHT_MATURITY",

    "WEIGHT_APPLICATION_VALUE",

]
