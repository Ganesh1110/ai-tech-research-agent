"""Unit tests for Phase 5: Research & Founder Workspace Vault Integration."""

import unittest
from fastapi.testclient import TestClient

from tests import IsolatedDBTestCase
from app.api.server import create_app
from app.database import db as db_module
from app.database.models import IdeaVaultItem, ProductBlueprint, WeeklyBriefing


class TestFounderWorkspaceVault(IsolatedDBTestCase):
    """Verify exporting Ideas, Blueprints, and Weekly Briefings to Knowledge Vault notes."""

    def setUp(self):
        super().setUp()
        self.app = create_app()
        self.client = TestClient(self.app)

        with db_module.SessionLocal() as db:
            # Seed test Idea
            idea = IdeaVaultItem(
                title=f"Autonomous Code Review OS - {id(self)}",
                problem_statement="Engineers spend 15+ hours weekly in manual PR reviews.",
                proposed_solution="AI Agent OS integrating directly with git worktrees and AST linters.",
                target_audience="Engineering Directors, Tech Leads",
                monetization_hypothesis="$49/seat/month B2B SaaS",
                status="validated",
                validation_score=88.5,
            )
            db.add(idea)

            # Seed test Blueprint
            bp = ProductBlueprint(
                name=f"CodeReview OS Blueprint - {id(self)}",
                tagline="Deterministic AI Code Reviewer",
                architecture_summary="FastAPI + Celery + Tree-sitter AST parser + Qwen3 local inference.",
                tech_stack={"frontend": "React", "backend": "FastAPI", "ai": "Qwen3"},
                status="draft",
            )
            db.add(bp)

            # Seed test Weekly Briefing
            briefing = WeeklyBriefing(
                week_identifier=f"2026-W47-{id(self)}",
                title=f"Weekly Intelligence Briefing — W47 {id(self)}",
                summary="Explosive rise in agentic workflow orchestration frameworks this week.",
                top_technologies=[{"name": "LangGraph", "reason": "High star acceleration"}],
                top_opportunities=[{"title": "Agentic Code Review", "score": 92}],
                recommended_mvp={"title": "Tree-sitter MCP prototype", "tagline": "High developer demand"},
            )
            db.add(briefing)
            db.commit()

            self.idea_id = idea.id
            self.blueprint_id = bp.id
            self.briefing_id = briefing.id

    def test_export_idea_to_vault(self):
        """Verify POST /api/ideas/{idea_id}/export-vault creates a note in Knowledge Vault."""
        res = self.client.post(
            f"/api/ideas/{self.idea_id}/export-vault",
            json={"folder": "Startup Ideas"},
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data["ok"])
        self.assertEqual(data["folder"], "Startup Ideas")
        doc_id = data["document_id"]

        # Check document in vault
        doc_res = self.client.get(f"/api/kb/documents/{doc_id}")
        self.assertEqual(doc_res.status_code, 200)
        doc = doc_res.json()
        self.assertIn("Engineers spend 15+ hours weekly", doc["content"])
        self.assertIn("[[Startup Ideas]]", doc["content"])

    def test_export_blueprint_to_vault(self):
        """Verify POST /api/product/blueprints/{blueprint_id}/export-vault creates a project note."""
        res = self.client.post(
            f"/api/product/blueprints/{self.blueprint_id}/export-vault",
            json={"folder": "Projects"},
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data["ok"])
        self.assertEqual(data["folder"], "Projects")
        doc_id = data["document_id"]

        # Check document in vault
        doc_res = self.client.get(f"/api/kb/documents/{doc_id}")
        self.assertEqual(doc_res.status_code, 200)
        doc = doc_res.json()
        self.assertIn("Tree-sitter AST parser", doc["content"])
        self.assertIn("[[Product Lab]]", doc["content"])

    def test_export_briefing_to_vault(self):
        """Verify POST /api/startup/briefings/{briefing_id}/export-vault creates a report note."""
        res = self.client.post(
            f"/api/startup/briefings/{self.briefing_id}/export-vault",
            json={"folder": "Reports"},
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data["ok"])
        self.assertEqual(data["folder"], "Reports")
        doc_id = data["document_id"]

        # Check document in vault
        doc_res = self.client.get(f"/api/kb/documents/{doc_id}")
        self.assertEqual(doc_res.status_code, 200)
        doc = doc_res.json()
        self.assertIn("Explosive rise in agentic workflow", doc["content"])
        self.assertIn("[[Startup Studio]]", doc["content"])


if __name__ == "__main__":
    unittest.main()
