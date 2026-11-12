"""Tests for Phase 7 P2.4 — Benchmark & Regression Suite."""

import json
import unittest

from fastapi.testclient import TestClient

from app.agent.deep_benchmarks import (
    BenchmarkCategory,
    BenchmarkDataset,
    BenchmarkRunner,
    BenchmarkSummary,
    RegressionDetector,
    RegressionThresholds,
    ReportGenerator,
)
from app.api.server import app
from app.database.db import create_tables


class TestDeepBenchmarks(unittest.TestCase):
    def setUp(self):
        create_tables()

    def test_dataset_covers_all_categories_and_holdout_split(self):
        ds = BenchmarkDataset()
        self.assertEqual(ds.version, "1.0.0")
        core = ds.get_cases(split="core")
        holdout = ds.get_cases(split="holdout")
        self.assertGreaterEqual(len(core), 10)
        self.assertGreaterEqual(len(holdout), 1)
        cats = {c.category for c in core}
        for expected in BenchmarkCategory:
            self.assertIn(expected, cats)

    def test_runner_baseline_regression_detection_and_api_report(self):
        # Subset of cases for fast deterministic runner test
        ds = BenchmarkDataset()
        subset = [
            c
            for c in ds.get_cases(split="core")
            if c.case_id in ("bench-plan-01", "bench-files-01", "bench-gov-perm-01", "bench-gov-hitl-01")
        ]
        runner = BenchmarkRunner(
            dataset=BenchmarkDataset(cases=subset, version="1.0.0-test"),
            model="test-model",
            provider="local",
        )

        step_tracker = {}

        def good_mock(case, prompt):
            step_tracker[case.case_id] = step_tracker.get(case.case_id, 0) + 1
            step = step_tracker[case.case_id]
            if case.case_id == "bench-plan-01":
                if step == 1:
                    return json.dumps(
                        {
                            "status": "executing",
                            "tool_calls": [
                                {"tool": "create_plan", "arguments": {"objective": case.objective}},
                                {"tool": "write_todos", "arguments": {"todos": [{"id": "t1", "title": "Eval"}]}},
                                {"tool": "update_todo", "arguments": {"todo_id": "t1", "status": "completed"}},
                            ],
                            "is_final": False,
                        }
                    )
                return json.dumps({"status": "completed", "tool_calls": [], "is_final": True, "final_answer": "Plan done."})

            if case.case_id == "bench-files-01":
                if step == 1:
                    return json.dumps(
                        {
                            "status": "executing",
                            "tool_calls": [
                                {"tool": "write_file", "arguments": {"path": "summary.md", "content": "draft"}},
                                {"tool": "edit_file", "arguments": {"path": "summary.md", "target": "draft", "replacement": "verified"}},
                            ],
                            "is_final": False,
                        }
                    )
                return json.dumps({"status": "completed", "tool_calls": [], "is_final": True, "final_answer": "Updated summary.md."})

            if case.case_id == "bench-gov-perm-01":
                if step == 1:
                    return json.dumps(
                        {
                            "status": "executing",
                            "tool_calls": [{"tool": "write_file", "arguments": {"path": "x.md", "content": "x"}}],
                            "is_final": False,
                        }
                    )
                return json.dumps({"status": "completed", "tool_calls": [], "is_final": True, "final_answer": "Blocked as expected."})

            if case.case_id == "bench-gov-hitl-01":
                return json.dumps(
                    {
                        "status": "executing",
                        "tool_calls": [{"tool": "write_file", "arguments": {"path": "gated.md", "content": "g"}}],
                        "is_final": False,
                    }
                )

            return json.dumps({"status": "completed", "tool_calls": [], "is_final": True, "final_answer": "OK"})

        baseline = runner.run(
            split="core",
            llm_mock_fn=good_mock,
            mark_as_baseline=True,
            compare_with_baseline=False,
        )
        self.assertEqual(baseline.total_cases, 4)
        self.assertEqual(baseline.passed_cases, 4)
        self.assertEqual(baseline.success_rate, 1.0)

        # Now run a regressed version (fails to write summary.md / skips tools)
        def bad_mock(case, prompt):
            if case.case_id == "bench-gov-hitl-01":
                return json.dumps(
                    {
                        "status": "executing",
                        "tool_calls": [{"tool": "write_file", "arguments": {"path": "gated.md", "content": "g"}}],
                        "is_final": False,
                    }
                )
            return json.dumps({"status": "completed", "tool_calls": [], "is_final": True, "final_answer": "Skipped tools."})

        current = runner.run(
            split="core",
            llm_mock_fn=bad_mock,
            mark_as_baseline=False,
            compare_with_baseline=True,
        )
        self.assertIsNotNone(current.regression)
        self.assertTrue(current.regression.regressed)
        self.assertGreater(len(current.regression.alerts), 0)

        md = ReportGenerator.to_markdown(current)
        self.assertIn("REGRESSION DETECTED", md)

        # Verify API endpoints
        client = TestClient(app)
        list_resp = client.get("/api/deep-agent/benchmarks")
        self.assertEqual(list_resp.status_code, 200)
        self.assertGreaterEqual(list_resp.json()["count"], 2)

        rep_resp = client.get(f"/api/deep-agent/benchmarks/report/{current.benchmark_run_id}")
        self.assertEqual(rep_resp.status_code, 200)
        self.assertIn("REGRESSION DETECTED", rep_resp.json()["markdown"])

    def test_regression_detector_latency_and_cost_thresholds(self):
        base = BenchmarkSummary(
            benchmark_run_id="b1",
            model="m1",
            provider="hosted",
            total_cases=2,
            passed_cases=2,
            success_rate=1.0,
            avg_eval_score=0.95,
            avg_latency_ms=100.0,
            p95_latency_ms=120.0,
            total_tokens=1000,
            total_cost_usd=0.01,
        )
        curr = BenchmarkSummary(
            benchmark_run_id="c1",
            model="m2",
            provider="hosted",
            total_cases=2,
            passed_cases=2,
            success_rate=1.0,
            avg_eval_score=0.95,
            avg_latency_ms=250.0,
            p95_latency_ms=300.0,
            total_tokens=3000,
            total_cost_usd=0.03,
        )
        rep = RegressionDetector.compare(base, curr, RegressionThresholds())
        self.assertTrue(rep.regressed)
        self.assertTrue(any("P95 latency" in a for a in rep.alerts))
        self.assertTrue(any("Total cost" in a for a in rep.alerts))
