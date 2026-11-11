"""Tests ensuring scheduler never enqueues when worker is blocked, disabled, or stopped."""

from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from fastapi.testclient import TestClient

from tests import IsolatedDBTestCase

from app.api import routes
from app.api.server import create_app
from app.autonomous.job_queue import JobQueue
from app.autonomous.scheduler import AutonomousScheduler
from app.config import settings
from app.database.models import AgentJob, DiscoveryCycle, SystemConfig


class TestSchedulerWorkerGate(IsolatedDBTestCase):
    """Verify scheduler cannot enqueue jobs unless a healthy worker is active."""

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

    def test_scheduler_cycle_skips_enqueue_when_worker_not_running(self):
        """_run_discovery_cycle must not create cycles or jobs if can_enqueue_fn is False."""
        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine), \
             patch("app.autonomous.coordinator.SessionLocal", self.Session):
            jq = JobQueue()
            scheduler = AutonomousScheduler(job_queue=jq, can_enqueue_fn=lambda: False)
            scheduler._run_discovery_cycle()

            with self.Session() as db:
                self.assertEqual(db.query(DiscoveryCycle).count(), 0)
                self.assertEqual(db.query(AgentJob).count(), 0)

    def test_scheduler_cycle_skips_enqueue_when_stale_backlog_exists(self):
        """_run_discovery_cycle must not enqueue when DB has stale pending backlog."""
        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine), \
             patch("app.autonomous.coordinator.SessionLocal", self.Session):
            jq = JobQueue()
            stale_id = jq.enqueue("collect_category", "github_collector", {"category": "github"})
            with self.Session() as db:
                db.get(AgentJob, stale_id).created_at = datetime.now(timezone.utc) - timedelta(hours=2)
                db.commit()

            scheduler = AutonomousScheduler(job_queue=jq, can_enqueue_fn=lambda: True)
            scheduler._run_discovery_cycle()

            with self.Session() as db:
                self.assertEqual(db.query(DiscoveryCycle).count(), 0)
                self.assertEqual(db.query(AgentJob).count(), 1)

    def test_api_start_returns_error_when_worker_blocked_by_backlog_and_does_not_start_scheduler(self):
        """POST /api/autonomous/start must return 409 and keep scheduler stopped when backlog blocks worker."""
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
            stale_id = jq.enqueue("collect_category", "github_collector", {"category": "github"})
            with self.Session() as db:
                db.get(AgentJob, stale_id).created_at = datetime.now(timezone.utc) - timedelta(hours=2)
                db.commit()

            app = create_app()
            with TestClient(app) as client:
                resp = client.post("/api/autonomous/start")
                self.assertEqual(resp.status_code, 409)
                self.assertIn("--autonomous-cleanup --apply", resp.json()["detail"])

                status = client.get("/api/autonomous/status").json()
                self.assertFalse(status["running"])
                self.assertFalse(status["worker"]["running"])
                self.assertEqual(status["worker"]["state"], "blocked")
                self.assertIn("--autonomous-cleanup --apply", status["worker"]["blocked_reason"])

    def test_api_start_returns_error_when_worker_disabled_and_resume_stays_stopped(self):
        """When WORKER_ENABLED=false, /start returns 409 and lifespan resume does not start scheduler."""
        routes._scheduler = None
        routes._worker_manager = None

        with self.Session() as db:
            db.add(
                SystemConfig(
                    config_key="autonomous_scheduler_running",
                    config_value="true",
                    config_type="string",
                    description="Persisted active flag",
                    is_active=True,
                )
            )
            db.commit()

        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine), \
             patch("app.autonomous.coordinator.SessionLocal", self.Session), \
             patch("app.database.db.SessionLocal", self.Session), \
             patch("app.database.db.engine", self.engine), \
             patch("app.api.routes.SessionLocal", self.Session), \
             patch.object(settings, "DATABASE_URL", self.db_url), \
             patch.object(settings, "WORKER_ENABLED", False):
            app = create_app()
            with TestClient(app) as client:
                status = client.get("/api/autonomous/status").json()
                self.assertFalse(status["running"])
                self.assertEqual(status["worker"]["state"], "disabled")

                resp = client.post("/api/autonomous/start")
                self.assertEqual(resp.status_code, 409)
                self.assertIn("WORKER_ENABLED", resp.json()["detail"])
                self.assertFalse(client.get("/api/autonomous/status").json()["running"])


if __name__ == "__main__":
    import unittest

    unittest.main()
