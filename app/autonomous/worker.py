"""Phase 6.2 — Job worker.

Picks jobs from the queue and executes them using the appropriate
collector or specialist. Runs independently of the scheduler.
"""

from datetime import datetime, timezone
import fcntl
import hashlib
import logging
import os
import tempfile
import threading
import time
import uuid
from typing import Any, Callable, Dict, List, Optional

from app.autonomous.discovery_manager import DiscoveryManager
from app.autonomous.job_queue import JobQueue
from app.autonomous.recommendation import RecommendationEngine
from app.collectors.github import fetch_github_repositories
from app.collectors.arxiv import fetch_arxiv_papers
from app.collectors.autonomous_sources import (
    fetch_ai_automation_feeds,
    fetch_ai_models,
    fetch_ethical_hacking_tools,
    fetch_github_category,
    fetch_interesting_applications,
)
from app.config import settings

logger = logging.getLogger(__name__)


class JobWorker:

    """Executes jobs claimed from the job queue."""

    def __init__(
        self,
        job_queue: Optional[JobQueue] = None,
        worker_id: Optional[str] = None,
        lease_seconds: int = 120,
        heartbeat_interval: float = 30.0,
        stale_recovery_interval: float = 60.0,
        on_job_start: Optional[Callable[[Dict[str, Any]], None]] = None,
        on_job_finish: Optional[Callable[[Dict[str, Any]], None]] = None,
    ):

        self.job_queue = job_queue or JobQueue()
        self.worker_id = worker_id or f"worker-{os.getpid()}-{uuid.uuid4().hex[:8]}"
        self.lease_seconds = lease_seconds
        self.heartbeat_interval = heartbeat_interval
        self.stale_recovery_interval = stale_recovery_interval
        self.on_job_start = on_job_start
        self.on_job_finish = on_job_finish
        self.last_job: Optional[Dict[str, Any]] = None
        self._last_stale_recovery = 0.0

        self.discovery_manager = DiscoveryManager()

        self.recommendation_engine = RecommendationEngine()

        self._worker_handlers: Dict[str, Callable] = {

            "github_collector": self._handle_github,

            "mcp_collector": self._handle_mcp,

            "ai_models_collector": self._handle_ai_models,

            "applications_collector": self._handle_applications,

            "ethical_hacking_collector": self._handle_ethical_hacking,

            "arxiv_collector": self._handle_arxiv,

            "developer_tools_collector": self._handle_developer_tools,

            "react_native_collector": self._handle_react_native,

            "open_source_collector": self._handle_open_source,

            "ai_automation_collector": self._handle_ai_automation,

        }

    # ---- main loop -----------------------------------------------------

    def _start_heartbeat(self, job_id: int) -> tuple[threading.Event, threading.Thread]:
        stop_event = threading.Event()

        def _beat():
            while not stop_event.wait(self.heartbeat_interval):
                try:
                    alive = self.job_queue.heartbeat(
                        job_id,
                        claimed_by=self.worker_id,
                        lease_seconds=self.lease_seconds,
                    )
                    if not alive:
                        break
                except Exception:
                    logger.exception("Heartbeat failed for job %s", job_id)

        thread = threading.Thread(
            target=_beat,
            name=f"job-heartbeat-{job_id}",
            daemon=True,
        )
        thread.start()
        return stop_event, thread

    def process_next(self, worker_type: Optional[str] = None) -> bool:

        """Claim and execute the next job. Returns True if a job was processed."""

        now = time.monotonic()
        if now - self._last_stale_recovery >= self.stale_recovery_interval:
            self.job_queue.recover_stale_jobs()
            self._last_stale_recovery = now
        job = self.job_queue.claim_next(
            worker_type=worker_type,
            claimed_by=self.worker_id,
            lease_seconds=self.lease_seconds,
        )

        if not job:

            return False

        if self.on_job_start:
            self.on_job_start(job)

        stop_hb, hb_thread = self._start_heartbeat(job["id"])
        try:

            handler = self._worker_handlers.get(job["worker_type"])

            if not handler:

                raise NotImplementedError(f"No handler for worker: {job['worker_type']}")

            result = handler(job)

            self.job_queue.complete(
                job["id"],
                result=result,
                expected_started_at=job.get("started_at"),
                claimed_by=self.worker_id,
            )

        except NotImplementedError as exc:

            logger.info("Job %s not implemented: %s", job["id"], exc)

            self.job_queue.mark_not_implemented(
                job["id"],
                reason=str(exc),
                expected_started_at=job.get("started_at"),
                claimed_by=self.worker_id,
            )

        except Exception as exc:  # noqa: BLE001

            logger.exception("Job %s failed", job["id"])

            self.job_queue.fail(
                job["id"],
                str(exc),
                retry=True,
                expected_started_at=job.get("started_at"),
                claimed_by=self.worker_id,
            )

        finally:
            stop_hb.set()
            hb_thread.join(timeout=1.0)
            finished_snap = self.job_queue.get_job(job["id"])
            self.last_job = {
                "id": job["id"],
                "worker_type": job["worker_type"],
                "status": finished_snap["status"] if finished_snap else "unknown",
                "finished_at": (finished_snap or {}).get("finished_at") or datetime.now(timezone.utc).isoformat(),
                "error": (finished_snap or {}).get("error"),
            }
            if self.on_job_finish:
                self.on_job_finish(self.last_job)

        cycle_id = (job.get("payload") or {}).get("cycle_id")
        if cycle_id:
            try:
                from app.autonomous.coordinator import DiscoveryCoordinator
                DiscoveryCoordinator(self.job_queue).update_cycle_from_jobs(cycle_id)
            except Exception:
                logger.exception("Unable to update discovery cycle %s", cycle_id)
        return True

    def run_forever(

        self,

        worker_type: Optional[str] = None,

        poll_seconds: float = 2.0,

        max_jobs: Optional[int] = None,

    ) -> int:

        """Process jobs continuously until queue is empty or max_jobs reached."""

        processed = 0

        while True:

            if max_jobs is not None and processed >= max_jobs:

                break

            processed_one = self.process_next(worker_type=worker_type)

            if not processed_one:

                break

            processed += 1

        return processed

    # ---- handlers ------------------------------------------------------

    def _handle_github(self, job: Dict[str, Any]) -> Dict[str, Any]:

        return self._run_collector("github", fetch_github_repositories, job)

    def _handle_mcp(self, job: Dict[str, Any]) -> Dict[str, Any]:

        return self._run_collector("mcp_skills", self._collect_mcp, job)

    def _handle_ai_models(self, job: Dict[str, Any]) -> Dict[str, Any]:

        return self._run_collector("ai_models", self._collect_ai_models, job)

    def _handle_applications(self, job: Dict[str, Any]) -> Dict[str, Any]:

        return self._run_collector("applications", self._collect_applications, job)

    def _handle_ethical_hacking(self, job: Dict[str, Any]) -> Dict[str, Any]:

        return self._run_collector("ethical_hacking", self._collect_ethical_hacking, job)

    def _handle_arxiv(self, job: Dict[str, Any]) -> Dict[str, Any]:
        # In GitHub-first discovery mode, raw arXiv academic papers are deprioritized / skipped
        if getattr(settings, "DISABLE_ARXIV_PRIMARY_DISCOVERY", True):
            logger.info("arXiv preprints skipped from primary discovery (GitHub-first mode active)")
            return {
                "category": "research_papers",
                "collected": 0,
                "new": 0,
                "deduped": 0,
                "high_potential": 0,
            }
        return self._run_collector("research_papers", fetch_arxiv_papers, job)

    def _handle_developer_tools(self, job: Dict[str, Any]) -> Dict[str, Any]:

        return self._run_collector("developer_tools", self._collect_developer_tools, job)

    def _handle_react_native(self, job: Dict[str, Any]) -> Dict[str, Any]:

        return self._run_collector("react_native", self._collect_react_native, job)

    def _handle_open_source(self, job: Dict[str, Any]) -> Dict[str, Any]:

        return self._run_collector("open_source", self._collect_open_source, job)

    def _handle_ai_automation(self, job: Dict[str, Any]) -> Dict[str, Any]:

        return self._run_collector("ai_automation", self._collect_ai_automation, job)

    # ---- generic collector runner -------------------------------------

    def _run_collector(

        self,

        category: str,

        collector_fn,

        job: Dict[str, Any],

    ) -> Dict[str, Any]:

        cycle_id = job.get("payload", {}).get("cycle_id")

        try:

            items = collector_fn()

        except NotImplementedError:

            raise

        except Exception as exc:

            logger.exception("Collector %s failed", category)
            try:
                from app.services.circuit_breaker import CIRCUIT_BREAKER
                CIRCUIT_BREAKER.record_failure(f"discovery:{category}", error_message=str(exc))
            except Exception:
                pass
            raise RuntimeError(f"Collector {category} failed: {exc}") from exc

        collected = len(items)

        new_count = 0

        deduped = 0

        high_potential = 0

        manager = self.discovery_manager

        engine = self.recommendation_engine

        for item in items:

            external_id = item.get("external_id") or item.get("url") or item.get("title", "")

            source = item.get("source", category)

            if manager.is_duplicate(external_id, source, item_data=item):

                deduped += 1

                continue

            scores = manager.score_item(item)

            from app.collectors.github import classify_repository
            item_cat = item.get("category")
            meta = item.get("metadata") or {}
            if not item_cat or item_cat == "github":
                item_cat = classify_repository(
                    title=item.get("title", ""),
                    description=item.get("description", ""),
                    topics=meta.get("topics", []),
                    language=str(meta.get("language") or ""),
                )

            stored = manager.store_discovered_item(

                cycle_id=cycle_id or 0,

                category=item_cat or category,

                item_data={

                    "external_id": external_id,

                    "source": source,

                    "title": item.get("title", "Unknown"),

                    "description": item.get("description", ""),

                    "url": item.get("url", ""),

                    "metadata": item.get("metadata", {}),

                },

                scores=scores,

            )

            if stored:

                new_count += 1

                if scores["overall"] >= 85:

                    high_potential += 1

                engine.recommend(

                    discovered_item_id=stored.id,

                    overall_score=scores["overall"],

                    factor_scores={

                        "relevance": scores["relevance"],

                        "novelty": scores["novelty"],

                        "technical_usefulness": scores["technical_usefulness"],

                        "maturity": scores["maturity"],

                        "application_value": scores["application_value"],

                    },

                )

        try:
            from app.services.circuit_breaker import CIRCUIT_BREAKER
            CIRCUIT_BREAKER.record_result(f"discovery:{category}", new_items=new_count, max_strikes=6)
        except Exception:
            pass

        return {

            "category": category,

            "collected": collected,

            "new": new_count,

            "deduped": deduped,

            "high_potential": high_potential,

        }

    # ---- live category collectors -------------------------------------

    _MCP_TOPICS = [
        "topic:mcp-server",
        "topic:model-context-protocol",
        "topic:mcp",
        "topic:mcp-client",
        "topic:mcp-tool",
    ]
    _DEV_TOOLS_TOPICS = [
        "topic:developer-tools",
        "topic:testing-tools",
        "topic:qa-automation",
        "topic:e2e-testing",
        "topic:test-automation",
        "topic:devtools",
        "topic:coding-assistant",
        "topic:ai-coding",
        "topic:code-generation",
        "topic:cli",
    ]
    _REACT_NATIVE_TOPICS = [
        "topic:react-native",
        "topic:expo",
        "topic:react-native-components",
        "topic:mobile-development",
    ]
    _OPEN_SOURCE_TOPICS = [
        "topic:open-source",
        "topic:ai-framework",
        "topic:local-llm",
        "topic:deepseek",
        "topic:vllm",
        "topic:ollama",
    ]
    _AI_AUTOMATION_TOPICS = [
        "topic:workflow-automation",
        "topic:ai-agent",
        "topic:browser-automation",
        "topic:agentic-ai",
        "topic:autonomous-agent",
    ]
    _category_query_indices: Dict[str, int] = {}

    def _get_rotating_topic(self, category: str, topics: List[str]) -> str:
        idx = self._category_query_indices.get(category, 0)
        topic = topics[idx % len(topics)]
        self._category_query_indices[category] = idx + 1
        return topic

    def _collect_mcp(self) -> list:
        topic = self._get_rotating_topic("mcp_skills", self._MCP_TOPICS)
        return fetch_github_category(
            "mcp_skills",
            topic,
            sort="stars",
            order="desc",
        )

    def _collect_ai_models(self) -> list:
        return fetch_ai_models(limit=max(settings.GITHUB_RESULTS_PER_TOPIC, 1))

    def _collect_applications(self) -> list:
        return fetch_interesting_applications(limit=max(settings.GITHUB_RESULTS_PER_TOPIC, 15))

    def _collect_ethical_hacking(self) -> list:
        return fetch_ethical_hacking_tools(limit=max(settings.GITHUB_RESULTS_PER_TOPIC, 15))

    def _collect_developer_tools(self) -> list:
        topic = self._get_rotating_topic("developer_tools", self._DEV_TOOLS_TOPICS)
        return fetch_github_category(
            "developer_tools",
            topic,
            sort="stars",
            order="desc",
        )

    def _collect_react_native(self) -> list:
        topic = self._get_rotating_topic("react_native", self._REACT_NATIVE_TOPICS)
        return fetch_github_category("react_native", topic, sort="stars", order="desc")

    def _collect_open_source(self) -> list:
        topic = self._get_rotating_topic("open_source", self._OPEN_SOURCE_TOPICS)
        try:
            from app.collectors.github import fetch_github_trending
            trending = fetch_github_trending(limit=10)
        except Exception:
            trending = []
        regular = fetch_github_category(
            "open_source",
            topic,
            sort="stars",
            order="desc",
        )
        return trending + regular

    def _collect_ai_automation(self) -> list:
        topic = self._get_rotating_topic("ai_automation", self._AI_AUTOMATION_TOPICS)
        rss = fetch_ai_automation_feeds()
        try:
            github_automation = fetch_github_category(
                "ai_automation",
                topic,
                sort="stars",
                order="desc",
            )
        except Exception:
            github_automation = []
        return rss + github_automation


