"""Thread-safe run state and schemas for the Deep Agent architecture."""

from __future__ import annotations

import threading
import uuid
from concurrent.futures import Future, ThreadPoolExecutor
from datetime import datetime
from enum import Enum
from pathlib import Path
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field

from app.agent.deep_approvals import ApprovalPolicy, list_approvals
from app.agent.deep_permissions import PermissionPolicy
from app.agent.orchestration.shared_memory import SharedMemory
from app.agent.schemas import AgentStatus, AgentStep
from app.config import settings
from app.security.secret_redaction import redact_text, redact_url, redact_value


class TodoStatus(str, Enum):
    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    BLOCKED = "blocked"
    CANCELLED = "cancelled"


class TodoItem(BaseModel):
    id: str
    title: str
    description: str = ""
    status: TodoStatus = TodoStatus.PENDING
    priority: int = 1
    assigned_agent_id: Optional[str] = None
    fencing_token: int = 0
    dependencies: List[str] = Field(default_factory=list)
    notes: str = ""
    updated_at: str = Field(default_factory=lambda: datetime.now().isoformat())


class ExecutionPlan(BaseModel):
    plan_id: str = Field(default_factory=lambda: f"plan-{uuid.uuid4().hex[:8]}")
    objective: str
    strategy: str = ""
    success_criteria: str = ""
    revision: int = 1
    replan_count: int = 0
    todos: List[TodoItem] = Field(default_factory=list)
    history: List[str] = Field(default_factory=list)
    created_at: str = Field(default_factory=lambda: datetime.now().isoformat())
    updated_at: str = Field(default_factory=lambda: datetime.now().isoformat())


class SubAgentStatus(str, Enum):
    IDLE = "idle"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class SubAgentRecord(BaseModel):
    agent_id: str
    role: str
    specialist_type: str = "general"
    instructions: str = ""
    permission_profile: Optional[str] = None
    allowed_tools: Optional[List[str]] = None
    denied_tools: List[str] = Field(default_factory=list)
    parent_agent_id: Optional[str] = None
    depth: int = 0
    delegation_rationale: str = ""
    acceptance_criteria: List[str] = Field(default_factory=list)
    context_policy: str = "isolated"
    expected_output_format: str = "structured"
    dependencies: List[str] = Field(default_factory=list)
    max_tokens: Optional[int] = None
    max_cost_usd: Optional[float] = None
    max_execution_seconds: Optional[float] = None
    status: SubAgentStatus = SubAgentStatus.IDLE
    task_id: Optional[str] = None
    objective: Optional[str] = None
    answer: Optional[str] = None
    sources: List[Dict[str, Any]] = Field(default_factory=list)
    structured_result: Optional[Dict[str, Any]] = None
    accepted: Optional[bool] = None
    collected: bool = False
    recovered: bool = False
    error: Optional[str] = None
    started_at: Optional[str] = None
    completed_at: Optional[str] = None
    cancelled_at: Optional[str] = None
    duration_ms: Optional[float] = None


class DeepAgentResult(BaseModel):
    run_id: str
    objective: str
    status: AgentStatus
    final_answer: Optional[str] = None
    plan: Optional[ExecutionPlan] = None
    todos: List[TodoItem] = Field(default_factory=list)
    sub_agents: List[SubAgentRecord] = Field(default_factory=list)
    sources: List[Any] = Field(default_factory=list)
    workspace_artifacts: List[str] = Field(default_factory=list)
    pending_approvals: List[Dict[str, Any]] = Field(default_factory=list)
    steps: List[AgentStep] = Field(default_factory=list)
    total_steps: int = 0
    completed_at: Optional[str] = None
    metrics: Optional[Dict[str, Any]] = None


