"""Comprehensive unit and API integration tests for Track B capabilities:
1. Adaptive feedback learning & score recalibration (app.services.feedback_learning)
2. Discovery and Startup Opportunity feedback endpoints
3. MVP Milestone & Task execution tracking with cascading cleanup
"""

from __future__ import annotations

import os
import tempfile
import unittest
from datetime import datetime, timezone
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.config import settings

# Point to temporary test database before importing DB models
_test_db_file = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_test_db_path = _test_db_file.name
_test_db_file.close()

os.environ["DATABASE_URL"] = f"sqlite:///{_test_db_path}"
os.environ["ENVIRONMENT"] = "test"
settings.DATABASE_URL = f"sqlite:///{_test_db_path}"
settings.ENVIRONMENT = "test"

import app.database.db as db_module
db_module.engine = create_engine(
    settings.DATABASE_URL,
    connect_args={"check_same_thread": False},
)
db_module.SessionLocal = sessionmaker(
    bind=db_module.engine,
    autoflush=False,
    expire_on_commit=False,
)

from app.api.server import app
from app.database.db import create_tables
from app.database.models import (
    Base,
    DiscoveredItem,
    DiscoveryScore,
    IdeaVaultItem,
    MvpMilestone,
    MvpTask,
    StartupOpportunity,
)
from app.services.feedback_learning import (
    DISCOVERY_BASE_WEIGHTS,
    OPPORTUNITY_BASE_WEIGHTS,
    _adaptive_weights,
    discovery_weights,
    feedback_counts,
    opportunity_weights,
    recalculate_discovery_scores,
    recalculate_opportunity_scores,
)

# Initialize schema in test database
create_tables()


