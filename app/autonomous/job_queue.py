"""Persistent job queue using the application's configured database."""

import json
import logging
import random
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import and_, or_, select, text, update

from app.config import settings
from app.database.db import SessionLocal, engine
from app.database.models import AgentJob, DiscoveryCycle

logger = logging.getLogger(__name__)

JOB_STATUS_PENDING = "pending"
JOB_STATUS_RUNNING = "running"
JOB_STATUS_COMPLETED = "completed"
JOB_STATUS_FAILED = "failed"
JOB_STATUS_EXPIRED = "expired"
JOB_STATUS_NOT_IMPLEMENTED = "not_implemented"


def compute_retry_backoff_seconds(
    retry_attempt: int,
    base_seconds: Optional[float] = None,
    max_seconds: Optional[float] = None,
) -> float:
    """Return exponential backoff with full/equal jitter, bounded by max_seconds."""
    base = settings.JOB_RETRY_BASE_SECONDS if base_seconds is None else base_seconds
    cap = settings.JOB_RETRY_MAX_SECONDS if max_seconds is None else max_seconds
    if base <= 0 or cap <= 0:
        return 0.0
    exp_delay = min(float(cap), float(base) * (2 ** max(0, retry_attempt - 1)))
    return random.uniform(0.5 * exp_delay, exp_delay)


