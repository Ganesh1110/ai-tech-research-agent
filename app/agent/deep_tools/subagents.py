"""5 Sub-agent tools for the Deep Agent (Phase 7 P2.2 Advanced Subagents):
spawn_agent, delegate_task, check_agent_status, wait_for_agent, collect_agent_result,
plus nested delegation, context isolation, cancellation propagation, and structured results.
"""

from __future__ import annotations

import time as _time
import uuid
from concurrent.futures import FIRST_COMPLETED, wait
from datetime import datetime
from typing import Any, Callable, Dict, List, Optional, Set

from app.agent.agent import AutonomousAgent
from app.agent.deadline import remaining_seconds
from app.agent.deep_permissions import (
    PERMISSION_PROFILES,
    PermissionPolicy,
    intersect_policies,
)
from app.agent.deep_state import (
    DeepAgentSession,
    SubAgentRecord,
    SubAgentStatus,
)
from app.agent.deep_subagents import (
    DEFAULT_SPECIALIST_REGISTRY,
    SpecialistRegistry,
    SubAgentStructuredResult,
    VALID_CONTEXT_POLICIES,
    build_subagent_context,
    validate_structured_result,
)
from app.agent.orchestration.schemas import SpecialistType, TaskResult, TaskStatus
from app.agent.orchestration.shared_memory import SharedFinding
from app.agent.orchestration.validation import EvidenceValidator
from app.agent.schemas import AgentStatus, SourceRecord
from app.agent.tools import ToolResult
from app.security.secret_redaction import redact_text, redact_url, redact_value


def _normalize_sources(raw_sources: List[Any]) -> List[SourceRecord]:
    normalized: List[SourceRecord] = []
    for idx, src in enumerate(raw_sources or [], start=1):
        if isinstance(src, SourceRecord):
            normalized.append(src)
        elif isinstance(src, dict):
            url = str(src.get("url") or "").strip()
            title = str(src.get("title") or url or f"Source {idx}").strip()
            if url:
                normalized.append(
                    SourceRecord(
                        id=src.get("id") or idx,
                        title=title,
                        url=url,
                        snippet=src.get("snippet"),
                        relevance_score=src.get("relevance_score"),
                    )
                )
    return normalized


def _effective_policy_for_record(
    session: DeepAgentSession,
    record: SubAgentRecord,
) -> PermissionPolicy:
    """Compute effective PermissionPolicy by walking parent chain (never escalating)."""
    chain: List[SubAgentRecord] = []
    seen: Set[str] = set()
    curr: Optional[SubAgentRecord] = record
    while curr is not None and curr.agent_id not in seen:
        seen.add(curr.agent_id)
        chain.append(curr)
        pid = curr.parent_agent_id
        curr = session.sub_agents.get(pid) if pid else None
    chain.reverse()

    policy = session.permission_policy
    for node in chain:
        policy = intersect_policies(
            policy,
            subagent_profile=node.permission_profile,
            task_allowed_tools=set(node.allowed_tools) if node.allowed_tools is not None else None,
            task_denied_tools=set(node.denied_tools or []),
        )
    return policy


