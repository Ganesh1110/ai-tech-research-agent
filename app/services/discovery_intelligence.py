"""Discovery Intelligence Service: personalized fit, comparison, topic clusters,
semantic search, install snippet extraction, and Idea Vault linking.
"""

from __future__ import annotations

import math
import re
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Sequence, Tuple

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.config import settings
from app.database.models import (
    DiscoveredItem,
    DiscoveryScore,
    FounderProfile,
    IdeaVaultItem,
    SkillAssessment,
)

# Synonym / intent expansion for semantic search
_INTENT_SYNONYMS: Dict[str, Tuple[str, ...]] = {
    "network": ("snmp", "lldp", "cdp", "topology", "switch", "router", "icmp", "packet", "netpulse"),
    "topology": ("graph", "reactflow", "react-flow", "cytoscape", "diagram", "nodes", "edges"),
    "floorplan": ("konva", "canvas", "svg", "map", "spatial", "2d"),
    "agent": ("autonomous", "agentic", "llm", "workflow", "orchestration", "multi-agent", "mcp"),
    "mcp": ("model context protocol", "tool", "server", "claude", "cursor"),
    "offline": ("local", "sqlite", "embedded", "edge", "on-prem", "self-hosted"),
    "mobile": ("react native", "expo", "flutter", "ios", "android"),
    "testing": ("qa", "playwright", "pytest", "cypress", "e2e", "benchmark"),
    "security": ("pentest", "vulnerability", "audit", "auth", "owasp", "scanner"),
    "monitoring": ("telemetry", "observability", "metrics", "timescaledb", "prometheus", "alert"),
}

_STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "your", "into", "using",
    "have", "will", "are", "was", "not", "can", "all", "one", "out", "use", "via",
    "app", "tool", "tools", "open", "source", "based", "build", "built",
}

_TOPIC_BUCKETS: Tuple[Tuple[str, str, Tuple[str, ...]], ...] = (
    ("mcp-ecosystem", "MCP & Tool Servers", ("mcp", "model context protocol", "tool use")),
    ("agentic-ai", "Agentic AI & Orchestration", ("agent", "agentic", "multi-agent", "langgraph", "autogen", "crewai")),
    ("local-llm", "Local LLM & Inference", ("ollama", "vllm", "gguf", "llama", "local llm", "inference", "quantiz")),
    ("network-infra", "Network & Infra Observability", ("network", "snmp", "topology", "monitoring", "telemetry", "docker", "kubernetes")),
    ("react-native-mobile", "Mobile & React Native", ("react native", "expo", "flutter", "android", "ios", "mobile")),
    ("qa-testing", "QA, Evals & Testing", ("test", "testing", "qa", "playwright", "benchmark", "eval", "profiler")),
    ("security", "Security & AppSec", ("security", "pentest", "vulnerability", "ethical_hacking", "auth", "owasp")),
    ("ui-ux-viz", "UI/UX & Visual Canvas", ("ui", "ux", "canvas", "konva", "reactflow", "diagram", "design system")),
    ("rag-knowledge", "RAG & Knowledge Graphs", ("rag", "vector", "embedding", "knowledge graph", "retrieval")),
)


def _tokenize(text: str) -> List[str]:
    tokens = re.findall(r"[a-z0-9][a-z0-9_+-]{1,}", (text or "").lower())
    return [t for t in tokens if t not in _STOPWORDS and len(t) > 1]


