"""F04 tests: finalize DiscoveryCycle from job outcomes across all terminal transitions."""

import os
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import tests  # noqa: F401
from app.database.models import AgentJob, Base, DiscoveryCycle


class TestF04CycleFinalization(unittest.TestCase):
    """Ensure DiscoveryCycle finalizes on complete, terminal fail, stale recovery, and skipped categories."""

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

    def test_direct_complete_and_terminal_fail_finalize_cycle(self):
        """Calling JobQueue.complete/fail directly must finalize DiscoveryCycle metrics & status."""
        from app.autonomous.coordinator import DiscoveryCoordinator
        from app.autonomous.job_queue import JobQueue

        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine), \
             patch("app.autonomous.coordinator.SessionLocal", self.Session):
            jq = JobQueue()
            coord = DiscoveryCoordinator(jq)
            cycle = coord.start_cycle()
            cycle_id = cycle.id

            j1 = jq.enqueue("collect_category", "github_collector", {"cycle_id": cycle_id, "category": "github"})
            j2 = jq.enqueue("collect_category", "arxiv_collector", {"cycle_id": cycle_id, "category": "arxiv"})

            c1 = jq.claim_next(worker_type="github_collector")
            self.assertEqual(c1["id"], j1)
            jq.complete(
                j1,
                result={"collected": 7, "new": 4, "deduped": 3, "high_potential": 1},
                claimed_by=c1["claimed_by"],
            )

            # Cycle must remain running while j2 is still pending
            with self.Session() as db:
                mid = db.get(DiscoveryCycle, cycle_id)
                self.assertEqual(mid.status, "running")
                self.assertIsNone(mid.finished_at)

            c2 = jq.claim_next(worker_type="arxiv_collector")
            self.assertEqual(c2["id"], j2)
            jq.fail(j2, "network down", retry=False, claimed_by=c2["claimed_by"])

            with self.Session() as db:
                done = db.get(DiscoveryCycle, cycle_id)
                self.assertEqual(done.status, "failed")
                self.assertIsNotNone(done.finished_at)
                self.assertIsNotNone(done.duration_seconds)
                self.assertEqual(done.items_collected, 7)
                self.assertEqual(done.items_new, 4)
                self.assertEqual(done.items_deduped, 3)
                self.assertEqual(done.high_potential_count, 1)
                self.assertEqual(done.failed_collectors, ["arxiv_collector"])

    def test_stale_recovery_exhausting_retries_finalizes_cycle(self):
        """recover_stale_jobs marking the last cycle job failed must finalize the cycle."""
        from app.autonomous.coordinator import DiscoveryCoordinator
        from app.autonomous.job_queue import JobQueue

        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine), \
             patch("app.autonomous.coordinator.SessionLocal", self.Session):
            jq = JobQueue()
            coord = DiscoveryCoordinator(jq)
            cycle = coord.start_cycle()
            cycle_id = cycle.id

            job_id = jq.enqueue(
                "collect_category",
                "github_collector",
                {"cycle_id": cycle_id, "category": "github"},
                max_retries=0,
            )
            jq.claim_next()
            with self.Session() as db:
                row = db.get(AgentJob, job_id)
                row.lease_expires_at = datetime.now(timezone.utc) - timedelta(seconds=30)
                db.commit()

            recovered = jq.recover_stale_jobs()
            self.assertEqual(recovered, 1)

            with self.Session() as db:
                done = db.get(DiscoveryCycle, cycle_id)
                self.assertEqual(done.status, "failed")
                self.assertIsNotNone(done.finished_at)
                self.assertEqual(done.failed_collectors, ["github_collector"])

    def test_circuit_breaker_skipped_categories_still_finalize_cycle(self):
        """Cycle with fewer than 9 jobs (due to paused circuit breakers) still finalizes when all finish."""
        from app.autonomous.coordinator import DISCOVERY_CATEGORIES, DiscoveryCoordinator
        from app.autonomous.job_queue import JobQueue

        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine), \
             patch("app.autonomous.coordinator.SessionLocal", self.Session), \
             patch(
                 "app.services.circuit_breaker.CIRCUIT_BREAKER.can_execute",
                 side_effect=lambda key: key not in ("discovery:github", "discovery:research_papers"),
             ):
            jq = JobQueue()
            coord = DiscoveryCoordinator(jq)
            cycle = coord.start_cycle()
            cycle_id = cycle.id
            enqueued = coord.enqueue_collection_jobs(cycle_id)
            self.assertEqual(enqueued, len(DISCOVERY_CATEGORIES) - 2)

            while True:
                job = jq.claim_next()
                if not job:
                    break
                jq.complete(
                    job["id"],
                    result={"collected": 2, "new": 1, "deduped": 1, "high_potential": 0},
                    claimed_by=job["claimed_by"],
                )

            with self.Session() as db:
                done = db.get(DiscoveryCycle, cycle_id)
                self.assertEqual(done.status, "completed")
                self.assertIsNotNone(done.finished_at)
                self.assertEqual(done.items_collected, enqueued * 2)
                self.assertEqual(done.failed_collectors, [])

    def test_all_categories_paused_finalizes_empty_cycle(self):
        """If circuit breakers skip every category, cycle finalizes cleanly instead of staying running."""
        from app.autonomous.coordinator import DiscoveryCoordinator
        from app.autonomous.job_queue import JobQueue

        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine), \
             patch("app.autonomous.coordinator.SessionLocal", self.Session), \
             patch("app.services.circuit_breaker.CIRCUIT_BREAKER.can_execute", return_value=False):
            jq = JobQueue()
            coord = DiscoveryCoordinator(jq)
            cycle = coord.start_cycle()
            cycle_id = cycle.id
            enqueued = coord.enqueue_collection_jobs(cycle_id)
            self.assertEqual(enqueued, 0)

            with self.Session() as db:
                done = db.get(DiscoveryCycle, cycle_id)
                self.assertEqual(done.status, "completed")
                self.assertIsNotNone(done.finished_at)
                self.assertEqual(done.items_collected, 0)


if __name__ == "__main__":
    unittest.main()
