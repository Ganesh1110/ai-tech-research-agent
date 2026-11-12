"""Phase 7 P2.1 — Advanced Planning: DAG Validation, Dependency Optimization, Task Decomposition & Dynamic Replanning."""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Dict, List, Optional, Set, Tuple

from app.agent.deep_state import (
    DeepAgentSession,
    ExecutionPlan,
    TodoItem,
    TodoStatus,
)


@dataclass
class DAGValidationResult:
    valid: bool
    cycles: List[List[str]] = field(default_factory=list)
    missing_dependencies: Dict[str, List[str]] = field(default_factory=dict)
    topological_order: List[str] = field(default_factory=list)


@dataclass
class DAGMetrics:
    waves: List[List[str]]
    critical_path: List[str]
    removed_redundant_edges: List[Tuple[str, str]]
    boosted_priorities: List[str]


@dataclass
class ReplanOutcome:
    replanned: bool
    revision: int
    reason: str
    actions: List[str] = field(default_factory=list)
    waves: List[List[str]] = field(default_factory=list)
    critical_path: List[str] = field(default_factory=list)


def validate_dag(todos: List[TodoItem]) -> DAGValidationResult:
    """Validate todo dependencies for missing references, self-loops, and cycles."""
    by_id: Dict[str, TodoItem] = {t.id: t for t in todos}
    missing: Dict[str, List[str]] = {}
    adj: Dict[str, List[str]] = {t.id: [] for t in todos}
    in_degree: Dict[str, int] = {t.id: 0 for t in todos}

    for todo in todos:
        seen_deps: Set[str] = set()
        for dep in todo.dependencies or []:
            if dep == todo.id:
                return DAGValidationResult(
                    valid=False,
                    cycles=[[todo.id, todo.id]],
                    missing_dependencies=missing,
                )
            if dep not in by_id:
                missing.setdefault(todo.id, []).append(dep)
                continue
            if dep not in seen_deps:
                seen_deps.add(dep)
                adj[dep].append(todo.id)
                in_degree[todo.id] += 1

    # Kahn's topological sort to detect cycles
    queue = deque(tid for tid, deg in in_degree.items() if deg == 0)
    topo: List[str] = []
    while queue:
        curr = queue.popleft()
        topo.append(curr)
        for nxt in adj[curr]:
            in_degree[nxt] -= 1
            if in_degree[nxt] == 0:
                queue.append(nxt)

    if len(topo) == len(todos):
        return DAGValidationResult(
            valid=True,
            cycles=[],
            missing_dependencies=missing,
            topological_order=topo,
        )

    # Extract cycle nodes via DFS on remaining non-zero in-degree nodes
    remaining = {tid for tid, deg in in_degree.items() if deg > 0}
    cycles: List[List[str]] = []
    visited: Set[str] = set()
    stack: List[str] = []
    on_stack: Set[str] = set()

    def _dfs(node: str) -> None:
        visited.add(node)
        stack.append(node)
        on_stack.add(node)
        for nxt in adj.get(node, []):
            if nxt not in remaining:
                continue
            if nxt not in visited:
                _dfs(nxt)
            elif nxt in on_stack:
                idx = stack.index(nxt)
                cycles.append(stack[idx:] + [nxt])
        stack.pop()
        on_stack.discard(node)

    for tid in sorted(remaining):
        if tid not in visited:
            _dfs(tid)

    return DAGValidationResult(
        valid=False,
        cycles=cycles,
        missing_dependencies=missing,
        topological_order=topo,
    )


