"""5 Planning tools for the Deep Agent: create_plan, write_todos, update_todo, get_todos, revise_plan."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from app.agent.deep_planning import (
    decompose_task,
    optimize_dependencies,
    validate_dag,
)
from app.agent.deep_state import (
    DeepAgentSession,
    ExecutionPlan,
    TodoItem,
    TodoStatus,
)
from app.agent.tools import ToolResult


class PlanningTools:
    """Stateful planning and todo-list management tools scoped to a DeepAgentSession."""

    @staticmethod
    def create_plan(
        session: DeepAgentSession,
        objective: str,
        strategy: str = "",
        success_criteria: str = "",
    ) -> ToolResult:
        """Create the initial execution strategy for the current run."""
        if not objective or not objective.strip():
            return ToolResult(success=False, error="objective is required")

        with session.lock:
            existing_todos = session.plan.todos if session.plan else []
            plan = ExecutionPlan(
                objective=objective.strip(),
                strategy=strategy.strip(),
                success_criteria=success_criteria.strip(),
                todos=existing_todos,
                history=[f"rev 1: created plan ({datetime.now().isoformat()})"],
            )
            session.plan = plan
            return ToolResult(success=True, data=plan.model_dump())

    @staticmethod
    def write_todos(
        session: DeepAgentSession,
        todos: Optional[Any] = None,
        tasks: Optional[Any] = None,
        items: Optional[Any] = None,
        replace: bool = False,
        **kwargs,
    ) -> ToolResult:
        """Break work into structured todo tasks with fault-tolerant parsing."""
        raw_list = todos if todos is not None else (tasks if tasks is not None else items)
        if raw_list is None:
            return ToolResult(success=False, error="write_todos requires a 'todos' list")
        if isinstance(raw_list, dict):
            raw_list = [raw_list]
        elif not isinstance(raw_list, list):
            raw_list = [raw_list]

        if not raw_list:
            return ToolResult(success=False, error="todos list cannot be empty")

        def _parse_priority(raw_priority: Any) -> int:
            if isinstance(raw_priority, (int, float)):
                return int(raw_priority)
            if isinstance(raw_priority, str):
                val = raw_priority.strip().lower()
                if val.isdigit():
                    return int(val)
                if any(w in val for w in ("high", "urgent", "p0", "p1")):
                    return 1
                if any(w in val for w in ("med", "p2")):
                    return 2
                if any(w in val for w in ("low", "p3")):
                    return 3
            return 1

        def _parse_dependencies(raw_deps: Any) -> List[str]:
            if isinstance(raw_deps, list):
                return [str(d) for d in raw_deps if d is not None]
            if isinstance(raw_deps, (str, int)):
                return [str(raw_deps)]
            return []

        with session.lock:
            if session.plan is None:
                session.plan = ExecutionPlan(objective="Research & execution plan")

            new_items: List[TodoItem] = []
            base_idx = 0 if replace else len(session.plan.todos)

            for offset, raw in enumerate(raw_list, start=1):
                if isinstance(raw, str):
                    item_data: Dict[str, Any] = {"title": raw}
                elif isinstance(raw, dict):
                    item_data = raw
                else:
                    item_data = {"title": str(raw)}

                title = str(
                    item_data.get("title")
                    or item_data.get("name")
                    or item_data.get("task")
                    or item_data.get("todo")
                    or item_data.get("description")
                    or f"Task {offset}"
                ).strip()

                raw_id = item_data.get("id")
                todo_id = str(raw_id) if raw_id is not None and str(raw_id).strip() else f"todo-{base_idx + offset}"
                raw_status = str(item_data.get("status") or TodoStatus.PENDING.value).lower()
                try:
                    status = TodoStatus(raw_status)
                except ValueError:
                    status = TodoStatus.PENDING

                new_items.append(
                    TodoItem(
                        id=todo_id,
                        title=title,
                        description=str(item_data.get("description") or ""),
                        status=status,
                        priority=_parse_priority(item_data.get("priority")),
                        assigned_agent_id=item_data.get("assigned_agent_id"),
                        dependencies=_parse_dependencies(item_data.get("dependencies")),
                        notes=str(item_data.get("notes") or ""),
                    )
                )

            previous_todos = list(session.plan.todos)
            if replace:
                session.plan.todos = new_items
            else:
                existing_ids = {t.id for t in session.plan.todos}
                for item in new_items:
                    if item.id in existing_ids:
                        item.id = f"{item.id}-{len(session.plan.todos) + 1}"
                    session.plan.todos.append(item)
                    existing_ids.add(item.id)

            dag_val = validate_dag(session.plan.todos)
            if not dag_val.valid:
                session.plan.todos = previous_todos
                return ToolResult(
                    success=False,
                    error=f"Invalid todo dependency cycle detected: {dag_val.cycles}",
                )

            dag_metrics = optimize_dependencies(session.plan.todos)
            session.plan.updated_at = datetime.now().isoformat()
            return ToolResult(
                success=True,
                data={
                    "count": len(session.plan.todos),
                    "todos": [t.model_dump() for t in session.plan.todos],
                    "waves": dag_metrics.waves,
                    "critical_path": dag_metrics.critical_path,
                    "removed_redundant_edges": [
                        list(e) for e in dag_metrics.removed_redundant_edges
                    ],
                },
            )

    @staticmethod
    def update_todo(
        session: DeepAgentSession,
        todo_id: Optional[Any] = None,
        id: Optional[Any] = None,
        task_id: Optional[Any] = None,
        status: Optional[str] = None,
        notes: Optional[str] = None,
        assigned_agent_id: Optional[str] = None,
        **kwargs,
    ) -> ToolResult:
        """Update status, notes, or assignee for a specific todo item with tolerant ID matching."""
        target_raw = todo_id if todo_id is not None else (id if id is not None else task_id)
        if target_raw is None:
            return ToolResult(success=False, error="update_todo requires 'todo_id'")
        target = str(target_raw).strip()

        with session.lock:
            if session.plan is None or not session.plan.todos:
                return ToolResult(success=False, error="No todos exist yet")

            matched_todo = None
            for todo in session.plan.todos:
                tid = str(todo.id).strip()
                if tid == target or tid == f"todo-{target}" or target == f"todo-{tid}" or tid.endswith(f"-{target}"):
                    matched_todo = todo
                    break

            if matched_todo is None and target.isdigit():
                idx = int(target) - 1
                if 0 <= idx < len(session.plan.todos):
                    matched_todo = session.plan.todos[idx]

            if matched_todo is None:
                return ToolResult(success=False, error=f"Todo '{target}' not found")

            todo = matched_todo
            if status is not None:
                status_str = str(status).strip().lower()
                try:
                    todo.status = TodoStatus(status_str)
                except ValueError:
                    if status_str in ("done", "finished", "success", "resolved"):
                        todo.status = TodoStatus.COMPLETED
                    elif status_str in ("doing", "working", "started", "active"):
                        todo.status = TodoStatus.IN_PROGRESS
                    else:
                        todo.status = TodoStatus.PENDING

            if notes is not None:
                todo.notes = str(notes)
            if assigned_agent_id is not None:
                todo.assigned_agent_id = str(assigned_agent_id)
            todo.updated_at = datetime.now().isoformat()
            session.plan.updated_at = todo.updated_at
            return ToolResult(success=True, data=todo.model_dump())

    @staticmethod
    def get_todos(
        session: DeepAgentSession,
        status_filter: Optional[str] = None,
    ) -> ToolResult:
        """Retrieve all todos (or those matching status_filter) and summary counts."""
        with session.lock:
            todos = session.plan.todos if session.plan else []
            if status_filter:
                filtered = [t for t in todos if t.status.value == status_filter.lower()]
            else:
                filtered = list(todos)

            counts: Dict[str, int] = {s.value: 0 for s in TodoStatus}
            for t in todos:
                counts[t.status.value] = counts.get(t.status.value, 0) + 1

            return ToolResult(
                success=True,
                data={
                    "total": len(todos),
                    "counts": counts,
                    "todos": [t.model_dump() for t in filtered],
                },
            )

    @staticmethod
    def revise_plan(
        session: DeepAgentSession,
        reason: str,
        updated_strategy: Optional[str] = None,
        updated_success_criteria: Optional[str] = None,
        add_todos: Optional[List[Dict[str, Any]]] = None,
        cancel_todo_ids: Optional[List[str]] = None,
    ) -> ToolResult:
        """Adapt the execution plan when conditions or findings change."""
        if not reason or not reason.strip():
            return ToolResult(success=False, error="reason is required to revise_plan")

        with session.lock:
            if session.plan is None:
                session.plan = ExecutionPlan(objective="Revised plan")

            session.plan.revision += 1
            if updated_strategy is not None:
                session.plan.strategy = updated_strategy.strip()
            if updated_success_criteria is not None:
                session.plan.success_criteria = updated_success_criteria.strip()

            if cancel_todo_ids:
                cancel_set = set(cancel_todo_ids)
                for todo in session.plan.todos:
                    if todo.id in cancel_set:
                        todo.status = TodoStatus.CANCELLED
                        todo.updated_at = datetime.now().isoformat()

            if add_todos:
                res = PlanningTools.write_todos(session, add_todos, replace=False)
                if not res.success:
                    return res

            dag_metrics = optimize_dependencies(session.plan.todos)
            session.plan.history.append(
                f"rev {session.plan.revision}: {reason.strip()} ({datetime.now().isoformat()})"
            )
            session.plan.updated_at = datetime.now().isoformat()
            payload = session.plan.model_dump()
            payload["waves"] = dag_metrics.waves
            payload["critical_path"] = dag_metrics.critical_path
            return ToolResult(success=True, data=payload)

    @staticmethod
    def decompose_todo(
        session: DeepAgentSession,
        todo_id: str,
        subtasks: List[Dict[str, Any]],
        mode: str = "parallel",
    ) -> ToolResult:
        """Decompose a coarse or blocked todo into smaller dependency-linked sub-todos."""
        with session.lock:
            if session.plan is None or not session.plan.todos:
                return ToolResult(success=False, error="No execution plan or todos exist")
            ok, created, err = decompose_task(
                session.plan, todo_id=todo_id, subtasks=subtasks, mode=mode
            )
            if not ok:
                return ToolResult(success=False, error=err or "Task decomposition failed")
            dag_metrics = optimize_dependencies(session.plan.todos)
            return ToolResult(
                success=True,
                data={
                    "decomposed_todo_id": todo_id,
                    "created": [c.model_dump() for c in created],
                    "waves": dag_metrics.waves,
                    "critical_path": dag_metrics.critical_path,
                },
            )

    @staticmethod
    def optimize_plan(session: DeepAgentSession) -> ToolResult:
        """Validate DAG, remove redundant transitive dependencies, and boost critical-path priorities."""
        with session.lock:
            if session.plan is None or not session.plan.todos:
                return ToolResult(success=False, error="No execution plan or todos exist")
            val = validate_dag(session.plan.todos)
            if not val.valid:
                return ToolResult(
                    success=False,
                    error=f"Plan DAG contains cycles: {val.cycles}",
                )
            dag_metrics = optimize_dependencies(session.plan.todos)
            return ToolResult(
                success=True,
                data={
                    "waves": dag_metrics.waves,
                    "critical_path": dag_metrics.critical_path,
                    "removed_redundant_edges": [
                        list(e) for e in dag_metrics.removed_redundant_edges
                    ],
                    "boosted_priorities": dag_metrics.boosted_priorities,
                },
            )
