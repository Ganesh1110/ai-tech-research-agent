"""Unit tests for Dual LLM Runtime Provider Setup (Infospica Cloud vs Local System Ollama)."""

import unittest
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient

import tests  # noqa: F401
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
        self.assertEqual(result["protocol"], "ollama")

        # Switch to hosted
        result = settings.set_llm_profile("hosted")
        self.assertEqual(settings.LLM_PROVIDER, "hosted")
        self.assertEqual(settings.OLLAMA_BASE_URL, settings.HOSTED_OLLAMA_BASE_URL)
        self.assertEqual(settings.OLLAMA_MODEL, settings.HOSTED_OLLAMA_MODEL)
        self.assertEqual(result["provider"], "hosted")
        self.assertEqual(result["protocol"], "openai")

        # Switch to custom with overrides
        result = settings.set_llm_profile("custom", base_url="http://custom-ai:8000", model="custom-model:7b")
        self.assertEqual(settings.LLM_PROVIDER, "custom")
        self.assertEqual(settings.OLLAMA_BASE_URL, "http://custom-ai:8000")
        self.assertEqual(settings.OLLAMA_MODEL, "custom-model:7b")

    @patch("httpx.Client")
    def test_probe_endpoint_openai(self, mock_client_cls):
        mock_client = MagicMock()
        mock_client_cls.return_value.__enter__.return_value = mock_client

        # Mock successful /v1/models response
        mock_response = MagicMock()
        mock_response.status_code = 200
        mock_response.json.return_value = {
            "object": "list",
            "data": [{"id": "gemma-4-12b-it"}],
        }
        mock_client.get.return_value = mock_response

        probe = OllamaClient.probe_endpoint("https://chatbot.infospica.in")
        self.assertTrue(probe["available"])
        self.assertEqual(probe["protocol"], "openai")
        self.assertEqual(probe["models"], ["gemma-4-12b-it"])

    @patch("httpx.Client")
    def test_probe_endpoint_ollama_fallback(self, mock_client_cls):
        mock_client = MagicMock()
        mock_client_cls.return_value.__enter__.return_value = mock_client

        # First request (/v1/models) fails with 404, second (/api/tags) succeeds with 200
        mock_openai_fail = MagicMock()
        mock_openai_fail.status_code = 404

        mock_ollama_success = MagicMock()
        mock_ollama_success.status_code = 200
        mock_ollama_success.json.return_value = {
            "models": [{"name": "llama3.1:8b"}]
        }

        mock_client.get.side_effect = [mock_openai_fail, mock_ollama_success]

        probe = OllamaClient.probe_endpoint("http://127.0.0.1:11434")
        self.assertTrue(probe["available"])
        self.assertEqual(probe["protocol"], "ollama")
        self.assertEqual(probe["models"], ["llama3.1:8b"])

    @patch("httpx.Client.post")
    def test_openai_chat_post_and_normalization(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.headers = {"content-type": "application/json"}
        mock_resp.request = MagicMock()
        mock_resp.json.return_value = {
            "choices": [{
                "index": 0,
                "message": {
                    "role": "assistant",
                    "content": "{\"result\": \"success\"}",
                }
            }],
            "created": 1794222000,
            "model": "gemma-4-12b-it",
        }
        mock_resp.raise_for_status = MagicMock()
        mock_post.return_value = mock_resp

        client = OllamaClient(
            base_url="https://chatbot.infospica.in",
            model="gemma-4-12b-it",
            protocol="openai",
        )
        resp = client._post("/api/chat", {
            "model": "gemma-4-12b-it",
            "messages": [{"role": "user", "content": "hi"}],
            "format": "json",
        })
        data = resp.json()
        # Normalized for Ollama callers
        self.assertIn("message", data)
        self.assertEqual(data["message"]["content"], "{\"result\": \"success\"}")
        # Standard OpenAI still present
        self.assertIn("choices", data)

    @patch("app.llm.ollama_client.OllamaClient.list_models", return_value=["gemma-4-12b-it"])
    @patch("app.llm.ollama_client.OllamaClient.is_available", return_value=True)
    @patch(
        "app.llm.ollama_client.OllamaClient.probe_endpoint",
        return_value={"available": True, "protocol": "openai", "models": ["gemma-4-12b-it"], "error": None},
    )
    def test_api_llm_status(self, _mock_probe, _mock_avail, _mock_models):
        response = self.client.get("/api/llm/status")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("active_provider", data)
        self.assertIn("active_base_url", data)
        self.assertIn("active_model", data)
        self.assertIn("profiles", data)
        self.assertIn("hosted", data["profiles"])
        self.assertIn("local", data["profiles"])

    @patch("app.llm.ollama_client.OllamaClient.list_models", return_value=["llama3.1:8b"])
    @patch("app.llm.ollama_client.OllamaClient.is_available", return_value=True)
    @patch(
        "app.llm.ollama_client.OllamaClient.probe_endpoint",
        return_value={"available": True, "protocol": "openai", "models": ["llama3.1:8b"], "error": None},
    )
    def test_api_llm_switch_endpoint(self, _mock_probe, _mock_avail, _mock_models):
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
            "model": "gemma-4-12b-it",
        })
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["active_provider"], "hosted")
        self.assertEqual(data["active_model"], "gemma-4-12b-it")
        self.assertEqual(settings.LLM_PROVIDER, "hosted")


if __name__ == "__main__":
    unittest.main()
