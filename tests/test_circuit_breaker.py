"""Unit and integration tests for the Circuit Breaker & Daily Backoff engine:
1. Zero-yield strike counting (1 -> 2 -> 3 strikes)
2. Daily cooldown trip on 3 strikes (paused until tomorrow)
3. can_execute rejection during cooldown
4. Auto-expiration and reset when the next day arrives
5. Strike reset when >=1 new item is found
6. Failure/exception recording
7. Coordinator job skipping for paused categories
8. Problem Radar integration
9. Circuit breaker REST endpoints
"""

from __future__ import annotations

import os
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.config import settings

# Temporary isolated database
_test_db_file = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_test_db_path = _test_db_file.name
_test_db_file.close()

os.environ["DATABASE_URL"] = f"sqlite:///{_test_db_path}"
os.environ["ENVIRONMENT"] = "test"
settings.DATABASE_URL = f"sqlite:///{_test_db_path}"
settings.ENVIRONMENT = "test"

import app.database.db as db_module

db_module.engine = create_engine(
    settings.DATABASE_URL,
    connect_args={"check_same_thread": False},
)
db_module.SessionLocal = sessionmaker(
    bind=db_module.engine,
    autoflush=False,
    expire_on_commit=False,
)

from app.api.server import app
from app.autonomous.coordinator import DiscoveryCoordinator
from app.autonomous.job_queue import JobQueue
from app.database.db import create_tables
from app.database.models import SourceCircuitBreaker
from app.services.circuit_breaker import CircuitBreakerService


class TestCircuitBreaker(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        create_tables()

    def setUp(self):
        db_module.engine = create_engine(
            settings.DATABASE_URL,
            connect_args={"check_same_thread": False},
        )
        db_module.SessionLocal = sessionmaker(
            bind=db_module.engine,
            autoflush=False,
            expire_on_commit=False,
        )
        create_tables()
        self.cb = CircuitBreakerService()
        self.cb.reset()

    @classmethod
    def tearDownClass(cls):
        if os.path.exists(_test_db_path):
            try:
                os.remove(_test_db_path)
            except OSError:
                pass

    def test_three_strikes_trips_circuit_breaker(self):
        """Test that 3 consecutive zero-yield runs trip the breaker for the day."""
        source = "test:scrapers:reddit"
        now = datetime(2026, 11, 9, 10, 0, 0, tzinfo=timezone.utc)

        # Initially, source can run
        self.assertTrue(self.cb.can_execute(source, now=now))

        # Strike 1: 0 new items
        r1 = self.cb.record_result(source, new_items=0, max_strikes=3, now=now)
        self.assertEqual(r1["consecutive_zero_count"], 1)
        self.assertFalse(r1["is_paused"])
        self.assertTrue(self.cb.can_execute(source, now=now))

        # Strike 2: 0 new items
        r2 = self.cb.record_result(source, new_items=0, max_strikes=3, now=now)
        self.assertEqual(r2["consecutive_zero_count"], 2)
        self.assertFalse(r2["is_paused"])
        self.assertTrue(self.cb.can_execute(source, now=now))

        # Strike 3: 0 new items -> TRIPPED!
        r3 = self.cb.record_result(source, new_items=0, max_strikes=3, now=now)
        self.assertEqual(r3["consecutive_zero_count"], 3)
        self.assertTrue(r3["is_paused"])
        self.assertIsNotNone(r3["paused_until"])

        # Subsequent check on same day must be rejected (can_execute = False)
        same_day_later = datetime(2026, 11, 9, 16, 30, 0, tzinfo=timezone.utc)
        self.assertFalse(self.cb.can_execute(source, now=same_day_later))

    def test_next_day_resumes_automatically(self):
        """Test that when tomorrow arrives, breaker automatically resets and resumes."""
        source = "test:scrapers:hackernews"
        day1 = datetime(2026, 11, 9, 12, 0, 0, tzinfo=timezone.utc)

        # Trip breaker on Day 1
        for _ in range(3):
            self.cb.record_result(source, new_items=0, max_strikes=3, now=day1)

        self.assertFalse(self.cb.can_execute(source, now=day1))

        # Day 2 morning (next day at 08:00 AM UTC)
        day2 = datetime(2026, 11, 10, 8, 0, 0, tzinfo=timezone.utc)
        can_run_day2 = self.cb.can_execute(source, now=day2)
        self.assertTrue(can_run_day2, "Should resume on next day")

        status = self.cb.get_status(source)[0]
        self.assertEqual(status["consecutive_zero_count"], 0)
        self.assertFalse(status["is_paused"])

    def test_finding_items_resets_strikes(self):
        """Test that finding >=1 new items resets strikes to 0."""
        source = "test:scrapers:github"
        now = datetime(2026, 11, 9, 14, 0, 0, tzinfo=timezone.utc)

        # 2 strikes
        self.cb.record_result(source, new_items=0, max_strikes=3, now=now)
        self.cb.record_result(source, new_items=0, max_strikes=3, now=now)
        st = self.cb.get_status(source)[0]
        self.assertEqual(st["consecutive_zero_count"], 2)

        # Successful 3rd run: found 4 new items!
        res = self.cb.record_result(source, new_items=4, max_strikes=3, now=now)
        self.assertEqual(res["consecutive_zero_count"], 0)
        self.assertFalse(res["is_paused"])

    def test_failure_records_as_strike(self):
        """Test that unexpected collector errors count towards strikes."""
        source = "test:failing_collector"
        now = datetime(2026, 11, 9, 15, 0, 0, tzinfo=timezone.utc)

        for _ in range(3):
            self.cb.record_failure(source, "Connection refused / rate limit 429", max_strikes=3, now=now)

        self.assertFalse(self.cb.can_execute(source, now=now))
        st = self.cb.get_status(source)[0]
        self.assertTrue(st["is_paused"])
        self.assertIn("Connection refused", st["pause_reason"])

    def test_coordinator_skips_paused_category(self):
        """Test that DiscoveryCoordinator skips enqueuing jobs for paused categories."""
        jq = JobQueue()
        coordinator = DiscoveryCoordinator(jq)
        cycle = coordinator.start_cycle()

        now = datetime(2026, 11, 9, 10, 0, 0, tzinfo=timezone.utc)

        # Trip breaker for discovery:github
        for _ in range(3):
            self.cb.record_result("discovery:github", new_items=0, max_strikes=3, now=now)

        enqueued_count = coordinator.enqueue_collection_jobs(cycle.id)
        # Total categories is 9. With github paused, 8 should be enqueued.
        self.assertEqual(enqueued_count, 8)

        # Verify no github_collector job was enqueued for this cycle
        jobs = jq.list_jobs()
        worker_types = [j["worker_type"] for j in jobs]
        self.assertNotIn("github_collector", worker_types)

    def test_circuit_breaker_api_endpoints(self):
        """Test GET and POST reset endpoints for circuit breakers."""
        source = "api:test_source"
        now = datetime.now(timezone.utc)
        for _ in range(3):
            self.cb.record_result(source, new_items=0, max_strikes=3, now=now)

        client = TestClient(app)

        # GET /api/autonomous/circuit-breakers
        res = client.get("/api/autonomous/circuit-breakers")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertGreaterEqual(data["paused_count"], 1)

        # POST /api/autonomous/circuit-breakers/reset
        reset_res = client.post(f"/api/autonomous/circuit-breakers/reset?source_key={source}")
        self.assertEqual(reset_res.status_code, 200)
        self.assertTrue(reset_res.json()["success"])

        # Check it is unpaused
        self.assertTrue(self.cb.can_execute(source, now=now))


if __name__ == "__main__":
    unittest.main()