def extract_install_snippet(
    *,
    url: str,
    source: str,
    title: str = "",
    description: str = "",
    category: str = "",
    metadata: Optional[Dict[str, Any]] = None,
) -> Optional[Dict[str, str]]:
    """Extract a quick-try install or clone command for a discovered item."""
    meta = metadata or {}
    lang = str(meta.get("language") or "").lower()
    clean_url = (url or "").strip()

    if "github.com/" in clean_url:
        # Normalize to https://github.com/owner/repo
        m = re.search(r"https?://github\.com/([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+)", clean_url)
        if m:
            slug = m.group(1).removesuffix(".git")
            repo_name = slug.split("/")[-1]
            # Check explicit pip / npm / npx hints in description
            desc_lower = (description or "").lower()
            if "pip install " in desc_lower:
                pm = re.search(r"pip install ([A-Za-z0-9_.-]+)", description)
                if pm:
                    return {"label": "pip", "command": f"pip install {pm.group(1)}"}
            if "npm install " in desc_lower or "npm i " in desc_lower:
                nm = re.search(r"npm (?:install|i) ([A-Za-z0-9_./@-]+)", description)
                if nm:
                    return {"label": "npm", "command": f"npm install {nm.group(1)}"}
            if category in ("mcp_skills", "mcp_ecosystem") and lang in ("typescript", "javascript"):
                return {"label": "npx", "command": f"npx -y github:{slug}"}
            if lang == "python":
                return {"label": "pip", "command": f"pip install git+https://github.com/{slug}.git"}
            if lang in ("typescript", "javascript"):
                return {"label": "clone", "command": f"git clone https://github.com/{slug}.git && cd {repo_name} && npm install"}
            return {"label": "git", "command": f"git clone https://github.com/{slug}.git"}

    if source == "huggingface" or "huggingface.co/" in clean_url:
        hm = re.search(r"huggingface\.co/([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+)", clean_url)
        if hm:
            return {"label": "hf", "command": f"huggingface-cli download {hm.group(1)}"}

    return None


def _load_founder_context(db: Session) -> Dict[str, Any]:
    """Load founder profile, skills, and active Idea Vault items for fit matching."""
    profile = db.scalars(select(FounderProfile)).first()
    skills = db.scalars(select(SkillAssessment)).all()
    ideas = db.scalars(
        select(IdeaVaultItem).where(IdeaVaultItem.status != "shelved")
    ).all()

    skill_names = [s.skill_name for s in skills if s.skill_name]
    if not skill_names:
        skill_names = ["Python", "FastAPI", "React", "PostgreSQL", "Docker", "AI Agents"]

    target_domains = list(profile.target_domains or []) if profile else []

    idea_index: List[Dict[str, Any]] = []
    for idea in ideas:
        idea_corpus = " ".join([
            idea.title or "",
            idea.problem_statement or "",
            idea.proposed_solution or "",
            " ".join(idea.tags or []),
        ])
        idea_tokens = set(_tokenize(idea_corpus))
        idea_index.append({
            "id": idea.id,
            "title": idea.title,
            "tokens": idea_tokens,
        })

    return {
        "skills": skill_names,
        "skill_tokens": {s.lower(): s for s in skill_names},
        "domain_tokens": set(_tokenize(" ".join(target_domains))),
        "ideas": idea_index,
    }


def score_personalized_fit(
    item: Dict[str, Any],
    context: Dict[str, Any],
) -> Dict[str, Any]:
    """Compute how well a discovery fits the founder's skills and Idea Vault."""
    meta = item.get("metadata") or {}
    corpus = " ".join([
        str(item.get("title") or ""),
        str(item.get("description") or ""),
        str(item.get("category") or ""),
        str(meta.get("language") or ""),
        " ".join(str(t) for t in (meta.get("topics") or [])),
    ])
    item_tokens = set(_tokenize(corpus))
    corpus_lower = corpus.lower()

    matched_skills: List[str] = []
    for skill_lower, skill_display in context["skill_tokens"].items():
        if skill_lower in corpus_lower or skill_lower in item_tokens:
            matched_skills.append(skill_display)

    matched_ideas: List[Dict[str, Any]] = []
    for idea in context["ideas"]:
        overlap = item_tokens.intersection(idea["tokens"])
        # Require at least 2 meaningful shared tokens for a confident idea match
        if len(overlap) >= 2:
            matched_ideas.append({
                "id": idea["id"],
                "title": idea["title"],
                "overlap": sorted(list(overlap))[:4],
            })
    matched_ideas.sort(key=lambda x: len(x["overlap"]), reverse=True)
    matched_ideas = matched_ideas[:2]

    domain_overlap = len(item_tokens.intersection(context["domain_tokens"]))
    fit_score = min(
        100.0,
        round(
            25.0 * min(len(matched_skills), 2)
            + 30.0 * min(len(matched_ideas), 2)
            + 10.0 * min(domain_overlap, 2),
            1,
        ),
    )

    reasons: List[str] = []
    if matched_ideas:
        reasons.append(f"Supports {matched_ideas[0]['title'][:42]}")
    if matched_skills:
        reasons.append(f"Stack: {', '.join(matched_skills[:3])}")

    return {
        "fit_score": fit_score,
        "matched_skills": matched_skills[:4],
        "matched_ideas": matched_ideas,
        "reason": " · ".join(reasons) if reasons else "",
    }


