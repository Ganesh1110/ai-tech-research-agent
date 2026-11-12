"""Phase 7 P2.1 — Dependency-aware Parallel Task Scheduler for Deep Agent."""

from __future__ import annotations

import time
import uuid
from concurrent.futures import FIRST_COMPLETED, Future, ThreadPoolExecutor, wait
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Dict, List, Optional, Set

import app.database.db as db_module
from app.agent.agent import AutonomousAgent
from app.agent.deadline import remaining_seconds
from app.agent.deep_permissions import intersect_policies
from app.agent.deep_state import (
    DeepAgentSession,
    SubAgentRecord,
    SubAgentStatus,
    TodoItem,
    TodoStatus,
    get_ready_todos,
)
from app.agent.deep_tools.subagents import _normalize_sources
from app.agent.orchestration.schemas import SpecialistType
from app.agent.orchestration.shared_memory import SharedFinding
from app.agent.schemas import AgentStatus
from app.database.models import DeepAgentTodo
from app.security.secret_redaction import redact_text


@dataclass
class SchedulerResult:
    executed_count: int = 0
    completed_ids: List[str] = field(default_factory=list)
    failed_ids: List[str] = field(default_factory=list)
    blocked_ids: List[str] = field(default_factory=list)
    retried_ids: List[str] = field(default_factory=list)
    cancelled: bool = False
    budget_stopped: bool = False
    duration_seconds: float = 0.0

    def to_dict(self) -> Dict[str, Any]:
        return {
            "executed_count": self.executed_count,
            "completed_ids": list(self.completed_ids),
            "failed_ids": list(self.failed_ids),
            "blocked_ids": list(self.blocked_ids),
            "retried_ids": list(self.retried_ids),
            "cancelled": self.cancelled,
            "budget_stopped": self.budget_stopped,
            "duration_seconds": round(self.duration_seconds, 3),
        }


def reclaim_expired_leases(run_id: str) -> int:
    """Reset in_progress todos whose lease_expires_at has passed back to pending."""
    now = datetime.now(timezone.utc)
    try:
        with db_module.SessionLocal() as db:
            reclaimed = (
                db.query(DeepAgentTodo)
                .filter(
                    DeepAgentTodo.run_id == run_id,
                    DeepAgentTodo.status == TodoStatus.IN_PROGRESS.value,
                    DeepAgentTodo.lease_expires_at.isnot(None),
                    DeepAgentTodo.lease_expires_at <= now,
                )
                .update(
                    {
                        "status": TodoStatus.PENDING.value,
                        "claimed_by": None,
                        "lease_expires_at": None,
                    },
                    synchronize_session=False,
                )
            )
            db.commit()
            return int(reclaimed or 0)
    except Exception:
        return 0


def claim_todo_fenced(
    run_id: str,
    todo_id: str,
    worker_id: str,
    lease_seconds: int = 120,
) -> tuple[Optional[bool], int]:
    """Atomically claim a pending todo and return (claimed_status, fencing_token)."""
    now = datetime.now(timezone.utc)
    lease_until = now + timedelta(seconds=max(1, int(lease_seconds)))
    try:
        with db_module.SessionLocal() as db:
            exists = (
                db.query(DeepAgentTodo.id)
                .filter(
                    DeepAgentTodo.run_id == run_id,
                    DeepAgentTodo.todo_id == todo_id,
                )
                .first()
            )
            if exists is None:
                return None, 0

            updated = (
                db.query(DeepAgentTodo)
                .filter(
                    DeepAgentTodo.run_id == run_id,
                    DeepAgentTodo.todo_id == todo_id,
                    DeepAgentTodo.status == TodoStatus.PENDING.value,
                )
                .update(
                    {
                        "status": TodoStatus.IN_PROGRESS.value,
                        "claimed_by": worker_id,
                        "lease_expires_at": lease_until,
                        "attempt_count": DeepAgentTodo.attempt_count + 1,
                        "fencing_token": DeepAgentTodo.fencing_token + 1,
                    },
                    synchronize_session=False,
                )
            )
            db.commit()
            if updated != 1:
                return False, 0

            row = (
                db.query(DeepAgentTodo.fencing_token)
                .filter(
                    DeepAgentTodo.run_id == run_id,
                    DeepAgentTodo.todo_id == todo_id,
                    DeepAgentTodo.claimed_by == worker_id,
                )
                .first()
            )
            token = int(row[0]) if row else 1
            return True, token
    except Exception:
        return None, 0


