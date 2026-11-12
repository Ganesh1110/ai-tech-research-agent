"""Memory deduplication, confidence reinforcement, and expiration pruning."""

from __future__ import annotations

import hashlib
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import app.database.db as db_module
from app.agent.deep_memory.schemas import MemoryRecord, MemoryTrustLevel
from app.database.models import DeepProjectMemory


def compute_content_hash(title: str, content: str) -> str:
    norm = f"{(title or '').strip().lower()}::{(content or '').strip().lower()}"
    return hashlib.sha256(norm.encode("utf-8")).hexdigest()


class MemoryConsolidator:
    """Handles deduplication, confidence reinforcement, and expiration cleanup."""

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
                db.commit()
                return {"action": "reinforced", "memory_id": existing.memory_id}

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
                source_run_id=record.source_run_id,
                source_step=record.source_step,
                source_agent_id=record.source_agent_id,
                evidence_urls_json=list(record.evidence_urls or []),
                tags_json=list(record.tags or []),
                access_count=record.access_count,
                created_at=now,
                updated_at=now,
                expires_at=expires_dt,
            )
            db.add(row)
            db.commit()
            return {"action": "inserted", "memory_id": row.memory_id}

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
            for row in q.all():
                exp = row.expires_at
                if exp is not None:
                    if exp.tzinfo is None:
                        exp = exp.replace(tzinfo=timezone.utc)
                    if now >= exp:
                        db.delete(row)
                        removed += 1
            if removed:
                db.commit()
        return removed