class SubAgentTools:
    """Dynamic capability-driven sub-agent spawning, delegation, monitoring, and collection tools."""

    @staticmethod
    def spawn_agent(
        session: DeepAgentSession,
        role: str,
        specialist_type: str = "general",
        instructions: str = "",
        permission_profile: Optional[str] = None,
        allowed_tools: Optional[List[str]] = None,
        denied_tools: Optional[List[str]] = None,
        parent_agent_id: Optional[str] = None,
        context_policy: str = "isolated",
        delegation_rationale: str = "",
        required_capabilities: Optional[List[str]] = None,
        required_tools: Optional[List[str]] = None,
        max_execution_seconds: Optional[float] = None,
        max_tokens: Optional[int] = None,
        max_cost_usd: Optional[float] = None,
        registry: Optional[SpecialistRegistry] = None,
    ) -> ToolResult:
        """Create a capability-matched specialist sub-agent in the current DeepAgentSession."""
        if not role or not role.strip():
            return ToolResult(success=False, error="role is required")

        if permission_profile is not None and permission_profile not in PERMISSION_PROFILES:
            return ToolResult(
                success=False,
                error=f"Unknown permission_profile '{permission_profile}'",
            )

        norm_ctx_policy = (context_policy or "isolated").strip().lower()
        if norm_ctx_policy not in VALID_CONTEXT_POLICIES:
            return ToolResult(
                success=False,
                error=f"Invalid context_policy '{context_policy}'. Valid: {', '.join(VALID_CONTEXT_POLICIES)}",
            )

        reg = registry or DEFAULT_SPECIALIST_REGISTRY
        selected_spec = None
        computed_rationale = delegation_rationale.strip()

        if (specialist_type or "").strip().lower() in ("auto", "dynamic", ""):
            selected_spec, match_reason = reg.select_specialist(
                task_description=f"{role} {instructions}",
                required_capabilities=required_capabilities,
                required_tools=required_tools,
                parent_policy=session.permission_policy,
            )
            if selected_spec is None:
                return ToolResult(success=False, error=match_reason)
            resolved_spec_type = selected_spec.specialist_id
            if not computed_rationale:
                computed_rationale = match_reason
            if permission_profile is None:
                permission_profile = selected_spec.permission_profile
            if max_execution_seconds is None:
                max_execution_seconds = selected_spec.max_execution_seconds
        else:
            try:
                resolved_spec_type = SpecialistType(specialist_type.lower()).value
            except ValueError:
                resolved_spec_type = specialist_type.lower()

        with session.lock:
            if len(session.sub_agents) >= session.max_subagents:
                return ToolResult(
                    success=False,
                    error=f"Maximum sub-agent limit ({session.max_subagents}) reached",
                )

            depth = 0
            if parent_agent_id:
                parent_rec = session.sub_agents.get(parent_agent_id)
                if parent_rec is None:
                    return ToolResult(
                        success=False,
                        error=f"Parent sub-agent '{parent_agent_id}' not found",
                    )
                if parent_agent_id in session.cancelled_agents or parent_rec.status == SubAgentStatus.CANCELLED:
                    return ToolResult(
                        success=False,
                        error=f"Parent sub-agent '{parent_agent_id}' is cancelled",
                    )
                depth = parent_rec.depth + 1
                if depth > session.max_delegation_depth:
                    return ToolResult(
                        success=False,
                        error=(
                            f"Maximum delegation depth ({session.max_delegation_depth}) exceeded "
                            f"(requested depth={depth})"
                        ),
                    )
                # Cycle guard on parent chain
                seen: Set[str] = set()
                curr: Optional[SubAgentRecord] = parent_rec
                while curr is not None:
                    if curr.agent_id in seen:
                        return ToolResult(
                            success=False,
                            error="Cycle detected in parent-child sub-agent hierarchy",
                        )
                    seen.add(curr.agent_id)
                    curr = session.sub_agents.get(curr.parent_agent_id) if curr.parent_agent_id else None

            agent_id = f"agent-{len(session.sub_agents) + 1}-{uuid.uuid4().hex[:6]}"
            record = SubAgentRecord(
                agent_id=agent_id,
                role=role.strip(),
                specialist_type=resolved_spec_type,
                instructions=instructions.strip(),
                permission_profile=permission_profile,
                allowed_tools=list(allowed_tools) if allowed_tools is not None else None,
                denied_tools=list(denied_tools or []),
                parent_agent_id=parent_agent_id,
                depth=depth,
                delegation_rationale=computed_rationale,
                context_policy=norm_ctx_policy,
                max_execution_seconds=max_execution_seconds,
                max_tokens=max_tokens,
                max_cost_usd=max_cost_usd,
                status=SubAgentStatus.IDLE,
            )
            session.sub_agents[agent_id] = record
            return ToolResult(success=True, data=record.model_dump())

    @staticmethod
    def delegate_task(
        session: DeepAgentSession,
        agent_id: str,
        objective: str,
        context: Optional[Dict[str, Any]] = None,
        context_policy: Optional[str] = None,
        acceptance_criteria: Optional[List[str]] = None,
        expected_output_format: str = "structured",
        dependencies: Optional[List[str]] = None,
        delegation_rationale: Optional[str] = None,
        deadline_seconds: Optional[float] = None,
        max_tokens: Optional[int] = None,
        max_cost_usd: Optional[float] = None,
        agent_factory: Optional[Callable[[], AutonomousAgent]] = None,
    ) -> ToolResult:
        """Assign bounded work to a spawned sub-agent and run it asynchronously."""
        if not objective or not objective.strip():
            return ToolResult(success=False, error="objective is required")

        dep_ids = list(dependencies or [])
        with session.lock:
            record = session.sub_agents.get(agent_id)
            if record is None:
                return ToolResult(success=False, error=f"Sub-agent '{agent_id}' not found")
            if agent_id in session.cancelled_agents or record.status == SubAgentStatus.CANCELLED:
                return ToolResult(
                    success=False,
                    error=f"Sub-agent '{agent_id}' is cancelled",
                )
            if record.status == SubAgentStatus.RUNNING:
                return ToolResult(
                    success=False,
                    error=f"Sub-agent '{agent_id}' is already running",
                )

            # Dependency-aware delegation guard
            for dep_id in dep_ids:
                if dep_id == agent_id:
                    return ToolResult(
                        success=False,
                        error=f"Sub-agent '{agent_id}' cannot depend on itself",
                    )
                dep_rec = session.sub_agents.get(dep_id)
                if dep_rec is None:
                    return ToolResult(
                        success=False,
                        error=f"Dependency sub-agent '{dep_id}' not found",
                    )
                if dep_rec.status in (SubAgentStatus.FAILED, SubAgentStatus.CANCELLED):
                    return ToolResult(
                        success=False,
                        error=f"Cannot delegate '{agent_id}': dependency '{dep_id}' is {dep_rec.status.value}",
                    )
                if dep_rec.status != SubAgentStatus.COMPLETED:
                    return ToolResult(
                        success=False,
                        error=f"Cannot delegate '{agent_id}': dependency '{dep_id}' has not completed",
                    )

            running_now = sum(
                1 for r in session.sub_agents.values() if r.status == SubAgentStatus.RUNNING
            )
            if running_now >= session.max_concurrent_subagents:
                return ToolResult(
                    success=False,
                    error=(
                        f"Maximum concurrent sub-agents ({session.max_concurrent_subagents}) reached"
                    ),
                )

            eff_ctx_policy = (context_policy or record.context_policy or "isolated").strip().lower()
            if eff_ctx_policy not in VALID_CONTEXT_POLICIES:
                return ToolResult(
                    success=False,
                    error=f"Invalid context_policy '{eff_ctx_policy}'",
                )

            task_id = f"task-{uuid.uuid4().hex[:8]}"
            record.status = SubAgentStatus.RUNNING
            record.task_id = task_id
            record.objective = objective.strip()
            record.context_policy = eff_ctx_policy
            record.acceptance_criteria = list(acceptance_criteria or [])
            record.expected_output_format = expected_output_format
            record.dependencies = dep_ids
            if delegation_rationale:
                record.delegation_rationale = delegation_rationale.strip()
            if max_tokens is not None:
                record.max_tokens = max_tokens
            if max_cost_usd is not None:
                record.max_cost_usd = max_cost_usd
            if deadline_seconds is not None:
                record.max_execution_seconds = deadline_seconds
            record.error = None
            record.answer = None
            record.sources = []
            record.structured_result = None
            record.accepted = None
            record.collected = False
            record.started_at = datetime.now().isoformat()
            record.completed_at = None
            record.duration_ms = None

            shared_findings_dicts = (
                [
                    {
                        "title": redact_text(f.title),
                        "url": redact_url(f.source_url),
                        "summary": redact_text(f.summary),
                    }
                    for f in session.shared_memory.all_findings()[:8]
                ]
                if eff_ctx_policy == "shared"
                else None
            )
            parent_ctx_dict = (
                {
                    "parent_agent_id": record.parent_agent_id,
                    "plan_objective": session.plan.objective if session.plan else None,
                }
                if eff_ctx_policy == "inherited"
                else None
            )
            bounded_context = build_subagent_context(
                policy=eff_ctx_policy,
                task_context=context,
                shared_findings=shared_findings_dicts,
                parent_context=parent_ctx_dict,
            )

        # Shared run-level budget reservation
        reserved_tok = int(record.max_tokens or 0)
        reserved_cost = float(record.max_cost_usd or 0.0)
        reservation_id: Optional[str] = None
        if session.usage_tracker is not None and (reserved_tok > 0 or reserved_cost > 0.0):
            reservation_id = f"sub-{agent_id}-{uuid.uuid4().hex[:8]}"
            budget_err = session.usage_tracker.reserve_budget(
                estimated_tokens=reserved_tok,
                estimated_cost_usd=reserved_cost,
                worker_id=agent_id,
                reservation_id=reservation_id,
            )
            if budget_err:
                with session.lock:
                    record.status = SubAgentStatus.FAILED
                    record.error = budget_err
                    record.completed_at = datetime.now().isoformat()
                return ToolResult(success=False, error=budget_err)

        def _worker() -> SubAgentRecord:
            t0 = _time.monotonic()
            try:
                if agent_id in session.cancelled_agents:
                    with session.lock:
                        record.status = SubAgentStatus.CANCELLED
                        record.cancelled_at = datetime.now().isoformat()
                        record.completed_at = record.cancelled_at
                    return record

                effective_policy = _effective_policy_for_record(session, record)
                worker = (
                    agent_factory()
                    if agent_factory is not None
                    else AutonomousAgent(
                        model=getattr(session, "subagent_model", session.model),
                        base_url=getattr(session, "subagent_base_url", session.base_url),
                        enable_web_search=session.enable_web_search,
                        search_engines=session.search_engines,
                        permission_policy=effective_policy,
                        usage_tracker=session.usage_tracker,
                        agent_id=agent_id,
                        task_id=task_id,
                    )
                )
                if getattr(worker, "permission_policy", None) is None:
                    worker.permission_policy = effective_policy
                else:
                    # Never allow an agent_factory worker to exceed effective_policy
                    worker.permission_policy = intersect_policies(
                        effective_policy,
                        task_allowed_tools=getattr(worker.permission_policy, "allowed_tools", None),
                        task_denied_tools=getattr(worker.permission_policy, "denied_tools", None),
                    )
                if getattr(worker, "usage_tracker", None) is None and hasattr(worker, "usage_tracker"):
                    worker.usage_tracker = session.usage_tracker
                if hasattr(worker, "agent_id") and getattr(worker, "agent_id", None) == "autonomous_agent":
                    worker.agent_id = agent_id
                if hasattr(worker, "task_id") and getattr(worker, "task_id", None) is None:
                    worker.task_id = task_id

                prompt_parts = [
                    f"ROLE: {record.role} (specialist: {record.specialist_type})",
                    f"OBJECTIVE: {objective.strip()}",
                ]
                if record.instructions:
                    prompt_parts.append(f"INSTRUCTIONS: {record.instructions}")
                if record.acceptance_criteria:
                    prompt_parts.append(
                        "ACCEPTANCE CRITERIA: " + "; ".join(record.acceptance_criteria)
                    )
                if bounded_context and len(bounded_context) > 1:
                    prompt_parts.append(f"CONTEXT ({eff_ctx_policy}): {bounded_context}")
                full_objective = "\n\n".join(prompt_parts)

                eff_deadline = session.deadline
                if record.max_execution_seconds is not None:
                    local_dl = _time.monotonic() + max(0.1, float(record.max_execution_seconds))
                    eff_deadline = (
                        min(eff_deadline, local_dl) if eff_deadline is not None else local_dl
                    )

                result = worker.run(objective=full_objective, deadline=eff_deadline)

                # If cancelled mid-flight, do not overwrite CANCELLED or publish findings
                if agent_id in session.cancelled_agents:
                    with session.lock:
                        record.status = SubAgentStatus.CANCELLED
                        record.cancelled_at = datetime.now().isoformat()
                        record.completed_at = record.cancelled_at
                        record.duration_ms = round((_time.monotonic() - t0) * 1000.0, 2)
                    return record

                sources = _normalize_sources(result.sources)
                usage_meta: Dict[str, Any] = {}
                if (
                    session.usage_tracker is not None
                    and not getattr(worker, "_recorded_usage_to_tracker", False)
                ):
                    worker_model = getattr(worker, "model", None) or session.model or ""
                    worker_base = getattr(worker, "base_url", None) or session.base_url or ""
                    usage_meta = session.usage_tracker.record_llm_call(
                        step_number=0,
                        agent_id=agent_id,
                        provider="local"
                        if "127.0.0.1" in worker_base or "localhost" in worker_base
                        else "hosted",
                        model=worker_model,
                        operation="subagent_run",
                        latency_ms=(_time.monotonic() - t0) * 1000.0,
                        response_data=getattr(worker, "last_response_data", None),
                        prompt_text=full_objective,
                        reply_text=result.final_answer or "",
                        task_id=task_id,
                    )

                safe_answer = redact_text(result.final_answer or "")
                safe_sources = [redact_value(s.model_dump()) for s in sources]
                structured = SubAgentStructuredResult(
                    objective=objective.strip(),
                    summary=safe_answer[:1000],
                    findings=[safe_answer] if safe_answer else [],
                    evidence_urls=[redact_url(s.url) for s in sources],
                    artifacts=[],
                    tool_execution_summary={"status": result.status.value},
                    confidence=0.85 if (result.status == AgentStatus.COMPLETED and sources) else 0.4,
                    limitations=[] if sources else ["No external sources cited"],
                    errors=(
                        []
                        if result.status == AgentStatus.COMPLETED
                        else ["Sub-agent did not reach a completed state"]
                    ),
                    token_usage=usage_meta,
                )
                validate_structured_result(structured)

                with session.lock:
                    record.status = (
                        SubAgentStatus.COMPLETED
                        if result.status == AgentStatus.COMPLETED
                        else SubAgentStatus.FAILED
                    )
                    record.answer = safe_answer
                    record.sources = safe_sources
                    record.structured_result = structured.to_dict()
                    record.accepted = structured.accepted
                    if record.status == SubAgentStatus.FAILED and not record.answer:
                        record.error = "Sub-agent did not reach a completed state"
                    record.completed_at = datetime.now().isoformat()
                    record.duration_ms = round((_time.monotonic() - t0) * 1000.0, 2)
                return record
            except Exception as exc:
                safe_err = redact_text(str(exc))
                with session.lock:
                    record.status = SubAgentStatus.FAILED
                    record.error = safe_err
                    record.completed_at = datetime.now().isoformat()
                    record.duration_ms = round((_time.monotonic() - t0) * 1000.0, 2)
                return record
            finally:
                if session.usage_tracker is not None and reservation_id is not None:
                    session.usage_tracker.reconcile_reservation(
                        reserved_tokens=reserved_tok,
                        reserved_cost_usd=reserved_cost,
                        reservation_id=reservation_id,
                    )

        future = session.executor.submit(_worker)
        with session.lock:
            session.futures[agent_id] = future

        return ToolResult(
            success=True,
            data={
                "agent_id": agent_id,
                "task_id": task_id,
                "parent_agent_id": record.parent_agent_id,
                "depth": record.depth,
                "context_policy": record.context_policy,
                "delegation_rationale": record.delegation_rationale,
                "status": SubAgentStatus.RUNNING.value,
            },
        )

    @staticmethod
    def cancel_agent(
        session: DeepAgentSession,
        agent_id: str,
        reason: str = "Cancelled by parent/coordinator",
    ) -> ToolResult:
        """Cancel an agent and recursively propagate cancellation to all child/descendant agents."""
        cancelled_ids: List[str] = []
        now_iso = datetime.now().isoformat()
        with session.lock:
            if agent_id not in session.sub_agents:
                return ToolResult(success=False, error=f"Sub-agent '{agent_id}' not found")

            queue = [agent_id]
            seen: Set[str] = set()
            while queue:
                curr_id = queue.pop(0)
                if curr_id in seen:
                    continue
                seen.add(curr_id)
                rec = session.sub_agents.get(curr_id)
                if rec is None:
                    continue
                session.cancelled_agents.add(curr_id)
                if rec.status in (SubAgentStatus.IDLE, SubAgentStatus.RUNNING):
                    rec.status = SubAgentStatus.CANCELLED
                    rec.error = redact_text(reason)
                    rec.cancelled_at = now_iso
                    rec.completed_at = now_iso
                fut = session.futures.get(curr_id)
                if fut is not None and not fut.done():
                    fut.cancel()
                cancelled_ids.append(curr_id)
                for child_id, child_rec in session.sub_agents.items():
                    if child_rec.parent_agent_id == curr_id and child_id not in seen:
                        queue.append(child_id)

        return ToolResult(
            success=True,
            data={"cancelled_ids": cancelled_ids, "count": len(cancelled_ids)},
        )

    @staticmethod
    def check_agent_status(
        session: DeepAgentSession,
        agent_id: str,
    ) -> ToolResult:
        """Non-blocking status check for a sub-agent."""
        with session.lock:
            record = session.sub_agents.get(agent_id)
            if record is None:
                return ToolResult(success=False, error=f"Sub-agent '{agent_id}' not found")
            return ToolResult(
                success=True,
                data={
                    "agent_id": record.agent_id,
                    "parent_agent_id": record.parent_agent_id,
                    "depth": record.depth,
                    "role": record.role,
                    "specialist_type": record.specialist_type,
                    "status": record.status.value,
                    "task_id": record.task_id,
                    "started_at": record.started_at,
                    "completed_at": record.completed_at,
                    "duration_ms": record.duration_ms,
                    "accepted": record.accepted,
                    "error": redact_text(record.error) if record.error else record.error,
                },
            )

    @staticmethod
    def wait_for_agent(
        session: DeepAgentSession,
        agent_ids: Optional[List[str]] = None,
        agent_id: Optional[str] = None,
        timeout_seconds: Optional[float] = None,
    ) -> ToolResult:
        """Wait for one or more running sub-agents to finish."""
        targets: List[str] = []
        if agent_id:
            targets.append(agent_id)
        if agent_ids:
            targets.extend(agent_ids)
        if not targets:
            with session.lock:
                targets = [
                    aid
                    for aid, rec in session.sub_agents.items()
                    if rec.status == SubAgentStatus.RUNNING
                ]
        if not targets:
            return ToolResult(
                success=True,
                data={"completed": [], "pending": [], "message": "No running sub-agents"},
            )

        with session.lock:
            futures_map = {
                aid: session.futures[aid]
                for aid in targets
                if aid in session.futures and not session.futures[aid].done()
            }

        wait_budget = timeout_seconds
        if session.deadline is not None:
            rem = remaining_seconds(session.deadline)
            wait_budget = rem if wait_budget is None else min(wait_budget, rem)

        if futures_map:
            done, _ = wait(
                list(futures_map.values()),
                timeout=wait_budget,
                return_when=FIRST_COMPLETED if len(futures_map) == 1 else "ALL_COMPLETED",
            )
            for fut in done:
                try:
                    fut.result()
                except Exception:
                    pass

        completed: List[Dict[str, Any]] = []
        pending: List[str] = []
        with session.lock:
            for aid in targets:
                rec = session.sub_agents.get(aid)
                if rec is None:
                    continue
                if rec.status == SubAgentStatus.RUNNING:
                    pending.append(aid)
                else:
                    completed.append(
                        {
                            "agent_id": aid,
                            "status": rec.status.value,
                            "error": redact_text(rec.error) if rec.error else rec.error,
                        }
                    )

        return ToolResult(
            success=True,
            data={"completed": completed, "pending": pending},
        )

    @staticmethod
    def collect_agent_result(
        session: DeepAgentSession,
        agent_id: str,
        validate_evidence: bool = True,
    ) -> ToolResult:
        """Idempotently collect, validate, and consolidate a sub-agent's findings into SharedMemory."""
        with session.lock:
            record = session.sub_agents.get(agent_id)
            if record is None:
                return ToolResult(success=False, error=f"Sub-agent '{agent_id}' not found")
            if record.status == SubAgentStatus.RUNNING:
                return ToolResult(
                    success=False,
                    error=f"Sub-agent '{agent_id}' is still running; call wait_for_agent first",
                )
            if record.status == SubAgentStatus.IDLE:
                return ToolResult(
                    success=False,
                    error=f"Sub-agent '{agent_id}' has not been delegated a task yet",
                )

            sources = _normalize_sources(record.sources)
            safe_answer = redact_text(record.answer or "")
            safe_error = redact_text(record.error) if record.error else record.error
            safe_sources = [redact_value(s.model_dump()) for s in sources]

            if record.collected:
                return ToolResult(
                    success=record.status == SubAgentStatus.COMPLETED,
                    data={
                        "agent_id": record.agent_id,
                        "role": record.role,
                        "specialist_type": record.specialist_type,
                        "status": record.status.value,
                        "answer": safe_answer,
                        "sources": safe_sources,
                        "structured_result": record.structured_result,
                        "accepted": record.accepted,
                        "shared_findings_added": 0,
                        "already_collected": True,
                    },
                    error=safe_error,
                )

            try:
                st = SpecialistType(record.specialist_type)
            except ValueError:
                st = SpecialistType.GENERAL

            task_result = TaskResult(
                task_id=record.task_id or f"task-{agent_id}",
                specialist_type=st,
                status=(
                    TaskStatus.COMPLETED
                    if record.status == SubAgentStatus.COMPLETED
                    else TaskStatus.FAILED
                ),
                answer=safe_answer,
                sources=sources,
                error=safe_error,
            )
            session.shared_memory.register_task_result(task_result)

            added_findings = 0
            for idx, src in enumerate(sources, start=1):
                finding = SharedFinding(
                    finding_id=f"{agent_id}-f{idx}",
                    specialist_type=st,
                    source_url=redact_url(src.url),
                    title=redact_text(src.title),
                    summary=redact_text(src.snippet or ""),
                    relevance_score=src.relevance_score,
                    contributed_by=agent_id,
                )
                if session.shared_memory.add_finding(finding):
                    added_findings += 1
            record.collected = True

        validation_summary: Optional[Dict[str, Any]] = None
        if validate_evidence and sources:
            report = EvidenceValidator().validate_sources(sources)
            validation_summary = {
                "is_valid": report.is_valid,
                "total_sources": report.total_sources,
                "valid_sources": report.valid_sources,
                "issues": [
                    {"severity": i.severity, "message": redact_text(i.message)}
                    for i in report.issues
                ],
            }

        return ToolResult(
            success=record.status == SubAgentStatus.COMPLETED,
            data={
                "agent_id": record.agent_id,
                "role": record.role,
                "specialist_type": record.specialist_type,
                "status": record.status.value,
                "answer": safe_answer,
                "sources": safe_sources,
                "structured_result": record.structured_result,
                "accepted": record.accepted,
                "shared_findings_added": added_findings,
                "validation": validation_summary,
                "already_collected": False,
            },
            error=safe_error,
        )

    @staticmethod
    def accept_agent_result(
        session: DeepAgentSession,
        agent_id: str,
        accepted: bool,
        note: str = "",
    ) -> ToolResult:
        """Explicitly accept or reject a sub-agent's structured output."""
        with session.lock:
            record = session.sub_agents.get(agent_id)
            if record is None:
                return ToolResult(success=False, error=f"Sub-agent '{agent_id}' not found")
            record.accepted = bool(accepted)
            if isinstance(record.structured_result, dict):
                record.structured_result["accepted"] = bool(accepted)
                record.structured_result["verification_status"] = (
                    "verified" if accepted else "rejected"
                )
                if note:
                    record.structured_result.setdefault("limitations", []).append(
                        redact_text(note)
                    )
            return ToolResult(
                success=True,
                data={
                    "agent_id": agent_id,
                    "accepted": record.accepted,
                    "structured_result": record.structured_result,
                },
            )
