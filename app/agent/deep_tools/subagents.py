"""5 Sub-agent tools for the Deep Agent:
spawn_agent, delegate_task, check_agent_status, wait_for_agent, collect_agent_result.
"""

from __future__ import annotations

import uuid
from concurrent.futures import FIRST_COMPLETED, wait
from datetime import datetime
from typing import Any, Callable, Dict, List, Optional

from app.agent.agent import AutonomousAgent
from app.agent.deadline import remaining_seconds
from app.agent.deep_permissions import PERMISSION_PROFILES, intersect_policies
from app.agent.deep_state import (
    DeepAgentSession,
    SubAgentRecord,
    SubAgentStatus,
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
                        source=src.get("source"),
                        engine=src.get("engine"),
                        domain=src.get("domain"),
                        snippet=src.get("snippet"),
                        relevance_score=src.get("relevance_score"),
                    )
                )
    return normalized


class SubAgentTools:
    """Dynamic sub-agent spawning, delegation, monitoring, and collection tools."""

    @staticmethod
    def spawn_agent(
        session: DeepAgentSession,
        role: str,
        specialist_type: str = "general",
        instructions: str = "",
        permission_profile: Optional[str] = None,
        denied_tools: Optional[List[str]] = None,
    ) -> ToolResult:
        """Create a specialist sub-agent registered in the current DeepAgentSession."""
        if not role or not role.strip():
            return ToolResult(success=False, error="role is required")

        if permission_profile is not None and permission_profile not in PERMISSION_PROFILES:
            return ToolResult(
                success=False,
                error=f"Unknown permission_profile '{permission_profile}'",
            )

        try:
            st = SpecialistType(specialist_type.lower())
        except ValueError:
            st = SpecialistType.GENERAL

        with session.lock:
            if len(session.sub_agents) >= session.max_subagents:
                return ToolResult(
                    success=False,
                    error=f"Maximum sub-agent limit ({session.max_subagents}) reached",
                )

            agent_id = f"agent-{len(session.sub_agents) + 1}-{uuid.uuid4().hex[:6]}"
            record = SubAgentRecord(
                agent_id=agent_id,
                role=role.strip(),
                specialist_type=st.value,
                instructions=instructions.strip(),
                permission_profile=permission_profile,
                denied_tools=list(denied_tools or []),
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
        agent_factory: Optional[Callable[[], AutonomousAgent]] = None,
    ) -> ToolResult:
        """Assign work to a spawned sub-agent and run it asynchronously."""
        if not objective or not objective.strip():
            return ToolResult(success=False, error="objective is required")

        with session.lock:
            record = session.sub_agents.get(agent_id)
            if record is None:
                return ToolResult(success=False, error=f"Sub-agent '{agent_id}' not found")
            if record.status == SubAgentStatus.RUNNING:
                return ToolResult(
                    success=False,
                    error=f"Sub-agent '{agent_id}' is already running",
                )

            task_id = f"task-{uuid.uuid4().hex[:8]}"
            record.status = SubAgentStatus.RUNNING
            record.task_id = task_id
            record.objective = objective.strip()
            record.error = None
            record.answer = None
            record.sources = []
            record.started_at = datetime.now().isoformat()
            record.completed_at = None

        def _worker() -> SubAgentRecord:
            import time as _time

            t0 = _time.monotonic()
            try:
                effective_policy = intersect_policies(
                    session.permission_policy,
                    subagent_profile=record.permission_profile,
                    task_denied_tools=set(record.denied_tools or []),
                )
                worker = (
                    agent_factory()
                    if agent_factory is not None
                    else AutonomousAgent(
                        model=session.model,
                        base_url=session.base_url,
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
                if context:
                    prompt_parts.append(f"CONTEXT: {context}")
                full_objective = "\n\n".join(prompt_parts)

                result = worker.run(objective=full_objective, deadline=session.deadline)
                sources = _normalize_sources(result.sources)
                if (
                    session.usage_tracker is not None
                    and not getattr(worker, "_recorded_usage_to_tracker", False)
                ):
                    worker_model = getattr(worker, "model", None) or session.model or ""
                    worker_base = getattr(worker, "base_url", None) or session.base_url or ""
                    session.usage_tracker.record_llm_call(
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
                with session.lock:
                    record.status = (
                        SubAgentStatus.COMPLETED
                        if result.status == AgentStatus.COMPLETED
                        else SubAgentStatus.FAILED
                    )
                    record.answer = redact_text(result.final_answer or "")
                    record.sources = [redact_value(s.model_dump()) for s in sources]
                    if record.status == SubAgentStatus.FAILED and not record.answer:
                        record.error = "Sub-agent did not reach a completed state"
                    record.completed_at = datetime.now().isoformat()
                return record
            except Exception as exc:
                with session.lock:
                    record.status = SubAgentStatus.FAILED
                    record.error = redact_text(str(exc))
                    record.completed_at = datetime.now().isoformat()
                return record

        future = session.executor.submit(_worker)
        with session.lock:
            session.futures[agent_id] = future

        return ToolResult(
            success=True,
            data={
                "agent_id": agent_id,
                "task_id": task_id,
                "status": SubAgentStatus.RUNNING.value,
            },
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
                    "role": record.role,
                    "specialist_type": record.specialist_type,
                    "status": record.status.value,
                    "task_id": record.task_id,
                    "started_at": record.started_at,
                    "completed_at": record.completed_at,
                    "error": redact_text(record.error) if record.error else record.error,
                    "has_answer": bool(record.answer),
                    "source_count": len(record.sources),
                },
            )

    @staticmethod
    def wait_for_agent(
        session: DeepAgentSession,
        agent_id: Optional[str] = None,
        agent_ids: Optional[List[str]] = None,
        timeout_seconds: float = 60.0,
    ) -> ToolResult:
        """Wait for one or more delegated sub-agents to complete."""
        targets: List[str] = []
        if agent_id:
            targets.append(agent_id)
        if agent_ids:
            targets.extend(aid for aid in agent_ids if aid not in targets)

        with session.lock:
            if not targets:
                targets = [
                    aid
                    for aid, rec in session.sub_agents.items()
                    if rec.status == SubAgentStatus.RUNNING
                ]
            futures = [session.futures[aid] for aid in targets if aid in session.futures]

        if not targets:
            return ToolResult(success=True, data={"completed": [], "pending": []})

        budget_rem = remaining_seconds(session.deadline) if session.deadline else None
        effective_timeout = float(timeout_seconds)
        if budget_rem is not None:
            effective_timeout = max(0.1, min(effective_timeout, budget_rem))

        if futures:
            wait(futures, timeout=effective_timeout)

        completed: List[Dict[str, Any]] = []
        pending: List[str] = []
        with session.lock:
            for aid in targets:
                rec = session.sub_agents.get(aid)
                if rec is None:
                    continue
                if rec.status in (SubAgentStatus.COMPLETED, SubAgentStatus.FAILED):
                    completed.append(
                        {
                            "agent_id": aid,
                            "status": rec.status.value,
                            "error": rec.error,
                            "source_count": len(rec.sources),
                        }
                    )
                else:
                    pending.append(aid)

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
        """Collect, validate, and consolidate a sub-agent's findings into SharedMemory."""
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
            try:
                st = SpecialistType(record.specialist_type)
            except ValueError:
                st = SpecialistType.GENERAL

            safe_answer = redact_text(record.answer or "")
            safe_error = redact_text(record.error) if record.error else record.error
            safe_sources = [redact_value(s.model_dump()) for s in sources]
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
                "shared_findings_added": added_findings,
                "validation": validation_summary,
            },
            error=safe_error,
        )
