"""Deep Agent 16-tool registry: 5 Planning, 5 Sub-agent, 6 Filesystem."""

from __future__ import annotations

from typing import Any, Callable, Dict, List

from app.agent.deep_permissions import PermissionPolicy
from app.agent.deep_state import DeepAgentSession
from app.agent.deep_tools.filesystem import FilesystemTools
from app.agent.deep_tools.planning import PlanningTools
from app.agent.deep_tools.subagents import SubAgentTools
from app.agent.tools import ToolResult

_TOOL_DESCRIPTIONS: Dict[str, str] = {
    # 1. Planning tools (5)
    "create_plan": (
        "Create the execution strategy for the objective. "
        "Arguments: objective (str), strategy (str, optional), success_criteria (str, optional)"
    ),
    "write_todos": (
        "Break work into structured tasks. "
        "Arguments: todos (list of {id?, title, description?, priority?, dependencies?}), replace (bool, default false)"
    ),
    "update_todo": (
        "Update progress or notes on a task. "
        "Arguments: todo_id (str), status ('pending'|'in_progress'|'completed'|'blocked'|'cancelled'), notes (str, optional), assigned_agent_id (str, optional)"
    ),
    "get_todos": (
        "Retrieve current task list and status counts. "
        "Arguments: status_filter (str, optional)"
    ),
    "revise_plan": (
        "Adapt the execution plan when conditions or findings change. "
        "Arguments: reason (str), updated_strategy (str, optional), updated_success_criteria (str, optional), add_todos (list, optional), cancel_todo_ids (list[str], optional)"
    ),
    # 2. Sub-agent tools (5)
    "spawn_agent": (
        "Create a specialist sub-agent (ai_llm, agentic_ai, react_native, developer_tools, open_source, general). "
        "Arguments: role (str), specialist_type (str, default 'general'), instructions (str, optional)"
    ),
    "delegate_task": (
        "Assign a research or analysis objective to a spawned sub-agent (runs asynchronously). "
        "Arguments: agent_id (str), objective (str), context (dict, optional)"
    ),
    "check_agent_status": (
        "Non-blocking check of a sub-agent's progress. "
        "Arguments: agent_id (str)"
    ),
    "wait_for_agent": (
        "Wait for one or more delegated sub-agents to finish. "
        "Arguments: agent_id (str, optional), agent_ids (list[str], optional), timeout_seconds (float, default 60)"
    ),
    "collect_agent_result": (
        "Collect, validate, and consolidate a completed sub-agent's findings into SharedMemory. "
        "Arguments: agent_id (str), validate_evidence (bool, default true)"
    ),
    # 3. Filesystem tools (6)
    "ls": (
        "List files and directories in the agent workspace. "
        "Arguments: path (str, default '.'), depth (int, default 1)"
    ),
    "read_file": (
        "Read line-bounded contents of a workspace file. "
        "Arguments: path (str), start_line (int, default 1), end_line (int, default 200)"
    ),
    "write_file": (
        "Create a new file (or overwrite when overwrite=true) in the workspace. "
        "Arguments: path (str), content (str), overwrite (bool, default false)"
    ),
    "edit_file": (
        "Modify an existing workspace file via exact-match replacement. "
        "Arguments: path (str), target (str), replacement (str)"
    ),
    "glob": (
        "Find workspace files matching a glob pattern (e.g. '**/*.md'). "
        "Arguments: pattern (str), base_path (str, default '.')"
    ),
    "grep": (
        "Search text or regex patterns across workspace files. "
        "Arguments: pattern (str), path (str, default '.'), glob_filter (str, optional), max_matches (int, default 50)"
    ),
}


class DeepToolRegistry:
    """Registry of the 16 Deep Agent core tools."""

    def __init__(self) -> None:
        self.tools: Dict[str, Callable[..., ToolResult]] = {
            # Planning (5)
            "create_plan": PlanningTools.create_plan,
            "write_todos": PlanningTools.write_todos,
            "update_todo": PlanningTools.update_todo,
            "get_todos": PlanningTools.get_todos,
            "revise_plan": PlanningTools.revise_plan,
            # Sub-agents (5)
            "spawn_agent": SubAgentTools.spawn_agent,
            "delegate_task": SubAgentTools.delegate_task,
            "check_agent_status": SubAgentTools.check_agent_status,
            "wait_for_agent": SubAgentTools.wait_for_agent,
            "collect_agent_result": SubAgentTools.collect_agent_result,
            # Filesystem (6)
            "ls": FilesystemTools.ls,
            "read_file": FilesystemTools.read_file,
            "write_file": FilesystemTools.write_file,
            "edit_file": FilesystemTools.edit_file,
            "glob": FilesystemTools.glob,
            "grep": FilesystemTools.grep,
        }

    def list_tool_names(self) -> List[str]:
        return list(self.tools.keys())

    def get_tool(self, name: str) -> Callable[..., ToolResult] | None:
        return self.tools.get(name)

    def execute(
        self,
        name: str,
        session: DeepAgentSession,
        arguments: Dict[str, Any],
    ) -> ToolResult:
        fn = self.get_tool(name)
        if fn is None:
            return ToolResult(success=False, error=f"Unknown Deep Agent tool: {name}")
        policy = getattr(session, "permission_policy", None)
        if policy is not None and not policy.is_allowed(name):
            return ToolResult(
                success=False,
                error=f"Permission denied: tool '{name}' is not permitted under profile '{policy.profile}'",
            )
        try:
            return fn(session=session, **(arguments or {}))
        except TypeError as exc:
            return ToolResult(success=False, error=f"Invalid arguments for '{name}': {exc}")
        except Exception as exc:
            return ToolResult(success=False, error=f"Tool '{name}' failed: {exc}")

    def describe_tools(self, permission_policy: PermissionPolicy | None = None) -> str:
        allowed = (
            permission_policy.effective_allowed_tools()
            if permission_policy is not None
            else None
        )
        names = [
            name
            for name in self.list_tool_names()
            if allowed is None or name in allowed
        ]
        lines = [f"Available Deep Agent tools ({len(names)} total):"]
        for name in names:
            lines.append(f"- {name}: {_TOOL_DESCRIPTIONS[name]}")
        return "\n".join(lines)


DEEP_TOOL_REGISTRY = DeepToolRegistry()

__all__ = [
    "DeepToolRegistry",
    "DEEP_TOOL_REGISTRY",
    "PlanningTools",
    "SubAgentTools",
    "FilesystemTools",
]
