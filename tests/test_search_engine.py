"""Unit tests for SearchEngineService, SearchTools, and Web Search endpoints."""

import unittest
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

import tests  # noqa: F401
from app.agent.tools import TOOL_REGISTRY, SearchTools
from app.api.server import app
from app.services.search_engine import SearchEngineService


class TestSearchEngineService(unittest.TestCase):

    def setUp(self):
        self.service = SearchEngineService()

    def test_search_cache(self):
        self.service.cache.set("test_key", [{"title": "Cached Result", "url": "https://example.com"}])
        cached = self.service.cache.get("test_key")
        self.assertIsNotNone(cached)
        self.assertEqual(len(cached), 1)
        self.assertEqual(cached[0]["title"], "Cached Result")

    @patch.object(SearchEngineService, "search_google")
    @patch.object(SearchEngineService, "search_bing")
    def test_search_web_combines_and_deduplicates(self, mock_bing, mock_google):
        mock_google.return_value = [
            {"title": "Google Result 1", "url": "https://langgraph.com", "source": "Google Search"},
            {"title": "Shared Result", "url": "https://shared.com", "source": "Google Search"},
        ]
        mock_bing.return_value = [
            {"title": "Shared Result Duplicate", "url": "https://shared.com/", "source": "Bing Search"},
            {"title": "Bing Result 2", "url": "https://autogen.com", "source": "Bing Search"},
        ]

        results = self.service.search_web("ai agents", engines=["google", "bing"], limit=5)

        self.assertEqual(len(results), 3)  # Shared URL deduplicated
        urls = [r["url"].rstrip("/") for r in results]
        self.assertIn("https://langgraph.com", urls)
        self.assertIn("https://shared.com", urls)
        self.assertIn("https://autogen.com", urls)

    def test_tools_registered_in_tool_registry(self):
        tool_names = TOOL_REGISTRY.list_tool_names()
        self.assertIn("search_google", tool_names)
        self.assertIn("search_bing", tool_names)
        self.assertIn("search_web", tool_names)

        descriptions = TOOL_REGISTRY.describe_tools()
        self.assertIn("search_google", descriptions)
        self.assertIn("search_bing", descriptions)
        self.assertIn("search_web", descriptions)

    @patch("app.services.search_engine.SEARCH_ENGINE_SERVICE.search_google")
    def test_search_tools_google(self, mock_google):
        mock_google.return_value = [
            {"title": "Test Title", "url": "https://google.com/test", "source": "Google Search"}
        ]
        res = SearchTools.search_google("fastapi", limit=2)
        self.assertTrue(res.success)
        self.assertEqual(len(res.data), 1)
        self.assertEqual(res.data[0]["title"], "Test Title")

    @patch("app.services.search_engine.SEARCH_ENGINE_SERVICE.search_bing")
    def test_search_tools_bing(self, mock_bing):
        mock_bing.return_value = [
            {"title": "Bing Title", "url": "https://bing.com/test", "source": "Bing Search"}
        ]
        res = SearchTools.search_bing("fastapi", limit=2)
        self.assertTrue(res.success)
        self.assertEqual(len(res.data), 1)
        self.assertEqual(res.data[0]["title"], "Bing Title")


class TestSearchApiRoutes(unittest.TestCase):

    def setUp(self):
        self.client = TestClient(app)

    @patch("app.services.search_engine.SEARCH_ENGINE_SERVICE.search_web")
    def test_direct_search_web_endpoint(self, mock_search_web):
        mock_search_web.return_value = [
            {"title": "API Search Result", "url": "https://example.com/api", "source": "Google Search"}
        ]
        resp = self.client.get("/api/search/web?query=fastapi&engine=all&limit=2")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["query"], "fastapi")
        self.assertEqual(data["count"], 1)
        self.assertEqual(data["results"][0]["title"], "API Search Result")

    @patch("app.agent.agent.AutonomousAgent.run")
    def test_agent_run_endpoint_accepts_web_search_params(self, mock_agent_run):
        mock_result = MagicMock()
        mock_result.objective = "Test objective"
        mock_result.status.value = "completed"
        mock_result.total_steps = 1
        mock_result.sources = [{"title": "Live Google Result", "url": "https://google.com/res"}]
        mock_result.final_answer = "Analysis with live Google and Bing search."
        mock_result.completed_at = "2026-11-09T10:00:00"
        mock_agent_run.return_value = mock_result

        payload = {
            "objective": "Test objective",
            "enable_web_search": True,
            "search_engine": "all",
        }
        resp = self.client.post("/api/agent/run", json=payload)
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["sources"], 1)
        self.assertIn("Google", data["final_answer"])
        self.assertEqual(len(data.get("source_items", [])), 1)

    @patch("app.agent.tools.WebTools.fetch_webpage")
    def test_fetch_web_source_endpoint(self, mock_fetch):
        from app.agent.schemas import ToolResult

        mock_fetch.return_value = ToolResult(
            tool="fetch_webpage",
            success=True,
            data={
                "url": "https://example.com/article",
                "title": "Sample Tech Article",
                "content": "Extracted readable content here.",
                "length": 32,
                "status_code": 200,
            },
        )
        resp = self.client.get("/api/search/fetch?url=https://example.com/article")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertTrue(data["success"])
        self.assertEqual(data["title"], "Sample Tech Article")
        self.assertIn("Extracted readable content", data["content"])

    def test_fetch_web_source_blocks_localhost_ssrf(self):
        resp = self.client.get("/api/search/fetch?url=http://127.0.0.1:8000/api/health")
        self.assertEqual(resp.status_code, 403)

    def test_fetch_web_source_requires_http(self):
        resp = self.client.get("/api/search/fetch?url=file:///etc/passwd")
        self.assertEqual(resp.status_code, 400)


if __name__ == "__main__":
    unittest.main()
