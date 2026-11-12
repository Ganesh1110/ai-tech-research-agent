"""PostgreSQL concurrency & transaction compatibility tests.

Skipped unless TEST_POSTGRES_URL is set (e.g. postgresql://research_user:research_password@127.0.0.1:5433/tech_research).
"""

import os
import unittest
from concurrent.futures import ThreadPoolExecutor

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import app.database.db as db_module
from app.agent.deep_scheduler import claim_todo_db
from app.agent.deep_state import DeepAgentResult, TodoItem, TodoStatus, persist_deep_agent_result
from app.agent.deep_usage_tracker import DeepUsageTracker
from app.agent.schemas import AgentStatus
from app.database.db import Base, apply_schema_migrations

POSTGRES_URL = os.getenv("TEST_POSTGRES_URL", "").strip()


@unittest.skipUnless(POSTGRES_URL, "TEST_POSTGRES_URL not configured; skipping live PostgreSQL tests")
class TestPostgresCompatibility(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg_engine = create_engine(POSTGRES_URL, pool_pre_ping=True)
        cls.orig_engine = db_module.engine
        cls.orig_session = db_module.SessionLocal
        db_module.engine = cls.pg_engine
        db_module.SessionLocal = sessionmaker(
            bind=cls.pg_engine, autoflush=False, expire_on_commit=False
        )
        Base.metadata.create_all(bind=cls.pg_engine)
        apply_schema_migrations(cls.pg_engine)

    @classmethod
    def tearDownClass(cls):
        db_module.engine = cls.orig_engine
        db_module.SessionLocal = cls.orig_session
        cls.pg_engine.dispose()

    def test_concurrent_claim_and_usage_writes_on_postgres(self):
        run_id = "pg-race-test-1"
        persist_deep_agent_result(
            DeepAgentResult(
                run_id=run_id,
                objective="Postgres concurrency test",
                status=AgentStatus.EXECUTING,
                todos=[TodoItem(id="t1", title="PG task", status=TodoStatus.PENDING)],
            )
        )

        with ThreadPoolExecutor(max_workers=4) as pool:
            futs = [
                pool.submit(claim_todo_db, run_id, "t1", f"pg-worker-{i}", 60)
                for i in range(4)
            ]
            results = [f.result() for f in futs]

        self.assertEqual(results.count(True), 1)
        self.assertEqual(results.count(False), 3)

        tracker = DeepUsageTracker(run_id=run_id, max_tokens=5000, persist_events=True)
        with ThreadPoolExecutor(max_workers=4) as pool:
            ufuts = [
                pool.submit(
                    tracker.record_llm_call,
                    i,
                    f"pg-agent-{i}",
                    "hosted",
                    "gemma-4",
                    "parallel_task",
                    12.5,
                    {"usage": {"prompt_tokens": 50, "completion_tokens": 25, "total_tokens": 75}},
                )
                for i in range(4)
            ]
            for f in ufuts:
                f.result()

        self.assertEqual(tracker.summary()["total_tokens"], 300)

    def test_concurrent_approval_execution_on_postgres(self):
        import tempfile
        from app.agent.deep_approvals import (
            consume_and_execute_approval,
            create_approval_request,
            decide_approval,
        )
        from app.agent.deep_state import DeepAgentSession
        from app.agent.deep_tools import DEEP_TOOL_REGISTRY

        with tempfile.TemporaryDirectory() as tmpdir:
            run_id = "pg-race-appr-1"
            persist_deep_agent_result(
                DeepAgentResult(
                    run_id=run_id,
                    objective="Postgres approval concurrency test",
                    status=AgentStatus.AWAITING_APPROVAL,
                )
            )
            appr = create_approval_request(
                run_id=run_id,
                tool_name="write_file",
                arguments={"path": "pg_once.md", "content": "atomic"},
            )
            aid = appr["approval_id"]
            decide_approval(aid, "approved", "ganesh")

            def run_worker(idx: int):
                sess = DeepAgentSession(workspace_root=tmpdir)
                try:
                    _, res = consume_and_execute_approval(
                        aid, sess, DEEP_TOOL_REGISTRY, worker_id=f"pg-w-{idx}"
                    )
                    return res.success
                finally:
                    sess.close()

            with ThreadPoolExecutor(max_workers=4) as pool:
                outcomes = [pool.submit(run_worker, i).result() for i in range(4)]

            self.assertEqual(outcomes.count(True), 1)
            self.assertEqual(outcomes.count(False), 3)

    def test_concurrent_budget_reservations_on_postgres(self):
        run_id = "pg-race-budget-1"

        def _try_reserve(idx: int) -> bool:
            tr = DeepUsageTracker(run_id=run_id, max_tokens=100, persist_events=True)
            err = tr.reserve_budget(
                estimated_tokens=60,
                worker_id=f"pg-proc-{idx}",
                reservation_id=f"pg-res-{idx}",
            )
            return err is None

        with ThreadPoolExecutor(max_workers=4) as pool:
            outcomes = [pool.submit(_try_reserve, i).result() for i in range(4)]

        self.assertEqual(outcomes.count(True), 1)
        self.assertEqual(outcomes.count(False), 3)
