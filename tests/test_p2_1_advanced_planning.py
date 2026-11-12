"""Tests for Phase 7 P2.1 — Advanced Planning (DAG validation, optimization, decomposition, dynamic replanning)."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from app.agent.deep_planning import (
    DynamicReplanner,
    compute_critical_path,
    decompose_task,
    execution_waves,
    optimize_dependencies,
    validate_dag,
)
from app.agent.deep_state import (
    DeepAgentSession,
    ExecutionPlan,
    TodoItem,
    TodoStatus,
)
from app.agent.deep_tools.planning import PlanningTools


class TestAdvancedPlanning(unittest.TestCase):
    def setUp(self):
        self._tmpdir = tempfile.TemporaryDirectory()
        self.session = DeepAgentSession(workspace_root=Path(self._tmpdir.name))

    def tearDown(self):
        self.session.close()
        self._tmpdir.cleanup()

    def test_dag_validation_detects_cycles_and_self_loops(self):
        # Self-loop
        self_loop = [TodoItem(id="t1", title="Self", dependencies=["t1"])]
        res_self = validate_dag(self_loop)
        self.assertFalse(res_self.valid)
        self.assertTrue(res_self.cycles)

        # 3-node cycle
        cyclic = [
            TodoItem(id="a", title="A", dependencies=["c"]),
            TodoItem(id="b", title="B", dependencies=["a"]),
            TodoItem(id="c", title="C", dependencies=["b"]),
        ]
        res_cyc = validate_dag(cyclic)
        self.assertFalse(res_cyc.valid)
        self.assertTrue(res_cyc.cycles)

        # write_todos rejects cycles and preserves prior valid state
        PlanningTools.write_todos(
            self.session,
            [{"id": "t1", "title": "Valid root"}],
        )
        bad_res = PlanningTools.write_todos(
            self.session,
            [
                {"id": "x", "title": "X", "dependencies": ["y"]},
                {"id": "y", "title": "Y", "dependencies": ["x"]},
            ],
            replace=True,
        )
        self.assertFalse(bad_res.success)
        self.assertIn("cycle", bad_res.error.lower())
        self.assertEqual([t.id for t in self.session.plan.todos], ["t1"])

    def test_dependency_optimization_transitive_reduction_and_critical_path(self):
        todos = [
            TodoItem(id="t1", title="Fetch", dependencies=[]),
            TodoItem(id="t2", title="Clean", dependencies=["t1"]),
            # t1 -> t3 is redundant because t1 -> t2 -> t3
            TodoItem(id="t3", title="Analyze", dependencies=["t1", "t2"]),
            TodoItem(id="t4", title="Parallel side task", dependencies=[]),
        ]
        metrics = optimize_dependencies(todos)
        self.assertEqual(metrics.removed_redundant_edges, [("t1", "t3")])
        t3 = next(t for t in todos if t.id == "t3")
        self.assertEqual(t3.dependencies, ["t2"])
        self.assertEqual(metrics.critical_path, ["t1", "t2", "t3"])
        self.assertEqual(metrics.waves, [["t1", "t4"], ["t2"], ["t3"]])
        # Critical path priorities boosted
        self.assertEqual(next(t for t in todos if t.id == "t1").priority, 2)
        self.assertEqual(next(t for t in todos if t.id == "t4").priority, 1)

    def test_task_decomposition_parallel_and_sequential_rewires_dependents(self):
        self.session.plan = ExecutionPlan(
            objective="Research and report",
            todos=[
                TodoItem(id="gather", title="Gather data"),
                TodoItem(id="synth", title="Synthesize", dependencies=["gather"]),
            ],
        )
        # Parallel decomposition of 'gather' into 2 subtasks
        res = PlanningTools.decompose_todo(
            self.session,
            todo_id="gather",
            subtasks=[
                {"id": "g1", "title": "Gather GitHub"},
                {"id": "g2", "title": "Gather ArXiv"},
            ],
            mode="parallel",
        )
        self.assertTrue(res.success, res.error)
        by_id = {t.id: t for t in self.session.plan.todos}
        self.assertEqual(by_id["gather"].status, TodoStatus.CANCELLED)
        self.assertEqual(sorted(by_id["synth"].dependencies), ["g1", "g2"])

        # Sequential decomposition of 'synth'
        ok, created, err = decompose_task(
            self.session.plan,
            todo_id="synth",
            subtasks=[{"id": "s1", "title": "Draft"}, {"id": "s2", "title": "Polish"}],
            mode="sequential",
        )
        self.assertTrue(ok, err)
        self.assertEqual(len(created), 2)
        self.assertEqual(created[1].dependencies, ["s1"])

    def test_dynamic_replanner_recovers_blocked_tasks_and_respects_bound(self):
        self.session.plan = ExecutionPlan(
            objective="Investigate",
            todos=[
                TodoItem(
                    id="t1",
                    title="Primary API",
                    status=TodoStatus.BLOCKED,
                    notes="HTTP 403",
                ),
                TodoItem(
                    id="t2",
                    title="Summarize",
                    status=TodoStatus.BLOCKED,
                    dependencies=["t1"],
                    notes="Blocked by t1",
                ),
            ],
        )
        replanner = DynamicReplanner(max_replans=2)
        out = replanner.analyze_and_replan(self.session, reason="Primary API failed")
        self.assertTrue(out.replanned)
        self.assertEqual(out.revision, 2)
        by_id = {t.id: t for t in self.session.plan.todos}
        self.assertEqual(by_id["t1"].status, TodoStatus.CANCELLED)
        self.assertIn("t1-recovery", by_id)
        self.assertEqual(by_id["t1-recovery"].status, TodoStatus.PENDING)

        # Evaluator feedback adds revision task on second replan
        out2 = replanner.analyze_and_replan(
            self.session,
            evaluator_feedback="Add citations to final answer",
        )
        self.assertTrue(out2.replanned)
        self.assertEqual(out2.revision, 3)

        # Third replan is blocked by max_replans=2
        out3 = replanner.analyze_and_replan(
            self.session,
            evaluator_feedback="Another pass",
        )
        self.assertFalse(out3.replanned)
        self.assertIn("Max replans", out3.reason)

    def test_snapshot_context_includes_dag_waves_and_critical_path(self):
        PlanningTools.write_todos(
            self.session,
            [
                {"id": "a", "title": "Step A"},
                {"id": "b", "title": "Step B", "dependencies": ["a"]},
            ],
        )
        snap = self.session.snapshot_context()
        self.assertIn("DAG WAVES:", snap)
        self.assertIn("CRITICAL PATH: a -> b", snap)


if __name__ == "__main__":
    unittest.main()
