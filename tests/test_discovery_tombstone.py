"""Tests for discovery deletion tombstones preventing re-discovery."""

import unittest
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.api.routes import _delete_discoveries_by_ids
from app.autonomous.discovery_manager import DiscoveryManager
from app.database.models import Base, DeletedDiscovery, DiscoveredItem


class TestDiscoveryTombstone(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(self.engine)
        self.Session = sessionmaker(bind=self.engine)

    def tearDown(self):
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def test_deleted_discovery_is_tombstoned_and_not_rediscovered(self):
        mgr = DiscoveryManager()
        item_data = {
            "external_id": "owner/repo-123",
            "source": "github",
            "title": "Repo 123",
            "description": "Test repo",
            "url": "https://github.com/owner/repo-123",
            "metadata": {"stars": 100},
        }
        scores = {
            "relevance": 80.0,
            "novelty": 75.0,
            "technical_usefulness": 85.0,
            "maturity": 70.0,
            "application_value": 80.0,
            "overall": 78.0,
        }

        with patch("app.autonomous.discovery_manager.SessionLocal", self.Session):
            stored = mgr.store_discovered_item(
                cycle_id=1,
                category="developer_tools",
                item_data=item_data,
                scores=scores,
            )
            self.assertIsNotNone(stored)
            stored_id = stored.id

            with self.Session() as db:
                deleted_count = _delete_discoveries_by_ids(db, [stored_id])
                db.commit()
                self.assertEqual(deleted_count, 1)
                self.assertIsNone(db.get(DiscoveredItem, stored_id))
                tombstone = db.query(DeletedDiscovery).filter_by(
                    external_id="owner/repo-123",
                    source="github",
                ).first()
                self.assertIsNotNone(tombstone)

            # Subsequent scan checks is_duplicate -> should return True (skip)
            self.assertTrue(mgr.is_duplicate("owner/repo-123", "github", item_data))
            # Direct store_discovered_item should also refuse to re-add
            self.assertIsNone(
                mgr.store_discovered_item(
                    cycle_id=2,
                    category="developer_tools",
                    item_data=item_data,
                    scores=scores,
                )
            )
            with self.Session() as db:
                self.assertEqual(db.query(DiscoveredItem).count(), 0)


if __name__ == "__main__":
    unittest.main()