class DeepAgentSession:
    """Run-scoped thread-safe state shared across the 16 Deep Agent tools."""

    def __init__(
        self,
        workspace_root: Optional[Path | str] = None,
        max_subagents: Optional[int] = None,
        model: Optional[str] = None,
        base_url: Optional[str] = None,
        enable_web_search: bool = True,
        search_engines: Optional[List[str]] = None,
        deadline: Optional[float] = None,
        permission_policy: Optional[PermissionPolicy] = None,
        approval_policy: Optional[ApprovalPolicy] = None,
        project_id: str = "default",
        memory_context: str = "",
        subagent_model: Optional[str] = None,
        subagent_base_url: Optional[str] = None,
    ):
        self.run_id: str = f"deep-{uuid.uuid4().hex[:10]}"
        root = Path(workspace_root or settings.AGENT_WORKSPACE_DIR).expanduser().resolve()
        root.mkdir(parents=True, exist_ok=True)
        self.workspace_root: Path = root

        self.max_subagents: int = max_subagents or settings.DEEP_AGENT_MAX_SUBAGENTS
        self.max_delegation_depth: int = 2
        self.max_concurrent_subagents: int = min(self.max_subagents, 4)
        self.model = model
        self.base_url = base_url
        self.subagent_model = subagent_model or model
        self.subagent_base_url = subagent_base_url or base_url
        self.enable_web_search = enable_web_search
        self.search_engines = search_engines
        self.deadline = deadline
        self.permission_policy = permission_policy or PermissionPolicy(profile="full")
        self.approval_policy = approval_policy or ApprovalPolicy()
        self.project_id = project_id or "default"
        self.memory_context = memory_context
        self.usage_tracker: Optional[Any] = None

        self.lock = threading.RLock()
        self.plan: Optional[ExecutionPlan] = None
        self.shared_memory = SharedMemory()
        self.sub_agents: Dict[str, SubAgentRecord] = {}
        self.cancelled_agents: set[str] = set()
        self.futures: Dict[str, Future] = {}
        self.artifacts_written: List[str] = []
        self.executor = ThreadPoolExecutor(max_workers=self.max_subagents)

    def record_artifact(self, rel_path: str) -> None:
        with self.lock:
            if rel_path not in self.artifacts_written:
                self.artifacts_written.append(rel_path)

    def snapshot_context(self) -> str:
        """Render concise plan, todo, and sub-agent status for the LLM prompt."""
        with self.lock:
            lines: List[str] = []
            if self.plan:
                lines.append(
                    f"PLAN (rev {self.plan.revision}): {self.plan.strategy or self.plan.objective}"
                )
                if self.plan.success_criteria:
                    lines.append(f"SUCCESS CRITERIA: {self.plan.success_criteria}")
                if self.plan.todos:
                    lines.append("TODOS:")
                    for t in self.plan.todos:
                        assignee = f" @{t.assigned_agent_id}" if t.assigned_agent_id else ""
                        lines.append(f"  - [{t.status.value}] {t.id}: {t.title}{assignee}")
                else:
                    lines.append("TODOS: (none yet)")
            else:
                lines.append("PLAN: (not created yet — call create_plan first)")

            if self.sub_agents:
                lines.append("SUB-AGENTS:")
                for rec in self.sub_agents.values():
                    lines.append(
                        f"  - {rec.agent_id} ({rec.specialist_type}, {rec.role}): {rec.status.value}"
                    )

            findings = self.shared_memory.all_findings()
            if findings:
                lines.append(f"SHARED MEMORY FINDINGS: {len(findings)} collected")
                for idx, f in enumerate(findings[-5:], start=1):
                    lines.append(
                        f"  [{idx}] {redact_text(f.title)[:50]} ({redact_url(f.source_url)[:35]})"
                    )

            if self.artifacts_written:
                lines.append(f"WORKSPACE ARTIFACTS: {', '.join(self.artifacts_written)}")

            ready = get_ready_todos(self)
            if ready:
                lines.append(
                    "READY TODOS (unblocked, can run in parallel): "
                    + ", ".join(t.id for t in ready)
                )

            if self.plan and self.plan.todos and any(t.dependencies for t in self.plan.todos):
                from app.agent.deep_planning import compute_critical_path, execution_waves

                waves = execution_waves(self.plan.todos)
                crit = compute_critical_path(self.plan.todos)
                if waves:
                    waves_str = " -> ".join("[" + ", ".join(w) + "]" for w in waves)
                    lines.append(f"DAG WAVES: {waves_str}")
                if crit:
                    lines.append(f"CRITICAL PATH: {' -> '.join(crit)}")

            if self.memory_context:
                lines.append(self.memory_context)

            return "\n".join(lines)

    def close(self) -> None:
        with self.lock:
            for fut in self.futures.values():
                if not fut.done():
                    fut.cancel()
        self.executor.shutdown(wait=False, cancel_futures=True)


