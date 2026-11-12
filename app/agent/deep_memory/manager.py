"""High-level MemoryManager coordinating extraction, retrieval, consolidation, and working context."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import app.database.db as db_module
from app.agent.deep_memory.consolidator import MemoryConsolidator
from app.agent.deep_memory.extractor import MemoryExtractor
from app.agent.deep_memory.retriever import ProjectMemoryRetriever
from app.agent.deep_memory.schemas import (
    MemoryQuery,
    MemoryRecord,
    MemoryTrustLevel,
    MemoryType,
)
from app.agent.deep_state import DeepAgentResult
from app.database.models import DeepProjectMemory


class MemoryManager:
    """Coordinates Long-term Project Memory (Episodic, Semantic, Procedural, Working)."""

    def __init__(self, embed_fn=None):
        self.embed_fn = embed_fn
        self.retriever = ProjectMemoryRetriever(embed_fn=embed_fn)
        self.extractor = MemoryExtractor()
        self.consolidator = MemoryConsolidator()

    def store(self, record: MemoryRecord) -> Dict[str, Any]:
        embedding = None
        if self.embed_fn is not None:
            try:
                embedding = self.embed_fn(f"{record.title}\n{record.content}")
            except Exception:
                embedding = None
        return self.consolidator.upsert_with_dedup(record, embedding=embedding)

    def store_user_approved_fact(
        self,
        project_id: str,
        title: str,
        content: str,
        memory_type: MemoryType = MemoryType.SEMANTIC,
        evidence_urls: Optional[List[str]] = None,
        tags: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        rec = MemoryRecord(
            memory_id=f"mem-{uuid.uuid4().hex[:10]}",
            project_id=project_id,
            memory_type=memory_type,
            title=title,
            content=content,
            trust_level=MemoryTrustLevel.USER_APPROVED,
            confidence=1.0,
            source_agent_id="user",
            evidence_urls=list(evidence_urls or []),
            tags=list(tags or []),
        )
        return self.store(rec)

    def promote_to_user_approved(self, memory_id: str) -> bool:
        with db_module.SessionLocal() as db:
            row = db.get(DeepProjectMemory, memory_id)
            if row is None:
                return False
            row.trust_level = MemoryTrustLevel.USER_APPROVED.value
            row.confidence = 1.0
            row.updated_at = datetime.now(timezone.utc)
            db.commit()
            return True

    def retrieve(self, query_obj: MemoryQuery) -> List[MemoryRecord]:
        return self.retriever.retrieve(query_obj)

    def build_working_context(
        self,
        objective: str,
        project_id: str = "default",
        limit: int = 6,
    ) -> str:
        """Build formatted Working Memory block from relevant long-term project memories."""
        records = self.retrieve(
            MemoryQuery(query=objective, project_id=project_id, limit=limit)
        )
        if not records:
            return ""
        lines = [f"PROJECT MEMORY ({project_id}):"]
        for r in records:
            lines.append(
                f"- [{r.memory_type.value} | {r.trust_level.value} | conf={r.confidence:.2f}] "
                f"{r.title}: {r.content[:220]}"
            )
        return "\n".join(lines)

    def extract_and_store_from_run(
        self,
        result: DeepAgentResult,
        project_id: str = "default",
    ) -> Dict[str, int]:
        extracted = self.extractor.extract_from_run(result, project_id=project_id)
        inserted = 0
        reinforced = 0
        for rec in extracted:
            outcome = self.store(rec)
            if outcome["action"] == "inserted":
                inserted += 1
            else:
                reinforced += 1
        return {"extracted": len(extracted), "inserted": inserted, "reinforced": reinforced}

    def prune_expired(self, project_id: Optional[str] = None) -> int:
        return self.consolidator.prune_expired(project_id=project_id)
