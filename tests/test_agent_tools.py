"""Unit tests for the expanded Agent Tool Registry:
1. WebTools.fetch_webpage - HTML text extraction, boilerplate stripping, truncation
2. GitHubTools.inspect_github_repo - repo metadata, issue counts, README retrieval
3. ArxivTools.search_arxiv - arXiv search query parsing and preprint extraction
4. CustomerPainTools.find_customer_pain_points - DB query of global complaints and scores
5. MathTools.calculate_formula - Safe deterministic AST formula evaluator
6. ToolRegistry - Registration and descriptions of all 13 tools
"""

from __future__ import annotations

import base64
import os
import tempfile
import unittest
from unittest.mock import MagicMock, patch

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

from app.agent.tools import (
    ArxivTools,
    CustomerPainTools,
    DatabaseTools,
    GitHubTools,
    MathTools,
    SearchTools,
    TextExtractParser,
    ToolRegistry,
    WebTools,
    safe_eval_math,
)
from app.database.db import create_tables
from app.database.models import GlobalProblem, ResearchItem


class TestAgentTools(unittest.TestCase):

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

    @classmethod
    def tearDownClass(cls):
        if os.path.exists(_test_db_path):
            try:
                os.remove(_test_db_path)
            except OSError:
                pass

    def test_text_extract_parser(self):
        """Test HTMLParser strips scripts/styles/nav and extracts structured paragraphs."""
        html_doc = """
        <!DOCTYPE html>
        <html>
        <head>
            <title>Agent Framework Docs</title>
            <style>body { font-size: 16px; }</style>
            <script>console.log("analytics tracking");</script>
        </head>
        <body>
            <header><nav><a href="/">Home</a></nav></header>
            <main>
                <h1>Autonomous Agents Overview</h1>
                <p>Agents use LLMs to perform <b>iterative reasoning</b> and action selection.</p>
                <div>
                    <h2>Core Capabilities</h2>
                    <ul>
                        <li>Goal decomposition</li>
                        <li>Dynamic tool calling</li>
                    </ul>
                </div>
            </main>
            <footer>Copyright 2026</footer>
        </body>
        </html>
        """
        parser = TextExtractParser()
        parser.feed(html_doc)
        text = parser.get_text()

        self.assertEqual(parser.title, "Agent Framework Docs")
        self.assertNotIn("analytics tracking", text)
        self.assertNotIn("Copyright 2026", text)
        self.assertIn("Autonomous Agents Overview", text)
        self.assertIn("Agents use LLMs to perform iterative reasoning and action selection.", text)
        self.assertIn("Core Capabilities", text)
        self.assertIn("Goal decomposition", text)
        self.assertIn("Dynamic tool calling", text)

    @patch("app.agent.tools.httpx.Client")
    def test_fetch_webpage_success(self, mock_client_cls):
        """Test fetch_webpage retrieves content, extracts title, and truncates if necessary."""
        mock_response = MagicMock()
        mock_response.url = "https://example.com/docs"
        mock_response.status_code = 200
        mock_response.text = "<html><head><title>Test Title</title></head><body><p>Clean paragraph content.</p></body></html>"

        mock_client = MagicMock()
        mock_client.__enter__.return_value = mock_client
        mock_client.get.return_value = mock_response
        mock_client_cls.return_value = mock_client

        res = WebTools.fetch_webpage("https://example.com/docs", max_chars=100)
        self.assertTrue(res.success)
        self.assertEqual(res.data["title"], "Test Title")
        self.assertEqual(res.data["content"], "Clean paragraph content.")
        self.assertEqual(res.data["status_code"], 200)

    def test_fetch_webpage_invalid_url(self):
        """Test fetch_webpage rejects non-HTTP URLs."""
        res = WebTools.fetch_webpage("ftp://invalid-server.org/file")
        self.assertFalse(res.success)
        self.assertIn("must begin with http", res.error.lower())

    @patch("app.agent.tools.httpx.Client")
    def test_inspect_github_repo_success(self, mock_client_cls):
        """Test inspecting a GitHub repository with metadata and raw README."""
        repo_data = {
            "full_name": "facebook/react-native",
            "description": "A framework for building native apps using React",
            "stargazers_count": 118000,
            "forks_count": 24000,
            "open_issues_count": 1200,
            "language": "JavaScript",
            "topics": ["react", "mobile", "ios", "android"],
            "license": {"name": "MIT License"},
            "html_url": "https://github.com/facebook/react-native",
        }
        readme_content = "# React Native\n\nBuild native mobile apps using JavaScript and React."

        mock_repo_resp = MagicMock()
        mock_repo_resp.status_code = 200
        mock_repo_resp.json.return_value = repo_data

        mock_readme_resp = MagicMock()
        mock_readme_resp.status_code = 200
        mock_readme_resp.text = readme_content

        mock_client = MagicMock()
        mock_client.__enter__.return_value = mock_client

        def get_side_effect(url, **kwargs):
            if "readme" in url:
                return mock_readme_resp
            return mock_repo_resp

        mock_client.get.side_effect = get_side_effect
        mock_client_cls.return_value = mock_client

        res = GitHubTools.inspect_github_repo("https://github.com/facebook/react-native")
        self.assertTrue(res.success)
        self.assertEqual(res.data["full_name"], "facebook/react-native")
        self.assertEqual(res.data["stars"], 118000)
        self.assertEqual(res.data["language"], "JavaScript")
        self.assertIn("React Native", res.data["readme"])

    def test_inspect_github_repo_invalid_name(self):
        """Test inspecting GitHub with invalid repository slug."""
        res = GitHubTools.inspect_github_repo("invalid-repo-slug")
        self.assertFalse(res.success)
        self.assertIn("Expected 'owner/repo'", res.error)

    @patch("app.agent.tools.httpx.Client")
    def test_search_arxiv(self, mock_client_cls):
        """Test search_arxiv queries and parses paper entries."""
        mock_xml = b"""<?xml version="1.0" encoding="UTF-8"?>
        <feed xmlns="http://www.w3.org/2005/Atom">
            <entry>
                <title>Graph of Thoughts: Solving Elaborate Problems with LLMs</title>
                <link href="http://arxiv.org/abs/2308.09687v2" rel="alternate" type="text/html"/>
                <summary>We introduce Graph of Thoughts (GoT)...</summary>
                <author><name>Maciej Besta</name></author>
                <published>2023-08-18T14:48:33Z</published>
            </entry>
        </feed>"""

        mock_response = MagicMock()
        mock_response.status_code = 200
        mock_response.content = mock_xml

        mock_client = MagicMock()
        mock_client.__enter__.return_value = mock_client
        mock_client.get.return_value = mock_response
        mock_client_cls.return_value = mock_client

        res = ArxivTools.search_arxiv("Graph of Thoughts", limit=2)
        self.assertTrue(res.success)
        self.assertEqual(len(res.data), 1)
        paper = res.data[0]
        self.assertEqual(paper["title"], "Graph of Thoughts: Solving Elaborate Problems with LLMs")
        self.assertEqual(paper["authors"], ["Maciej Besta"])
        self.assertIn("Graph of Thoughts", paper["abstract"])
        self.assertEqual(paper["url"], "http://arxiv.org/abs/2308.09687v2")

    def test_find_customer_pain_points_database(self):
        """Test querying GlobalProblem complaints from the database."""
        with db_module.SessionLocal() as db:
            p1 = GlobalProblem(
                title="Slow cold start times in serverless AI inference",
                description="Developers report 15-second latency spikes when booting PyTorch models in AWS Lambda.",
                category="Developer Tools",
                source="Reddit",
                source_url="https://reddit.com/r/aws/123",
                composite_pain_score=88.5,
                severity_score=9.0,
                frequency_score=8.5,
                sentiment_quotes=["Cold starts are killing our SLA"],
                suggested_tech_stack=["vLLM", "Rust", "Triton"],
            )
            p2 = GlobalProblem(
                title="High churn rate due to rigid billing subscription models",
                description="SaaS users cannot pause subscriptions or get prorated refunds.",
                category="FinTech",
                source="HackerNews",
                source_url="https://news.ycombinator.com/item?id=456",
                composite_pain_score=72.0,
                severity_score=7.0,
                frequency_score=7.4,
                sentiment_quotes=["I cancelled immediately"],
                suggested_tech_stack=["Stripe", "PostgreSQL"],
            )
            db.add_all([p1, p2])
            db.commit()

        # Query by keyword
        res = CustomerPainTools.find_customer_pain_points(keyword="serverless latency")
        self.assertTrue(res.success)
        self.assertGreaterEqual(len(res.data), 1)
        self.assertEqual(res.data[0]["title"], "Slow cold start times in serverless AI inference")
        self.assertEqual(res.data[0]["composite_pain_score"], 88.5)

        # Query with domain filter
        res_fintech = CustomerPainTools.find_customer_pain_points(keyword="subscription", domain="FinTech")
        self.assertTrue(res_fintech.success)
        self.assertEqual(len(res_fintech.data), 1)
        self.assertEqual(res_fintech.data[0]["category"], "FinTech")

    def test_math_tools_and_safe_eval(self):
        """Test deterministic math calculations and AST security guards."""
        # Standard arithmetic
        r1 = safe_eval_math("(1200 * 49 * 12) + (500 * 99 * 12)")
        self.assertEqual(r1, 1299600)

        # Built-in math functions
        r2 = safe_eval_math("round(sqrt(144) + log10(100), 2)")
        self.assertEqual(r2, 14.0)

        # Min, max, pi, e
        r3 = safe_eval_math("min(50, 10 * 3) + round(pi, 2)")
        self.assertEqual(r3, 33.14)

        # Test MathTools.calculate_formula wrapper
        tool_res = MathTools.calculate_formula("50000 / 12")
        self.assertTrue(tool_res.success)
        self.assertAlmostEqual(tool_res.data["result"], 4166.666666666667)

        # Test security guards against arbitrary code execution
        with self.assertRaises(ValueError):
            safe_eval_math("__import__('os').system('ls')")

        with self.assertRaises(ValueError):
            safe_eval_math("open('/etc/passwd').read()")

        with self.assertRaises(ValueError):
            safe_eval_math("2 ** 10001")  # exponent too large

    def test_tool_registry_registration_and_description(self):
        """Test all 13 tools are registered and documented in the ToolRegistry."""
        registry = ToolRegistry()
        tools = registry.list_tool_names()

        expected_tools = [
            "search_by_keyword",
            "search_by_category",
            "get_item_details",
            "list_categories",
            "top_by_score",
            "search_google",
            "search_bing",
            "search_web",
            "fetch_webpage",
            "inspect_github_repo",
            "search_arxiv",
            "find_customer_pain_points",
            "calculate_formula",
        ]

        for expected in expected_tools:
            self.assertIn(expected, tools, f"Missing tool in registry: {expected}")
            self.assertIsNotNone(registry.get_tool(expected))

        descriptions = registry.describe_tools()
        for expected in expected_tools:
            self.assertIn(f"- {expected}:", descriptions)


if __name__ == "__main__":
    unittest.main()
