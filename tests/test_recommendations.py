"""Unit tests for RecommendationEngine.get_recommendations outer join behavior."""

import os
import tempfile
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

import tests  # noqa: F401
from app.api.schemas import RecommendationItemResponse
from app.autonomous.recommendation import RecommendationEngine
from app.database.models import Base, DiscoveredItem, Recommendation


class TestRecommendationEngineJoin(unittest.TestCase):
    """Verify get_recommendations returns title/source and tolerates missing discoveries."""

    def setUp(self):
        tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        self.db_path = tmp.name
        tmp.close()
        self.engine = create_engine(f"sqlite:///{self.db_path}")
        Base.metadata.create_all(bind=self.engine)
        self.Session = sessionmaker(bind=self.engine)

    def tearDown(self):
        self.engine.dispose()
        if os.path.exists(self.db_path):
            os.unlink(self.db_path)

    def test_get_recommendations_joined_and_missing_item(self):
        with self.Session() as db:
            item = DiscoveredItem(
                external_id="ext-101",
                source="arxiv",
                title="Joined Research Paper Title",
                url="https://arxiv.org/abs/2601.00001",
                category="research_papers",
                overall_score=62.0,
                recommendation_level="keep_in_kb",
            )
            db.add(item)
            db.flush()

            rec_valid = Recommendation(
                discovered_item_id=item.id,
                recommendation_level="keep_in_kb",
                reason="Overall score: 62.0/100; Top factors: relevance=90.0",
                suggested_action="Keep in knowledge base — monitor for updates",
                confidence=0.62,
            )
            db.add(rec_valid)
            db.commit()

            # Insert a recommendation referencing a non-existent discovered_item_id
            # (simulates deleted/orphaned discovery row without FK enforcement).
            db.execute(text("PRAGMA foreign_keys=OFF"))
            db.add(
                Recommendation(
                    discovered_item_id=99999,
                    recommendation_level="high_priority",
                    reason="Overall score: 88.0/100",
                    suggested_action="High priority",
                    confidence=0.88,
                )
            )
            db.commit()

        with patch("app.autonomous.recommendation.SessionLocal", self.Session):
            engine = RecommendationEngine()

            joined = engine.get_recommendations(level="keep_in_kb", limit=10)
            self.assertEqual(len(joined), 1)
            self.assertEqual(joined[0]["title"], "Joined Research Paper Title")
            self.assertEqual(joined[0]["source"], "arxiv")
            validated_joined = RecommendationItemResponse(**joined[0])
            self.assertEqual(validated_joined.title, "Joined Research Paper Title")

            orphaned = engine.get_recommendations(level="high_priority", limit=10)
            self.assertEqual(len(orphaned), 1)
            self.assertEqual(orphaned[0]["discovered_item_id"], 99999)
            self.assertIsNone(orphaned[0]["title"])
            self.assertIsNone(orphaned[0]["source"])
            validated_orphan = RecommendationItemResponse(**orphaned[0])
            self.assertIsNone(validated_orphan.title)
            self.assertIsNone(validated_orphan.source)


if __name__ == "__main__":
    unittest.main()