def claim_todo_db(
    run_id: str,
    todo_id: str,
    worker_id: str,
    lease_seconds: int = 120,
) -> Optional[bool]:
    """Atomically claim a pending DeepAgentTodo row in DB."""
    claimed, _ = claim_todo_fenced(run_id, todo_id, worker_id, lease_seconds)
    return claimed


def update_todo_fenced(
    run_id: str,
    todo_id: str,
    worker_id: str,
    fencing_token: int,
    status: TodoStatus,
    notes: str = "",
) -> bool:
    """Update todo status only if worker_id and fencing_token still match the active lease."""
    try:
        with db_module.SessionLocal() as db:
            updated = (
                db.query(DeepAgentTodo)
                .filter(
                    DeepAgentTodo.run_id == run_id,
                    DeepAgentTodo.todo_id == todo_id,
                    DeepAgentTodo.claimed_by == worker_id,
                    DeepAgentTodo.fencing_token == fencing_token,
                )
                .update(
                    {
                        "status": status.value,
                        "notes": notes,
                        "claimed_by": None,
                        "lease_expires_at": None,
                        "updated_at": datetime.now().isoformat(),
                    },
                    synchronize_session=False,
                )
            )
            db.commit()
            return updated == 1
    except Exception:
        return False


def _update_todo_db_status(
    run_id: str,
    todo_id: str,
    status: TodoStatus,
    notes: str = "",
) -> None:
    try:
        with db_module.SessionLocal() as db:
            db.query(DeepAgentTodo).filter(
                DeepAgentTodo.run_id == run_id,
                DeepAgentTodo.todo_id == todo_id,
            ).update(
                {
                    "status": status.value,
                    "notes": notes,
                    "claimed_by": None,
                    "lease_expires_at": None,
                    "updated_at": datetime.now().isoformat(),
                },
                synchronize_session=False,
            )
            db.commit()
    except Exception:
        pass


