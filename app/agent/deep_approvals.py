"""Human-in-the-loop approval governance and crash recovery for Deep Agent tool execution."""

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
from app.security.secret_redaction import redact_dict, redact_text, redact_value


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
        "arguments": redact_dict(dict(row.arguments_json or {})),
        "arguments_hash": row.arguments_hash,
        "reason": redact_text(row.reason) if row.reason else row.reason,
        "status": row.status,
        "requested_by": row.requested_by,
        "decided_by": row.decided_by,
        "decision_note": redact_text(row.decision_note) if row.decision_note else row.decision_note,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "expires_at": row.expires_at.isoformat() if row.expires_at else None,
        "decided_at": row.decided_at.isoformat() if row.decided_at else None,
        "executed_at": row.executed_at.isoformat() if row.executed_at else None,
        "execution_attempts": int(row.execution_attempts or 0),
        "execution_started_at": (
            row.execution_started_at.isoformat() if row.execution_started_at else None
        ),
        "execution_heartbeat_at": (
            row.execution_heartbeat_at.isoformat() if row.execution_heartbeat_at else None
        ),
        "worker_id": row.worker_id,
        "recovery_metadata": redact_value(dict(row.recovery_metadata_json or {}))
        if row.recovery_metadata_json
        else None,
        "reconciled_by": row.reconciled_by,
        "reconciled_at": row.reconciled_at.isoformat() if row.reconciled_at else None,
        "reconciliation_note": (
            redact_text(row.reconciliation_note)
            if row.reconciliation_note
            else row.reconciliation_note
        ),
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


def heartbeat_approval_execution(approval_id: str, worker_id: str) -> bool:
    """Renew liveness heartbeat for an active executing approval."""
    now = datetime.now(timezone.utc)
    with db_module.SessionLocal() as db:
        updated = (
            db.query(DeepAgentApproval)
            .filter(
                DeepAgentApproval.approval_id == approval_id,
                DeepAgentApproval.status == "executing",
                DeepAgentApproval.worker_id == worker_id,
            )
            .update({"execution_heartbeat_at": now}, synchronize_session=False)
        )
        db.commit()
        return updated == 1


def recover_interrupted_approvals(
    stale_seconds: int = 300,
    run_id: Optional[str] = None,
) -> int:
    """Detect approvals left in 'executing' after a crash and transition to 'execution_unknown'.

    Respects execution_heartbeat_at so active long-running operations are not disrupted.
    Never automatically returns an interrupted execution to 'approved' or marks it 'failed'.
    """
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(seconds=max(0, int(stale_seconds)))
    recovered = 0
    with db_module.SessionLocal() as db:
        q = db.query(DeepAgentApproval).filter(
            DeepAgentApproval.status == "executing"
        )
        if run_id:
            q = q.filter(DeepAgentApproval.run_id == run_id)
        for row in q.all():
            last_liveness = _ensure_utc(row.execution_heartbeat_at) or _ensure_utc(
                row.execution_started_at
            )
            if last_liveness is None or last_liveness <= cutoff:
                meta = {
                    "previous_status": "executing",
                    "detected_at": now.isoformat(),
                    "reason": "process_interrupted_during_execution",
                    "worker_id": row.worker_id,
                    "execution_attempts": int(row.execution_attempts or 0),
                }
                updated = (
                    db.query(DeepAgentApproval)
                    .filter(
                        DeepAgentApproval.approval_id == row.approval_id,
                        DeepAgentApproval.status == "executing",
                    )
                    .update(
                        {
                            "status": "execution_unknown",
                            "recovery_metadata_json": meta,
                        },
                        synchronize_session=False,
                    )
                )
                if updated == 1:
                    recovered += 1
        if recovered:
            db.commit()
    return recovered


