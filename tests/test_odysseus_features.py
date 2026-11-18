"""Tests for Odysseus-inspired features:
1. Deep Repo Investigation & Technical Dossier
2. Local Ollama Telemetry & Compute Benchmark
3. Interactive Canvas Blueprint updates, AI assist, and ZIP export
"""

import io
import json
import os
import shutil
import unittest
import zipfile
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from app.api.server import app
from app.database.db import SessionLocal
from app.database.models import DiscoveredItem, ProductBlueprint
from app.services.deep_repo_analyzer import DeepRepoAnalyzer, parse_repo_slug
from app.services.scaffold_generator import ScaffoldGenerator, slugify_name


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

    def test_mcp_servers_list_and_presets(self):
        res = self.client.get("/api/mcp/servers")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("servers", data)
        self.assertTrue(data["total"] >= 3)
        server_ids = [s["id"] for s in data["servers"]]
        self.assertIn("preset-sqlite", server_ids)
        self.assertIn("preset-filesystem", server_ids)
        self.assertIn("preset-github", server_ids)

    def test_mcp_add_toggle_delete_server(self):
        # 1. Add custom server
        add_res = self.client.post(
            "/api/mcp/servers",
            json={
                "name": "Brave Search Custom MCP",
                "server_type": "stdio",
                "command_or_url": "npx -y @modelcontextprotocol/server-brave-search",
                "description": "Brave search capabilities over MCP",
            },
        )
        self.assertEqual(add_res.status_code, 200)
        server = add_res.json()
        server_id = server["id"]
        self.assertEqual(server["name"], "Brave Search Custom MCP")
        self.assertTrue(server["enabled"])
        self.assertEqual(server["status"], "connected")

        # 2. Toggle server
        toggle_res = self.client.post(f"/api/mcp/servers/{server_id}/toggle")
        self.assertEqual(toggle_res.status_code, 200)
        toggled = toggle_res.json()
        self.assertFalse(toggled["enabled"])
        self.assertEqual(toggled["status"], "disconnected")

        # 3. Delete server
        del_res = self.client.delete(f"/api/mcp/servers/{server_id}")
        self.assertEqual(del_res.status_code, 200)
        self.assertEqual(del_res.json()["status"], "deleted")

    def test_mcp_tool_execution_sqlite_and_filesystem(self):
        # 1. Test SQLite MCP tool
        res_db = self.client.post(
            "/api/mcp/tools/call",
            json={
                "tool_name": "mcp_db_schema",
                "arguments": {},
            },
        )
        self.assertEqual(res_db.status_code, 200)
        data_db = res_db.json()
        self.assertFalse(data_db["isError"])
        self.assertTrue(len(data_db["content"]) > 0)
        self.assertIn("Discovered SQLite Tables", data_db["content"][0]["text"])

        # 2. Test Filesystem MCP tool
        res_fs = self.client.post(
            "/api/mcp/tools/call",
            json={
                "tool_name": "mcp_read_file",
                "arguments": {"file_path": "README.md"},
            },
        )
        self.assertEqual(res_fs.status_code, 200)
        data_fs = res_fs.json()
        self.assertFalse(data_fs["isError"])
        self.assertTrue(len(data_fs["content"]) > 0)

    def test_mcp_connect_discovery(self):
        # Seed a dummy discovered item
        with SessionLocal() as db:
            item = DiscoveredItem(
                external_id="gh-mcp-test-12345",
                title="modelcontextprotocol/servers",
                url="https://github.com/modelcontextprotocol/servers",
                category="mcp_skills",
                source="github",
                description="Model Context Protocol reference servers collection.",
                overall_score=94.5,
                metadata_json={"topics": ["mcp", "mcp-server"]},
            )
            db.add(item)
            db.commit()
            db.refresh(item)
            disc_id = item.id

        res = self.client.post(
            "/api/mcp/connect-discovery",
            json={"discovery_id": disc_id},
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("Servers MCP", data["name"])
        self.assertTrue(any(t["name"].startswith("mcp_") for t in data["tools"]))

        # Cleanup
        self.client.delete(f"/api/mcp/servers/{data['id']}")

    def test_model_arena_presets(self):
        res = self.client.get("/api/llm/arena/presets")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("presets", data)
        self.assertTrue(len(data["presets"]) >= 3)
        titles = [p["title"] for p in data["presets"]]
        self.assertIn("Database Scalability", titles)

    def test_model_arena_compare(self):
        payload = {
            "prompt": "Evaluate transactional vs analytical partitioning for Postgres",
            "model_a": "llama3.1:8b",
            "model_b": "deepseek-r1:8b",
        }
        res = self.client.post("/api/llm/arena/compare", json=payload)
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("model_a", data)
        self.assertIn("model_b", data)
        self.assertIn("metrics", data)
        self.assertEqual(data["model_a"]["model"], "llama3.1:8b")
        self.assertEqual(data["model_b"]["model"], "deepseek-r1:8b")
        self.assertTrue(len(data["model_a"]["content"]) > 50)
        self.assertTrue(len(data["model_b"]["content"]) > 50)
        self.assertIn("speed_winner", data["metrics"])
        self.assertTrue(data["total_wall_time_ms"] >= 0)

    def test_repo_experiments_crud(self):
        # 1. Create experiment
        create_res = self.client.post(
            "/api/experiments",
            json={
                "repo_name": "browser-use/browser-use",
                "repo_url": "https://github.com/browser-use/browser-use",
                "description": "Make websites accessible for AI agents.",
                "primary_language": "Python",
                "stage": "backlog",
            },
        )
        self.assertEqual(create_res.status_code, 200)
        exp = create_res.json()
        exp_id = exp["id"]
        self.assertEqual(exp["repo_name"], "browser-use/browser-use")
        self.assertEqual(exp["stage"], "backlog")
        self.assertIn("cloned", exp["checklist"])
        self.assertFalse(exp["checklist"]["cloned"])

        # 2. List experiments
        list_res = self.client.get("/api/experiments?stage=backlog")
        self.assertEqual(list_res.status_code, 200)
        data = list_res.json()
        self.assertTrue(data["total"] >= 1)
        self.assertTrue(any(e["id"] == exp_id for e in data["experiments"]))

        # 3. Patch experiment stage and checklist
        patch_res = self.client.patch(
            f"/api/experiments/{exp_id}",
            json={
                "stage": "benchmarking",
                "checklist": {"cloned": True, "demo_running": True},
                "notes": "Installed via uv and tested demo successfully.",
            },
        )
        self.assertEqual(patch_res.status_code, 200)
        updated = patch_res.json()
        self.assertEqual(updated["stage"], "benchmarking")
        self.assertTrue(updated["checklist"]["cloned"])
        self.assertTrue(updated["checklist"]["demo_running"])
        self.assertEqual(updated["notes"], "Installed via uv and tested demo successfully.")

        # 4. Delete experiment
        del_res = self.client.delete(f"/api/experiments/{exp_id}")
        self.assertEqual(del_res.status_code, 200)
        self.assertEqual(del_res.json()["status"], "deleted")

    def test_scaffold_generator_manifest_and_zip(self):
        bp_data = {
            "name": "Autonomous Agent Hub",
            "tagline": "Next-gen multi-agent coordination system",
            "architecture_summary": "FastAPI + React event-driven workspace.",
            "tech_stack": {"frontend": "React + Vite", "backend": "FastAPI"},
            "api_spec_outline": [
                {"method": "GET", "path": "/api/v1/agents", "desc": "List agents"},
                {"method": "POST", "path": "/api/v1/agents", "desc": "Create agent"},
            ],
            "mvp_roadmap": ["Phase 1: Setup", "Phase 2: Execution"],
        }
        generator = ScaffoldGenerator()
        manifest = generator.build_file_manifest(bp_data)
        self.assertIn("README.md", manifest)
        self.assertIn("docker-compose.yml", manifest)
        self.assertIn("run.sh", manifest)
        self.assertIn("backend/main.py", manifest)
        self.assertIn("frontend/src/App.jsx", manifest)
        self.assertIn("/api/v1/agents", manifest["backend/main.py"])

        zip_buf = generator.generate_zip_bytes(bp_data)
        with zipfile.ZipFile(zip_buf, "r") as zf:
            names = zf.namelist()
            self.assertTrue(any("README.md" in n for n in names))
            self.assertTrue(any("run.sh" in n for n in names))
            self.assertTrue(any("backend/main.py" in n for n in names))

    def test_scaffold_to_disk_endpoint(self):
        # 1. Create a blueprint
        create_res = self.client.post(
            "/api/product/blueprints",
            json={
                "name": "Disk Scaffold Test App",
                "tagline": "Test scaffold generation to disk",
                "architecture_summary": "Microservices with FastAPI and React.",
                "tech_stack": {"frontend": "React", "backend": "FastAPI"},
                "api_spec_outline": [
                    {"method": "GET", "path": "/api/v1/status", "desc": "Check status"},
                ],
            },
        )
        self.assertEqual(create_res.status_code, 200)
        bp_id = create_res.json()["id"]

        # 2. Trigger scaffold to disk
        scaffold_res = self.client.post(f"/api/product/blueprints/{bp_id}/scaffold-to-disk", json={})
        self.assertEqual(scaffold_res.status_code, 200)
        data = scaffold_res.json()
        self.assertTrue(data["success"])
        self.assertIn("scaffolds/", data["target_dir"])
        self.assertTrue(data["total_files"] >= 15)
        self.assertIn("run.sh", data["run_command"])

        # 3. Verify actual files on disk
        target_path = data["absolute_path"]
        self.assertTrue(os.path.isdir(target_path))
        self.assertTrue(os.path.isfile(os.path.join(target_path, "README.md")))
        self.assertTrue(os.path.isfile(os.path.join(target_path, "run.sh")))
        self.assertTrue(os.path.isfile(os.path.join(target_path, "docker-compose.yml")))
        self.assertTrue(os.path.isfile(os.path.join(target_path, "backend", "main.py")))
        self.assertTrue(os.path.isfile(os.path.join(target_path, "frontend", "src", "App.jsx")))

        # Check executable permissions on run.sh
        run_sh_path = os.path.join(target_path, "run.sh")
        self.assertTrue(os.access(run_sh_path, os.X_OK))

        # 4. Clean up created test scaffold & blueprint
        if os.path.exists(target_path):
            shutil.rmtree(target_path)
        self.client.delete(f"/api/product/blueprints/{bp_id}")

    @patch("app.collectors.github.search_github_live")
    def test_live_search_discoveries_endpoint(self, mock_search):
        mock_search.return_value = [
            {
                "external_id": "https://github.com/mock-org/testcase-agent",
                "title": "mock-org/testcase-agent",
                "url": "https://github.com/mock-org/testcase-agent",
                "description": "Agentic AI automated testcase generator and documentation tool",
                "source": "github",
                "category": "qa_testing_tools",
                "published_at": None,
                "metadata": {
                    "stars": 450,
                    "forks": 32,
                    "language": "Python",
                    "topics": ["qa", "agentic-ai", "testing"],
                },
            }
        ]

        res = self.client.post(
            "/api/autonomous/discoveries/live-search",
            json={"query": "testcase documentation agent", "limit": 5},
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["query"], "testcase documentation agent")
        self.assertGreaterEqual(data["total_found"], 1)
        self.assertGreaterEqual(data["new_count"], 0)

    def test_get_system_health_telemetry(self):
        res = self.client.get("/api/telemetry/health")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["status"], "ok")
        self.assertIn("database", data)
        self.assertIn("system", data)
        self.assertIn("services", data)
        db = data["database"]
        self.assertIn("size_mb", db)
        self.assertIn("query_latency_ms", db)
        self.assertIn("total_records", db)
        self.assertIn("speed_rating", db)
        self.assertIn("journal_mode", db)
        sys_data = data["system"]
        self.assertIn("process_rss_mb", sys_data)
        self.assertIn("disk_free_gb", sys_data)
        self.assertIn("os_name", sys_data)

    def test_run_db_benchmark_endpoint(self):
        res = self.client.post("/api/telemetry/db/benchmark")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data["success"])
        self.assertGreaterEqual(len(data["tests"]), 4)
        self.assertIn("avg_latency_ms", data)
        self.assertIn("rating", data)

    def test_optimize_db_endpoint(self):
        res = self.client.post("/api/telemetry/db/optimize")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data["success"])
        self.assertIn("message", data)


if __name__ == "__main__":
    unittest.main()
