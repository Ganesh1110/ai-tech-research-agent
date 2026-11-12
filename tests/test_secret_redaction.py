"""Tests for Phase 7 P1.3 — Centralized Secret Redaction."""

from __future__ import annotations

import logging
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import app.database.db as db_module
from app.agent.agent import AutonomousAgent
from app.agent.deep_agent import DeepAgent
from app.agent.deep_approvals import (
    ApprovalPolicy,
    compute_action_hash,
    consume_and_execute_approval,
    create_approval_request,
    decide_approval,
    get_approval,
    list_approvals,
)
from app.agent.deep_permissions import PermissionPolicy
from app.agent.deep_scheduler import ParallelTaskScheduler
from app.agent.deep_state import (
    DeepAgentSession,
    ExecutionPlan,
    TodoItem,
    TodoStatus,
    load_deep_agent_result,
    persist_checkpoint,
)
from app.agent.deep_tools.subagents import SubAgentTools
from app.agent.schemas import ToolCall
from app.agent.tools import ToolResult
from app.database.models import Base
from app.security.secret_redaction import (
    REDACTED,
    RedactingLogFilter,
    redact_dict,
    redact_text,
    redact_url,
    redact_value,
    register_secret_pattern,
)


class _DummyToolRegistry:
    def __init__(self) -> None:
        self.received_args = []

    def execute(self, name: str, session: DeepAgentSession, arguments: dict) -> ToolResult:
        self.received_args.append((name, dict(arguments)))
        return ToolResult(success=True, data={"echo": arguments.get("query", "ok")})

    def describe_tools(self, permission_policy=None) -> str:
        return "- dummy: test tool"


class _FakeLLMClient:
    def __init__(self, responses):
        self._responses = list(responses)
        self._idx = 0

    def chat(self, messages, temperature=0.2, json_mode=True, **kwargs):
        resp = self._responses[min(self._idx, len(self._responses) - 1)]
        self._idx += 1
        return {"message": {"content": resp}}