class JobQueue:

    """Persistent job queue backed by the agent_jobs table."""

    def __init__(self):

        self.engine = engine

    # ---- enqueue -------------------------------------------------------

    def enqueue(

        self,

        job_type: str,

        worker_type: str,

        payload: Optional[Dict[str, Any]] = None,

        max_retries: int = 3,

    ) -> int:

        """Insert a new pending job. Returns the job id."""

        with SessionLocal() as db:

            job = AgentJob(

                job_type=job_type,

                worker_type=worker_type,

                payload=payload or {},

                status=JOB_STATUS_PENDING,

                max_retries=max_retries,

            )

            db.add(job)

            db.commit()

            db.refresh(job)

            return job.id

    # ---- claim ---------------------------------------------------------

    def _build_claim_statement(
        self,
        dialect_name: str,
        worker_type: Optional[str] = None,
        now: Optional[datetime] = None,
        claimed_by: Optional[str] = None,
        lease_seconds: int = 120,
        max_age_seconds: Optional[int] = None,
    ):
        """Build a single-statement atomic UPDATE...RETURNING claim query."""
        from datetime import timedelta

        claim_time = now or datetime.now(timezone.utc)
        lease_until = claim_time + timedelta(seconds=lease_seconds)
        effective_max_age = settings.JOB_MAX_AGE_SECONDS if max_age_seconds is None else max_age_seconds
        candidate = select(AgentJob.id).where(
            AgentJob.status == JOB_STATUS_PENDING,
            or_(
                AgentJob.next_attempt_at.is_(None),
                AgentJob.next_attempt_at <= claim_time,
            ),
        )
        if effective_max_age and effective_max_age > 0:
            candidate = candidate.where(
                AgentJob.created_at >= claim_time - timedelta(seconds=effective_max_age)
            )
        if worker_type:
            candidate = candidate.where(AgentJob.worker_type == worker_type)
        candidate = candidate.order_by(AgentJob.created_at.asc(), AgentJob.id.asc()).limit(1)
        if dialect_name == "postgresql":
            candidate = candidate.with_for_update(skip_locked=True)

        return (
            update(AgentJob)
            .where(
                AgentJob.id == candidate.scalar_subquery(),
                AgentJob.status == JOB_STATUS_PENDING,
            )
            .values(
                status=JOB_STATUS_RUNNING,
                started_at=claim_time,
                finished_at=None,
                claimed_by=claimed_by,
                heartbeat_at=claim_time,
                lease_expires_at=lease_until,
                next_attempt_at=None,
            )
            .returning(AgentJob)
            .execution_options(synchronize_session=False)
        )

    def expire_old_pending_jobs(self, max_age_seconds: Optional[int] = None) -> int:
        """Mark pending jobs older than max_age_seconds as expired without lock upgrades."""
        import time as _time
        from datetime import timedelta
        from sqlalchemy.exc import OperationalError

        effective_max_age = settings.JOB_MAX_AGE_SECONDS if max_age_seconds is None else max_age_seconds
        if not effective_max_age or effective_max_age <= 0:
            return 0

        now = datetime.now(timezone.utc)
        cutoff = now - timedelta(seconds=effective_max_age)

        # Read-only fast-path: skip acquiring a write lock when no stale pending jobs exist.
        with SessionLocal() as db:
            has_stale = db.scalar(
                select(AgentJob.id)
                .where(
                    AgentJob.status == JOB_STATUS_PENDING,
                    AgentJob.created_at < cutoff,
                )
                .limit(1)
            )
            if has_stale is None:
                return 0

        cycle_ids: set[int] = set()
        expired_count = 0
        max_attempts = 4
        for attempt in range(max_attempts):
            try:
                with SessionLocal() as db:
                    if db.get_bind().dialect.name == "sqlite":
                        db.execute(text("BEGIN IMMEDIATE"))
                    rows = db.execute(
                        update(AgentJob)
                        .where(
                            AgentJob.status == JOB_STATUS_PENDING,
                            AgentJob.created_at < cutoff,
                        )
                        .values(
                            status=JOB_STATUS_EXPIRED,
                            finished_at=now,
                            error=f"Expired pending job older than {effective_max_age}s",
                        )
                        .returning(AgentJob.payload)
                    ).all()
                    db.commit()
                    expired_count = len(rows)
                    cycle_ids = {
                        (payload or {}).get("cycle_id")
                        for (payload,) in rows
                        if (payload or {}).get("cycle_id") is not None
                    }
                    break
            except OperationalError as exc:
                if "locked" in str(exc).lower() and attempt < max_attempts - 1:
                    _time.sleep(0.02 * (attempt + 1))
                    continue
                raise

        for cycle_id in cycle_ids:
            self._finalize_cycle(cycle_id)
        return expired_count

    def count_stale_backlog(self, max_age_seconds: Optional[int] = None) -> Dict[str, int]:
        """Inspect pending backlog and orphan running cycles without mutating the database."""
        from datetime import timedelta
        from sqlalchemy import func

        effective_max_age = settings.JOB_MAX_AGE_SECONDS if max_age_seconds is None else max_age_seconds
        now = datetime.now(timezone.utc)
        cutoff = now - timedelta(seconds=max(effective_max_age, 0))

        with SessionLocal() as db:
            total_pending = int(
                db.scalar(
                    select(func.count(AgentJob.id)).where(AgentJob.status == JOB_STATUS_PENDING)
                )
                or 0
            )
            stale_pending = int(
                db.scalar(
                    select(func.count(AgentJob.id)).where(
                        AgentJob.status == JOB_STATUS_PENDING,
                        AgentJob.created_at < cutoff,
                    )
                )
                or 0
            )
            total_expired = int(
                db.scalar(
                    select(func.count(AgentJob.id)).where(AgentJob.status == JOB_STATUS_EXPIRED)
                )
                or 0
            )
            total_running_cycles = int(
                db.scalar(
                    select(func.count(DiscoveryCycle.id)).where(DiscoveryCycle.status == "running")
                )
                or 0
            )
            orphan_running_cycles = int(
                db.scalar(
                    select(func.count(DiscoveryCycle.id)).where(
                        DiscoveryCycle.status == "running",
                        DiscoveryCycle.started_at < cutoff,
                    )
                )
                or 0
            )
            total_abandoned_cycles = int(
                db.scalar(
                    select(func.count(DiscoveryCycle.id)).where(DiscoveryCycle.status == "abandoned")
                )
                or 0
            )
        return {
            "total_pending_jobs": total_pending,
            "stale_pending_jobs": stale_pending,
            "expired_jobs": total_expired,
            "running_cycles": total_running_cycles,
            "orphan_running_cycles": orphan_running_cycles,
            "abandoned_cycles": total_abandoned_cycles,
            "max_age_seconds": effective_max_age,
        }

    def claim_next(

        self,

        worker_type: Optional[str] = None,

        claim_seconds: int = 300,

        claimed_by: Optional[str] = None,

        lease_seconds: Optional[int] = None,

        max_age_seconds: Optional[int] = None,

    ) -> Optional[Dict[str, Any]]:

        """Atomically claim the next fresh pending job via single-statement UPDATE...RETURNING.

        Expires pending jobs older than JOB_MAX_AGE_SECONDS before claiming, and uses
        SELECT ... FOR UPDATE SKIP LOCKED inside the UPDATE subquery on PostgreSQL
        and BEGIN IMMEDIATE + conditional UPDATE...RETURNING (with brief lock retry) on SQLite.
        """
        import os
        import threading
        import time as _time
        from sqlalchemy.exc import OperationalError

        self.expire_old_pending_jobs(max_age_seconds=max_age_seconds)
        effective_lease = lease_seconds if lease_seconds is not None else claim_seconds
        owner = claimed_by or f"worker-{os.getpid()}-{threading.get_ident()}"
        max_attempts = 4
        for attempt in range(max_attempts):
            now = datetime.now(timezone.utc)
            try:
                with SessionLocal() as db:
                    dialect_name = db.get_bind().dialect.name
                    if dialect_name == "sqlite":
                        db.execute(text("BEGIN IMMEDIATE"))

                    stmt = self._build_claim_statement(
                        dialect_name=dialect_name,
                        worker_type=worker_type,
                        now=now,
                        claimed_by=owner,
                        lease_seconds=effective_lease,
                        max_age_seconds=max_age_seconds,
                    )
                    job = db.execute(stmt).scalar_one_or_none()
                    if not job:
                        db.rollback()
                        return None
                    result = self._job_to_dict(job)
                    db.commit()
                    return result
            except OperationalError as exc:
                if "locked" in str(exc).lower() and attempt < max_attempts - 1:
                    _time.sleep(0.02 * (attempt + 1))
                    continue
                raise
        return None

    def heartbeat(
        self,
        job_id: int,
        claimed_by: Optional[str] = None,
        lease_seconds: int = 120,
    ) -> bool:
        """Renew lease_expires_at and heartbeat_at if caller still owns the running job."""
        from datetime import timedelta

        now = datetime.now(timezone.utc)
        lease_until = now + timedelta(seconds=lease_seconds)
        conditions = [
            AgentJob.id == job_id,
            AgentJob.status == JOB_STATUS_RUNNING,
        ]
        if claimed_by is not None:
            conditions.append(AgentJob.claimed_by == claimed_by)

        with SessionLocal() as db:
            res = db.execute(
                update(AgentJob)
                .where(*conditions)
                .values(heartbeat_at=now, lease_expires_at=lease_until)
            )
            db.commit()
            return res.rowcount == 1

    # ---- complete ------------------------------------------------------

    def complete(

        self,

        job_id: int,

        result: Optional[Dict[str, Any]] = None,

        expected_started_at: Optional[str] = None,

        claimed_by: Optional[str] = None,

    ) -> bool:

        """Mark a job as completed with an optional result if caller still owns the lease."""

        now = datetime.now(timezone.utc)

        with SessionLocal() as db:

            job = db.get(AgentJob, job_id)

            if not job:

                return False

            if job.status != JOB_STATUS_RUNNING:
                return False
            if expected_started_at and job.started_at and job.started_at.isoformat() != expected_started_at:
                return False
            if claimed_by is not None and job.claimed_by != claimed_by:
                return False

            values: Dict[str, Any] = {
                "status": JOB_STATUS_COMPLETED,
                "finished_at": now,
                "lease_expires_at": None,
                "error": None,
            }
            if result is not None:
                values["result"] = result
            conditions = [
                AgentJob.id == job_id,
                AgentJob.status == JOB_STATUS_RUNNING,
                AgentJob.started_at == job.started_at,
            ]
            if claimed_by is not None:
                conditions.append(AgentJob.claimed_by == claimed_by)
            cycle_id = (job.payload or {}).get("cycle_id")
            res = db.execute(
                update(AgentJob)
                .where(*conditions)
                .values(**values)
            )
            db.commit()
            updated = res.rowcount == 1
        if updated and cycle_id is not None:
            self._finalize_cycle(cycle_id)
        return updated

    # ---- fail ----------------------------------------------------------

    def fail(

        self,

        job_id: int,

        error: str,

        retry: bool = True,

        expected_started_at: Optional[str] = None,

        claimed_by: Optional[str] = None,

    ) -> bool:

        """Mark a job as failed or re-queue for retry if caller still owns the lease."""

        now = datetime.now(timezone.utc)

        with SessionLocal() as db:

            job = db.get(AgentJob, job_id)

            if not job:

                return False

            if job.status != JOB_STATUS_RUNNING:
                return False
            if expected_started_at and job.started_at and job.started_at.isoformat() != expected_started_at:
                return False
            if claimed_by is not None and job.claimed_by != claimed_by:
                return False

            is_terminal_failure = not (retry and job.retry_count < job.max_retries)
            if not is_terminal_failure:
                next_retry_count = job.retry_count + 1
                backoff = compute_retry_backoff_seconds(next_retry_count)
                values = {
                    "error": error,
                    "finished_at": None,
                    "retry_count": next_retry_count,
                    "status": JOB_STATUS_PENDING,
                    "started_at": None,
                    "claimed_by": None,
                    "lease_expires_at": None,
                    "heartbeat_at": None,
                    "next_attempt_at": now + timedelta(seconds=backoff) if backoff > 0 else None,
                }
            else:
                values = {
                    "error": error,
                    "finished_at": now,
                    "lease_expires_at": None,
                    "next_attempt_at": None,
                    "status": JOB_STATUS_FAILED,
                }
            conditions = [
                AgentJob.id == job_id,
                AgentJob.status == JOB_STATUS_RUNNING,
                AgentJob.started_at == job.started_at,
            ]
            if claimed_by is not None:
                conditions.append(AgentJob.claimed_by == claimed_by)
            cycle_id = (job.payload or {}).get("cycle_id")
            res = db.execute(
                update(AgentJob)
                .where(*conditions)
                .values(**values)
            )
            db.commit()
            updated = res.rowcount == 1
        if updated and is_terminal_failure and cycle_id is not None:
            self._finalize_cycle(cycle_id)
        return updated

    def mark_not_implemented(
        self,
        job_id: int,
        reason: str = "Collector not implemented",
        expected_started_at: Optional[str] = None,
        claimed_by: Optional[str] = None,
    ) -> bool:
        """Mark a job as not_implemented without retrying or emitting placeholder items."""
        now = datetime.now(timezone.utc)
        with SessionLocal() as db:
            job = db.get(AgentJob, job_id)
            if not job or job.status != JOB_STATUS_RUNNING:
                return False
            if expected_started_at and job.started_at and job.started_at.isoformat() != expected_started_at:
                return False
            if claimed_by is not None and job.claimed_by != claimed_by:
                return False

            payload = job.payload or {}
            cycle_id = payload.get("cycle_id")
            category = payload.get("category")
            conditions = [
                AgentJob.id == job_id,
                AgentJob.status == JOB_STATUS_RUNNING,
                AgentJob.started_at == job.started_at,
            ]
            if claimed_by is not None:
                conditions.append(AgentJob.claimed_by == claimed_by)
            res = db.execute(
                update(AgentJob)
                .where(*conditions)
                .values(
                    status=JOB_STATUS_NOT_IMPLEMENTED,
                    finished_at=now,
                    lease_expires_at=None,
                    next_attempt_at=None,
                    error=reason,
                    result={
                        "status": JOB_STATUS_NOT_IMPLEMENTED,
                        "category": category,
                        "reason": reason,
                    },
                )
            )
            db.commit()
            updated = res.rowcount == 1
        if updated and cycle_id is not None:
            self._finalize_cycle(cycle_id)
        return updated

    def _finalize_cycle(self, cycle_id: int) -> None:
        from app.autonomous.coordinator import DiscoveryCoordinator

        DiscoveryCoordinator(self).update_cycle_from_jobs(cycle_id)

    # ---- query ---------------------------------------------------------

    def get_job(self, job_id: int) -> Optional[Dict[str, Any]]:

        with SessionLocal() as db:

            job = db.get(AgentJob, job_id)

            return self._job_to_dict(job) if job else None

    def list_jobs(

        self,

        status: Optional[str] = None,

        worker_type: Optional[str] = None,

        limit: int = 50,

    ) -> List[Dict[str, Any]]:

        with SessionLocal() as db:

            stmt = select(AgentJob)

            if status:

                stmt = stmt.where(AgentJob.status == status)

            if worker_type:

                stmt = stmt.where(AgentJob.worker_type == worker_type)

            stmt = stmt.order_by(AgentJob.created_at.desc()).limit(limit)

            rows = db.execute(stmt).scalars().all()

            return [self._job_to_dict(r) for r in rows]

    def count_by_status(self) -> Dict[str, int]:
        from sqlalchemy import func

        with SessionLocal() as db:
            result: Dict[str, int] = {
                status: 0
                for status in (
                    JOB_STATUS_PENDING,
                    JOB_STATUS_RUNNING,
                    JOB_STATUS_COMPLETED,
                    JOB_STATUS_FAILED,
                    JOB_STATUS_EXPIRED,
                    JOB_STATUS_NOT_IMPLEMENTED,
                )
            }
            rows = db.execute(
                select(AgentJob.status, func.count(AgentJob.id)).group_by(AgentJob.status)
            ).all()
            for status_name, cnt in rows:
                result[status_name] = int(cnt or 0)
            return result

    def get_category_last_outcomes(self) -> Dict[str, Dict[str, Any]]:
        """Return the latest job outcome observed per discovery category."""
        with SessionLocal() as db:
            rows = db.execute(
                select(AgentJob).order_by(AgentJob.id.desc()).limit(500)
            ).scalars().all()

        outcomes: Dict[str, Dict[str, Any]] = {}
        for job in rows:
            payload = job.payload or {}
            category = payload.get("category")
            if not category or category in ("research_papers", "arxiv"):
                continue
            if category in outcomes:
                continue
            duration_sec = None
            if job.started_at and job.finished_at:
                s = job.started_at if job.started_at.tzinfo else job.started_at.replace(tzinfo=timezone.utc)
                f = job.finished_at if job.finished_at.tzinfo else job.finished_at.replace(tzinfo=timezone.utc)
                duration_sec = round(max(0.0, (f - s).total_seconds()), 3)
            res = job.result or {}
            outcomes[category] = {
                "status": job.status,
                "worker_type": job.worker_type,
                "job_id": job.id,
                "finished_at": job.finished_at.isoformat() if job.finished_at else None,
                "duration_seconds": duration_sec,
                "collected": res.get("collected", 0) if isinstance(res, dict) else 0,
                "new": res.get("new", 0) if isinstance(res, dict) else 0,
                "error": job.error,
            }
        return outcomes

    # ---- stale recovery ------------------------------------------------

    def recover_stale_jobs(self, older_than_seconds: int = 600) -> int:

        """Retry stale running jobs whose lease expired (or started_at predates cutoff)."""

        from datetime import timedelta
        from sqlalchemy import or_

        now = datetime.now(timezone.utc)
        cutoff = now - timedelta(seconds=older_than_seconds)

        with SessionLocal() as db:

            stmt = select(AgentJob).where(
                and_(
                    AgentJob.status == JOB_STATUS_RUNNING,
                    or_(
                        AgentJob.lease_expires_at < now,
                        and_(
                            AgentJob.lease_expires_at.is_(None),
                            AgentJob.started_at < cutoff,
                        ),
                    ),
                )
            )

            rows = db.execute(stmt).scalars().all()

            count = 0
            cycle_ids = set()

            for job in rows:
                cycle_id = (job.payload or {}).get("cycle_id")
                if cycle_id is not None:
                    cycle_ids.add(cycle_id)

                stale_error = ((job.error or "") + "\nRecovered stale running job").strip()
                if job.retry_count < job.max_retries:
                    values = {
                        "retry_count": job.retry_count + 1,
                        "status": JOB_STATUS_PENDING,
                        "started_at": None,
                        "finished_at": None,
                        "claimed_by": None,
                        "lease_expires_at": None,
                        "heartbeat_at": None,
                        "error": stale_error,
                    }
                else:
                    values = {
                        "status": JOB_STATUS_FAILED,
                        "finished_at": now,
                        "lease_expires_at": None,
                        "error": stale_error + "\nStale job exhausted retries",
                    }
                conditions = [
                    AgentJob.id == job.id,
                    AgentJob.status == JOB_STATUS_RUNNING,
                    AgentJob.started_at == job.started_at,
                ]
                if job.claimed_by is not None:
                    conditions.append(AgentJob.claimed_by == job.claimed_by)
                else:
                    conditions.append(AgentJob.claimed_by.is_(None))
                if job.lease_expires_at is not None:
                    conditions.append(AgentJob.lease_expires_at == job.lease_expires_at)
                else:
                    conditions.append(AgentJob.lease_expires_at.is_(None))
                recovered = db.execute(
                    update(AgentJob)
                    .where(*conditions)
                    .values(**values)
                )
                if recovered.rowcount == 1:
                    count += 1

            db.commit()
        if cycle_ids:
            from app.autonomous.coordinator import DiscoveryCoordinator
            coordinator = DiscoveryCoordinator(self)
            for cycle_id in cycle_ids:
                coordinator.update_cycle_from_jobs(cycle_id)
        return count

    # ---- helpers -------------------------------------------------------

    @staticmethod

    def _job_to_dict(job: AgentJob) -> Dict[str, Any]:

        return {

            "id": job.id,

            "job_type": job.job_type,

            "worker_type": job.worker_type,

            "payload": job.payload,

            "status": job.status,

            "created_at": job.created_at.isoformat()

            if job.created_at

            else None,

            "started_at": job.started_at.isoformat()

            if job.started_at

            else None,

            "finished_at": job.finished_at.isoformat()

            if job.finished_at

            else None,

            "result": job.result,

            "error": job.error,

            "retry_count": job.retry_count,

            "max_retries": job.max_retries,

            "claimed_by": job.claimed_by,

            "lease_expires_at": job.lease_expires_at.isoformat()
            if job.lease_expires_at
            else None,

            "heartbeat_at": job.heartbeat_at.isoformat()
            if job.heartbeat_at
            else None,

            "next_attempt_at": job.next_attempt_at.isoformat()
            if job.next_attempt_at
            else None,

        }


