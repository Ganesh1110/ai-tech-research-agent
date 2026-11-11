"""Retry backoff tests: next_attempt_at with exponential backoff and jitter prevents immediate retry bursts."""

import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from tests import IsolatedDBTestCase

from app.autonomous.job_queue import JOB_STATUS_PENDING, JOB_STATUS_RUNNING, JobQueue
from app.autonomous.worker import JobWorker
from app.database.models import AgentJob


class TestRetryBackoff(IsolatedDBTestCase):
    """Ensure failed jobs wait until next_attempt_at with exponential backoff and jitter."""

    def test_compute_retry_backoff_is_exponential_with_jitter_and_cap(self):
        """Backoff grows exponentially per attempt, varies with jitter, and respects max cap."""
        from app.autonomous.job_queue import compute_retry_backoff_seconds

        with patch("random.uniform", side_effect=lambda lo, hi: (lo + hi) / 2):
            d1 = compute_retry_backoff_seconds(1, base_seconds=5.0, max_seconds=30.0)
            d2 = compute_retry_backoff_seconds(2, base_seconds=5.0, max_seconds=30.0)
            d3 = compute_retry_backoff_seconds(3, base_seconds=5.0, max_seconds=30.0)
            d4 = compute_retry_backoff_seconds(4, base_seconds=5.0, max_seconds=30.0)

        self.assertGreater(d2, d1)
        self.assertGreater(d3, d2)
        self.assertLessEqual(d4, 30.0)

        # Jitter produces values strictly between 0.5*base and 1.0*base
        samples = [compute_retry_backoff_seconds(1, base_seconds=10.0, max_seconds=60.0) for _ in range(10)]
        for s in samples:
            self.assertGreaterEqual(s, 5.0)
            self.assertLessEqual(s, 10.0)

    def test_failing_job_respects_next_attempt_at_and_worker_does_not_hit_three_times_immediately(self):
        """A failing collector must be retried with next_attempt_at delay, not 3 immediate hits."""
        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine):
            jq = JobQueue()
            job_id = jq.enqueue("collect_category", "github_collector", {"category": "github"}, max_retries=3)
            worker = JobWorker(job_queue=jq)

            calls = 0

            def failing_collector():
                nonlocal calls
                calls += 1
                raise ConnectionError("rate limited 429")

            with patch("app.autonomous.worker.fetch_github_repositories", side_effect=failing_collector):
                ran = worker.run_forever(max_jobs=5)

            # Worker only executes once because retry 1 sets next_attempt_at in the future
            self.assertEqual(ran, 1)
            self.assertEqual(calls, 1)

            job = jq.get_job(job_id)
            self.assertEqual(job["status"], JOB_STATUS_PENDING)
            self.assertEqual(job["retry_count"], 1)
            self.assertIsNotNone(job["next_attempt_at"])
            next_at = datetime.fromisoformat(job["next_attempt_at"])
            if next_at.tzinfo is None:
                next_at = next_at.replace(tzinfo=timezone.utc)
            self.assertGreater(next_at, datetime.now(timezone.utc))

            # Immediate claim_next must return None while next_attempt_at is in the future
            self.assertIsNone(jq.claim_next())

            # Once next_attempt_at elapses, claim_next claims the job and clears next_attempt_at
            with self.Session() as db:
                row = db.get(AgentJob, job_id)
                row.next_attempt_at = datetime.now(timezone.utc) - timedelta(seconds=1)
                db.commit()

            claimed = jq.claim_next()
            self.assertIsNotNone(claimed)
            self.assertEqual(claimed["id"], job_id)
            self.assertEqual(claimed["status"], JOB_STATUS_RUNNING)
            self.assertIsNone(claimed["next_attempt_at"])


if __name__ == "__main__":
    unittest.main()