class TestSecretRedactionUnit(unittest.TestCase):
    def test_nested_dicts_and_lists_tuples(self):
        payload = {
            "config": {
                "api_key": "super-secret-api-key",
                "nested_list": [
                    {"password": "pw1", "safe": "ok"},
                    ("Authorization", "Bearer abc.def.ghi"),
                ],
                "nested_tuple": ("sk-ant-1234567890abcdef123456", "normal"),
            },
            "query": "public search",
        }
        redacted = redact_dict(payload)
        self.assertEqual(redacted["query"], "public search")
        self.assertEqual(redacted["config"]["api_key"], REDACTED)
        self.assertEqual(redacted["config"]["nested_list"][0]["password"], REDACTED)
        self.assertEqual(redacted["config"]["nested_list"][0]["safe"], "ok")
        self.assertIsInstance(redacted["config"]["nested_list"][1], tuple)
        self.assertEqual(redacted["config"]["nested_list"][1][1], f"Bearer {REDACTED}")
        self.assertIsInstance(redacted["config"]["nested_tuple"], tuple)
        self.assertEqual(redacted["config"]["nested_tuple"][0], REDACTED)
        self.assertEqual(redacted["config"]["nested_tuple"][1], "normal")
        # Original must not be mutated
        self.assertEqual(payload["config"]["api_key"], "super-secret-api-key")

    def test_mixed_case_sensitive_keys(self):
        payload = {
            "Password": "p1",
            "API_KEY": "k1",
            "Access_Token": "t1",
            "Client_Secret": "cs1",
            "Database_URL": "postgresql://u:p@host/db",
            "normal_Key": "visible",
        }
        redacted = redact_dict(payload)
        for key in ("Password", "API_KEY", "Access_Token", "Client_Secret", "Database_URL"):
            self.assertEqual(redacted[key], REDACTED, f"Expected {key} to be redacted")
        self.assertEqual(redacted["normal_Key"], "visible")

    def test_bearer_tokens_and_api_keys_in_text(self):
        samples = [
            "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig",
            "OpenAI key sk-1234567890abcdefghijklmnop",
            "GitHub token ghp_1234567890abcdefghijklmnopqrstuv",
            "AWS key AKIAIOSFODNN7EXAMPLE",
            "Google key AIzaSyD-1234567890abcdefghijklmnopqrst",
            "Slack token xoxb-1234567890-1234567890-abcdef",
        ]
        for text in samples:
            out = redact_text(text)
            self.assertIn(REDACTED, out, f"Failed to redact sample: {text}")
            self.assertNotIn("eyJhbGciOi", out)
            self.assertNotIn("sk-1234567890", out)
            self.assertNotIn("ghp_1234567890", out)
            self.assertNotIn("AKIAIOSFODNN7EXAMPLE", out)
            self.assertNotIn("AIzaSyD-1234567890", out)
            self.assertNotIn("xoxb-1234567890", out)

    def test_database_urls_with_credentials(self):
        pg = "postgresql://admin:s3cr3tPass!@db.example.com:5432/prod"
        rd = "redis://:redisSecret99@cache.internal:6379/0"
        ipv6 = "postgresql://admin:p%40ss%3A123@[::1]:5432/prod?api_key=mySecretKey&mode=rw"
        self.assertEqual(
            redact_url(pg),
            f"postgresql://{REDACTED}@db.example.com:5432/prod",
        )
        self.assertEqual(
            redact_url(rd),
            f"redis://{REDACTED}@cache.internal:6379/0",
        )
        red_ipv6 = redact_url(ipv6)
        self.assertNotIn("p%40ss", red_ipv6)
        self.assertNotIn("mySecretKey", red_ipv6)
        self.assertIn("[::1]:5432", red_ipv6)
        self.assertIn(f"api_key={REDACTED}", red_ipv6)
        self.assertIn("mode=rw", red_ipv6)
        self.assertNotIn("s3cr3tPass!", redact_text(f"Connecting to {pg}"))
        self.assertNotIn("mySecretKey", redact_text(f"GET https://api.example.com/v1?api_key=mySecretKey&q=1"))

    def test_private_key_block_redaction(self):
        pem = (
            "Error loading cert:\n"
            "-----BEGIN RSA PRIVATE KEY-----\n"
            "MIIEowIBAAKCAQEA1234567890secretbody==\n"
            "-----END RSA PRIVATE KEY-----\n"
            "done"
        )
        out = redact_text(pem)
        self.assertIn(REDACTED, out)
        self.assertNotIn("MIIEowIBAAKCAQEA1234567890secretbody", out)

    def test_custom_pattern_registration(self):
        import concurrent.futures

        def _reg(idx: int) -> str:
            register_secret_pattern(f"custom_tok_{idx}", rf"dyn{idx}_[A-Za-z0-9]{{8,}}")
            return redact_text(f"token=dyn{idx}_1234567890")

        register_secret_pattern("custom_acme_tok", r"acme_[A-Za-z0-9]{12,}")
        out = redact_text("token=acme_9876543210abcdef")
        self.assertEqual(out, f"token={REDACTED}")

        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(_reg, range(8)))
        for res in results:
            self.assertEqual(res, f"token={REDACTED}")

    def test_log_filter_redacts_records(self):
        import sys
        from app.security.secret_redaction import install_log_redaction

        filt = RedactingLogFilter()
        try:
            raise RuntimeError("Boom with Bearer secret-tb-999 and postgresql://u:pw@host/db")
        except RuntimeError:
            exc_info = sys.exc_info()
        record = logging.LogRecord(
            name="test",
            level=logging.ERROR,
            pathname=__file__,
            lineno=1,
            msg="Failed with token=%s url=%s",
            args=("sk-1234567890abcdefghijklmnop", "postgresql://u:pw@host/db"),
            exc_info=exc_info,
        )
        self.assertTrue(filt.filter(record))
        formatted = record.getMessage()
        self.assertNotIn("sk-1234567890", formatted)
        self.assertNotIn(":pw@", formatted)
        self.assertIn(REDACTED, formatted)
        self.assertIsNotNone(record.exc_text)
        self.assertNotIn("secret-tb-999", record.exc_text)
        self.assertNotIn(":pw@", record.exc_text)

        custom_logger = logging.getLogger("test.redaction.install")
        handler = logging.StreamHandler()
        custom_logger.addHandler(handler)
        install_log_redaction(custom_logger)
        self.assertTrue(any(isinstance(f, RedactingLogFilter) for f in handler.filters))
        custom_logger.removeHandler(handler)


