"""Tests for the 7 Discovery Intelligence enhancements."""

import unittest
from datetime import datetime, timezone

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database.models import (
    Base,
    DiscoveredItem,
    DiscoveryScore,
    FounderProfile,
    IdeaVaultItem,
    SkillAssessment,
)
from app.services.discovery_intelligence import (
    compare_discoveries,
    enrich_discovery_items,
    extract_install_snippet,
    get_topic_clusters,
    save_discovery_to_idea_vault,
    semantic_search_discoveries,
)


class TestDiscoveryIntelligence(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(self.engine)
        self.Session = sessionmaker(bind=self.engine)

        with self.Session() as db:
            db.add(FounderProfile(title="Network & AI Builder", target_domains=["networking", "ai_agents"]))
            db.add(SkillAssessment(category="backend", skill_name="Python", proficiency_level=90))
            db.add(SkillAssessment(category="frontend", skill_name="React", proficiency_level=85))
            db.add(
                IdeaVaultItem(
                    title="NetPulse Network Topology",
                    problem_statement="Need SNMPv3 and topology graph visualization",
                    proposed_solution="Use Python SNMP collector and React Flow",
                    tags=["Networking", "SNMP", "React"],
                    status="draft",
                )
            )
            now = datetime.now(timezone.utc)
            item1 = DiscoveredItem(
                external_id="owner/pysnmp-collector",
                source="github",
                title="owner/pysnmp-collector",
                description="Async Python SNMPv3 and LLDP network topology collector",
                url="https://github.com/owner/pysnmp-collector",
                category="developer_tools",
                overall_score=91.0,
                last_changed_at=now,
                metadata_json={"language": "Python", "stars": 1200, "change_log": [{"changes": ["Star surge"]}]},
            )
            item2 = DiscoveredItem(
                external_id="owner/mcp-server-hub",
                source="github",
                title="owner/mcp-server-hub",
                description="Model Context Protocol server registry for autonomous agents",
                url="https://github.com/owner/mcp-server-hub",
                category="mcp_skills",
                overall_score=84.0,
                metadata_json={"language": "TypeScript", "stars": 450},
            )
            db.add_all([item1, item2])
            db.flush()
            db.add_all([
                DiscoveryScore(discovered_item_id=item1.id, relevance_score=92, novelty_score=88, technical_usefulness_score=94, maturity_score=85, application_value_score=90, overall_score=91),
                DiscoveryScore(discovered_item_id=item2.id, relevance_score=84, novelty_score=86, technical_usefulness_score=82, maturity_score=78, application_value_score=85, overall_score=84),
            ])
            db.commit()
            self.item1_id = item1.id
            self.item2_id = item2.id

    def tearDown(self):
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def test_install_snippet_and_personalized_fit(self):
        snippet = extract_install_snippet(
            url="https://github.com/owner/pysnmp-collector",
            source="github",
            category="developer_tools",
            metadata={"language": "Python"},
        )
        self.assertIsNotNone(snippet)
        self.assertIn("pip install", snippet["command"])

        with self.Session() as db:
            items = [{
                "id": self.item1_id,
                "title": "owner/pysnmp-collector",
                "description": "Async Python SNMPv3 and LLDP network topology collector",
                "url": "https://github.com/owner/pysnmp-collector",
                "source": "github",
                "category": "developer_tools",
                "metadata": {"language": "Python", "change_log": [{"changes": ["Star surge"]}]},
            }]
            enriched = enrich_discovery_items(db, items)
            self.assertTrue(enriched[0]["has_momentum"])
            self.assertGreater(enriched[0]["fit_match"]["fit_score"], 0)
            self.assertEqual(enriched[0]["fit_match"]["matched_ideas"][0]["title"], "NetPulse Network Topology")

    def test_compare_clusters_semantic_and_idea_vault(self):
        with self.Session() as db:
            cmp_res = compare_discoveries(db, [self.item1_id, self.item2_id])
            self.assertEqual(cmp_res["count"], 2)
            self.assertEqual(cmp_res["recommended_id"], self.item1_id)

            clusters = get_topic_clusters(db)
            self.assertGreaterEqual(len(clusters), 1)

            sem = semantic_search_discoveries(db, "network snmp collector")
            self.assertGreaterEqual(len(sem), 1)
            self.assertEqual(sem[0]["id"], self.item1_id)

            idea, created = save_discovery_to_idea_vault(db, self.item2_id)
            self.assertTrue(created)
            self.assertIn("mcp-server-hub", idea.title)


if __name__ == "__main__":
    unittest.main()
