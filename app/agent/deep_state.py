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

from app.agent.orchestration.shared_memory import SharedMemory
from app.agent.schemas import AgentStatus, AgentStep
from app.config import settings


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
    dependencies: List[str] = Field(default_factory=list)
    notes: str = ""
    updated_at: str = Field(default_factory=lambda: datetime.now().isoformat())


class ExecutionPlan(BaseModel):
    plan_id: str = Field(default_factory=lambda: f"plan-{uuid.uuid4().hex[:8]}")
    objective: str
    strategy: str = ""
    success_criteria: str = ""
    revision: int = 1
    todos: List[TodoItem] = Field(default_factory=list)
    history: List[str] = Field(default_factory=list)
    created_at: str = Field(default_factory=lambda: datetime.now().isoformat())
    updated_at: str = Field(default_factory=lambda: datetime.now().isoformat())


class SubAgentStatus(str, Enum):
    IDLE = "idle"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"


class SubAgentRecord(BaseModel):
    agent_id: str
    role: str
    specialist_type: str = "general"
    instructions: str = ""
    status: SubAgentStatus = SubAgentStatus.IDLE
    task_id: Optional[str] = None
    objective: Optional[str] = None
    answer: Optional[str] = None
    sources: List[Dict[str, Any]] = Field(default_factory=list)
    error: Optional[str] = None
    started_at: Optional[str] = None
    completed_at: Optional[str] = None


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
    ):
        self.run_id: str = f"deep-{uuid.uuid4().hex[:10]}"
        root = Path(workspace_root or settings.AGENT_WORKSPACE_DIR).expanduser().resolve()
        root.mkdir(parents=True, exist_ok=True)
        self.workspace_root: Path = root

        self.max_subagents: int = max_subagents or settings.DEEP_AGENT_MAX_SUBAGENTS
        self.model = model
        self.base_url = base_url
        self.enable_web_search = enable_web_search
        self.search_engines = search_engines
        self.deadline = deadline

        self.lock = threading.RLock()
        self.plan: Optional[ExecutionPlan] = None
        self.shared_memory = SharedMemory()
        self.sub_agents: Dict[str, SubAgentRecord] = {}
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
                for idx, f in enumerate(findings[:10], start=1):
                    lines.append(f"  [{idx}] {f.title} ({f.source_url})")

            if self.artifacts_written:
                lines.append(f"WORKSPACE ARTIFACTS: {', '.join(self.artifacts_written)}")

            return "\n".join(lines)

    def close(self) -> None:
        with self.lock:
            for fut in self.futures.values():
                if not fut.done():
                    fut.cancel()
        self.executor.shutdown(wait=False, cancel_futures=True)
