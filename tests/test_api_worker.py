"""Step 3 tests: in-process API worker loop, config defaults, lifespan startup/shutdown, and status."""

import os
import tempfile
import time
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker


class TestApiWorkerLoop(unittest.TestCase):
    """Verify API worker lifecycle, leader lock, config defaults, and status reporting."""

    def setUp(self):
        from app.database.models import Base

        tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        self.db_path = tmp.name
        tmp.close()
        self.db_url = f"sqlite:///{self.db_path}"
        self.engine = create_engine(
            self.db_url,
            connect_args={"check_same_thread": False},
        )
        Base.metadata.create_all(bind=self.engine)
        self.Session = sessionmaker(bind=self.engine, autoflush=False, expire_on_commit=False)

    def tearDown(self):
        try:
            from app.api import routes

            if getattr(routes, "_worker_manager", None) is not None:
                routes._worker_manager.stop()
                routes._worker_manager = None
            if getattr(routes, "_scheduler", None) is not None:
                routes._scheduler.stop()
                routes._scheduler = None
        except Exception:
            pass
        self.engine.dispose()
        if os.path.exists(self.db_path):
            os.unlink(self.db_path)

    def test_worker_config_defaults_for_sqlite(self):
        """WORKER_ENABLED defaults to True and WORKER_CONCURRENCY defaults to 1 for SQLite."""
        from app.config import settings

        self.assertTrue(hasattr(settings, "WORKER_ENABLED"))
        self.assertTrue(hasattr(settings, "WORKER_CONCURRENCY"))
        self.assertIs(settings.WORKER_ENABLED, True)
        if settings.DATABASE_URL.startswith("sqlite"):
            self.assertEqual(settings.WORKER_CONCURRENCY, 1)

    def test_start_processes_jobs_and_reports_worker_status(self):
        """POST /api/autonomous/start starts worker loop, drains jobs, and /status reports worker."""
        from app.api import routes
        from app.api.server import create_app
        from app.autonomous.job_queue import JOB_STATUS_COMPLETED, JobQueue
        from app.config import settings

        routes._scheduler = None
        routes._worker_manager = None

        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine), \
             patch("app.autonomous.coordinator.SessionLocal", self.Session), \
             patch("app.autonomous.discovery_manager.SessionLocal", self.Session), \
             patch("app.autonomous.recommendation.SessionLocal", self.Session), \
             patch("app.services.feedback_learning.SessionLocal", self.Session), \
             patch("app.database.db.SessionLocal", self.Session), \
             patch("app.database.db.engine", self.engine), \
             patch("app.api.routes.SessionLocal", self.Session), \
             patch("app.autonomous.scheduler.AutonomousScheduler._run_discovery_cycle"), \
             patch("app.autonomous.scheduler.AutonomousScheduler._run_weekly_briefing_cycle"), \
             patch("app.autonomous.worker.fetch_github_repositories", return_value=[]), \
             patch.object(settings, "DATABASE_URL", self.db_url), \
             patch.object(settings, "WORKER_POLL_SECONDS", 0.05):
            app = create_app()
            with TestClient(app) as client:
                start_resp = client.post("/api/autonomous/start")
                self.assertEqual(start_resp.status_code, 200)
                self.assertTrue(start_resp.json()["started"])

                jq = JobQueue()
                job_id = jq.enqueue("collect_category", "github_collector", {"category": "github"})

                deadline = time.monotonic() + 3.0
                done = None
                while time.monotonic() < deadline:
                    job = jq.get_job(job_id)
                    if job and job["status"] == JOB_STATUS_COMPLETED:
                        done = job
                        break
                    time.sleep(0.05)

                self.assertIsNotNone(done, "API worker loop did not complete enqueued job")

                status_resp = client.get("/api/autonomous/status")
                self.assertEqual(status_resp.status_code, 200)
                body = status_resp.json()
                self.assertIn("worker", body)
                worker_info = body["worker"]
                self.assertTrue(worker_info["running"])
                self.assertIn("idle", worker_info)
                self.assertIsNotNone(worker_info["last_job"])
                self.assertEqual(worker_info["last_job"]["id"], job_id)
                self.assertEqual(worker_info["last_job"]["status"], JOB_STATUS_COMPLETED)

                stop_resp = client.post("/api/autonomous/stop")
                self.assertEqual(stop_resp.status_code, 200)
                status_after = client.get("/api/autonomous/status").json()
                self.assertFalse(status_after["worker"]["running"])

    def test_lifespan_resumes_when_persisted_running_and_stops_on_shutdown(self):
        """App lifespan startup resumes scheduler + worker if persisted running, and stops on exit."""
        from app.api import routes
        from app.api.server import create_app
        from app.config import settings
        from app.database.models import SystemConfig

        routes._scheduler = None
        routes._worker_manager = None

        with self.Session() as db:
            db.add(
                SystemConfig(
                    config_key="autonomous_scheduler_running",
                    config_value="true",
                    config_type="string",
                    description="Test persisted autonomous state",
                    is_active=True,
                )
            )
            db.commit()

        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine), \
             patch("app.autonomous.coordinator.SessionLocal", self.Session), \
             patch("app.autonomous.discovery_manager.SessionLocal", self.Session), \
             patch("app.autonomous.recommendation.SessionLocal", self.Session), \
             patch("app.services.feedback_learning.SessionLocal", self.Session), \
             patch("app.database.db.SessionLocal", self.Session), \
             patch("app.database.db.engine", self.engine), \
             patch("app.api.routes.SessionLocal", self.Session), \
             patch("app.autonomous.scheduler.AutonomousScheduler._run_discovery_cycle"), \
             patch("app.autonomous.scheduler.AutonomousScheduler._run_weekly_briefing_cycle"), \
             patch.object(settings, "DATABASE_URL", self.db_url), \
             patch.object(settings, "WORKER_POLL_SECONDS", 0.05):
            app = create_app()
            with TestClient(app) as client:
                status = client.get("/api/autonomous/status").json()
                self.assertTrue(status["running"])
                self.assertTrue(status["worker"]["running"])
                manager = routes._worker_manager

            # Shutdown finished on TestClient context exit
            self.assertIsNotNone(manager)
            self.assertFalse(manager.is_running())

    def test_leader_lock_allows_only_one_active_worker_manager_per_db(self):
        """Second WorkerManager on the same DB must not acquire duplicate leader lock."""
        from app.autonomous.worker import WorkerManager

        m1 = WorkerManager(lock_key=self.db_url, poll_seconds=0.05)
        m2 = WorkerManager(lock_key=self.db_url, poll_seconds=0.05)
        try:
            self.assertTrue(m1.start())
            self.assertTrue(m1.is_running())
            self.assertFalse(m2.start())
            self.assertFalse(m2.is_running())
        finally:
            m1.stop()
            m2.stop()

        # After m1 releases the lock, m2 can become leader
        try:
            self.assertTrue(m2.start())
            self.assertTrue(m2.is_running())
        finally:
            m2.stop()


if __name__ == "__main__":
    unittest.main()
