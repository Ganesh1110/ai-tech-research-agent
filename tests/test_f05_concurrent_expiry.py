"""Concurrency tests for expire_old_pending_jobs + claim_next on SQLite (4 threads)."""

import threading
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from tests import IsolatedDBTestCase

from app.autonomous.job_queue import JOB_STATUS_EXPIRED, JobQueue
from app.database.models import AgentJob


class TestF05ConcurrentExpiry(IsolatedDBTestCase):
    """Verify expire_old_pending_jobs never deadlocks or starves under concurrent claims."""

    def test_four_threads_racing_claim_with_mixed_expired_and_fresh_jobs(self):
        """4 threads calling claim_next concurrently must expire old jobs and claim all fresh jobs with 0 errors."""
        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine):
            jq = JobQueue()
            expired_ids = [
                jq.enqueue("collect_category", "github_collector", {"i": i})
                for i in range(12)
            ]
            fresh_ids = [
                jq.enqueue("collect_category", "github_collector", {"i": i + 100})
                for i in range(16)
            ]

            with self.Session() as db:
                old_ts = datetime.now(timezone.utc) - timedelta(hours=2)
                for jid in expired_ids:
                    db.get(AgentJob, jid).created_at = old_ts
                db.commit()

            barrier = threading.Barrier(4)
            claimed = []
            errors = []
            lock = threading.Lock()

            def _worker():
                barrier.wait()
                while True:
                    try:
                        job = jq.claim_next()
                    except Exception as exc:  # noqa: BLE001
                        with lock:
                            errors.append(repr(exc))
                        return
                    if not job:
                        return
                    with lock:
                        claimed.append(job["id"])

            threads = [threading.Thread(target=_worker) for _ in range(4)]
            for t in threads:
                t.start()
            for t in threads:
                t.join(timeout=15)

            for t in threads:
                self.assertFalse(t.is_alive(), "Worker thread deadlocked during concurrent claim/expiry")

            self.assertEqual(errors, [], f"Concurrent claim/expiry raised errors: {errors}")
            self.assertEqual(sorted(claimed), sorted(fresh_ids))
            for jid in expired_ids:
                self.assertEqual(jq.get_job(jid)["status"], JOB_STATUS_EXPIRED)


if __name__ == "__main__":
    import unittest

    unittest.main()
