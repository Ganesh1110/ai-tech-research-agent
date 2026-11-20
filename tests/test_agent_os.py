"""Unit tests for Phase 4: Agent Operating System (Command Center, Runs, Vault Export)."""

import unittest
from fastapi.testclient import TestClient

from tests import IsolatedDBTestCase
from app.api.server import create_app
from app.database import db as db_module
from app.database.models import DeepAgentRun, DeepAgentTodo
from app.agent.deep_state import list_deep_agent_runs


class TestAgentOS(IsolatedDBTestCase):
    """Verify Deep Agent run listing and exporting artifacts to Knowledge Vault."""

    def setUp(self):
        super().setUp()
        self.app = create_app()
        self.client = TestClient(self.app)

        self.run_id = f"deep-test-os-{id(self)}"
        # Seed a test run
        with db_module.SessionLocal() as db:
            run = DeepAgentRun(
                run_id=self.run_id,
                objective="Benchmark LangGraph vs AutoGen for production 2025",
                status="completed",
                total_steps=5,
                final_answer="LangGraph provides deterministic state graphs while AutoGen excels in multi-party conversations.",
                plan_json={"strategy": "1. Analyze architectures. 2. Benchmark latency. 3. Synthesize findings."},
                sub_agents_json=[
                    {"agent_id": "sa-1", "role": "Architecture Specialist", "specialist_type": "agentic_ai", "status": "completed"}
                ],
                sources_json=["https://github.com/langchain-ai/langgraph", "https://github.com/microsoft/autogen"],
                workspace_artifacts_json=["reports/agentic_comparison.md"],
            )
            db.add(run)
            db.add(
                DeepAgentTodo(
                    run_id=self.run_id,
                    todo_id="todo-1",
                    title="Clone and inspect LangGraph specs",
                    status="completed",
                    priority=1,
                    assigned_agent_id="sa-1",
                    dependencies_json=[],
                )
            )
            db.commit()

    def test_list_deep_agent_runs(self):
        """Verify list_deep_agent_runs Python function and API endpoint."""
        res = list_deep_agent_runs(limit=10)
        self.assertGreaterEqual(res["total"], 1)
        run_ids = [r["run_id"] for r in res["runs"]]
        self.assertIn(self.run_id, run_ids)

        # Test API endpoint
        response = self.client.get("/api/deep-agent/runs?limit=5")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("total", data)
        self.assertIn("runs", data)
        api_ids = [r["run_id"] for r in data["runs"]]
        self.assertIn(self.run_id, api_ids)

    def test_export_deep_agent_run_to_vault(self):
        """Verify exporting a run to the Knowledge Vault as an Obsidian markdown note."""
        response = self.client.post(
            f"/api/deep-agent/runs/{self.run_id}/export-vault",
            json={
                "title": "Autonomous Benchmark: LangGraph vs AutoGen",
                "folder": "Agentic AI",
                "tags": ["agentic-ai", "benchmark", "langgraph"],
            },
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["ok"])
        self.assertEqual(data["folder"], "Agentic AI")
        self.assertEqual(data["title"], "Autonomous Benchmark: LangGraph vs AutoGen")
        doc_id = data["document_id"]
        self.assertIsInstance(doc_id, int)

        # Verify the document is retrievable via Knowledge Vault API with [[WikiLinks]]
        doc_res = self.client.get(f"/api/kb/documents/{doc_id}")
        self.assertEqual(doc_res.status_code, 200)
        doc_data = doc_res.json()
        self.assertEqual(doc_data["title"], "Autonomous Benchmark: LangGraph vs AutoGen")
        self.assertIn("[[Agentic AI]]", doc_data["content"])
        self.assertIn("LangGraph provides deterministic state graphs", doc_data["content"])


if __name__ == "__main__":
    unittest.main()
