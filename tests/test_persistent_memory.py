"""Unit tests for Phase 8.1: Persistent Agent Memory Engine."""

import unittest
from fastapi.testclient import TestClient

from tests import IsolatedDBTestCase
from app.api.server import create_app
from app.agent.deep_memory import MemoryManager
from app.agent.deep_memory.schemas import (
    CreateMemoryPayload,
    MemoryQuery,
    MemoryRecord,
    MemoryStatus,
    MemoryTrustLevel,
    MemoryType,
    UpdateMemoryPayload,
)
from app.agent.deep_state import DeepAgentResult, TodoItem, TodoStatus
from app.agent.schemas import AgentStatus, AgentStep, ToolCall, ToolResult


class TestPersistentMemory(IsolatedDBTestCase):
    """Test Persistent Agent Memory lifecycle, deduplication, contradiction, retrieval, and APIs."""

    def setUp(self):
        super().setUp()
        self.app = create_app()
        self.client = TestClient(self.app)
        self.manager = MemoryManager()
        self.project_id = f"test-proj-{id(self)}"

    def test_memory_crud_python_manager(self):
        """Test MemoryManager core CRUD operations."""
        # 1. Create memory
        created = self.manager.create_memory(
            CreateMemoryPayload(
                project_id=self.project_id,
                memory_type=MemoryType.SEMANTIC,
                title="Vector index chunk size constraint",
                content="Always chunk markdown documents into 500-token windows with 50-token overlap.",
                trust_level=MemoryTrustLevel.AGENT_ASSUMPTION,
                confidence=0.7,
                importance=0.8,
                tags=["indexing", "vector_db"],
            )
        )
        self.assertIsNotNone(created.memory_id)
        self.assertEqual(created.status, MemoryStatus.ACTIVE)

        # 2. Get detail
        retrieved = self.manager.get_memory(created.memory_id)
        self.assertIsNotNone(retrieved)
        self.assertEqual(retrieved.title, "Vector index chunk size constraint")

        # 3. Promote to user-approved
        promoted = self.manager.promote_to_user_approved(created.memory_id)
        self.assertTrue(promoted)
        after_promote = self.manager.get_memory(created.memory_id)
        self.assertEqual(after_promote.trust_level, MemoryTrustLevel.USER_APPROVED)
        self.assertEqual(after_promote.confidence, 1.0)
        self.assertGreaterEqual(after_promote.importance, 0.85)

        # 4. Update memory
        updated = self.manager.update_memory(
            created.memory_id,
            UpdateMemoryPayload(
                title="Updated vector chunking rule",
                importance=0.9,
            ),
        )
        self.assertIsNotNone(updated)
        self.assertEqual(updated.title, "Updated vector chunking rule")
        self.assertEqual(updated.importance, 0.9)

        # 5. Archive and Delete
        archived = self.manager.archive_memory(created.memory_id)
        self.assertTrue(archived)
        after_archive = self.manager.get_memory(created.memory_id)
        self.assertEqual(after_archive.status, MemoryStatus.ARCHIVED)

        # Hard delete
        deleted = self.manager.delete_memory(created.memory_id, soft=False)
        self.assertTrue(deleted)
        self.assertIsNone(self.manager.get_memory(created.memory_id))

    def test_deduplication_and_reinforcement(self):
        """Test that identical content hashes reinforce confidence instead of inserting duplicates."""
        rec1 = MemoryRecord(
            memory_id=f"mem-dedup-1-{id(self)}",
            project_id=self.project_id,
            memory_type=MemoryType.SEMANTIC,
            title="FastAPI Lifespan Context",
            content="FastAPI uses lifespan async context managers for startup and shutdown event handling.",
            trust_level=MemoryTrustLevel.AGENT_ASSUMPTION,
            confidence=0.70,
            importance=0.6,
        )
        res1 = self.manager.store(rec1)
        self.assertEqual(res1["action"], "inserted")

        # Store exact same title and content again
        rec2 = MemoryRecord(
            memory_id=f"mem-dedup-2-{id(self)}",
            project_id=self.project_id,
            memory_type=MemoryType.SEMANTIC,
            title="FastAPI Lifespan Context",
            content="FastAPI uses lifespan async context managers for startup and shutdown event handling.",
            trust_level=MemoryTrustLevel.VERIFIED_EVIDENCE,
            confidence=0.75,
            evidence_urls=["https://fastapi.tiangolo.com/advanced/events/"],
        )
        res2 = self.manager.store(rec2)
        self.assertEqual(res2["action"], "reinforced")

        # Verify confidence was boosted and access_count incremented
        mem = self.manager.get_memory(res1["memory_id"])
        self.assertGreater(mem.confidence, 0.70)
        self.assertGreaterEqual(mem.access_count, 1)
        self.assertIn("https://fastapi.tiangolo.com/advanced/events/", mem.evidence_urls)

    def test_contradiction_detection_and_superseding(self):
        """Test that user-approved facts supersede conflicting agent assumptions on the same subject."""
        # 1. Agent assumption
        assump = MemoryRecord(
            memory_id=f"mem-assump-{id(self)}",
            project_id=self.project_id,
            memory_type=MemoryType.SEMANTIC,
            title="Default Frontend Styling System",
            content="Assume frontend uses Emotion CSS-in-JS for styling.",
            trust_level=MemoryTrustLevel.AGENT_ASSUMPTION,
            confidence=0.6,
            status=MemoryStatus.ACTIVE,
        )
        self.manager.store(assump)

        # 2. User-approved truth contradictory on the same title
        user_fact = MemoryRecord(
            memory_id=f"mem-fact-{id(self)}",
            project_id=self.project_id,
            memory_type=MemoryType.SEMANTIC,
            title="Default Frontend Styling System",
            content="Strictly use pure CSS variables and Tailwind utilities; no CSS-in-JS allowed.",
            trust_level=MemoryTrustLevel.USER_APPROVED,
            confidence=1.0,
            importance=0.9,
            status=MemoryStatus.ACTIVE,
        )
        res = self.manager.store(user_fact)
        self.assertEqual(res["action"], "inserted")
        self.assertIn(assump.memory_id, res.get("superseded", []))

        # Verify old record status became superseded
        old_mem = self.manager.get_memory(assump.memory_id)
        self.assertEqual(old_mem.status, MemoryStatus.SUPERSEDED)

    def test_token_budget_working_context(self):
        """Test working context generation respects token budget and structure."""
        # Add a user-approved preference
        self.manager.store_user_approved_fact(
            project_id=self.project_id,
            title="Architecture Golden Rule",
            content="Always design micro-modules with stateless pure functions and strict Pydantic schemas.",
            importance=1.0,
        )
        # Add a procedural recipe
        self.manager.store(
            MemoryRecord(
                memory_id=f"mem-proc-{id(self)}",
                project_id=self.project_id,
                memory_type=MemoryType.PROCEDURAL,
                title="Web Research Recipe",
                content="Strategy: 1. Search web 2. Fetch markdown 3. Extract entities 4. Store in Vault",
                trust_level=MemoryTrustLevel.VERIFIED_EVIDENCE,
                confidence=0.9,
                importance=0.8,
            )
        )

        ctx = self.manager.build_working_context(
            objective="Research architecture patterns for vector database scaling",
            project_id=self.project_id,
            max_tokens=500,
        )
        self.assertIn("PROJECT MEMORY (", ctx)
        self.assertIn("USER-APPROVED PREFERENCES & CONSTRAINTS", ctx)
        self.assertIn("Architecture Golden Rule", ctx)

    def test_memory_extraction_from_run(self):
        """Test extraction of episodic outcomes, sources, and procedural workflows from a run result."""
        result = DeepAgentResult(
            run_id=f"run-test-{id(self)}",
            objective="Analyze LangChain vs LlamaIndex for structured agentic memory",
            status=AgentStatus.COMPLETED,
            total_steps=3,
            final_answer="LlamaIndex provides specialized data index structures while LangChain provides broad integrations.",
            workspace_artifacts=["artifacts/memory_matrix.md"],
            todos=[
                TodoItem(id="t1", title="Inspect LlamaIndex schemas", status=TodoStatus.COMPLETED),
                TodoItem(id="t2", title="Benchmark LangChain vectors", status=TodoStatus.COMPLETED),
            ],
            sources=[
                {
                    "url": "https://docs.llamaindex.ai/en/stable/",
                    "title": "LlamaIndex Documentation",
                    "snippet": "Data framework for LLM applications with modular storage and retrieval.",
                    "relevance_score": 90,
                }
            ],
            steps=[
                AgentStep(
                    step_number=1,
                    status=AgentStatus.COMPLETED,
                    tool_calls=[ToolCall(tool="search_web", input={"query": "LlamaIndex"}, reason="Search docs")],
                    observation="Found docs",
                    timestamp="2026-11-20T12:00:00Z",
                ),
                AgentStep(
                    step_number=2,
                    status=AgentStatus.COMPLETED,
                    tool_calls=[ToolCall(tool="write_file", input={"path": "artifacts/memory_matrix.md"}, reason="Save report")],
                    observation="File written",
                    timestamp="2026-11-20T12:01:00Z",
                ),
            ],
            metrics={
                "completion_verification": {"verified": True},
                "approvals": [
                    {
                        "tool_name": "write_file",
                        "decision": "approved",
                        "note": "Authorized report export",
                    }
                ],
            },
        )

        stats = self.manager.extract_and_store_from_run(result, project_id=self.project_id)
        self.assertGreaterEqual(stats["extracted"], 3)
        self.assertGreaterEqual(stats["inserted"], 1)

        # Query extracted memories
        list_res = self.manager.list_memories(project_id=self.project_id)
        titles = [m.title for m in list_res["memories"]]
        self.assertTrue(any("Run run-test-" in t for t in titles))
        self.assertTrue(any("Human Decision: APPROVED" in t for t in titles))
        self.assertTrue(any("LlamaIndex Documentation" in t for t in titles))

    def test_memory_rest_api_endpoints(self):
        """Test REST API CRUD and promotion endpoints."""
        # 1. POST /api/agent/memory
        create_payload = {
            "project_id": self.project_id,
            "memory_type": "semantic",
            "title": "PostgreSQL pgvector dimension size",
            "content": "HNSW indexes on pgvector operate best with 1536 or 768 dimensions.",
            "trust_level": "user_approved",
            "confidence": 1.0,
            "importance": 0.85,
            "tags": ["postgres", "pgvector", "dimensions"],
        }
        res = self.client.post("/api/agent/memory", json=create_payload)
        self.assertEqual(res.status_code, 200)
        data = res.json()
        memory_id = data["memory_id"]
        self.assertEqual(data["title"], "PostgreSQL pgvector dimension size")

        # 2. GET /api/agent/memory
        list_res = self.client.get(f"/api/agent/memory?project_id={self.project_id}")
        self.assertEqual(list_res.status_code, 200)
        self.assertGreaterEqual(list_res.json()["total"], 1)

        # 3. GET /api/agent/memory/{id}
        get_res = self.client.get(f"/api/agent/memory/{memory_id}")
        self.assertEqual(get_res.status_code, 200)
        self.assertEqual(get_res.json()["memory_id"], memory_id)

        # 4. PATCH /api/agent/memory/{id}
        patch_res = self.client.patch(
            f"/api/agent/memory/{memory_id}",
            json={"importance": 0.95, "tags": ["postgres", "pgvector", "hnsw"]},
        )
        self.assertEqual(patch_res.status_code, 200)
        self.assertEqual(patch_res.json()["importance"], 0.95)

        # 5. POST /api/agent/memory/{id}/promote
        promote_res = self.client.post(f"/api/agent/memory/{memory_id}/promote")
        self.assertEqual(promote_res.status_code, 200)
        self.assertTrue(promote_res.json()["ok"])

        # 6. GET /api/agent/memory/stats
        stats_res = self.client.get(f"/api/agent/memory/stats?project_id={self.project_id}")
        self.assertEqual(stats_res.status_code, 200)
        self.assertGreaterEqual(stats_res.json()["total_memories"], 1)
        self.assertGreaterEqual(stats_res.json()["user_approved_count"], 1)

        # 7. DELETE /api/agent/memory/{id}
        del_res = self.client.delete(f"/api/agent/memory/{memory_id}?soft=true")
        self.assertEqual(del_res.status_code, 200)
        self.assertEqual(del_res.json()["action"], "archived")


if __name__ == "__main__":
    unittest.main()
