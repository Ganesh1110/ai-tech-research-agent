"""Global test suite bootstrap: force isolated temporary SQLite DB before any app import."""

import atexit
import os
import tempfile
import unittest

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Create a suite-wide temporary SQLite database BEFORE importing any app module.
_SUITE_DB_FILE = tempfile.NamedTemporaryFile(prefix="atra-test-suite-", suffix=".db", delete=False)
SUITE_DB_PATH = _SUITE_DB_FILE.name
_SUITE_DB_FILE.close()
SUITE_DATABASE_URL = f"sqlite:///{SUITE_DB_PATH}"

os.environ["DATABASE_URL"] = SUITE_DATABASE_URL
os.environ["ENVIRONMENT"] = "test"
os.environ["API_KEY"] = ""


def _cleanup_suite_db() -> None:
    for suffix in ("", "-wal", "-shm"):
        path = SUITE_DB_PATH + suffix
        if os.path.exists(path):
            try:
                os.unlink(path)
            except OSError:
                pass


atexit.register(_cleanup_suite_db)

# Now it is safe to import settings and initialize the test database schema once.
from app.config import settings  # noqa: E402

settings.DATABASE_URL = SUITE_DATABASE_URL
settings.ENVIRONMENT = "test"
settings.API_KEY = ""

import app.database.db as _db_mod  # noqa: E402

_db_mod.create_tables()


class IsolatedDBTestCase(unittest.TestCase):
    """Shared base class giving each test method its own isolated temp SQLite database."""

    def setUp(self):
        from app.database.models import Base

        tmp = tempfile.NamedTemporaryFile(prefix="atra-case-", suffix=".db", delete=False)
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
        for suffix in ("", "-wal", "-shm"):
            path = self.db_path + suffix
            if os.path.exists(path):
                try:
                    os.unlink(path)
                except OSError:
                    pass
