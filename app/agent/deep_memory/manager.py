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
    CreateMemoryPayload,
    MemoryQuery,
    MemoryRecord,
    MemoryStatus,
    MemoryTrustLevel,
    MemoryType,
    UpdateMemoryPayload,
)
from app.agent.deep_state import DeepAgentResult
from app.database.models import DeepProjectMemory


class MemoryManager:
    """Coordinates Persistent Multi-Tiered Memory (Episodic, Semantic, Procedural, Working)."""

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

    def create_memory(self, payload: CreateMemoryPayload) -> MemoryRecord:
        rec = MemoryRecord(
            memory_id=f"mem-{uuid.uuid4().hex[:10]}",
            project_id=payload.project_id,
            memory_type=payload.memory_type,
            title=payload.title,
            content=payload.content,
            trust_level=payload.trust_level,
            confidence=payload.confidence,
            importance=payload.importance,
            status=MemoryStatus.ACTIVE,
            source_agent_id="user" if payload.trust_level == MemoryTrustLevel.USER_APPROVED else "coordinator",
            evidence_urls=payload.evidence_urls,
            tags=payload.tags,
            linked_doc_id=payload.linked_doc_id,
            metadata=payload.metadata,
        )
        self.store(rec)
        return rec

    def store_user_approved_fact(
        self,
        project_id: str,
        title: str,
        content: str,
        memory_type: MemoryType = MemoryType.SEMANTIC,
        evidence_urls: Optional[List[str]] = None,
        tags: Optional[List[str]] = None,
        importance: float = 0.85,
    ) -> Dict[str, Any]:
        rec = MemoryRecord(
            memory_id=f"mem-{uuid.uuid4().hex[:10]}",
            project_id=project_id,
            memory_type=memory_type,
            title=title,
            content=content,
            trust_level=MemoryTrustLevel.USER_APPROVED,
            confidence=1.0,
            importance=importance,
            status=MemoryStatus.ACTIVE,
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
            row.importance = max(float(row.importance or 0.5), 0.85)
            row.updated_at = datetime.now(timezone.utc)
            db.commit()
            return True

    def update_memory(self, memory_id: str, payload: UpdateMemoryPayload) -> Optional[MemoryRecord]:
        return self.consolidator.update_memory(memory_id, payload)

    def archive_memory(self, memory_id: str) -> bool:
        with db_module.SessionLocal() as db:
            row = db.get(DeepProjectMemory, memory_id)
            if not row:
                return False
            row.status = MemoryStatus.ARCHIVED.value
            row.updated_at = datetime.now(timezone.utc)
            db.commit()
            return True

    def delete_memory(self, memory_id: str, soft: bool = True) -> bool:
        if soft:
            return self.archive_memory(memory_id)
        with db_module.SessionLocal() as db:
            row = db.get(DeepProjectMemory, memory_id)
            if not row:
                return False
            db.delete(row)
            db.commit()
            return True

    def get_memory(self, memory_id: str) -> Optional[MemoryRecord]:
        with db_module.SessionLocal() as db:
            row = db.get(DeepProjectMemory, memory_id)
            if not row:
                return None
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

    def retrieve(self, query_obj: MemoryQuery) -> List[MemoryRecord]:
        return self.retriever.retrieve(query_obj)

    def build_working_context(
        self,
        objective: str,
        project_id: str = "default",
        limit: int = 8,
        max_tokens: int = 750,
    ) -> str:
        """Build structured, token-bounded Working Memory context for the Deep Agent prompt.
        
        Ranks by relevance, importance, confidence, and trust, categorizing items clearly
        so user-approved facts are distinct from observations and hypotheses.
        """
        records = self.retrieve(
            MemoryQuery(
                query=objective,
                project_id=project_id,
                limit=limit,
                max_tokens=max_tokens,
            )
        )
        if not records:
            return ""

        user_approved: List[MemoryRecord] = []
        verified_evidence: List[MemoryRecord] = []
        procedural_recipes: List[MemoryRecord] = []
        episodic_context: List[MemoryRecord] = []

        for r in records:
            if r.trust_level == MemoryTrustLevel.USER_APPROVED:
                user_approved.append(r)
            elif r.memory_type == MemoryType.PROCEDURAL:
                procedural_recipes.append(r)
            elif r.memory_type == MemoryType.EPISODIC:
                episodic_context.append(r)
            else:
                verified_evidence.append(r)

        # Budget estimate (~4 chars per token)
        max_chars = max_tokens * 4
        current_chars = 0
        lines = [f"PROJECT MEMORY ({project_id}):"]

        def _add_section(heading: str, items: List[MemoryRecord], max_content_len: int = 180):
            nonlocal current_chars
            if not items or current_chars >= max_chars:
                return
            lines.append(f"\n{heading}:")
            for item in items:
                snippet = item.content.strip().replace("\n", " ")[:max_content_len]
                line = f"- [{item.memory_type.value} | conf={item.confidence:.2f}] {item.title}: {snippet}"
                if current_chars + len(line) > max_chars:
                    break
                lines.append(line)
                current_chars += len(line)

        # 1. User-Approved facts first (inviolable truths)
        _add_section("USER-APPROVED PREFERENCES & CONSTRAINTS (Inviolable)", user_approved, 220)

        # 2. Procedural workflows
        _add_section("PROVEN WORKFLOW RECIPES", procedural_recipes, 180)

        # 3. Verified evidence
        _add_section("VERIFIED TECHNICAL EVIDENCE", verified_evidence, 180)

        # 4. Recent episodic context
        _add_section("PRIOR RUN OUTCOMES", episodic_context, 160)

        return "\n".join(lines)

    def extract_and_store_from_run(
        self,
        result: DeepAgentResult,
        project_id: str = "default",
    ) -> Dict[str, int]:
        extracted = self.extractor.extract_from_run(result, project_id=project_id)
        inserted = 0
        reinforced = 0
        superseded_total = 0
        for rec in extracted:
            outcome = self.store(rec)
            if outcome["action"] == "inserted":
                inserted += 1
            else:
                reinforced += 1
            superseded_total += len(outcome.get("superseded", []))

        # Clear ephemeral working memories from this run
        self.consolidator.prune_working_memories(project_id=project_id, run_id=result.run_id)

        return {
            "extracted": len(extracted),
            "inserted": inserted,
            "reinforced": reinforced,
            "superseded": superseded_total,
        }

    def list_memories(
        self,
        project_id: str = "default",
        memory_type: Optional[str] = None,
        status: Optional[str] = None,
        trust_level: Optional[str] = None,
        search: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> Dict[str, Any]:
        with db_module.SessionLocal() as db:
            q = db.query(DeepProjectMemory).filter(DeepProjectMemory.project_id == project_id)
            if memory_type:
                q = q.filter(DeepProjectMemory.memory_type == memory_type)
            if status:
                q = q.filter(DeepProjectMemory.status == status)
            if trust_level:
                q = q.filter(DeepProjectMemory.trust_level == trust_level)
            if search and search.strip():
                term = f"%{search.strip()}%"
                q = q.filter(
                    (DeepProjectMemory.title.ilike(term)) | (DeepProjectMemory.content.ilike(term))
                )

            total = q.count()
            rows = q.order_by(
                DeepProjectMemory.importance.desc(),
                DeepProjectMemory.updated_at.desc(),
            ).offset(offset).limit(limit).all()

            records = [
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
                    access_count=int(r.access_count or 0),
                    created_at=r.created_at.isoformat() if r.created_at else "",
                    updated_at=r.updated_at.isoformat() if r.updated_at else "",
                    last_accessed_at=r.last_accessed_at.isoformat() if r.last_accessed_at else None,
                    expires_at=r.expires_at.isoformat() if r.expires_at else None,
                    linked_doc_id=r.linked_doc_id,
                    metadata=r.metadata_json or {},
                )
                for r in rows
            ]
            return {"memories": records, "total": total, "limit": limit, "offset": offset}

    def get_stats(self, project_id: str = "default") -> Dict[str, Any]:
        with db_module.SessionLocal() as db:
            rows = db.query(DeepProjectMemory).filter(DeepProjectMemory.project_id == project_id).all()
            by_type: Dict[str, int] = {}
            by_status: Dict[str, int] = {}
            by_trust: Dict[str, int] = {}
            user_approved = 0
            verified = 0
            active = 0

            for r in rows:
                by_type[r.memory_type] = by_type.get(r.memory_type, 0) + 1
                status = r.status or "active"
                by_status[status] = by_status.get(status, 0) + 1
                by_trust[r.trust_level] = by_trust.get(r.trust_level, 0) + 1
                if r.trust_level == MemoryTrustLevel.USER_APPROVED.value:
                    user_approved += 1
                elif r.trust_level == MemoryTrustLevel.VERIFIED_EVIDENCE.value:
                    verified += 1
                if status == MemoryStatus.ACTIVE.value:
                    active += 1

            return {
                "total_memories": len(rows),
                "by_type": by_type,
                "by_status": by_status,
                "by_trust": by_trust,
                "user_approved_count": user_approved,
                "verified_evidence_count": verified,
                "active_count": active,
            }

    def prune_expired(self, project_id: Optional[str] = None) -> int:
        return self.consolidator.prune_expired(project_id=project_id)
