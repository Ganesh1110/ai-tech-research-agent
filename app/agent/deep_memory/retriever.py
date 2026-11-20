"""Hybrid (BM25 + cosine vector) retriever with multi-factor ranking for Project Memory."""

from __future__ import annotations

import math
import re
from collections import Counter
from datetime import datetime, timezone
from typing import Dict, List, Optional, Sequence

import app.database.db as db_module
from app.agent.deep_memory.schemas import (
    MemoryQuery,
    MemoryRecord,
    MemoryStatus,
    MemoryTrustLevel,
    MemoryType,
)
from app.database.models import DeepProjectMemory

_TOKEN_RE = re.compile(r"[a-z0-9_]+")


def _tokenize(text: str) -> List[str]:
    return _TOKEN_RE.findall((text or "").lower())


def _cosine(a: Sequence[float], b: Sequence[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return max(0.0, dot / (na * nb))


def _ensure_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


class ProjectMemoryRetriever:
    """Hybrid BM25 + vector similarity retriever with multi-factor ranking."""

    def __init__(self, embed_fn=None):
        self.embed_fn = embed_fn

    def retrieve(self, query_obj: MemoryQuery) -> List[MemoryRecord]:
        now = datetime.now(timezone.utc)
        after_dt: Optional[datetime] = None
        if query_obj.after_date:
            try:
                after_dt = _ensure_utc(datetime.fromisoformat(query_obj.after_date))
            except ValueError:
                after_dt = None

        with db_module.SessionLocal() as db:
            q = db.query(DeepProjectMemory).filter(
                DeepProjectMemory.project_id == query_obj.project_id
            )
            
            # Default to active status if not specified
            if query_obj.statuses:
                q = q.filter(
                    DeepProjectMemory.status.in_([s.value for s in query_obj.statuses])
                )
            else:
                q = q.filter(
                    DeepProjectMemory.status == MemoryStatus.ACTIVE.value
                )

            if query_obj.memory_types:
                q = q.filter(
                    DeepProjectMemory.memory_type.in_(
                        [mt.value for mt in query_obj.memory_types]
                    )
                )
            if query_obj.source_agent_id:
                q = q.filter(
                    DeepProjectMemory.source_agent_id == query_obj.source_agent_id
                )
            if query_obj.trust_levels:
                q = q.filter(
                    DeepProjectMemory.trust_level.in_(
                        [tl.value for tl in query_obj.trust_levels]
                    )
                )
            if query_obj.min_confidence > 0.0:
                q = q.filter(
                    DeepProjectMemory.confidence >= query_obj.min_confidence
                )
            if query_obj.min_importance > 0.0:
                q = q.filter(
                    DeepProjectMemory.importance >= query_obj.min_importance
                )

            rows = q.all()

        # Filter expired & after_date in Python cleanly across SQLite/Postgres
        candidates: List[DeepProjectMemory] = []
        for r in rows:
            exp = _ensure_utc(r.expires_at)
            if exp is not None and now >= exp:
                continue
            created = _ensure_utc(r.created_at)
            if after_dt is not None and created is not None and created < after_dt:
                continue
            candidates.append(r)

        if not candidates:
            return []

        q_tokens = _tokenize(query_obj.query)
        q_vec: Optional[List[float]] = None
        if self.embed_fn is not None and query_obj.query.strip():
            try:
                q_vec = self.embed_fn(query_obj.query)
            except Exception:
                q_vec = None

        # Pure-Python BM25 scoring
        doc_tokens_list = [_tokenize(f"{r.title} {r.content}") for r in candidates]
        n_docs = len(candidates)
        avg_dl = sum(len(dt) for dt in doc_tokens_list) / max(1, n_docs)
        df: Counter[str] = Counter()
        for dt in doc_tokens_list:
            df.update(set(dt))

        k1, b = 1.5, 0.75
        bm25_scores: List[float] = []
        for dt in doc_tokens_list:
            tf = Counter(dt)
            dl = len(dt)
            score = 0.0
            for term in q_tokens:
                if term not in tf:
                    continue
                idf = math.log(1.0 + (n_docs - df[term] + 0.5) / (df[term] + 0.5))
                freq = tf[term]
                denom = freq + k1 * (1.0 - b + b * (dl / max(1.0, avg_dl)))
                score += idf * ((freq * (k1 + 1.0)) / max(1e-9, denom))
            bm25_scores.append(score)

        max_bm25 = max(bm25_scores) if bm25_scores else 0.0

        scored: List[tuple[float, DeepProjectMemory]] = []
        for idx, r in enumerate(candidates):
            bm25_norm = (bm25_scores[idx] / max_bm25) if max_bm25 > 0 else 0.0
            vec_score = 0.0
            if q_vec and isinstance(r.embedding_json, list) and r.embedding_json:
                vec_score = _cosine(q_vec, r.embedding_json)

            trust_boost = (
                0.25
                if r.trust_level == MemoryTrustLevel.USER_APPROVED.value
                else (0.12 if r.trust_level == MemoryTrustLevel.VERIFIED_EVIDENCE.value else 0.0)
            )

            # Recency factor: exponential decay over 30 days
            recency = 1.0
            created_dt = _ensure_utc(r.created_at)
            if created_dt:
                age_days = max(0.0, (now - created_dt).total_seconds() / 86400.0)
                recency = math.exp(-age_days / 30.0)

            importance_score = float(r.importance or 0.5)
            confidence_score = float(r.confidence or 0.7)

            if q_vec and any(isinstance(c.embedding_json, list) for c in candidates):
                base_relevance = 0.40 * bm25_norm + 0.30 * vec_score
            else:
                base_relevance = 0.65 * bm25_norm

            hybrid = (
                base_relevance
                + 0.15 * confidence_score
                + 0.15 * importance_score
                + 0.05 * recency
                + trust_boost
            )

            # If query has explicit tokens and neither BM25 nor vector matched, skip unless user_approved
            if q_tokens and bm25_norm == 0.0 and vec_score == 0.0 and r.trust_level != MemoryTrustLevel.USER_APPROVED.value:
                continue
            scored.append((hybrid, r))

        scored.sort(key=lambda pair: pair[0], reverse=True)
        top = scored[: max(1, query_obj.limit)]

        # Update access_count & last_accessed_at in DB
        top_ids = [r.memory_id for _, r in top]
        if top_ids:
            try:
                with db_module.SessionLocal() as db:
                    db.query(DeepProjectMemory).filter(
                        DeepProjectMemory.memory_id.in_(top_ids)
                    ).update(
                        {
                            DeepProjectMemory.access_count: DeepProjectMemory.access_count + 1,
                            DeepProjectMemory.last_accessed_at: now,
                        },
                        synchronize_session=False,
                    )
                    db.commit()
            except Exception:
                pass

        return [
            MemoryRecord(
                memory_id=r.memory_id,
                project_id=r.project_id,
                memory_type=MemoryType(r.memory_type),
                title=r.title,
                content=r.content,
                trust_level=MemoryTrustLevel(r.trust_level),
                confidence=float(r.confidence),
                importance=float(r.importance or 0.5),
                status=MemoryStatus(r.status or "active"),
                source_run_id=r.source_run_id,
                source_step=r.source_step,
                source_agent_id=r.source_agent_id,
                evidence_urls=list(r.evidence_urls_json or []),
                tags=list(r.tags_json or []),
                access_count=int(r.access_count or 0) + 1,
                created_at=r.created_at.isoformat() if r.created_at else "",
                updated_at=r.updated_at.isoformat() if r.updated_at else "",
                last_accessed_at=now.isoformat(),
                expires_at=r.expires_at.isoformat() if r.expires_at else None,
                linked_doc_id=r.linked_doc_id,
                metadata=r.metadata_json or {},
                relevance_score=round(score, 4),
            )
            for score, r in top
        ]