def enrich_discovery_items(db: Session, items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Attach install_snippet, fit_match, and momentum metadata to discovery dicts."""
    if not items:
        return items
    context = _load_founder_context(db)
    for item in items:
        meta = item.get("metadata") or {}
        item["install_snippet"] = extract_install_snippet(
            url=item.get("url", ""),
            source=item.get("source", ""),
            title=item.get("title", ""),
            description=item.get("description", ""),
            category=item.get("category", ""),
            metadata=meta,
        )
        item["fit_match"] = score_personalized_fit(item, context)
        change_log = meta.get("change_log") or []
        item["has_momentum"] = bool(change_log or item.get("last_changed_at") or meta.get("latest_release"))
    return items


def compare_discoveries(db: Session, item_ids: Sequence[int]) -> Dict[str, Any]:
    """Build a structured side-by-side comparison matrix for 2-4 discoveries."""
    unique_ids = list(dict.fromkeys(item_ids))[:4]
    rows = db.scalars(
        select(DiscoveredItem).where(DiscoveredItem.id.in_(unique_ids))
    ).all()
    scores_map = {
        s.discovered_item_id: s
        for s in db.scalars(
            select(DiscoveryScore).where(DiscoveryScore.discovered_item_id.in_(unique_ids))
        ).all()
    }
    context = _load_founder_context(db)

    compared: List[Dict[str, Any]] = []
    for r in rows:
        meta = r.metadata_json or {}
        sc = scores_map.get(r.id)
        item_dict = {
            "id": r.id,
            "title": r.title,
            "description": r.description,
            "url": r.url,
            "source": r.source,
            "category": r.category,
            "metadata": meta,
        }
        fit = score_personalized_fit(item_dict, context)
        snippet = extract_install_snippet(
            url=r.url,
            source=r.source,
            title=r.title,
            description=r.description,
            category=r.category,
            metadata=meta,
        )

        stars = int(meta.get("stars") or 0)
        maturity = sc.maturity_score if sc else 60.0
        if snippet and maturity >= 70:
            effort = "Low"
        elif stars >= 100 or maturity >= 55:
            effort = "Medium"
        else:
            effort = "High"

        compared.append({
            "id": r.id,
            "title": r.title,
            "source": r.source,
            "category": r.category,
            "url": r.url,
            "overall_score": r.overall_score or 0.0,
            "language": meta.get("language") or "Unknown",
            "stars": stars,
            "forks": int(meta.get("forks") or 0),
            "license": meta.get("license") or "Unspecified",
            "latest_release": meta.get("tag_name") or meta.get("latest_release") or "—",
            "integration_effort": effort,
            "install_snippet": snippet,
            "fit_match": fit,
            "scores": {
                "relevance": sc.relevance_score if sc else None,
                "novelty": sc.novelty_score if sc else None,
                "technical_usefulness": sc.technical_usefulness_score if sc else None,
                "maturity": sc.maturity_score if sc else None,
                "application_value": sc.application_value_score if sc else None,
            },
            "change_log_count": len(meta.get("change_log") or []),
            "description": (r.description or "")[:240],
        })

    compared.sort(key=lambda x: x["overall_score"], reverse=True)
    winner_id = compared[0]["id"] if compared else None
    return {
        "items": compared,
        "recommended_id": winner_id,
        "count": len(compared),
    }


def get_topic_clusters(db: Session, limit_clusters: int = 9) -> List[Dict[str, Any]]:
    """Aggregate discoveries into velocity-aware topic clusters."""
    cutoff_7d = datetime.now(timezone.utc) - timedelta(days=7)
    conditions = [
        DiscoveredItem.overall_score.isnot(None),
        DiscoveredItem.category != "datasets",
    ]
    if getattr(settings, "DISABLE_ARXIV_PRIMARY_DISCOVERY", True):
        conditions.append(DiscoveredItem.source != "arxiv")

    rows = db.scalars(
        select(DiscoveredItem)
        .where(*conditions)
        .order_by(desc(DiscoveredItem.overall_score))
        .limit(1200)
    ).all()

    buckets: Dict[str, List[DiscoveredItem]] = defaultdict(list)
    bucket_labels = {slug: label for slug, label, _ in _TOPIC_BUCKETS}

    for r in rows:
        meta = r.metadata_json or {}
        text = " ".join([
            r.title or "",
            r.description or "",
            r.category or "",
            " ".join(str(t) for t in (meta.get("topics") or [])),
        ]).lower()
        matched_slug = None
        for slug, _label, keywords in _TOPIC_BUCKETS:
            if any(kw in text for kw in keywords):
                matched_slug = slug
                break
        if matched_slug:
            buckets[matched_slug].append(r)

    clusters: List[Dict[str, Any]] = []
    for slug, items in buckets.items():
        if not items:
            continue
        new_7d = 0
        surge_count = 0
        total_score = 0.0
        for it in items:
            total_score += float(it.overall_score or 0.0)
            seen = it.first_seen_at
            if seen:
                seen_utc = seen if seen.tzinfo else seen.replace(tzinfo=timezone.utc)
                if seen_utc >= cutoff_7d:
                    new_7d += 1
            meta = it.metadata_json or {}
            if meta.get("change_log") or it.last_changed_at:
                surge_count += 1

        avg_score = round(total_score / len(items), 1)
        top_items = [
            {
                "id": it.id,
                "title": it.title,
                "url": it.url,
                "source": it.source,
                "overall_score": it.overall_score,
            }
            for it in items[:3]
        ]
        clusters.append({
            "slug": slug,
            "label": bucket_labels[slug],
            "total_count": len(items),
            "new_7d_count": new_7d,
            "surge_count": surge_count,
            "avg_score": avg_score,
            "top_items": top_items,
        })

    clusters.sort(key=lambda c: (c["new_7d_count"] * 2 + c["surge_count"] * 3 + c["total_count"]), reverse=True)
    return clusters[:limit_clusters]


def semantic_search_discoveries(
    db: Session,
    query: str,
    limit: int = 30,
) -> List[Dict[str, Any]]:
    """Intent-expanded TF-IDF semantic search across all indexed discoveries."""
    q_tokens = _tokenize(query)
    if not q_tokens:
        return []

    expanded_tokens: List[str] = list(q_tokens)
    for tok in q_tokens:
        if tok in _INTENT_SYNONYMS:
            expanded_tokens.extend(_INTENT_SYNONYMS[tok])
        for key, syns in _INTENT_SYNONYMS.items():
            if tok in syns:
                expanded_tokens.append(key)
    query_weights: Dict[str, float] = {}
    for tok in q_tokens:
        query_weights[tok] = 2.0
    for tok in expanded_tokens:
        query_weights.setdefault(tok, 1.0)

    conditions = [
        DiscoveredItem.overall_score.isnot(None),
        DiscoveredItem.category != "datasets",
    ]
    if getattr(settings, "DISABLE_ARXIV_PRIMARY_DISCOVERY", True):
        conditions.append(DiscoveredItem.source != "arxiv")

    rows = db.scalars(select(DiscoveredItem).where(*conditions)).all()
    if not rows:
        return []

    # Compute document frequency for query terms
    doc_freq: Counter[str] = Counter()
    row_tokens: List[Tuple[DiscoveredItem, Counter[str]]] = []
    for r in rows:
        meta = r.metadata_json or {}
        text = " ".join([
            r.title or "",
            r.title or "",  # boost title weight
            r.description or "",
            r.category or "",
            str(meta.get("language") or ""),
            " ".join(str(t) for t in (meta.get("topics") or [])),
        ])
        toks = Counter(_tokenize(text))
        row_tokens.append((r, toks))
        for qt in query_weights:
            if toks.get(qt, 0) > 0:
                doc_freq[qt] += 1

    total_docs = len(rows)
    scored_results: List[Tuple[float, DiscoveredItem]] = []
    for r, toks in row_tokens:
        sim = 0.0
        matched_terms = 0
        for qt, qw in query_weights.items():
            tf = toks.get(qt, 0)
            if tf > 0:
                matched_terms += 1
                idf = math.log((total_docs + 1) / (doc_freq[qt] + 1)) + 1.0
                sim += qw * (1.0 + math.log(tf)) * idf
        if sim > 0:
            quality_bonus = (float(r.overall_score or 0.0) / 100.0) * 1.5
            final_rank = sim + quality_bonus + (0.5 * matched_terms)
            scored_results.append((final_rank, r))

    scored_results.sort(key=lambda x: x[0], reverse=True)
    top_rows = [r for _, r in scored_results[:limit]]
    items = [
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
            "first_seen_at": r.first_seen_at.isoformat() if r.first_seen_at else None,
            "last_changed_at": r.last_changed_at.isoformat() if r.last_changed_at else None,
            "feedback_vote": r.feedback_vote,
            "metadata": r.metadata_json or {},
        }
        for r in top_rows
    ]
    return enrich_discovery_items(db, items)


def save_discovery_to_idea_vault(
    db: Session,
    item_id: int,
    target_idea_id: Optional[int] = None,
) -> Tuple[IdeaVaultItem, bool]:
    """Create a new IdeaVaultItem from a discovery or attach it to an existing idea.

    Returns (idea_item, created_new).
    """
    discovery = db.get(DiscoveredItem, item_id)
    if discovery is None:
        raise ValueError(f"Discovery {item_id} not found")

    meta = discovery.metadata_json or {}
    tech_tags = [
        t for t in [
            discovery.category,
            discovery.source,
            meta.get("language"),
        ]
        if t and isinstance(t, str)
    ]

    if target_idea_id is not None:
        idea = db.get(IdeaVaultItem, target_idea_id)
        if idea is None:
            raise ValueError(f"Idea {target_idea_id} not found")
        ref_line = f"- Reference [{discovery.title}]({discovery.url}) ({discovery.source}, score {round(discovery.overall_score or 0, 1)})"
        current_sol = (idea.proposed_solution or "").strip()
        if discovery.url not in current_sol:
            idea.proposed_solution = f"{current_sol}\n\n{ref_line}".strip() if current_sol else ref_line
        existing_tags = list(idea.tags or [])
        for tag in tech_tags:
            if tag not in existing_tags:
                existing_tags.append(tag)
        idea.tags = existing_tags
        idea.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(idea)
        return idea, False

    idea = IdeaVaultItem(
        title=f"💡 {discovery.title[:450]}",
        problem_statement=(
            f"Leverage emerging {discovery.category.replace('_', ' ')} capability from {discovery.source} "
            f"({discovery.url}) to solve developer/enterprise workflow bottlenecks."
        ),
        proposed_solution=(
            f"{(discovery.description or '').strip()}\n\n"
            f"Source Discovery: {discovery.url} (Score: {round(discovery.overall_score or 0, 1)}/100)"
        ).strip(),
        target_audience="Developers, AI engineers, and technical teams",
        monetization_hypothesis="SaaS / hosted workflow or enterprise integration layer on top of open-source core.",
        tags=list(dict.fromkeys(tech_tags)),
        status="draft",
    )
    db.add(idea)
    db.commit()
    db.refresh(idea)
    return idea, True
