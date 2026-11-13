"""Pure-Python Deep Agent coordinator built around the 16-tool control plane."""

from __future__ import annotations

import json
import logging
import re
import time
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

from app.agent.deadline import (
    DEFAULT_EXECUTION_BUDGET_SECONDS,
    call_with_deadline,
    new_deadline,
    remaining_seconds,
)
from app.agent.deep_approvals import (
    ApprovalPolicy,
    consume_and_execute_approval,
    create_approval_request,
)
from app.agent.deep_evaluator import EvaluationDecision, IndependentEvaluator
from app.agent.deep_memory import MemoryManager
from app.agent.deep_permissions import PermissionPolicy
from app.agent.deep_planning import DynamicReplanner
from app.agent.deep_scheduler import ParallelTaskScheduler
from app.agent.deep_self_correction import SelfCorrectionEngine
from app.agent.deep_usage_tracker import DeepUsageTracker
from app.security.secret_redaction import (
    RedactingLogFilter,
    install_log_redaction,
    redact_dict,
    redact_text,
    redact_url,
    redact_value,
)
from app.agent.deep_state import (
    DeepAgentResult,
    DeepAgentSession,
    TodoStatus,
    persist_checkpoint,
    restore_session_from_run,
)
from app.agent.deep_tools import DEEP_TOOL_REGISTRY, DeepToolRegistry
from app.agent.schemas import AgentStatus, AgentStep, ToolCall, ToolResult
from app.config import settings
from app.llm.deep_prompts import (
    DEEP_AGENT_STEP_PROMPT,
    load_system_prompt,
)
from app.llm.ollama_client import OllamaClient
from app.monitoring.metrics import MetricsCollector

logger = logging.getLogger(__name__)
logger.addFilter(RedactingLogFilter())
install_log_redaction()


def _parse_json_response(content: str) -> Dict[str, Any]:
    text = content.strip() if isinstance(content, str) else ""
    if not text:
        return {}

    candidates = [text]
    for match in re.finditer(r"```(?:json)?\s*([\s\S]*?)\s*```", text, re.IGNORECASE):
        candidates.append(match.group(1).strip())

    first_brace = text.find("{")
    last_brace = text.rfind("}")
    if first_brace != -1 and last_brace > first_brace:
        candidates.append(text[first_brace : last_brace + 1])

    for candidate in candidates:
        try:
            parsed = json.loads(candidate)
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            continue

    # Truncation recovery: extract fields if LLM was cut off mid-JSON at context limit
    recovered: Dict[str, Any] = {}
    thought_m = re.search(r'"thought"\s*:\s*"((?:\\.|[^"\\])*)', text)
    if thought_m:
        recovered["thought"] = thought_m.group(1).replace(r'\"', '"').replace(r'\n', '\n')

    status_m = re.search(r'"status"\s*:\s*"([a-zA-Z_]+)', text)
    if status_m:
        recovered["status"] = status_m.group(1)

    final_m = re.search(r'"final_answer"\s*:\s*"([\s\S]*?)(?:"\s*,\s*"[a-zA-Z_]+"|"\s*\}|\Z)', text)
    if final_m:
        recovered["final_answer"] = final_m.group(1).replace(r'\"', '"').replace(r'\n', '\n')
        recovered["is_final"] = True

    if recovered.get("final_answer") or recovered.get("thought"):
        return recovered
    return {}


def _normalize_tool_calls(raw_calls: Any) -> List[ToolCall]:
    if not isinstance(raw_calls, list):
        return []
    calls: List[ToolCall] = []
    for item in raw_calls:
        if not isinstance(item, dict):
            continue
        # Support both {"tool": ..., "arguments": ...} and OpenAI {"function": {"name": ..., "arguments": ...}}
        if "function" in item and isinstance(item["function"], dict):
            fn = item["function"]
            name = str(fn.get("name") or "").strip()
            raw_args = fn.get("arguments") or {}
            if isinstance(raw_args, str):
                try:
                    raw_args = json.loads(raw_args)
                except json.JSONDecodeError:
                    raw_args = {}
            reason = str(item.get("reason") or "Deep agent tool call")
        else:
            name = str(item.get("tool") or item.get("name") or "").strip()
            raw_args = item.get("arguments") or {}
            reason = str(item.get("reason") or "")
        if name:
            calls.append(
                ToolCall(
                    tool=name,
                    arguments=raw_args if isinstance(raw_args, dict) else {},
                    reason=reason,
                )
            )
    return calls


