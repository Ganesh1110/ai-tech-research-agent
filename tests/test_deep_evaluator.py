"""Tests for Phase 7 P2.3 — Independent Evaluator subsystem."""

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.agent.deep_agent import DeepAgent
from app.agent.deep_evaluator import (
    EvaluationDecision,
    EvaluationHistory,
    EvaluationPolicy,
    IndependentEvaluator,
)
from app.agent.schemas import AgentStatus
from app.api.server import app
from app.database.db import create_tables


class TestIndependentEvaluator(unittest.TestCase):
    def setUp(self):
        create_tables()

    def test_evaluator_catches_missing_artifact_and_bad_citations(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            # Bad JSON artifact
            (Path(tmpdir) / "bad.json").write_text("{not-json", encoding="utf-8")

            ev = IndependentEvaluator(policy=EvaluationPolicy(max_revisions=2))
            report = ev.evaluate(
                run_id="eval-test-1",
                objective="Create report.md and cite research papers",
                final_answer="Here is a claim with fabricated citation [99].",
                workspace_artifacts=["bad.json"],
                workspace_root=tmpdir,
                revision_round=0,
            )
            self.assertFalse(report.passed)
            self.assertEqual(report.decision, EvaluationDecision.REVISE)
            self.assertTrue(any("report.md" in i for i in report.issues))
            self.assertTrue(any("invalid JSON" in i for i in report.issues))
            self.assertTrue(any("[99]" in i for i in report.issues))

            # At max_revisions, decision becomes ESCALATE
            esc = ev.evaluate(
                run_id="eval-test-1",
                objective="Create report.md",
                final_answer="Missing file",
                workspace_root=tmpdir,
                revision_round=2,
            )
            self.assertEqual(esc.decision, EvaluationDecision.ESCALATE)

            # History persisted & queryable via API
            hist = EvaluationHistory.list_evaluations(run_id="eval-test-1")
            self.assertEqual(len(hist), 2)

            client = TestClient(app)
            resp = client.get("/api/deep-agent/evaluations?run_id=eval-test-1")
            self.assertEqual(resp.status_code, 200)
            self.assertEqual(resp.json()["count"], 2)

    def test_deep_agent_triggers_revision_on_evaluator_feedback(self):
        captured_prompts = []
        replies = [
            # Step 1: tries to finish without creating requested report.md
            json.dumps(
                {
                    "thought": "Finish early",
                    "status": "completed",
                    "tool_calls": [],
                    "is_final": True,
                    "final_answer": "Summary without file.",
                }
            ),
            # Step 2: receives evaluator feedback and writes report.md
            json.dumps(
                {
                    "thought": "Create requested report.md",
                    "status": "executing",
                    "tool_calls": [
                        {
                            "tool": "write_file",
                            "arguments": {
                                "path": "report.md",
                                "content": "# Research Report\nVerified findings.\n",
                            },
                            "reason": "Satisfy evaluator criteria",
                        }
                    ],
                    "is_final": False,
                    "final_answer": "",
                }
            ),
            # Step 3: finishes with report.md present
            json.dumps(
                {
                    "thought": "Deliverable created, finish",
                    "status": "completed",
                    "tool_calls": [],
                    "is_final": True,
                    "final_answer": "Created report.md with verified findings.",
                }
            ),
        ]

        def fake_call(prompt, system_prompt=None, timeout=None):
            captured_prompts.append(prompt)
            return replies[len(captured_prompts) - 1]

        with tempfile.TemporaryDirectory() as tmpdir:
            agent = DeepAgent(workspace_root=tmpdir, max_steps=5)
            with patch.object(agent, "_call_llm", side_effect=fake_call):
                result = agent.run("Write report.md summarizing findings")

        self.assertEqual(result.status, AgentStatus.COMPLETED)
        self.assertEqual(result.total_steps, 3)
        self.assertIn("INDEPENDENT EVALUATOR FEEDBACK:", captured_prompts[1])
        self.assertTrue(result.metrics["evaluation"]["passed"])
        self.assertEqual(result.metrics["evaluation"]["decision"], "pass")
