"""Memory deduplication, contradiction handling, confidence reinforcement, and expiration pruning."""

from __future__ import annotations

import hashlib
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import app.database.db as db_module
from app.agent.deep_memory.schemas import (
    MemoryRecord,
    MemoryStatus,
    MemoryTrustLevel,
    MemoryType,
    UpdateMemoryPayload,
)
from app.database.models import DeepProjectMemory


def compute_content_hash(title: str, content: str) -> str:
    norm = f"{(title or '').strip().lower()}::{(content or '').strip().lower()}"
    return hashlib.sha256(norm.encode("utf-8")).hexdigest()


class MemoryConsolidator:
    """Handles deduplication, contradiction resolution, and persistence."""

    @staticmethod
    def upsert_with_dedup(
        record: MemoryRecord,
        embedding: Optional[List[float]] = None,
    ) -> Dict[str, Any]:
        c_hash = compute_content_hash(record.title, record.content)
        now = datetime.now(timezone.utc)
        expires_dt: Optional[datetime] = None
        if record.expires_at:
            try:
                expires_dt = datetime.fromisoformat(record.expires_at)
                if expires_dt.tzinfo is None:
                    expires_dt = expires_dt.replace(tzinfo=timezone.utc)
            except ValueError:
                expires_dt = None

        with db_module.SessionLocal() as db:
            # 1. Exact duplicate check
            existing = (
                db.query(DeepProjectMemory)
                .filter(
                    DeepProjectMemory.project_id == record.project_id,
                    DeepProjectMemory.memory_type == record.memory_type.value,
                    DeepProjectMemory.content_hash == c_hash,
                )
                .first()
            )
            if existing is not None:
                # Reinforce confidence on repeated confirmation; never downgrade user_approved
                existing.confidence = min(1.0, round(float(existing.confidence) + 0.05, 4))
                existing.importance = max(float(existing.importance or 0.5), float(record.importance or 0.5))
                existing.access_count = int(existing.access_count or 0) + 1
                existing.updated_at = now
                if (
                    existing.trust_level != MemoryTrustLevel.USER_APPROVED.value
                    and record.trust_level == MemoryTrustLevel.USER_APPROVED
                ):
                    existing.trust_level = MemoryTrustLevel.USER_APPROVED.value
                merged_urls = list(
                    dict.fromkeys(
                        list(existing.evidence_urls_json or []) + list(record.evidence_urls or [])
                    )
                )
                existing.evidence_urls_json = merged_urls
                merged_tags = list(
                    dict.fromkeys(
                        list(existing.tags_json or []) + list(record.tags or [])
                    )
                )
                existing.tags_json = merged_tags
                db.commit()
                return {"action": "reinforced", "memory_id": existing.memory_id}

            # 2. Contradiction handling:
            # If an incoming semantic or procedural fact is USER_APPROVED or high confidence,
            # check for active memories with the same title or topic that have lower trust or conflicting content.
            superseded_ids: List[str] = []
            if record.trust_level == MemoryTrustLevel.USER_APPROVED or record.confidence >= 0.85:
                conflicting = (
                    db.query(DeepProjectMemory)
                    .filter(
                        DeepProjectMemory.project_id == record.project_id,
                        DeepProjectMemory.memory_type == record.memory_type.value,
                        DeepProjectMemory.status == MemoryStatus.ACTIVE.value,
                        DeepProjectMemory.title.ilike(record.title.strip()),
                    )
                    .all()
                )
                for conf in conflicting:
                    if conf.trust_level != MemoryTrustLevel.USER_APPROVED.value:
                        conf.status = MemoryStatus.SUPERSEDED.value
                        conf.updated_at = now
                        superseded_ids.append(conf.memory_id)

            row = DeepProjectMemory(
                memory_id=record.memory_id,
                project_id=record.project_id,
                memory_type=record.memory_type.value,
                title=record.title,
                content=record.content,
                content_hash=c_hash,
                embedding_json=embedding,
                trust_level=record.trust_level.value,
                confidence=record.confidence,
                importance=record.importance,
                status=record.status.value,
                source_run_id=record.source_run_id,
                source_step=record.source_step,
                source_agent_id=record.source_agent_id,
                evidence_urls_json=list(record.evidence_urls or []),
                tags_json=list(record.tags or []),
                linked_doc_id=record.linked_doc_id,
                metadata_json=record.metadata,
                access_count=record.access_count,
                created_at=now,
                updated_at=now,
                expires_at=expires_dt,
            )
            db.add(row)
            db.commit()
            return {
                "action": "inserted",
                "memory_id": row.memory_id,
                "superseded": superseded_ids,
            }

    @staticmethod
    def update_memory(memory_id: str, payload: UpdateMemoryPayload) -> Optional[MemoryRecord]:
        now = datetime.now(timezone.utc)
        with db_module.SessionLocal() as db:
            row = db.get(DeepProjectMemory, memory_id)
            if not row:
                return None
            if payload.title is not None:
                row.title = payload.title
            if payload.content is not None:
                row.content = payload.content
                row.content_hash = compute_content_hash(row.title, payload.content)
            if payload.trust_level is not None:
                row.trust_level = payload.trust_level.value
            if payload.confidence is not None:
                row.confidence = payload.confidence
            if payload.importance is not None:
                row.importance = payload.importance
            if payload.status is not None:
                row.status = payload.status.value
            if payload.tags is not None:
                row.tags_json = payload.tags
            if payload.evidence_urls is not None:
                row.evidence_urls_json = payload.evidence_urls
            if payload.linked_doc_id is not None:
                row.linked_doc_id = payload.linked_doc_id
            if payload.metadata is not None:
                row.metadata_json = payload.metadata
            row.updated_at = now
            db.commit()
            db.refresh(row)
            return MemoryRecord(
                memory_id=row.memory_id,
                project_id=row.project_id,
                memory_type=MemoryType(row.memory_type),
                title=row.title,
                content=row.content,
                trust_level=MemoryTrustLevel(row.trust_level),
                confidence=float(row.confidence),
                importance=float(row.importance or 0.5),
                status=MemoryStatus(row.status or "active"),
                source_run_id=row.source_run_id,
                source_step=row.source_step,
                source_agent_id=row.source_agent_id,
                evidence_urls=list(row.evidence_urls_json or []),
                tags=list(row.tags_json or []),
                access_count=int(row.access_count or 0),
                created_at=row.created_at.isoformat() if row.created_at else "",
                updated_at=row.updated_at.isoformat() if row.updated_at else "",
                last_accessed_at=row.last_accessed_at.isoformat() if row.last_accessed_at else None,
                expires_at=row.expires_at.isoformat() if row.expires_at else None,
                linked_doc_id=row.linked_doc_id,
                metadata=row.metadata_json or {},
            )

    @staticmethod
    def prune_expired(project_id: Optional[str] = None) -> int:
        now = datetime.now(timezone.utc)
        removed = 0
        with db_module.SessionLocal() as db:
            q = db.query(DeepProjectMemory).filter(
                DeepProjectMemory.expires_at.isnot(None)
            )
            if project_id:
                q = q.filter(DeepProjectMemory.project_id == project_id)
            rows = q.all()
            for r in rows:
                if r.expires_at and (
                    r.expires_at.replace(tzinfo=timezone.utc)
                    if r.expires_at.tzinfo is None
                    else r.expires_at
                ) <= now:
                    db.delete(r)
                    removed += 1
            db.commit()
        return removed

    @staticmethod
    def prune_working_memories(project_id: str, run_id: Optional[str] = None) -> int:
        """Clear ephemeral working memories after execution completes."""
        removed = 0
        with db_module.SessionLocal() as db:
            q = db.query(DeepProjectMemory).filter(
                DeepProjectMemory.project_id == project_id,
                DeepProjectMemory.memory_type == MemoryType.WORKING.value,
            )
            if run_id:
                q = q.filter(DeepProjectMemory.source_run_id == run_id)
            rows = q.all()
            for r in rows:
                db.delete(r)
                removed += 1
            db.commit()
        return removed