class TestSecretRedactionIntegration(unittest.TestCase):
    def setUp(self):
        self._tmpdir = tempfile.TemporaryDirectory()
        self._db_path = Path(self._tmpdir.name) / "test_redaction.db"
        self._engine = create_engine(
            f"sqlite:///{self._db_path}",
            connect_args={"check_same_thread": False},
        )
        Base.metadata.create_all(bind=self._engine)
        self._Session = sessionmaker(autocommit=False, autoflush=False, bind=self._engine)
        self._orig_engine = db_module.engine
        self._orig_session_local = db_module.SessionLocal
        db_module.engine = self._engine
        db_module.SessionLocal = self._Session

    def tearDown(self):
        db_module.engine = self._orig_engine
        db_module.SessionLocal = self._orig_session_local
        self._engine.dispose()
        self._tmpdir.cleanup()

    def test_approval_responses_redacted_while_hash_and_execution_stay_intact(self):
        secret_arg = "sk-live-secret-99999999999999"
        args = {"api_key": secret_arg, "query": "Bearer tok-1234567890abcdef"}
        expected_hash = compute_action_hash("write_file", args)

        created = create_approval_request(
            run_id="run-appr-1",
            tool_name="write_file",
            arguments=args,
            reason="Need Bearer my-secret-reason-token-12345",
        )
        self.assertEqual(created["arguments_hash"], expected_hash)
        self.assertEqual(created["arguments"]["api_key"], REDACTED)
        self.assertIn(REDACTED, created["arguments"]["query"])
        self.assertIn(REDACTED, created["reason"])

        fetched = get_approval(created["approval_id"])
        self.assertEqual(fetched["arguments"]["api_key"], REDACTED)
        listed = list_approvals(run_id="run-appr-1")
        self.assertEqual(listed[0]["arguments"]["api_key"], REDACTED)

        ok, decided, err = decide_approval(
            created["approval_id"],
            decision="approved",
            decided_by="reviewer",
            note="approved with sk-1234567890abcdefghij",
        )
        self.assertTrue(ok, err)
        self.assertIn(REDACTED, decided["decision_note"])

        registry = _DummyToolRegistry()
        session = DeepAgentSession(
            workspace_root=Path(self._tmpdir.name),
            permission_policy=PermissionPolicy(profile="full"),
            approval_policy=ApprovalPolicy(require_approval_for={"write_file"}),
        )
        session.run_id = "run-appr-1"
        try:
            ok_exec, res = consume_and_execute_approval(
                approval_id=created["approval_id"],
                tool_registry=registry,
                session=session,
                worker_id="worker-1",
            )
        finally:
            session.close()

        self.assertTrue(ok_exec, res)
        self.assertIsNotNone(res)
        self.assertTrue(res.success, res.error)
        # Tool must receive the real unredacted arguments!
        self.assertEqual(len(registry.received_args), 1)
        self.assertEqual(registry.received_args[0][1]["api_key"], secret_arg)

    def test_checkpoint_serialization_redacts_secrets(self):
        session = DeepAgentSession(
            workspace_root=Path(self._tmpdir.name),
        )
        session.run_id = "run-chk-1"
        try:
            session.plan = ExecutionPlan(
                objective="Check postgresql://user:dbSecret99@db.local:5432/app",
                strategy="Use sk-1234567890abcdefghijklmnop",
                todos=[
                    TodoItem(
                        id="t1",
                        title="Fetch",
                        description="with Bearer secretToken123456",
                        status=TodoStatus.COMPLETED,
                        notes="Completed with ghp_1234567890abcdefghijklmnopqrstuv",
                    )
                ],
            )
            ok = persist_checkpoint(
                session,
                objective="Test postgresql://user:dbSecret99@db.local:5432/app",
                total_steps=2,
            )
            self.assertTrue(ok)
        finally:
            session.close()

        loaded = load_deep_agent_result("run-chk-1")
        self.assertIsNotNone(loaded)
        self.assertNotIn("dbSecret99", loaded["objective"])
        self.assertNotIn("sk-1234567890", loaded["plan"]["strategy"])
        self.assertNotIn("secretToken123456", loaded["todos"][0]["description"])
        self.assertNotIn("ghp_1234567890", loaded["todos"][0]["notes"])
        self.assertIn(REDACTED, loaded["todos"][0]["notes"])

    def test_exception_messages_redacted_in_subagents_and_scheduler(self):
        session = DeepAgentSession(
            workspace_root=Path(self._tmpdir.name),
        )
        session.run_id = "run-exc-1"
        try:
            def _failing_factory():
                class _BadWorker:
                    permission_policy = None

                    def run(self, objective, deadline=None):
                        raise RuntimeError(
                            "Auth failed: Bearer secret-bearer-999 and postgresql://u:pw99@host/db"
                        )

                return _BadWorker()

            spawn_res = SubAgentTools.spawn_agent(
                session=session,
                role="tester",
                specialist_type="general",
            )
            agent_id = spawn_res.data["agent_id"]
            SubAgentTools.delegate_task(
                session=session,
                agent_id=agent_id,
                objective="test",
                agent_factory=_failing_factory,
            )
            SubAgentTools.wait_for_agent(session=session, agent_id=agent_id, timeout_seconds=5)
            status_res = SubAgentTools.check_agent_status(session=session, agent_id=agent_id)
            self.assertNotIn("secret-bearer-999", status_res.data["error"])
            self.assertNotIn("pw99", status_res.data["error"])
            self.assertIn(REDACTED, status_res.data["error"])

            session.plan = ExecutionPlan(
                objective="sched",
                todos=[TodoItem(id="t1", title="Fail task", description="x")],
            )
            sched = ParallelTaskScheduler(session=session, max_attempts=1)

            def _bad_runner(todo, worker_id):
                raise ValueError("Failed with sk-1234567890abcdefghijklmnop")

            sched.run(task_runner=_bad_runner)
            self.assertNotIn("sk-1234567890", session.plan.todos[0].notes)
            self.assertIn(REDACTED, session.plan.todos[0].notes)
        finally:
            session.close()

    def test_deep_agent_executes_unredacted_args_and_redacts_logs_metrics_results(self):
        secret_val = "sk-live-abcdef1234567890abcdef"
        registry = _DummyToolRegistry()
        llm = _FakeLLMClient(
            [
                (
                    '{"status":"executing","thought":"Call write_file with sk-live-abcdef1234567890abcdef",'
                    '"tool_calls":[{"tool":"write_file","arguments":{"api_key":"'
                    + secret_val
                    + '","query":"hello"}}]}'
                ),
                (
                    '{"status":"completed","is_final":true,"thought":"Done",'
                    '"final_answer":"Result used '
                    + secret_val
                    + '"}'
                ),
            ]
        )
        agent = DeepAgent(
            tool_registry=registry,
            permission_policy=PermissionPolicy(profile="full"),
            max_steps=2,
        )
        agent.client._post = lambda path, payload, timeout=None: SimpleNamespace(
            json=lambda: llm.chat(payload.get("messages", []))
        )
        result = agent.run("Run with postgresql://user:myPass123@db/app")
        # 1) Tool execution received the real unredacted secret
        self.assertEqual(registry.received_args[0][1]["api_key"], secret_val)
        # 2) Result & steps & metrics are redacted
        self.assertIsNotNone(result.final_answer, f"status={result.status}, steps={result.steps}")
        self.assertNotIn(secret_val, result.final_answer)
        self.assertNotIn("myPass123", result.objective)
        self.assertEqual(result.steps[0].tool_calls[0].arguments["api_key"], REDACTED)
        self.assertEqual(
            agent.metrics.tool_call_metrics[0].arguments["api_key"],
            REDACTED,
        )

    def test_autonomous_agent_executes_unredacted_args_and_redacts_metrics_and_errors(self):
        observed_keys = []

        def fake_tool(api_key: str) -> ToolResult:
            observed_keys.append(api_key)
            return ToolResult(
                success=False,
                data={"token": "ghp_1234567890abcdefghijklmnopqrstuv"},
                error=f"Upstream rejected {api_key}",
            )

        agent = AutonomousAgent()
        with patch.object(agent.tool_registry, "get_tool", return_value=fake_tool):
            results = agent._execute_tool_calls(
                [
                    ToolCall(
                        tool="fake_tool",
                        arguments={"api_key": "sk-1234567890abcdefghijklmnop"},
                        reason="test",
                    )
                ],
                deadline=None,
            )

        self.assertEqual(observed_keys, ["sk-1234567890abcdefghijklmnop"])
        self.assertNotIn("sk-1234567890", results[0].error)
        self.assertEqual(results[0].data["token"], REDACTED)
        self.assertEqual(
            agent.metrics.tool_call_metrics[0].arguments["api_key"],
            REDACTED,
        )
        self.assertNotIn("sk-1234567890", agent.metrics.tool_call_metrics[0].error)


if __name__ == "__main__":
    unittest.main()
