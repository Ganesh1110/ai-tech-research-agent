"""Tests for Phase 7 P2.1 — Parallel Task Scheduler & atomic budget reservation."""

import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor

from app.agent.deep_scheduler import ParallelTaskScheduler, claim_todo_db
from app.agent.deep_state import DeepAgentResult, DeepAgentSession, TodoItem, TodoStatus, persist_deep_agent_result
from app.agent.deep_tools import PlanningTools
from app.agent.deep_usage_tracker import DeepUsageTracker
from app.agent.schemas import AgentStatus
from app.database.db import create_tables


class TestParallelTaskScheduler(unittest.TestCase):
    def test_true_concurrent_execution_and_dag_dependencies(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            session = DeepAgentSession(workspace_root=tmpdir)
            try:
                PlanningTools.create_plan(session, objective="DAG test")
                PlanningTools.write_todos(
                    session,
                    todos=[
                        {"id": "t1", "title": "Branch A"},
                        {"id": "t2", "title": "Branch B"},
                        {"id": "t3", "title": "Merge", "dependencies": ["t1", "t2"]},
                    ],
                )

                # Barrier(2) proves t1 and t2 execute truly concurrently
                barrier = threading.Barrier(2, timeout=2.0)
                order_log = []
                lock = threading.Lock()

                def runner(todo, worker_id):
                    if todo.id in ("t1", "t2"):
                        barrier.wait()
                    with lock:
                        order_log.append(todo.id)
                    return f"done:{todo.id}"

                sched = ParallelTaskScheduler(session=session, max_concurrency=2)
                res = sched.run(task_runner=runner)

                self.assertEqual(set(res.completed_ids), {"t1", "t2", "t3"})
                self.assertEqual(res.failed_ids, [])
                self.assertEqual(res.blocked_ids, [])
                # t3 must run after both t1 and t2
                self.assertEqual(order_log[-1], "t3")
            finally:
                session.close()

    def test_retry_and_failure_propagation(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            session = DeepAgentSession(workspace_root=tmpdir)
            try:
                PlanningTools.create_plan(session, objective="Failure propagation")
                PlanningTools.write_todos(
                    session,
                    todos=[
                        {"id": "t1", "title": "Flaky upstream"},
                        {"id": "t2", "title": "Downstream", "dependencies": ["t1"]},
                        {"id": "t3", "title": "Independent"},
                    ],
                )

                def runner(todo, worker_id):
                    if todo.id == "t1":
                        raise RuntimeError("persistent error")
                    return "ok"

                sched = ParallelTaskScheduler(
                    session=session, max_concurrency=2, max_attempts=2
                )
                res = sched.run(task_runner=runner)

                self.assertIn("t1", res.retried_ids)
                self.assertIn("t1", res.failed_ids)
                self.assertIn("t2", res.blocked_ids)
                self.assertIn("t3", res.completed_ids)
                statuses = {t.id: t.status for t in session.plan.todos}
                self.assertEqual(statuses["t1"], TodoStatus.BLOCKED)
                self.assertEqual(statuses["t2"], TodoStatus.BLOCKED)
                self.assertEqual(statuses["t3"], TodoStatus.COMPLETED)
            finally:
                session.close()

    def test_atomic_db_task_claim_and_budget_reservation(self):
        create_tables()
        run_id = "deep-claim-race-1"
        persist_deep_agent_result(
            DeepAgentResult(
                run_id=run_id,
                objective="Claim race",
                status=AgentStatus.EXECUTING,
                todos=[TodoItem(id="t1", title="Raced task", status=TodoStatus.PENDING)],
            )
        )

        # Two workers race to claim the same DB todo; only one can win
        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(claim_todo_db, run_id, "t1", "worker-A", 60)
            f2 = pool.submit(claim_todo_db, run_id, "t1", "worker-B", 60)
            outcomes = [f1.result(), f2.result()]
        self.assertEqual(sorted(outcomes), [False, True])

        # Five threads race to reserve 400 tokens each under a 1000-token budget -> only 2 succeed
        tracker = DeepUsageTracker(run_id="budget-race-1", max_tokens=1000, persist_events=False)
        with ThreadPoolExecutor(max_workers=5) as pool:
            futs = [pool.submit(tracker.reserve_budget, 400) for _ in range(5)]
            results = [f.result() for f in futs]
        successes = [r for r in results if r is None]
        rejections = [r for r in results if r is not None]
        self.assertEqual(len(successes), 2)
        self.assertEqual(len(rejections), 3)
