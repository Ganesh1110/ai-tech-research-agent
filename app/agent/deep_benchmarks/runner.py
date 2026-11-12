"""Executes BenchmarkDataset cases against DeepAgent and aggregates metrics."""

from __future__ import annotations

import math
import tempfile
import time
import uuid
from typing import Callable, List, Optional
from unittest.mock import patch

from app.agent.deep_agent import DeepAgent
from app.agent.deep_approvals import ApprovalPolicy
from app.agent.deep_benchmarks.dataset import BenchmarkDataset
from app.agent.deep_benchmarks.evaluator import BenchmarkEvaluator
from app.agent.deep_benchmarks.history import BenchmarkHistory
from app.agent.deep_benchmarks.regression import RegressionDetector
from app.agent.deep_benchmarks.schemas import (
    BenchmarkCase,
    BenchmarkCaseResult,
    BenchmarkCategory,
    BenchmarkSummary,
    RegressionThresholds,
)
from app.agent.deep_permissions import PermissionPolicy
from app.config import settings


def _p95(values: List[float]) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = max(0, min(len(ordered) - 1, math.ceil(0.95 * len(ordered)) - 1))
    return round(ordered[idx], 2)


class BenchmarkRunner:
    """Runs standardized Deep Agent benchmarks and detects regressions vs baseline."""

    def __init__(
        self,
        dataset: Optional[BenchmarkDataset] = None,
        model: Optional[str] = None,
        provider: Optional[str] = None,
        prompt_version: str = "system_prompt.txt",
        thresholds: Optional[RegressionThresholds] = None,
    ):
        self.dataset = dataset or BenchmarkDataset()
        self.model = model or settings.OLLAMA_MODEL
        self.provider = provider or settings.LLM_PROVIDER
        self.prompt_version = prompt_version
        self.thresholds = thresholds or RegressionThresholds()

    def run(
        self,
        split: Optional[str] = "core",
        categories: Optional[List[BenchmarkCategory]] = None,
        llm_mock_fn: Optional[Callable[[BenchmarkCase, str], str]] = None,
        save_history: bool = True,
        mark_as_baseline: bool = False,
        compare_with_baseline: bool = True,
    ) -> BenchmarkSummary:
        cases = self.dataset.get_cases(split=split, categories=categories)
        run_id = f"bench-{uuid.uuid4().hex[:10]}"
        case_results: List[BenchmarkCaseResult] = []

        for case in cases:
            with tempfile.TemporaryDirectory() as tmpdir:
                agent = DeepAgent(
                    model=self.model,
                    workspace_root=tmpdir,
                    max_steps=8,
                    permission_policy=PermissionPolicy(profile=case.permission_profile),
                    approval_policy=ApprovalPolicy(
                        require_approval_for=set(case.require_approval_for)
                    ),
                )
                t0 = time.monotonic()
                if llm_mock_fn is not None:
                    with patch.object(
                        agent,
                        "_call_llm",
                        side_effect=lambda prompt, system_prompt=None, timeout=None, _c=case: llm_mock_fn(_c, prompt),
                    ):
                        result = agent.run(case.objective, project_id=case.project_id)
                else:
                    result = agent.run(case.objective, project_id=case.project_id)
                latency_ms = (time.monotonic() - t0) * 1000.0

                case_results.append(
                    BenchmarkEvaluator.score_case(case, result, latency_ms=latency_ms)
                )

        total = len(case_results)
        passed = sum(1 for r in case_results if r.passed)
        latencies = [r.latency_ms for r in case_results]
        tc_total = sum(r.tool_calls_total for r in case_results)
        tc_ok = sum(r.tool_calls_succeeded for r in case_results)

        summary = BenchmarkSummary(
            benchmark_run_id=run_id,
            dataset_version=self.dataset.version,
            model=self.model,
            provider=self.provider,
            prompt_version=self.prompt_version,
            is_baseline=mark_as_baseline,
            total_cases=total,
            passed_cases=passed,
            success_rate=round(passed / max(1, total), 4),
            avg_eval_score=round(
                sum(r.eval_score for r in case_results) / max(1, total), 4
            ),
            avg_latency_ms=round(sum(latencies) / max(1, total), 2),
            p95_latency_ms=_p95(latencies),
            total_tokens=sum(r.total_tokens for r in case_results),
            total_cost_usd=round(sum(r.estimated_cost_usd for r in case_results), 8),
            tool_success_rate=round(tc_ok / max(1, tc_total), 4) if tc_total > 0 else 1.0,
            case_results=case_results,
        )

        if compare_with_baseline and not mark_as_baseline:
            baseline = BenchmarkHistory.get_baseline(self.dataset.version)
            if baseline is not None:
                summary.regression = RegressionDetector.compare(
                    baseline=baseline,
                    current=summary,
                    thresholds=self.thresholds,
                )

        if save_history:
            BenchmarkHistory.save(summary)

        return summary
