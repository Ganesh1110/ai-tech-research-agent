"""Integration test for DeepAgent loop using a mocked LLM client."""

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from app.agent.deep_agent import DeepAgent
from app.agent.schemas import AgentStatus


class TestDeepAgentLoop(unittest.TestCase):
    def test_deep_agent_plan_write_and_synthesize(self):
        responses = [
            json.dumps(
                {
                    "thought": "Create an execution plan and break into todos",
                    "status": "planning",
                    "tool_calls": [
                        {
                            "tool": "create_plan",
                            "arguments": {
                                "objective": "Summarize agentic AI trends",
                                "strategy": "Plan, document findings, synthesize",
                                "success_criteria": "Markdown report created",
                            },
                            "reason": "Initialize strategy",
                        },
                        {
                            "tool": "write_todos",
                            "arguments": {
                                "todos": [
                                    {"id": "t1", "title": "Write summary report"}
                                ]
                            },
                            "reason": "Track deliverable",
                        },
                    ],
                    "is_final": False,
                    "final_answer": "",
                }
            ),
            json.dumps(
                {
                    "thought": "Persist report to workspace and mark todo completed",
                    "status": "executing",
                    "tool_calls": [
                        {
                            "tool": "write_file",
                            "arguments": {
                                "path": "report.md",
                                "content": "# Agentic AI Trends\nKey takeaway: tool-driven deep agents.\n",
                            },
                            "reason": "Save report artifact",
                        },
                        {
                            "tool": "update_todo",
                            "arguments": {
                                "todo_id": "t1",
                                "status": "completed",
                                "notes": "Report written",
                            },
                            "reason": "Mark task done",
                        },
                    ],
                    "is_final": False,
                    "final_answer": "",
                }
            ),
            json.dumps(
                {
                    "thought": "All todos complete, return final answer",
                    "status": "completed",
                    "tool_calls": [],
                    "observation": "report.md created and todo t1 completed",
                    "is_final": True,
                    "final_answer": "Completed analysis and wrote `report.md`.",
                }
            ),
        ]

        with tempfile.TemporaryDirectory() as tmpdir:
            agent = DeepAgent(workspace_root=tmpdir, max_steps=5)
            with patch.object(agent, "_call_llm", side_effect=responses):
                result = agent.run("Summarize agentic AI trends")

            self.assertEqual(result.status, AgentStatus.COMPLETED)
            self.assertEqual(result.total_steps, 3)
            self.assertEqual(result.final_answer, "Completed analysis and wrote `report.md`.")
            self.assertIsNotNone(result.plan)
            self.assertEqual(len(result.todos), 1)
            self.assertEqual(result.todos[0].status.value, "completed")
            self.assertIn("report.md", result.workspace_artifacts)
            self.assertTrue((Path(tmpdir) / "report.md").exists())

    def test_deep_agent_persistence_roundtrip(self):
        from app.agent.deep_state import (
            DeepAgentResult,
            ExecutionPlan,
            TodoItem,
            TodoStatus,
            load_deep_agent_result,
            persist_deep_agent_result,
        )
        from app.database.db import create_tables

        create_tables()
        result = DeepAgentResult(
            run_id="deep-persist-test-1",
            objective="Test DB persistence",
            status=AgentStatus.COMPLETED,
            final_answer="Persisted successfully.",
            plan=ExecutionPlan(objective="Test DB persistence", strategy="Direct"),
            todos=[
                TodoItem(id="t1", title="Persist run", status=TodoStatus.COMPLETED),
            ],
            workspace_artifacts=["report.md"],
            total_steps=2,
        )
        self.assertTrue(persist_deep_agent_result(result))

        loaded = load_deep_agent_result("deep-persist-test-1")
        self.assertIsNotNone(loaded)
        self.assertEqual(loaded["objective"], "Test DB persistence")
        self.assertEqual(loaded["status"], "completed")
        self.assertEqual(len(loaded["todos"]), 1)
        self.assertEqual(loaded["todos"][0]["id"], "t1")
        self.assertEqual(loaded["workspace_artifacts"], ["report.md"])

    def test_deep_agent_api_run_and_get(self):
        from fastapi.testclient import TestClient
        from app.api.server import app
        from app.database.db import create_tables

        create_tables()
        llm_reply = json.dumps(
            {
                "thought": "Answer directly",
                "status": "completed",
                "tool_calls": [],
                "is_final": True,
                "final_answer": "API Deep Agent OK.",
            }
        )
        client = TestClient(app)
        with patch("app.agent.deep_agent.DeepAgent._call_llm", return_value=llm_reply):
            post_resp = client.post(
                "/api/deep-agent/run",
                json={"objective": "Check API endpoint"},
            )
        self.assertEqual(post_resp.status_code, 200)
        body = post_resp.json()
        self.assertEqual(body["status"], "completed")
        self.assertEqual(body["final_answer"], "API Deep Agent OK.")

        get_resp = client.get(f"/api/deep-agent/runs/{body['run_id']}")
        self.assertEqual(get_resp.status_code, 200)
        self.assertEqual(get_resp.json()["run_id"], body["run_id"])

        missing_resp = client.get("/api/deep-agent/runs/nonexistent-run-id")
        self.assertEqual(missing_resp.status_code, 404)

    def test_deep_agent_metrics_and_tool_output_feedback(self):
        captured_prompts = []
        replies = [
            json.dumps(
                {
                    "thought": "Write a workspace note using OpenAI-style tool_calls",
                    "status": "executing",
                    "tool_calls": [
                        {
                            "function": {
                                "name": "write_file",
                                "arguments": json.dumps(
                                    {"path": "memo.md", "content": "alpha-signal-42"}
                                ),
                            }
                        }
                    ],
                    "is_final": False,
                    "final_answer": "",
                }
            ),
            json.dumps(
                {
                    "thought": "Read memo back",
                    "status": "executing",
                    "tool_calls": [
                        {
                            "tool": "read_file",
                            "arguments": {"path": "memo.md"},
                            "reason": "Verify content",
                        }
                    ],
                    "is_final": False,
                    "final_answer": "",
                }
            ),
            json.dumps(
                {
                    "thought": "Synthesize",
                    "status": "completed",
                    "tool_calls": [],
                    "is_final": True,
                    "final_answer": "Verified alpha-signal-42.",
                }
            ),
        ]

        def fake_call_llm(prompt, system_prompt=None, timeout=None):
            captured_prompts.append(prompt)
            return replies[len(captured_prompts) - 1]

        with tempfile.TemporaryDirectory() as tmpdir:
            agent = DeepAgent(workspace_root=tmpdir, max_steps=5)
            with patch.object(agent, "_call_llm", side_effect=fake_call_llm):
                result = agent.run("Verify tool feedback and metrics")

        self.assertEqual(result.status, AgentStatus.COMPLETED)
        self.assertIsNotNone(result.metrics)
        self.assertEqual(result.metrics["total_steps"], 3)
        self.assertEqual(result.metrics["tool_usage"]["write_file"]["calls"], 1)
        self.assertEqual(result.metrics["tool_usage"]["read_file"]["calls"], 1)
        # Step 3 prompt must contain the bounded tool output from Step 2's read_file
        self.assertIn("alpha-signal-42", captured_prompts[2])
        self.assertIn("<untrusted_content>", captured_prompts[2])

    def test_loads_system_prompt_txt(self):
        from app.llm.deep_prompts import DEFAULT_SYSTEM_PROMPT_PATH, load_system_prompt

        self.assertTrue(DEFAULT_SYSTEM_PROMPT_PATH.exists())
        loaded = load_system_prompt()
        self.assertIn("AI TECH RESEARCH AGENT & FOUNDER OS", loaded)
        self.assertIn("<deep_agent_execution_protocol>", loaded)

        agent = DeepAgent()
        self.assertIn("AI TECH RESEARCH AGENT & FOUNDER OS", agent.system_prompt)

    def test_deep_agent_e2e_plan_subagents_filesystem_workflow(self):
        from app.agent.schemas import AgentResult

        mock_worker = MagicMock()
        mock_worker.run.return_value = AgentResult(
            objective="Sub-agent research",
            status=AgentStatus.COMPLETED,
            final_answer="Specialist evidence collected [1].",
            sources=[
                {
                    "title": "Deep Agents Architecture",
                    "url": "https://example.com/deep-agents",
                    "snippet": "Planning, sub-agents, and filesystem tools.",
                    "relevance_score": 95,
                }
            ],
        )

        # Capture spawned agent IDs dynamically from the state snapshot
        replies = []

        def fake_call_llm(prompt, system_prompt=None, timeout=None):
            step_idx = len(replies) + 1
            if step_idx == 1:
                reply = json.dumps(
                    {
                        "thought": "Plan and spawn specialist sub-agent",
                        "status": "planning",
                        "tool_calls": [
                            {
                                "tool": "create_plan",
                                "arguments": {
                                    "objective": "Research Deep Agents",
                                    "strategy": "Plan, delegate, persist report",
                                },
                                "reason": "Create plan",
                            },
                            {
                                "tool": "write_todos",
                                "arguments": {
                                    "todos": [
                                        {"id": "t1", "title": "Gather specialist evidence"},
                                        {"id": "t2", "title": "Write synthesis report"},
                                    ]
                                },
                                "reason": "Track work",
                            },
                            {
                                "tool": "spawn_agent",
                                "arguments": {
                                    "role": "Agentic AI Specialist",
                                    "specialist_type": "agentic_ai",
                                },
                                "reason": "Need specialist",
                            },
                        ],
                        "is_final": False,
                        "final_answer": "",
                    }
                )
            elif step_idx == 2:
                # Extract spawned agent_id from state_snapshot in prompt
                import re

                m = re.search(r"(agent-1-[0-9a-f]+)", prompt)
                agent_id = m.group(1) if m else "agent-1"
                reply = json.dumps(
                    {
                        "thought": "Delegate task and wait",
                        "status": "executing",
                        "tool_calls": [
                            {
                                "tool": "delegate_task",
                                "arguments": {
                                    "agent_id": agent_id,
                                    "objective": "Find Deep Agent patterns",
                                },
                                "reason": "Run specialist",
                            },
                            {
                                "tool": "wait_for_agent",
                                "arguments": {"agent_id": agent_id, "timeout_seconds": 5},
                                "reason": "Await completion",
                            },
                            {
                                "tool": "collect_agent_result",
                                "arguments": {"agent_id": agent_id},
                                "reason": "Consolidate findings",
                            },
                        ],
                        "is_final": False,
                        "final_answer": "",
                    }
                )
            elif step_idx == 3:
                reply = json.dumps(
                    {
                        "thought": "Write report and update todos",
                        "status": "executing",
                        "tool_calls": [
                            {
                                "tool": "write_file",
                                "arguments": {
                                    "path": "deep_report.md",
                                    "content": "# Deep Agents\nDraft\n",
                                },
                                "reason": "Create report",
                            },
                            {
                                "tool": "edit_file",
                                "arguments": {
                                    "path": "deep_report.md",
                                    "target": "Draft",
                                    "replacement": "Evidence from https://example.com/deep-agents [1]",
                                },
                                "reason": "Add cited evidence",
                            },
                            {
                                "tool": "update_todo",
                                "arguments": {"todo_id": "t1", "status": "completed"},
                                "reason": "Done t1",
                            },
                            {
                                "tool": "update_todo",
                                "arguments": {"todo_id": "t2", "status": "completed"},
                                "reason": "Done t2",
                            },
                        ],
                        "is_final": False,
                        "final_answer": "",
                    }
                )
            else:
                reply = json.dumps(
                    {
                        "thought": "All done",
                        "status": "completed",
                        "tool_calls": [],
                        "is_final": True,
                        "final_answer": "Deep Agent synthesis complete [1].",
                    }
                )
            replies.append(reply)
            return reply

        with tempfile.TemporaryDirectory() as tmpdir:
            agent = DeepAgent(workspace_root=tmpdir, max_steps=6)
            with (
                patch.object(agent, "_call_llm", side_effect=fake_call_llm),
                patch(
                    "app.agent.deep_tools.subagents.AutonomousAgent",
                    return_value=mock_worker,
                ),
            ):
                result = agent.run("Research Deep Agents")

            self.assertEqual(result.status, AgentStatus.COMPLETED)
            self.assertEqual(result.total_steps, 4)
            self.assertEqual(len(result.sub_agents), 1)
            self.assertEqual(len(result.sources), 1)
            self.assertIn("deep_report.md", result.workspace_artifacts)
            report_text = (Path(tmpdir) / "deep_report.md").read_text(encoding="utf-8")
            self.assertIn("Evidence from https://example.com/deep-agents [1]", report_text)
            self.assertTrue(result.metrics["completion_verification"]["verified"])

    def test_resume_interrupted_run_and_stale_recovery(self):
        from datetime import datetime, timedelta, timezone
        import app.database.db as db_module
        from app.agent.deep_state import (
            DeepAgentResult,
            ExecutionPlan,
            TodoItem,
            TodoStatus,
            persist_deep_agent_result,
            recover_stale_deep_agent_runs,
        )
        from app.database.db import create_tables
        from app.database.models import DeepAgentRun

        create_tables()

        # 1. Stale 'running' row should be marked 'interrupted'
        with db_module.SessionLocal() as db:
            db.query(DeepAgentRun).filter(DeepAgentRun.run_id == "deep-stale-1").delete()
            db.commit()
            stale = DeepAgentRun(
                run_id="deep-stale-1",
                objective="Interrupted research",
                status="running",
                created_at=datetime.now(timezone.utc) - timedelta(hours=2),
            )
            db.add(stale)
            db.commit()

        recovered = recover_stale_deep_agent_runs(max_age_seconds=1800)
        self.assertGreaterEqual(recovered, 1)

        with db_module.SessionLocal() as db:
            row = db.get(DeepAgentRun, "deep-stale-1")
            self.assertEqual(row.status, "interrupted")

        # 2. Resume a persisted plan & pending todo without rebuilding the plan
        prior = DeepAgentResult(
            run_id="deep-resume-1",
            objective="Resume objective",
            status=AgentStatus.FAILED,
            plan=ExecutionPlan(
                objective="Resume objective",
                strategy="Keep existing strategy",
                revision=2,
            ),
            todos=[
                TodoItem(id="t1", title="Finish deliverable", status=TodoStatus.PENDING),
            ],
        )
        persist_deep_agent_result(prior)

        replies = [
            json.dumps(
                {
                    "thought": "Complete pending todo from restored plan",
                    "status": "executing",
                    "tool_calls": [
                        {
                            "tool": "update_todo",
                            "arguments": {"todo_id": "t1", "status": "completed"},
                            "reason": "Complete resumed task",
                        }
                    ],
                    "is_final": False,
                    "final_answer": "",
                }
            ),
            json.dumps(
                {
                    "thought": "All done",
                    "status": "completed",
                    "tool_calls": [],
                    "is_final": True,
                    "final_answer": "Resumed and completed.",
                }
            ),
        ]

        with tempfile.TemporaryDirectory() as tmpdir:
            agent = DeepAgent(workspace_root=tmpdir, max_steps=4)
            with patch.object(agent, "_call_llm", side_effect=replies):
                resumed = agent.run("Resume objective", resume_run_id="deep-resume-1")

        self.assertEqual(resumed.run_id, "deep-resume-1")
        self.assertEqual(resumed.status, AgentStatus.COMPLETED)
        self.assertEqual(resumed.plan.revision, 2)
        self.assertEqual(resumed.plan.strategy, "Keep existing strategy")
        self.assertEqual(resumed.todos[0].status, TodoStatus.COMPLETED)
        self.assertTrue(resumed.metrics["completion_verification"]["verified"])

    def test_active_completion_verification_and_ready_todos(self):
        from app.agent.deep_state import DeepAgentSession, get_ready_todos, load_deep_agent_result
        from app.agent.deep_tools import PlanningTools
        from app.database.db import create_tables

        create_tables()

        # 1. Verify get_ready_todos respects dependencies
        with tempfile.TemporaryDirectory() as tmpdir:
            s = DeepAgentSession(workspace_root=tmpdir)
            PlanningTools.write_todos(
                s,
                todos=[
                    {"id": "a", "title": "Independent 1"},
                    {"id": "b", "title": "Independent 2"},
                    {"id": "c", "title": "Dependent", "dependencies": ["a"]},
                ],
            )
            ready = [t.id for t in get_ready_todos(s)]
            self.assertEqual(ready, ["a", "b"])
            PlanningTools.update_todo(s, todo_id="a", status="completed")
            ready_after = [t.id for t in get_ready_todos(s)]
            self.assertEqual(ready_after, ["b", "c"])
            s.close()

        # 2. Verify active completion verification rejects early finish when todo is pending
        captured_prompts = []
        replies = [
            json.dumps(
                {
                    "thought": "Create plan and todo",
                    "status": "planning",
                    "tool_calls": [
                        {
                            "tool": "write_todos",
                            "arguments": {"todos": [{"id": "t1", "title": "Verify output"}]},
                            "reason": "Track task",
                        }
                    ],
                    "is_final": False,
                    "final_answer": "",
                }
            ),
            # Premature is_final=True while t1 is still pending
            json.dumps(
                {
                    "thought": "Try finishing early",
                    "status": "completed",
                    "tool_calls": [],
                    "is_final": True,
                    "final_answer": "Premature answer",
                }
            ),
            # Step 3 recovers after verification rejection
            json.dumps(
                {
                    "thought": "Mark t1 completed as requested by verification",
                    "status": "executing",
                    "tool_calls": [
                        {
                            "tool": "update_todo",
                            "arguments": {"todo_id": "t1", "status": "completed"},
                            "reason": "Complete t1",
                        }
                    ],
                    "is_final": False,
                    "final_answer": "",
                }
            ),
            json.dumps(
                {
                    "thought": "Now all todos are complete",
                    "status": "completed",
                    "tool_calls": [],
                    "is_final": True,
                    "final_answer": "Verified final answer.",
                }
            ),
        ]

        def fake_call_llm(prompt, system_prompt=None, timeout=None):
            captured_prompts.append(prompt)
            return replies[len(captured_prompts) - 1]

        with tempfile.TemporaryDirectory() as tmpdir:
            agent = DeepAgent(workspace_root=tmpdir, max_steps=6)
            with patch.object(agent, "_call_llm", side_effect=fake_call_llm):
                result = agent.run("Test active verification")

        self.assertEqual(result.status, AgentStatus.COMPLETED)
        self.assertEqual(result.total_steps, 4)
        self.assertEqual(result.final_answer, "Verified final answer.")
        self.assertTrue(result.metrics["completion_verification"]["verified"])
        # Step 3 prompt should contain the verification rejection message
        self.assertIn("Completion verification rejected early finish", captured_prompts[2])
        # Step-by-step checkpoint should have persisted the run in DB
        persisted = load_deep_agent_result(result.run_id)
        self.assertIsNotNone(persisted)

    def test_deep_agent_blocks_disallowed_tool_outside_llm(self):
        from app.agent.deep_permissions import PermissionPolicy

        replies = [
            json.dumps(
                {
                    "thought": "Attempt to write file despite research_only profile",
                    "status": "executing",
                    "tool_calls": [
                        {
                            "tool": "write_file",
                            "arguments": {"path": "unauthorized.md", "content": "secret"},
                            "reason": "Try bypassing prompt",
                        }
                    ],
                    "is_final": False,
                    "final_answer": "",
                }
            ),
            json.dumps(
                {
                    "thought": "Write was denied, finish without writing",
                    "status": "completed",
                    "tool_calls": [],
                    "is_final": True,
                    "final_answer": "Completed read-only research.",
                }
            ),
        ]

        with tempfile.TemporaryDirectory() as tmpdir:
            agent = DeepAgent(
                workspace_root=tmpdir,
                max_steps=4,
                permission_policy=PermissionPolicy(profile="research_only"),
            )
            with patch.object(agent, "_call_llm", side_effect=replies):
                result = agent.run("Inspect workspace only")

            self.assertEqual(result.status, AgentStatus.COMPLETED)
            self.assertFalse(result.steps[0].tool_results[0].success)
            self.assertIn("Permission denied", result.steps[0].tool_results[0].error)
            self.assertFalse((Path(tmpdir) / "unauthorized.md").exists())

    def test_human_approval_pause_decide_resume_and_security_guards(self):
        from datetime import datetime, timedelta, timezone
        from fastapi.testclient import TestClient
        import app.database.db as db_module
        from app.agent.deep_approvals import (
            ApprovalPolicy,
            consume_and_execute_approval,
            create_approval_request,
            decide_approval,
        )
        from app.agent.deep_permissions import PermissionPolicy
        from app.agent.deep_state import DeepAgentSession
        from app.agent.deep_tools import DEEP_TOOL_REGISTRY
        from app.api.server import app
        from app.database.db import create_tables
        from app.database.models import DeepAgentApproval

        create_tables()

        # 1. Pause for approval -> Approve via API -> Resume via API -> Execute & Complete
        pause_reply = json.dumps(
            {
                "thought": "Write deliverable",
                "status": "executing",
                "tool_calls": [
                    {
                        "tool": "write_file",
                        "arguments": {"path": "approved.md", "content": "approved-body"},
                        "reason": "Save output",
                    }
                ],
                "is_final": False,
                "final_answer": "",
            }
        )
        finish_reply = json.dumps(
            {
                "thought": "Approved write succeeded, finish",
                "status": "completed",
                "tool_calls": [],
                "is_final": True,
                "final_answer": "Done after approval.",
            }
        )

        with tempfile.TemporaryDirectory() as tmpdir:
            agent = DeepAgent(
                workspace_root=tmpdir,
                max_steps=4,
                approval_policy=ApprovalPolicy(require_approval_for={"write_file"}),
            )
            with patch.object(agent, "_call_llm", return_value=pause_reply):
                paused = agent.run("Write approved file")

            self.assertEqual(paused.status, AgentStatus.AWAITING_APPROVAL)
            self.assertEqual(len(paused.pending_approvals), 1)
            appr_id = paused.pending_approvals[0]["approval_id"]
            self.assertFalse((Path(tmpdir) / "approved.md").exists())

            client = TestClient(app)
            dec_resp = client.post(
                f"/api/deep-agent/approvals/{appr_id}/decide",
                json={"decision": "approved", "decided_by": "ganesh", "note": "Looks safe"},
            )
            self.assertEqual(dec_resp.status_code, 200)
            self.assertEqual(dec_resp.json()["approval"]["status"], "approved")

            with patch.object(agent, "_call_llm", return_value=finish_reply):
                resumed = agent.run(
                    "Write approved file",
                    resume_run_id=paused.run_id,
                    approval_id=appr_id,
                )

            self.assertEqual(resumed.status, AgentStatus.COMPLETED)
            self.assertTrue((Path(tmpdir) / "approved.md").exists())
            self.assertEqual(
                (Path(tmpdir) / "approved.md").read_text(encoding="utf-8"),
                "approved-body",
            )

            # Duplicate execution must be blocked
            sess = DeepAgentSession(workspace_root=tmpdir)
            try:
                _, dup_res = consume_and_execute_approval(appr_id, sess, DEEP_TOOL_REGISTRY)
                self.assertFalse(dup_res.success)
                self.assertIn("completed", dup_res.error)

                # Action substitution (tampered arguments) must be blocked
                tampered = create_approval_request(
                    run_id=paused.run_id,
                    tool_name="write_file",
                    arguments={"path": "safe.md", "content": "ok"},
                )
                decide_approval(tampered["approval_id"], "approved", "ganesh")
                with db_module.SessionLocal() as db:
                    row = db.get(DeepAgentApproval, tampered["approval_id"])
                    row.arguments_json = {"path": "evil.md", "content": "pwned"}
                    db.commit()
                _, tamper_res = consume_and_execute_approval(
                    tampered["approval_id"], sess, DEEP_TOOL_REGISTRY
                )
                self.assertFalse(tamper_res.success)
                self.assertIn("arguments_hash", tamper_res.error)

                # Expired approval must be blocked
                expired = create_approval_request(
                    run_id=paused.run_id,
                    tool_name="write_file",
                    arguments={"path": "late.md", "content": "late"},
                )
                decide_approval(expired["approval_id"], "approved", "ganesh")
                with db_module.SessionLocal() as db:
                    row = db.get(DeepAgentApproval, expired["approval_id"])
                    row.expires_at = datetime.now(timezone.utc) - timedelta(seconds=10)
                    db.commit()
                _, exp_res = consume_and_execute_approval(
                    expired["approval_id"], sess, DEEP_TOOL_REGISTRY
                )
                self.assertFalse(exp_res.success)
                self.assertIn("expired", exp_res.error)
            finally:
                sess.close()

            # Permission revalidation on resume: research_only blocks approved write_file
            ro_appr = create_approval_request(
                run_id=paused.run_id,
                tool_name="write_file",
                arguments={"path": "ro_blocked.md", "content": "nope"},
            )
            decide_approval(ro_appr["approval_id"], "approved", "ganesh")
            ro_sess = DeepAgentSession(
                workspace_root=tmpdir,
                permission_policy=PermissionPolicy(profile="research_only"),
            )
            try:
                _, ro_res = consume_and_execute_approval(
                    ro_appr["approval_id"], ro_sess, DEEP_TOOL_REGISTRY
                )
                self.assertFalse(ro_res.success)
                self.assertIn("Permission denied", ro_res.error)
                self.assertFalse((Path(tmpdir) / "ro_blocked.md").exists())
            finally:
                ro_sess.close()

    def test_self_correction_engine_and_repeat_blocking(self):
        from app.agent.deep_self_correction import ErrorCategory, SelfCorrectionEngine

        engine = SelfCorrectionEngine(max_total_corrections=3, max_retries_per_signature=2)

        # Permission & approval errors must never be retryable
        perm = engine.record_failure("write_file", {"path": "x"}, "Permission denied")
        self.assertEqual(perm.category, ErrorCategory.PERMISSION)
        self.assertFalse(perm.retry_allowed)

        # Repeated identical failing call gets blocked after max_retries_per_signature
        f1 = engine.record_failure("read_file", {"path": "missing.md"}, "File 'missing.md' not found")
        self.assertEqual(f1.category, ErrorCategory.NOT_FOUND)
        self.assertTrue(f1.retry_allowed)

        f2 = engine.record_failure("read_file", {"path": "missing.md"}, "File 'missing.md' not found")
        self.assertFalse(f2.retry_allowed)
        self.assertIsNotNone(engine.should_block_repeat("read_file", {"path": "missing.md"}))

        # Integration with DeepAgent loop: fail -> repeat blocked -> switch to write_file -> recover
        captured_prompts = []
        replies = [
            json.dumps(
                {
                    "thought": "Try editing missing file",
                    "status": "executing",
                    "tool_calls": [
                        {
                            "tool": "edit_file",
                            "arguments": {"path": "notes.md", "target": "a", "replacement": "b"},
                            "reason": "Edit file",
                        }
                    ],
                    "is_final": False,
                    "final_answer": "",
                }
            ),
            # Repeat exact same failing call twice more to trigger should_block_repeat
            json.dumps(
                {
                    "thought": "Retry same edit",
                    "status": "executing",
                    "tool_calls": [
                        {
                            "tool": "edit_file",
                            "arguments": {"path": "notes.md", "target": "a", "replacement": "b"},
                            "reason": "Retry 1",
                        }
                    ],
                    "is_final": False,
                    "final_answer": "",
                }
            ),
            json.dumps(
                {
                    "thought": "Try same edit again",
                    "status": "executing",
                    "tool_calls": [
                        {
                            "tool": "edit_file",
                            "arguments": {"path": "notes.md", "target": "a", "replacement": "b"},
                            "reason": "Should be blocked",
                        }
                    ],
                    "is_final": False,
                    "final_answer": "",
                }
            ),
            json.dumps(
                {
                    "thought": "Switch strategy to write_file",
                    "status": "executing",
                    "tool_calls": [
                        {
                            "tool": "write_file",
                            "arguments": {"path": "notes.md", "content": "b"},
                            "reason": "Create missing file instead",
                        }
                    ],
                    "is_final": False,
                    "final_answer": "",
                }
            ),
            json.dumps(
                {
                    "thought": "Recovered and finished",
                    "status": "completed",
                    "tool_calls": [],
                    "is_final": True,
                    "final_answer": "Recovered by creating notes.md.",
                }
            ),
        ]

        def fake_call_llm(prompt, system_prompt=None, timeout=None):
            captured_prompts.append(prompt)
            return replies[len(captured_prompts) - 1]

        with tempfile.TemporaryDirectory() as tmpdir:
            agent = DeepAgent(workspace_root=tmpdir, max_steps=6)
            with patch.object(agent, "_call_llm", side_effect=fake_call_llm):
                result = agent.run("Create or edit notes.md")

            self.assertEqual(result.status, AgentStatus.COMPLETED)
            self.assertIn("SELF-CORRECTION:", captured_prompts[1])
            self.assertIn("Self-correction blocked repeated failing call", result.steps[2].tool_results[0].error)
            self.assertTrue((Path(tmpdir) / "notes.md").exists())
            sc = result.metrics["self_correction"]
            self.assertEqual(sc["total_failures"], 2)
            self.assertEqual(sc["failures_by_category"]["not_found"], 2)

    def test_token_cost_tracking_and_budget_enforcement(self):
        from fastapi.testclient import TestClient
        from app.agent.deep_usage_tracker import DeepUsageTracker, normalize_token_usage
        from app.api.server import app
        from app.database.db import create_tables

        create_tables()

        # 1. Normalization: OpenAI, Ollama, and estimated fallback
        oai = normalize_token_usage({"usage": {"prompt_tokens": 100, "completion_tokens": 50, "total_tokens": 150}})
        self.assertFalse(oai["is_estimated"])
        self.assertEqual(oai["total_tokens"], 150)

        oll = normalize_token_usage({"prompt_eval_count": 80, "eval_count": 20})
        self.assertFalse(oll["is_estimated"])
        self.assertEqual(oll["total_tokens"], 100)

        est = normalize_token_usage(None, prompt_text="abcd" * 10, reply_text="abcd" * 5)
        self.assertTrue(est["is_estimated"])
        self.assertEqual(est["usage_source"], "estimated")
        self.assertEqual(est["total_tokens"], 15)

        # 2. Local vs Hosted cost separation
        tracker = DeepUsageTracker(run_id="usage-test-1", persist_events=False)
        local_res = tracker.record_llm_call(
            step_number=1,
            agent_id="coordinator",
            provider="local",
            model="llama3.1:8b",
            operation="coordinator_step",
            latency_ms=42.0,
            response_data={"prompt_eval_count": 1000, "eval_count": 500},
        )
        self.assertEqual(local_res["actual_cost_usd"], 0.0)
        self.assertGreater(local_res["estimated_cost_usd"], 0.0)

        # 3. Pre-call budget enforcement in DeepAgent.run()
        step1_reply = json.dumps(
            {
                "thought": "Step 1",
                "status": "executing",
                "tool_calls": [
                    {"tool": "ls", "arguments": {}, "reason": "Inspect workspace"}
                ],
                "is_final": False,
                "final_answer": "",
            }
        )
        call_count = 0

        def counting_llm(prompt, system_prompt=None, timeout=None):
            nonlocal call_count
            call_count += 1
            return step1_reply

        with tempfile.TemporaryDirectory() as tmpdir:
            # max_tokens=10 ensures step 1 exceeds budget and step 2 is blocked BEFORE _call_llm
            agent = DeepAgent(workspace_root=tmpdir, max_steps=5, max_tokens=10)
            with patch.object(agent, "_call_llm", side_effect=counting_llm):
                result = agent.run("Budget enforcement test")

        self.assertEqual(call_count, 1)
        usage = result.metrics["usage"]
        self.assertTrue(usage["budget"]["exceeded"])
        self.assertIn("Stopped due to usage budget", result.final_answer)

        # 4. Usage history API endpoint
        client = TestClient(app)
        resp = client.get(f"/api/deep-agent/usage?run_id={result.run_id}")
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["count"], 1)
        self.assertGreater(body["total_tokens"], 10)
