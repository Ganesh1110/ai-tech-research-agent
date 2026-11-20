"""Schemas for Deep Agent Long-term Project Memory."""

from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class MemoryType(str, Enum):
    EPISODIC = "episodic"
    SEMANTIC = "semantic"
    PROCEDURAL = "procedural"
    WORKING = "working"


class MemoryTrustLevel(str, Enum):
    USER_APPROVED = "user_approved"
    VERIFIED_EVIDENCE = "verified_evidence"
    AGENT_ASSUMPTION = "agent_assumption"


class MemoryStatus(str, Enum):
    ACTIVE = "active"
    ARCHIVED = "archived"
    SUPERSEDED = "superseded"


class MemoryRecord(BaseModel):
    memory_id: str
    project_id: str = "default"
    memory_type: MemoryType
    title: str
    content: str
    trust_level: MemoryTrustLevel = MemoryTrustLevel.AGENT_ASSUMPTION
    confidence: float = 0.7
    importance: float = 0.5
    status: MemoryStatus = MemoryStatus.ACTIVE
    source_run_id: Optional[str] = None
    source_step: Optional[int] = None
    source_agent_id: str = "coordinator"
    evidence_urls: List[str] = Field(default_factory=list)
    tags: List[str] = Field(default_factory=list)
    access_count: int = 0
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    updated_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    last_accessed_at: Optional[str] = None
    expires_at: Optional[str] = None
    linked_doc_id: Optional[int] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)
    relevance_score: Optional[float] = None


class MemoryQuery(BaseModel):
    query: str
    project_id: str = "default"
    memory_types: Optional[List[MemoryType]] = None
    statuses: Optional[List[MemoryStatus]] = None
    source_agent_id: Optional[str] = None
    trust_levels: Optional[List[MemoryTrustLevel]] = None
    min_confidence: float = 0.0
    min_importance: float = 0.0
    after_date: Optional[str] = None
    limit: int = 8
    max_tokens: int = 750


class CreateMemoryPayload(BaseModel):
    project_id: str = "default"
    memory_type: MemoryType = MemoryType.SEMANTIC
    title: str
    content: str
    trust_level: MemoryTrustLevel = MemoryTrustLevel.USER_APPROVED
    confidence: float = 1.0
    importance: float = 0.7
    tags: List[str] = Field(default_factory=list)
    evidence_urls: List[str] = Field(default_factory=list)
    linked_doc_id: Optional[int] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)


class UpdateMemoryPayload(BaseModel):
    title: Optional[str] = None
    content: Optional[str] = None
    trust_level: Optional[MemoryTrustLevel] = None
    confidence: Optional[float] = None
    importance: Optional[float] = None
    status: Optional[MemoryStatus] = None
    tags: Optional[List[str]] = None
    evidence_urls: Optional[List[str]] = None
    linked_doc_id: Optional[int] = None
    metadata: Optional[Dict[str, Any]] = None


class MemoryStats(BaseModel):
    total_memories: int
    by_type: Dict[str, int]
    by_status: Dict[str, int]
    by_trust: Dict[str, int]
    user_approved_count: int
    verified_evidence_count: int
    active_count: int