def reconcile_approval(
    approval_id: str,
    outcome: str,
    reconciled_by: str,
    note: str = "",
    confirm_retry: bool = False,
) -> Tuple[bool, Optional[Dict[str, Any]], Optional[str]]:
    """Explicit, atomic, auditable reconciliation for an approval in 'execution_unknown' state.

    Valid outcomes:
    - 'confirmed_succeeded' -> transitions to 'completed'
    - 'confirmed_failed'    -> transitions to 'failed' (no automatic retry)
    - 'allow_retry'         -> requires confirm_retry=True and non-empty note; returns to 'approved'
    - 'undetermined'        -> remains 'execution_unknown' with audit note recorded
    """
    norm = (outcome or "").strip().lower()
    valid = ("confirmed_succeeded", "confirmed_failed", "allow_retry", "undetermined")
    if norm not in valid:
        return False, None, f"outcome must be one of: {', '.join(valid)}"
    if not reconciled_by or not reconciled_by.strip():
        return False, None, "reconciled_by is required"
    if norm == "allow_retry":
        if not confirm_retry:
            return (
                False,
                None,
                "allow_retry requires explicit confirm_retry=True to prevent duplicate external side effects",
            )
        if not note or not note.strip():
            return (
                False,
                None,
                "allow_retry requires a non-empty reconciliation note explaining why retry is safe",
            )

    now = datetime.now(timezone.utc)
    principal = reconciled_by.strip()
    with db_module.SessionLocal() as db:
        row = db.get(DeepAgentApproval, approval_id)
        if row is None:
            return False, None, f"Approval '{approval_id}' not found"
        if row.status != "execution_unknown":
            return (
                False,
                _row_to_dict(row),
                f"Approval '{approval_id}' is '{row.status}'; only 'execution_unknown' can be reconciled",
            )

        new_status = row.status
        update_fields: Dict[str, Any] = {
            "reconciled_by": principal,
            "reconciled_at": now,
            "reconciliation_note": note or "",
        }
        if norm == "confirmed_succeeded":
            new_status = "completed"
            update_fields["executed_at"] = now
        elif norm == "confirmed_failed":
            new_status = "failed"
        elif norm == "allow_retry":
            new_status = "approved"
        update_fields["status"] = new_status

        meta = dict(row.recovery_metadata_json or {})
        history = list(meta.get("reconciliations") or [])
        entry: Dict[str, Any] = {
            "outcome": norm,
            "reconciled_by": principal,
            "reconciled_at": now.isoformat(),
            "note": note or "",
        }
        if norm == "allow_retry":
            entry["retry_authorized"] = True
            meta["retry_authorized_by"] = principal
            meta["retry_authorized_at"] = now.isoformat()
        history.append(entry)
        meta["reconciliations"] = history
        update_fields["recovery_metadata_json"] = meta

        # Atomic conditional update prevents concurrent double-reconciliation
        updated = (
            db.query(DeepAgentApproval)
            .filter(
                DeepAgentApproval.approval_id == approval_id,
                DeepAgentApproval.status == "execution_unknown",
            )
            .update(update_fields, synchronize_session=False)
        )
        db.commit()
        if updated != 1:
            return (
                False,
                None,
                f"Approval '{approval_id}' was already reconciled concurrently",
            )

        db.expire_all()
        refreshed = db.get(DeepAgentApproval, approval_id)
        return True, _row_to_dict(refreshed) if refreshed else None, None


def consume_and_execute_approval(
    approval_id: str,
    session: Any,
    tool_registry: Any,
    worker_id: Optional[str] = None,
) -> Tuple[Optional[Dict[str, Any]], ToolResult]:
    """Validate hash, expiry, single-use state, and permissions, then execute atomically."""
    now = datetime.now(timezone.utc)
    effective_worker = worker_id or f"appr-worker-{uuid.uuid4().hex[:8]}"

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

        # Revalidate permissions BEFORE transitioning to executing
        policy = getattr(session, "permission_policy", None)
        if policy is not None and not policy.is_allowed(row.tool_name):
            return _row_to_dict(row), ToolResult(
                success=False,
                error=(
                    f"Permission denied: tool '{row.tool_name}' is not permitted "
                    f"under profile '{policy.profile}'"
                ),
            )

        # Atomic transition approved -> executing to prevent duplicate execution
        updated = (
            db.query(DeepAgentApproval)
            .filter(
                DeepAgentApproval.approval_id == approval_id,
                DeepAgentApproval.status == "approved",
            )
            .update(
                {
                    "status": "executing",
                    "execution_attempts": DeepAgentApproval.execution_attempts + 1,
                    "execution_started_at": now,
                    "execution_heartbeat_at": now,
                    "worker_id": effective_worker,
                },
                synchronize_session=False,
            )
        )
        db.commit()
        if updated != 1:
            return _row_to_dict(row), ToolResult(
                success=False,
                error=f"Approval '{approval_id}' was already claimed for execution",
            )

        tool_name = row.tool_name
        arguments = dict(row.arguments_json or {})

    # Execute outside the DB transaction (permission revalidated again inside tool_registry.execute)
    result = tool_registry.execute(
        name=tool_name,
        session=session,
        arguments=arguments,
    )

    with db_module.SessionLocal() as db:
        row = db.get(DeepAgentApproval, approval_id)
        if row is not None and row.status == "executing":
            row.status = "completed"
            row.executed_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(row)
            return _row_to_dict(row), result

    return None, result
