"""Unit tests for Dual LLM Runtime Provider Setup (Infospica Cloud vs Local System Ollama)."""

import unittest
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient

from app.api.server import app
from app.config import settings
from app.llm.ollama_client import OllamaClient


class TestLLMProviderSetup(unittest.TestCase):

    def setUp(self):
        self.original_provider = settings.LLM_PROVIDER
        self.original_base = settings.OLLAMA_BASE_URL
        self.original_model = settings.OLLAMA_MODEL
        self.client = TestClient(app)

    def tearDown(self):
        settings.set_llm_profile(
            provider=self.original_provider,
            base_url=self.original_base,
            model=self.original_model,
        )

    def test_settings_profile_switching(self):
        # Switch to local
        result = settings.set_llm_profile("local")
        self.assertEqual(settings.LLM_PROVIDER, "local")
        self.assertEqual(settings.OLLAMA_BASE_URL, settings.LOCAL_OLLAMA_BASE_URL)
        self.assertEqual(settings.OLLAMA_MODEL, settings.LOCAL_OLLAMA_MODEL)
        self.assertEqual(result["provider"], "local")

        # Switch to hosted
        result = settings.set_llm_profile("hosted")
        self.assertEqual(settings.LLM_PROVIDER, "hosted")
        self.assertEqual(settings.OLLAMA_BASE_URL, settings.HOSTED_OLLAMA_BASE_URL)
        self.assertEqual(settings.OLLAMA_MODEL, settings.HOSTED_OLLAMA_MODEL)
        self.assertEqual(result["provider"], "hosted")

        # Switch to custom with overrides
        result = settings.set_llm_profile("custom", base_url="http://custom-ai:8000", model="custom-model:7b")
        self.assertEqual(settings.LLM_PROVIDER, "custom")
        self.assertEqual(settings.OLLAMA_BASE_URL, "http://custom-ai:8000")
        self.assertEqual(settings.OLLAMA_MODEL, "custom-model:7b")

    @patch("httpx.Client")
    def test_probe_endpoint(self, mock_client_cls):
        mock_client = MagicMock()
        mock_client_cls.return_value.__enter__.return_value = mock_client

        # Mock successful /api/tags response
        mock_response = MagicMock()
        mock_response.status_code = 200
        mock_response.json.return_value = {
            "models": [{"name": "qwen2.5:14b"}, {"name": "llama3.1:8b"}]
        }
        mock_client.get.return_value = mock_response

        probe = OllamaClient.probe_endpoint("https://chatbot.infospica.in")
        self.assertTrue(probe["available"])
        self.assertEqual(probe["models"], ["qwen2.5:14b", "llama3.1:8b"])

    def test_api_llm_status(self):
        response = self.client.get("/api/llm/status")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("active_provider", data)
        self.assertIn("active_base_url", data)
        self.assertIn("active_model", data)
        self.assertIn("profiles", data)
        self.assertIn("hosted", data["profiles"])
        self.assertIn("local", data["profiles"])

    def test_api_llm_switch_endpoint(self):
        # Switch to local via API
        response = self.client.post("/api/llm/switch", json={
            "provider": "local",
            "model": "llama3.1:8b",
        })
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["active_provider"], "local")
        self.assertEqual(data["active_model"], "llama3.1:8b")
        self.assertEqual(settings.LLM_PROVIDER, "local")

        # Switch back to hosted via API
        response = self.client.post("/api/llm/switch", json={
            "provider": "hosted",
            "model": "qwen2.5:14b",
        })
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["active_provider"], "hosted")
        self.assertEqual(data["active_model"], "qwen2.5:14b")
        self.assertEqual(settings.LLM_PROVIDER, "hosted")


if __name__ == "__main__":
    unittest.main()
