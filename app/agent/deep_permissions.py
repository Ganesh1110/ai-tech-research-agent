"""Tool permission profiles enforced outside the LLM in DeepToolRegistry."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, FrozenSet, Optional, Set

PLANNING_TOOLS: FrozenSet[str] = frozenset(
    {"create_plan", "write_todos", "update_todo", "get_todos", "revise_plan"}
)

SUBAGENT_TOOLS: FrozenSet[str] = frozenset(
    {
        "spawn_agent",
        "delegate_task",
        "check_agent_status",
        "wait_for_agent",
        "collect_agent_result",
    }
)

FILESYSTEM_READ_TOOLS: FrozenSet[str] = frozenset(
    {"ls", "read_file", "glob", "grep"}
)

FILESYSTEM_WRITE_TOOLS: FrozenSet[str] = frozenset(
    {"write_file", "edit_file"}
)

ALL_DEEP_TOOLS: FrozenSet[str] = (
    PLANNING_TOOLS | SUBAGENT_TOOLS | FILESYSTEM_READ_TOOLS | FILESYSTEM_WRITE_TOOLS
)

PERMISSION_PROFILES: Dict[str, FrozenSet[str]] = {
    "full": ALL_DEEP_TOOLS,
    "research_only": PLANNING_TOOLS | SUBAGENT_TOOLS | FILESYSTEM_READ_TOOLS,
    "read_only": frozenset({"get_todos", "check_agent_status", "wait_for_agent"})
    | FILESYSTEM_READ_TOOLS,
    "planner_only": PLANNING_TOOLS,
}


@dataclass
class PermissionPolicy:
    """Runtime tool permission policy enforced by DeepToolRegistry."""

    profile: str = "full"
    allowed_tools: Optional[Set[str]] = None
    denied_tools: Set[str] = field(default_factory=set)

    def effective_allowed_tools(self) -> FrozenSet[str]:
        base = PERMISSION_PROFILES.get(self.profile)
        if base is None:
            raise ValueError(
                f"Unknown permission profile '{self.profile}'. "
                f"Valid profiles: {', '.join(sorted(PERMISSION_PROFILES))}"
            )
        allowed = set(base) if self.allowed_tools is None else (set(base) & set(self.allowed_tools))
        allowed -= set(self.denied_tools)
        return frozenset(allowed)

    def is_allowed(self, tool_name: str) -> bool:
        return tool_name in self.effective_allowed_tools()
