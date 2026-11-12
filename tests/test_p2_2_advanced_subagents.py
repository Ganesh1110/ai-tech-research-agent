"""Tests for Phase 7 P2.2 — Advanced Subagents."""

from __future__ import annotations

import json
import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import app.database.db as db_module
from app.agent.agent import AutonomousAgent
from app.agent.deep_permissions import PermissionPolicy
from app.agent.deep_state import (
    DeepAgentResult,
    DeepAgentSession,
    SubAgentRecord,
    SubAgentStatus,
    persist_deep_agent_result,
    restore_session_from_run,
)
from app.agent.deep_subagents import (
    DEFAULT_SPECIALIST_REGISTRY,
    SubAgentStructuredResult,
    build_agent_hierarchy,
    build_subagent_context,
    recover_stale_subagents,
    synthesize_conflicting_findings,
    validate_structured_result,
)
from app.agent.deep_tools.subagents import SubAgentTools, _effective_policy_for_record
from app.agent.deep_usage_tracker import DeepUsageTracker
from app.agent.schemas import AgentStatus, ResearchPlan
from app.api.server import app
from app.database.models import Base


def _make_mock_worker(answer: str, sources=None, delay: float = 0.0, usage=None):
    w = AutonomousAgent(
        model="gpt-4o-mini",
        base_url="https://api.example.com/v1",
        max_steps=1,
        enable_web_search=False,
    )
    w.planner.plan = lambda objective="", **kw: ResearchPlan(
        objective=objective, subtasks=["Run"]
    )
    w.client.is_available = lambda: True

    def _post(path, payload, timeout=None):
        if delay > 0:
            time.sleep(delay)
        return SimpleNamespace(
            json=lambda: {
                "message": {
                    "content": json.dumps(
                        {
                            "thought": "Done",
                            "status": "completed",
                            "is_final": True,
                            "final_answer": answer,
                        }
                    )
                },
                "usage": usage
                or {"prompt_tokens": 50, "completion_tokens": 20, "total_tokens": 70},
            }
        )

    w.client._post = _post
    if sources is not None:
        orig_run = w.run

        def _wrapped_run(*args, **kwargs):
            res = orig_run(*args, **kwargs)
            res.sources = list(sources)
            return res

        w.run = _wrapped_run
    return w


