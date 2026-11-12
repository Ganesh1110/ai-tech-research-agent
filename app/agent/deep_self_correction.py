"""Bounded Self-Correction Engine for Deep Agent execution governance."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Dict, List, Optional


class ErrorCategory(str, Enum):
    PERMISSION = "permission"
    APPROVAL_REQUIRED = "approval_required"
    ARGUMENT_SYNTAX = "argument_syntax"
    NOT_FOUND = "not_found"
    CONFLICT = "conflict"
    TIMEOUT = "timeout"
    TRANSIENT_API = "transient_api"
    EXECUTION_ERROR = "execution_error"


_ALTERNATIVE_STRATEGIES: Dict[str, Dict[ErrorCategory, str]] = {
    "write_file": {
        ErrorCategory.CONFLICT: "File already exists; use `edit_file` to modify it or pass `overwrite=true`.",
    },
    "edit_file": {
        ErrorCategory.NOT_FOUND: "Target file or text not found; call `read_file` or `glob` first to inspect exact contents.",
    },
    "read_file": {
        ErrorCategory.NOT_FOUND: "File not found; call `ls` or `glob` to locate the exact path.",
    },
    "collect_agent_result": {
        ErrorCategory.CONFLICT: "Sub-agent is still running; call `wait_for_agent` before collecting.",
    },
    "delegate_task": {
        ErrorCategory.NOT_FOUND: "Sub-agent ID not found; call `spawn_agent` first.",
        ErrorCategory.CONFLICT: "Sub-agent is busy; wait with `wait_for_agent` or spawn another specialist.",
    },
}


def _signature_for(tool_name: str, arguments: Dict[str, Any]) -> str:
    payload = json.dumps(
        {"tool": tool_name, "arguments": arguments or {}},
        sort_keys=True,
        separators=(",", ":"),
        default=str,
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:16]


def classify_error(error_message: str) -> ErrorCategory:
    """Classify a tool error into a structured ErrorCategory."""
    msg = (error_message or "").lower()
    if "permission denied" in msg or "escapes workspace" in msg or "restricted" in msg:
        return ErrorCategory.PERMISSION
    if "awaiting human approval" in msg or "approval" in msg:
        return ErrorCategory.APPROVAL_REQUIRED
    if "timeout" in msg or "timed out" in msg or "deadline" in msg:
        return ErrorCategory.TIMEOUT
    if "already exists" in msg or "already running" in msg or "still running" in msg:
        return ErrorCategory.CONFLICT
    if "not found" in msg or "does not exist" in msg:
        return ErrorCategory.NOT_FOUND
    if (
        "invalid arguments" in msg
        or "required" in msg
        or "missing" in msg
        or "invalid regex" in msg
        or "invalid status" in msg
    ):
        return ErrorCategory.ARGUMENT_SYNTAX
    if any(tok in msg for tok in ("429", "502", "503", "rate limit", "connection", "network")):
        return ErrorCategory.TRANSIENT_API
    return ErrorCategory.EXECUTION_ERROR


@dataclass
class FailureRecord:
    tool_name: str
    signature: str
    category: ErrorCategory
    error_message: str
    attempt_count: int
    retry_allowed: bool
    guidance: str


@dataclass
class SelfCorrectionEngine:
    """Tracks tool failures, prevents infinite retry loops, and guides recovery."""

    max_total_corrections: int = 4
    max_retries_per_signature: int = 2
    signature_counts: Dict[str, int] = field(default_factory=dict)
    failed_tools: Dict[str, int] = field(default_factory=dict)
    failures_by_category: Dict[str, int] = field(default_factory=dict)
    history: List[FailureRecord] = field(default_factory=list)
    corrections_issued: int = 0
    recoveries_succeeded: int = 0

    def should_block_repeat(self, tool_name: str, arguments: Dict[str, Any]) -> Optional[str]:
        """Return a block reason if the exact same failing call has exhausted retries."""
        sig = _signature_for(tool_name, arguments)
        count = self.signature_counts.get(sig, 0)
        if count >= self.max_retries_per_signature:
            return (
                f"Self-correction blocked repeated failing call to '{tool_name}' "
                f"({count} prior failures with identical arguments); choose an alternative approach."
            )
        return None

    def record_failure(
        self,
        tool_name: str,
        arguments: Dict[str, Any],
        error_message: str,
    ) -> FailureRecord:
        sig = _signature_for(tool_name, arguments)
        self.signature_counts[sig] = self.signature_counts.get(sig, 0) + 1
        self.failed_tools[tool_name] = self.failed_tools.get(tool_name, 0) + 1
        attempt_count = self.signature_counts[sig]

        category = classify_error(error_message)
        self.failures_by_category[category.value] = (
            self.failures_by_category.get(category.value, 0) + 1
        )

        # Never retry permission or HITL approval blocks
        if category in (ErrorCategory.PERMISSION, ErrorCategory.APPROVAL_REQUIRED):
            retry_allowed = False
            guidance = (
                f"Action blocked by governance ({category.value}); do not retry or bypass. "
                "Proceed with permitted tools or revise the plan."
            )
        elif self.corrections_issued >= self.max_total_corrections:
            retry_allowed = False
            guidance = (
                "Self-correction budget exhausted; stop retrying and summarize partial findings "
                "or escalate."
            )
        elif attempt_count >= self.max_retries_per_signature:
            retry_allowed = False
            guidance = _ALTERNATIVE_STRATEGIES.get(tool_name, {}).get(
                category,
                f"Repeated failure for '{tool_name}' ({category.value}); switch to an alternative tool or revise_plan.",
            )
        else:
            retry_allowed = True
            self.corrections_issued += 1
            guidance = _ALTERNATIVE_STRATEGIES.get(tool_name, {}).get(
                category,
                f"Tool '{tool_name}' failed ({category.value}): {error_message}. Adjust arguments or try an alternative.",
            )

        rec = FailureRecord(
            tool_name=tool_name,
            signature=sig,
            category=category,
            error_message=error_message,
            attempt_count=attempt_count,
            retry_allowed=retry_allowed,
            guidance=guidance,
        )
        self.history.append(rec)
        return rec

    def record_recovery(self, tool_name: str) -> None:
        if self.failed_tools.get(tool_name, 0) > 0:
            self.recoveries_succeeded += 1
            self.failed_tools[tool_name] = 0

    def summary(self) -> Dict[str, Any]:
        return {
            "total_failures": len(self.history),
            "corrections_issued": self.corrections_issued,
            "recoveries_succeeded": self.recoveries_succeeded,
            "budget_remaining": max(0, self.max_total_corrections - self.corrections_issued),
            "failures_by_category": dict(self.failures_by_category),
            "recent_failures": [
                {
                    "tool": r.tool_name,
                    "category": r.category.value,
                    "attempt": r.attempt_count,
                    "retry_allowed": r.retry_allowed,
                    "guidance": r.guidance,
                }
                for r in self.history[-5:]
            ],
        }