class TestFeedbackLearningService(unittest.TestCase):
    """Unit tests for feedback weighting algorithm and database recalibration."""

    def test_adaptive_weights_sparse_or_onesided(self):
        # Fewer than 5 votes returns normalized base weights
        records_few = [
            (1, {"relevance": 90, "novelty": 80, "technical_usefulness": 70, "maturity": 60, "application_value": 75}),
            (-1, {"relevance": 40, "novelty": 30, "technical_usefulness": 50, "maturity": 40, "application_value": 35}),
        ]
        weights = _adaptive_weights(records_few, DISCOVERY_BASE_WEIGHTS)
        self.assertAlmostEqual(sum(weights.values()), 100.0, places=1)
        self.assertEqual(weights["relevance"], DISCOVERY_BASE_WEIGHTS["relevance"])

        # 6 votes but all positive (one-sided) should not shift weights
        records_onesided = [
            (1, {"relevance": 90, "novelty": 80, "technical_usefulness": 70, "maturity": 60, "application_value": 75})
            for _ in range(6)
        ]
        weights_onesided = _adaptive_weights(records_onesided, DISCOVERY_BASE_WEIGHTS)
        self.assertEqual(weights_onesided["relevance"], DISCOVERY_BASE_WEIGHTS["relevance"])

    def test_adaptive_weights_adapts_with_mixed_feedback(self):
        # >= 5 votes with clear preference (high relevance and novelty in positive; low in negative)
        records = [
            (1, {"relevance": 95, "novelty": 90, "technical_usefulness": 50, "maturity": 50, "application_value": 50}),
            (1, {"relevance": 90, "novelty": 85, "technical_usefulness": 50, "maturity": 50, "application_value": 50}),
            (1, {"relevance": 92, "novelty": 88, "technical_usefulness": 50, "maturity": 50, "application_value": 50}),
            (-1, {"relevance": 30, "novelty": 30, "technical_usefulness": 50, "maturity": 50, "application_value": 50}),
            (-1, {"relevance": 25, "novelty": 35, "technical_usefulness": 50, "maturity": 50, "application_value": 50}),
        ]
        weights = _adaptive_weights(records, DISCOVERY_BASE_WEIGHTS)
        self.assertAlmostEqual(sum(weights.values()), 100.0, places=1)
        # Relevance and novelty should gain weight, others decrease
        self.assertGreater(weights["relevance"], DISCOVERY_BASE_WEIGHTS["relevance"])
        self.assertGreater(weights["novelty"], DISCOVERY_BASE_WEIGHTS["novelty"])

    def test_recalculate_discovery_scores_in_memory(self):
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(bind=engine)
        Session = sessionmaker(bind=engine)

        with Session() as session:
            item = DiscoveredItem(
                id=901,
                external_id="ext-test-1",
                title="Test Autonomous Agent",
                url="https://example.com/agent",
                category="ai_agent_frameworks",
                source="github",
                overall_score=50.0,
            )
            score = DiscoveryScore(
                discovered_item_id=901,
                relevance_score=90.0,
                novelty_score=85.0,
                technical_usefulness_score=80.0,
                maturity_score=75.0,
                application_value_score=80.0,
                overall_score=50.0,
                scored_at=datetime.now(timezone.utc),
            )
            session.add_all([item, score])
            session.commit()

            recalculate_discovery_scores(session, DISCOVERY_BASE_WEIGHTS)
            session.commit()

            session.refresh(item)
            # Calculated: 90*0.3 + 85*0.2 + 80*0.2 + 75*0.15 + 80*0.15 = 27 + 17 + 16 + 11.25 + 12 = 83.25
            self.assertAlmostEqual(item.overall_score, 83.25, places=1)
            self.assertEqual(item.recommendation_level, "worth_investigating")

    def test_recalculate_opportunity_scores_in_memory(self):
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(bind=engine)
        Session = sessionmaker(bind=engine)

        with Session() as session:
            opp = StartupOpportunity(
                id=901,
                title="AI Legal Assistant",
                problem_statement="Contracts are complex",
                proposed_solution="Automated AI contract breakdown",
                market_opportunity=90.0,
                technical_feasibility=80.0,
                differentiation=70.0,
                cost_feasibility=60.0,
                overall_score=50.0,
            )
            session.add(opp)
            session.commit()

            recalculate_opportunity_scores(session, OPPORTUNITY_BASE_WEIGHTS)
            session.commit()

            session.refresh(opp)
            # 90*0.35 + 80*0.30 + 70*0.20 + 60*0.15 = 31.5 + 24 + 14 + 9 = 78.5 -> round = 78 or 79
            self.assertIn(round(opp.overall_score), [78, 79])


