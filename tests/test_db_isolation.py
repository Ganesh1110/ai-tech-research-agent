"""Test isolation guard: fail immediately if any engine or SessionLocal points at research.db."""

import os
import unittest

import tests  # noqa: F401


class TestDatabaseIsolation(unittest.TestCase):
    """Ensure the test suite never configures or binds an engine to production research.db."""

    def test_no_engine_or_session_points_at_research_db(self):
        import app.api.routes as routes_mod
        import app.autonomous.coordinator as coord_mod
        import app.autonomous.job_queue as jq_mod
        import app.database.db as db_mod
        import app.services.feedback_learning as fl_mod
        from app.config import settings

        env_url = os.environ.get("DATABASE_URL", "")
        self.assertTrue(env_url, "DATABASE_URL must be set to a temporary test DB before app imports")
        self.assertNotIn("research.db", env_url)
        self.assertNotIn("research.db", settings.DATABASE_URL)
        self.assertNotIn("research.db", str(db_mod.engine.url))
        self.assertNotIn("research.db", str(jq_mod.engine.url))

        for name, mod in (
            ("db", db_mod),
            ("job_queue", jq_mod),
            ("coordinator", coord_mod),
            ("feedback_learning", fl_mod),
            ("routes", routes_mod),
        ):
            session_factory = getattr(mod, "SessionLocal", None)
            self.assertIsNotNone(session_factory, f"{name}.SessionLocal missing")
            bind = session_factory.kw.get("bind")
            if bind is not None:
                self.assertNotIn(
                    "research.db",
                    str(bind.url),
                    f"{name}.SessionLocal points at research.db: {bind.url}",
                )


if __name__ == "__main__":
    unittest.main()
