"""Tests for Phase 7 P1.4 — Unified LLM Usage Tracking."""

from __future__ import annotations

import concurrent.futures
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import app.database.db as db_module
from app.agent.agent import AutonomousAgent
from app.agent.deep_agent import DeepAgent
from app.agent.deep_evaluator import EvaluationPolicy, IndependentEvaluator
from app.agent.deep_permissions import PermissionPolicy
from app.agent.deep_scheduler import ParallelTaskScheduler
from app.agent.schemas import ResearchPlan
from app.agent.deep_state import DeepAgentSession, ExecutionPlan, TodoItem, persist_checkpoint
from app.agent.deep_tools.subagents import SubAgentTools
from app.agent.deep_usage_tracker import (
    DeepUsageTracker,
    ModelPricing,
    aggregate_streaming_usage,
    extract_provider_usage,
    get_usage_history,
    get_usage_summary,
    normalize_token_usage,
)
from app.api.server import app
from app.database.db import apply_schema_migrations
from app.database.models import Base, DeepAgentUsageEvent
from app.llm.ollama_client import OllamaClient


class TestUsageNormalizationAndStreaming(unittest.TestCase):
    def test_1_openai_usage_normalization(self):
        raw = {
            "id": "chatcmpl-1",
            "usage": {"prompt_tokens": 120, "completion_tokens": 30, "total_tokens": 150},
        }
        norm = normalize_token_usage(raw)
        self.assertEqual(norm["usage_source"], "provider_reported")
        self.assertFalse(norm["is_estimated"])
        self.assertEqual(norm["input_tokens"], 120)
        self.assertEqual(norm["output_tokens"], 30)
        self.assertEqual(norm["total_tokens"], 150)
        self.assertEqual(norm["raw_usage"]["prompt_tokens"], 120)

    def test_2_ollama_usage_normalization(self):
        raw = {"prompt_eval_count": 90, "eval_count": 45, "total_duration": 123456}
        norm = normalize_token_usage(raw)
        self.assertEqual(norm["usage_source"], "provider_reported")
        self.assertFalse(norm["is_estimated"])
        self.assertEqual(norm["input_tokens"], 90)
        self.assertEqual(norm["output_tokens"], 45)
        self.assertEqual(norm["total_tokens"], 135)
        self.assertEqual(norm["raw_usage"]["eval_count"], 45)

    def test_3_missing_usage_metadata_distinguishes_unavailable_from_zero(self):
        self.assertIsNone(extract_provider_usage({}))
        unavailable = normalize_token_usage({})
        self.assertEqual(unavailable["usage_source"], "estimated")
        self.assertTrue(unavailable["is_estimated"])
        self.assertIsNone(unavailable["input_tokens"])
        self.assertIsNone(unavailable["output_tokens"])
        self.assertIsNone(unavailable["total_tokens"])

        # Explicit zero reported by provider must stay 0 and provider_reported
        zero_reported = normalize_token_usage({"usage": {"prompt_tokens": 0, "completion_tokens": 0}})
        self.assertEqual(zero_reported["usage_source"], "provider_reported")
        self.assertEqual(zero_reported["total_tokens"], 0)

    def test_4_streaming_usage_aggregation(self):
        sse_chunks = [
            'data: {"choices":[{"delta":{"content":"Hello "}}]}',
            'data: {"choices":[{"delta":{"content":"world"}}]}',
            'data: {"choices":[],"usage":{"prompt_tokens":50,"completion_tokens":10,"total_tokens":60}}',
            "data: [DONE]",
        ]
        agg = aggregate_streaming_usage(sse_chunks)
        self.assertIsNotNone(agg)
        self.assertEqual(agg["usage_source"], "provider_reported")
        self.assertEqual(agg["total_tokens"], 60)

        client = OllamaClient(base_url="http://localhost:11434", model="llama3.1:8b")
        assembled = client.collect_stream_response(sse_chunks)
        self.assertEqual(assembled["message"]["content"], "Hello world")
        self.assertEqual(client.last_usage["total_tokens"], 60)


