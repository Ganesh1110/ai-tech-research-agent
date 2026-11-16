"""Phase 6.5 — Recommendation engine & 10-Point Recommendation Formatter.

Assigns recommendation levels to discovered items based on 0-100 overall score:
- 90-100: Exceptional / Must Explore
- 75-89:  Highly Interesting
- 60-74:  Worth Exploring
- 40-59:  Monitor
- Below 40: Low Priority

Also formats recommendations into the structured 10-point format.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from app.config import settings
from app.database.db import SessionLocal
from app.database.models import DiscoveredItem, Recommendation


class RecommendationEngine:

    """Assigns recommendation levels, generates recommendations, and formats 10-point reports."""

    # Canonical 5 tiers
    LEVEL_EXCEPTIONAL = "exceptional"
    LEVEL_HIGHLY_INTERESTING = "highly_interesting"
    LEVEL_WORTH_EXPLORING = "worth_exploring"
    LEVEL_MONITOR = "monitor"
    LEVEL_LOW_PRIORITY = "low_priority"

    # Backward compatibility aliases
    LEVEL_HIGH_PRIORITY = "high_priority"
    LEVEL_WORTH_INVESTIGATING = "worth_investigating"
    LEVEL_KEEP = "keep_in_kb"

    LEVEL_LABELS = {
        LEVEL_EXCEPTIONAL: "Exceptional / Must Explore",
        LEVEL_HIGHLY_INTERESTING: "Highly Interesting",
        LEVEL_WORTH_EXPLORING: "Worth Exploring",
        LEVEL_MONITOR: "Monitor",
        LEVEL_LOW_PRIORITY: "Low Priority",
        LEVEL_HIGH_PRIORITY: "Highly Interesting",
        LEVEL_WORTH_INVESTIGATING: "Worth Exploring",
        LEVEL_KEEP: "Monitor",
    }

    LEVEL_ALIASES = {
        "high_priority": ["high_priority", "exceptional", "highly_interesting"],
        "worth_investigating": ["worth_investigating", "worth_exploring"],
        "keep_in_kb": ["keep_in_kb", "monitor"],
    }

    LEVELS = [
        LEVEL_EXCEPTIONAL,
        LEVEL_HIGHLY_INTERESTING,
        LEVEL_WORTH_EXPLORING,
        LEVEL_MONITOR,
        LEVEL_LOW_PRIORITY,
        LEVEL_HIGH_PRIORITY,
        LEVEL_WORTH_INVESTIGATING,
        LEVEL_KEEP,
    ]

    def classify(self, overall_score: float) -> str:
        """Classify repository by overall intelligence score (0-100)."""
        if overall_score >= 90:
            return self.LEVEL_EXCEPTIONAL
        if overall_score >= 75:
            return self.LEVEL_HIGHLY_INTERESTING
        if overall_score >= 60:
            return self.LEVEL_WORTH_EXPLORING
        if overall_score >= 40:
            return self.LEVEL_MONITOR
        return self.LEVEL_LOW_PRIORITY

    def recommend(
        self,
        discovered_item_id: int,
        overall_score: float,
        factor_scores: Optional[Dict[str, float]] = None,
    ) -> Recommendation:
        """Create and persist a recommendation for a discovered item."""
        level = self.classify(overall_score)
        reason = self._build_reason(overall_score, factor_scores or {})
        action = self._suggest_action(level)
        confidence = self._confidence(overall_score)

        with SessionLocal() as db:
            rec = Recommendation(
                discovered_item_id=discovered_item_id,
                recommendation_level=level,
                reason=reason,
                suggested_action=action,
                confidence=confidence,
            )
            db.add(rec)

            item = db.get(DiscoveredItem, discovered_item_id)
            if item:
                item.recommendation_level = level

            db.commit()
            db.refresh(rec)
            return rec

    def get_recommendations(
        self,
        level: Optional[str] = None,
        limit: int = 50,
    ) -> List[Dict[str, Any]]:
        with SessionLocal() as db:
            from sqlalchemy import desc, select

            stmt = (
                select(Recommendation, DiscoveredItem.title, DiscoveredItem.source)
                .outerjoin(
                    DiscoveredItem,
                    Recommendation.discovered_item_id == DiscoveredItem.id,
                )
            )

            if level:
                allowed_levels = self.LEVEL_ALIASES.get(level, [level])
                stmt = stmt.where(Recommendation.recommendation_level.in_(allowed_levels))

            stmt = stmt.order_by(desc(Recommendation.created_at)).limit(limit)
            rows = db.execute(stmt).all()

            return [
                {
                    "id": r.id,
                    "discovered_item_id": r.discovered_item_id,
                    "title": item_title,
                    "source": item_source,
                    "recommendation_level": r.recommendation_level,
                    "reason": r.reason,
                    "suggested_action": r.suggested_action,
                    "confidence": r.confidence,
                    "created_at": r.created_at.isoformat() if r.created_at else None,
                }
                for r, item_title, item_source in rows
            ]

    # ---- 10-Point Recommendation Formatter ----------------------------

    @classmethod
    def format_10_point_recommendation(cls, item_or_dict: Any) -> Dict[str, Any]:
        """Format discovered repository data into the exact 10-point recommendation format."""
        if hasattr(item_or_dict, "title"):
            title = item_or_dict.title
            url = item_or_dict.url
            description = item_or_dict.description or ""
            overall_score = getattr(item_or_dict, "overall_score", 0.0) or 0.0
            metadata = getattr(item_or_dict, "metadata_json", {}) or {}
            rec_level = getattr(item_or_dict, "recommendation_level", "")
        else:
            title = item_or_dict.get("title", "")
            url = item_or_dict.get("url", "")
            description = item_or_dict.get("description", "")
            overall_score = item_or_dict.get("overall_score") or 0.0
            metadata = item_or_dict.get("metadata") or item_or_dict.get("metadata_json") or {}
            rec_level = item_or_dict.get("recommendation_level", "")

        analysis = metadata.get("analysis") or {}

        # 1. Repository name and GitHub link
        repo_name = analysis.get("full_name") or title
        repo_link = url or f"https://github.com/{repo_name}"

        # 2. Short explanation of what it does
        what_it_does = analysis.get("what_it_does") or description or f"Open-source software project for {repo_name}."

        # 3. Why this project is interesting
        why_interesting = analysis.get("why_explore") or (
            f"Provides innovative architecture with practical implementation in {metadata.get('language', 'software')}."
        )

        # 4. Standout features
        standout_features = analysis.get("standout_features") or [
            f"Active open-source project with {metadata.get('stars', 0)} stars",
            f"Implemented in {metadata.get('language', 'multi-language')}",
        ]

        # 5. Technology stack and architecture
        tech_stack = ", ".join(analysis.get("tech_stack") or [metadata.get("language") or "Python"])
        architecture = analysis.get("architecture") or "Modular software architecture"
        tech_and_arch = f"{tech_stack} · {architecture}"

        # 6. How it compares with similar projects
        comparison = analysis.get("comparison") or f"Offers a focused, lightweight alternative in the open-source space."

        # 7. Potential practical applications
        practical_apps = analysis.get("practical_applications") or [
            "Integration into autonomous AI pipelines and local developer tools.",
        ]

        # 8. Why I should explore it
        why_explore = (
            f"Worth exploring for its {architecture.lower()} and direct utility in modern AI engineering."
        )

        # 9. Overall intelligence score
        score_val = round(float(overall_score), 1)

        # 10. Recommendation priority
        if not rec_level:
            if score_val >= 90:
                rec_level = cls.LEVEL_EXCEPTIONAL
            elif score_val >= 75:
                rec_level = cls.LEVEL_HIGHLY_INTERESTING
            elif score_val >= 60:
                rec_level = cls.LEVEL_WORTH_EXPLORING
            elif score_val >= 40:
                rec_level = cls.LEVEL_MONITOR
            else:
                rec_level = cls.LEVEL_LOW_PRIORITY

        priority_label = cls.LEVEL_LABELS.get(rec_level, "Worth Exploring")

        return {
            "repository_name": repo_name,
            "github_link": repo_link,
            "short_explanation": what_it_does,
            "why_interesting": why_interesting,
            "standout_features": standout_features,
            "tech_stack_and_architecture": tech_and_arch,
            "comparison_with_similar": comparison,
            "potential_practical_applications": practical_apps,
            "why_should_explore": why_explore,
            "overall_score": score_val,
            "recommendation_priority": f"{priority_label} ({score_val}/100)",
        }

    @classmethod
    def format_recommendation_markdown(cls, item_or_dict: Any) -> str:
        """Render a single repository recommendation in clean Markdown."""
        rec = cls.format_10_point_recommendation(item_or_dict)
        features_md = "\n".join(f"  - {f}" for f in rec["standout_features"])
        apps_md = "\n".join(f"  - {a}" for a in rec["potential_practical_applications"])

        return f"""### [{rec['repository_name']}]({rec['github_link']})