def persist_deep_agent_result(result: DeepAgentResult) -> bool:
    """Persist a DeepAgentResult and its todos to the database. Returns True on success."""
    try:
        import app.database.db as db_module
        from app.database.models import DeepAgentRun, DeepAgentTodo

        with db_module.SessionLocal() as db:
            run_row = db.get(DeepAgentRun, result.run_id)
            if run_row is None:
                run_row = DeepAgentRun(
                    run_id=result.run_id,
                    objective=result.objective,
                )
                db.add(run_row)

            run_row.status = result.status.value
            run_row.total_steps = result.total_steps
            run_row.final_answer = redact_text(result.final_answer or "")
            run_row.plan_json = redact_value(result.plan.model_dump()) if result.plan else None
            run_row.sub_agents_json = [
                redact_value(sa.model_dump()) for sa in result.sub_agents
            ]
            run_row.sources_json = [
                redact_url(s) if isinstance(s, str) else redact_value(s)
                for s in (result.sources or [])
            ]
            run_row.workspace_artifacts_json = list(result.workspace_artifacts or [])
            run_row.completed_at = result.completed_at

            db.query(DeepAgentTodo).filter(
                DeepAgentTodo.run_id == result.run_id
            ).delete()
            for todo in result.todos:
                db.add(
                    DeepAgentTodo(
                        run_id=result.run_id,
                        todo_id=todo.id,
                        title=redact_text(todo.title),
                        description=redact_text(todo.description),
                        status=todo.status.value,
                        priority=todo.priority,
                        assigned_agent_id=todo.assigned_agent_id,
                        dependencies_json=list(todo.dependencies or []),
                        notes=redact_text(todo.notes or ""),
                        updated_at=todo.updated_at,
                    )
                )
            db.commit()
        return True
    except Exception:
        return False


def load_deep_agent_result(run_id: str) -> Optional[Dict[str, Any]]:
    """Load a persisted Deep Agent run and its todos by run_id."""
    import app.database.db as db_module
    from app.database.models import DeepAgentRun, DeepAgentTodo

    with db_module.SessionLocal() as db:
        run_row = db.get(DeepAgentRun, run_id)
        if run_row is None:
            return None
        todo_rows = (
            db.query(DeepAgentTodo)
            .filter(DeepAgentTodo.run_id == run_id)
            .order_by(DeepAgentTodo.id.asc())
            .all()
        )
        return {
            "run_id": run_row.run_id,
            "objective": redact_text(run_row.objective or ""),
            "status": run_row.status,
            "total_steps": run_row.total_steps,
            "final_answer": redact_text(run_row.final_answer or "")
            if run_row.final_answer is not None
            else None,
            "plan": redact_value(run_row.plan_json) if run_row.plan_json else None,
            "todos": [
                {
                    "id": t.todo_id,
                    "title": redact_text(t.title or ""),
                    "description": redact_text(t.description or ""),
                    "status": t.status,
                    "priority": t.priority,
                    "assigned_agent_id": t.assigned_agent_id,
                    "dependencies": list(t.dependencies_json or []),
                    "notes": redact_text(t.notes or "") if t.notes is not None else None,
                    "updated_at": t.updated_at,
                }
                for t in todo_rows
            ],
            "sub_agents": redact_value(list(run_row.sub_agents_json or [])),
            "sources": [
                redact_url(s) if isinstance(s, str) else redact_value(s)
                for s in (run_row.sources_json or [])
            ],
            "workspace_artifacts": list(run_row.workspace_artifacts_json or []),
            "approvals": list_approvals(run_id=run_row.run_id),
            "pending_approvals": list_approvals(run_id=run_row.run_id, status="awaiting_approval"),
            "completed_at": run_row.completed_at,
        }


