"""Persistent job queue using the application's configured database."""

import json
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import and_, select, text, update

from app.database.db import SessionLocal, engine
from app.database.models import AgentJob

logger = logging.getLogger(__name__)

JOB_STATUS_PENDING = "pending"
JOB_STATUS_RUNNING = "running"
JOB_STATUS_COMPLETED = "completed"
JOB_STATUS_FAILED = "failed"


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
    ):
        """Build a single-statement atomic UPDATE...RETURNING claim query."""
        from datetime import timedelta

        claim_time = now or datetime.now(timezone.utc)
        lease_until = claim_time + timedelta(seconds=lease_seconds)
        candidate = select(AgentJob.id).where(AgentJob.status == JOB_STATUS_PENDING)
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
            )
            .returning(AgentJob)
            .execution_options(synchronize_session=False)
        )

    def claim_next(

        self,

        worker_type: Optional[str] = None,

        claim_seconds: int = 300,

        claimed_by: Optional[str] = None,

        lease_seconds: Optional[int] = None,

    ) -> Optional[Dict[str, Any]]:

        """Atomically claim the next pending job via single-statement UPDATE...RETURNING.

        Uses SELECT ... FOR UPDATE SKIP LOCKED inside the UPDATE subquery on PostgreSQL
        and BEGIN IMMEDIATE + conditional UPDATE...RETURNING (with brief lock retry) on SQLite.
        """
        import os
        import threading
        import time as _time
        from sqlalchemy.exc import OperationalError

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
                values = {
                    "error": error,
                    "finished_at": None,
                    "retry_count": job.retry_count + 1,
                    "status": JOB_STATUS_PENDING,
                    "started_at": None,
                    "claimed_by": None,
                    "lease_expires_at": None,
                    "heartbeat_at": None,
                }
            else:
                values = {
                    "error": error,
                    "finished_at": now,
                    "lease_expires_at": None,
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

        with SessionLocal() as db:

            result: Dict[str, int] = {}

            for status in (

                JOB_STATUS_PENDING,

                JOB_STATUS_RUNNING,

                JOB_STATUS_COMPLETED,

                JOB_STATUS_FAILED,

            ):

                stmt = select(AgentJob).where(AgentJob.status == status)

                count = len(db.execute(stmt).scalars().all())

                result[status] = count

            return result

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

        }


__all__ = [

    "JobQueue",

    "JOB_STATUS_PENDING",

    "JOB_STATUS_RUNNING",

    "JOB_STATUS_COMPLETED",

    "JOB_STATUS_FAILED",

]
