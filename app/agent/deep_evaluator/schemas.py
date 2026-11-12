"""Schemas and policy for the Independent Deep Agent Evaluator."""

from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class EvaluationDecision(str, Enum):
    PASS = "pass"
    REVISE = "revise"
    ESCALATE = "escalate"


class EvaluationScores(BaseModel):
    correctness: float = 1.0
    completeness: float = 1.0
    evidence: float = 1.0
    artifact_quality: float = 1.0
    overall: float = 1.0


class EvaluationPolicy(BaseModel):
    min_pass_score: float = 0.70
    max_revisions: int = 2
    require_citations_when_sources_present: bool = False
    require_non_empty_answer: bool = True


class EvaluationReport(BaseModel):
    evaluation_id: str
    run_id: str
    objective: str
    decision: EvaluationDecision
    passed: bool
    overall_score: float
    scores: EvaluationScores
    criteria: List[str] = Field(default_factory=list)
    issues: List[str] = Field(default_factory=list)
    feedback: str = ""
    revision_round: int = 0
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