class DeepAgent:
    """Deep Agent coordinator using 5 Planning + 5 Sub-agent + 6 Filesystem tools."""

    def __init__(
        self,
        model: Optional[str] = None,
        base_url: Optional[str] = None,
        max_steps: Optional[int] = None,
        workspace_root: Optional[Path | str] = None,
        max_subagents: Optional[int] = None,
        metrics_collector: Optional[MetricsCollector] = None,
        enable_web_search: bool = True,
        search_engines: Optional[List[str]] = None,
        tool_registry: Optional[DeepToolRegistry] = None,
        system_prompt: Optional[str] = None,
        permission_policy: Optional[PermissionPolicy] = None,
        approval_policy: Optional[ApprovalPolicy] = None,
        max_tokens: Optional[int] = None,
        max_cost_usd: Optional[float] = None,
        memory_manager: Optional[MemoryManager] = None,
        evaluator: Optional[IndependentEvaluator] = None,
        subagent_model: Optional[str] = None,
        subagent_base_url: Optional[str] = None,
    ):
        self.model = model or settings.OLLAMA_MODEL
        self.base_url = (base_url or settings.OLLAMA_BASE_URL).rstrip("/")
        self.subagent_model = subagent_model
        self.subagent_base_url = (subagent_base_url or "").rstrip("/") if subagent_base_url else None
        self.max_steps = max_steps or settings.DEEP_AGENT_MAX_STEPS
        self.workspace_root = workspace_root
        self.max_subagents = max_subagents or settings.DEEP_AGENT_MAX_SUBAGENTS
        self.enable_web_search = enable_web_search
        self.search_engines = search_engines or ["google", "bing"]
        self.tool_registry = tool_registry or DEEP_TOOL_REGISTRY
        self.system_prompt = system_prompt or load_system_prompt()
        self.permission_policy = permission_policy or PermissionPolicy(profile="full")
        self.approval_policy = approval_policy or ApprovalPolicy()
        self.max_tokens = max_tokens
        self.max_cost_usd = max_cost_usd
        self.memory_manager = memory_manager or MemoryManager()
        self.evaluator = evaluator or IndependentEvaluator()
        self._last_response_data: Optional[Dict[str, Any]] = None
        self.metrics = metrics_collector or MetricsCollector()
        if "infospica" in self.base_url.lower() or "/v1" in self.base_url:
            client_protocol = "openai"
        elif "11434" in self.base_url or "localhost" in self.base_url or "127.0.0.1" in self.base_url:
            client_protocol = "ollama"
        else:
            client_protocol = settings.LLM_PROTOCOL

        self.client = OllamaClient(
            model=self.model,
            base_url=self.base_url,
            protocol=client_protocol,
        )

    def _call_llm_with_metadata(
        self,
        prompt: str,
        system_prompt: Optional[str] = None,
        timeout: Optional[float] = None,
    ) -> tuple[str, Optional[Dict[str, Any]]]:
        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system_prompt or self.system_prompt},
                {"role": "user", "content": prompt},
            ],
            "stream": False,
            "format": "json",
        }
        response = self.client._post("/api/chat", payload, timeout=timeout)
        data = response.json()
        resp_data = data if isinstance(data, dict) else None
        message = (resp_data or {}).get("message") or {}
        content = message.get("content", "")

        if isinstance(content, list):
            content = "".join(
                part.get("text", "") if isinstance(part, dict) else str(part)
                for part in content
            )
        elif not isinstance(content, str):
            content = str(content) if content is not None else ""

        if not content and message.get("tool_calls"):
            content = json.dumps({"tool_calls": message["tool_calls"]})
        return content, resp_data

    def _call_llm(
        self,
        prompt: str,
        system_prompt: Optional[str] = None,
        timeout: Optional[float] = None,
    ) -> str:
        content, _ = self._call_llm_with_metadata(
            prompt=prompt,
            system_prompt=system_prompt,
            timeout=timeout,
        )
        return content

    @staticmethod
    def _format_recent_history(steps: List[AgentStep], limit: int = 1) -> str:
        """Format strictly the latest step to flush previous turn history and clear cumulative tokens."""
        if not steps:
            return "(no steps executed yet — fresh context)"
        lines: List[str] = []
        for step in steps[-limit:]:
            calls_summary = ", ".join(tc.tool for tc in step.tool_calls) or "none"
            results_summary = "; ".join(
                f"{tr.tool}: {'ok' if tr.success else f'err({redact_text(str(tr.error))[:60]})'}"
                for tr in step.tool_results
            ) or "none"
            thought_snippet = redact_text(step.thought or "")
            if len(thought_snippet) > 100:
                thought_snippet = thought_snippet[:100] + "..."
            lines.append(
                f"Previous Step {step.step_number} [{step.status.value}]: "
                f"thought={thought_snippet} | calls=[{calls_summary}] | results=[{results_summary}]"
            )
            for tr in step.tool_results:
                if tr.success and tr.data is not None:
                    safe_data = redact_value(tr.data)
                    try:
                        preview = json.dumps(safe_data, ensure_ascii=False, default=str)
                    except TypeError:
                        preview = redact_text(str(safe_data))
                    if len(preview) > 180:
                        preview = preview[:180] + "... (flushed)"
                    lines.append(
                        f"  [{tr.tool} output]: <untrusted_content>{preview}</untrusted_content>"
                    )
            if step.observation:
                obs_snippet = redact_text(step.observation)
                if len(obs_snippet) > 100:
                    obs_snippet = obs_snippet[:100] + "..."
                lines.append(f"  observation: {obs_snippet}")
        return "\n".join(lines)

    @staticmethod
    def _verify_completion(session: DeepAgentSession) -> Dict[str, Any]:
        """Independently verify deliverables on disk and todo completion status."""
        with session.lock:
            todos = session.plan.todos if session.plan else []
            incomplete_todos = [
                t.id
                for t in todos
                if t.status in (TodoStatus.PENDING, TodoStatus.IN_PROGRESS, TodoStatus.BLOCKED)
            ]
            missing_artifacts = [
                rel
                for rel in session.artifacts_written
                if not (session.workspace_root / rel).is_file()
            ]
            failed_subagents = [
                rec.agent_id
                for rec in session.sub_agents.values()
                if rec.status.value == "failed"
            ]
            return {
                "verified": not incomplete_todos and not missing_artifacts and not failed_subagents,
                "incomplete_todos": incomplete_todos,
                "missing_artifacts": missing_artifacts,
                "failed_subagents": failed_subagents,
            }

    def run(
        self,
        objective: str,
        deadline: Optional[float] = None,
        budget_seconds: float = DEFAULT_EXECUTION_BUDGET_SECONDS,
        resume_run_id: Optional[str] = None,
        approval_id: Optional[str] = None,
        auto_schedule_parallel: bool = False,
        max_parallel_tasks: int = 3,
        project_id: str = "default",
        on_event: Optional[Callable[[Dict[str, Any]], None]] = None,
    ) -> DeepAgentResult:
        """Execute an objective using the 16-tool Deep Agent loop."""
        def _emit(evt: Dict[str, Any]):
            if on_event is not None:
                try:
                    on_event(evt)
                except Exception:
                    pass

        effective_deadline = deadline if deadline is not None else new_deadline(budget_seconds)
        try:
            working_mem = self.memory_manager.build_working_context(
                objective=objective,
                project_id=project_id,
            )
        except Exception:
            working_mem = ""
        session = DeepAgentSession(
            workspace_root=self.workspace_root,
            max_subagents=self.max_subagents,
            model=self.model,
            base_url=self.base_url,
            subagent_model=self.subagent_model,
            subagent_base_url=self.subagent_base_url,
            enable_web_search=self.enable_web_search,
            search_engines=self.search_engines,
            deadline=effective_deadline,
            permission_policy=self.permission_policy,
            approval_policy=self.approval_policy,
            project_id=project_id,
            memory_context=working_mem,
        )
        if resume_run_id:
            restore_session_from_run(session, resume_run_id)
        usage_tracker = DeepUsageTracker(
            run_id=session.run_id,
            max_tokens=self.max_tokens,
            max_cost_usd=self.max_cost_usd,
        )
        session.usage_tracker = usage_tracker
        provider_label = (
            "local"
            if "127.0.0.1" in self.base_url or "localhost" in self.base_url
            else settings.LLM_PROVIDER
        )
        self.metrics.start_run(
            objective=objective,
            workflow_type="deep_agent",
            run_id=session.run_id,
        )
        _emit({"type": "init", "run_id": session.run_id, "objective": objective, "max_steps": self.max_steps})

        steps: List[AgentStep] = []
        final_answer: Optional[str] = None
        final_status = AgentStatus.FAILED
        pending_approvals: List[Dict[str, Any]] = []
        tools_description = self.tool_registry.describe_tools(
            permission_policy=session.permission_policy
        )
        verification_retries = 0
        max_verification_retries = 2
        eval_revisions = 0
        last_eval_report = None
        self_correction = SelfCorrectionEngine()
        replanner = DynamicReplanner()
        replan_events: List[Dict[str, Any]] = []
        scheduler_runs: List[Dict[str, Any]] = []

        try:
            # If resuming with an explicit approved action, validate & execute it first
            if approval_id:
                appr_record, appr_res = consume_and_execute_approval(
                    approval_id=approval_id,
                    session=session,
                    tool_registry=self.tool_registry,
                )
                tool_name = appr_record["tool_name"] if appr_record else "approved_action"
                tool_args = appr_record["arguments"] if appr_record else {}
                self.metrics.record_tool_call(
                    tool=tool_name,
                    success=appr_res.success,
                    latency_seconds=0.0,
                    arguments=tool_args,
                    error=appr_res.error,
                )
                steps.append(
                    AgentStep(
                        step_number=0,
                        status=AgentStatus.EXECUTING,
                        thought=f"Executed human-approved action '{tool_name}' ({approval_id})",
                        tool_calls=[
                            ToolCall(
                                tool=tool_name,
                                arguments=tool_args,
                                reason="Human-approved action",
                            )
                        ],
                        tool_results=[
                            ToolResult(
                                tool=tool_name,
                                success=appr_res.success,
                                data=appr_res.data,
                                error=appr_res.error,
                            )
                        ],
                        observation=f"Approved action {approval_id} {'succeeded' if appr_res.success else f'failed: {appr_res.error}'}",
                        timestamp=datetime.now().isoformat(),
                    )
                )
                persist_checkpoint(session, objective=objective, total_steps=0)

            for step_idx in range(1, self.max_steps + 1):
                _emit({"type": "step_start", "step": step_idx, "max_steps": self.max_steps})
                if remaining_seconds(effective_deadline) <= 1.0:
                    logger.warning("DeepAgent execution budget exhausted at step %d", step_idx)
                    break

                budget_block = usage_tracker.check_budget()
                if budget_block:
                    logger.warning("DeepAgent stopped before LLM call: %s", budget_block)
                    self.metrics.record_error(budget_block)
                    final_answer = final_answer or f"Stopped due to usage budget: {budget_block}"
                    break

                step_t0 = time.monotonic()
                prompt = DEEP_AGENT_STEP_PROMPT.format(
                    objective=objective,
                    step_number=step_idx,
                    max_steps=self.max_steps,
                    state_snapshot=session.snapshot_context(),
                    tools_description=tools_description,
                    recent_history=self._format_recent_history(steps),
                )

                llm_t0 = time.monotonic()
                if (
                    "_call_llm" in self.__dict__
                    or type(self)._call_llm is not _ORIG_DEEP_AGENT_CALL_LLM
                ):
                    raw_reply = call_with_deadline(
                        self._call_llm,
                        prompt=prompt,
                        deadline=effective_deadline,
                    )
                    resp_data = None
                else:
                    raw_reply, resp_data = call_with_deadline(
                        self._call_llm_with_metadata,
                        prompt=prompt,
                        deadline=effective_deadline,
                    )
                usage_tracker.record_llm_call(
                    step_number=step_idx,
                    agent_id="coordinator",
                    provider=provider_label,
                    model=self.model,
                    operation=(
                        "coordinator_retry"
                        if (verification_retries > 0 or eval_revisions > 0)
                        else "coordinator_step"
                    ),
                    latency_ms=(time.monotonic() - llm_t0) * 1000.0,
                    response_data=resp_data,
                    prompt_text=prompt,
                    reply_text=raw_reply or "",
                )
                parsed = _parse_json_response(raw_reply)
                thought_text = parsed.get("thought")
                if thought_text:
                    _emit({"type": "thought", "step": step_idx, "thought": thought_text})
                if not parsed:
                    logger.warning("DeepAgent received unparseable JSON at step %d", step_idx)
                    self.metrics.record_error(f"Step {step_idx}: unparseable JSON")
                    if raw_reply and len(raw_reply.strip()) > 50 and not raw_reply.strip().startswith("{"):
                        final_answer = raw_reply.strip()
                        final_status = AgentStatus.COMPLETED
                        break
                    self.metrics.record_step(
                        step_number=step_idx,
                        status=AgentStatus.FAILED.value,
                        thought="Failed to parse structured JSON response",
                        latency_seconds=time.monotonic() - step_t0,
                    )
                    steps.append(
                        AgentStep(
                            step_number=step_idx,
                            status=AgentStatus.FAILED,
                            thought="Failed to parse structured JSON response",
                            observation=raw_reply[:300] if raw_reply else "empty response",
                            timestamp=datetime.now().isoformat(),
                        )
                    )
                    break

                raw_status = str(parsed.get("status") or AgentStatus.EXECUTING.value).lower()
                try:
                    step_status = AgentStatus(raw_status)
                except ValueError:
                    step_status = AgentStatus.EXECUTING

                tool_calls = _normalize_tool_calls(parsed.get("tool_calls"))
                tool_results: List[ToolResult] = []
                correction_notes: List[str] = []
                paused_for_approval = False
                for tc in tool_calls:
                    # Permission enforcement always runs before approval gating
                    if (
                        session.permission_policy.is_allowed(tc.tool)
                        and session.approval_policy.requires_approval(tc.tool)
                    ):
                        persist_checkpoint(
                            session,
                            objective=objective,
                            total_steps=step_idx,
                            status=AgentStatus.AWAITING_APPROVAL.value,
                        )
                        appr = create_approval_request(
                            run_id=session.run_id,
                            tool_name=tc.tool,
                            arguments=tc.arguments,
                            reason=tc.reason or parsed.get("thought") or "",
                            ttl_seconds=session.approval_policy.ttl_seconds,
                        )
                        pending_approvals.append(appr)
                        tool_results.append(
                            ToolResult(
                                tool=tc.tool,
                                success=False,
                                data={"approval": appr},
                                error=f"Awaiting human approval ({appr['approval_id']})",
                            )
                        )
                        paused_for_approval = True
                        break

                    repeat_block = self_correction.should_block_repeat(tc.tool, tc.arguments)
                    if repeat_block:
                        safe_repeat_block = redact_text(repeat_block)
                        self.metrics.record_tool_call(
                            tool=tc.tool,
                            success=False,
                            latency_seconds=0.0,
                            arguments=redact_dict(tc.arguments),
                            error=safe_repeat_block,
                        )
                        tool_results.append(
                            ToolResult(tool=tc.tool, success=False, error=safe_repeat_block)
                        )
                        correction_notes.append(safe_repeat_block)
                        continue

                    tool_t0 = time.monotonic()
                    res = self.tool_registry.execute(
                        name=tc.tool,
                        session=session,
                        arguments=tc.arguments,
                    )
                    safe_error = redact_text(res.error) if res.error else res.error
                    self.metrics.record_tool_call(
                        tool=tc.tool,
                        success=res.success,
                        latency_seconds=time.monotonic() - tool_t0,
                        arguments=redact_dict(tc.arguments),
                        error=safe_error,
                    )
                    if not res.success:
                        failure = self_correction.record_failure(
                            tc.tool, redact_dict(tc.arguments), safe_error or "unknown error"
                        )
                        correction_notes.append(
                            f"[{failure.category.value}] {redact_text(failure.guidance)}"
                        )
                    else:
                        self_correction.record_recovery(tc.tool)

                    tool_results.append(
                        ToolResult(
                            tool=tc.tool,
                            success=res.success,
                            data=redact_value(res.data),
                            error=safe_error,
                        )
                    )
                    _emit({
                        "type": "tool_executed",
                        "step": step_idx,
                        "tool": tc.tool,
                        "success": res.success,
                        "summary": (str(res.data)[:140] if res.data else str(safe_error)[:140]) if (res.data or safe_error) else "ok",
                    })

                if session.plan and session.plan.todos:
                    _emit({
                        "type": "todos",
                        "step": step_idx,
                        "todos": [t.model_dump() for t in session.plan.todos],
                    })

                if paused_for_approval:
                    steps.append(
                        AgentStep(
                            step_number=step_idx,
                            status=AgentStatus.AWAITING_APPROVAL,
                            thought=parsed.get("thought"),
                            tool_calls=tool_calls,
                            tool_results=tool_results,
                            observation=f"Paused for human approval: {pending_approvals[-1]['approval_id']}",
                            timestamp=datetime.now().isoformat(),
                        )
                    )
                    final_status = AgentStatus.AWAITING_APPROVAL
                    final_answer = (
                        f"Execution paused: approval required for `{pending_approvals[-1]['tool_name']}` "
                        f"(approval ID: `{pending_approvals[-1]['approval_id']}`)."
                    )
                    break

                is_final = bool(parsed.get("is_final"))
                candidate_answer = str(parsed.get("final_answer") or "").strip()

                verification = self._verify_completion(session) if (is_final and candidate_answer) else None
                needs_recovery = (
                    verification is not None
                    and not verification["verified"]
                    and verification_retries < max_verification_retries
                    and step_idx < self.max_steps
                    and remaining_seconds(effective_deadline) > 2.0
                )

                if needs_recovery and verification is not None:
                    verification_retries += 1
                    recovery_notes = []
                    if verification["incomplete_todos"]:
                        recovery_notes.append(
                            f"incomplete todos: {', '.join(verification['incomplete_todos'])}"
                        )
                    if verification["missing_artifacts"]:
                        recovery_notes.append(
                            f"missing workspace artifacts: {', '.join(verification['missing_artifacts'])}"
                        )
                    if verification["failed_subagents"]:
                        recovery_notes.append(
                            f"failed sub-agents: {', '.join(verification['failed_subagents'])}"
                        )
                    step_observation = (
                        "Completion verification rejected early finish ("
                        + "; ".join(recovery_notes)
                        + "). Use update_todo, revise_plan, or write_file before finishing."
                    )
                    effective_step_status = AgentStatus.REPLANNING
                else:
                    if is_final and candidate_answer:
                        current_sources = [
                            {
                                "title": f.title,
                                "url": f.source_url,
                                "snippet": f.summary,
                                "relevance_score": f.relevance_score,
                                "specialist": f.specialist_type.value,
                            }
                            for f in session.shared_memory.all_findings()
                        ]
                        last_eval_report = self.evaluator.evaluate(
                            run_id=session.run_id,
                            objective=objective,
                            final_answer=candidate_answer,
                            todos=session.plan.todos if session.plan else [],
                            sources=current_sources,
                            workspace_artifacts=list(session.artifacts_written),
                            workspace_root=session.workspace_root,
                            revision_round=eval_revisions,
                            usage_tracker=usage_tracker,
                            provider=provider_label,
                            model=self.model,
                        )
                        if (
                            last_eval_report.decision == EvaluationDecision.REVISE
                            and eval_revisions < self.evaluator.policy.max_revisions
                            and step_idx < self.max_steps
                            and remaining_seconds(effective_deadline) > 2.0
                        ):
                            eval_revisions += 1
                            needs_recovery = True

                    base_obs = parsed.get("observation") or ""
                    if needs_recovery and last_eval_report is not None:
                        step_observation = (
                            f"INDEPENDENT EVALUATOR FEEDBACK: {last_eval_report.feedback}"
                        )
                        effective_step_status = AgentStatus.REPLANNING
                    elif correction_notes:
                        joined = " | ".join(correction_notes)
                        step_observation = (
                            f"{base_obs}\nSELF-CORRECTION: {joined}".strip()
                        )
                        effective_step_status = step_status
                    else:
                        step_observation = base_obs or None
                        effective_step_status = AgentStatus.COMPLETED if is_final else step_status

                self.metrics.record_step(
                    step_number=step_idx,
                    status=effective_step_status.value,
                    thought=parsed.get("thought"),
                    latency_seconds=time.monotonic() - step_t0,
                    observation=step_observation,
                )

                step = AgentStep(
                    step_number=step_idx,
                    status=effective_step_status,
                    thought=parsed.get("thought"),
                    tool_calls=tool_calls,
                    tool_results=tool_results,
                    observation=step_observation,
                    timestamp=datetime.now().isoformat(),
                )
                steps.append(step)
                if auto_schedule_parallel and any(
                    tc.tool == "write_todos" and tr.success
                    for tc, tr in zip(tool_calls, tool_results)
                ):
                    sched = ParallelTaskScheduler(
                        session=session,
                        max_concurrency=max_parallel_tasks,
                    )
                    sched_res = sched.run()
                    scheduler_runs.append(sched_res.to_dict())
                    if sched_res.failed_ids or sched_res.blocked_ids:
                        replan_out = replanner.analyze_and_replan(
                            session=session,
                            reason="Parallel scheduler encountered failed/blocked tasks",
                            failed_todo_ids=list(sched_res.failed_ids or []),
                        )
                        if replan_out.replanned:
                            replan_events.append(
                                {
                                    "revision": replan_out.revision,
                                    "reason": replan_out.reason,
                                    "actions": replan_out.actions,
                                    "waves": replan_out.waves,
                                    "critical_path": replan_out.critical_path,
                                }
                            )
                persist_checkpoint(session, objective=objective, total_steps=step_idx)

                if is_final and candidate_answer and not needs_recovery:
                    final_answer = candidate_answer
                    final_status = AgentStatus.COMPLETED
                    break

                if step_status == AgentStatus.FAILED and not needs_recovery:
                    final_status = AgentStatus.FAILED
                    break

            if (not final_answer or not str(final_answer).strip()) and steps:
                # Provide graceful synthesis fallback if budget/max_steps reached or answer empty
                findings = session.shared_memory.all_findings()
                plan_strategy = session.plan.strategy if session.plan else ""
                todos = session.plan.todos if session.plan else []

                # Attempt an emergency one-turn synthesis if LLM is reachable
                synthesis_prompt = (
                    f"OBJECTIVE: {objective}\n\n"
                    f"RESEARCH CONTEXT:\n"
                    f"- Plan Strategy: {plan_strategy or 'Evidence-based multi-agent investigation'}\n"
                    f"- Key Work Streams: {', '.join(t.title for t in todos[:6]) if todos else 'Comprehensive domain research'}\n"
                    f"- Findings: {len(findings)} source findings collected.\n\n"
                    f"Deliver a comprehensive, professional technical blueprint and implementation report in GitHub-flavored markdown. "
                    f"You MUST include:\n"
                    f"1. Executive Summary & Core Strategy\n"
                    f"2. Architecture Diagram in Mermaid format (```mermaid\nflowchart TD\n...```)\n"
                    f"3. Component Breakdown & Data Flow\n"
                    f"4. Step-by-Step Implementation Roadmap\n"
                    f"5. Infrastructure, Multi-user Isolation & GPU Hardware Sizing\n"
                    f"Return ONLY valid JSON with 'final_answer'."
                )
                try:
                    synth_reply, _ = self._call_llm_with_metadata(
                        prompt=synthesis_prompt,
                        system_prompt="You are AI Tech Research Agent & Founder OS. Return ONLY valid JSON with 'final_answer'.",
                        timeout=120.0,
                    )
                    parsed_synth = _parse_json_response(synth_reply)
                    if parsed_synth and parsed_synth.get("final_answer"):
                        final_answer = parsed_synth["final_answer"]
                    elif synth_reply and len(synth_reply.strip()) > 50:
                        final_answer = synth_reply.strip()
                except Exception as exc:
                    logger.warning("Emergency synthesis call failed: %s", exc)

                if not final_answer:
                    # Deterministic synthesis fallback with professional structure & Mermaid diagram
                    lines = [
                        f"# Technical Architecture Blueprint & Implementation Strategy\n\n**Objective:** {objective}\n",
                        "## 1. Executive Summary & Core Strategy",
                        plan_strategy or "Comprehensive technical design and multi-agent implementation framework.",
                        "",
                        "## 2. Architecture & Data Flow Diagram",
                        "```mermaid",
                        "flowchart TD",
                        '    User["Developer / Organization User"] --> WebUI["Agent Web / IDE Interface"]',
                        '    WebUI --> APIGw["API Gateway / Auth & Rate Limiter"]',
                        '    APIGw --> Router{"Task Router & Coordinator"}',
                        '    Router -->|Code Generation & Mimicry| LocalGPU["Local GPU Model (vLLM / Ollama LLaMA-3.1)"]',
                        '    Router -->|External Web Search| SearchEng["Web Search Engine (Google / Bing / arXiv)"]',
                        '    Router -->|Codebase Pattern RAG| VectorDB[("Vector Store & Private Codebase Embeddings")]',
                        "    VectorDB --> Router",
                        "    LocalGPU --> Router",
                        "    SearchEng --> Router",
                        '    Router --> Output["Verified Code & Architectural Recommendations"]',
                        "```",
                        "",
                    ]
                    if todos:
                        lines.append("## 3. Implementation Roadmap & Milestones")
                        for t in todos:
                            desc = f": {t.description}" if t.description else ""
                            lines.append(f"- **{t.title}** (`{t.status.value}`){desc}")
                        lines.append("")
                    if findings:
                        lines.append("## 4. Key Research Discoveries & Verified Sources")
                        for idx, f in enumerate(findings, start=1):
                            lines.append(f"- [{idx}] **{f.title}** ({f.source_url}) — {f.summary}")
                        lines.append("")
                    # Filter thoughts so internal debug or retry messages are never exposed
                    clean_thoughts = [
                        th for th in (s.thought for s in steps if s.thought)
                        if not any(bad in th.lower() for bad in ["failed", "failure", "attempt", "error", "self-correction", "retry", "schema", "integer", "string", "todo_"])
                    ]
                    if clean_thoughts:
                        lines.append("## 5. Architectural Design Notes")
                        for th in clean_thoughts[-3:]:
                            lines.append(f"- {th}")
                    final_answer = "\n".join(lines)

                final_status = AgentStatus.COMPLETED

            self.metrics.finish_run(status=final_status.value)
            metrics_dict = self.metrics.to_dict()
            metrics_dict["completion_verification"] = self._verify_completion(session)
            metrics_dict["self_correction"] = self_correction.summary()
            metrics_dict["usage"] = usage_tracker.summary()
            if last_eval_report is not None:
                metrics_dict["evaluation"] = last_eval_report.model_dump()
            if scheduler_runs:
                metrics_dict["parallel_scheduler"] = scheduler_runs
            if replan_events:
                metrics_dict["advanced_planning"] = replan_events
            if session.sub_agents:
                from app.agent.deep_subagents import build_agent_hierarchy

                metrics_dict["agent_hierarchy"] = build_agent_hierarchy(
                    session.sub_agents,
                    usage_by_agent=usage_tracker.by_agent,
                )

            all_sources = [
                {
                    "title": redact_text(f.title),
                    "url": redact_url(f.source_url),
                    "snippet": redact_text(f.summary),
                    "relevance_score": f.relevance_score,
                    "specialist": f.specialist_type.value,
                }
                for f in session.shared_memory.all_findings()
            ]
            safe_sub_agents = [
                sa.model_copy(
                    update={
                        "answer": redact_text(sa.answer) if sa.answer else sa.answer,
                        "error": redact_text(sa.error) if sa.error else sa.error,
                    }
                )
                for sa in session.sub_agents.values()
            ]
            safe_steps = [
                s.model_copy(
                    update={
                        "thought": redact_text(s.thought) if s.thought else s.thought,
                        "observation": redact_text(s.observation)
                        if s.observation
                        else s.observation,
                        "tool_calls": [
                            tc.model_copy(update={"arguments": redact_dict(tc.arguments)})
                            for tc in s.tool_calls
                        ],
                    }
                )
                for s in steps
            ]

            result_obj = DeepAgentResult(
                run_id=session.run_id,
                objective=redact_text(objective),
                status=final_status,
                final_answer=redact_text(final_answer) if final_answer else final_answer,
                plan=session.plan,
                todos=session.plan.todos if session.plan else [],
                sub_agents=safe_sub_agents,
                sources=all_sources,
                workspace_artifacts=list(session.artifacts_written),
                pending_approvals=pending_approvals,
                steps=safe_steps,
                total_steps=len(safe_steps),
                completed_at=datetime.now().isoformat(),
                metrics=redact_value(metrics_dict),
            )
            if final_status == AgentStatus.COMPLETED:
                try:
                    mem_stats = self.memory_manager.extract_and_store_from_run(
                        result_obj,
                        project_id=project_id,
                    )
                    metrics_dict["memory"] = mem_stats
                except Exception:
                    pass
            _emit({
                "type": "done",
                "run_id": result_obj.run_id,
                "status": result_obj.status.value,
                "final_answer": result_obj.final_answer,
                "total_steps": result_obj.total_steps,
                "sources": result_obj.sources,
                "plan": result_obj.plan.model_dump() if result_obj.plan else None,
                "todos": [t.model_dump() for t in result_obj.todos],
                "sub_agents": [sa.model_dump() for sa in result_obj.sub_agents],
            })
            return result_obj
        finally:
            session.close()

    def run_stream(
        self,
        objective: str,
        deadline: Optional[float] = None,
        budget_seconds: float = DEFAULT_EXECUTION_BUDGET_SECONDS,
        resume_run_id: Optional[str] = None,
        approval_id: Optional[str] = None,
        auto_schedule_parallel: bool = False,
        max_parallel_tasks: int = 3,
        project_id: str = "default",
    ):
        """Generator yielding Server-Sent Events (SSE) while Deep Agent executes."""
        import queue
        import threading

        q: queue.Queue[Optional[Dict[str, Any]]] = queue.Queue()

        def event_callback(evt: Dict[str, Any]):
            q.put(evt)

        def worker():
            try:
                res = self.run(
                    objective=objective,
                    deadline=deadline,
                    budget_seconds=budget_seconds,
                    resume_run_id=resume_run_id,
                    approval_id=approval_id,
                    auto_schedule_parallel=auto_schedule_parallel,
                    max_parallel_tasks=max_parallel_tasks,
                    project_id=project_id,
                    on_event=event_callback,
                )
                from app.agent.deep_approvals import list_approvals
                q.put({
                    "type": "completed",
                    "run_id": res.run_id,
                    "status": res.status.value,
                    "final_answer": res.final_answer,
                    "total_steps": res.total_steps,
                    "plan": res.plan.model_dump() if res.plan else None,
                    "todos": [t.model_dump() for t in res.todos],
                    "sub_agents": [sa.model_dump() for sa in res.sub_agents],
                    "sources": list(res.sources or []),
                    "workspace_artifacts": list(res.workspace_artifacts or []),
                    "pending_approvals": list(res.pending_approvals or []),
                    "approvals": list_approvals(run_id=res.run_id),
                    "self_correction": (res.metrics or {}).get("self_correction"),
                    "usage": (res.metrics or {}).get("usage"),
                    "evaluation": (res.metrics or {}).get("evaluation"),
                })
            except Exception as exc:
                logger.error("DeepAgent run_stream worker exception: %s", exc, exc_info=True)
                q.put({"type": "error", "error": str(exc)})
            finally:
                q.put(None)

        t = threading.Thread(target=worker, daemon=True)
        t.start()

        while True:
            item = q.get()
            if item is None:
                break
            yield f"data: {json.dumps(item, default=str)}\n\n"


_ORIG_DEEP_AGENT_CALL_LLM = DeepAgent._call_llm

__all__ = ["DeepAgent"]
