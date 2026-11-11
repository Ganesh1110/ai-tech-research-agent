"""F02 tests: lease/heartbeat ownership, conditional stale recovery, and collector error retries."""

import os
import tempfile
import time
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import tests  # noqa: F401
from app.autonomous.job_queue import (
    JOB_STATUS_COMPLETED,
    JOB_STATUS_FAILED,
    JOB_STATUS_PENDING,
    JOB_STATUS_RUNNING,
    JobQueue,
)
from app.autonomous.worker import JobWorker
from app.database.models import AgentJob, Base


class TestF02LeaseRecovery(unittest.TestCase):
    """Ensure F02 lease/heartbeat, stale fencing, and retry/fail semantics hold."""

    def setUp(self):
        tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        self.db_path = tmp.name
        tmp.close()
        self.engine = create_engine(
            f"sqlite:///{self.db_path}",
            connect_args={"check_same_thread": False},
        )
        Base.metadata.create_all(bind=self.engine)
        self.Session = sessionmaker(bind=self.engine, autoflush=False, expire_on_commit=False)

    def tearDown(self):
        self.engine.dispose()
        if os.path.exists(self.db_path):
            os.unlink(self.db_path)

    def test_claim_sets_lease_and_heartbeat_renews_for_owner_only(self):
        """Claim sets claimed_by/lease_expires_at/heartbeat_at; heartbeat validates owner."""
        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine):
            jq = JobQueue()
            job_id = jq.enqueue("collect_category", "github_collector", {"category": "github"})
            claimed = jq.claim_next(claimed_by="worker-a", lease_seconds=60)
            self.assertIsNotNone(claimed)
            self.assertEqual(claimed["claimed_by"], "worker-a")
            self.assertIsNotNone(claimed["lease_expires_at"])
            self.assertIsNotNone(claimed["heartbeat_at"])

            # Wrong owner must be rejected
            self.assertFalse(jq.heartbeat(job_id, claimed_by="worker-b", lease_seconds=120))
            # Correct owner renews lease
            self.assertTrue(jq.heartbeat(job_id, claimed_by="worker-a", lease_seconds=300))
            updated = jq.get_job(job_id)
            self.assertGreater(
                datetime.fromisoformat(updated["lease_expires_at"]),
                datetime.fromisoformat(claimed["lease_expires_at"]),
            )

    def test_expired_lease_recovered_and_stale_owner_cannot_overwrite(self):
        """Expired lease is recovered; evicted owner calling complete/fail is fenced out."""
        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine):
            jq = JobQueue()
            job_id = jq.enqueue("collect_category", "github_collector", {"category": "github"})
            first = jq.claim_next(claimed_by="worker-a", lease_seconds=30)
            self.assertIsNotNone(first)

            # Force lease expiration in DB
            with self.Session() as db:
                row = db.get(AgentJob, job_id)
                row.lease_expires_at = datetime.now(timezone.utc) - timedelta(seconds=10)
                db.commit()

            recovered = jq.recover_stale_jobs()
            self.assertEqual(recovered, 1)
            requeued = jq.get_job(job_id)
            self.assertEqual(requeued["status"], JOB_STATUS_PENDING)
            self.assertEqual(requeued["retry_count"], 1)
            self.assertIsNone(requeued["claimed_by"])

            # New worker claims the recovered job
            second = jq.claim_next(claimed_by="worker-b", lease_seconds=60)
            self.assertIsNotNone(second)
            self.assertEqual(second["claimed_by"], "worker-b")

            # Stale owner worker-a attempts to complete/fail -> fenced out
            self.assertFalse(
                jq.complete(
                    job_id,
                    result={"count": 99},
                    expected_started_at=first["started_at"],
                    claimed_by="worker-a",
                )
            )
            self.assertFalse(
                jq.fail(
                    job_id,
                    "late error",
                    expected_started_at=first["started_at"],
                    claimed_by="worker-a",
                )
            )
            still_running = jq.get_job(job_id)
            self.assertEqual(still_running["status"], JOB_STATUS_RUNNING)
            self.assertEqual(still_running["claimed_by"], "worker-b")

            # Current owner succeeds
            self.assertTrue(
                jq.complete(
                    job_id,
                    result={"count": 5},
                    expected_started_at=second["started_at"],
                    claimed_by="worker-b",
                )
            )
            done = jq.get_job(job_id)
            self.assertEqual(done["status"], JOB_STATUS_COMPLETED)
            self.assertEqual(done["result"], {"count": 5})

    def test_worker_heartbeat_keeps_long_job_alive_and_recovers_expired_when_idle(self):
        """Worker heartbeats during slow handler and runs stale recovery even without pending jobs."""
        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine):
            jq = JobQueue()
            job_id = jq.enqueue("collect_category", "github_collector", {"category": "github"})

            worker = JobWorker(job_queue=jq, lease_seconds=1, heartbeat_interval=0.05)

            heartbeats_seen = []

            def slow_handler(payload):
                time.sleep(0.18)
                snap = jq.get_job(job_id)
                heartbeats_seen.append(snap["heartbeat_at"])
                time.sleep(0.15)
                return {"collected": 3}

            worker._worker_handlers["github_collector"] = slow_handler
            processed = worker.process_next()
            self.assertTrue(processed)
            job = jq.get_job(job_id)
            self.assertEqual(job["status"], JOB_STATUS_COMPLETED)
            self.assertTrue(heartbeats_seen and heartbeats_seen[0] is not None)

            # Now simulate another worker crashing on a job while queue has no pending work
            crash_id = jq.enqueue("collect_category", "github_collector", {"category": "github"})
            jq.claim_next(claimed_by="dead-worker", lease_seconds=5)
            with self.Session() as db:
                row = db.get(AgentJob, crash_id)
                row.lease_expires_at = datetime.now(timezone.utc) - timedelta(seconds=5)
                db.commit()

            # Reset throttle so process_next runs stale recovery immediately
            worker._last_stale_recovery = 0.0
            worker._worker_handlers["github_collector"] = lambda p: {"collected": 1}
            # First process_next recovers stale job -> pending -> claims and runs it
            self.assertTrue(worker.process_next())
            self.assertEqual(jq.get_job(crash_id)["status"], JOB_STATUS_COMPLETED)

    def test_collector_exception_retries_then_fails_permanently(self):
        """Collector exceptions must transition through retry 1..3 then permanent failed."""
        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine):
            jq = JobQueue()
            job_id = jq.enqueue("collect_category", "github_collector", {"category": "github"}, max_retries=3)
            worker = JobWorker(job_queue=jq)

            with patch("app.autonomous.worker.fetch_github_repositories", side_effect=ConnectionError("upstream timeout")), \
                 patch("app.autonomous.job_queue.compute_retry_backoff_seconds", return_value=0.0):
                # Attempt 1 -> retry 1
                self.assertTrue(worker.process_next())
                self.assertEqual(jq.get_job(job_id)["status"], JOB_STATUS_PENDING)
                self.assertEqual(jq.get_job(job_id)["retry_count"], 1)

                # Attempt 2 -> retry 2
                self.assertTrue(worker.process_next())
                self.assertEqual(jq.get_job(job_id)["status"], JOB_STATUS_PENDING)
                self.assertEqual(jq.get_job(job_id)["retry_count"], 2)

                # Attempt 3 -> retry 3
                self.assertTrue(worker.process_next())
                self.assertEqual(jq.get_job(job_id)["status"], JOB_STATUS_PENDING)
                self.assertEqual(jq.get_job(job_id)["retry_count"], 3)

                # Attempt 4 (retry_count == max_retries) -> failed permanently
                self.assertTrue(worker.process_next())
                final = jq.get_job(job_id)
                self.assertEqual(final["status"], JOB_STATUS_FAILED)
                self.assertIn("upstream timeout", final["error"])


if __name__ == "__main__":
    unittest.main()
