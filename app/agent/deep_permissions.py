"""Tool permission profiles enforced outside the LLM in DeepToolRegistry and AutonomousAgent."""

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

LEGACY_RESEARCH_TOOLS: FrozenSet[str] = frozenset(
    {
        "search_by_keyword",
        "search_by_category",
        "get_item_details",
        "list_categories",
        "top_by_score",
        "search_google",
        "search_bing",
        "search_web",
        "fetch_webpage",
        "inspect_github_repo",
        "search_arxiv",
        "find_customer_pain_points",
        "calculate_formula",
    }
)

ALL_DEEP_TOOLS: FrozenSet[str] = (
    PLANNING_TOOLS | SUBAGENT_TOOLS | FILESYSTEM_READ_TOOLS | FILESYSTEM_WRITE_TOOLS
)

PERMISSION_PROFILES: Dict[str, FrozenSet[str]] = {
    "full": ALL_DEEP_TOOLS | LEGACY_RESEARCH_TOOLS,
    "research_only": PLANNING_TOOLS | SUBAGENT_TOOLS | FILESYSTEM_READ_TOOLS | LEGACY_RESEARCH_TOOLS,
    "read_only": frozenset({"get_todos", "check_agent_status", "wait_for_agent"})
    | FILESYSTEM_READ_TOOLS
    | LEGACY_RESEARCH_TOOLS,
    "planner_only": PLANNING_TOOLS,
}


@dataclass
class PermissionPolicy:
    """Runtime tool permission policy enforced outside the LLM."""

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


def intersect_policies(
    coordinator_policy: PermissionPolicy,
    subagent_profile: Optional[str] = None,
    task_allowed_tools: Optional[Set[str]] = None,
    task_denied_tools: Optional[Set[str]] = None,
) -> PermissionPolicy:
    """Compute Coordinator ∩ Sub-agent profile ∩ Task restrictions.

    A sub-agent can never obtain broader permissions than its coordinator.
    """
    coord_allowed = set(coordinator_policy.effective_allowed_tools())
    if subagent_profile:
        if subagent_profile not in PERMISSION_PROFILES:
            raise ValueError(f"Unknown sub-agent permission profile '{subagent_profile}'")
        sub_allowed = set(PERMISSION_PROFILES[subagent_profile])
    else:
        sub_allowed = set(coord_allowed)

    effective_allowed = coord_allowed & sub_allowed
    if task_allowed_tools is not None:
        effective_allowed &= set(task_allowed_tools)

    effective_denied = set(coordinator_policy.denied_tools)
    if task_denied_tools:
        effective_denied |= set(task_denied_tools)
    effective_allowed -= effective_denied

    return PermissionPolicy(
        profile=subagent_profile or coordinator_policy.profile,
        allowed_tools=effective_allowed,
        denied_tools=effective_denied,
    )
