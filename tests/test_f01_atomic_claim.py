"""F01 tests: atomic job claim via UPDATE...RETURNING (and SKIP LOCKED on Postgres)."""

import os
import tempfile
import threading
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine, event
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import sessionmaker

import tests  # noqa: F401
from app.autonomous.job_queue import JobQueue
from app.database.models import AgentJob, Base


class TestF01AtomicClaim(unittest.TestCase):
    """Ensure concurrent claim_next never double-claims or crashes under contention."""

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

    def test_postgres_claim_statement_uses_skip_locked_and_returning(self):
        """F01: Postgres dialect must compile single-statement UPDATE...SKIP LOCKED...RETURNING."""
        jq = JobQueue()
        self.assertTrue(
            hasattr(jq, "_build_claim_statement"),
            "JobQueue._build_claim_statement must exist to construct atomic UPDATE...RETURNING SQL",
        )
        stmt = jq._build_claim_statement(dialect_name="postgresql", worker_type="github_collector")
        compiled = str(stmt.compile(dialect=postgresql.dialect()))
        self.assertIn("UPDATE agent_jobs", compiled)
        self.assertIn("FOR UPDATE SKIP LOCKED", compiled)
        self.assertIn("RETURNING", compiled)

    def test_concurrent_sqlite_claim_has_no_duplicates_or_lock_errors(self):
        """F01: 8 threads racing to claim 20 jobs must claim each job exactly once with 0 errors."""
        with patch("app.autonomous.job_queue.SessionLocal", self.Session), \
             patch("app.autonomous.job_queue.engine", self.engine):
            jq = JobQueue()
            enqueued_ids = [
                jq.enqueue("collect_category", "github_collector", {"i": i})
                for i in range(20)
            ]

            barrier = threading.Barrier(8)
            claimed_ids = []
            errors = []
            lock = threading.Lock()

            def worker():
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
                        claimed_ids.append(job["id"])

            threads = [threading.Thread(target=worker) for _ in range(8)]
            for t in threads:
                t.start()
            for t in threads:
                t.join(timeout=15)

            self.assertEqual(errors, [], f"Concurrent claim errors: {errors}")
            self.assertEqual(len(claimed_ids), 20)
            self.assertEqual(sorted(claimed_ids), sorted(enqueued_ids))


if __name__ == "__main__":
    unittest.main()
