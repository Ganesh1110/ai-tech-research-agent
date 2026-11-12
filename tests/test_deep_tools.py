"""Unit tests for the 16 Deep Agent core tools (5 planning, 5 sub-agent, 6 filesystem)."""

import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock

from app.agent.deep_state import DeepAgentSession, SubAgentStatus, TodoStatus
from app.agent.deep_tools import (
    DEEP_TOOL_REGISTRY,
    FilesystemTools,
    PlanningTools,
    SubAgentTools,
)
from app.agent.schemas import AgentResult, AgentStatus


class TestDeepToolRegistryCount(unittest.TestCase):
    def test_exact_16_tools_registered(self):
        expected = {
            # Planning (5)
            "create_plan",
            "write_todos",
            "update_todo",
            "get_todos",
            "revise_plan",
            # Sub-agents (5)
            "spawn_agent",
            "delegate_task",
            "check_agent_status",
            "wait_for_agent",
            "collect_agent_result",
            # Filesystem (6)
            "ls",
            "read_file",
            "write_file",
            "edit_file",
            "glob",
            "grep",
        }
        names = set(DEEP_TOOL_REGISTRY.list_tool_names())
        self.assertEqual(len(names), 16)
        self.assertEqual(names, expected)


class TestPlanningTools(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.session = DeepAgentSession(workspace_root=self._tmp.name)

    def tearDown(self):
        self.session.close()
        self._tmp.cleanup()

    def test_planning_lifecycle(self):
        res = PlanningTools.create_plan(
            self.session,
            objective="Evaluate local LLM inference engines",
            strategy="Spawn specialists, benchmark, write report",
            success_criteria="Comparison table with citations",
        )
        self.assertTrue(res.success)
        self.assertEqual(res.data["revision"], 1)

        res = PlanningTools.write_todos(
            self.session,
            todos=[
                {"id": "t1", "title": "Research vLLM"},
                {"id": "t2", "title": "Research Ollama", "dependencies": ["t1"]},
            ],
        )
        self.assertTrue(res.success)
        self.assertEqual(res.data["count"], 2)

        res = PlanningTools.update_todo(
            self.session, todo_id="t1", status="completed", notes="Done"
        )
        self.assertTrue(res.success)
        self.assertEqual(res.data["status"], TodoStatus.COMPLETED.value)

        res = PlanningTools.get_todos(self.session)
        self.assertTrue(res.success)
        self.assertEqual(res.data["counts"]["completed"], 1)
        self.assertEqual(res.data["counts"]["pending"], 1)

        res = PlanningTools.revise_plan(
            self.session,
            reason="Need llama.cpp comparison too",
            add_todos=[{"id": "t3", "title": "Research llama.cpp"}],
            cancel_todo_ids=["t2"],
        )
        self.assertTrue(res.success)
        self.assertEqual(res.data["revision"], 2)
        statuses = {t["id"]: t["status"] for t in res.data["todos"]}
        self.assertEqual(statuses["t2"], TodoStatus.CANCELLED.value)
        self.assertEqual(statuses["t3"], TodoStatus.PENDING.value)


class TestSubAgentTools(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.session = DeepAgentSession(workspace_root=self._tmp.name, max_subagents=3)

    def tearDown(self):
        self.session.close()
        self._tmp.cleanup()

    def test_subagent_spawn_delegate_wait_collect(self):
        spawn_res = SubAgentTools.spawn_agent(
            self.session,
            role="LLM Inference Analyst",
            specialist_type="ai_llm",
        )
        self.assertTrue(spawn_res.success)
        agent_id = spawn_res.data["agent_id"]

        mock_worker = MagicMock()
        mock_worker.run.return_value = AgentResult(
            objective="Compare vLLM and Ollama",
            status=AgentStatus.COMPLETED,
            final_answer="vLLM excels at batched serving [1]; Ollama excels locally [2].",
            sources=[
                {
                    "title": "vLLM Docs",
                    "url": "https://docs.vllm.ai",
                    "snippet": "High-throughput LLM serving",
                    "relevance_score": 90,
                }
            ],
        )

        del_res = SubAgentTools.delegate_task(
            self.session,
            agent_id=agent_id,
            objective="Compare vLLM and Ollama",
            agent_factory=lambda: mock_worker,
        )
        self.assertTrue(del_res.success)

        wait_res = SubAgentTools.wait_for_agent(self.session, agent_id=agent_id, timeout_seconds=5.0)
        self.assertTrue(wait_res.success)
        self.assertEqual(len(wait_res.data["completed"]), 1)

        status_res = SubAgentTools.check_agent_status(self.session, agent_id=agent_id)
        self.assertTrue(status_res.success)
        self.assertEqual(status_res.data["status"], SubAgentStatus.COMPLETED.value)

        collect_res = SubAgentTools.collect_agent_result(self.session, agent_id=agent_id)
        self.assertTrue(collect_res.success)
        self.assertEqual(collect_res.data["shared_findings_added"], 1)
        self.assertEqual(len(self.session.shared_memory.all_findings()), 1)


class TestFilesystemTools(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.session = DeepAgentSession(workspace_root=self._tmp.name)

    def tearDown(self):
        self.session.close()
        self._tmp.cleanup()

    def test_filesystem_crud_and_search(self):
        w = FilesystemTools.write_file(
            self.session, path="notes/summary.md", content="# Findings\nline two\n"
        )
        self.assertTrue(w.success)
        self.assertIn("notes/summary.md", self.session.artifacts_written)

        e = FilesystemTools.edit_file(
            self.session, path="notes/summary.md", target="line two", replacement="line updated"
        )
        self.assertTrue(e.success)
        self.assertEqual(e.data["replacements"], 1)

        r = FilesystemTools.read_file(self.session, path="notes/summary.md")
        self.assertTrue(r.success)
        self.assertIn("line updated", r.data["content"])

        ls_res = FilesystemTools.ls(self.session, path=".", depth=2)
        self.assertTrue(ls_res.success)
        paths = [entry["path"] for entry in ls_res.data["entries"]]
        self.assertIn("notes/summary.md", paths)

        g = FilesystemTools.glob(self.session, pattern="*.md")
        self.assertTrue(g.success)
        self.assertIn("notes/summary.md", g.data["matches"])

        gr = FilesystemTools.grep(self.session, pattern="updated")
        self.assertTrue(gr.success)
        self.assertEqual(gr.data["total_matches"], 1)

    def test_security_blocks_traversal_and_sensitive_files(self):
        escape = FilesystemTools.read_file(self.session, path="../secret.txt")
        self.assertFalse(escape.success)
        self.assertIn("escapes", escape.error)

        env_write = FilesystemTools.write_file(self.session, path=".env", content="SECRET=1")
        self.assertFalse(env_write.success)

        db_read = FilesystemTools.read_file(self.session, path="research.db")
        self.assertFalse(db_read.success)

        # Symlink pointing outside workspace_root must be rejected
        outside = Path(self._tmp.name).parent / "outside_target.txt"
        link_path = Path(self._tmp.name) / "escape_link.txt"
        try:
            link_path.symlink_to(outside)
            sym_res = FilesystemTools.read_file(self.session, path="escape_link.txt")
            self.assertFalse(sym_res.success)
            self.assertIn("escapes", sym_res.error)
        except OSError:
            pass

    def test_write_overwrite_and_edit_missing_target(self):
        w1 = FilesystemTools.write_file(self.session, path="doc.md", content="hello")
        self.assertTrue(w1.success)

        w2 = FilesystemTools.write_file(self.session, path="doc.md", content="new", overwrite=False)
        self.assertFalse(w2.success)

        w3 = FilesystemTools.write_file(self.session, path="doc.md", content="new", overwrite=True)
        self.assertTrue(w3.success)

        e_miss = FilesystemTools.edit_file(self.session, path="doc.md", target="absent", replacement="x")
        self.assertFalse(e_miss.success)

    def test_registry_dispatch_errors_and_subagent_guards(self):
        bad_tool = DEEP_TOOL_REGISTRY.execute("nonexistent_tool", self.session, {})
        self.assertFalse(bad_tool.success)

        bad_args = DEEP_TOOL_REGISTRY.execute("create_plan", self.session, {"unknown_arg": 1})
        self.assertFalse(bad_args.success)

        spawn = SubAgentTools.spawn_agent(self.session, role="Idle Worker")
        self.assertTrue(spawn.success)
        collect_idle = SubAgentTools.collect_agent_result(self.session, spawn.data["agent_id"])
        self.assertFalse(collect_idle.success)

    def test_subagent_timeout_and_failure_handling(self):
        import time

        slow_spawn = SubAgentTools.spawn_agent(self.session, role="Slow Worker")
        slow_id = slow_spawn.data["agent_id"]

        def make_slow():
            w = MagicMock()
            w.run.side_effect = lambda **kwargs: (
                time.sleep(0.4),
                AgentResult(objective="slow", status=AgentStatus.COMPLETED, final_answer="done"),
            )[1]
            return w

        SubAgentTools.delegate_task(
            self.session, agent_id=slow_id, objective="Slow task", agent_factory=make_slow
        )
        wait_short = SubAgentTools.wait_for_agent(
            self.session, agent_id=slow_id, timeout_seconds=0.05
        )
        self.assertTrue(wait_short.success)
        self.assertIn(slow_id, wait_short.data["pending"])

        # Let slow worker finish cleanly before tearDown
        SubAgentTools.wait_for_agent(self.session, agent_id=slow_id, timeout_seconds=2.0)

        fail_spawn = SubAgentTools.spawn_agent(self.session, role="Failing Worker")
        fail_id = fail_spawn.data["agent_id"]

        def make_failing():
            w = MagicMock()
            w.run.side_effect = RuntimeError("simulated network failure")
            return w

        SubAgentTools.delegate_task(
            self.session, agent_id=fail_id, objective="Fail task", agent_factory=make_failing
        )
        SubAgentTools.wait_for_agent(self.session, agent_id=fail_id, timeout_seconds=2.0)
        collect_fail = SubAgentTools.collect_agent_result(self.session, agent_id=fail_id)
        self.assertFalse(collect_fail.success)
        self.assertIn("simulated network failure", collect_fail.error)

    def test_tool_permission_profiles_enforced_in_registry(self):
        from app.agent.deep_permissions import PermissionPolicy

        with tempfile.TemporaryDirectory() as tmpdir:
            ro_session = DeepAgentSession(
                workspace_root=tmpdir,
                permission_policy=PermissionPolicy(profile="research_only"),
            )
            try:
                # Planning & read-only FS allowed
                ok_plan = DEEP_TOOL_REGISTRY.execute(
                    "create_plan", ro_session, {"objective": "Test permissions"}
                )
                self.assertTrue(ok_plan.success)
                ok_ls = DEEP_TOOL_REGISTRY.execute("ls", ro_session, {})
                self.assertTrue(ok_ls.success)

                # Write/edit FS blocked at execution layer
                denied_write = DEEP_TOOL_REGISTRY.execute(
                    "write_file", ro_session, {"path": "blocked.md", "content": "nope"}
                )
                self.assertFalse(denied_write.success)
                self.assertIn("Permission denied", denied_write.error)
                self.assertFalse((Path(tmpdir) / "blocked.md").exists())

                denied_edit = DEEP_TOOL_REGISTRY.execute(
                    "edit_file",
                    ro_session,
                    {"path": "blocked.md", "target": "a", "replacement": "b"},
                )
                self.assertFalse(denied_edit.success)
                self.assertIn("Permission denied", denied_edit.error)
            finally:
                ro_session.close()

            # Custom denied_tools override
            custom_session = DeepAgentSession(
                workspace_root=tmpdir,
                permission_policy=PermissionPolicy(profile="full", denied_tools={"spawn_agent"}),
            )
            try:
                denied_spawn = DEEP_TOOL_REGISTRY.execute(
                    "spawn_agent", custom_session, {"role": "Blocked"}
                )
                self.assertFalse(denied_spawn.success)
                self.assertIn("Permission denied", denied_spawn.error)
            finally:
                custom_session.close()