def execution_waves(todos: List[TodoItem]) -> List[List[str]]:
    """Group non-terminal todos into parallel execution waves based on dependencies."""
    active = [
        t
        for t in todos
        if t.status not in (TodoStatus.COMPLETED, TodoStatus.CANCELLED)
    ]
    if not active:
        return []

    active_ids = {t.id for t in active}
    in_deg: Dict[str, int] = {}
    children: Dict[str, List[str]] = {t.id: [] for t in active}

    for t in active:
        deps = [d for d in (t.dependencies or []) if d in active_ids]
        in_deg[t.id] = len(deps)
        for d in deps:
            children[d].append(t.id)

    waves: List[List[str]] = []
    ready = sorted([tid for tid, deg in in_deg.items() if deg == 0])
    seen: Set[str] = set()

    while ready:
        waves.append(ready)
        seen.update(ready)
        next_ready: List[str] = []
        for tid in ready:
            for ch in children.get(tid, []):
                in_deg[ch] -= 1
                if in_deg[ch] == 0:
                    next_ready.append(ch)
        ready = sorted(next_ready)

    leftover = sorted(tid for tid in active_ids if tid not in seen)
    if leftover:
        waves.append(leftover)
    return waves


def compute_critical_path(todos: List[TodoItem]) -> List[str]:
    """Compute the longest dependency chain among active todos."""
    val = validate_dag(todos)
    if not val.valid or not val.topological_order:
        return []

    by_id = {t.id: t for t in todos}
    active_ids = {
        t.id
        for t in todos
        if t.status not in (TodoStatus.COMPLETED, TodoStatus.CANCELLED)
    }
    if not active_ids:
        return []

    best_len: Dict[str, int] = {}
    prev_node: Dict[str, Optional[str]] = {}

    for tid in val.topological_order:
        if tid not in active_ids:
            continue
        deps = [d for d in (by_id[tid].dependencies or []) if d in active_ids]
        if not deps:
            best_len[tid] = 1
            prev_node[tid] = None
        else:
            best_dep = max(deps, key=lambda d: best_len.get(d, 0))
            best_len[tid] = best_len.get(best_dep, 0) + 1
            prev_node[tid] = best_dep

    if not best_len:
        return []

    end_node = max(best_len.keys(), key=lambda k: best_len[k])
    path: List[str] = []
    curr: Optional[str] = end_node
    while curr is not None:
        path.append(curr)
        curr = prev_node.get(curr)
    path.reverse()
    return path


def optimize_dependencies(todos: List[TodoItem]) -> DAGMetrics:
    """Perform transitive reduction on todo DAG and boost priorities along the critical path."""
    val = validate_dag(todos)
    removed: List[Tuple[str, str]] = []
    if not val.valid:
        return DAGMetrics(
            waves=execution_waves(todos),
            critical_path=[],
            removed_redundant_edges=[],
            boosted_priorities=[],
        )

    by_id = {t.id: t for t in todos}
    # Build reachability map in topological order (ancestors[u] = all transitive dependencies of u)
    ancestors: Dict[str, Set[str]] = {}
    for tid in val.topological_order:
        deps = [d for d in (by_id[tid].dependencies or []) if d in by_id]
        anc: Set[str] = set()
        for d in deps:
            anc.add(d)
            anc.update(ancestors.get(d, set()))
        ancestors[tid] = anc

    # Remove direct edge (d -> tid) if d is already an ancestor of another direct dependency d2 of tid
    for tid in val.topological_order:
        todo = by_id[tid]
        deps = list(dict.fromkeys(d for d in (todo.dependencies or []) if d in by_id))
        if len(deps) <= 1:
            todo.dependencies = deps
            continue
        kept: List[str] = []
        for d in deps:
            is_redundant = any(
                d != other and d in ancestors.get(other, set())
                for other in deps
            )
            if is_redundant:
                removed.append((d, tid))
            else:
                kept.append(d)
        todo.dependencies = kept

    crit = compute_critical_path(todos)
    boosted: List[str] = []
    if len(crit) > 1:
        for tid in crit:
            t = by_id[tid]
            if t.priority < 2:
                t.priority = 2
                boosted.append(tid)

    return DAGMetrics(
        waves=execution_waves(todos),
        critical_path=crit,
        removed_redundant_edges=removed,
        boosted_priorities=boosted,
    )


