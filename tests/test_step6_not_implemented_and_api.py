"""Step 6 tests: not_implemented outcome, empty-failure prevention, and /status + /cycles API fields."""

from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from fastapi.testclient import TestClient

from tests import IsolatedDBTestCase

from app.api import routes
from app.api.server import create_app
from app.autonomous.coordinator import DiscoveryCoordinator
from app.autonomous.job_queue import JobQueue
from app.autonomous.worker import JobWorker
from app.config import settings
from app.database.models import AgentJob, DiscoveryCycle


class TestStep6NotImplementedAndApi(IsolatedDBTestCase):
    """Verify not_implemented outcome recording and UI-ready /status and /cycles payloads."""

    def tearDown(self):
        try:
            if getattr(routes, "_worker_manager", None) is not None:
                routes._worker_manager.stop()
                routes._worker_manager = None
            if getattr(routes, "_scheduler", None) is not None:
                routes._scheduler.stop()
                routes._scheduler = None
        except Exception:
            pass
        super().tearDown()

    def test_unimplemented_category_records_not_implemented_and_no_sample_items(self):
        """A collector raising NotImplementedError or missing handler records not_implemented (not completed/failed)."""
        from app.autonomous.job_queue import JOB_STATUS_NOT_IMPLEMENTED

        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine), \
             patch("app.autonomous.coordinator.SessionLocal", self.Session), \
             patch("app.services.feedback_learning.SessionLocal", self.Session):
            jq = JobQueue()
            coord = DiscoveryCoordinator(jq)
            cycle = coord.start_cycle()

            j_unimpl = jq.enqueue(
                "collect_category",
                "mcp_collector",
                {"cycle_id": cycle.id, "category": "mcp_skills", "expected_jobs": 2},
            )
            j_ok = jq.enqueue(
                "collect_category",
                "github_collector",
                {"cycle_id": cycle.id, "category": "github", "expected_jobs": 2},
            )

            worker = JobWorker(job_queue=jq)
            with patch.object(
                worker,
                "_collect_mcp",
                side_effect=NotImplementedError("mcp_skills collector not implemented"),
            ), patch("app.autonomous.worker.fetch_github_repositories", return_value=[]):
                self.assertTrue(worker.process_next())
                self.assertTrue(worker.process_next())

            job1 = jq.get_job(j_unimpl)
            self.assertEqual(job1["status"], JOB_STATUS_NOT_IMPLEMENTED)
            self.assertEqual(job1["retry_count"], 0)
            self.assertEqual((job1["result"] or {}).get("status"), "not_implemented")

            job2 = jq.get_job(j_ok)
            self.assertEqual(job2["status"], "completed")

            with self.Session() as db:
                done_cycle = db.get(DiscoveryCycle, cycle.id)
                self.assertEqual(done_cycle.status, "completed")
                self.assertIsNotNone(done_cycle.finished_at)

    def test_github_and_arxiv_raise_when_all_topics_fail_instead_of_empty_completed(self):
        """Real collectors must raise when all upstream requests fail, never silently complete empty."""
        import httpx
        from app.collectors.arxiv import fetch_arxiv_papers
        from app.collectors.github import fetch_github_repositories

        with patch("httpx.Client.get", side_effect=httpx.ConnectError("mock offline")):
            with self.assertRaises(RuntimeError):
                fetch_github_repositories()
            with self.assertRaises(RuntimeError):
                fetch_arxiv_papers()

    def test_status_and_cycles_expose_worker_state_expired_counts_category_outcomes_and_abandoned(self):
        """/api/autonomous/status and /cycles must expose state, blocked_reason, expired, not_implemented, abandoned."""
        routes._scheduler = None
        routes._worker_manager = None

        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine), \
             patch("app.autonomous.coordinator.SessionLocal", self.Session), \
             patch("app.database.db.SessionLocal", self.Session), \
             patch("app.database.db.engine", self.engine), \
             patch("app.api.routes.SessionLocal", self.Session), \
             patch.object(settings, "DATABASE_URL", self.db_url):
            jq = JobQueue()
            coord = DiscoveryCoordinator(jq)

            # Abandoned cycle + expired job
            abandoned = DiscoveryCycle(
                started_at=datetime.now(timezone.utc) - timedelta(hours=2),
                finished_at=datetime.now(timezone.utc) - timedelta(hours=1),
                status="abandoned",
            )
            with self.Session() as db:
                db.add(abandoned)
                db.commit()
                db.refresh(abandoned)

            exp_id = jq.enqueue("collect_category", "github_collector", {"category": "github"})
            with self.Session() as db:
                db.get(AgentJob, exp_id).status = "expired"
                db.commit()

            # Cycle with a not_implemented category outcome
            c2 = coord.start_cycle()
            ni_id = jq.enqueue(
                "collect_category",
                "ai_models_collector",
                {"cycle_id": c2.id, "category": "ai_models", "expected_jobs": 1},
            )
            claimed = jq.claim_next(worker_type="ai_models_collector")
            jq.mark_not_implemented(
                ni_id,
                reason="not implemented yet",
                claimed_by=claimed["claimed_by"],
            )

            app = create_app()
            with TestClient(app) as client:
                status_resp = client.get("/api/autonomous/status")
                self.assertEqual(status_resp.status_code, 200)
                status_body = status_resp.json()
                self.assertIn("state", status_body["worker"])
                self.assertIn(status_body["worker"]["state"], ("running", "idle", "blocked", "disabled"))
                self.assertIn("blocked_reason", status_body["worker"])
                self.assertEqual(status_body["job_counts"].get("expired"), 1)
                self.assertEqual(status_body["job_counts"].get("not_implemented"), 1)
                self.assertIn("category_outcomes", status_body)
                self.assertEqual(
                    status_body["category_outcomes"]["ai_models"]["status"],
                    "not_implemented",
                )

                cycles_resp = client.get("/api/autonomous/cycles")
                self.assertEqual(cycles_resp.status_code, 200)
                cycles = cycles_resp.json()["cycles"]
                statuses = {c["status"] for c in cycles}
                self.assertIn("abandoned", statuses)
                c2_api = next(c for c in cycles if c["id"] == c2.id)
                self.assertEqual(
                    c2_api["category_outcomes"]["ai_models"]["status"],
                    "not_implemented",
                )


if __name__ == "__main__":
    import unittest

    unittest.main()