class WorkerManager:
    """Supervises background JobWorker threads inside the single API process.

    Platform & deployment limits:
    - Uses `fcntl.flock` for a non-blocking leader lock per database URL, which
      supports macOS and Linux on a single host only (not Windows or multi-host).
    - Multiple `uvicorn` workers (`--workers > 1`) are unsupported for the
      embedded worker loop; run with `--workers 1` or set `WORKER_ENABLED=false`
      and run a standalone worker process instead.
    """

    def __init__(
        self,
        concurrency: Optional[int] = None,
        poll_seconds: Optional[float] = None,
        lease_seconds: Optional[int] = None,
        heartbeat_interval: Optional[float] = None,
        lock_key: Optional[str] = None,
    ):
        self.concurrency = max(1, concurrency or settings.WORKER_CONCURRENCY)
        self.poll_seconds = poll_seconds if poll_seconds is not None else settings.WORKER_POLL_SECONDS
        self.lease_seconds = lease_seconds if lease_seconds is not None else settings.WORKER_LEASE_SECONDS
        self.heartbeat_interval = (
            heartbeat_interval if heartbeat_interval is not None else settings.WORKER_HEARTBEAT_INTERVAL
        )
        self._lock_key = lock_key or settings.DATABASE_URL
        digest = hashlib.sha256(self._lock_key.encode("utf-8")).hexdigest()[:16]
        self._lock_path = os.path.join(tempfile.gettempdir(), f"atra-worker-{digest}.lock")
        self._lock_fd: Optional[int] = None
        self._stop_event = threading.Event()
        self._state_lock = threading.Lock()
        self._threads: List[threading.Thread] = []
        self._running = False
        self._busy_count = 0
        self._last_job: Optional[Dict[str, Any]] = None
        self._blocked_reason: Optional[str] = None

    def _acquire_leader_lock(self) -> bool:
        fd = os.open(self._lock_path, os.O_CREAT | os.O_RDWR, 0o600)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            os.ftruncate(fd, 0)
            os.write(fd, f"{os.getpid()}\n".encode("ascii"))
            self._lock_fd = fd
            return True
        except OSError:
            os.close(fd)
            return False

    def _release_leader_lock(self) -> None:
        fd = self._lock_fd
        self._lock_fd = None
        if fd is not None:
            try:
                fcntl.flock(fd, fcntl.LOCK_UN)
            except OSError:
                pass
            try:
                os.close(fd)
            except OSError:
                pass

    def _on_job_start(self, _job: Dict[str, Any]) -> None:
        with self._state_lock:
            self._busy_count += 1

    def _on_job_finish(self, snapshot: Dict[str, Any]) -> None:
        with self._state_lock:
            self._busy_count = max(0, self._busy_count - 1)
            self._last_job = snapshot

    def _worker_loop(self, worker_index: int) -> None:
        worker = JobWorker(
            worker_id=f"api-worker-{os.getpid()}-{worker_index}",
            lease_seconds=self.lease_seconds,
            heartbeat_interval=self.heartbeat_interval,
            on_job_start=self._on_job_start,
            on_job_finish=self._on_job_finish,
        )
        while not self._stop_event.is_set():
            try:
                processed = worker.process_next()
            except Exception:
                logger.exception("Background API worker loop iteration failed")
                processed = False
            if not processed:
                self._stop_event.wait(self.poll_seconds)

    def start(self) -> bool:
        """Start background worker threads if enabled, backlog is clean, and leader lock is acquired."""
        with self._state_lock:
            if self._running:
                return True
            try:
                backlog = JobQueue().count_stale_backlog()
                stale_pending = backlog.get("stale_pending_jobs", 0)
                if stale_pending > 0:
                    reason = (
                        f"Backlog gate: {stale_pending} stale pending jobs older than "
                        f"{backlog.get('max_age_seconds', settings.JOB_MAX_AGE_SECONDS)}s found. "
                        "Run 'python -m app.main --autonomous-cleanup --apply' before starting the worker."
                    )
                    self._blocked_reason = reason
                    logger.error(reason)
                    return False
                self._blocked_reason = None
            except Exception:
                self._blocked_reason = None
            if not self._acquire_leader_lock():
                logger.warning(
                    "Worker leader lock %s already held; skipping duplicate worker loop",
                    self._lock_path,
                )
                return False
            self._stop_event.clear()
            self._running = True
            self._threads = []
            for idx in range(self.concurrency):
                thread = threading.Thread(
                    target=self._worker_loop,
                    args=(idx,),
                    name=f"api-job-worker-{idx}",
                    daemon=True,
                )
                thread.start()
                self._threads.append(thread)
            return True

    def stop(self, timeout: float = 5.0) -> None:
        """Signal worker threads to stop and release the leader lock."""
        with self._state_lock:
            threads = list(self._threads)
            if not self._running and not threads and self._lock_fd is None:
                return
            self._stop_event.set()
            self._running = False
        for thread in threads:
            thread.join(timeout=timeout)
        with self._state_lock:
            self._threads = []
            self._busy_count = 0
            self._release_leader_lock()

    def is_running(self) -> bool:
        with self._state_lock:
            return self._running and any(t.is_alive() for t in self._threads)

    def is_idle(self) -> bool:
        with self._state_lock:
            return self._busy_count == 0

    def get_status(self) -> Dict[str, Any]:
        blocked_reason = None
        if settings.WORKER_ENABLED:
            with self._state_lock:
                blocked_reason = self._blocked_reason
                is_active = self._running and any(t.is_alive() for t in self._threads)
            if not is_active and not blocked_reason:
                try:
                    backlog = JobQueue().count_stale_backlog()
                    stale_pending = backlog.get("stale_pending_jobs", 0)
                    if stale_pending > 0:
                        blocked_reason = (
                            f"Backlog gate: {stale_pending} stale pending jobs older than "
                            f"{backlog.get('max_age_seconds', settings.JOB_MAX_AGE_SECONDS)}s found. "
                            "Run 'python -m app.main --autonomous-cleanup --apply' before starting the worker."
                        )
                except Exception:
                    pass
        with self._state_lock:
            running = self._running and any(t.is_alive() for t in self._threads)
            effective_blocked = blocked_reason if settings.WORKER_ENABLED else None
            if not settings.WORKER_ENABLED:
                state = "disabled"
            elif effective_blocked:
                state = "blocked"
            elif running and self._busy_count > 0:
                state = "running"
            else:
                state = "idle"
            return {
                "enabled": bool(settings.WORKER_ENABLED),
                "state": state,
                "running": running,
                "idle": self._busy_count == 0,
                "concurrency": self.concurrency,
                "active_jobs": self._busy_count,
                "leader_lock_held": self._lock_fd is not None,
                "blocked_reason": effective_blocked,
                "last_job": self._last_job,
            }


__all__ = [

    "JobWorker",
    "WorkerManager",

]