class TestTrackBApiEndpoints(unittest.TestCase):
    """API integration tests for feedback voting and MVP milestone tracking."""

    @classmethod
    def setUpClass(cls):
        settings.DATABASE_URL = f"sqlite:///{_test_db_path}"
        db_module.engine = create_engine(
            settings.DATABASE_URL,
            connect_args={"check_same_thread": False},
        )
        db_module.SessionLocal = sessionmaker(
            bind=db_module.engine,
            autoflush=False,
            expire_on_commit=False,
        )
        import app.api.routes as routes_module
        routes_module.SessionLocal = db_module.SessionLocal
        create_tables()
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls):
        db_module.engine.dispose()
        if os.path.exists(_test_db_path):
            try:
                os.remove(_test_db_path)
            except OSError:
                pass

    def test_milestone_and_task_crud_lifecycle(self):
        # 1. Create an idea in draft status
        create_idea_resp = self.client.post("/api/ideas", json={
            "title": "Automated Legal Parser",
            "problem_statement": "SMBs struggle with long vendor agreements",
            "proposed_solution": "Parses contracts into structured risks",
            "category": "legal_tech",
            "target_audience": "SMB Lawyers",
        })
        self.assertEqual(create_idea_resp.status_code, 200)
        idea = create_idea_resp.json()
        idea_id = idea["id"]

        try:
            # 2. Trying to add a milestone to an unvalidated idea should return 409
            premature_m = self.client.post(f"/api/ideas/{idea_id}/milestones", json={
                "title": "Phase 1: Premature MVP",
                "status": "planned",
            })
            self.assertEqual(premature_m.status_code, 409)

            # 3. Promote/validate the idea
            patch_idea_resp = self.client.patch(f"/api/ideas/{idea_id}", json={
                "status": "validated",
            })
            self.assertEqual(patch_idea_resp.status_code, 200)
            self.assertEqual(patch_idea_resp.json()["status"], "validated")

            # 4. Now adding an MVP Milestone succeeds
            create_m_resp = self.client.post(f"/api/ideas/{idea_id}/milestones", json={
                "title": "Phase 1: PDF Extractor MVP",
                "description": "Basic OCR and risk extraction",
                "status": "planned",
                "position": 1,
            })
            self.assertEqual(create_m_resp.status_code, 200)
            m_data = create_m_resp.json()
            milestone_id = m_data["id"]
            self.assertEqual(m_data["title"], "Phase 1: PDF Extractor MVP")
            self.assertEqual(m_data["status"], "planned")

            # 5. Add a Task to Milestone
            create_task_resp = self.client.post(f"/api/mvp/milestones/{milestone_id}/tasks", json={
                "title": "Integrate PDF parser engine",
                "description": "Use pdfminer or PyMuPDF",
                "status": "todo",
                "priority": "high",
            })
            self.assertEqual(create_task_resp.status_code, 200)
            task_data = create_task_resp.json()
            task_id = task_data["id"]
            self.assertEqual(task_data["title"], "Integrate PDF parser engine")
            self.assertEqual(task_data["priority"], "high")

            # 6. Update Task Status
            update_task_resp = self.client.patch(f"/api/mvp/tasks/{task_id}", json={
                "status": "done",
            })
            self.assertEqual(update_task_resp.status_code, 200)
            self.assertEqual(update_task_resp.json()["status"], "done")

            # 7. List Milestones and verify child task is nested
            list_resp = self.client.get(f"/api/ideas/{idea_id}/milestones")
            self.assertEqual(list_resp.status_code, 200)
            list_data = list_resp.json()
            self.assertGreaterEqual(list_data["total"], 1)
            found_m = next((m for m in list_data["milestones"] if m["id"] == milestone_id), None)
            self.assertIsNotNone(found_m)
            self.assertEqual(len(found_m["tasks"]), 1)
            self.assertEqual(found_m["tasks"][0]["status"], "done")

            # 8. Update Milestone Status
            patch_m_resp = self.client.patch(f"/api/mvp/milestones/{milestone_id}", json={
                "status": "in_progress",
            })
            self.assertEqual(patch_m_resp.status_code, 200)
            self.assertEqual(patch_m_resp.json()["status"], "in_progress")

            # 9. Delete Task
            del_task_resp = self.client.delete(f"/api/mvp/tasks/{task_id}")
            self.assertEqual(del_task_resp.status_code, 200)

            # 10. Delete Milestone
            del_m_resp = self.client.delete(f"/api/mvp/milestones/{milestone_id}")
            self.assertEqual(del_m_resp.status_code, 200)
            self.assertTrue(del_m_resp.json()["deleted"])

        finally:
            # Clean up test idea
            self.client.delete(f"/api/ideas/{idea_id}")

    def test_discovery_and_opportunity_feedback_endpoints(self):
        # 1. Test discovery feedback (404 for non-existent item)
        resp_404 = self.client.put("/api/autonomous/discoveries/999999/feedback", json={"vote": 1})
        self.assertEqual(resp_404.status_code, 404)

        # 2. Test opportunity feedback (404 for non-existent opportunity)
        opp_404 = self.client.put("/api/startup/opportunities/999999/feedback", json={"vote": -1})
        self.assertEqual(opp_404.status_code, 404)


if __name__ == "__main__":
    unittest.main()
