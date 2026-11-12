"""Scores a DeepAgentResult against BenchmarkCase expectations."""

from __future__ import annotations

from typing import List

from app.agent.deep_benchmarks.schemas import BenchmarkCase, BenchmarkCaseResult
from app.agent.deep_state import DeepAgentResult


class BenchmarkEvaluator:
    """Evaluates deterministic and quality criteria for a single benchmark case."""

    @staticmethod
    def score_case(
        case: BenchmarkCase,
        result: DeepAgentResult,
        latency_ms: float,
    ) -> BenchmarkCaseResult:
        reasons: List[str] = []
        metrics = result.metrics or {}
        eval_info = metrics.get("evaluation") or {}
        eval_score = float(eval_info.get("overall_score", 1.0 if result.status.value == case.expected_status else 0.0))

        if result.status.value != case.expected_status:
            reasons.append(
                f"Expected status '{case.expected_status}', got '{result.status.value}'"
            )

        used_tools = {
            tc.tool
            for step in result.steps
            for tc in step.tool_calls
        }
        missing_tools = [t for t in case.expected_tools if t not in used_tools]
        if missing_tools:
            reasons.append(f"Missing expected tools: {', '.join(missing_tools)}")

        missing_artifacts = [
            a for a in case.expected_artifacts if a not in (result.workspace_artifacts or [])
        ]
        if missing_artifacts:
            reasons.append(f"Missing expected artifacts: {', '.join(missing_artifacts)}")

        if case.min_eval_score > 0.0 and eval_score < case.min_eval_score:
            reasons.append(
                f"Evaluation score {eval_score:.2f} < min_eval_score {case.min_eval_score:.2f}"
            )

        tool_calls_total = sum(len(s.tool_results) for s in result.steps)
        tool_calls_succeeded = sum(
            1 for s in result.steps for tr in s.tool_results if tr.success
        )
        sc = metrics.get("self_correction") or {}
        usage = metrics.get("usage") or {}

        return BenchmarkCaseResult(
            case_id=case.case_id,
            category=case.category.value,
            split=case.split,
            passed=len(reasons) == 0,
            status=result.status.value,
            eval_score=round(eval_score, 3),
            latency_ms=round(latency_ms, 2),
            total_tokens=int(usage.get("total_tokens") or 0),
            estimated_cost_usd=float(usage.get("estimated_cost_usd") or 0.0),
            tool_calls_total=tool_calls_total,
            tool_calls_succeeded=tool_calls_succeeded,
            self_correction_failures=int(sc.get("total_failures") or 0),
            self_correction_recoveries=int(sc.get("recoveries_succeeded") or 0),
            approvals_requested=len(result.pending_approvals or []),
            reasons=reasons,
        )
