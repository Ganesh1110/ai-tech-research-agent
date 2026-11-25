"""Phase 6.2 — Discovery coordinator.

Decomposes a discovery cycle into per-category collection jobs and
enqueues them in the job queue.
"""

import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app.database.db import SessionLocal
from app.database.models import AgentJob, DiscoveryCycle
from app.autonomous.job_queue import JobQueue

logger = logging.getLogger(__name__)

# All discovery categories the agent monitors

DISCOVERY_CATEGORIES: List[str] = [
    "github",
    "mcp_skills",
    "ai_models",
    "applications",
    "ethical_hacking",
    "research_papers",
    "developer_tools",
    "react_native",
    "open_source",
    "ai_automation",
]

# Map category -> worker type for the job queue

CATEGORY_WORKER_MAP: Dict[str, str] = {

    "github": "github_collector",

    "mcp_skills": "mcp_collector",

    "ai_models": "ai_models_collector",

    "applications": "applications_collector",

    "ethical_hacking": "ethical_hacking_collector",

    "research_papers": "arxiv_collector",

    "developer_tools": "developer_tools_collector",

    "react_native": "react_native_collector",

    "open_source": "open_source_collector",

    "ai_automation": "ai_automation_collector",

}


class DiscoveryCoordinator:

    """Coordinates discovery cycles and job enqueuing."""

    def __init__(self, job_queue: JobQueue):

        self.job_queue = job_queue

    # ---- cycle lifecycle ----------------------------------------------

    def start_cycle(self) -> DiscoveryCycle:

        """Record the start of a new discovery cycle."""

        with SessionLocal() as db:

            cycle = DiscoveryCycle(status="running")

            db.add(cycle)

            db.commit()

            db.refresh(cycle)

            return cycle

    def finish_cycle(

        self,

        cycle_id: int,

        status: str = "completed",

        items_collected: int = 0,

        items_new: int = 0,

        items_deduped: int = 0,

        high_potential_count: int = 0,

        failed_collectors: Optional[List[str]] = None,

    ) -> None:

        """Mark a cycle as finished with summary stats."""

        now = datetime.now(timezone.utc)

        with SessionLocal() as db:

            cycle = db.get(DiscoveryCycle, cycle_id)

            if not cycle:

                return

            cycle.finished_at = now

            cycle.status = status

            cycle.items_collected = items_collected

            cycle.items_new = items_new

            cycle.items_deduped = items_deduped

            cycle.high_potential_count = high_potential_count

            cycle.failed_collectors = failed_collectors or []

            started_at = cycle.started_at
            if started_at and started_at.tzinfo is None:
                started_at = started_at.replace(tzinfo=timezone.utc)
            duration = max(0.0, (now - started_at).total_seconds()) if started_at else 0.0

            cycle.duration_seconds = duration

            db.commit()

    # ---- job enqueuing ------------------------------------------------

    def enqueue_collection_jobs(self, cycle_id: int) -> int:

        """Enqueue one collection job per discovery category, skipping paused or already active worker types."""

        from sqlalchemy import select
        from app.services.circuit_breaker import CIRCUIT_BREAKER

        with SessionLocal() as db:
            active_worker_types = set(
                db.scalars(
                    select(AgentJob.worker_type).where(
                        AgentJob.status.in_(("pending", "running"))
                    )
                ).all()
            )

        active_categories: List[str] = []
        for category in DISCOVERY_CATEGORIES:
            source_key = f"discovery:{category}"
            worker_type = CATEGORY_WORKER_MAP[category]
            if not CIRCUIT_BREAKER.can_execute(source_key):
                logger.info(
                    "Skipping collection job for category=%s: Circuit breaker active (paused for today)",
                    category,
                )
                continue
            if worker_type in active_worker_types:
                logger.info(
                    "Skipping collection job for category=%s: worker_type=%s already pending/running",
                    category,
                    worker_type,
                )
                continue
            active_categories.append(category)

        expected_jobs = len(active_categories)
        if expected_jobs == 0:
            self.finish_cycle(cycle_id=cycle_id, status="completed")
            return 0

        enqueued = 0
        for category in active_categories:
            worker_type = CATEGORY_WORKER_MAP[category]
            payload: Dict[str, Any] = {
                "cycle_id": cycle_id,
                "category": category,
                "expected_jobs": expected_jobs,
            }
            self.job_queue.enqueue(
                job_type="collect_category",
                worker_type=worker_type,
                payload=payload,
            )
            enqueued += 1
            logger.info(
                "Enqueued collection job: category=%s worker=%s cycle=%s",
                category,
                worker_type,
                cycle_id,
            )

        return enqueued

    def update_cycle_from_jobs(self, cycle_id: int) -> None:
        """Refresh a cycle summary and finish it once all expected jobs are terminal."""
        from sqlalchemy import select

        with SessionLocal() as db:
            jobs = db.execute(
                select(AgentJob).where(AgentJob.payload["cycle_id"].as_integer() == cycle_id)
            ).scalars().all()
            if not jobs:
                return
            terminal = [
                j
                for j in jobs
                if j.status in ("completed", "failed", "not_implemented", "expired")
            ]
            failed = [j for j in terminal if j.status == "failed"]
            collected = sum(int((j.result or {}).get("collected", 0)) for j in terminal if j.status == "completed")
            new = sum(int((j.result or {}).get("new", 0)) for j in terminal if j.status == "completed")
            deduped = sum(int((j.result or {}).get("deduped", 0)) for j in terminal if j.status == "completed")
            high = sum(int((j.result or {}).get("high_potential", 0)) for j in terminal if j.status == "completed")
            cycle = db.get(DiscoveryCycle, cycle_id)
            if not cycle:
                return
            cycle.items_collected = collected
            cycle.items_new = new
            cycle.items_deduped = deduped
            cycle.high_potential_count = high
            cycle.failed_collectors = sorted({j.worker_type for j in failed})
            expected_jobs = max(
                (int((j.payload or {}).get("expected_jobs") or 0) for j in jobs),
                default=0,
            )
            if len(terminal) == len(jobs) and (expected_jobs == 0 or len(jobs) >= expected_jobs):
                now = datetime.now(timezone.utc)
                started_at = cycle.started_at
                if started_at and started_at.tzinfo is None:
                    started_at = started_at.replace(tzinfo=timezone.utc)
                cycle.finished_at = now
                cycle.duration_seconds = (
                    max(0.0, (now - started_at).total_seconds()) if started_at else 0.0
                )
                cycle.status = "failed" if failed else "completed"
            db.commit()

    # ---- stats --------------------------------------------------------

    def get_cycle_history(self, limit: int = 20) -> List[Dict[str, Any]]:

        with SessionLocal() as db:

            from sqlalchemy import select

            from sqlalchemy import desc

            stmt = select(DiscoveryCycle).order_by(desc(DiscoveryCycle.started_at)).limit(limit)

            rows = db.execute(stmt).scalars().all()
            cycle_ids = {r.id for r in rows}
            outcomes_by_cycle: Dict[int, Dict[str, Any]] = {cid: {} for cid in cycle_ids}
            if cycle_ids:
                job_rows = db.execute(
                    select(AgentJob).order_by(AgentJob.id.asc())
                ).scalars().all()
                for job in job_rows:
                    payload = job.payload or {}
                    cid = payload.get("cycle_id")
                    category = payload.get("category")
                    if cid not in outcomes_by_cycle or not category:
                        continue
                    duration_sec = None
                    if job.started_at and job.finished_at:
                        s = job.started_at if job.started_at.tzinfo else job.started_at.replace(tzinfo=timezone.utc)
                        f = job.finished_at if job.finished_at.tzinfo else job.finished_at.replace(tzinfo=timezone.utc)
                        duration_sec = round(max(0.0, (f - s).total_seconds()), 3)
                    res = job.result or {}
                    outcomes_by_cycle[cid][category] = {
                        "status": job.status,
                        "worker_type": job.worker_type,
                        "job_id": job.id,
                        "duration_seconds": duration_sec,
                        "collected": res.get("collected", 0) if isinstance(res, dict) else 0,
                        "new": res.get("new", 0) if isinstance(res, dict) else 0,
                        "error": job.error,
                    }

            return [

                {

                    "id": r.id,

                    "started_at": r.started_at.isoformat() if r.started_at else None,

                    "finished_at": r.finished_at.isoformat() if r.finished_at else None,

                    "duration_seconds": r.duration_seconds,

                    "items_collected": r.items_collected,

                    "items_new": r.items_new,

                    "items_deduped": r.items_deduped,

                    "high_potential_count": r.high_potential_count,

                    "failed_collectors": r.failed_collectors,

                    "category_outcomes": outcomes_by_cycle.get(r.id, {}),

                    "status": r.status,

                }

                for r in rows

            ]


__all__ = [

    "DiscoveryCoordinator",

    "DISCOVERY_CATEGORIES",

    "CATEGORY_WORKER_MAP",

]
