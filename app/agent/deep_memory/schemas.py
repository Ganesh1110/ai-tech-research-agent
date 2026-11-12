"""Schemas for Deep Agent Long-term Project Memory."""

from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import List, Optional

from pydantic import BaseModel, Field


class MemoryType(str, Enum):
    EPISODIC = "episodic"
    SEMANTIC = "semantic"
    PROCEDURAL = "procedural"


class MemoryTrustLevel(str, Enum):
    USER_APPROVED = "user_approved"
    VERIFIED_EVIDENCE = "verified_evidence"
    AGENT_ASSUMPTION = "agent_assumption"


class MemoryRecord(BaseModel):
    memory_id: str
    project_id: str = "default"
    memory_type: MemoryType
    title: str
    content: str
    trust_level: MemoryTrustLevel = MemoryTrustLevel.AGENT_ASSUMPTION
    confidence: float = 0.7
    source_run_id: Optional[str] = None
    source_step: Optional[int] = None
    source_agent_id: str = "coordinator"
    evidence_urls: List[str] = Field(default_factory=list)
    tags: List[str] = Field(default_factory=list)
    access_count: int = 0
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    updated_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    expires_at: Optional[str] = None
    relevance_score: Optional[float] = None


class MemoryQuery(BaseModel):
    query: str
    project_id: str = "default"
    memory_types: Optional[List[MemoryType]] = None
    source_agent_id: Optional[str] = None
    trust_levels: Optional[List[MemoryTrustLevel]] = None
    min_confidence: float = 0.0
    after_date: Optional[str] = None
    limit: int = 8