def decompose_task(
    plan: ExecutionPlan,
    todo_id: str,
    subtasks: List[Dict[str, Any]],
    mode: str = "parallel",
) -> Tuple[bool, List[TodoItem], Optional[str]]:
    """Decompose a todo into smaller sub-todos and rewire downstream dependencies."""
    if not subtasks:
        return False, [], "subtasks must be non-empty"

    target = next((t for t in plan.todos if t.id == todo_id), None)
    if target is None:
        return False, [], f"Todo '{todo_id}' not found"

    norm_mode = (mode or "parallel").strip().lower()
    if norm_mode not in ("parallel", "sequential"):
        return False, [], "mode must be 'parallel' or 'sequential'"

    existing_ids = {t.id for t in plan.todos}
    created: List[TodoItem] = []
    prev_id: Optional[str] = None
    now = datetime.now().isoformat()

    for idx, raw in enumerate(subtasks, start=1):
        if isinstance(raw, str):
            raw_dict: Dict[str, Any] = {"title": raw}
        elif isinstance(raw, dict):
            raw_dict = dict(raw)
        else:
            return False, [], f"Invalid subtask at index {idx - 1}"

        title = str(raw_dict.get("title") or "").strip()
        if not title:
            return False, [], f"Subtask at index {idx - 1} is missing a title"

        sub_id = str(raw_dict.get("id") or f"{todo_id}-sub-{idx}")
        while sub_id in existing_ids:
            sub_id = f"{sub_id}-x"
        existing_ids.add(sub_id)

        deps = list(target.dependencies or [])
        if norm_mode == "sequential" and prev_id is not None:
            deps = [prev_id]
        for extra_dep in raw_dict.get("dependencies") or []:
            if extra_dep not in deps:
                deps.append(extra_dep)

        item = TodoItem(
            id=sub_id,
            title=title,
            description=str(raw_dict.get("description") or target.description or ""),
            status=TodoStatus.PENDING,
            priority=int(raw_dict.get("priority") or target.priority or 1),
            dependencies=deps,
            notes=str(raw_dict.get("notes") or f"Decomposed from {todo_id}"),
            updated_at=now,
        )
        created.append(item)
        prev_id = sub_id

    # Mark original task cancelled/superseded and rewire downstream dependents to terminal subtask(s)
    target.status = TodoStatus.CANCELLED
    target.notes = (
        f"Decomposed into {', '.join(c.id for c in created)} ({norm_mode})"
    )
    target.updated_at = now

    terminal_ids = [created[-1].id] if norm_mode == "sequential" else [c.id for c in created]
    for todo in plan.todos:
        if todo.id == todo_id:
            continue
        if todo_id in (todo.dependencies or []):
            new_deps = [d for d in todo.dependencies if d != todo_id]
            for tid in terminal_ids:
                if tid not in new_deps:
                    new_deps.append(tid)
            todo.dependencies = new_deps
            todo.updated_at = now

    plan.todos.extend(created)
    plan.revision += 1
    plan.history.append(
        f"rev {plan.revision}: decomposed '{todo_id}' into {len(created)} {norm_mode} subtask(s) ({now})"
    )
    plan.updated_at = now
    optimize_dependencies(plan.todos)
    return True, created, None