class ParallelTaskScheduler:
    """Dependency-aware concurrent DAG scheduler with atomic claiming, leases, retries, and failure propagation."""

    def __init__(
        self,
        session: DeepAgentSession,
        max_concurrency: int = 3,
        lease_seconds: int = 120,
        max_attempts: int = 2,
        reserved_tokens_per_task: int = 500,
        agent_factory: Optional[Callable[[], AutonomousAgent]] = None,
    ):
        self.session = session
        self.max_concurrency = max(1, int(max_concurrency))
        self.lease_seconds = max(5, int(lease_seconds))
        self.max_attempts = max(1, int(max_attempts))
        self.reserved_tokens_per_task = max(0, int(reserved_tokens_per_task))
        self.agent_factory = agent_factory
        self._cancelled = False
        self._attempts: Dict[str, int] = {}

    def cancel(self) -> None:
        self._cancelled = True

    def _claim_next_ready(self) -> Optional[TodoItem]:
        reclaim_expired_leases(self.session.run_id)
        with self.session.lock:
            ready = get_ready_todos(self.session)
            for candidate in ready:
                worker_id = f"sched-{uuid.uuid4().hex[:8]}"
                db_claim, db_token = claim_todo_fenced(
                    run_id=self.session.run_id,
                    todo_id=candidate.id,
                    worker_id=worker_id,
                    lease_seconds=self.lease_seconds,
                )
                if db_claim is False:
                    continue
                candidate.status = TodoStatus.IN_PROGRESS
                candidate.assigned_agent_id = worker_id
                candidate.fencing_token = (
                    db_token if db_claim is True else (candidate.fencing_token + 1)
                )
                candidate.updated_at = datetime.now().isoformat()
                self._attempts[candidate.id] = self._attempts.get(candidate.id, 0) + 1
                return candidate
        return None

    def _propagate_failure(self, failed_id: str, result: SchedulerResult) -> None:
        """Mark downstream pending todos depending on failed_id as BLOCKED (transitively)."""
        with self.session.lock:
            if not self.session.plan:
                return
            blocked_roots: Set[str] = {failed_id}
            changed = True
            while changed:
                changed = False
                for todo in self.session.plan.todos:
                    if todo.status == TodoStatus.PENDING and any(
                        dep in blocked_roots for dep in todo.dependencies
                    ):
                        todo.status = TodoStatus.BLOCKED
                        todo.notes = f"Blocked by failed dependency '{failed_id}'"
                        todo.updated_at = datetime.now().isoformat()
                        blocked_roots.add(todo.id)
                        if todo.id not in result.blocked_ids:
                            result.blocked_ids.append(todo.id)
                        _update_todo_db_status(
                            self.session.run_id,
                            todo.id,
                            TodoStatus.BLOCKED,
                            todo.notes,
                        )
                        changed = True

    def _default_task_runner(self, todo: TodoItem, worker_id: str) -> str:
        """Execute a TodoItem using an AutonomousAgent and store findings in SharedMemory."""
        t0 = time.monotonic()
        effective_policy = intersect_policies(self.session.permission_policy)
        worker = (
            self.agent_factory()
            if self.agent_factory is not None
            else AutonomousAgent(
                model=self.session.model,
                base_url=self.session.base_url,
                enable_web_search=self.session.enable_web_search,
                search_engines=self.session.search_engines,
                permission_policy=effective_policy,
                usage_tracker=self.session.usage_tracker,
                agent_id=worker_id,
                task_id=todo.id,
            )
        )
        if getattr(worker, "permission_policy", None) is None:
            worker.permission_policy = effective_policy
        if getattr(worker, "usage_tracker", None) is None and hasattr(worker, "usage_tracker"):
            worker.usage_tracker = self.session.usage_tracker
        if hasattr(worker, "agent_id") and getattr(worker, "agent_id", None) == "autonomous_agent":
            worker.agent_id = worker_id
        if hasattr(worker, "task_id") and getattr(worker, "task_id", None) is None:
            worker.task_id = todo.id

        with self.session.lock:
            sub_rec = SubAgentRecord(
                agent_id=worker_id,
                role=todo.title,
                specialist_type=SpecialistType.GENERAL.value,
                status=SubAgentStatus.RUNNING,
                objective=todo.description or todo.title,
                started_at=datetime.now().isoformat(),
            )
            self.session.sub_agents[worker_id] = sub_rec

        prompt = f"TASK: {todo.title}\n{todo.description}".strip()
        res = worker.run(objective=prompt, deadline=self.session.deadline)
        if res.status != AgentStatus.COMPLETED:
            with self.session.lock:
                sub_rec.status = SubAgentStatus.FAILED
                sub_rec.error = "Worker did not complete"
                sub_rec.completed_at = datetime.now().isoformat()
            raise RuntimeError(f"Task '{todo.id}' did not reach COMPLETED state")

        sources = _normalize_sources(res.sources)
        with self.session.lock:
            # P1.1 fencing: do not mutate shared sub-agent state or shared memory if lease was reclaimed
            if todo.assigned_agent_id != worker_id:
                raise RuntimeError(f"Stale worker '{worker_id}' fenced for task '{todo.id}'")
            sub_rec.status = SubAgentStatus.COMPLETED
            sub_rec.answer = res.final_answer or ""
            sub_rec.sources = [s.model_dump() for s in sources]
            sub_rec.completed_at = datetime.now().isoformat()

            for idx, src in enumerate(sources, start=1):
                self.session.shared_memory.add_finding(
                    SharedFinding(
                        finding_id=f"{worker_id}-f{idx}",
                        specialist_type=SpecialistType.GENERAL,
                        source_url=src.url,
                        title=src.title,
                        summary=src.snippet or "",
                        relevance_score=src.relevance_score,
                        contributed_by=worker_id,
                    )
                )

        if (
            self.session.usage_tracker is not None
            and not getattr(worker, "_recorded_usage_to_tracker", False)
        ):
            worker_model = getattr(worker, "model", None) or self.session.model or ""
            worker_base = getattr(worker, "base_url", None) or self.session.base_url or ""
            self.session.usage_tracker.record_llm_call(
                step_number=0,
                agent_id=worker_id,
                provider="local"
                if "127.0.0.1" in worker_base or "localhost" in worker_base
                else "hosted",
                model=worker_model,
                operation="parallel_task",
                latency_ms=(time.monotonic() - t0) * 1000.0,
                response_data=getattr(worker, "last_response_data", None),
                prompt_text=prompt,
                reply_text=res.final_answer or "",
                task_id=todo.id,
            )

        return res.final_answer or "Completed"

    def run(
        self,
        task_runner: Optional[Callable[[TodoItem, str], str]] = None,
    ) -> SchedulerResult:
        """Execute all unblocked tasks in the todo DAG concurrently up to max_concurrency."""
        t_start = time.monotonic()
        result = SchedulerResult()
        runner = task_runner or self._default_task_runner
        in_flight: Dict[Future, tuple[TodoItem, int, str, int]] = {}

        with ThreadPoolExecutor(max_workers=self.max_concurrency) as pool:
            while not self._cancelled:
                if self.session.deadline is not None and remaining_seconds(self.session.deadline) <= 0.5:
                    result.cancelled = True
                    break

                # Fill concurrency slots with ready tasks
                while len(in_flight) < self.max_concurrency and not self._cancelled:
                    res_id: Optional[str] = None
                    if self.session.usage_tracker is not None:
                        res_id = f"sched-{uuid.uuid4().hex[:12]}"
                        budget_err = self.session.usage_tracker.reserve_budget(
                            estimated_tokens=self.reserved_tokens_per_task,
                            reservation_id=res_id,
                        )
                        if budget_err:
                            result.budget_stopped = True
                            break
                    todo = self._claim_next_ready()
                    if todo is None:
                        if self.session.usage_tracker is not None:
                            self.session.usage_tracker.release_reservation(
                                estimated_tokens=self.reserved_tokens_per_task,
                                reservation_id=res_id,
                            )
                        break

                    worker_id = todo.assigned_agent_id or f"sched-{todo.id}"
                    fence_token = todo.fencing_token
                    reserved = self.reserved_tokens_per_task if self.session.usage_tracker is not None else 0

                    def _exec(
                        t: TodoItem = todo,
                        w_id: str = worker_id,
                        res_tok: int = reserved,
                        rid: Optional[str] = res_id,
                    ) -> str:
                        try:
                            return runner(t, w_id)
                        finally:
                            if self.session.usage_tracker is not None and res_tok > 0:
                                self.session.usage_tracker.reconcile_reservation(
                                    reserved_tokens=res_tok,
                                    reservation_id=rid,
                                )

                    fut = pool.submit(_exec)
                    in_flight[fut] = (todo, reserved, worker_id, fence_token)

                if not in_flight:
                    break

                wait_timeout = None
                if self.session.deadline is not None:
                    wait_timeout = max(0.05, remaining_seconds(self.session.deadline))
                done, _ = wait(
                    list(in_flight.keys()),
                    timeout=wait_timeout,
                    return_when=FIRST_COMPLETED,
                )
                if not done:
                    result.cancelled = True
                    break

                for fut in done:
                    todo, _, worker_id, fence_token = in_flight.pop(fut)
                    result.executed_count += 1
                    try:
                        note = fut.result()
                        stale_rejected = False
                        with self.session.lock:
                            if (
                                todo.assigned_agent_id != worker_id
                                or todo.fencing_token != fence_token
                            ):
                                stale_rejected = True
                            else:
                                todo.status = TodoStatus.COMPLETED
                                todo.notes = redact_text(str(note or "Completed"))[:500]
                                todo.updated_at = datetime.now().isoformat()
                        if not stale_rejected:
                            update_todo_fenced(
                                self.session.run_id,
                                todo.id,
                                worker_id,
                                fence_token,
                                TodoStatus.COMPLETED,
                                todo.notes,
                            )
                            result.completed_ids.append(todo.id)
                    except Exception as exc:
                        attempts = self._attempts.get(todo.id, 1)
                        if attempts < self.max_attempts and not self._cancelled:
                            with self.session.lock:
                                if (
                                    todo.assigned_agent_id == worker_id
                                    and todo.fencing_token == fence_token
                                ):
                                    todo.status = TodoStatus.PENDING
                                    todo.notes = redact_text(
                                        f"Retry scheduled after error: {exc}"
                                    )[:500]
                                    todo.updated_at = datetime.now().isoformat()
                            update_todo_fenced(
                                self.session.run_id,
                                todo.id,
                                worker_id,
                                fence_token,
                                TodoStatus.PENDING,
                                todo.notes,
                            )
                            result.retried_ids.append(todo.id)
                        else:
                            with self.session.lock:
                                if (
                                    todo.assigned_agent_id == worker_id
                                    and todo.fencing_token == fence_token
                                ):
                                    todo.status = TodoStatus.BLOCKED
                                    todo.notes = redact_text(
                                        f"Failed after {attempts} attempt(s): {exc}"
                                    )[:500]
                                    todo.updated_at = datetime.now().isoformat()
                            update_todo_fenced(
                                self.session.run_id,
                                todo.id,
                                worker_id,
                                fence_token,
                                TodoStatus.BLOCKED,
                                todo.notes,
                            )
                            result.failed_ids.append(todo.id)
                            self._propagate_failure(todo.id, result)

            if self._cancelled or result.cancelled:
                for fut in list(in_flight.keys()):
                    fut.cancel()

        result.duration_seconds = time.monotonic() - t_start
        return result