def run_autonomous_cleanup(
    apply: bool = False,
    max_age_seconds: Optional[int] = None,
) -> Dict[str, Any]:
    """Inspect or clean up stale pending jobs and orphan running discovery cycles.

    Dry-run by default (`apply=False`). Pass `apply=True` to mark pending jobs
    older than `JOB_MAX_AGE_SECONDS` as `expired` and orphan `running` cycles as
    `abandoned` (setting `finished_at`).
    """
    from datetime import timedelta

    effective_max_age = settings.JOB_MAX_AGE_SECONDS if max_age_seconds is None else max_age_seconds
    jq = JobQueue()
    before = jq.count_stale_backlog(max_age_seconds=effective_max_age)

    expired_jobs = 0
    abandoned_cycles = 0

    if apply:
        now = datetime.now(timezone.utc)
        cutoff = now - timedelta(seconds=max(effective_max_age, 0))
        expired_jobs = jq.expire_old_pending_jobs(max_age_seconds=effective_max_age)

        with SessionLocal() as db:
            orphan_cycles = db.execute(
                select(DiscoveryCycle).where(
                    DiscoveryCycle.status == "running",
                    DiscoveryCycle.started_at < cutoff,
                )
            ).scalars().all()
            for cycle in orphan_cycles:
                cycle.status = "abandoned"
                cycle.finished_at = now
                started_at = cycle.started_at
                if started_at and started_at.tzinfo is None:
                    started_at = started_at.replace(tzinfo=timezone.utc)
                cycle.duration_seconds = (
                    max(0.0, (now - started_at).total_seconds()) if started_at else 0.0
                )
                abandoned_cycles += 1
            db.commit()

        after = jq.count_stale_backlog(max_age_seconds=effective_max_age)
    else:
        after = {
            **before,
            "stale_pending_jobs": 0,
            "total_pending_jobs": max(0, before["total_pending_jobs"] - before["stale_pending_jobs"]),
            "expired_jobs": before["expired_jobs"] + before["stale_pending_jobs"],
            "orphan_running_cycles": 0,
            "running_cycles": max(0, before["running_cycles"] - before["orphan_running_cycles"]),
            "abandoned_cycles": before["abandoned_cycles"] + before["orphan_running_cycles"],
        }

    mode = "APPLIED" if apply else "DRY RUN (no changes written; pass --apply to execute)"
    print(f"[autonomous-cleanup] {mode}")
    print(
        f"  Max age threshold : {effective_max_age}s\n"
        f"  Before            : pending={before['total_pending_jobs']} "
        f"(stale={before['stale_pending_jobs']}), expired={before['expired_jobs']}, "
        f"running_cycles={before['running_cycles']} (orphan={before['orphan_running_cycles']}), "
        f"abandoned_cycles={before['abandoned_cycles']}\n"
        f"  {'After' if apply else 'Projected after'}   : pending={after['total_pending_jobs']} "
        f"(stale={after['stale_pending_jobs']}), expired={after['expired_jobs']}, "
        f"running_cycles={after['running_cycles']} (orphan={after['orphan_running_cycles']}), "
        f"abandoned_cycles={after['abandoned_cycles']}"
    )
    return {
        "applied": apply,
        "max_age_seconds": effective_max_age,
        "expired_jobs": expired_jobs,
        "abandoned_cycles": abandoned_cycles,
        "before": before,
        "after": after,
    }


__all__ = [

    "JobQueue",

    "JOB_STATUS_PENDING",

    "JOB_STATUS_RUNNING",

    "JOB_STATUS_COMPLETED",

    "JOB_STATUS_FAILED",

    "JOB_STATUS_EXPIRED",

    "JOB_STATUS_NOT_IMPLEMENTED",

    "compute_retry_backoff_seconds",

    "run_autonomous_cleanup",

]
