"""Tests for Odysseus-inspired features:
1. Deep Repo Investigation & Technical Dossier
2. Local Ollama Telemetry & Compute Benchmark
3. Interactive Canvas Blueprint updates, AI assist, and ZIP export
"""

import io
import json
import unittest
import zipfile
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from app.api.server import app
from app.database.db import SessionLocal
from app.database.models import DiscoveredItem, ProductBlueprint
from app.services.deep_repo_analyzer import DeepRepoAnalyzer, parse_repo_slug


class TestOdysseusFeatures(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_parse_repo_slug(self):
        self.assertEqual(parse_repo_slug("odysseus-dev/odysseus"), ("odysseus-dev", "odysseus"))
        self.assertEqual(parse_repo_slug("https://github.com/browser-use/browser-use"), ("browser-use", "browser-use"))
        self.assertEqual(parse_repo_slug("standalone-repo"), ("community", "standalone-repo"))

    def test_deep_repo_analyzer_offline_heuristic(self):
        analyzer = DeepRepoAnalyzer(timeout=2)
        dossier = analyzer.investigate(
            repo_input="odysseus-dev/odysseus",
            cached_readme="# Odysseus\n\nLocal-first autonomous AI workspace with Model Context Protocol (MCP) and multi-agent workflows.",
            cached_meta={
                "stargazers_count": 4200,
                "forks_count": 350,
                "language": "TypeScript",
                "license": {"spdx_id": "MIT"},
            },
        )
        self.assertEqual(dossier["repo_name"], "odysseus")
        self.assertEqual(dossier["owner"], "odysseus-dev")
        self.assertEqual(dossier["stars"], 4200)
        self.assertIn("mermaid_diagram", dossier["architecture_blueprint"])
        self.assertIn("dependency_audit", dossier)
        self.assertIn("production_readiness", dossier)
        self.assertIn("integration_guide", dossier)
        self.assertIn("mvp_blueprint_recommendation", dossier)
        self.assertTrue(dossier["production_readiness"]["has_tests"])

    def test_deep_repo_analysis_endpoint(self):
        payload = {
            "repo": "langchain-ai/langgraph",
            "cached_readme": "Build resilient language agents as graphs.",
            "cached_meta": {
                "stargazers_count": 8500,
                "forks_count": 900,
                "language": "Python",
                "license": {"spdx_id": "MIT"},
            },
        }
        res = self.client.post("/api/agent/deep-repo-analysis", json=payload)
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["repo_name"], "langgraph")
        self.assertIn("flowchart", data["architecture_blueprint"]["mermaid_diagram"].lower())
        self.assertEqual(data["primary_language"], "Python")

    def test_llm_telemetry_endpoint(self):
        res = self.client.get("/api/llm/telemetry")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("active_provider", data)
        self.assertIn("hardware", data)
        self.assertIn("recommended_models", data["hardware"])
        self.assertIsInstance(data["hardware"]["recommended_models"], list)

    def test_llm_benchmark_endpoint(self):
        with patch("app.llm.ollama_client.OllamaClient._post") as mock_post:
            mock_res = MagicMock()
            mock_res.json.return_value = {
                "eval_count": 50,
                "eval_duration": 1_000_000_000,  # 1 second = 50 tok/s
                "prompt_eval_count": 15,
                "prompt_eval_duration": 200_000_000,
                "message": {"content": "Bullet 1\nBullet 2\nBullet 3"},
            }
            mock_post.return_value = mock_res

            res = self.client.post("/api/llm/benchmark", json={"model": "llama3.1:8b"})
            self.assertEqual(res.status_code, 200)
            data = res.json()
            self.assertTrue(data["success"])
            self.assertEqual(data["tokens_per_second"], 50.0)

    def test_product_blueprint_patch_delete_assist_export(self):
        # 1. Create a blueprint
        create_res = self.client.post(
            "/api/product/blueprints",
            json={
                "name": "Canvas Test System",
                "tagline": "Realtime AI workspace",
                "architecture_summary": "Initial summary",
                "tech_stack": {"frontend": "React", "backend": "FastAPI"},
            },
        )
        self.assertEqual(create_res.status_code, 200)
        bp_id = create_res.json()["id"]

        # 2. Patch blueprint (Interactive canvas edit)
        patch_res = self.client.patch(
            f"/api/product/blueprints/{bp_id}",
            json={
                "architecture_summary": "Updated interactive canvas architecture with event-driven streaming.",
                "tech_stack": {"frontend": "React + Vite", "backend": "FastAPI + Redis"},
            },
        )
        self.assertEqual(patch_res.status_code, 200)
        updated_bp = patch_res.json()
        self.assertEqual(updated_bp["architecture_summary"], "Updated interactive canvas architecture with event-driven streaming.")
        self.assertEqual(updated_bp["tech_stack"]["backend"], "FastAPI + Redis")

        # 3. AI Assist (generate REST API spec)
        assist_res = self.client.post(
            f"/api/product/blueprints/{bp_id}/ai-assist",
            json={"action": "generate_api"},
        )
        self.assertEqual(assist_res.status_code, 200)
        assist_data = assist_res.json()
        self.assertEqual(assist_data["action"], "generate_api")
        self.assertTrue(len(assist_data["updated_blueprint"]["api_spec_outline"]) >= 3)

        # 4. Export ZIP archive
        zip_res = self.client.get(f"/api/product/blueprints/{bp_id}/export-zip")
        self.assertEqual(zip_res.status_code, 200)
        self.assertEqual(zip_res.headers["content-type"], "application/zip")
        with zipfile.ZipFile(io.BytesIO(zip_res.content), "r") as zf:
            file_names = zf.namelist()
            self.assertTrue(any("README.md" in fn for fn in file_names))
            self.assertTrue(any("docker-compose.yml" in fn for fn in file_names))
            self.assertTrue(any("main.py" in fn for fn in file_names))

        # 5. Delete blueprint
        del_res = self.client.delete(f"/api/product/blueprints/{bp_id}")
        self.assertEqual(del_res.status_code, 200)
        self.assertEqual(del_res.json()["status"], "deleted")


if __name__ == "__main__":
    unittest.main()