- **1. What it does:** {rec['short_explanation']}
- **2. Why it's interesting:** {rec['why_interesting']}
- **3. Standout features:**
{features_md}
- **4. Tech Stack & Architecture:** {rec['tech_stack_and_architecture']}
- **5. Comparison:** {rec['comparison_with_similar']}
- **6. Potential Practical Applications:**
{apps_md}
- **7. Why you should explore it:** {rec['why_should_explore']}
- **8. Overall Intelligence Score:** **{rec['overall_score']} / 100**
- **9. Recommendation Priority:** **{rec['recommendation_priority']}**
"""

    # ---- helpers ------------------------------------------------------

    @staticmethod
    def _build_reason(score: float, factors: Dict[str, float]) -> str:
        parts = [f"Overall score: {score}/100"]
        if factors:
            top = sorted(factors.items(), key=lambda x: x[1], reverse=True)[:3]
            detail = ", ".join(f"{k}={v}" for k, v in top)
            parts.append(f"Top factors: {detail}")
        return "; ".join(parts)

    @classmethod
    def _suggest_action(cls, level: str) -> str:
        if level in (cls.LEVEL_EXCEPTIONAL,):
            return "Exceptional / Must Explore — immediate clone, analyze architecture, and test integration"
        if level in (cls.LEVEL_HIGHLY_INTERESTING, cls.LEVEL_HIGH_PRIORITY):
            return "Highly Interesting — add to active prototype list and examine repository code"
        if level in (cls.LEVEL_WORTH_EXPLORING, cls.LEVEL_WORTH_INVESTIGATING):
            return "Worth Exploring — track in knowledge base and review release notes"
        if level in (cls.LEVEL_MONITOR, cls.LEVEL_KEEP):
            return "Monitor — track star velocity and wait for major version updates"
        return "Low priority — archive in background knowledge base"

    @staticmethod
    def _confidence(score: float) -> float:
        return round(min(score / 100.0, 1.0), 2)


__all__ = [
    "RecommendationEngine",
]
