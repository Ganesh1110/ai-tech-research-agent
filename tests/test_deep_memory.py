"""Tests for Phase 7 P2.2 — Long-term Project Memory."""

import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from app.agent.deep_agent import DeepAgent
from app.agent.deep_memory import (
    MemoryManager,
    MemoryQuery,
    MemoryRecord,
    MemoryTrustLevel,
    MemoryType,
)
from app.agent.deep_state import DeepAgentResult, ExecutionPlan, TodoItem, TodoStatus
from app.agent.schemas import AgentStatus, AgentStep, ToolCall
from app.database.db import create_tables


class TestDeepProjectMemory(unittest.TestCase):
    def setUp(self):
        create_tables()

    def test_project_isolation_hybrid_retrieval_and_metadata_filters(self):
        def fake_embed(text: str):
            low = text.lower()
            return [
                1.0 if "postgres" in low else 0.0,
                1.0 if "sqlite" in low else 0.0,
            ]

        mgr = MemoryManager(embed_fn=fake_embed)
        mgr.store_user_approved_fact(
            project_id="proj-alpha",
            title="Production DB choice",
            content="Use PostgreSQL 18 for production concurrency.",
            tags=["database"],
        )
        mgr.store_user_approved_fact(
            project_id="proj-beta",
            title="Beta DB choice",
            content="Beta project uses PostgreSQL too.",
        )

        alpha_hits = mgr.retrieve(
            MemoryQuery(query="PostgreSQL concurrency", project_id="proj-alpha")
        )
        self.assertEqual(len(alpha_hits), 1)
        self.assertEqual(alpha_hits[0].project_id, "proj-alpha")
        self.assertEqual(alpha_hits[0].trust_level, MemoryTrustLevel.USER_APPROVED)

        # Filtering by trust_level and memory_type
        filtered = mgr.retrieve(
            MemoryQuery(
                query="PostgreSQL",
                project_id="proj-alpha",
                memory_types=[MemoryType.SEMANTIC],
                trust_levels=[MemoryTrustLevel.USER_APPROVED],
            )
        )
        self.assertEqual(len(filtered), 1)

    def test_dedup_reinforcement_and_expiration_pruning(self):
        mgr = MemoryManager()
        rec1 = MemoryRecord(
            memory_id="mem-dup-1",
            project_id="proj-dedup",
            memory_type=MemoryType.SEMANTIC,
            title="vLLM throughput",
            content="PagedAttention improves KV cache utilization.",
            trust_level=MemoryTrustLevel.VERIFIED_EVIDENCE,
            confidence=0.75,
            evidence_urls=["https://example.com/vllm-1"],
        )
        out1 = mgr.store(rec1)
        self.assertEqual(out1["action"], "inserted")

        rec2 = MemoryRecord(
            memory_id="mem-dup-2",
            project_id="proj-dedup",
            memory_type=MemoryType.SEMANTIC,
            title="vLLM throughput",
            content="PagedAttention improves KV cache utilization.",
            trust_level=MemoryTrustLevel.VERIFIED_EVIDENCE,
            confidence=0.75,
            evidence_urls=["https://example.com/vllm-2"],
        )
        out2 = mgr.store(rec2)
        self.assertEqual(out2["action"], "reinforced")

        hits = mgr.retrieve(MemoryQuery(query="PagedAttention", project_id="proj-dedup"))
        self.assertEqual(len(hits), 1)
        self.assertAlmostEqual(hits[0].confidence, 0.80, places=2)
        self.assertEqual(len(hits[0].evidence_urls), 2)

        # Expired memory should not be retrieved and should be pruned
        past = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()
        mgr.store(
            MemoryRecord(
                memory_id="mem-exp-1",
                project_id="proj-dedup",
                memory_type=MemoryType.EPISODIC,
                title="Ephemeral note",
                content="Expired temporary context",
                expires_at=past,
            )
        )
        exp_hits = mgr.retrieve(MemoryQuery(query="Ephemeral", project_id="proj-dedup"))
        self.assertEqual(len(exp_hits), 0)
        removed = mgr.prune_expired(project_id="proj-dedup")
        self.assertGreaterEqual(removed, 1)

    def test_extractor_and_deep_agent_working_memory_injection(self):
        mgr = MemoryManager()
        prior_run = DeepAgentResult(
            run_id="deep-mem-src-1",
            objective="Evaluate FastAPI caching",
            status=AgentStatus.COMPLETED,
            plan=ExecutionPlan(objective="Evaluate FastAPI caching", strategy="Research & write"),
            todos=[TodoItem(id="t1", title="Done", status=TodoStatus.COMPLETED)],
            sources=[
                {
                    "title": "Redis Caching Guide",
                    "url": "https://example.com/redis",
                    "snippet": "Redis provides sub-millisecond key-value caching.",
                    "relevance_score": 90,
                    "specialist": "developer_tools",
                }
            ],
            steps=[
                AgentStep(
                    step_number=1,
                    status=AgentStatus.COMPLETED,
                    tool_calls=[ToolCall(tool="create_plan", arguments={}, reason="plan")],
                    timestamp=datetime.now(timezone.utc).isoformat(),
                )
            ],
            total_steps=1,
            metrics={"completion_verification": {"verified": True}},
        )
        stats = mgr.extract_and_store_from_run(prior_run, project_id="proj-gamma")
        self.assertEqual(stats["extracted"], 3)  # 1 episodic + 1 semantic + 1 procedural

        captured_prompts = []
        reply = json.dumps(
            {
                "thought": "Use working memory context",
                "status": "completed",
                "tool_calls": [],
                "is_final": True,
                "final_answer": "Used Redis caching memory.",
            }
        )

        def fake_call(prompt, system_prompt=None, timeout=None):
            captured_prompts.append(prompt)
            return reply

        with tempfile.TemporaryDirectory() as tmpdir:
            agent = DeepAgent(workspace_root=tmpdir, max_steps=3, memory_manager=mgr)
            with patch.object(agent, "_call_llm", side_effect=fake_call):
                res = agent.run("Design Redis caching layer", project_id="proj-gamma")

        self.assertEqual(res.status, AgentStatus.COMPLETED)
        self.assertIn("PROJECT MEMORY (proj-gamma):", captured_prompts[0])
        self.assertIn("Redis Caching Guide", captured_prompts[0])