class DynamicReplanner:
    """Bounded dynamic replanner for blocked/failed tasks and evaluator feedback."""

    def __init__(self, max_replans: int = 3) -> None:
        self.max_replans = max(1, int(max_replans))
        self.replans_executed = 0

    def analyze_and_replan(
        self,
        session: DeepAgentSession,
        reason: str = "",
        failed_todo_ids: Optional[List[str]] = None,
        evaluator_feedback: Optional[str] = None,
    ) -> ReplanOutcome:
        with session.lock:
            if session.plan is None:
                return ReplanOutcome(
                    replanned=False,
                    revision=0,
                    reason="No execution plan present",
                )
            plan = session.plan
            if max(self.replans_executed, plan.replan_count) >= self.max_replans:
                return ReplanOutcome(
                    replanned=False,
                    revision=plan.revision,
                    reason=f"Max replans reached ({self.max_replans})",
                )

            failed_set = set(failed_todo_ids or [])
            blocked = [
                t
                for t in plan.todos
                if t.status != TodoStatus.COMPLETED
                and (t.status == TodoStatus.BLOCKED or t.id in failed_set)
            ]
            if not blocked and not evaluator_feedback:
                metrics = optimize_dependencies(plan.todos)
                return ReplanOutcome(
                    replanned=False,
                    revision=plan.revision,
                    reason="No blocked tasks or evaluator feedback requiring replan",
                    waves=metrics.waves,
                    critical_path=metrics.critical_path,
                )

            actions: List[str] = []
            now = datetime.now().isoformat()

            for bt in blocked:
                # Avoid repeatedly splitting already-decomposed fallback tasks
                if "-recovery" in bt.id:
                    continue
                rec_id = f"{bt.id}-recovery"
                if any(t.id == rec_id for t in plan.todos):
                    continue
                bt.status = TodoStatus.CANCELLED
                bt.notes = f"Superseded by {rec_id}: {bt.notes or reason}"[:500]
                bt.updated_at = now

                # Recovery task drops failed upstream deps if it was dependency-blocked, or keeps non-blocked deps
                blocked_ids = {b.id for b in blocked}
                safe_deps = [
                    d for d in (bt.dependencies or []) if d not in blocked_ids
                ]
                recovery_todo = TodoItem(
                    id=rec_id,
                    title=f"Alternative approach: {bt.title}",
                    description=(
                        f"Recover from blocked/failed task '{bt.id}' ({bt.notes or reason}). "
                        f"Original task: {bt.description}"
                    ).strip(),
                    status=TodoStatus.PENDING,
                    priority=max(2, bt.priority),
                    dependencies=safe_deps,
                    notes=f"Auto-replanned recovery for {bt.id}",
                    updated_at=now,
                )
                plan.todos.append(recovery_todo)

                # Rewire downstream tasks that depended on bt.id to depend on rec_id
                for todo in plan.todos:
                    if bt.id in (todo.dependencies or []) and todo.id != rec_id:
                        todo.dependencies = [
                            rec_id if d == bt.id else d for d in todo.dependencies
                        ]
                        if todo.status == TodoStatus.BLOCKED:
                            todo.status = TodoStatus.PENDING
                            todo.notes = f"Unblocked via {rec_id}"
                        todo.updated_at = now

                actions.append(f"Replaced blocked '{bt.id}' with recovery task '{rec_id}'")

            if evaluator_feedback and not actions:
                rev_id = f"eval-revision-{plan.revision + 1}"
                plan.todos.append(
                    TodoItem(
                        id=rev_id,
                        title="Address evaluator revision feedback",
                        description=evaluator_feedback[:500],
                        status=TodoStatus.PENDING,
                        priority=2,
                        notes="Created from evaluator feedback",
                        updated_at=now,
                    )
                )
                actions.append(f"Added evaluator revision task '{rev_id}'")

            if not actions:
                metrics = optimize_dependencies(plan.todos)
                return ReplanOutcome(
                    replanned=False,
                    revision=plan.revision,
                    reason="Blocked tasks already have recovery attempts",
                    waves=metrics.waves,
                    critical_path=metrics.critical_path,
                )

            self.replans_executed += 1
            plan.replan_count = max(plan.replan_count + 1, self.replans_executed)
            plan.revision += 1
            summary_reason = reason.strip() or evaluator_feedback or "Adaptive replanning"
            plan.history.append(
                f"rev {plan.revision}: {summary_reason[:200]} ({now})"
            )
            plan.updated_at = now
            metrics = optimize_dependencies(plan.todos)

            return ReplanOutcome(
                replanned=True,
                revision=plan.revision,
                reason=summary_reason,
                actions=actions,
                waves=metrics.waves,
                critical_path=metrics.critical_path,
            )
