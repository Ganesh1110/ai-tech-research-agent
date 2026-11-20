"""Test suite for Obsidian Knowledge Vault & Document Linking (Phase 2).

Verifies document CRUD, WikiLink extraction, and Backlink derivation.
"""

from __future__ import annotations

import unittest
from fastapi.testclient import TestClient

from app.api.server import app
from app.database.db import SessionLocal, create_tables
from app.knowledge_base.models import ResearchDocument


class TestKnowledgeVault(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        create_tables()
        cls.client = TestClient(app)

    def setUp(self):
        self.db = SessionLocal()

    def tearDown(self):
        self.db.close()

    def test_document_crud_and_backlinks(self):
        # 1. Create target document: LangGraph
        create_resp_1 = self.client.post(
            "/api/kb/documents",
            json={
                "title": "LangGraph Core Architecture",
                "content": "# LangGraph Core Architecture\n\nA stateful orchestration framework for agentic workflows.",
                "category": "Frameworks",
                "tags": ["agents", "orchestration"],
            },
        )
        self.assertEqual(create_resp_1.status_code, 200)
        doc1_data = create_resp_1.json()
        doc1_id = doc1_data["id"]
        self.assertEqual(doc1_data["title"], "LangGraph Core Architecture")
        self.assertEqual(doc1_data["category"], "Frameworks")
        self.assertIn("agents", doc1_data["tags"])

        # 2. Create referencing document: Agentic AI Systems mentioning [[LangGraph Core Architecture]]
        create_resp_2 = self.client.post(
            "/api/kb/documents",
            json={
                "title": "Agentic AI Systems Overview",
                "content": "# Agentic AI Systems Overview\n\nMany modern autonomous workflows are powered by [[LangGraph Core Architecture]] and [[OpenAI Codex]].",
                "category": "Agentic AI",
                "tags": ["ai", "agents"],
            },
        )
        self.assertEqual(create_resp_2.status_code, 200)
        doc2_data = create_resp_2.json()
        doc2_id = doc2_data["id"]
        self.assertIn("LangGraph Core Architecture", doc2_data["outgoing_links"])
        self.assertIn("OpenAI Codex", doc2_data["outgoing_links"])

        # 3. Retrieve target document: check that it has doc2 as an incoming backlink!
        get_resp = self.client.get(f"/api/kb/documents/{doc1_id}")
        self.assertEqual(get_resp.status_code, 200)
        doc1_fetched = get_resp.json()
        self.assertTrue(any(bl["id"] == doc2_id for bl in doc1_fetched["backlinks"]))

        # 4. Test link resolution: resolve existing vs non-existing
        res_existing = self.client.get("/api/kb/documents/resolve/LangGraph Core Architecture")
        self.assertEqual(res_existing.status_code, 200)
        self.assertTrue(res_existing.json()["exists"])
        self.assertEqual(res_existing.json()["document"]["id"], doc1_id)

        res_missing = self.client.get("/api/kb/documents/resolve/Uncreated Future Concept")
        self.assertEqual(res_missing.status_code, 200)
        self.assertFalse(res_missing.json()["exists"])

        # 5. Update document
        patch_resp = self.client.patch(
            f"/api/kb/documents/{doc1_id}",
            json={
                "title": "LangGraph Core Architecture v2",
                "tags": ["updated", "v2"],
            },
        )
        self.assertEqual(patch_resp.status_code, 200)
        self.assertEqual(patch_resp.json()["title"], "LangGraph Core Architecture v2")
        self.assertIn("v2", patch_resp.json()["tags"])

        # 6. Delete test documents
        del_1 = self.client.delete(f"/api/kb/documents/{doc1_id}")
        self.assertEqual(del_1.status_code, 200)
        del_2 = self.client.delete(f"/api/kb/documents/{doc2_id}")
        self.assertEqual(del_2.status_code, 200)

        # Confirm 404 on deleted document
        get_deleted = self.client.get(f"/api/kb/documents/{doc1_id}")
        self.assertEqual(get_deleted.status_code, 404)


if __name__ == "__main__":
    unittest.main()