class TestAdvancedSubagents(unittest.TestCase):
    def setUp(self):
        self._tmpdir = tempfile.TemporaryDirectory()
        self._db_path = Path(self._tmpdir.name) / "test_p2_2.db"
        self._engine = create_engine(
            f"sqlite:///{self._db_path}",
            connect_args={"check_same_thread": False},
        )
        Base.metadata.create_all(bind=self._engine)
        self._Session = sessionmaker(autocommit=False, autoflush=False, bind=self._engine)
        self._orig_engine = db_module.engine
        self._orig_session_local = db_module.SessionLocal
        db_module.engine = self._engine
        db_module.SessionLocal = self._Session
        self.session = DeepAgentSession(
            workspace_root=Path(self._tmpdir.name),
            max_subagents=6,
            permission_policy=PermissionPolicy(profile="full"),
        )

    def tearDown(self):
        self.session.close()
        db_module.engine = self._orig_engine
        db_module.SessionLocal = self._orig_session_local
        self._engine.dispose()
        self._tmpdir.cleanup()

    def test_1_dynamic_specialist_selection_and_capability_matching(self):
        spec, rationale = DEFAULT_SPECIALIST_REGISTRY.select_specialist(
            "Inspect the GitHub repository architecture and SDK code",
            required_capabilities=["code_analysis"],
            required_tools=["read_file", "grep"],
        )
        self.assertIsNotNone(spec)
        self.assertEqual(spec.specialist_id, "github")
        self.assertIn("github", rationale)

        res = SubAgentTools.spawn_agent(
            self.session,
            role="Verify benchmark claims and audit citations",
            specialist_type="auto",
            required_capabilities=["verification"],
        )
        self.assertTrue(res.success, res.error)
        self.assertEqual(res.data["specialist_type"], "verification")
        self.assertIn("Selected 'verification'", res.data["delegation_rationale"])

    def test_2_permission_inheritance_cannot_escalate(self):
        parent = SubAgentTools.spawn_agent(
            self.session,
            role="Read-only parent",
            specialist_type="verification",
            permission_profile="read_only",
            denied_tools=["grep"],
        )
        self.assertTrue(parent.success)
        pid = parent.data["agent_id"]

        # Child requests broader 'full' profile -> effective policy must remain <= parent (read_only - grep)
        child = SubAgentTools.spawn_agent(
            self.session,
            role="Child attempting escalation",
            specialist_type="github",
            permission_profile="full",
            parent_agent_id=pid,
        )
        self.assertTrue(child.success)
        cid = child.data["agent_id"]
        eff = _effective_policy_for_record(self.session, self.session.sub_agents[cid])
        self.assertFalse(eff.is_allowed("write_file"))
        self.assertFalse(eff.is_allowed("grep"))
        self.assertTrue(eff.is_allowed("read_file"))

    def test_3_nested_delegation_depth_and_max_agent_limits(self):
        self.session.max_delegation_depth = 1
        r0 = SubAgentTools.spawn_agent(self.session, role="Root specialist")
        self.assertTrue(r0.success)
        r1 = SubAgentTools.spawn_agent(
            self.session, role="Child specialist", parent_agent_id=r0.data["agent_id"]
        )
        self.assertTrue(r1.success)
        self.assertEqual(r1.data["depth"], 1)

        # Depth 2 exceeds max_delegation_depth=1
        r2 = SubAgentTools.spawn_agent(
            self.session, role="Grandchild", parent_agent_id=r1.data["agent_id"]
        )
        self.assertFalse(r2.success)
        self.assertIn("Maximum delegation depth", r2.error)

    def test_4_context_isolation_policies(self):
        iso = build_subagent_context(
            "isolated",
            task_context={"query": "fast"},
            shared_findings=[{"title": "leaked"}],
            parent_context={"conversation_history": ["secret msg"], "note": "ok"},
        )
        self.assertNotIn("shared_findings", iso)
        self.assertNotIn("parent_context", iso)
        self.assertEqual(iso["task_input"], {"query": "fast"})

        inh = build_subagent_context(
            "inherited",
            parent_context={"conversation_history": ["raw"], "plan_objective": "Goal"},
        )
        self.assertNotIn("conversation_history", inh["parent_context"])
        self.assertEqual(inh["parent_context"]["plan_objective"], "Goal")

    def test_5_parent_child_cancellation_propagation(self):
        p = SubAgentTools.spawn_agent(self.session, role="Parent")
        pid = p.data["agent_id"]
        c = SubAgentTools.spawn_agent(self.session, role="Child", parent_agent_id=pid)
        cid = c.data["agent_id"]

        cancel_res = SubAgentTools.cancel_agent(self.session, pid, reason="User aborted")
        self.assertTrue(cancel_res.success)
        self.assertEqual(set(cancel_res.data["cancelled_ids"]), {pid, cid})
        self.assertEqual(self.session.sub_agents[pid].status, SubAgentStatus.CANCELLED)
        self.assertEqual(self.session.sub_agents[cid].status, SubAgentStatus.CANCELLED)

        # Delegating to a cancelled child must be rejected
        del_res = SubAgentTools.delegate_task(self.session, cid, "Should fail")
        self.assertFalse(del_res.success)

    def test_6_structured_result_validation_and_conflicting_findings(self):
        # Unsupported claim without evidence -> unverified & not accepted
        unsupported = SubAgentStructuredResult(
            objective="Compare A vs B",
            summary="A is always better",
            confidence=0.95,
        )
        validate_structured_result(unsupported)
        self.assertEqual(unsupported.verification_status, "unverified")
        self.assertFalse(unsupported.accepted)

        verified = SubAgentStructuredResult(
            objective="Compare A vs B",
            summary="B outperforms A on benchmark X",
            evidence_urls=["https://example.com/bench"],
            confidence=0.85,
        )
        validate_structured_result(verified)
        self.assertEqual(verified.verification_status, "verified")
        self.assertTrue(verified.accepted)

        synth = synthesize_conflicting_findings([unsupported, verified])
        self.assertEqual(synth["verified_count"], 1)
        self.assertEqual(synth["unverified_count"], 1)
        self.assertEqual(len(synth["conflicts"]), 1)
        self.assertIn("B outperforms A", synth["conflicts"][0]["preferred_summary"])

    def test_7_dependency_aware_delegation_idempotent_collection_and_budget(self):
        self.session.usage_tracker = DeepUsageTracker(
            run_id=self.session.run_id, max_tokens=200, persist_events=True
        )
        a1 = SubAgentTools.spawn_agent(self.session, role="Step 1").data["agent_id"]
        a2 = SubAgentTools.spawn_agent(self.session, role="Step 2").data["agent_id"]

        # Delegating a2 before dependency a1 completes must be rejected
        bad_dep = SubAgentTools.delegate_task(
            self.session, a2, "Dependent task", dependencies=[a1]
        )
        self.assertFalse(bad_dep.success)

        src = [{"title": "Doc", "url": "https://example.com/doc", "snippet": "Evidence"}]
        SubAgentTools.delegate_task(
            self.session,
            a1,
            "Run step 1",
            max_tokens=80,
            agent_factory=lambda: _make_mock_worker("Step 1 done", sources=src),
        )
        SubAgentTools.wait_for_agent(self.session, agent_id=a1, timeout_seconds=5)

        c1 = SubAgentTools.collect_agent_result(self.session, a1)
        self.assertTrue(c1.success)
        self.assertEqual(c1.data["shared_findings_added"], 1)
        self.assertFalse(c1.data["already_collected"])

        # Second collection is idempotent (no duplicate findings)
        c2 = SubAgentTools.collect_agent_result(self.session, a1)
        self.assertTrue(c2.success)
        self.assertTrue(c2.data["already_collected"])
        self.assertEqual(c2.data["shared_findings_added"], 0)
        self.assertEqual(len(self.session.shared_memory.all_findings()), 1)

        # Shared budget enforcement rejects exceeding max_tokens=200
        over_budget = SubAgentTools.delegate_task(
            self.session, a2, "Too expensive", max_tokens=500, dependencies=[a1]
        )
        self.assertFalse(over_budget.success)
        self.assertIn("budget", over_budget.error.lower())

    def test_8_resume_stale_recovery_and_hierarchy_api(self):
        run_id = "run-p22-hier"
        persist_deep_agent_result(
            DeepAgentResult(
                run_id=run_id,
                objective="Hierarchy test",
                status=AgentStatus.EXECUTING,
                sub_agents=[
                    SubAgentRecord(
                        agent_id="a-root",
                        role="Root",
                        status=SubAgentStatus.COMPLETED,
                        duration_ms=120.0,
                    ),
                    SubAgentRecord(
                        agent_id="a-child",
                        parent_agent_id="a-root",
                        depth=1,
                        role="Child",
                        status=SubAgentStatus.RUNNING,
                        started_at="2025-01-01T00:00:00+00:00",
                    ),
                ],
            )
        )
        restored = DeepAgentSession(workspace_root=Path(self._tmpdir.name))
        try:
            ok = restore_session_from_run(restored, run_id)
            self.assertTrue(ok)
            self.assertEqual(restored.sub_agents["a-child"].status, SubAgentStatus.FAILED)
            self.assertTrue(restored.sub_agents["a-child"].recovered)
            hier = build_agent_hierarchy(restored.sub_agents)
            self.assertEqual(hier["total_agents"], 2)
            self.assertEqual(hier["recovered_count"], 1)
            self.assertEqual(len(hier["tree"][0]["children"]), 1)
        finally:
            restored.close()

        client = TestClient(app)
        resp = client.get(f"/api/deep-agent/runs/{run_id}/agents")
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["total_agents"], 2)
        self.assertEqual(len(body["tree"][0]["children"]), 1)


if __name__ == "__main__":
    unittest.main()
