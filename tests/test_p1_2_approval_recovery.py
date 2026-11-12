"""Phase 7 P1.2 — Human-in-the-Loop Approval Crash Recovery tests."""

import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

import app.database.db as db_module
from app.agent.deep_approvals import (
    consume_and_execute_approval,
    create_approval_request,
    decide_approval,
    get_approval,
    reconcile_approval,
    recover_interrupted_approvals,
)
from app.agent.deep_permissions import PermissionPolicy
from app.agent.deep_state import DeepAgentSession
from app.agent.deep_tools import DEEP_TOOL_REGISTRY
from app.api.server import app
from app.database.db import apply_schema_migrations, create_tables
from app.database.models import DeepAgentApproval


class TestP12ApprovalCrashRecovery(unittest.TestCase):
    def setUp(self):
        create_tables()

    def test_crash_during_execution_transitions_to_execution_unknown_and_blocks_replay(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            appr = create_approval_request(
                run_id="run-crash-1",
                tool_name="write_file",
                arguments={"path": "crash.md", "content": "external-side-effect"},
                reason="Test crash",
            )
            aid = appr["approval_id"]
            decide_approval(aid, "approved", "ganesh")

            # Simulate process crash after entering 'executing'
            with db_module.SessionLocal() as db:
                db.query(DeepAgentApproval).filter(
                    DeepAgentApproval.approval_id == aid
                ).update(
                    {
                        "status": "executing",
                        "execution_attempts": 1,
                        "execution_started_at": datetime.now(timezone.utc) - timedelta(minutes=10),
                        "worker_id": "crashed-worker-1",
                    }
                )
                db.commit()

            recovered = recover_interrupted_approvals(stale_seconds=300, run_id="run-crash-1")
            self.assertEqual(recovered, 1)

            rec = get_approval(aid)
            self.assertEqual(rec["status"], "execution_unknown")
            self.assertEqual(rec["recovery_metadata"]["previous_status"], "executing")
            self.assertEqual(rec["recovery_metadata"]["worker_id"], "crashed-worker-1")

            # Must NEVER automatically replay an execution_unknown approval
            sess = DeepAgentSession(workspace_root=tmpdir)
            try:
                _, res = consume_and_execute_approval(aid, sess, DEEP_TOOL_REGISTRY)
                self.assertFalse(res.success)
                self.assertIn("execution_unknown", res.error)
                self.assertFalse((Path(tmpdir) / "crash.md").exists())
            finally:
                sess.close()

    def test_reconciliation_outcomes_and_api(self):
        client = TestClient(app)

        def _make_unknown(suffix: str) -> str:
            appr = create_approval_request(
                run_id=f"run-rec-{suffix}",
                tool_name="write_file",
                arguments={"path": f"{suffix}.md", "content": suffix},
            )
            aid = appr["approval_id"]
            decide_approval(aid, "approved", "ganesh")
            with db_module.SessionLocal() as db:
                db.query(DeepAgentApproval).filter(
                    DeepAgentApproval.approval_id == aid
                ).update(
                    {
                        "status": "executing",
                        "execution_attempts": 1,
                        "execution_started_at": datetime.now(timezone.utc) - timedelta(minutes=15),
                    }
                )
                db.commit()
            recover_interrupted_approvals(stale_seconds=60, run_id=f"run-rec-{suffix}")
            return aid

        # 1. Undetermined -> stays execution_unknown with audit trail
        aid_und = _make_unknown("und")
        r_und = client.post(
            f"/api/deep-agent/approvals/{aid_und}/reconcile",
            json={"outcome": "undetermined", "reconciled_by": "ganesh", "note": "Checking logs"},
        )
        self.assertEqual(r_und.status_code, 200)
        self.assertEqual(r_und.json()["approval"]["status"], "execution_unknown")
        self.assertEqual(len(r_und.json()["approval"]["recovery_metadata"]["reconciliations"]), 1)

        # 2. Confirmed succeeded -> transitions to completed
        aid_ok = _make_unknown("ok")
        r_ok = client.post(
            f"/api/deep-agent/approvals/{aid_ok}/reconcile",
            json={"outcome": "confirmed_succeeded", "reconciled_by": "ganesh", "note": "File exists"},
        )
        self.assertEqual(r_ok.status_code, 200)
        self.assertEqual(r_ok.json()["approval"]["status"], "completed")

        # 3. Confirmed failed -> transitions to failed
        aid_fail = _make_unknown("fail")
        ok_f, rec_f, _ = reconcile_approval(aid_fail, "confirmed_failed", "ganesh", "Never ran")
        self.assertTrue(ok_f)
        self.assertEqual(rec_f["status"], "failed")

        # 4. Explicit allow_retry -> requires confirm_retry=True & non-empty note
        aid_retry = _make_unknown("retry")
        bad_r1, _, _ = reconcile_approval(aid_retry, "allow_retry", "ganesh", "Safe to retry", confirm_retry=False)
        self.assertFalse(bad_r1)
        bad_r2, _, _ = reconcile_approval(aid_retry, "allow_retry", "ganesh", "   ", confirm_retry=True)
        self.assertFalse(bad_r2)

        ok_r, rec_r, _ = reconcile_approval(
            aid_retry, "allow_retry", "ganesh", "Safe to retry", confirm_retry=True
        )
        self.assertTrue(ok_r)
        self.assertEqual(rec_r["status"], "approved")
        self.assertEqual(rec_r["recovery_metadata"]["retry_authorized_by"], "ganesh")

        with tempfile.TemporaryDirectory() as tmpdir:
            sess = DeepAgentSession(workspace_root=tmpdir)
            try:
                final_rec, exec_res = consume_and_execute_approval(
                    aid_retry, sess, DEEP_TOOL_REGISTRY
                )
                self.assertTrue(exec_res.success)
                self.assertEqual(final_rec["status"], "completed")
                self.assertEqual(final_rec["execution_attempts"], 2)
            finally:
                sess.close()

    def test_heartbeat_liveness_concurrent_reconcile_and_server_principal(self):
        from unittest.mock import patch
        from app.agent.deep_approvals import heartbeat_approval_execution
        from app.config import settings

        # 1. Active heartbeating execution must NOT be marked execution_unknown
        appr = create_approval_request(
            run_id="run-hb-1",
            tool_name="write_file",
            arguments={"path": "hb.md", "content": "alive"},
        )
        aid = appr["approval_id"]
        decide_approval(aid, "approved", "ganesh")
        with db_module.SessionLocal() as db:
            db.query(DeepAgentApproval).filter(DeepAgentApproval.approval_id == aid).update(
                {
                    "status": "executing",
                    "execution_attempts": 1,
                    "execution_started_at": datetime.now(timezone.utc) - timedelta(minutes=20),
                    "execution_heartbeat_at": datetime.now(timezone.utc) - timedelta(minutes=20),
                    "worker_id": "live-worker-1",
                }
            )
            db.commit()

        self.assertTrue(heartbeat_approval_execution(aid, "live-worker-1"))
        self.assertEqual(recover_interrupted_approvals(stale_seconds=60, run_id="run-hb-1"), 0)
        self.assertEqual(get_approval(aid)["status"], "executing")

        # 2. Concurrent reconciliation race -> only 1 succeeds
        with db_module.SessionLocal() as db:
            db.query(DeepAgentApproval).filter(DeepAgentApproval.approval_id == aid).update(
                {
                    "execution_started_at": datetime.now(timezone.utc) - timedelta(minutes=20),
                    "execution_heartbeat_at": datetime.now(timezone.utc) - timedelta(minutes=20),
                }
            )
            db.commit()
        self.assertEqual(recover_interrupted_approvals(stale_seconds=60, run_id="run-hb-1"), 1)

        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(reconcile_approval, aid, "confirmed_succeeded", "op1", "ok")
            f2 = pool.submit(reconcile_approval, aid, "confirmed_failed", "op2", "fail")
            outcomes = [f1.result()[0], f2.result()[0]]
        self.assertEqual(sorted(outcomes), [False, True])

        # 3. API auth & server-derived reconciled_by (ignores spoofed body reconciled_by)
        appr_auth = create_approval_request(
            run_id="run-auth-1",
            tool_name="write_file",
            arguments={"path": "auth.md", "content": "a"},
        )
        aid_auth = appr_auth["approval_id"]
        decide_approval(aid_auth, "approved", "ganesh")
        with db_module.SessionLocal() as db:
            db.query(DeepAgentApproval).filter(DeepAgentApproval.approval_id == aid_auth).update(
                {
                    "status": "executing",
                    "execution_started_at": datetime.now(timezone.utc) - timedelta(minutes=20),
                }
            )
            db.commit()
        recover_interrupted_approvals(stale_seconds=60, run_id="run-auth-1")

        client = TestClient(app)
        with patch.object(settings, "API_KEY", "super-secret-key"):
            unauth = client.post(
                f"/api/deep-agent/approvals/{aid_auth}/reconcile",
                json={"outcome": "confirmed_succeeded", "reconciled_by": "spoofed_admin"},
            )
            self.assertEqual(unauth.status_code, 401)

            authed = client.post(
                f"/api/deep-agent/approvals/{aid_auth}/reconcile",
                headers={"X-API-Key": "super-secret-key"},
                json={"outcome": "confirmed_succeeded", "reconciled_by": "spoofed_admin"},
            )
            self.assertEqual(authed.status_code, 200)
            self.assertTrue(authed.json()["approval"]["reconciled_by"].startswith("api_key:"))
            self.assertNotEqual(authed.json()["approval"]["reconciled_by"], "spoofed_admin")

    def test_concurrent_workers_cannot_execute_same_approval(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            appr = create_approval_request(
                run_id="run-race-appr",
                tool_name="write_file",
                arguments={"path": "once.md", "content": "only-once"},
            )
            aid = appr["approval_id"]
            decide_approval(aid, "approved", "ganesh")

            def attempt_exec(idx: int):
                sess = DeepAgentSession(workspace_root=tmpdir)
                try:
                    _, res = consume_and_execute_approval(
                        aid, sess, DEEP_TOOL_REGISTRY, worker_id=f"w-{idx}"
                    )
                    return res.success
                finally:
                    sess.close()

            with ThreadPoolExecutor(max_workers=2) as pool:
                f1 = pool.submit(attempt_exec, 1)
                f2 = pool.submit(attempt_exec, 2)
                outcomes = [f1.result(), f2.result()]

            self.assertEqual(sorted(outcomes), [False, True])

    def test_v3_approval_migration_idempotency(self):
        with tempfile.TemporaryDirectory() as td:
            db_path = Path(td) / "pre_p12.db"
            conn = sqlite3.connect(db_path)
            conn.execute(
                "CREATE TABLE deep_agent_approvals ("
                "approval_id VARCHAR(64) PRIMARY KEY, run_id VARCHAR(64) NOT NULL, "
                "tool_name VARCHAR(64) NOT NULL, arguments_json JSON, "
                "arguments_hash VARCHAR(64) NOT NULL, reason TEXT, status VARCHAR(32), "
                "requested_by VARCHAR(64), decided_by VARCHAR(128), decision_note TEXT, "
                "created_at TIMESTAMP, expires_at TIMESTAMP, decided_at TIMESTAMP, executed_at TIMESTAMP)"
            )
            conn.commit()
            conn.close()

            eng = create_engine(f"sqlite:///{db_path}")
            try:
                applied1 = apply_schema_migrations(eng)
                self.assertIn("v3_deep_agent_approval_crash_recovery", applied1)
                applied2 = apply_schema_migrations(eng)
                self.assertEqual(applied2, [])
                with eng.connect() as c:
                    cols = {
                        r[1]
                        for r in c.execute(text("PRAGMA table_info(deep_agent_approvals)")).fetchall()
                    }
                    for col in (
                        "execution_attempts",
                        "execution_started_at",
                        "worker_id",
                        "recovery_metadata_json",
                        "reconciled_by",
                        "reconciled_at",
                        "reconciliation_note",
                    ):
                        self.assertIn(col, cols)
            finally:
                eng.dispose()
