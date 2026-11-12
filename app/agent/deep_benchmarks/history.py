"""Persistent storage and baseline lookup for DeepAgentBenchmarkRun."""

from __future__ import annotations

from typing import List, Optional

import app.database.db as db_module
from app.agent.deep_benchmarks.schemas import (
    BenchmarkCaseResult,
    BenchmarkSummary,
    RegressionReport,
)
from app.database.models import DeepAgentBenchmarkRun


def _row_to_summary(row: DeepAgentBenchmarkRun) -> BenchmarkSummary:
    return BenchmarkSummary(
        benchmark_run_id=row.benchmark_run_id,
        dataset_version=row.dataset_version,
        model=row.model,
        provider=row.provider,
        prompt_version=row.prompt_version,
        is_baseline=bool(row.is_baseline),
        total_cases=row.total_cases,
        passed_cases=row.passed_cases,
        success_rate=row.success_rate,
        avg_eval_score=row.avg_eval_score,
        avg_latency_ms=row.avg_latency_ms,
        p95_latency_ms=row.p95_latency_ms,
        total_tokens=row.total_tokens,
        total_cost_usd=row.total_cost_usd,
        case_results=[BenchmarkCaseResult(**c) for c in (row.results_json or [])],
        regression=RegressionReport(**row.regression_json)
        if isinstance(row.regression_json, dict)
        else None,
        created_at=row.created_at.isoformat() if row.created_at else "",
    )


class BenchmarkHistory:
    """Persists and retrieves historical benchmark runs."""

    @staticmethod
    def save(summary: BenchmarkSummary) -> bool:
        try:
            with db_module.SessionLocal() as db:
                row = DeepAgentBenchmarkRun(
                    benchmark_run_id=summary.benchmark_run_id,
                    dataset_version=summary.dataset_version,
                    model=summary.model,
                    provider=summary.provider,
                    prompt_version=summary.prompt_version,
                    is_baseline=summary.is_baseline,
                    total_cases=summary.total_cases,
                    passed_cases=summary.passed_cases,
                    success_rate=summary.success_rate,
                    avg_eval_score=summary.avg_eval_score,
                    avg_latency_ms=summary.avg_latency_ms,
                    p95_latency_ms=summary.p95_latency_ms,
                    total_tokens=summary.total_tokens,
                    total_cost_usd=summary.total_cost_usd,
                    results_json=[c.model_dump() for c in summary.case_results],
                    regression_json=summary.regression.model_dump()
                    if summary.regression
                    else None,
                )
                db.add(row)
                db.commit()
            return True
        except Exception:
            return False

    @staticmethod
    def get_baseline(dataset_version: str = "1.0.0") -> Optional[BenchmarkSummary]:
        with db_module.SessionLocal() as db:
            row = (
                db.query(DeepAgentBenchmarkRun)
                .filter(
                    DeepAgentBenchmarkRun.dataset_version == dataset_version,
                    DeepAgentBenchmarkRun.is_baseline.is_(True),
                )
                .order_by(DeepAgentBenchmarkRun.created_at.desc())
                .first()
            )
            return _row_to_summary(row) if row is not None else None

    @staticmethod
    def get_run(benchmark_run_id: str) -> Optional[BenchmarkSummary]:
        with db_module.SessionLocal() as db:
            row = db.get(DeepAgentBenchmarkRun, benchmark_run_id)
            return _row_to_summary(row) if row is not None else None

    @staticmethod
    def list_runs(limit: int = 20) -> List[BenchmarkSummary]:
        with db_module.SessionLocal() as db:
            rows = (
                db.query(DeepAgentBenchmarkRun)
                .order_by(DeepAgentBenchmarkRun.created_at.desc())
                .limit(max(1, min(int(limit), 100)))
                .all()
            )
            return [_row_to_summary(r) for r in rows]
