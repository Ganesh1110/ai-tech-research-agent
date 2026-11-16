"""Comprehensive unit tests for the GitHub-First Open-Source Technology Intelligence Agent:
1. Multi-strategy 14-category GitHub discovery definitions
2. Intelligent Repository Analysis for reference projects (llama.cpp, odysseus, transformer-explainer)
3. 10-Point Recommendation Formatter & Markdown Rendering
4. Duplicate Detection & Meaningful Change Tracking (star surges & release updates)
5. 6-Factor Intelligent Scoring & Tier Classifications
"""

from __future__ import annotations

import unittest
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

import tests  # noqa: F401
from app.autonomous.discovery_manager import DiscoveryManager
from app.autonomous.recommendation import RecommendationEngine
from app.collectors.github import (
    GITHUB_CATEGORIES,
    TOPICS,
    analyze_github_repository,
    fetch_github_releases,
    fetch_github_repositories,
    fetch_github_trending,
)
from app.database.db import SessionLocal, create_tables
from app.database.models import DiscoveredItem


class TestGitHubFirstAgent(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        create_tables()

    def setUp(self):
        create_tables()
        with SessionLocal() as db:
            db.query(DiscoveredItem).delete()
            db.commit()

    def test_all_14_categories_defined(self):
        """Ensure all 14 target categories from Section 1 are configured."""
        required_categories = [
            "ai_llm_apps",
            "agentic_ai_systems",
            "deep_agents",
            "mcp_ecosystem",
            "ai_automation",
            "local_llm_inference",
            "rag_knowledge_graphs",
            "ai_coding_devtools",
            "ai_memory_orchestration",
            "voice_ai",
            "computer_use_browser",
            "mobile_react_native",
            "innovative_apps",
            "emerging_experimental",
        ]
        for cat in required_categories:
            self.assertIn(cat, GITHUB_CATEGORIES, f"Missing category: {cat}")
            self.assertIn(cat, TOPICS, f"Missing category in TOPICS: {cat}")
            self.assertTrue(len(GITHUB_CATEGORIES[cat]["query"]) > 5)

    def test_intelligent_analysis_reference_projects(self):
        """Test intelligent repository analysis against the 3 reference projects."""
        # 1. ggml-org/llama.cpp
        llama_repo = {
            "full_name": "ggml-org/llama.cpp",
            "description": "Port of Facebook's LLaMA model in C/C++ with 4-bit quantization and SIMD support.",
            "language": "C++",
            "stargazers_count": 72000,
            "forks_count": 10500,
            "topics": ["llm", "inference", "quantization", "gguf", "c-plus-plus"],
            "created_at": "2023-03-10T00:00:00Z",
        }
        res_llama = analyze_github_repository(llama_repo)
        self.assertEqual(res_llama["full_name"], "ggml-org/llama.cpp")
        self.assertIn("C++", res_llama["tech_stack"])
        self.assertIn("quantization", res_llama["problem_solved"].lower())
        self.assertTrue(len(res_llama["standout_features"]) >= 1)

        # 2. odysseus-dev/odysseus
        odysseus_repo = {
            "full_name": "odysseus-dev/odysseus",
            "description": "Autonomous multi-agent coordinator for complex planning and tool execution.",
            "language": "Python",
            "stargazers_count": 850,
            "forks_count": 90,
            "topics": ["ai-agent", "multi-agent", "autonomous-agent", "dag"],
            "created_at": "2025-01-15T00:00:00Z",
        }
        res_odysseus = analyze_github_repository(odysseus_repo)
        self.assertEqual(res_odysseus["full_name"], "odysseus-dev/odysseus")
        self.assertIn("Python", res_odysseus["tech_stack"])
        self.assertIn("agent", res_odysseus["problem_solved"].lower())

        # 3. poloclub/transformer-explainer
        explainer_repo = {
            "full_name": "poloclub/transformer-explainer",
            "description": "Interactive visual explainer for transformer architectures and self-attention.",
            "language": "JavaScript",
            "stargazers_count": 14000,
            "forks_count": 1200,
            "topics": ["transformer", "visualization", "interactive", "explainer", "webgl"],
            "created_at": "2024-05-01T00:00:00Z",
        }
        res_explainer = analyze_github_repository(explainer_repo)
        self.assertEqual(res_explainer["full_name"], "poloclub/transformer-explainer")
        self.assertIn("interactive", res_explainer["standout_features"][0].lower() + " " + res_explainer["architecture"].lower())

    def test_ten_point_recommendation_format(self):
        """Test the 10-point recommendation format has all required fields."""
        item_dict = {
            "title": "sample-org/agent-runtime",
            "url": "https://github.com/sample-org/agent-runtime",
            "description": "High performance agent execution engine with Model Context Protocol support.",
            "overall_score": 93.5,
            "metadata": {
                "stars": 1200,
                "language": "Python",
                "analysis": {
                    "full_name": "sample-org/agent-runtime",
                    "what_it_does": "High performance agent execution engine.",
                    "why_explore": "Novel zero-dependency MCP runner.",
                    "standout_features": ["MCP protocol native", "Fast async DAG"],
                    "tech_stack": ["Python", "FastAPI"],
                    "architecture": "Client-Server MCP Architecture",
                    "comparison": "5x faster execution than legacy single-prompt agents.",
                    "practical_applications": ["Embed in local AI agent workspace."],
                },
            },
        }

        rec = RecommendationEngine.format_10_point_recommendation(item_dict)
        self.assertEqual(rec["repository_name"], "sample-org/agent-runtime")
        self.assertEqual(rec["github_link"], "https://github.com/sample-org/agent-runtime")
        self.assertEqual(rec["short_explanation"], "High performance agent execution engine.")
        self.assertEqual(rec["why_interesting"], "Novel zero-dependency MCP runner.")
        self.assertEqual(len(rec["standout_features"]), 2)
        self.assertIn("Python", rec["tech_stack_and_architecture"])
        self.assertIn("5x faster", rec["comparison_with_similar"])
        self.assertEqual(len(rec["potential_practical_applications"]), 1)
        self.assertIn("architecture", rec["why_should_explore"].lower())
        self.assertEqual(rec["overall_score"], 93.5)
        self.assertIn("Exceptional", rec["recommendation_priority"])

        # Test Markdown formatting
        md = RecommendationEngine.format_recommendation_markdown(item_dict)
        self.assertIn("### [sample-org/agent-runtime]", md)
        self.assertIn("- **1. What it does:**", md)
        self.assertIn("- **8. Overall Intelligence Score:**", md)
        self.assertIn("- **9. Recommendation Priority:**", md)

    def test_duplicate_detection_and_meaningful_change_tracking(self):
        """Test repository tracking detects star surges and new releases."""
        dm = DiscoveryManager()
        ext_id = "https://github.com/test-org/smart-mcp"
        source = "github"

        item_initial = {
            "external_id": ext_id,
            "source": source,
            "title": "test-org/smart-mcp",
            "description": "Smart MCP server",
            "url": ext_id,
            "metadata": {
                "stars": 100,
                "latest_release": "v1.0.0",
                "analysis": {"architecture": "MCP Server"},
            },
        }

        # Step 1: Initial discovery
        self.assertFalse(dm.is_duplicate(ext_id, source, item_data=item_initial))
        scores = dm.score_item(item_initial)
        stored = dm.store_discovered_item(cycle_id=1, category="mcp_ecosystem", item_data=item_initial, scores=scores)
        self.assertIsNotNone(stored)
        self.assertEqual(stored.metadata_json["stars"], 100)

        # Step 2: Second check without significant changes -> duplicate=True, no change log
        self.assertTrue(dm.is_duplicate(ext_id, source, item_data=item_initial))
        with SessionLocal() as db:
            fresh = db.get(DiscoveredItem, stored.id)
            self.assertEqual(len(fresh.metadata_json.get("change_log", [])), 0)

        # Step 3: Significant change -> star jump from 100 to 220 (+120%) and release v2.0.0
        item_updated = {
            "external_id": ext_id,
            "source": source,
            "title": "test-org/smart-mcp",
            "description": "Smart MCP server v2 with agent capabilities",
            "url": ext_id,
            "metadata": {
                "stars": 220,
                "latest_release": "v2.0.0",
                "tag_name": "v2.0.0",
                "analysis": {"architecture": "MCP Server"},
            },
        }

        is_dup = dm.is_duplicate(ext_id, source, item_data=item_updated)
        self.assertTrue(is_dup)  # duplicate prevents duplicate row insertion
        with SessionLocal() as db:
            fresh = db.get(DiscoveredItem, stored.id)
            self.assertIsNotNone(fresh.last_changed_at)
            logs = fresh.metadata_json.get("change_log", [])
            self.assertEqual(len(logs), 1)
            self.assertIn("Star surge", logs[0]["changes"][0])
            self.assertIn("Major release", logs[0]["changes"][1])
            self.assertEqual(fresh.metadata_json["stars"], 220)
            self.assertEqual(fresh.metadata_json["latest_release"], "v2.0.0")

    def test_scoring_tiers_match_specification(self):
        """Ensure scoring thresholds match Section 5:

        90-100: Exceptional / Must Explore
        75-89: Highly Interesting
        60-74: Worth Exploring
        40-59: Monitor
        Below 40: Low Priority
        """
        engine = RecommendationEngine()
        self.assertEqual(engine.classify(95.0), RecommendationEngine.LEVEL_EXCEPTIONAL)
        self.assertEqual(engine.classify(90.0), RecommendationEngine.LEVEL_EXCEPTIONAL)
        self.assertEqual(engine.classify(85.0), RecommendationEngine.LEVEL_HIGHLY_INTERESTING)
        self.assertEqual(engine.classify(75.0), RecommendationEngine.LEVEL_HIGHLY_INTERESTING)
        self.assertEqual(engine.classify(70.0), RecommendationEngine.LEVEL_WORTH_EXPLORING)
        self.assertEqual(engine.classify(60.0), RecommendationEngine.LEVEL_WORTH_EXPLORING)
        self.assertEqual(engine.classify(55.0), RecommendationEngine.LEVEL_MONITOR)
        self.assertEqual(engine.classify(40.0), RecommendationEngine.LEVEL_MONITOR)
        self.assertEqual(engine.classify(35.0), RecommendationEngine.LEVEL_LOW_PRIORITY)
        self.assertEqual(engine.classify(0.0), RecommendationEngine.LEVEL_LOW_PRIORITY)


if __name__ == "__main__":
    unittest.main()
