"""Detects quality, latency, and cost regressions against a saved baseline."""

from __future__ import annotations

from typing import Dict, List

from app.agent.deep_benchmarks.schemas import (
    BenchmarkSummary,
    RegressionReport,
    RegressionThresholds,
)


class RegressionDetector:
    """Compares current BenchmarkSummary against a baseline BenchmarkSummary."""

    @staticmethod
    def compare(
        baseline: BenchmarkSummary,
        current: BenchmarkSummary,
        thresholds: RegressionThresholds | None = None,
    ) -> RegressionReport:
        th = thresholds or RegressionThresholds()
        alerts: List[str] = []

        success_delta = round(current.success_rate - baseline.success_rate, 4)
        eval_delta = round(current.avg_eval_score - baseline.avg_eval_score, 4)
        p95_delta = round(current.p95_latency_ms - baseline.p95_latency_ms, 2)
        cost_delta = round(current.total_cost_usd - baseline.total_cost_usd, 8)

        if success_delta < -th.max_success_rate_drop:
            alerts.append(
                f"Success rate dropped by {abs(success_delta):.2%} "
                f"({baseline.success_rate:.2%} -> {current.success_rate:.2%})"
            )

        if eval_delta < -th.max_eval_score_drop:
            alerts.append(
                f"Average evaluation score dropped by {abs(eval_delta):.3f} "
                f"({baseline.avg_eval_score:.3f} -> {current.avg_eval_score:.3f})"
            )

        if baseline.p95_latency_ms > 0:
            lat_ratio = p95_delta / baseline.p95_latency_ms
            if lat_ratio > th.max_p95_latency_increase_ratio:
                alerts.append(
                    f"P95 latency increased by {lat_ratio:.1%} "
                    f"({baseline.p95_latency_ms:.1f}ms -> {current.p95_latency_ms:.1f}ms)"
                )

        if baseline.total_cost_usd > 0:
            cost_ratio = cost_delta / baseline.total_cost_usd
            if cost_ratio > th.max_cost_increase_ratio:
                alerts.append(
                    f"Total cost increased by {cost_ratio:.1%} "
                    f"(${baseline.total_cost_usd:.6f} -> ${current.total_cost_usd:.6f})"
                )

        deltas: Dict[str, float] = {
            "success_rate_delta": success_delta,
            "avg_eval_score_delta": eval_delta,
            "p95_latency_ms_delta": p95_delta,
            "total_cost_usd_delta": cost_delta,
        }

        return RegressionReport(
            regressed=len(alerts) > 0,
            baseline_run_id=baseline.benchmark_run_id,
            current_run_id=current.benchmark_run_id,
            deltas=deltas,
            alerts=alerts,
        )
