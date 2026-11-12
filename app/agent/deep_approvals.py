"""Human-in-the-loop approval governance for Deep Agent tool execution."""

from __future__ import annotations

import hashlib
import json
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Set, Tuple

import app.database.db as db_module
from app.agent.tools import ToolResult
from app.database.models import DeepAgentApproval


def compute_action_hash(tool_name: str, arguments: Dict[str, Any]) -> str:
    """Bind approval to exact tool name and canonicalized arguments."""
    canonical = json.dumps(
        {"tool": tool_name, "arguments": arguments or {}},
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
        default=str,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


@dataclass
class ApprovalPolicy:
    """Controls which tools require explicit human approval before execution."""

    require_approval_for: Set[str] = field(default_factory=set)
    ttl_seconds: int = 900

    def requires_approval(self, tool_name: str) -> bool:
        return tool_name in self.require_approval_for


def _ensure_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _row_to_dict(row: DeepAgentApproval) -> Dict[str, Any]:
    return {
        "approval_id": row.approval_id,
        "run_id": row.run_id,
        "tool_name": row.tool_name,
        "arguments": dict(row.arguments_json or {}),
        "arguments_hash": row.arguments_hash,
        "reason": row.reason,
        "status": row.status,
        "requested_by": row.requested_by,
        "decided_by": row.decided_by,
        "decision_note": row.decision_note,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "expires_at": row.expires_at.isoformat() if row.expires_at else None,
        "decided_at": row.decided_at.isoformat() if row.decided_at else None,
        "executed_at": row.executed_at.isoformat() if row.executed_at else None,
    }


def _expire_if_needed(row: DeepAgentApproval, now: datetime) -> bool:
    exp = _ensure_utc(row.expires_at)
    if row.status in ("awaiting_approval", "approved") and exp is not None and now >= exp:
        row.status = "expired"
        return True
    return False


def create_approval_request(
    run_id: str,
    tool_name: str,
    arguments: Dict[str, Any],
    reason: str = "",
    ttl_seconds: int = 900,
    requested_by: str = "deep_agent",
) -> Dict[str, Any]:
    """Create and persist a DeepAgentApproval request in awaiting_approval status."""
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(seconds=max(1, int(ttl_seconds)))
    approval_id = f"appr-{uuid.uuid4().hex[:10]}"
    args_copy = dict(arguments or {})
    action_hash = compute_action_hash(tool_name, args_copy)

    with db_module.SessionLocal() as db:
        row = DeepAgentApproval(
            approval_id=approval_id,
            run_id=run_id,
            tool_name=tool_name,
            arguments_json=args_copy,
            arguments_hash=action_hash,
            reason=reason or "",
            status="awaiting_approval",
            requested_by=requested_by,
            created_at=now,
            expires_at=expires_at,
        )
        db.add(row)
        db.commit()
        db.refresh(row)
        return _row_to_dict(row)


def get_approval(approval_id: str) -> Optional[Dict[str, Any]]:
    """Fetch a single approval record, expiring it if past expires_at."""
    now = datetime.now(timezone.utc)
    with db_module.SessionLocal() as db:
        row = db.get(DeepAgentApproval, approval_id)
        if row is None:
            return None
        if _expire_if_needed(row, now):
            db.commit()
            db.refresh(row)
        return _row_to_dict(row)


def list_approvals(
    run_id: Optional[str] = None,
    status: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """List approval audit history, optionally filtered by run_id and/or status."""
    now = datetime.now(timezone.utc)
    with db_module.SessionLocal() as db:
        q = db.query(DeepAgentApproval)
        if run_id:
            q = q.filter(DeepAgentApproval.run_id == run_id)
        rows = q.order_by(DeepAgentApproval.created_at.desc()).all()
        dirty = False
        for row in rows:
            if _expire_if_needed(row, now):
                dirty = True
        if dirty:
            db.commit()
        if status:
            rows = [r for r in rows if r.status == status]
        return [_row_to_dict(r) for r in rows]


def decide_approval(
    approval_id: str,
    decision: str,
    decided_by: str,
    note: str = "",
) -> Tuple[bool, Optional[Dict[str, Any]], Optional[str]]:
    """Approve or reject an awaiting_approval request."""
    norm = (decision or "").strip().lower()
    if norm not in ("approved", "rejected"):
        return False, None, "decision must be 'approved' or 'rejected'"
    if not decided_by or not decided_by.strip():
        return False, None, "decided_by is required"

    now = datetime.now(timezone.utc)
    with db_module.SessionLocal() as db:
        row = db.get(DeepAgentApproval, approval_id)
        if row is None:
            return False, None, f"Approval '{approval_id}' not found"
        if _expire_if_needed(row, now):
            db.commit()
            return False, _row_to_dict(row), f"Approval '{approval_id}' has expired"
        if row.status != "awaiting_approval":
            return (
                False,
                _row_to_dict(row),
                f"Approval '{approval_id}' is already '{row.status}'",
            )

        row.status = norm
        row.decided_by = decided_by.strip()
        row.decision_note = note or ""
        row.decided_at = now
        db.commit()
        db.refresh(row)
        return True, _row_to_dict(row), None


def consume_and_execute_approval(
    approval_id: str,
    session: Any,
    tool_registry: Any,
) -> Tuple[Optional[Dict[str, Any]], ToolResult]:
    """Validate hash, expiry, single-use state, and permissions, then execute."""
    now = datetime.now(timezone.utc)
    with db_module.SessionLocal() as db:
        row = db.get(DeepAgentApproval, approval_id)
        if row is None:
            return None, ToolResult(
                success=False, error=f"Approval '{approval_id}' not found"
            )

        if _expire_if_needed(row, now):
            db.commit()
            return _row_to_dict(row), ToolResult(
                success=False, error=f"Approval '{approval_id}' has expired"
            )

        if row.status != "approved":
            return _row_to_dict(row), ToolResult(
                success=False,
                error=f"Approval '{approval_id}' cannot execute from status '{row.status}'",
            )

        expected_hash = compute_action_hash(row.tool_name, dict(row.arguments_json or {}))
        if expected_hash != row.arguments_hash:
            return _row_to_dict(row), ToolResult(
                success=False,
                error=f"Approval '{approval_id}' failed arguments_hash integrity check",
            )

        # Atomic transition approved -> executing to prevent duplicate execution
        updated = (
            db.query(DeepAgentApproval)
            .filter(
                DeepAgentApproval.approval_id == approval_id,
                DeepAgentApproval.status == "approved",
            )
            .update({"status": "executing"}, synchronize_session=False)
        )
        db.commit()
        if updated != 1:
            return _row_to_dict(row), ToolResult(
                success=False,
                error=f"Approval '{approval_id}' was already claimed for execution",
            )

        tool_name = row.tool_name
        arguments = dict(row.arguments_json or {})

    # Revalidate permissions and execute outside the DB transaction
    result = tool_registry.execute(
        name=tool_name,
        session=session,
        arguments=arguments,
    )

    with db_module.SessionLocal() as db:
        row = db.get(DeepAgentApproval, approval_id)
        if row is not None:
            row.status = "completed"
            row.executed_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(row)
            return _row_to_dict(row), result

    return None, result
