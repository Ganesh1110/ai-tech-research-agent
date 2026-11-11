"""F05 safety gate tests: JOB_MAX_AGE_SECONDS claim expiry, cleanup CLI, backlog gate, and scheduler idempotency."""

import io
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker


class TestF05BacklogSafety(unittest.TestCase):
    """Ensure stale backlogs cannot drain through live collectors and cleanup/idempotency work."""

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
        self.engine.dispose()
        if os.path.exists(self.db_path):
            os.unlink(self.db_path)

    def test_claim_next_skips_and_expires_pending_jobs_older_than_max_age(self):
        """claim_next must expire pending jobs older than JOB_MAX_AGE_SECONDS and only claim fresh ones."""
        from app.autonomous.job_queue import JOB_STATUS_EXPIRED, JOB_STATUS_RUNNING, JobQueue
        from app.config import settings
        from app.database.models import AgentJob

        self.assertEqual(settings.JOB_MAX_AGE_SECONDS, 3600)

        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine):
            jq = JobQueue()
            old_id = jq.enqueue("collect_category", "github_collector", {"category": "github"})
            fresh_id = jq.enqueue("collect_category", "arxiv_collector", {"category": "research_papers"})

            with self.Session() as db:
                old_row = db.get(AgentJob, old_id)
                old_row.created_at = datetime.now(timezone.utc) - timedelta(seconds=7200)
                db.commit()

            claimed = jq.claim_next()
            self.assertIsNotNone(claimed)
            self.assertEqual(claimed["id"], fresh_id)
            self.assertEqual(claimed["status"], JOB_STATUS_RUNNING)

            old_after = jq.get_job(old_id)
            self.assertEqual(old_after["status"], JOB_STATUS_EXPIRED)
            self.assertIsNotNone(old_after["finished_at"])

            # Only stale jobs left -> expires them and returns None
            second_old = jq.enqueue("collect_category", "mcp_collector", {"category": "mcp_skills"})
            with self.Session() as db:
                row = db.get(AgentJob, second_old)
                row.created_at = datetime.now(timezone.utc) - timedelta(seconds=4000)
                db.commit()

            self.assertIsNone(jq.claim_next())
            self.assertEqual(jq.get_job(second_old)["status"], JOB_STATUS_EXPIRED)

    def test_scheduler_idempotency_skips_existing_pending_or_running_worker_types(self):
        """DiscoveryCoordinator must not enqueue duplicate jobs for active pending/running worker_types."""
        from app.autonomous.coordinator import DISCOVERY_CATEGORIES, DiscoveryCoordinator
        from app.autonomous.job_queue import JobQueue

        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine), \
             patch("app.autonomous.coordinator.SessionLocal", self.Session), \
             patch("app.services.circuit_breaker.CIRCUIT_BREAKER.can_execute", return_value=True):
            jq = JobQueue()
            coord = DiscoveryCoordinator(jq)

            # Existing pending + running jobs for two categories
            jq.enqueue("collect_category", "github_collector", {"category": "github"})
            jq.enqueue("collect_category", "mcp_collector", {"category": "mcp_skills"})
            jq.claim_next(worker_type="mcp_collector")

            cycle = coord.start_cycle()
            enqueued = coord.enqueue_collection_jobs(cycle.id)
            self.assertEqual(enqueued, len(DISCOVERY_CATEGORIES) - 2)

            # Second pass while all 9 worker types are active -> enqueues 0
            cycle2 = coord.start_cycle()
            enqueued2 = coord.enqueue_collection_jobs(cycle2.id)
            self.assertEqual(enqueued2, 0)

    def test_cleanup_dry_run_default_and_apply_marks_expired_and_abandoned(self):
        """Dry run prints counts without mutating DB; apply expires old pending jobs & abandons orphan cycles."""
        from app.autonomous.job_queue import (
            JOB_STATUS_EXPIRED,
            JOB_STATUS_PENDING,
            JobQueue,
            run_autonomous_cleanup,
        )
        from app.database.models import AgentJob, DiscoveryCycle

        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine):
            jq = JobQueue()
            old_job_id = jq.enqueue("collect_category", "github_collector", {"category": "github"})
            fresh_job_id = jq.enqueue("collect_category", "arxiv_collector", {"category": "research_papers"})

            with self.Session() as db:
                db.get(AgentJob, old_job_id).created_at = datetime.now(timezone.utc) - timedelta(hours=3)
                old_cycle = DiscoveryCycle(
                    started_at=datetime.now(timezone.utc) - timedelta(hours=3),
                    status="running",
                )
                fresh_cycle = DiscoveryCycle(
                    started_at=datetime.now(timezone.utc) - timedelta(seconds=30),
                    status="running",
                )
                db.add_all([old_cycle, fresh_cycle])
                db.commit()
                old_cycle_id = old_cycle.id
                fresh_cycle_id = fresh_cycle.id

            # Dry run (default): must NOT modify anything
            dry_summary = run_autonomous_cleanup(apply=False)
            self.assertFalse(dry_summary["applied"])
            self.assertEqual(dry_summary["before"]["stale_pending_jobs"], 1)
            self.assertEqual(dry_summary["before"]["orphan_running_cycles"], 1)
            self.assertEqual(jq.get_job(old_job_id)["status"], JOB_STATUS_PENDING)
            with self.Session() as db:
                self.assertEqual(db.get(DiscoveryCycle, old_cycle_id).status, "running")
                self.assertIsNone(db.get(DiscoveryCycle, old_cycle_id).finished_at)

            # Apply: marks stale pending expired and orphan cycle abandoned with finished_at
            applied_summary = run_autonomous_cleanup(apply=True)
            self.assertTrue(applied_summary["applied"])
            self.assertEqual(applied_summary["expired_jobs"], 1)
            self.assertEqual(applied_summary["abandoned_cycles"], 1)
            self.assertEqual(applied_summary["after"]["stale_pending_jobs"], 0)
            self.assertEqual(applied_summary["after"]["orphan_running_cycles"], 0)
            self.assertEqual(jq.get_job(old_job_id)["status"], JOB_STATUS_EXPIRED)
            self.assertEqual(jq.get_job(fresh_job_id)["status"], JOB_STATUS_PENDING)
            with self.Session() as db:
                old_c = db.get(DiscoveryCycle, old_cycle_id)
                fresh_c = db.get(DiscoveryCycle, fresh_cycle_id)
                self.assertEqual(old_c.status, "abandoned")
                self.assertIsNotNone(old_c.finished_at)
                self.assertEqual(fresh_c.status, "running")

    def test_worker_manager_blocks_startup_when_stale_backlog_present_until_cleaned(self):
        """WorkerManager must refuse to start on a DB with stale backlog instead of auto-cleaning or draining."""
        from app.autonomous.job_queue import JOB_STATUS_PENDING, JobQueue, run_autonomous_cleanup
        from app.autonomous.worker import WorkerManager
        from app.database.models import AgentJob

        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine):
            jq = JobQueue()
            stale_id = jq.enqueue("collect_category", "github_collector", {"category": "github"})
            with self.Session() as db:
                db.get(AgentJob, stale_id).created_at = datetime.now(timezone.utc) - timedelta(hours=2)
                db.commit()

            mgr = WorkerManager(lock_key=self.db_url, poll_seconds=0.05)
            try:
                started = mgr.start()
                self.assertFalse(started)
                self.assertFalse(mgr.is_running())
                status = mgr.get_status()
                self.assertIn("--autonomous-cleanup --apply", status.get("blocked_reason") or "")
                # Must NOT auto-mutate DB
                self.assertEqual(jq.get_job(stale_id)["status"], JOB_STATUS_PENDING)
            finally:
                mgr.stop()

            # Once cleaned up explicitly, WorkerManager starts cleanly
            run_autonomous_cleanup(apply=True)
            mgr2 = WorkerManager(lock_key=self.db_url, poll_seconds=0.05)
            try:
                self.assertTrue(mgr2.start())
                self.assertTrue(mgr2.is_running())
                self.assertIsNone(mgr2.get_status().get("blocked_reason"))
            finally:
                mgr2.stop()

    def test_cli_autonomous_cleanup_flag(self):
        """python -m app.main --autonomous-cleanup supports dry-run default and --apply."""
        from app import main as main_module
        from app.autonomous.job_queue import JOB_STATUS_EXPIRED, JOB_STATUS_PENDING, JobQueue
        from app.database.models import AgentJob

        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine), \
             patch("app.main.create_tables"):
            jq = JobQueue()
            stale_id = jq.enqueue("collect_category", "github_collector", {"category": "github"})
            with self.Session() as db:
                db.get(AgentJob, stale_id).created_at = datetime.now(timezone.utc) - timedelta(hours=2)
                db.commit()

            buf = io.StringIO()
            with patch.object(sys, "argv", ["app.main", "--autonomous-cleanup"]), redirect_stdout(buf):
                main_module.main()
            out = buf.getvalue()
            self.assertIn("DRY RUN", out.upper())
            self.assertEqual(jq.get_job(stale_id)["status"], JOB_STATUS_PENDING)

            buf2 = io.StringIO()
            with patch.object(sys, "argv", ["app.main", "--autonomous-cleanup", "--apply"]), redirect_stdout(buf2):
                main_module.main()
            out2 = buf2.getvalue()
            self.assertIn("APPLIED", out2.upper())
            self.assertEqual(jq.get_job(stale_id)["status"], JOB_STATUS_EXPIRED)


if __name__ == "__main__":
    unittest.main()
