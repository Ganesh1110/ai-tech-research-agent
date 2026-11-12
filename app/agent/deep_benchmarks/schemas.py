"""Schemas for Deep Agent Benchmark & Regression Suite."""

from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class BenchmarkCategory(str, Enum):
    RESEARCH_GROUNDED = "research_grounded"
    MULTI_STEP_PLANNING = "multi_step_planning"
    FILE_OPERATIONS = "file_operations"
    TOOL_SELECTION = "tool_selection"
    MULTI_AGENT_DELEGATION = "multi_agent_delegation"
    PARALLEL_EXECUTION = "parallel_execution"
    FAILURE_RECOVERY = "failure_recovery"
    MEMORY_RETRIEVAL = "memory_retrieval"
    GOVERNANCE_SECURITY = "governance_security"


class BenchmarkCase(BaseModel):
    case_id: str
    category: BenchmarkCategory
    objective: str
    split: str = "core"  # "core" | "holdout"
    permission_profile: str = "full"
    require_approval_for: List[str] = Field(default_factory=list)
    expected_status: str = "completed"
    expected_tools: List[str] = Field(default_factory=list)
    expected_artifacts: List[str] = Field(default_factory=list)
    min_eval_score: float = 0.70
    project_id: str = "benchmark"


class BenchmarkCaseResult(BaseModel):
    case_id: str
    category: str
    split: str
    passed: bool
    status: str
    eval_score: float
    latency_ms: float
    total_tokens: int
    estimated_cost_usd: float
    tool_calls_total: int = 0
    tool_calls_succeeded: int = 0
    self_correction_failures: int = 0
    self_correction_recoveries: int = 0
    approvals_requested: int = 0
    reasons: List[str] = Field(default_factory=list)


class RegressionThresholds(BaseModel):
    max_success_rate_drop: float = 0.05
    max_eval_score_drop: float = 0.05
    max_p95_latency_increase_ratio: float = 0.35
    max_cost_increase_ratio: float = 0.35


class RegressionReport(BaseModel):
    regressed: bool
    baseline_run_id: str
    current_run_id: str
    deltas: Dict[str, float] = Field(default_factory=dict)
    alerts: List[str] = Field(default_factory=list)


class BenchmarkSummary(BaseModel):
    benchmark_run_id: str
    dataset_version: str = "1.0.0"
    model: str
    provider: str
    prompt_version: str = "system_prompt.txt"
    is_baseline: bool = False
    total_cases: int
    passed_cases: int
    success_rate: float
    avg_eval_score: float
    avg_latency_ms: float
    p95_latency_ms: float
    total_tokens: int
    total_cost_usd: float
    tool_success_rate: float = 1.0
    case_results: List[BenchmarkCaseResult] = Field(default_factory=list)
    regression: Optional[RegressionReport] = None
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
