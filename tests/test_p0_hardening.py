"""Phase 7 Production Hardening P0 tests:
- P0.1: Sub-Agent Permission Isolation
- P0.2: Database Schema Migrations
- P0.3: Benchmark CLI Runner
"""

import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from sqlalchemy import create_engine, text

from app.agent.agent import AutonomousAgent
from app.agent.deep_benchmarks import (
    BenchmarkDataset,
    BenchmarkHistory,
    run_benchmark_with_guards,
)
from app.agent.deep_permissions import PermissionPolicy, intersect_policies
from app.agent.deep_scheduler import ParallelTaskScheduler
from app.agent.deep_state import DeepAgentSession, restore_session_from_run
from app.agent.deep_tools import DEEP_TOOL_REGISTRY, PlanningTools, SubAgentTools
from app.agent.schemas import AgentResult, AgentStatus, ToolCall
from app.database.db import apply_schema_migrations, create_tables


class TestP01SubAgentPermissionIsolation(unittest.TestCase):
    def test_permission_intersection_never_escalates(self):
        # Full coordinator + restricted sub-agent -> restricted
        eff1 = intersect_policies(
            PermissionPolicy(profile="full"),
            subagent_profile="read_only",
        )
        self.assertTrue(eff1.is_allowed("read_file"))
        self.assertFalse(eff1.is_allowed("write_file"))
        self.assertFalse(eff1.is_allowed("spawn_agent"))

        # Restricted coordinator + full sub-agent -> stays restricted to coordinator!
        eff2 = intersect_policies(
            PermissionPolicy(profile="research_only"),
            subagent_profile="full",
        )
        self.assertTrue(eff2.is_allowed("search_web"))
        self.assertTrue(eff2.is_allowed("read_file"))
        self.assertFalse(eff2.is_allowed("write_file"))
        self.assertFalse(eff2.is_allowed("edit_file"))

    def test_legacy_autonomous_agent_cannot_bypass_permission_policy(self):
        ro_policy = PermissionPolicy(profile="planner_only")
        agent = AutonomousAgent(permission_policy=ro_policy)
        results = agent._execute_tool_calls(
            [
                ToolCall(
                    tool="search_web",
                    arguments={"query": "test"},
                    reason="Attempt prohibited legacy tool",
                )
            ],
            deadline=9999999999.0,
        )
        self.assertEqual(len(results), 1)
        self.assertFalse(results[0].success)
        self.assertIn("Permission denied", results[0].error)

    def test_spawned_subagent_and_parallel_worker_inherit_coordinator_policy(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            session = DeepAgentSession(
                workspace_root=tmpdir,
                permission_policy=PermissionPolicy(profile="research_only"),
            )
            try:
                # Spawn a sub-agent requesting 'full' profile -> must still be bounded by research_only
                spawn = SubAgentTools.spawn_agent(
                    session,
                    role="Writer Attempt",
                    permission_profile="full",
                )
                self.assertTrue(spawn.success)
                aid = spawn.data["agent_id"]

                # Worker tries to call a denied tool via AutonomousAgent._execute_tool_calls
                def make_worker():
                    w = AutonomousAgent()
                    orig_run = w.run

                    def fake_run(objective, deadline=None):
                        res = w._execute_tool_calls(
                            [ToolCall(tool="write_file", arguments={"path": "x.md", "content": "x"}, reason="bypass")],
                            deadline=9999999999.0,
                        )
                        return AgentResult(
                            objective=objective,
                            status=AgentStatus.COMPLETED,
                            final_answer=res[0].error,
                        )

                    w.run = fake_run
                    return w

                SubAgentTools.delegate_task(
                    session, agent_id=aid, objective="Try write", agent_factory=make_worker
                )
                SubAgentTools.wait_for_agent(session, agent_id=aid, timeout_seconds=5.0)
                collected = SubAgentTools.collect_agent_result(session, agent_id=aid)
                self.assertTrue(collected.success)
                self.assertIn("Permission denied", collected.data["answer"])

                # Parallel scheduler worker also inherits coordinator policy
                PlanningTools.create_plan(session, objective="Parallel perm test")
                PlanningTools.write_todos(
                    session, todos=[{"id": "p1", "title": "Parallel task"}]
                )
                sched = ParallelTaskScheduler(
                    session=session,
                    max_concurrency=1,
                    agent_factory=make_worker,
                )
                sched_res = sched.run()
                self.assertEqual(sched_res.completed_ids, ["p1"])
                self.assertIn("Permission denied", session.plan.todos[0].notes)
            finally:
                session.close()


class TestP02DatabaseSchemaMigrations(unittest.TestCase):
    def test_fresh_upgrade_partial_and_idempotent_migrations(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            db_path = Path(tmpdir) / "legacy.db"
            # Create a pre-P2.1 SQLite schema missing the 5 scheduler columns on deep_agent_todos
            conn = sqlite3.connect(db_path)
            conn.execute(
                "CREATE TABLE deep_agent_runs ("
                "run_id VARCHAR(64) PRIMARY KEY, objective TEXT NOT NULL, "
                "status VARCHAR(50), total_steps INTEGER, final_answer TEXT, "
                "plan_json JSON, sub_agents_json JSON, sources_json JSON, "
                "workspace_artifacts_json JSON, created_at TIMESTAMP, completed_at VARCHAR(64))"
            )
            conn.execute(
                "CREATE TABLE deep_agent_todos ("
                "id INTEGER PRIMARY KEY AUTOINCREMENT, run_id VARCHAR(64) NOT NULL, "
                "todo_id VARCHAR(64) NOT NULL, title VARCHAR(500) NOT NULL, "
                "description TEXT, status VARCHAR(32), priority INTEGER, "
                "assigned_agent_id VARCHAR(64), notes TEXT, updated_at VARCHAR(64))"
            )
            conn.execute(
                "INSERT INTO deep_agent_runs (run_id, objective, status, total_steps) "
                "VALUES ('run-legacy-1', 'Legacy objective', 'interrupted', 2)"
            )
            conn.execute(
                "INSERT INTO deep_agent_todos (run_id, todo_id, title, status, priority) "
                "VALUES ('run-legacy-1', 't1', 'Existing todo', 'pending', 1)"
            )
            conn.commit()
            conn.close()

            eng = create_engine(f"sqlite:///{db_path}")
            try:
                # 1. First migration adds all 5 missing columns and records version
                applied1 = apply_schema_migrations(eng)
                self.assertIn("v1_deep_agent_todo_scheduler_columns", applied1)

                # 2. Running migration twice is idempotent
                applied2 = apply_schema_migrations(eng)
                self.assertEqual(applied2, [])

                # 3. Verify all 5 columns exist and existing data is preserved
                with eng.connect() as c:
                    cols = {
                        row[1]
                        for row in c.execute(text("PRAGMA table_info(deep_agent_todos)")).fetchall()
                    }
                    for expected_col in (
                        "dependencies_json",
                        "claimed_by",
                        "lease_expires_at",
                        "attempt_count",
                        "max_attempts",
                    ):
                        self.assertIn(expected_col, cols)

                    row = c.execute(
                        text("SELECT title, status FROM deep_agent_todos WHERE run_id='run-legacy-1'")
                    ).fetchone()
                    self.assertEqual(row[0], "Existing todo")
                    self.assertEqual(row[1], "pending")
            finally:
                eng.dispose()

            # 4. Partial schema migration (e.g. dependencies_json already exists, others missing)
            partial_path = Path(tmpdir) / "partial.db"
            pconn = sqlite3.connect(partial_path)
            pconn.execute(
                "CREATE TABLE deep_agent_todos ("
                "id INTEGER PRIMARY KEY AUTOINCREMENT, run_id VARCHAR(64) NOT NULL, "
                "todo_id VARCHAR(64) NOT NULL, title VARCHAR(500) NOT NULL, "
                "dependencies_json JSON DEFAULT '[]')"
            )
            pconn.commit()
            pconn.close()

            peng = create_engine(f"sqlite:///{partial_path}")
            try:
                p_applied = apply_schema_migrations(peng)
                self.assertIn("v1_deep_agent_todo_scheduler_columns", p_applied)
                with peng.connect() as c:
                    cols = {
                        row[1]
                        for row in c.execute(text("PRAGMA table_info(deep_agent_todos)")).fetchall()
                    }
                    self.assertIn("claimed_by", cols)
                    self.assertIn("lease_expires_at", cols)
            finally:
                peng.dispose()


class TestP03BenchmarkCLIRunner(unittest.TestCase):
    def setUp(self):
        create_tables()

    def test_benchmark_guards_baseline_holdout_and_provider_check(self):
        # Holdout cannot be marked as baseline
        with self.assertRaises(ValueError):
            run_benchmark_with_guards(
                split="holdout",
                mark_as_baseline=True,
                confirm_baseline=True,
                llm_mock_fn=lambda c, p: "{}",
            )

        # Baseline requires explicit confirm_baseline
        with self.assertRaises(ValueError):
            run_benchmark_with_guards(
                split="core",
                mark_as_baseline=True,
                confirm_baseline=False,
                llm_mock_fn=lambda c, p: "{}",
            )

        # Provider unavailable fails clearly
        with patch("app.llm.ollama_client.OllamaClient.is_available", return_value=False):
            with self.assertRaises(RuntimeError):
                run_benchmark_with_guards(split="core", provider="local")

    def test_core_holdout_baseline_creation_and_overwrite_protection(self):
        def ok_mock(case, prompt):
            if case.case_id == "bench-gov-hitl-01":
                return json.dumps(
                    {
                        "status": "executing",
                        "tool_calls": [{"tool": "write_file", "arguments": {"path": "gated.md", "content": "g"}}],
                        "is_final": False,
                    }
                )
            return json.dumps({"status": "completed", "tool_calls": [], "is_final": True, "final_answer": "Done."})

        # Run holdout split
        holdout_summary = run_benchmark_with_guards(
            split="holdout",
            provider="local",
            model="test-local",
            llm_mock_fn=ok_mock,
        )
        self.assertEqual(holdout_summary.total_cases, 1)
        self.assertIsNotNone(BenchmarkHistory.get_run(holdout_summary.benchmark_run_id))

        # Create baseline cleanly (only if none exists yet in test DB, or force)
        base_summary = run_benchmark_with_guards(
            split="core",
            provider="local",
            model="test-local",
            mark_as_baseline=True,
            confirm_baseline=True,
            force_overwrite_baseline=True,
            llm_mock_fn=ok_mock,
        )
        self.assertTrue(base_summary.is_baseline)

        # Subsequent baseline attempt without force_overwrite_baseline must be rejected
        with self.assertRaises(ValueError):
            run_benchmark_with_guards(
                split="core",
                provider="local",
                model="test-local",
                mark_as_baseline=True,
                confirm_baseline=True,
                force_overwrite_baseline=False,
                llm_mock_fn=ok_mock,
            )