def list_deep_agent_runs(
    limit: int = 50,
    offset: int = 0,
    status: Optional[str] = None,
) -> Dict[str, Any]:
    """List persisted Deep Agent execution runs with status and metadata."""
    import app.database.db as db_module
    from app.database.models import DeepAgentRun

    with db_module.SessionLocal() as db:
        query = db.query(DeepAgentRun)
        if status:
            query = query.filter(DeepAgentRun.status == status)
        total = query.count()
        runs = (
            query.order_by(DeepAgentRun.created_at.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )
        return {
            "total": total,
            "runs": [
                {
                    "run_id": r.run_id,
                    "objective": redact_text(r.objective or ""),
                    "status": r.status,
                    "total_steps": r.total_steps,
                    "has_final_answer": bool(r.final_answer),
                    "sub_agents_count": len(r.sub_agents_json or []) if isinstance(r.sub_agents_json, list) else 0,
                    "artifacts_count": len(r.workspace_artifacts_json or []) if isinstance(r.workspace_artifacts_json, list) else 0,
                    "sources_count": len(r.sources_json or []) if isinstance(r.sources_json, list) else 0,
                    "created_at": r.created_at.isoformat() if r.created_at else None,
                    "completed_at": r.completed_at.isoformat() if r.completed_at else None,
                }
                for r in runs
            ],
        }


def restore_session_from_run(session: DeepAgentSession, run_id: str) -> bool:
    """Restore plan, todos, and workspace artifacts from a persisted run into session."""
    saved = load_deep_agent_result(run_id)
    if saved is None:
        return False

    with session.lock:
        session.run_id = run_id
        plan_data = saved.get("plan")
        todos_data = saved.get("todos") or []
        restored_todos = [
            TodoItem(
                id=t["id"],
                title=t["title"],
                description=t.get("description") or "",
                status=TodoStatus(t.get("status") or TodoStatus.PENDING.value),
                priority=int(t.get("priority") or 1),
                assigned_agent_id=t.get("assigned_agent_id"),
                notes=t.get("notes") or "",
                updated_at=t.get("updated_at") or datetime.now().isoformat(),
            )
            for t in todos_data
        ]
        if isinstance(plan_data, dict):
            plan_data_copy = dict(plan_data)
            plan_data_copy["todos"] = restored_todos
            session.plan = ExecutionPlan(**plan_data_copy)
        elif restored_todos:
            session.plan = ExecutionPlan(
                objective=saved.get("objective") or "",
                todos=restored_todos,
            )

        for rel in saved.get("workspace_artifacts") or []:
            session.record_artifact(rel)

        for sa_data in saved.get("sub_agents") or []:
            if isinstance(sa_data, dict) and sa_data.get("agent_id"):
                rec = SubAgentRecord(**sa_data)
                session.sub_agents[rec.agent_id] = rec
        if session.sub_agents:
            from app.agent.deep_subagents import recover_stale_subagents

            recover_stale_subagents(session.sub_agents, stale_seconds=0.0)

    return True


def recover_stale_deep_agent_runs(max_age_seconds: int = 1800) -> int:
    """Mark stale 'running' DeepAgentRun rows as 'interrupted' after server restarts."""
    from datetime import timedelta, timezone
    import app.database.db as db_module
    from app.database.models import DeepAgentRun

    cutoff = datetime.now(timezone.utc) - timedelta(seconds=max(1, int(max_age_seconds)))
    recovered = 0
    with db_module.SessionLocal() as db:
        stale_rows = (
            db.query(DeepAgentRun)
            .filter(DeepAgentRun.status.in_(("running", "executing")))
            .all()
        )
        for row in stale_rows:
            created = row.created_at
            if created is not None:
                if created.tzinfo is None:
                    created = created.replace(tzinfo=timezone.utc)
                if created <= cutoff:
                    row.status = "interrupted"
                    recovered += 1
        if recovered:
            db.commit()
    return recovered


def get_ready_todos(session: DeepAgentSession) -> List[TodoItem]:
    """Return pending todos whose dependency IDs are all completed."""
    with session.lock:
        if session.plan is None or not session.plan.todos:
            return []
        completed_ids = {
            t.id for t in session.plan.todos if t.status == TodoStatus.COMPLETED
        }
        return [
            t
            for t in session.plan.todos
            if t.status == TodoStatus.PENDING
            and all(dep in completed_ids for dep in t.dependencies)
        ]


def persist_checkpoint(
    session: DeepAgentSession,
    objective: str,
    total_steps: int,
    status: str = "running",
) -> bool:
    """Persist an in-progress checkpoint of the session's plan, todos, and artifacts."""
    with session.lock:
        snapshot = DeepAgentResult(
            run_id=session.run_id,
            objective=objective,
            status=AgentStatus(status) if status in {s.value for s in AgentStatus} else AgentStatus.EXECUTING,
            plan=session.plan,
            todos=list(session.plan.todos) if session.plan else [],
            sub_agents=list(session.sub_agents.values()),
            sources=[
                {
                    "title": f.title,
                    "url": f.source_url,
                    "snippet": f.summary,
                    "relevance_score": f.relevance_score,
                    "specialist": f.specialist_type.value,
                }
                for f in session.shared_memory.all_findings()
            ],
            workspace_artifacts=list(session.artifacts_written),
            total_steps=total_steps,
        )
    return persist_deep_agent_result(snapshot)
