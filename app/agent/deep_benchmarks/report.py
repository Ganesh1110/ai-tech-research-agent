"""Generates Markdown & structured comparison reports from BenchmarkSummary."""

from __future__ import annotations

from app.agent.deep_benchmarks.schemas import BenchmarkSummary


class ReportGenerator:
    """Formats benchmark & regression results into readable Markdown reports."""

    @staticmethod
    def to_markdown(summary: BenchmarkSummary) -> str:
        lines = [
            f"# Deep Agent Benchmark Report — `{summary.benchmark_run_id}`",
            f"- **Dataset Version:** `{summary.dataset_version}` | **Model:** `{summary.model}` ({summary.provider}) | **Prompt:** `{summary.prompt_version}`",
            f"- **Success Rate:** {summary.passed_cases}/{summary.total_cases} ({summary.success_rate:.1%})",
            f"- **Avg Eval Score:** {summary.avg_eval_score:.3f} | **Tool Success:** {summary.tool_success_rate:.1%}",
            f"- **Latency:** avg {summary.avg_latency_ms:.1f}ms | P95 {summary.p95_latency_ms:.1f}ms",
            f"- **Usage:** {summary.total_tokens} tokens | Est Cost: ${summary.total_cost_usd:.6f}",
            "",
        ]

        if summary.regression is not None:
            reg = summary.regression
            status = "REGRESSION DETECTED" if reg.regressed else "NO REGRESSION"
            lines.append(f"## Baseline Comparison (`{reg.baseline_run_id}`): **{status}**")
            if reg.alerts:
                for alert in reg.alerts:
                    lines.append(f"- ALERT: {alert}")
            else:
                lines.append("- All quality, latency, and cost metrics within thresholds.")
            lines.append("")

        lines.append("## Case Breakdown")
        lines.append("| Case | Category | Split | Status | Score | Latency (ms) | Notes |")
        lines.append("|---|---|---|---|---|---|---|")
        for c in summary.case_results:
            notes = "; ".join(c.reasons) if c.reasons else "PASS"
            lines.append(
                f"| `{c.case_id}` | {c.category} | {c.split} | {c.status} | {c.eval_score:.2f} | {c.latency_ms:.1f} | {notes} |"
            )

        return "\n".join(lines)
