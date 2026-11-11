from __future__ import annotations

import unittest
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

import tests  # noqa: F401
from app.database.db import Base, SessionLocal, create_tables
from app.database.models import (
    IdeaVaultItem,
    GlobalProblem,
    StartupOpportunity,
    FounderProfile,
    SkillAssessment,
)
from app.services.idea_validation import IdeaValidationService
from app.api.server import app


class TestIdeaValidationAndProblemRadar(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        create_tables()
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls):
        pass

    def setUp(self):
        import httpx

        orig_get = httpx.Client.get

        def _mock_http_get(_client_self, url, *args, **kwargs):
            url_str = str(url)
            base_str = str(getattr(_client_self, "base_url", ""))
            if url_str.startswith("/") or "testserver" in url_str or "testserver" in base_str:
                return orig_get(_client_self, url, *args, **kwargs)
            resp = MagicMock()
            resp.status_code = 200
            resp.raise_for_status = MagicMock()
            if "hn.algolia.com" in str(url):
                resp.json.return_value = {
                    "hits": [
                        {
                            "objectID": "99001",
                            "title": "Ask HN: Broken dental billing and invoice nightmare",
                            "story_text": "We struggle with manual insurance claims",
                            "points": 85,
                            "num_comments": 42,
                            "url": "https://news.ycombinator.com/item?id=99001",
                        },
                        {
                            "objectID": "99002",
                            "title": "Ask HN: Slow LLM context observability in agent loops",
                            "story_text": "Token bills spike during long loops",
                            "points": 72,
                            "num_comments": 30,
                            "url": "https://news.ycombinator.com/item?id=99002",
                        },
                    ]
                }
                resp.content = b"{}"
            elif "reddit.com" in str(url):
                resp.content = (
                    b"<rss version='2.0'><channel>"
                    b"<item><title>Freelance unpaid invoice frustration</title>"
                    b"<link>https://reddit.com/r/freelance/1</link>"
                    b"<description>Manual invoice billing pain</description></item>"
                    b"</channel></rss>"
                )
            elif "api.github.com" in str(url):
                resp.json.return_value = {
                    "items": [
                        {
                            "id": 1,
                            "title": "Agent loop token billing alert missing",
                            "body": "Hard to catch infinite agent loops",
                            "html_url": "https://github.com/org/repo/issues/1",
                            "comments": 15,
                            "reactions": {"total_count": 20},
                        }
                    ]
                }
            elif "itunes.apple.com" in str(url):
                resp.json.return_value = {
                    "feed": {
                        "entry": [
                            {
                                "title": {"label": "Crashes every billing cycle"},
                                "content": {"label": "Broken invoicing workflow"},
                                "id": {"label": "101"},
                                "im:rating": {"label": "1"},
                            }
                        ]
                    }
                }
            elif "api.stackexchange.com" in str(url):
                resp.json.return_value = {
                    "items": [
                        {
                            "question_id": 501,
                            "title": "Token loop logging broken in async FastAPI",
                            "link": "https://stackoverflow.com/q/501",
                            "score": 30,
                            "answer_count": 4,
                            "view_count": 5000,
                        }
                    ]
                }
            else:
                resp.json.return_value = [
                    {
                        "id": 701,
                        "title": "Why AI observability pipelines are broken",
                        "description": "Pain tracking token usage",
                        "url": "https://dev.to/a/b",
                        "positive_reactions_count": 45,
                        "comments_count": 12,
                    }
                ]
            return resp

        http_patcher = patch("httpx.Client.get", side_effect=_mock_http_get, autospec=True)
        llm_patcher = patch(
            "app.llm.ollama_client.OllamaClient.generate_json",
            return_value={
                "demand_score": 82,
                "technical_feasibility": 85,
                "market_competition": 74,
                "founder_fit": 86,
                "verdict": "Strong Fit",
                "mvp_action_plan": ["Build FastAPI token logger", "Ship open-source watcher"],
            },
        )
        http_patcher.start()
        llm_patcher.start()
        self.addCleanup(http_patcher.stop)
        self.addCleanup(llm_patcher.stop)

        with SessionLocal() as db:
            db.query(IdeaVaultItem).delete()
            db.query(GlobalProblem).delete()
            db.query(StartupOpportunity).delete()
            db.commit()

    def test_seed_and_get_ideas(self):
        with SessionLocal() as db:
            service = IdeaValidationService()
            ideas = service.get_or_seed_ideas(db)
            self.assertGreaterEqual(len(ideas), 2)
            self.assertEqual(ideas[0].status, "draft")

    def test_scan_and_sync_problems(self):
        with SessionLocal() as db:
            service = IdeaValidationService()
            problems = service.scan_and_sync_problems(db, limit=5)
            self.assertGreaterEqual(len(problems), 3)
            self.assertGreater(problems[0].composite_pain_score, 0)
            self.assertIn("HackerNews", [p.source for p in problems] + [p.source for p in problems])

    def test_idea_validation_pipeline(self):
        with SessionLocal() as db:
            service = IdeaValidationService()
            # Seed problem radar first so matcher finds signals
            service.scan_and_sync_problems(db, limit=5)

            new_idea = IdeaVaultItem(
                title="AI Agentic Context Window Watcher",
                problem_statement="Engineers lose LLM context or get massive token bills in long agent loops.",
                proposed_solution="FastAPI SQLite proxy that logs token usage and catches loops.",
                target_audience="Developers and startup founders",
                monetization_hypothesis="Open-source core with paid cloud sync",
                tags=["AI Agents", "Observability", "DevTools"],
                status="draft",
            )
            db.add(new_idea)
            db.commit()
            db.refresh(new_idea)

            validated = service.validate_idea(db, new_idea.id)
            self.assertIsNotNone(validated)
            self.assertEqual(validated.status, "validated")
            self.assertGreaterEqual(validated.validation_score, 50.0)
            self.assertIn("verdict", validated.validation_feedback)
            self.assertIn("mvp_action_plan", validated.validation_feedback)

    def test_promote_idea_to_opportunity(self):
        with SessionLocal() as db:
            service = IdeaValidationService()
            idea = IdeaVaultItem(
                title="Continuous Competitor Pain-Point Radar",
                problem_statement="Solo founders lack time to read 1-star reviews.",
                proposed_solution="Scraper that turns bad reviews into product features.",
                target_audience="Indie Hackers",
                monetization_hypothesis="$39/mo subscription",
                tags=["Market Intelligence", "SaaS"],
                status="draft",
            )
            db.add(idea)
            db.commit()
            db.refresh(idea)

            opp = service.promote_to_startup_opportunity(db, idea.id)
            self.assertIsNotNone(opp)
            self.assertEqual(opp.title, idea.title)
            self.assertEqual(idea.status, "promoted")

    def test_api_idea_endpoints(self):
        # 1. GET /api/ideas
        resp = self.client.get("/api/ideas")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertIn("ideas", data)
        self.assertGreaterEqual(data["total"], 2)

        # 2. POST /api/ideas
        create_resp = self.client.post("/api/ideas", json={
            "title": "Voice Agent for Dental Clinics",
            "problem_statement": "Clinics miss 35% of after-hours appointment calls.",
            "proposed_solution": "Low latency voice agent hooked to clinic CRM.",
            "target_audience": "Dental practice owners",
            "monetization_hypothesis": "$199/mo per practice",
            "tags": ["Voice AI", "Healthcare", "CRM"]
        })
        self.assertEqual(create_resp.status_code, 200)
        created_id = create_resp.json()["id"]

        # 3. POST /api/ideas/{id}/validate
        val_resp = self.client.post(f"/api/ideas/{created_id}/validate")
        self.assertEqual(val_resp.status_code, 200)
        val_data = val_resp.json()
        self.assertEqual(val_data["status"], "validated")
        self.assertGreater(val_data["validation_score"], 0)

        # 4. POST /api/ideas/{id}/promote
        prom_resp = self.client.post(f"/api/ideas/{created_id}/promote")
        self.assertEqual(prom_resp.status_code, 200)
        self.assertEqual(prom_resp.json()["title"], "Voice Agent for Dental Clinics")

    def test_api_problem_endpoints(self):
        # 1. GET /api/problems
        resp = self.client.get("/api/problems")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertIn("problems", data)

        # 2. POST /api/problems (manual)
        manual_resp = self.client.post("/api/problems", json={
            "title": "High churn on recurring invoice reconciliation",
            "description": "Accountants manually match Stripe payouts against bank deposits.",
            "category": "Fintech",
            "source": "Manual",
            "severity_score": 8.0,
            "frequency_score": 7.5,
            "commercial_viability": 9.0
        })
        self.assertEqual(manual_resp.status_code, 200)
        prob = manual_resp.json()
        self.assertGreater(prob["composite_pain_score"], 70)


if __name__ == "__main__":
    unittest.main()