class TestUsageTrackingIntegration(unittest.TestCase):
    def setUp(self):
        self._tmpdir = tempfile.TemporaryDirectory()
        self._db_path = Path(self._tmpdir.name) / "test_p1_4.db"
        self._engine = create_engine(
            f"sqlite:///{self._db_path}",
            connect_args={"check_same_thread": False},
        )
        Base.metadata.create_all(bind=self._engine)
        apply_schema_migrations(self._engine)
        self._Session = sessionmaker(autocommit=False, autoflush=False, bind=self._engine)
        self._orig_engine = db_module.engine
        self._orig_session_local = db_module.SessionLocal
        db_module.engine = self._engine
        db_module.SessionLocal = self._Session

    def tearDown(self):
        db_module.engine = self._orig_engine
        db_module.SessionLocal = self._orig_session_local
        self._engine.dispose()
        self._tmpdir.cleanup()

    def test_5_subagent_usage_propagation(self):
        tracker = DeepUsageTracker(run_id="run-sub-1")
        session = DeepAgentSession(
            workspace_root=Path(self._tmpdir.name),
            model="gpt-4o-mini",
            base_url="https://api.example.com/v1",
            permission_policy=PermissionPolicy(profile="full"),
        )
        session.run_id = "run-sub-1"
        session.usage_tracker = tracker
        try:
            def _worker_factory():
                worker = AutonomousAgent(
                    model="gpt-4o-mini",
                    base_url="https://api.example.com/v1",
                    max_steps=1,
                    enable_web_search=False,
                    usage_tracker=tracker,
                )
                worker.planner.plan = lambda objective="", **kw: ResearchPlan(
                    objective=objective, subtasks=["Execute"]
                )
                worker.client.is_available = lambda: True
                worker.client._post = lambda path, payload, timeout=None: SimpleNamespace(
                    json=lambda: {
                        "message": {
                            "content": json.dumps(
                                {
                                    "thought": "Done",
                                    "status": "completed",
                                    "is_final": True,
                                    "final_answer": "Sub-agent findings",
                                }
                            )
                        },
                        "usage": {"prompt_tokens": 200, "completion_tokens": 40, "total_tokens": 240},
                    }
                )
                return worker

            spawn = SubAgentTools.spawn_agent(session=session, role="researcher", specialist_type="general")
            aid = spawn.data["agent_id"]
            SubAgentTools.delegate_task(
                session=session,
                agent_id=aid,
                objective="Research P1.4",
                agent_factory=_worker_factory,
            )
            SubAgentTools.wait_for_agent(session=session, agent_id=aid, timeout_seconds=5)
        finally:
            session.close()

        summary = tracker.summary()
        self.assertEqual(summary["total_tokens"], 240)
        self.assertIn(aid, summary["by_agent"])
        self.assertEqual(summary["by_agent"][aid]["model"], "gpt-4o-mini")
        self.assertEqual(summary["actual_vs_estimated"]["provider_reported_calls"], 1)

    def test_6_scheduler_worker_aggregation(self):
        tracker = DeepUsageTracker(run_id="run-sched-1")
        session = DeepAgentSession(
            workspace_root=Path(self._tmpdir.name),
            model="llama3.1:8b",
            base_url="http://127.0.0.1:11434",
        )
        session.run_id = "run-sched-1"
        session.usage_tracker = tracker
        session.plan = ExecutionPlan(
            objective="Parallel work",
            todos=[
                TodoItem(id="t1", title="Task 1", description="A"),
                TodoItem(id="t2", title="Task 2", description="B"),
            ],
        )
        persist_checkpoint(session, objective="Parallel work", total_steps=0)
        try:
            def _factory():
                w = AutonomousAgent(
                    model="llama3.1:8b",
                    base_url="http://127.0.0.1:11434",
                    max_steps=1,
                    enable_web_search=False,
                )
                w.planner.plan = lambda objective="", **kw: ResearchPlan(
                    objective=objective, subtasks=["Execute"]
                )
                w.client.is_available = lambda: True
                w.client._post = lambda path, payload, timeout=None: SimpleNamespace(
                    json=lambda: {
                        "message": {
                            "content": json.dumps(
                                {
                                    "thought": "Done",
                                    "status": "completed",
                                    "is_final": True,
                                    "final_answer": "Worker output",
                                }
                            )
                        },
                        "prompt_eval_count": 70,
                        "eval_count": 30,
                    }
                )
                return w

            sched = ParallelTaskScheduler(session=session, max_concurrency=2, agent_factory=_factory)
            res = sched.run()
            self.assertEqual(
                len(res.completed_ids),
                2,
                f"failed={res.failed_ids}, notes={[t.notes for t in session.plan.todos]}",
            )
        finally:
            session.close()

        summary = tracker.summary()
        self.assertEqual(summary["llm_calls"], 2)
        self.assertEqual(summary["total_tokens"], 200)
        self.assertEqual(summary["actual_api_cost_usd"], 0.0)
        self.assertGreater(summary["local_inference_cost_usd"], 0.0)

    def test_7_and_8_evaluator_verification_and_retry_usage(self):
        judge_calls = 0

        def _judge(objective: str, answer: str):
            nonlocal judge_calls
            judge_calls += 1
            return {
                "correctness": 0.0 if judge_calls == 1 else 0.95,
                "issues": ["Needs more detail"] if judge_calls == 1 else [],
                "usage": {"prompt_tokens": 110, "completion_tokens": 20, "total_tokens": 130},
            }

        evaluator = IndependentEvaluator(
            policy=EvaluationPolicy(min_pass_score=0.9, max_revisions=1),
            llm_judge_fn=_judge,
            persist=False,
        )
        agent = DeepAgent(
            model="gpt-4o-mini",
            base_url="https://api.example.com/v1",
            max_steps=3,
            evaluator=evaluator,
            permission_policy=PermissionPolicy(profile="full"),
        )
        replies = [
            {
                "message": {
                    "content": json.dumps(
                        {"status": "completed", "is_final": True, "final_answer": "Draft answer"}
                    )
                },
                "usage": {"prompt_tokens": 100, "completion_tokens": 25, "total_tokens": 125},
            },
            {
                "message": {
                    "content": json.dumps(
                        {"status": "completed", "is_final": True, "final_answer": "Revised final answer"}
                    )
                },
                "usage": {"prompt_tokens": 140, "completion_tokens": 35, "total_tokens": 175},
            },
        ]
        idx = {"i": 0}

        def _fake_post(path, payload, timeout=None):
            item = replies[min(idx["i"], len(replies) - 1)]
            idx["i"] += 1
            return SimpleNamespace(json=lambda: item)

        agent.client._post = _fake_post
        result = agent.run("Explain P1.4")
        usage = result.metrics["usage"]
        self.assertEqual(usage["by_role"]["coordinator"]["llm_calls"], 2)
        self.assertEqual(usage["by_role"]["evaluator"]["llm_calls"], 2)
        self.assertEqual(usage["total_tokens"], 125 + 130 + 175 + 130)
        history = get_usage_history(run_id=result.run_id)
        ops = {h["operation_type"] for h in history}
        self.assertIn("coordinator_step", ops)
        self.assertIn("coordinator_retry", ops)
        self.assertIn("evaluator_judge", ops)

    def test_9_duplicate_event_prevention(self):
        tracker = DeepUsageTracker(run_id="run-dup-1")
        r1 = tracker.record_llm_call(
            step_number=1,
            agent_id="coordinator",
            provider="hosted",
            model="gpt-4o-mini",
            operation="coordinator_step",
            latency_ms=10.0,
            response_data={"usage": {"prompt_tokens": 100, "completion_tokens": 50}},
            event_id="evt-fixed-1",
        )
        r2 = tracker.record_llm_call(
            step_number=1,
            agent_id="coordinator",
            provider="hosted",
            model="gpt-4o-mini",
            operation="coordinator_step",
            latency_ms=10.0,
            response_data={"usage": {"prompt_tokens": 100, "completion_tokens": 50}},
            event_id="evt-fixed-1",
        )
        self.assertTrue(r2.get("duplicate"))
        self.assertEqual(tracker.summary()["total_tokens"], 150)

        # Also verify DB uniqueness blocks duplicate persistence across tracker instances
        tracker2 = DeepUsageTracker(run_id="run-dup-1")
        tracker2.record_llm_call(
            step_number=1,
            agent_id="coordinator",
            provider="hosted",
            model="gpt-4o-mini",
            operation="coordinator_step",
            latency_ms=10.0,
            response_data={"usage": {"prompt_tokens": 100, "completion_tokens": 50}},
            event_id="evt-fixed-1",
        )
        with self._Session() as db:
            count = db.query(DeepAgentUsageEvent).filter(DeepAgentUsageEvent.event_id == "evt-fixed-1").count()
        self.assertEqual(count, 1)

    def test_10_concurrent_usage_persistence(self):
        tracker = DeepUsageTracker(run_id="run-conc-1")

        def _worker(i: int):
            return tracker.record_llm_call(
                step_number=i,
                agent_id=f"worker-{i}",
                provider="hosted",
                model="gpt-4o-mini",
                operation="parallel_task",
                latency_ms=5.0,
                response_data={"usage": {"prompt_tokens": 40, "completion_tokens": 10}},
                task_id=f"t-{i}",
            )

        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
            list(pool.map(_worker, range(12)))

        self.assertEqual(tracker.summary()["llm_calls"], 12)
        self.assertEqual(tracker.summary()["total_tokens"], 600)
        self.assertEqual(len(get_usage_history(run_id="run-conc-1", limit=50)), 12)

    def test_11_budget_reservation_and_reconciliation(self):
        tracker = DeepUsageTracker(run_id="run-bud-1", max_tokens=100, persist_events=False)
        self.assertIsNone(tracker.reserve_budget(estimated_tokens=60))
        # Second reservation of 50 would exceed 100
        self.assertIsNotNone(tracker.reserve_budget(estimated_tokens=50))
        tracker.record_llm_call(
            step_number=1,
            agent_id="worker-1",
            provider="hosted",
            model="gpt-4o-mini",
            operation="parallel_task",
            latency_ms=5.0,
            response_data={"usage": {"prompt_tokens": 30, "completion_tokens": 10}},
        )
        rec = tracker.reconcile_reservation(reserved_tokens=60, actual_tokens=40)
        self.assertEqual(rec["remaining_reserved_tokens"], 0)
        self.assertIsNone(tracker.reserve_budget(estimated_tokens=50))

    def test_12_actual_vs_estimated_cost_separation(self):
        pricing = {"gpt-4o-mini": ModelPricing(input_per_1m=1.0, output_per_1m=2.0)}
        tracker = DeepUsageTracker(run_id="run-cost-1", pricing_table=pricing, persist_events=False)
        # 1. Hosted provider-reported -> actual_cost_usd populated
        hosted_rep = tracker.record_llm_call(
            step_number=1,
            agent_id="coordinator",
            provider="hosted",
            model="gpt-4o-mini",
            operation="coordinator_step",
            latency_ms=10.0,
            response_data={"usage": {"prompt_tokens": 1_000_000, "completion_tokens": 0}},
        )
        self.assertEqual(hosted_rep["actual_cost_usd"], 1.0)
        self.assertEqual(hosted_rep["estimated_cost_usd"], 0.0)

        # 2. Hosted estimated -> actual_cost_usd MUST be None (never labeled as actual charge)
        hosted_est = tracker.record_llm_call(
            step_number=2,
            agent_id="coordinator",
            provider="hosted",
            model="gpt-4o-mini",
            operation="coordinator_step",
            latency_ms=10.0,
            response_data=None,
            prompt_text="a" * 400,
            reply_text="b" * 400,
        )
        self.assertIsNone(hosted_est["actual_cost_usd"])
        self.assertGreater(hosted_est["estimated_cost_usd"], 0.0)

        # 3. Local -> actual_cost_usd == 0.0, local_estimated_cost_usd > 0
        local_call = tracker.record_llm_call(
            step_number=3,
            agent_id="worker-1",
            provider="local",
            model="gpt-4o-mini",
            operation="parallel_task",
            latency_ms=10.0,
            response_data={"prompt_eval_count": 500_000, "eval_count": 0},
        )
        self.assertEqual(local_call["actual_cost_usd"], 0.0)
        self.assertEqual(local_call["local_estimated_cost_usd"], 0.5)

    def test_13_per_provider_model_and_api_reporting(self):
        tracker = DeepUsageTracker(run_id="run-api-1")
        tracker.record_llm_call(
            step_number=1,
            agent_id="coordinator",
            provider="hosted",
            model="gpt-4o-mini",
            operation="coordinator_step",
            latency_ms=12.0,
            response_data={"usage": {"prompt_tokens": 100, "completion_tokens": 50}},
        )
        tracker.record_llm_call(
            step_number=1,
            agent_id="sub-1",
            provider="local",
            model="llama3.1:8b",
            operation="subagent_run",
            latency_ms=20.0,
            response_data={"prompt_eval_count": 80, "eval_count": 20},
        )
        summary = get_usage_summary(run_id="run-api-1")
        self.assertIn("hosted:gpt-4o-mini", summary["by_provider_model"])
        self.assertIn("local:llama3.1:8b", summary["by_provider_model"])
        self.assertIn("coordinator", summary["by_role"])
        self.assertIn("sub_agent", summary["by_role"])

        client = TestClient(app)
        resp = client.get("/api/deep-agent/usage", params={"run_id": "run-api-1"})
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["total_tokens"], 250)
        self.assertIn("by_provider_model", body)
        self.assertIn("by_role", body)
        self.assertIn("actual_vs_estimated", body)
        self.assertIn("local_inference_cost_usd", body)


if __name__ == "__main__":
    unittest.main()
