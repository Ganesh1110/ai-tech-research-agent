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
    "create_plan": "Create execution strategy. Args: objective, strategy?, success_criteria?",
    "write_todos": "Break work into tasks. Args: todos (list of {id, title, priority, dependencies}), replace=false",
    "update_todo": "Update task progress. Args: todo_id, status ('pending'|'in_progress'|'completed'), notes?",
    "get_todos": "Retrieve task list and status counts. Args: status_filter?",
    "revise_plan": "Adapt plan. Args: reason, updated_strategy?, add_todos?, cancel_todo_ids?",
    # 2. Sub-agent tools (5)
    "spawn_agent": "Create specialist sub-agent (ai_llm, agentic_ai, developer_tools, open_source, general). Args: role, specialist_type, instructions?",
    "delegate_task": "Assign objective to spawned sub-agent. Args: agent_id, objective, context?",
    "check_agent_status": "Check sub-agent progress. Args: agent_id",
    "wait_for_agent": "Wait for delegated sub-agents to finish. Args: agent_id?, timeout_seconds=60",
    "collect_agent_result": "Collect and consolidate findings into SharedMemory. Args: agent_id, validate_evidence=true",
    # 3. Filesystem tools (6)
    "ls": "List files/directories. Args: path='.', depth=1",
    "read_file": "Read workspace file contents. Args: path, start_line=1, end_line=200",
    "write_file": "Write file in workspace. Args: path, content, overwrite=false",
    "edit_file": "Edit workspace file. Args: path, target, replacement",
    "glob": "Find files matching pattern. Args: pattern, base_path='.'",
    "grep": "Search text/regex patterns. Args: pattern, path='.', glob_filter?, max_matches=50",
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
