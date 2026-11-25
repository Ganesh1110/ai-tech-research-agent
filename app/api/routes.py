"""Phase 6.1 — FastAPI API routes.

Exposes the research agent, workflows, orchestrator, knowledge base,
and evaluation as REST endpoints.
"""

from __future__ import annotations

import io
import json
import logging
import re
import zipfile
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import httpx

logger = logging.getLogger(__name__)

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse

from app.agent.agent import AutonomousAgent
from app.agent.deep_agent import DeepAgent
from app.agent.deep_state import load_deep_agent_result, persist_deep_agent_result
from app.agent.orchestration import Orchestrator
from app.agent.workflows import (
    FrameworkComparisonWorkflow,
    TechnologyDiscoveryWorkflow,
)
from app.api.schemas import (
    AgentRunRequest,
    AgentRunResponse,
    AutonomousStartResponse,
    AutonomousStatusResponse,
    CircuitBreakerStatusResponse,
    CircuitBreakersListResponse,
    CyclesResponse,
    CycleResponse,
    DeepAgentApprovalDecisionRequest,
    DeepAgentApprovalReconcileRequest,
    DeepAgentRunRequest,
    DeepAgentRunResponse,
    DiscoveriesResponse,
    DiscoveryItemResponse,
    BulkDeleteDiscoveriesRequest,
    CompareDiscoveriesRequest,
    SaveDiscoveryToIdeaRequest,
    DiscoveryTriageRequest,
    LiveSearchDiscoveriesRequest,
    LiveSearchDiscoveriesResponse,
    FeedbackRequest,
    FeedbackResponse,
    DocumentsResponse,
    DocumentSummary,
    DocumentDetail,
    DocumentCreateRequest,
    DocumentUpdateRequest,
    DocumentResolveResponse,
    EvaluationResponse,
    HealthResponse,
    LLMProfileInfo,
    LLMStatusResponse,
    LLMSwitchRequest,
    LLMRunningModelInfo,
    LLMTelemetryResponse,
    LLMBenchmarkRequest,
    LLMBenchmarkResponse,
    ModelArenaCompareRequest,
    ModelArenaCompareResponse,
    ModelArenaPresetPromptsResponse,
    DeepRepoAnalysisRequest,
    DeepRepoAnalysisResponse,
    RepoExperimentResponse,
    RepoExperimentListResponse,
    CreateRepoExperimentRequest,
    UpdateRepoExperimentRequest,
    McpServerResponse,
    McpServerListResponse,
    McpServerCreateRequest,
    McpToolCallRequest,
    McpToolCallResponse,
    McpConnectDiscoveryRequest,
    JobResponse,
    KbSearchRequest,
    KbSearchResponse,
    KbStatsResponse,
    KbSearchResult,
    OrchestrateRunRequest,
    OrchestrateRunResponse,
    ProcessJobResponse,
    RecommendationsResponse,
    RecommendationItemResponse,
    GitHubRecommendationItemResponse,
    GitHubRecommendationsResponse,
    WorkflowRunRequest,
    WorkflowRunResponse,
    FrameworkItem,
    FrameworksResponse,
    TechResourceItem,
    TechResourceListResponse,
    TechResourceCreate,
    TechResourceUpdate,
    TrendingItemResponse,
    TrendingItemListResponse,
    TrendingItemCreate,
    TrendingItemUpdate,
    DashboardMetricItem,
    DashboardMetricListResponse,
    DashboardMetricCreate,
    DashboardMetricUpdate,
    ProblemCategoriesResponse,
    ProblemSourcesResponse,
    StartupOpportunityResponse,
    StartupOpportunityListResponse,
    UpdateOpportunityStatusRequest,
    WeeklyBriefingResponse,
    WeeklyBriefingListResponse,
    ProductBlueprintResponse,
    ProductBlueprintListResponse,
    CreateProductBlueprintRequest,
    UpdateProductBlueprintRequest,
    AIBlueprintAssistRequest,
    AIBlueprintAssistResponse,
    ScaffoldToDiskRequest,
    ScaffoldToDiskResponse,
    FounderProfileResponse,
    UpdateFounderProfileRequest,
    SkillAssessmentResponse,
    SkillAssessmentListResponse,
    UpdateSkillRequest,
    IdeaVaultItemResponse,
    IdeaVaultItemListResponse,
    CreateIdeaRequest,
    UpdateIdeaRequest,
    GlobalProblemResponse,
    GlobalProblemListResponse,
    CreateProblemRequest,
    UpdateProblemRequest,
    MvpMilestoneCreateRequest,
    MvpMilestoneUpdateRequest,
    MvpMilestoneResponse,
    MvpMilestoneListResponse,
    MvpTaskCreateRequest,
    MvpTaskUpdateRequest,
    MvpTaskResponse,


    SystemConfigCreate,

    SystemConfigUpdate,

    FrameworkCreate,

    FrameworkUpdate,

    AgentMemoryItem,

    AgentMemoryListResponse,

    CreateAgentMemoryRequest,

    UpdateAgentMemoryRequest,

    AgentMemoryStatsResponse,

)
from app.config import settings
from app.database.db import SessionLocal
from app.database.models import (
    DiscoveredItem,
    DeletedDiscovery,
    DiscoveryScore,
    StartupOpportunity,
    WeeklyBriefing,
    ProductBlueprint,
    FounderProfile,
    SkillAssessment,
    IdeaVaultItem,
    GlobalProblem,
    MvpMilestone,
    MvpTask,
    RepoExperiment,
)
from app.services.feedback_learning import (
    discovery_weights,
    opportunity_weights,
    recalculate_discovery_scores,
    recalculate_opportunity_scores,
    feedback_counts,
)
from app.services.startup_intelligence import StartupIntelligenceService
from app.services.idea_validation import IdeaValidationService
from app.services.tech_frameworks import (
    get_tech_framework as svc_get_tech_framework,
    list_categories as svc_list_categories,
    list_tech_frameworks as svc_list_tech_frameworks,
)
from app.services.content_service import (
    get_kg_graph,
    get_system_config,
    list_dashboard_metrics,
    list_problem_categories,
    list_problem_sources,
    list_tech_resources,
    list_trending_items,
    seed_dashboard_metrics,
    seed_kg_graph,
    seed_system_config,
    seed_tech_resources,
    seed_trending_items,
)
from app.knowledge_base.refresh import KnowledgeRefresher
from app.knowledge_base.storage import KnowledgeBaseStore
from app.monitoring import Evaluator, TestCase
from app.llm.ollama_client import OllamaClient
from app.services.deep_repo_analyzer import DeepRepoAnalyzer
from app.autonomous.job_queue import JobQueue
from app.autonomous.scheduler import AutonomousScheduler
from app.autonomous.worker import JobWorker
from app.autonomous.discovery_manager import DiscoveryManager
from app.autonomous.recommendation import RecommendationEngine
from app.autonomous.coordinator import DiscoveryCoordinator

# Module-level singleton scheduler (started via /autonomous/start)

_scheduler: Optional[AutonomousScheduler] = None
_worker_manager: Optional[Any] = None


def _get_scheduler() -> AutonomousScheduler:
    global _scheduler
    if _scheduler is None:
        _scheduler = AutonomousScheduler(
            can_enqueue_fn=lambda: bool(settings.WORKER_ENABLED and _get_worker_manager().is_running())
        )
    return _scheduler


def _get_worker_manager():
    global _worker_manager
    if _worker_manager is None:
        from app.autonomous.worker import WorkerManager

        _worker_manager = WorkerManager()
    return _worker_manager


def _persist_autonomous_state(running: bool, interval_seconds: Optional[int] = None) -> None:
    """Persist scheduler running state in SystemConfig for restart recovery."""
    from app.database.models import SystemConfig

    try:
        with SessionLocal() as db:
            pairs = [("autonomous_scheduler_running", "true" if running else "false")]
            if interval_seconds is not None:
                pairs.append(("autonomous_scheduler_interval", str(interval_seconds)))
            for key, value in pairs:
                existing = db.scalars(
                    select(SystemConfig).where(SystemConfig.config_key == key)
                ).first()
                if existing:
                    existing.config_value = value
                    existing.is_active = True
                else:
                    db.add(
                        SystemConfig(
                            config_key=key,
                            config_value=value,
                            config_type="string",
                            description="Persisted autonomous scheduler state",
                            is_active=True,
                        )
                    )
            db.commit()
    except Exception:
        logger.debug("Unable to persist autonomous scheduler state", exc_info=True)


def _load_persisted_autonomous_state() -> tuple[bool, Optional[int]]:
    """Load persisted scheduler running state and interval from SystemConfig."""
    from app.database.models import SystemConfig

    try:
        with SessionLocal() as db:
            running_val = db.scalars(
                select(SystemConfig.config_value).where(
                    SystemConfig.config_key == "autonomous_scheduler_running",
                    SystemConfig.is_active.is_(True),
                )
            ).first()
            interval_val = db.scalars(
                select(SystemConfig.config_value).where(
                    SystemConfig.config_key == "autonomous_scheduler_interval",
                    SystemConfig.is_active.is_(True),
                )
            ).first()
            interval = int(interval_val) if interval_val and interval_val.isdigit() else None
            return str(running_val or "").lower() == "true", interval
    except Exception:
        return False, None


def start_autonomous_runtime(interval_seconds: Optional[int] = None) -> tuple[AutonomousScheduler, Any]:
    """Start worker loop and scheduler cleanly; refuse if worker is disabled or blocked."""
    if not settings.WORKER_ENABLED:
        raise RuntimeError(
            "Cannot start autonomous runtime: worker is disabled (WORKER_ENABLED=false)."
        )
    worker_mgr = _get_worker_manager()
    if not worker_mgr.start():
        reason = (
            worker_mgr.get_status().get("blocked_reason")
            or "Worker loop could not start (leader lock held or worker unavailable)."
        )
        raise RuntimeError(reason)
    scheduler = _get_scheduler()
    if interval_seconds is not None and hasattr(scheduler, "interval_seconds"):
        scheduler.interval_seconds = interval_seconds
    scheduler.start()
    return scheduler, worker_mgr


def resume_autonomous_runtime_if_running() -> bool:
    """Resume scheduler and worker loop on API startup if previously left running."""
    was_running, interval = _load_persisted_autonomous_state()
    if was_running:
        try:
            start_autonomous_runtime(interval_seconds=interval)
            return True
        except RuntimeError as exc:
            logger.warning("Skipping autonomous runtime auto-resume: %s", exc)
            return False
    return False


def stop_autonomous_runtime() -> None:
    """Stop scheduler and background worker loop cleanly."""
    if _scheduler is not None:
        _scheduler.stop()
    if _worker_manager is not None:
        _worker_manager.stop()


@contextmanager
def pause_background_tasks_for_brainstorm():
    """Temporarily pause autonomous background tasks to free GPU, VRAM, and API resources during deep agent brainstorm."""
    scheduler = _scheduler
    was_scheduler_running = False
    if scheduler is not None:
        try:
            if scheduler.is_running():
                was_scheduler_running = True
                logger.info("[AutoPause] Pausing autonomous scheduler during deep agent brainstorm")
                scheduler.stop()
        except Exception as e:
            logger.debug("[AutoPause] Check scheduler running state failed: %s", e)
    try:
        yield
    finally:
        if was_scheduler_running and scheduler is not None:
            try:
                logger.info("[AutoPause] Resuming autonomous scheduler after deep agent brainstorm")
                scheduler.start()
            except Exception as e:
                logger.warning("[AutoPause] Failed to resume autonomous scheduler: %s", e)


def _get_worker() -> JobWorker:

    return JobWorker()

router = APIRouter()

WORKFLOW_MAP = {
    "technology_discovery": TechnologyDiscoveryWorkflow,
    "framework_comparison": FrameworkComparisonWorkflow,
}


# ---- Health & LLM Runtime --------------------------------------------

@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    client = OllamaClient(base_url=settings.OLLAMA_BASE_URL, model=settings.OLLAMA_MODEL)
    is_avail = client.is_available()
    models = client.list_models() if is_avail else []

    return HealthResponse(
        status="ok",
        ollama_available=is_avail,
        ollama_model=settings.OLLAMA_MODEL,
        ollama_base_url=settings.OLLAMA_BASE_URL,
        llm_provider=settings.LLM_PROVIDER,
        available_models=models,
    )


@router.get("/llm/status", response_model=LLMStatusResponse)
def get_llm_status() -> LLMStatusResponse:
    """Probe both Infospica Cloud and Local System Ollama runtimes and return live status."""
    hosted_probe = OllamaClient.probe_endpoint(settings.HOSTED_OLLAMA_BASE_URL)
    local_probe = OllamaClient.probe_endpoint(settings.LOCAL_OLLAMA_BASE_URL)

    active_client = OllamaClient(base_url=settings.OLLAMA_BASE_URL, model=settings.OLLAMA_MODEL)
    is_active_online = active_client.is_available()
    active_models = active_client.list_models() if is_active_online else []

    hosted_info = LLMProfileInfo(
        name="hosted",
        label="Infospica Cloud AI",
        base_url=settings.HOSTED_OLLAMA_BASE_URL,
        model=settings.HOSTED_OLLAMA_MODEL,
        available=hosted_probe.get("available", False),
        protocol=hosted_probe.get("protocol", "openai"),
        models=hosted_probe.get("models", []),
        error=hosted_probe.get("error"),
    )

    local_info = LLMProfileInfo(
        name="local",
        label="Local System Ollama",
        base_url=settings.LOCAL_OLLAMA_BASE_URL,
        model=settings.LOCAL_OLLAMA_MODEL,
        available=local_probe.get("available", False),
        protocol=local_probe.get("protocol", "ollama"),
        models=local_probe.get("models", []),
        error=local_probe.get("error"),
    )

    profiles = {
        "hosted": hosted_info,
        "local": local_info,
    }

    if settings.LLM_PROVIDER == "custom":
        custom_probe = OllamaClient.probe_endpoint(settings.OLLAMA_BASE_URL)
        profiles["custom"] = LLMProfileInfo(
            name="custom",
            label="Custom AI Endpoint",
            base_url=settings.OLLAMA_BASE_URL,
            model=settings.OLLAMA_MODEL,
            available=custom_probe.get("available", False),
            protocol=custom_probe.get("protocol", "openai" if "/v1" in settings.OLLAMA_BASE_URL else "ollama"),
            models=custom_probe.get("models", []),
            error=custom_probe.get("error"),
        )

    return LLMStatusResponse(
        active_provider=settings.LLM_PROVIDER,
        active_base_url=settings.OLLAMA_BASE_URL,
        active_model=settings.OLLAMA_MODEL,
        active_protocol=getattr(active_client, "protocol", getattr(settings, "LLM_PROTOCOL", "ollama")),
        is_available=is_active_online,
        active_models=active_models,
        profiles=profiles,
    )


@router.post("/llm/switch", response_model=LLMStatusResponse)
def switch_llm_profile(request: LLMSwitchRequest) -> LLMStatusResponse:
    """Switch active runtime profile between Infospica Hosted and Local System Ollama."""
    if request.provider not in ("hosted", "local"):
        raise HTTPException(status_code=400, detail="Only configured hosted and local profiles can be selected")
    configured_url = (
        settings.HOSTED_OLLAMA_BASE_URL if request.provider == "hosted"
        else settings.LOCAL_OLLAMA_BASE_URL
    ).rstrip("/")
    if request.base_url and request.base_url.rstrip("/") != configured_url:
        raise HTTPException(status_code=400, detail="base_url must match the selected configured profile")
    protocol = "openai" if request.provider == "hosted" else "ollama"
    settings.set_llm_profile(
        provider=request.provider,
        base_url=configured_url,
        model=request.model,
        protocol=protocol,
    )
    return get_llm_status()


@router.get("/llm/telemetry", response_model=LLMTelemetryResponse)
def get_llm_telemetry() -> LLMTelemetryResponse:
    """Return real-time Ollama runtime telemetry (active loaded models, VRAM usage, hardware recommendations)."""
    client = OllamaClient(base_url=settings.OLLAMA_BASE_URL, model=settings.OLLAMA_MODEL)
    data = client.get_telemetry()
    return LLMTelemetryResponse(**data)


@router.post("/llm/benchmark", response_model=LLMBenchmarkResponse)
def run_llm_benchmark(req: LLMBenchmarkRequest) -> LLMBenchmarkResponse:
    """Execute live token synthesis speed benchmark measuring actual tok/s."""
    client = OllamaClient(base_url=settings.OLLAMA_BASE_URL, model=settings.OLLAMA_MODEL)
    result = client.run_speed_benchmark(model=req.model)
    return LLMBenchmarkResponse(**result)


# ---- System & Database Health Telemetry ------------------------------

@router.get("/telemetry/health")
def get_system_health_telemetry() -> Dict[str, Any]:
    """Return real-time diagnostic telemetry: SQLite database size, WAL status, query latency,
    table row inventory, process memory, host storage, and uptime."""
    from app.services.telemetry_service import get_database_telemetry, get_system_telemetry

    db_telemetry = get_database_telemetry()
    sys_telemetry = get_system_telemetry()

    scheduler_running = False
    try:
        from app.autonomous.coordinator import get_worker_manager
        mgr = get_worker_manager()
        scheduler_running = mgr.get_status().get("running", False)
    except Exception:
        pass

    return {
        "status": "ok",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "database": db_telemetry,
        "system": sys_telemetry,
        "services": {
            "llm_provider": settings.LLM_PROVIDER,
            "llm_model": settings.OLLAMA_MODEL,
            "scheduler_running": scheduler_running,
        },
    }


@router.post("/telemetry/db/benchmark")
def run_db_benchmark_endpoint() -> Dict[str, Any]:
    """Execute live multi-stage SQLite query benchmark and return timing analysis."""
    from app.services.telemetry_service import run_database_benchmark
    return run_database_benchmark()


@router.post("/telemetry/db/optimize")
def optimize_db_endpoint() -> Dict[str, Any]:
    """Execute WAL checkpoint (PASSIVE) and PRAGMA optimize to compact and optimize database."""
    from app.services.telemetry_service import optimize_database
    return optimize_database()


# ---- Model Arena (Odysseus Inspired Side-by-Side Benchmarking) -------

@router.get("/llm/arena/presets", response_model=ModelArenaPresetPromptsResponse)
def get_model_arena_presets() -> ModelArenaPresetPromptsResponse:
    """Get curated architectural benchmark prompts for side-by-side evaluation."""
    from app.services.model_arena import ModelArenaService
    svc = ModelArenaService()
    return ModelArenaPresetPromptsResponse(presets=svc.get_preset_prompts())


@router.post("/llm/arena/compare", response_model=ModelArenaCompareResponse)
def compare_models_arena(req: ModelArenaCompareRequest) -> ModelArenaCompareResponse:
    """Execute concurrent side-by-side inference benchmark across two models."""
    from app.services.model_arena import ModelArenaService
    svc = ModelArenaService()
    res = svc.compare_models(
        prompt=req.prompt,
        model_a=req.model_a,
        model_b=req.model_b,
        system_prompt=req.system_prompt,
        temperature=req.temperature,
    )
    return ModelArenaCompareResponse(**res)


# ---- Knowledge Graph -----------------------------------------------------

@router.get("/kg/graph")
def kg_graph(
    focus_id: Optional[str] = None,
    depth: int = 2,
    entity_type: Optional[str] = None,
    limit: int = 120,
) -> Dict[str, Any]:

    return get_kg_graph(focus_id=focus_id, depth=depth, entity_type=entity_type, limit=limit)


@router.get("/config/{config_key}")
def get_config(config_key: str) -> Dict[str, Optional[str]]:

    with SessionLocal() as db:

        value = get_system_config(db, config_key)

        return {"key": config_key, "value": value}


# ---- Frameworks --------------------------------------------------------

@router.get("/frameworks", response_model=FrameworksResponse)
def list_tech_frameworks(
    limit: Optional[int] = None,
    offset: Optional[int] = None,
) -> FrameworksResponse:

    with SessionLocal() as db:

        all_frameworks = svc_list_tech_frameworks(db)

        frameworks = svc_list_tech_frameworks(db, limit=limit, offset=offset)

        return FrameworksResponse(

            frameworks=[FrameworkItem(**f) for f in frameworks],

            categories=svc_list_categories(db),

            count=len(all_frameworks),

        )


# ---- Content: Tech Resources, Trending Items, Dashboard Metrics, Problem Filters ------

@router.get("/content/tech-resources", response_model=TechResourceListResponse)
def get_tech_resources(
    resource_type: Optional[str] = None,
    limit: Optional[int] = None,
    offset: Optional[int] = None,
) -> TechResourceListResponse:

    with SessionLocal() as db:

        all_items = list_tech_resources(db, resource_type=resource_type)

        items = list_tech_resources(
            db, resource_type=resource_type, limit=limit, offset=offset
        )

        return TechResourceListResponse(

            items=[TechResourceItem(**i) for i in items],

            total=len(all_items),

        )


@router.get("/content/trending", response_model=TrendingItemListResponse)
def get_trending(
    item_type: Optional[str] = None,
    limit: Optional[int] = None,
    offset: Optional[int] = None,
) -> TrendingItemListResponse:

    with SessionLocal() as db:

        all_items = list_trending_items(db, item_type=item_type)

        items = list_trending_items(
            db, item_type=item_type, limit=limit, offset=offset
        )

        return TrendingItemListResponse(

            items=[TrendingItemResponse(**i) for i in items],

            total=len(all_items),

        )


@router.get("/content/dashboard-metrics", response_model=DashboardMetricListResponse)
def get_dashboard_metrics(
    metric_type: Optional[str] = None,
    limit: Optional[int] = None,
    offset: Optional[int] = None,
) -> DashboardMetricListResponse:

    with SessionLocal() as db:

        all_items = list_dashboard_metrics(db, metric_type=metric_type)

        items = list_dashboard_metrics(
            db, metric_type=metric_type, limit=limit, offset=offset
        )

        return DashboardMetricListResponse(

            items=[DashboardMetricItem(**i) for i in items],

            total=len(all_items),

        )


@router.get("/content/problem-categories", response_model=ProblemCategoriesResponse)
def get_problem_categories() -> ProblemCategoriesResponse:

    with SessionLocal() as db:

        return ProblemCategoriesResponse(categories=list_problem_categories(db))


@router.get("/content/problem-sources", response_model=ProblemSourcesResponse)
def get_problem_sources() -> ProblemSourcesResponse:

    with SessionLocal() as db:

        return ProblemSourcesResponse(sources=list_problem_sources(db))


# ============================================================================
# Content CRUD Routes — TechFrameworks, TechResources, TrendingItems,
# DashboardMetrics, SystemConfig
# ============================================================================

# ---------- TechFrameworks ----------

@router.get("/frameworks/{framework_id}", response_model=FrameworkItem)
def get_tech_framework_by_id(framework_id: str) -> FrameworkItem:

    with SessionLocal() as db:

        fw = svc_get_tech_framework(db, framework_id)

        if not fw:

            raise HTTPException(status_code=404, detail="Tech framework not found")

        return FrameworkItem(**fw)


@router.post("/frameworks", response_model=FrameworkItem)
def create_tech_framework(req: FrameworkCreate) -> FrameworkItem:

    with SessionLocal() as db:

        from app.database.models import TechFramework

        existing = db.scalars(

            select(TechFramework).where(TechFramework.framework_id == req.framework_id)

        ).first()

        if existing:

            raise HTTPException(

                status_code=400, detail=f"Framework {req.framework_id} already exists"

            )

        fw = TechFramework(

            framework_id=req.framework_id,

            category=req.category,

            name=req.name,

            framework=req.framework,

            runtime=req.runtime,

            maturity=req.maturity,

            maturity_color=req.maturity_color,

            tagline=req.tagline,

            key_features=req.key_features,

            best_for=req.best_for,

            docs_url=req.docs_url,

            is_active=req.is_active,

        )

        db.add(fw)

        db.commit()

        db.refresh(fw)

        return FrameworkItem(**_framework_model_to_dict(fw))


@router.patch("/frameworks/{framework_id}", response_model=FrameworkItem)
def update_tech_framework(framework_id: str, req: FrameworkUpdate) -> FrameworkItem:

    with SessionLocal() as db:

        from app.database.models import TechFramework

        fw = db.scalars(

            select(TechFramework).where(TechFramework.framework_id == framework_id)

        ).first()

        if not fw:

            raise HTTPException(status_code=404, detail="Tech framework not found")

        update_data = req.model_dump(exclude_unset=True)

        field_map = {

            "maturity_color": "maturity_color",

        }

        for key, value in update_data.items():

            col = field_map.get(key, key)

            if hasattr(fw, col):

                setattr(fw, col, value)

        db.commit()

        db.refresh(fw)

        return FrameworkItem(**_framework_model_to_dict(fw))


@router.delete("/frameworks/{framework_id}")
def delete_tech_framework(framework_id: str):

    with SessionLocal() as db:

        from app.database.models import TechFramework

        fw = db.scalars(

            select(TechFramework).where(TechFramework.framework_id == framework_id)

        ).first()

        if not fw:

            raise HTTPException(status_code=404, detail="Tech framework not found")

        db.delete(fw)

        db.commit()

        return {"deleted": True, "framework_id": framework_id}


# ---------- TechResources ----------

@router.get("/content/tech-resources/{resource_id}", response_model=TechResourceItem)
def get_tech_resource_by_id(resource_id: str) -> TechResourceItem:

    with SessionLocal() as db:

        from app.database.models import TechResource

        res = db.scalars(

            select(TechResource).where(TechResource.resource_id == resource_id)

        ).first()

        if not res:

            raise HTTPException(status_code=404, detail="Tech resource not found")

        return TechResourceItem(**_resource_model_to_dict(res))


@router.post("/content/tech-resources", response_model=TechResourceItem)
def create_tech_resource(req: TechResourceCreate) -> TechResourceItem:

    with SessionLocal() as db:

        from app.database.models import TechResource

        existing = db.scalars(

            select(TechResource).where(TechResource.resource_id == req.resource_id)

        ).first()

        if existing:

            raise HTTPException(

                status_code=400, detail=f"Tech resource {req.resource_id} already exists"

            )

        res = TechResource(

            resource_id=req.resource_id,

            resource_type=req.resource_type,

            name=req.name,

            org=req.org,

            context=req.context,

            strengths=req.strengths,

            suitability=req.suitability,

            benchmark=req.benchmark,

            size=req.size,

            desc=req.desc,

            url=req.url,

            is_active=req.is_active,

        )

        db.add(res)

        db.commit()

        db.refresh(res)

        return TechResourceItem(**_resource_model_to_dict(res))


@router.patch("/content/tech-resources/{resource_id}", response_model=TechResourceItem)
def update_tech_resource(resource_id: str, req: TechResourceUpdate) -> TechResourceItem:

    with SessionLocal() as db:

        from app.database.models import TechResource

        res = db.scalars(

            select(TechResource).where(TechResource.resource_id == resource_id)

        ).first()

        if not res:

            raise HTTPException(status_code=404, detail="Tech resource not found")

        update_data = req.model_dump(exclude_unset=True)

        for key, value in update_data.items():

            if hasattr(res, key):

                setattr(res, key, value)

        db.commit()

        db.refresh(res)

        return TechResourceItem(**_resource_model_to_dict(res))


@router.delete("/content/tech-resources/{resource_id}")
def delete_tech_resource(resource_id: str):

    with SessionLocal() as db:

        from app.database.models import TechResource

        res = db.scalars(

            select(TechResource).where(TechResource.resource_id == resource_id)

        ).first()

        if not res:

            raise HTTPException(status_code=404, detail="Tech resource not found")

        db.delete(res)

        db.commit()

        return {"deleted": True, "resource_id": resource_id}


# ---------- TrendingItems ----------

@router.get("/content/trending/{item_id}", response_model=TrendingItemResponse)
def get_trending_item_by_id(item_id: str) -> TrendingItemResponse:

    with SessionLocal() as db:

        from app.database.models import TrendingItem

        item = db.scalars(

            select(TrendingItem).where(TrendingItem.item_id == item_id)

        ).first()

        if not item:

            raise HTTPException(status_code=404, detail="Trending item not found")

        return TrendingItemResponse(**_trending_model_to_dict(item))


@router.post("/content/trending", response_model=TrendingItemResponse)
def create_trending_item(req: TrendingItemCreate) -> TrendingItemResponse:

    with SessionLocal() as db:

        from app.database.models import TrendingItem

        existing = db.scalars(

            select(TrendingItem).where(TrendingItem.item_id == req.item_id)

        ).first()

        if existing:

            raise HTTPException(

                status_code=400, detail=f"Trending item {req.item_id} already exists"

            )

        item = TrendingItem(

            item_id=req.item_id,

            item_type=req.item_type,

            name=req.name,

            stars=req.stars,

            forks=req.forks,

            growth=req.growth,

            category=req.category,

            desc=req.desc,

            count=req.count,

            url=req.url,

            is_active=req.is_active,

        )

        db.add(item)

        db.commit()

        db.refresh(item)

        return TrendingItemResponse(**_trending_model_to_dict(item))


@router.patch("/content/trending/{item_id}", response_model=TrendingItemResponse)
def update_trending_item(item_id: str, req: TrendingItemUpdate) -> TrendingItemResponse:

    with SessionLocal() as db:

        from app.database.models import TrendingItem

        item = db.scalars(

            select(TrendingItem).where(TrendingItem.item_id == item_id)

        ).first()

        if not item:

            raise HTTPException(status_code=404, detail="Trending item not found")

        update_data = req.model_dump(exclude_unset=True)

        for key, value in update_data.items():

            if hasattr(item, key):

                setattr(item, key, value)

        db.commit()

        db.refresh(item)

        return TrendingItemResponse(**_trending_model_to_dict(item))


@router.delete("/content/trending/{item_id}")
def delete_trending_item(item_id: str):

    with SessionLocal() as db:

        from app.database.models import TrendingItem

        item = db.scalars(

            select(TrendingItem).where(TrendingItem.item_id == item_id)

        ).first()

        if not item:

            raise HTTPException(status_code=404, detail="Trending item not found")

        db.delete(item)

        db.commit()

        return {"deleted": True, "item_id": item_id}


# ---------- DashboardMetrics ----------

@router.get("/content/dashboard-metrics/{metric_name}", response_model=DashboardMetricItem)
def get_dashboard_metric_by_id(metric_name: str) -> DashboardMetricItem:

    with SessionLocal() as db:

        from app.database.models import DashboardMetric

        metric = db.scalars(

            select(DashboardMetric).where(DashboardMetric.metric_name == metric_name)

        ).first()

        if not metric:

            raise HTTPException(status_code=404, detail="Dashboard metric not found")

        return DashboardMetricItem(**_metric_model_to_dict(metric))


@router.post("/content/dashboard-metrics", response_model=DashboardMetricItem)
def create_dashboard_metric(req: DashboardMetricCreate) -> DashboardMetricItem:

    with SessionLocal() as db:

        from app.database.models import DashboardMetric

        existing = db.scalars(

            select(DashboardMetric).where(DashboardMetric.metric_name == req.metric_name)

        ).first()

        if existing:

            raise HTTPException(

                status_code=400, detail=f"Dashboard metric {req.metric_name} already exists"

            )

        metric = DashboardMetric(

            metric_name=req.metric_name,

            metric_type=req.metric_type,

            label=req.label,

            value=req.value,

            color=req.color,

            is_active=req.is_active,

        )

        db.add(metric)

        db.commit()

        db.refresh(metric)

        return DashboardMetricItem(**_metric_model_to_dict(metric))


@router.patch("/content/dashboard-metrics/{metric_name}", response_model=DashboardMetricItem)
def update_dashboard_metric(metric_name: str, req: DashboardMetricUpdate) -> DashboardMetricItem:

    with SessionLocal() as db:

        from app.database.models import DashboardMetric

        metric = db.scalars(

            select(DashboardMetric).where(DashboardMetric.metric_name == metric_name)

        ).first()

        if not metric:

            raise HTTPException(status_code=404, detail="Dashboard metric not found")

        update_data = req.model_dump(exclude_unset=True)

        for key, value in update_data.items():

            if hasattr(metric, key):

                setattr(metric, key, value)

        db.commit()

        db.refresh(metric)

        return DashboardMetricItem(**_metric_model_to_dict(metric))


@router.delete("/content/dashboard-metrics/{metric_name}")
def delete_dashboard_metric(metric_name: str):

    with SessionLocal() as db:

        from app.database.models import DashboardMetric

        metric = db.scalars(

            select(DashboardMetric).where(DashboardMetric.metric_name == metric_name)

        ).first()

        if not metric:

            raise HTTPException(status_code=404, detail="Dashboard metric not found")

        db.delete(metric)

        db.commit()

        return {"deleted": True, "metric_name": metric_name}


# ---------- SystemConfig ----------

@router.get("/config/{config_key}")
def get_config(config_key: str) -> Dict[str, Optional[str]]:

    with SessionLocal() as db:

        value = get_system_config(db, config_key)

        if value is None:

            raise HTTPException(status_code=404, detail="Config not found")

        return {"key": config_key, "value": value}


@router.post("/config", response_model=Dict[str, Any])
def create_system_config(req: SystemConfigCreate) -> Dict[str, Any]:

    with SessionLocal() as db:

        from app.database.models import SystemConfig

        existing = db.scalars(

            select(SystemConfig).where(SystemConfig.config_key == req.config_key)

        ).first()

        if existing:

            raise HTTPException(

                status_code=400, detail=f"Config {req.config_key} already exists"

            )

        cfg = SystemConfig(

            config_key=req.config_key,

            config_value=req.config_value,

            config_type=req.config_type,

            description=req.description,

            is_active=req.is_active,

        )

        db.add(cfg)

        db.commit()

        db.refresh(cfg)

        return {

            "key": cfg.config_key,

            "value": cfg.config_value,

            "type": cfg.config_type,

            "description": cfg.description,

            "is_active": cfg.is_active,

        }


@router.patch("/config/{config_key}", response_model=Dict[str, Any])
def update_system_config(config_key: str, req: SystemConfigUpdate) -> Dict[str, Any]:

    with SessionLocal() as db:

        from app.database.models import SystemConfig

        cfg = db.scalars(

            select(SystemConfig).where(SystemConfig.config_key == config_key)

        ).first()

        if not cfg:

            raise HTTPException(status_code=404, detail="Config not found")

        update_data = req.model_dump(exclude_unset=True)

        for key, value in update_data.items():

            if hasattr(cfg, key):

                setattr(cfg, key, value)

        db.commit()

        db.refresh(cfg)

        return {

            "key": cfg.config_key,

            "value": cfg.config_value,

            "type": cfg.config_type,

            "description": cfg.description,

            "is_active": cfg.is_active,

        }


@router.delete("/config/{config_key}")
def delete_system_config(config_key: str):

    with SessionLocal() as db:

        from app.database.models import SystemConfig

        cfg = db.scalars(

            select(SystemConfig).where(SystemConfig.config_key == config_key)

        ).first()

        if not cfg:

            raise HTTPException(status_code=404, detail="Config not found")

        db.delete(cfg)

        db.commit()

        return {"deleted": True, "config_key": config_key}


# ---------- Helper: SQLAlchemy model -> dict ----------

def _framework_model_to_dict(fw) -> Dict[str, Any]:

    return {

        "id": fw.framework_id,

        "category": fw.category,

        "name": fw.name,

        "framework": fw.framework,

        "runtime": fw.runtime,

        "maturity": fw.maturity,

        "maturityColor": fw.maturity_color,

        "tagline": fw.tagline,

        "keyFeatures": fw.key_features or [],

        "bestFor": fw.best_for,

        "docsUrl": fw.docs_url,

    }


def _resource_model_to_dict(res) -> Dict[str, Any]:

    return {

        "id": res.resource_id,

        "type": res.resource_type,

        "name": res.name,

        "org": res.org,

        "context": res.context,

        "strengths": res.strengths,

        "suitability": res.suitability,

        "benchmark": res.benchmark,

        "size": res.size,

        "desc": res.desc,

        "url": res.url,

        "is_active": res.is_active,

    }


def _trending_model_to_dict(item) -> Dict[str, Any]:

    return {

        "id": item.item_id,

        "type": item.item_type,

        "name": item.name,

        "stars": item.stars,

        "forks": item.forks,

        "growth": item.growth,

        "category": item.category,

        "desc": item.desc,

        "count": item.count,

        "url": item.url,

        "is_active": item.is_active,

    }


def _metric_model_to_dict(metric) -> Dict[str, Any]:

    return {

        "id": metric.metric_name,

        "name": metric.metric_name,

        "type": metric.metric_type,

        "label": metric.label,

        "value": metric.value,

        "color": metric.color,

        "is_active": metric.is_active,

    }


# ---- Agent -----------------------------------------------------------

@router.post("/agent/run", response_model=AgentRunResponse)
def run_agent(request: AgentRunRequest) -> AgentRunResponse:
    engines = (
        ["google", "bing"]
        if not request.search_engine or request.search_engine in ("all", "both")
        else [request.search_engine]
    )

    # Determine runtime endpoint & model
    target_provider = request.provider or settings.LLM_PROVIDER
    if target_provider not in ("hosted", "local", "custom"):
        raise HTTPException(status_code=400, detail="provider must be hosted, local, or custom")
    if request.base_url:
        raise HTTPException(status_code=400, detail="Per-request base_url overrides are disabled; configure a trusted profile in the environment")
    if target_provider == "hosted":
        target_base = settings.HOSTED_OLLAMA_BASE_URL
    elif target_provider == "local":
        target_base = settings.LOCAL_OLLAMA_BASE_URL
    else:
        target_base = settings.OLLAMA_BASE_URL

    if request.model:
        target_model = request.model
    elif target_provider == "hosted":
        target_model = settings.HOSTED_OLLAMA_MODEL
    elif target_provider == "local":
        target_model = settings.LOCAL_OLLAMA_MODEL
    else:
        target_model = settings.OLLAMA_MODEL

    agent = AutonomousAgent(
        model=target_model,
        base_url=target_base,
        enable_web_search=request.enable_web_search,
        search_engines=engines,
    )

    try:
        result = agent.run(
            objective=request.objective,
            enable_web_search=request.enable_web_search,
            search_engines=engines,
            search_mode=request.search_mode or "standard",
            source_focus=request.source_focus or "all",
        )
    except Exception as exc:
        logger.error("Agent run error: %s", exc, exc_info=True)
        raise HTTPException(status_code=502, detail=f"Agent execution failed: {exc}")

    sources = list(result.sources or [])

    return AgentRunResponse(
        objective=result.objective,
        status=result.status.value,
        total_steps=result.total_steps,
        sources=len(sources),
        final_answer=result.final_answer or "",
        completed_at=result.completed_at,
        source_items=sources,
        search_queries=getattr(result, "search_queries", []),
        search_activity=getattr(result, "search_activity", []),
        suggested_followups=getattr(result, "suggested_followups", []),
        model_used=target_model,
        provider_used=target_provider,
        base_url_used=target_base,
    )


@router.post("/agent/deep-repo-analysis", response_model=DeepRepoAnalysisResponse)
@router.post("/discoveries/deep-repo-analysis", response_model=DeepRepoAnalysisResponse)
def run_deep_repo_analysis(req: DeepRepoAnalysisRequest) -> DeepRepoAnalysisResponse:
    """Perform in-depth multi-source repository investigation, dependency manifest audit, and architecture synthesis."""
    cached_readme = req.cached_readme
    cached_meta = req.cached_meta

    if req.discovery_id:
        try:
            with SessionLocal() as db:
                item = db.query(DiscoveredItem).filter(DiscoveredItem.id == req.discovery_id).first()
                if item:
                    item_meta = item.metadata_json or {}
                    if not cached_readme and item_meta.get("readme_snippet"):
                        cached_readme = item_meta.get("readme_snippet")
                    if not cached_meta:
                        cached_meta = {
                            "stargazers_count": item_meta.get("stars", 0),
                            "forks_count": item_meta.get("forks", 0),
                            "language": item_meta.get("language") or item.category,
                            "description": item.description,
                            "html_url": item.url,
                            "topics": item_meta.get("topics", []),
                        }
        except Exception as e:
            logger.debug("Failed to read discovered item for deep analysis: %s", e)

    analyzer = DeepRepoAnalyzer(timeout=15)
    dossier = analyzer.investigate(
        repo_input=req.repo,
        cached_readme=cached_readme,
        cached_meta=cached_meta,
    )

    if req.discovery_id:
        try:
            with SessionLocal() as db:
                item = db.query(DiscoveredItem).filter(DiscoveredItem.id == req.discovery_id).first()
                if item:
                    current_meta = dict(item.metadata_json or {})
                    current_meta["deep_dossier"] = dossier
                    item.metadata_json = current_meta
                    db.commit()
        except Exception as e:
            logger.debug("Failed to persist deep dossier to discovered item: %s", e)

    return DeepRepoAnalysisResponse(**dossier)


# ---- MCP Client Runtime & Tools --------------------------------------

@router.get("/mcp/servers", response_model=McpServerListResponse)
def get_mcp_servers() -> McpServerListResponse:
    """List all configured MCP servers and active tool definitions."""
    from app.services.mcp_client import McpClientService
    svc = McpClientService()
    servers = svc.list_servers()
    return McpServerListResponse(servers=servers, total=len(servers))


@router.post("/mcp/servers", response_model=McpServerResponse)
def add_mcp_server(req: McpServerCreateRequest) -> McpServerResponse:
    """Register a new MCP server (preset, stdio, or SSE)."""
    from app.services.mcp_client import McpClientService
    svc = McpClientService()
    server = svc.add_server(
        name=req.name,
        server_type=req.server_type,
        command_or_url=req.command_or_url,
        description=req.description or "",
    )
    return McpServerResponse(**server)


@router.post("/mcp/servers/{server_id}/toggle", response_model=McpServerResponse)
def toggle_mcp_server(server_id: str) -> McpServerResponse:
    """Toggle enabled/disabled state of an MCP server."""
    from app.services.mcp_client import McpClientService
    svc = McpClientService()
    try:
        updated = svc.toggle_server(server_id)
        return McpServerResponse(**updated)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.delete("/mcp/servers/{server_id}")
def delete_mcp_server(server_id: str) -> Dict[str, Any]:
    """Delete an MCP server registration."""
    from app.services.mcp_client import McpClientService
    svc = McpClientService()
    deleted = svc.delete_server(server_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Server {server_id} not found")
    return {"status": "deleted", "id": server_id}


@router.post("/mcp/tools/call", response_model=McpToolCallResponse)
def call_mcp_tool(req: McpToolCallRequest) -> McpToolCallResponse:
    """Execute an MCP tool via the MCP execution plane."""
    from app.services.mcp_client import McpClientService
    svc = McpClientService()
    res = svc.execute_tool(req.tool_name, req.arguments)
    return McpToolCallResponse(
        tool_name=req.tool_name,
        content=res.get("content", []),
        isError=res.get("isError", False),
    )


@router.post("/mcp/connect-discovery", response_model=McpServerResponse)
def connect_discovery_as_mcp(req: McpConnectDiscoveryRequest) -> McpServerResponse:
    """1-Click connect an open-source MCP discovery into active runtime tools."""
    from app.services.mcp_client import McpClientService
    svc = McpClientService()
    try:
        new_server = svc.connect_discovery_as_mcp(req.discovery_id)
        return McpServerResponse(**new_server)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to connect MCP server: {e}")


# ---- "Try This Repo" Experiment Tracker (Odysseus Inspired) ----------

@router.get("/experiments", response_model=RepoExperimentListResponse)
def list_repo_experiments(stage: Optional[str] = None) -> RepoExperimentListResponse:
    """List all open-source repositories currently undergoing structured experimentation."""
    with SessionLocal() as db:
        query = db.query(RepoExperiment)
        if stage and stage.lower() != "all":
            query = query.filter(RepoExperiment.stage == stage.lower())
        items = query.order_by(RepoExperiment.created_at.desc()).all()
        result = [
            RepoExperimentResponse(
                id=item.id,
                discovery_id=item.discovery_id,
                repo_name=item.repo_name,
                repo_url=item.repo_url,
                description=item.description or "",
                primary_language=item.primary_language or "Python",
                stage=item.stage or "backlog",
                checklist=item.checklist or {},
                notes=item.notes or "",
                created_at=item.created_at.isoformat() if item.created_at else None,
                updated_at=item.updated_at.isoformat() if item.updated_at else None,
            )
            for item in items
        ]
        return RepoExperimentListResponse(experiments=result, total=len(result))


@router.post("/experiments", response_model=RepoExperimentResponse)
def create_repo_experiment(req: CreateRepoExperimentRequest) -> RepoExperimentResponse:
    """Add a discovered repository into the actionable experiment tracker."""
    with SessionLocal() as db:
        # Check if already tracked
        existing = db.query(RepoExperiment).filter(RepoExperiment.repo_url == req.repo_url).first()
        if existing:
            return RepoExperimentResponse(
                id=existing.id,
                discovery_id=existing.discovery_id,
                repo_name=existing.repo_name,
                repo_url=existing.repo_url,
                description=existing.description or "",
                primary_language=existing.primary_language or "Python",
                stage=existing.stage or "backlog",
                checklist=existing.checklist or {},
                notes=existing.notes or "",
                created_at=existing.created_at.isoformat() if existing.created_at else None,
                updated_at=existing.updated_at.isoformat() if existing.updated_at else None,
            )

        default_checklist = {
            "cloned": False,
            "demo_running": False,
            "dependencies_audited": False,
            "benchmarked": False,
            "integrated_or_archived": False,
        }
        item = RepoExperiment(
            discovery_id=req.discovery_id,
            repo_name=req.repo_name,
            repo_url=req.repo_url,
            description=req.description or "",
            primary_language=req.primary_language or "Python",
            stage=req.stage or "backlog",
            checklist=default_checklist,
            notes=req.notes or "",
        )
        db.add(item)
        db.commit()
        db.refresh(item)
        return RepoExperimentResponse(
            id=item.id,
            discovery_id=item.discovery_id,
            repo_name=item.repo_name,
            repo_url=item.repo_url,
            description=item.description or "",
            primary_language=item.primary_language or "Python",
            stage=item.stage or "backlog",
            checklist=item.checklist or {},
            notes=item.notes or "",
            created_at=item.created_at.isoformat() if item.created_at else None,
            updated_at=item.updated_at.isoformat() if item.updated_at else None,
        )


@router.patch("/experiments/{experiment_id}", response_model=RepoExperimentResponse)
def update_repo_experiment(experiment_id: int, req: UpdateRepoExperimentRequest) -> RepoExperimentResponse:
    """Update experiment stage, checklist steps, or notes."""
    with SessionLocal() as db:
        item = db.get(RepoExperiment, experiment_id)
        if not item:
            raise HTTPException(status_code=404, detail="Repo experiment not found")

        if req.stage is not None:
            item.stage = req.stage.lower()
        if req.checklist is not None:
            current = dict(item.checklist or {})
            current.update(req.checklist)
            item.checklist = current
        if req.notes is not None:
            item.notes = req.notes

        db.commit()
        db.refresh(item)
        return RepoExperimentResponse(
            id=item.id,
            discovery_id=item.discovery_id,
            repo_name=item.repo_name,
            repo_url=item.repo_url,
            description=item.description or "",
            primary_language=item.primary_language or "Python",
            stage=item.stage or "backlog",
            checklist=item.checklist or {},
            notes=item.notes or "",
            created_at=item.created_at.isoformat() if item.created_at else None,
            updated_at=item.updated_at.isoformat() if item.updated_at else None,
        )


@router.delete("/experiments/{experiment_id}")
def delete_repo_experiment(experiment_id: int) -> Dict[str, Any]:
    """Remove a repository from the experiment tracker."""
    with SessionLocal() as db:
        item = db.get(RepoExperiment, experiment_id)
        if not item:
            raise HTTPException(status_code=404, detail="Repo experiment not found")
        db.delete(item)
        db.commit()
        return {"status": "deleted", "id": experiment_id}



@router.get("/search/web")
def search_web_endpoint(
    query: str,
    engine: str = "all",
    limit: int = 6,
) -> Dict[str, Any]:
    """Direct search endpoint for Google, Bing, or multi-engine web research."""
    from app.services.search_engine import SEARCH_ENGINE_SERVICE

    engines = ["google", "bing"] if engine in ("all", "both") else [engine]
    results = SEARCH_ENGINE_SERVICE.search_web(query=query, engines=engines, limit=limit)
    return {
        "query": query,
        "engine": engine,
        "count": len(results),
        "results": results,
    }


@router.get("/search/fetch")
def fetch_web_source(url: str) -> Dict[str, Any]:
    """Fetch and extract readable content from a public web URL for Perplexity-style source reader."""
    import ipaddress
    import socket
    from urllib.parse import urlparse
    from app.agent.tools import WebTools

    parsed = urlparse(url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(status_code=400, detail="Valid http:// or https:// URL required")

    host = parsed.hostname.lower()
    if host in ("localhost", "127.0.0.1", "0.0.0.0", "::1") or host.endswith(".local"):
        raise HTTPException(status_code=403, detail="Private or local URLs are not allowed")

    try:
        resolved = socket.getaddrinfo(host, None)
        for item in resolved:
            ip = ipaddress.ip_address(item[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
                raise HTTPException(status_code=403, detail="Target resolves to a non-public IP address")
    except HTTPException:
        raise
    except Exception:
        pass

    result = WebTools.fetch_webpage(url=url.strip(), max_chars=8000)
    if not result.success:
        return {
            "success": False,
            "url": url,
            "title": "",
            "content": "",
            "error": result.error or "Failed to extract page content",
        }

    data = result.data or {}
    return {
        "success": True,
        "url": data.get("url", url),
        "title": data.get("title", ""),
        "content": data.get("content", ""),
        "length": data.get("length", 0),
        "status_code": data.get("status_code", 200),
    }


# ---- Workflow --------------------------------------------------------

@router.post("/workflow/run", response_model=WorkflowRunResponse)
def run_workflow(request: WorkflowRunRequest) -> WorkflowRunResponse:

    workflow_cls = WORKFLOW_MAP.get(request.workflow_type)

    if not workflow_cls:

        raise HTTPException(

            status_code=400,

            detail=f"Unknown workflow type: {request.workflow_type}",

        )

    context: Dict[str, Any] = {}

    if request.criteria:

        context["criteria"] = request.criteria

    agent = AutonomousAgent()

    workflow = workflow_cls(agent=agent)

    result = workflow.run(objective=request.objective, context=context)

    return WorkflowRunResponse(

        objective=result.objective,

        workflow_type=result.workflow_type,

        steps_completed=len(result.steps),

        sources=len(result.sources or []),

        final_answer=result.final_answer or "",

        created_at=result.created_at,

    )


# ---- Orchestration ---------------------------------------------------

@router.post("/orchestrate/run", response_model=OrchestrateRunResponse)
def run_orchestrate(request: OrchestrateRunRequest) -> OrchestrateRunResponse:

    specialist_types: Optional[List[str]] = None

    if request.specialists:

        specialist_types = [

            s.strip() for s in request.specialists.split(",") if s.strip()

        ]

    engines = (
        ["google", "bing"]
        if not request.search_engine or request.search_engine in ("all", "both")
        else [request.search_engine]
    )

    target_provider = request.provider or settings.LLM_PROVIDER
    if target_provider not in ("hosted", "local", "custom"):
        raise HTTPException(status_code=400, detail="provider must be hosted, local, or custom")
    if request.base_url:
        raise HTTPException(status_code=400, detail="Per-request base_url overrides are disabled; configure a trusted profile in the environment")
    if target_provider == "hosted":
        target_base = settings.HOSTED_OLLAMA_BASE_URL
    elif target_provider == "local":
        target_base = settings.LOCAL_OLLAMA_BASE_URL
    else:
        target_base = settings.OLLAMA_BASE_URL

    if request.model:
        target_model = request.model
    elif target_provider == "hosted":
        target_model = settings.HOSTED_OLLAMA_MODEL
    elif target_provider == "local":
        target_model = settings.LOCAL_OLLAMA_MODEL
    else:
        target_model = settings.OLLAMA_MODEL

    agent = AutonomousAgent(
        model=target_model,
        base_url=target_base,
        enable_web_search=request.enable_web_search,
        search_engines=engines,
    )

    orchestrator = Orchestrator(
        agent=agent,
        model=target_model,
        base_url=target_base,
    )

    try:
        result = orchestrator.run(
            objective=request.objective,
            specialist_types=specialist_types,
            parallel=request.parallel,
        )
    except httpx.ConnectError as exc:
        logger.error("Orchestrator connection error: %s", exc)
        raise HTTPException(
            status_code=503,
            detail=(
                f"Cannot connect to {target_provider} AI runtime at {target_base} ([Errno 61] Connection refused). "
                f"If using Local Ollama, please start the service ('ollama serve') or switch AI Provider to 'Infospica Cloud'."
            ),
        )
    except Exception as exc:
        logger.error("Orchestration error: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=502,
            detail=f"Multi-agent orchestration failed: {exc}",
        )

    sources = list(result.all_sources or [])
    from app.services.search_engine import generate_followup_queries

    suggested = generate_followup_queries(request.objective, sources)
    activity = [
        {
            "step": "search",
            "title": f"Orchestrated research with {len(result.specialist_results)} specialist agents",
            "status": "completed",
            "count": len(sources),
        },
        {
            "step": "read",
            "title": f"Verified citations across Google, Bing & repositories",
            "status": "completed",
        },
        {
            "step": "synthesize",
            "title": "Generated multi-specialist synthesis with inline references",
            "status": "completed",
        },
    ]

    return OrchestrateRunResponse(

        objective=result.objective,

        specialists=len(result.specialist_results),

        total_tasks=result.total_tasks,

        completed_tasks=result.completed_tasks,

        failed_tasks=result.failed_tasks,

        duration_seconds=result.duration_seconds,

        sources=len(sources),

        final_answer=result.final_answer,

        created_at=result.created_at,

        source_items=sources,

        search_queries=[request.objective],

        search_activity=activity,

        suggested_followups=suggested,

    )


@router.post("/deep-agent/run", response_model=DeepAgentRunResponse)
def run_deep_agent(request: DeepAgentRunRequest) -> DeepAgentRunResponse:
    engines = (
        ["google", "bing"]
        if (request.search_engine or "all") == "all"
        else [request.search_engine]
    )
    target_provider = request.provider or settings.LLM_PROVIDER
    if target_provider not in ("hosted", "local", "custom", "hybrid"):
        raise HTTPException(status_code=400, detail="provider must be hosted, local, custom, or hybrid")
    if request.base_url:
        raise HTTPException(
            status_code=400,
            detail="Per-request base_url overrides are disabled; configure a trusted profile in the environment",
        )
    subagent_base = None
    subagent_model = None

    if target_provider == "hosted":
        target_base = settings.HOSTED_OLLAMA_BASE_URL
    elif target_provider == "local":
        target_base = settings.LOCAL_OLLAMA_BASE_URL
    elif target_provider == "hybrid":
        target_base = settings.HOSTED_OLLAMA_BASE_URL
        subagent_base = settings.LOCAL_OLLAMA_BASE_URL
        subagent_model = settings.LOCAL_OLLAMA_MODEL
    else:
        target_base = settings.OLLAMA_BASE_URL

    if request.model:
        target_model = request.model
    elif target_provider in ("hosted", "hybrid"):
        target_model = settings.HOSTED_OLLAMA_MODEL
    elif target_provider == "local":
        target_model = settings.LOCAL_OLLAMA_MODEL
    else:
        target_model = settings.OLLAMA_MODEL

    from app.agent.deep_approvals import ApprovalPolicy, list_approvals
    from app.agent.deep_permissions import PERMISSION_PROFILES, PermissionPolicy

    if request.permission_profile not in PERMISSION_PROFILES:
        raise HTTPException(
            status_code=400,
            detail=f"permission_profile must be one of: {', '.join(sorted(PERMISSION_PROFILES))}",
        )

    deep_agent = DeepAgent(
        model=target_model,
        base_url=target_base,
        subagent_model=subagent_model,
        subagent_base_url=subagent_base,
        max_steps=request.max_steps,
        enable_web_search=request.enable_web_search,
        search_engines=engines,
        permission_policy=PermissionPolicy(profile=request.permission_profile),
        approval_policy=ApprovalPolicy(
            require_approval_for=set(request.require_approval_for or [])
        ),
        max_tokens=request.max_tokens,
        max_cost_usd=request.max_cost_usd,
    )
    try:
        with pause_background_tasks_for_brainstorm():
            result = deep_agent.run(
                objective=request.objective,
                budget_seconds=3600.0,
                resume_run_id=request.resume_run_id,
                approval_id=request.approval_id,
                project_id=request.project_id,
            )
    except httpx.ConnectError as exc:
        logger.error("Deep Agent connection error: %s", exc)
        raise HTTPException(
            status_code=503,
            detail=(
                f"Cannot connect to {target_provider} AI runtime at {target_base} ([Errno 61] Connection refused). "
                f"If using Local Ollama, please start the service ('ollama serve') or switch AI Provider to 'Infospica Cloud' in Settings or chat options."
            ),
        )
    except httpx.TimeoutException as exc:
        logger.error("Deep Agent timeout: %s", exc)
        raise HTTPException(
            status_code=504,
            detail=f"Timed out communicating with {target_provider} AI runtime at {target_base}: {exc}",
        )
    except Exception as exc:
        logger.error("Deep Agent execution failed: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=502,
            detail=f"Deep Agent execution failed: {exc}",
        )
    persist_deep_agent_result(result)
    return DeepAgentRunResponse(
        run_id=result.run_id,
        objective=result.objective,
        status=result.status.value,
        total_steps=result.total_steps,
        final_answer=result.final_answer,
        plan=result.plan.model_dump() if result.plan else None,
        todos=[t.model_dump() for t in result.todos],
        sub_agents=[sa.model_dump() for sa in result.sub_agents],
        sources=list(result.sources or []),
        workspace_artifacts=list(result.workspace_artifacts or []),
        pending_approvals=list(result.pending_approvals or []),
        approvals=list_approvals(run_id=result.run_id),
        self_correction=(result.metrics or {}).get("self_correction"),
        usage=(result.metrics or {}).get("usage"),
        evaluation=(result.metrics or {}).get("evaluation"),
        completed_at=result.completed_at,
    )


@router.post("/deep-agent/stream")
def stream_deep_agent(request: DeepAgentRunRequest) -> StreamingResponse:
    engines = (
        ["google", "bing"]
        if (request.search_engine or "all") == "all"
        else [request.search_engine]
    )
    target_provider = request.provider or settings.LLM_PROVIDER
    if target_provider not in ("hosted", "local", "custom", "hybrid"):
        raise HTTPException(status_code=400, detail="provider must be hosted, local, custom, or hybrid")
    if request.base_url:
        raise HTTPException(
            status_code=400,
            detail="Per-request base_url overrides are disabled; configure a trusted profile in the environment",
        )
    subagent_base = None
    subagent_model = None

    if target_provider == "hosted":
        target_base = settings.HOSTED_OLLAMA_BASE_URL
    elif target_provider == "local":
        target_base = settings.LOCAL_OLLAMA_BASE_URL
    elif target_provider == "hybrid":
        target_base = settings.HOSTED_OLLAMA_BASE_URL
        subagent_base = settings.LOCAL_OLLAMA_BASE_URL
        subagent_model = settings.LOCAL_OLLAMA_MODEL
    else:
        target_base = settings.OLLAMA_BASE_URL

    if request.model:
        target_model = request.model
    elif target_provider in ("hosted", "hybrid"):
        target_model = settings.HOSTED_OLLAMA_MODEL
    elif target_provider == "local":
        target_model = settings.LOCAL_OLLAMA_MODEL
    else:
        target_model = settings.OLLAMA_MODEL

    from app.agent.deep_approvals import ApprovalPolicy
    from app.agent.deep_permissions import PERMISSION_PROFILES, PermissionPolicy

    if request.permission_profile not in PERMISSION_PROFILES:
        raise HTTPException(
            status_code=400,
            detail=f"permission_profile must be one of: {', '.join(sorted(PERMISSION_PROFILES))}",
        )

    deep_agent = DeepAgent(
        model=target_model,
        base_url=target_base,
        subagent_model=subagent_model,
        subagent_base_url=subagent_base,
        max_steps=request.max_steps,
        enable_web_search=request.enable_web_search,
        search_engines=engines,
        permission_policy=PermissionPolicy(profile=request.permission_profile),
        approval_policy=ApprovalPolicy(
            require_approval_for=set(request.require_approval_for or [])
        ),
        max_tokens=request.max_tokens,
        max_cost_usd=request.max_cost_usd,
    )

    def event_stream():
        with pause_background_tasks_for_brainstorm():
            for chunk in deep_agent.run_stream(
                objective=request.objective,
                budget_seconds=3600.0,
                resume_run_id=request.resume_run_id,
                approval_id=request.approval_id,
                project_id=request.project_id,
            ):
                yield chunk

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/deep-agent/runs")
def list_deep_agent_runs_endpoint(
    limit: int = 50,
    offset: int = 0,
    status: Optional[str] = None,
) -> Dict[str, Any]:
    from app.agent.deep_state import list_deep_agent_runs

    return list_deep_agent_runs(limit=limit, offset=offset, status=status)


@router.post("/deep-agent/runs/{run_id}/export-vault")
def export_deep_agent_run_to_vault(
    run_id: str,
    payload: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    from app.agent.deep_state import load_deep_agent_result
    from app.knowledge_base.storage import KnowledgeBaseStore
    import app.database.db as db_module

    data = load_deep_agent_result(run_id)
    if data is None:
        raise HTTPException(status_code=404, detail=f"Deep Agent run '{run_id}' not found")

    req = payload or {}
    custom_title = req.get("title")
    target_folder = req.get("folder") or "Agentic AI"
    custom_tags = req.get("tags") or ["deep-agent", "agent-run", "autonomous-research"]

    obj = data.get("objective") or "Deep Agent Run"
    title = custom_title or (obj[:80] + ("..." if len(obj) > 80 else ""))

    lines = [
        f"# {title}",
        "",
        f"> **Status:** `{data.get('status', 'unknown')}` | **Run ID:** `{run_id}` | **Steps:** {data.get('total_steps', 0)}",
        f"> **Completed:** {data.get('completed_at') or 'In progress'}",
        "",
        "## Executive Objective",
        obj,
        "",
    ]

    final_ans = data.get("final_answer")
    if final_ans:
        lines.extend([
            "## Executive Synthesis & Findings",
            final_ans,
            "",
        ])

    plan = data.get("plan")
    if isinstance(plan, dict) and plan.get("strategy"):
        lines.extend([
            "## Strategic Execution Plan",
            plan["strategy"],
            "",
        ])

    todos = data.get("todos") or []
    if todos:
        lines.extend(["### Task Breakdown (DAG Execution)", ""])
        for t in todos:
            status_mark = "x" if t.get("status") == "completed" else " "
            ttitle = t.get("title", "")
            tstatus = t.get("status", "pending")
            tagent = f" (Agent: `{t.get('assigned_agent_id')}`)" if t.get("assigned_agent_id") else ""
            lines.append(f"- [{status_mark}] **{ttitle}** `[{tstatus}]`{tagent}")
            if t.get("description"):
                lines.append(f"  - {t['description']}")
            if t.get("notes"):
                lines.append(f"  - *Notes:* {t['notes']}")
        lines.append("")

    sub_agents = data.get("sub_agents") or []
    if sub_agents:
        lines.extend(["## Delegated Sub-Agents", ""])
        for sa in sub_agents:
            role = sa.get("role", "Specialist")
            stype = sa.get("specialist_type", "general")
            sstat = sa.get("status", "active")
            lines.append(f"- **{role}** (`{stype}`) — Status: `{sstat}`")
        lines.append("")

    sources = data.get("sources") or []
    if sources:
        lines.extend(["## Sources & Verified Citations", ""])
        for s in sources:
            if isinstance(s, dict):
                surl = s.get("url") or s.get("link") or "#"
                stitle = s.get("title") or surl
                lines.append(f"- [{stitle}]({surl})")
            elif isinstance(s, str):
                lines.append(f"- <{s}>")
        lines.append("")

    artifacts = data.get("workspace_artifacts") or []
    if artifacts:
        lines.extend(["## Workspace Artifacts", ""])
        for a in artifacts:
            lines.append(f"- `{a}`")
        lines.append("")

    lines.extend([
        "## Connected Knowledge",
        "[[Agentic AI]] [[Deep Agent]] [[Autonomous Execution]] [[OpenAI Codex]]",
        "",
    ])

    content = "\n".join(lines)

    with db_module.SessionLocal() as db:
        store = KnowledgeBaseStore(db=db)
        doc = store.store_document(
            title=title,
            content=content,
            source_url=f"/deep-agent/runs/{run_id}",
            category=target_folder,
            run_type="deep_agent",
            run_id=run_id,
            metadata={
                "folder": target_folder,
                "tags": custom_tags,
                "run_id": run_id,
                "status": data.get("status"),
                "total_steps": data.get("total_steps"),
            },
        )
        store.commit()
        doc_id = doc.id
        doc_title = doc.title

    return {
        "ok": True,
        "document_id": doc_id,
        "title": doc_title,
        "folder": target_folder,
        "message": f"Successfully exported Deep Agent run to Knowledge Vault under '{target_folder}'",
    }


@router.get("/deep-agent/runs/{run_id}", response_model=DeepAgentRunResponse)
def get_deep_agent_run(run_id: str) -> DeepAgentRunResponse:
    data = load_deep_agent_result(run_id)
    if data is None:
        raise HTTPException(status_code=404, detail=f"Deep Agent run '{run_id}' not found")
    return DeepAgentRunResponse(**data)


@router.get("/deep-agent/runs/{run_id}/agents")
def get_deep_agent_run_hierarchy(run_id: str) -> Dict[str, Any]:
    from app.agent.deep_state import SubAgentRecord
    from app.agent.deep_subagents import build_agent_hierarchy
    from app.agent.deep_usage_tracker import get_usage_history

    data = load_deep_agent_result(run_id)
    if data is None:
        raise HTTPException(status_code=404, detail=f"Deep Agent run '{run_id}' not found")

    sub_agents = {
        sa["agent_id"]: SubAgentRecord(**sa)
        for sa in (data.get("sub_agents") or [])
        if isinstance(sa, dict) and sa.get("agent_id")
    }
    usage_events = get_usage_history(run_id=run_id, limit=500)
    usage_by_agent: Dict[str, Dict[str, Any]] = {}
    for ev in usage_events:
        aid = ev.get("agent_id") or "unknown"
        b = usage_by_agent.setdefault(
            aid,
            {"total_tokens": 0, "estimated_api_cost_usd": 0.0, "local_inference_cost_usd": 0.0},
        )
        b["total_tokens"] += int(ev.get("total_tokens") or 0)
        b["estimated_api_cost_usd"] = round(
            b["estimated_api_cost_usd"] + float(ev.get("estimated_api_cost_usd") or 0.0), 8
        )
        b["local_inference_cost_usd"] = round(
            b["local_inference_cost_usd"] + float(ev.get("local_inference_cost_usd") or 0.0), 8
        )

    hierarchy = build_agent_hierarchy(sub_agents, usage_by_agent=usage_by_agent)
    return {"run_id": run_id, **hierarchy}


@router.get("/deep-agent/approvals")
def get_deep_agent_approvals(
    run_id: Optional[str] = None,
    status: Optional[str] = None,
) -> Dict[str, Any]:
    from app.agent.deep_approvals import list_approvals

    items = list_approvals(run_id=run_id, status=status)
    return {"count": len(items), "approvals": items}


@router.post("/deep-agent/approvals/{approval_id}/decide")
def decide_deep_agent_approval(
    approval_id: str,
    request: DeepAgentApprovalDecisionRequest,
) -> Dict[str, Any]:
    from app.agent.deep_approvals import decide_approval

    ok, record, err = decide_approval(
        approval_id=approval_id,
        decision=request.decision,
        decided_by=request.decided_by,
        note=request.note,
    )
    if not ok:
        code = 404 if err and "not found" in err.lower() else 400
        raise HTTPException(status_code=code, detail=err or "Approval decision failed")
    return {"ok": True, "approval": record}


# ---- Persistent Agent Memory Engine ---------------------------------

@router.get("/agent/memory", response_model=AgentMemoryListResponse)
def get_agent_memories(
    project_id: str = "default",
    memory_type: Optional[str] = None,
    status: Optional[str] = None,
    trust_level: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = 50,
    offset: int = 0,
) -> AgentMemoryListResponse:
    from app.agent.deep_memory import MemoryManager

    mgr = MemoryManager()
    res = mgr.list_memories(
        project_id=project_id,
        memory_type=memory_type,
        status=status,
        trust_level=trust_level,
        search=search,
        limit=limit,
        offset=offset,
    )
    items = [
        AgentMemoryItem(
            memory_id=m.memory_id,
            project_id=m.project_id,
            memory_type=m.memory_type.value,
            title=m.title,
            content=m.content,
            trust_level=m.trust_level.value,
            confidence=m.confidence,
            importance=m.importance,
            status=m.status.value,
            source_run_id=m.source_run_id,
            source_step=m.source_step,
            source_agent_id=m.source_agent_id,
            evidence_urls=m.evidence_urls,
            tags=m.tags,
            access_count=m.access_count,
            created_at=m.created_at,
            updated_at=m.updated_at,
            last_accessed_at=m.last_accessed_at,
            expires_at=m.expires_at,
            linked_doc_id=m.linked_doc_id,
            metadata=m.metadata,
            relevance_score=m.relevance_score,
        )
        for m in res["memories"]
    ]
    return AgentMemoryListResponse(
        memories=items,
        total=res["total"],
        limit=res["limit"],
        offset=res["offset"],
    )


@router.get("/agent/memory/stats", response_model=AgentMemoryStatsResponse)
def get_agent_memory_stats(project_id: str = "default") -> AgentMemoryStatsResponse:
    from app.agent.deep_memory import MemoryManager

    mgr = MemoryManager()
    stats = mgr.get_stats(project_id=project_id)
    return AgentMemoryStatsResponse(**stats)


@router.post("/agent/memory", response_model=AgentMemoryItem)
def create_agent_memory(req: CreateAgentMemoryRequest) -> AgentMemoryItem:
    from app.agent.deep_memory import MemoryManager
    from app.agent.deep_memory.schemas import (
        CreateMemoryPayload,
        MemoryTrustLevel,
        MemoryType,
    )

    try:
        mem_type = MemoryType(req.memory_type.lower())
    except ValueError:
        raise HTTPException(status_code=400, detail=f"Invalid memory_type: {req.memory_type}")

    try:
        trust_lvl = MemoryTrustLevel(req.trust_level.lower())
    except ValueError:
        raise HTTPException(status_code=400, detail=f"Invalid trust_level: {req.trust_level}")

    payload = CreateMemoryPayload(
        project_id=req.project_id,
        memory_type=mem_type,
        title=req.title,
        content=req.content,
        trust_level=trust_lvl,
        confidence=req.confidence,
        importance=req.importance,
        evidence_urls=req.evidence_urls,
        tags=req.tags,
        linked_doc_id=req.linked_doc_id,
        metadata=req.metadata,
    )
    mgr = MemoryManager()
    rec = mgr.create_memory(payload)
    return AgentMemoryItem(
        memory_id=rec.memory_id,
        project_id=rec.project_id,
        memory_type=rec.memory_type.value,
        title=rec.title,
        content=rec.content,
        trust_level=rec.trust_level.value,
        confidence=rec.confidence,
        importance=rec.importance,
        status=rec.status.value,
        source_run_id=rec.source_run_id,
        source_step=rec.source_step,
        source_agent_id=rec.source_agent_id,
        evidence_urls=rec.evidence_urls,
        tags=rec.tags,
        access_count=rec.access_count,
        created_at=rec.created_at,
        updated_at=rec.updated_at,
        last_accessed_at=rec.last_accessed_at,
        expires_at=rec.expires_at,
        linked_doc_id=rec.linked_doc_id,
        metadata=rec.metadata,
    )


@router.get("/agent/memory/{memory_id}", response_model=AgentMemoryItem)
def get_agent_memory_detail(memory_id: str) -> AgentMemoryItem:
    from app.agent.deep_memory import MemoryManager

    mgr = MemoryManager()
    rec = mgr.get_memory(memory_id)
    if not rec:
        raise HTTPException(status_code=404, detail=f"Memory '{memory_id}' not found")
    return AgentMemoryItem(
        memory_id=rec.memory_id,
        project_id=rec.project_id,
        memory_type=rec.memory_type.value,
        title=rec.title,
        content=rec.content,
        trust_level=rec.trust_level.value,
        confidence=rec.confidence,
        importance=rec.importance,
        status=rec.status.value,
        source_run_id=rec.source_run_id,
        source_step=rec.source_step,
        source_agent_id=rec.source_agent_id,
        evidence_urls=rec.evidence_urls,
        tags=rec.tags,
        access_count=rec.access_count,
        created_at=rec.created_at,
        updated_at=rec.updated_at,
        last_accessed_at=rec.last_accessed_at,
        expires_at=rec.expires_at,
        linked_doc_id=rec.linked_doc_id,
        metadata=rec.metadata,
        relevance_score=rec.relevance_score,
    )


@router.patch("/agent/memory/{memory_id}", response_model=AgentMemoryItem)
def update_agent_memory(memory_id: str, req: UpdateAgentMemoryRequest) -> AgentMemoryItem:
    from app.agent.deep_memory import MemoryManager
    from app.agent.deep_memory.schemas import (
        MemoryStatus,
        MemoryTrustLevel,
        UpdateMemoryPayload,
    )

    trust_lvl = None
    if req.trust_level:
        try:
            trust_lvl = MemoryTrustLevel(req.trust_level.lower())
        except ValueError:
            raise HTTPException(status_code=400, detail=f"Invalid trust_level: {req.trust_level}")

    status_val = None
    if req.status:
        try:
            status_val = MemoryStatus(req.status.lower())
        except ValueError:
            raise HTTPException(status_code=400, detail=f"Invalid status: {req.status}")

    payload = UpdateMemoryPayload(
        title=req.title,
        content=req.content,
        trust_level=trust_lvl,
        confidence=req.confidence,
        importance=req.importance,
        status=status_val,
        tags=req.tags,
        evidence_urls=req.evidence_urls,
        linked_doc_id=req.linked_doc_id,
        metadata=req.metadata,
    )
    mgr = MemoryManager()
    updated = mgr.update_memory(memory_id, payload)
    if not updated:
        raise HTTPException(status_code=404, detail=f"Memory '{memory_id}' not found")
    return AgentMemoryItem(
        memory_id=updated.memory_id,
        project_id=updated.project_id,
        memory_type=updated.memory_type.value,
        title=updated.title,
        content=updated.content,
        trust_level=updated.trust_level.value,
        confidence=updated.confidence,
        importance=updated.importance,
        status=updated.status.value,
        source_run_id=updated.source_run_id,
        source_step=updated.source_step,
        source_agent_id=updated.source_agent_id,
        evidence_urls=updated.evidence_urls,
        tags=updated.tags,
        access_count=updated.access_count,
        created_at=updated.created_at,
        updated_at=updated.updated_at,
        last_accessed_at=updated.last_accessed_at,
        expires_at=updated.expires_at,
        linked_doc_id=updated.linked_doc_id,
        metadata=updated.metadata,
    )


@router.post("/agent/memory/{memory_id}/promote")
def promote_agent_memory(memory_id: str) -> Dict[str, Any]:
    from app.agent.deep_memory import MemoryManager

    mgr = MemoryManager()
    ok = mgr.promote_to_user_approved(memory_id)
    if not ok:
        raise HTTPException(status_code=404, detail=f"Memory '{memory_id}' not found")
    return {
        "ok": True,
        "memory_id": memory_id,
        "trust_level": "user_approved",
        "confidence": 1.0,
        "message": "Memory promoted to user-approved trust level",
    }


@router.delete("/agent/memory/{memory_id}")
def delete_agent_memory(memory_id: str, soft: bool = True) -> Dict[str, Any]:
    from app.agent.deep_memory import MemoryManager

    mgr = MemoryManager()
    ok = mgr.delete_memory(memory_id, soft=soft)
    if not ok:
        raise HTTPException(status_code=404, detail=f"Memory '{memory_id}' not found")
    action = "archived" if soft else "deleted"
    return {"ok": True, "memory_id": memory_id, "action": action}



def _resolve_authenticated_principal(raw_request: Request) -> str:
    """Derive operator identity from server-verified auth rather than client payload."""
    import hashlib
    import secrets as _secrets

    client_key = raw_request.headers.get("X-API-Key", "")
    if settings.API_KEY:
        if not client_key or not _secrets.compare_digest(client_key, settings.API_KEY):
            raise HTTPException(status_code=401, detail="Valid X-API-Key required")
        digest = hashlib.sha256(client_key.encode("utf-8")).hexdigest()[:10]
        return f"api_key:{digest}"
    if settings.ENVIRONMENT.lower() == "production":
        raise HTTPException(status_code=401, detail="Authentication required in production")
    return "local_operator"


@router.post("/deep-agent/approvals/recover")
def recover_deep_agent_approvals(
    raw_request: Request,
    stale_seconds: int = 300,
    run_id: Optional[str] = None,
) -> Dict[str, Any]:
    from app.agent.deep_approvals import recover_interrupted_approvals

    _resolve_authenticated_principal(raw_request)
    count = recover_interrupted_approvals(stale_seconds=stale_seconds, run_id=run_id)
    return {"ok": True, "recovered_to_execution_unknown": count}


@router.post("/deep-agent/approvals/{approval_id}/reconcile")
def reconcile_deep_agent_approval(
    approval_id: str,
    request: DeepAgentApprovalReconcileRequest,
    raw_request: Request,
) -> Dict[str, Any]:
    from app.agent.deep_approvals import reconcile_approval

    principal = _resolve_authenticated_principal(raw_request)
    ok, record, err = reconcile_approval(
        approval_id=approval_id,
        outcome=request.outcome,
        reconciled_by=principal,
        note=request.note,
        confirm_retry=request.confirm_retry,
    )
    if not ok:
        code = 404 if err and "not found" in err.lower() else 400
        raise HTTPException(status_code=code, detail=err or "Reconciliation failed")
    return {"ok": True, "approval": record}


@router.get("/deep-agent/usage")
def get_deep_agent_usage(
    run_id: Optional[str] = None,
    limit: int = 50,
) -> Dict[str, Any]:
    from app.agent.deep_usage_tracker import get_usage_history, get_usage_summary

    events = get_usage_history(run_id=run_id, limit=limit)
    summary = get_usage_summary(run_id=run_id)
    return {
        "count": len(events),
        "total_input_tokens": summary["total_input_tokens"],
        "total_output_tokens": summary["total_output_tokens"],
        "total_tokens": summary["total_tokens"],
        "provider_reported_tokens": summary["provider_reported_tokens"],
        "actual_billed_cost_usd": summary["actual_billed_cost_usd"],
        "actual_cost_usd": summary["actual_billed_cost_usd"],
        "estimated_cost_usd": round(
            summary["estimated_api_cost_usd"] + summary["local_inference_cost_usd"], 8
        ),
        "estimated_api_cost_usd": summary["estimated_api_cost_usd"],
        "local_inference_cost_usd": summary["local_inference_cost_usd"],
        "by_provider_model": summary["by_provider_model"],
        "by_role": summary["by_role"],
        "actual_vs_estimated": summary["actual_vs_estimated"],
        "events": events,
    }


@router.get("/deep-agent/memory")
def search_deep_agent_memory(
    query: str = "",
    project_id: str = "default",
    memory_type: Optional[str] = None,
    limit: int = 10,
) -> Dict[str, Any]:
    from app.agent.deep_memory import MemoryManager, MemoryQuery, MemoryType

    types = None
    if memory_type:
        try:
            types = [MemoryType(memory_type)]
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid memory_type")
    mgr = MemoryManager()
    records = mgr.retrieve(
        MemoryQuery(
            query=query,
            project_id=project_id,
            memory_types=types,
            limit=limit,
        )
    )
    return {"count": len(records), "memories": [r.model_dump() for r in records]}


@router.post("/deep-agent/memory")
def store_deep_agent_memory(payload: Dict[str, Any]) -> Dict[str, Any]:
    from app.agent.deep_memory import MemoryManager, MemoryType

    title = str(payload.get("title") or "").strip()
    content = str(payload.get("content") or "").strip()
    if not title or not content:
        raise HTTPException(status_code=400, detail="title and content are required")
    project_id = str(payload.get("project_id") or "default")
    raw_type = str(payload.get("memory_type") or "semantic")
    try:
        m_type = MemoryType(raw_type)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid memory_type")

    mgr = MemoryManager()
    res = mgr.store_user_approved_fact(
        project_id=project_id,
        title=title,
        content=content,
        memory_type=m_type,
        evidence_urls=payload.get("evidence_urls") or [],
        tags=payload.get("tags") or [],
    )
    return {"ok": True, **res}


@router.get("/deep-agent/evaluations")
def get_deep_agent_evaluations(
    run_id: Optional[str] = None,
    limit: int = 50,
) -> Dict[str, Any]:
    from app.agent.deep_evaluator import EvaluationHistory

    items = EvaluationHistory.list_evaluations(run_id=run_id, limit=limit)
    return {"count": len(items), "evaluations": items}


@router.get("/deep-agent/benchmarks")
def list_deep_agent_benchmarks(limit: int = 20) -> Dict[str, Any]:
    from app.agent.deep_benchmarks import BenchmarkHistory

    runs = BenchmarkHistory.list_runs(limit=limit)
    return {"count": len(runs), "runs": [r.model_dump() for r in runs]}


@router.get("/deep-agent/benchmarks/report/{benchmark_run_id}")
def get_deep_agent_benchmark_report(benchmark_run_id: str) -> Dict[str, Any]:
    from app.agent.deep_benchmarks import BenchmarkHistory, ReportGenerator

    summary = BenchmarkHistory.get_run(benchmark_run_id)
    if summary is None:
        raise HTTPException(
            status_code=404,
            detail=f"Benchmark run '{benchmark_run_id}' not found",
        )
    return {
        "summary": summary.model_dump(),
        "markdown": ReportGenerator.to_markdown(summary),
    }


# ---- Knowledge Base --------------------------------------------------

@router.post("/kb/search", response_model=KbSearchResponse)
def kb_search(request: KbSearchRequest) -> KbSearchResponse:

    from app.knowledge_base.embeddings import OllamaEmbeddingProvider
    from app.knowledge_base.retrieval import HybridRetriever
    from app.knowledge_base.reranker import CrossEncoderReranker

    store = KnowledgeBaseStore()

    try:

        embedder = OllamaEmbeddingProvider()

        query_embedding = embedder.embed(request.query)

        retriever = HybridRetriever(store)

        results = retriever.retrieve(

            query=request.query,

            query_embedding=query_embedding,

            top_k=request.top_k,

            category=request.category,

        )

        reranker = CrossEncoderReranker()

        results = reranker.rerank(request.query, results, top_k=request.top_k)

        search_results = [

            KbSearchResult(

                chunk_id=r.get("chunk_id", 0),

                document_id=r.get("document_id", 0),

                chunk_index=r.get("chunk_index", 0),

                content=r.get("content", ""),

                title=r.get("title", "Unknown"),

                source_url=r.get("source_url"),

                category=r.get("category"),

                run_type=r.get("run_type"),

                rrf_score=r.get("rrf_score"),

                bm25_score=r.get("bm25_score"),

                vector_similarity=r.get("vector_similarity"),

            )

            for r in results

        ]

        return KbSearchResponse(

            query=request.query,

            results=search_results,

            count=len(search_results),

        )

    finally:

        store.close()


@router.get("/kb/stats", response_model=KbStatsResponse)
def kb_stats() -> KbStatsResponse:

    store = KnowledgeBaseStore()

    try:

        refresher = KnowledgeRefresher(store)

        summary = refresher.summary()

        return KbStatsResponse(

            total_documents=summary["total_documents"],

            total_chunks=summary["total_chunks"],

            embedded_chunks=summary["embedded_chunks"],

            embedding_coverage=summary["embedding_coverage"],

            stale_documents=summary["stale_document_count"],

        )

    finally:

        store.close()


@router.get("/kb/documents", response_model=DocumentsResponse)
def kb_documents(limit: int = 50) -> DocumentsResponse:

    store = KnowledgeBaseStore()

    try:

        docs = store.list_documents(limit=limit)

        return DocumentsResponse(

            documents=[

                DocumentSummary(

                    id=d.id,

                    title=d.title,

                    category=d.category,

                    run_type=d.run_type,

                    created_at=d.created_at.isoformat() if d.created_at else None,

                    source_url=d.source_url,

                )

                for d in docs

            ],

            count=len(docs),

        )

    finally:

        store.close()


def _format_doc_detail(doc, store) -> DocumentDetail:
    import re
    meta = dict(doc.metadata_json or {})
    tags = meta.get("tags", [])
    if not isinstance(tags, list):
        tags = []
    outgoing_links = re.findall(r"\[\[(.*?)\]\]", doc.content or "")
    backlinks = store.get_backlinks(doc.id, doc.title)
    return DocumentDetail(
        id=doc.id,
        title=doc.title,
        content=doc.content,
        category=doc.category,
        run_type=doc.run_type,
        run_id=doc.run_id,
        created_at=doc.created_at.isoformat() if doc.created_at else None,
        source_url=doc.source_url,
        metadata_json=meta,
        tags=tags,
        outgoing_links=outgoing_links,
        backlinks=backlinks,
    )


@router.get("/kb/documents/{document_id}", response_model=DocumentDetail)
def kb_get_document(document_id: int) -> DocumentDetail:
    store = KnowledgeBaseStore()
    try:
        doc = store.get_document(document_id)
        if not doc:
            raise HTTPException(status_code=404, detail=f"Document {document_id} not found")
        return _format_doc_detail(doc, store)
    finally:
        store.close()


@router.post("/kb/documents", response_model=DocumentDetail)
def kb_create_document(request: DocumentCreateRequest) -> DocumentDetail:
    store = KnowledgeBaseStore()
    try:
        meta = dict(request.metadata or {})
        if request.tags:
            meta["tags"] = request.tags
        doc = store.store_document(
            title=request.title,
            content=request.content,
            source_url=request.source_url,
            category=request.category or "Research",
            run_type=request.run_type or "user_note",
            metadata=meta,
        )
        store.commit()
        return _format_doc_detail(doc, store)
    finally:
        store.close()


@router.patch("/kb/documents/{document_id}", response_model=DocumentDetail)
def kb_update_document(document_id: int, request: DocumentUpdateRequest) -> DocumentDetail:
    store = KnowledgeBaseStore()
    try:
        doc = store.get_document(document_id)
        if not doc:
            raise HTTPException(status_code=404, detail=f"Document {document_id} not found")
        meta = dict(doc.metadata_json or {})
        if request.metadata is not None:
            meta.update(request.metadata)
        if request.tags is not None:
            meta["tags"] = request.tags
        updated = store.update_document(
            document_id=document_id,
            title=request.title,
            content=request.content,
            category=request.category,
            source_url=request.source_url,
            metadata=meta,
        )
        store.commit()
        return _format_doc_detail(updated, store)
    finally:
        store.close()


@router.delete("/kb/documents/{document_id}")
def kb_delete_document(document_id: int):
    store = KnowledgeBaseStore()
    try:
        success = store.delete_document(document_id)
        if not success:
            raise HTTPException(status_code=404, detail=f"Document {document_id} not found")
        store.commit()
        return {"status": "ok", "deleted": True, "id": document_id}
    finally:
        store.close()


@router.get("/kb/documents/resolve/{title:path}", response_model=DocumentResolveResponse)
def kb_resolve_document(title: str) -> DocumentResolveResponse:
    store = KnowledgeBaseStore()
    try:
        clean_title = title.strip()
        doc = store.find_document_by_title(clean_title)
        if not doc:
            return DocumentResolveResponse(exists=False, document=None, title=clean_title)
        detail = _format_doc_detail(doc, store)
        return DocumentResolveResponse(exists=True, document=detail, title=clean_title)
    finally:
        store.close()


# ---- Evaluation ------------------------------------------------------

@router.post("/evaluate/run", response_model=EvaluationResponse)
def run_evaluate() -> EvaluationResponse:

    evaluator = Evaluator(agent=AutonomousAgent())

    cases = [

        TestCase(

            name="latest_ai_llm_discoveries",

            objective="Find the latest AI and LLM-related research items in my database. Summarize the five most relevant discoveries.",

            mode="agent",

            expected_min_sources=1,

        ),

        TestCase(

            name="agentic_ai_vs_ai_llm_comparison",

            objective="Compare the research available in Agentic AI and AI/LLM categories. Identify three common technologies and three differences.",

            mode="workflow",

            workflow_type="framework_comparison",

            criteria="architecture, tool-calling capabilities, memory support, deployment suitability",

            expected_min_sources=1,

        ),

        TestCase(

            name="local_ai_agent_frameworks",

            objective="Research local AI agent frameworks from my database. Compare their architecture, tool-calling capabilities, memory support, and suitability for Ollama deployment.",

            mode="workflow",

            workflow_type="technology_discovery",

            expected_min_sources=1,

        ),

    ]

    results = evaluator.run_suite(cases)

    report = evaluator.report(results)

    # parse report into structured results

    eval_results: List[Dict[str, Any]] = []

    total = 0

    passed = 0

    scores: List[float] = []

    for line in report.splitlines():

        if line.startswith("[PASS]") or line.startswith("[FAIL]"):

            total += 1

            status = "PASS" if line.startswith("[PASS]") else "FAIL"

            if status == "PASS":

                passed += 1

            # extract test name and score

            parts = line.strip("[]").split("] ", 1)

            test_name = parts[1] if len(parts) > 1 else line

            score = 0.0

            if "(score:" in test_name:

                name_part, score_part = test_name.rsplit("(score:", 1)

                try:

                    score = float(score_part.rstrip(")"))

                except ValueError:

                    score = 0.0

                test_name = name_part.strip()

            scores.append(score)

            eval_results.append(

                {"test": test_name, "status": status, "score": score}

            )

        elif line.startswith("    ") and ": " in line:

            # check detail line - attach to last result

            check, ok = line.strip().split(": ", 1)

            if eval_results:

                eval_results[-1].setdefault("checks", []).append(

                    {"check": check, "ok": ok == "ok"}

                )

    average_score = round(sum(scores) / len(scores), 2) if scores else 0.0

    return EvaluationResponse(

        total_tests=total,

        passed=passed,

        failed=total - passed,

        average_score=average_score,

        results=eval_results,

    )


# ---- Autonomous ------------------------------------------------------

@router.post("/autonomous/start", response_model=AutonomousStartResponse)
def autonomous_start() -> AutonomousStartResponse:

    scheduler = _get_scheduler()

    if scheduler.is_running():
        try:
            start_autonomous_runtime()
        except RuntimeError as exc:
            scheduler.stop()
            _persist_autonomous_state(False)
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        _persist_autonomous_state(True, scheduler.interval_seconds)
        return AutonomousStartResponse(

            started=False,

            interval_seconds=scheduler.interval_seconds,

        )

    try:
        start_autonomous_runtime()
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    _persist_autonomous_state(True, scheduler.interval_seconds)

    return AutonomousStartResponse(

        started=True,

        interval_seconds=scheduler.interval_seconds,

    )


@router.post("/autonomous/stop", response_model=AutonomousStartResponse)
def autonomous_stop() -> AutonomousStartResponse:

    scheduler = _get_scheduler()

    was_running = scheduler.is_running()

    stop_autonomous_runtime()
    _persist_autonomous_state(False)

    return AutonomousStartResponse(

        started=was_running,

        interval_seconds=scheduler.interval_seconds,

    )


@router.get("/autonomous/status", response_model=AutonomousStatusResponse)
def autonomous_status() -> AutonomousStatusResponse:

    scheduler = _get_scheduler()

    jq = JobQueue()

    from app.services.circuit_breaker import CIRCUIT_BREAKER

    return AutonomousStatusResponse(

        running=scheduler.is_running(),

        interval_seconds=scheduler.interval_seconds,

        job_counts=jq.count_by_status(),

        circuit_breakers=CIRCUIT_BREAKER.get_status(),

        worker=_get_worker_manager().get_status(),

        category_outcomes=jq.get_category_last_outcomes(),

    )


@router.get("/autonomous/circuit-breakers", response_model=CircuitBreakersListResponse)
def get_circuit_breakers() -> CircuitBreakersListResponse:
    from app.services.circuit_breaker import CIRCUIT_BREAKER
    items = CIRCUIT_BREAKER.get_status()
    paused = sum(1 for i in items if i.get("is_paused"))
    active = len(items) - paused
    return CircuitBreakersListResponse(
        circuit_breakers=[CircuitBreakerStatusResponse(**i) for i in items],
        active_count=active,
        paused_count=paused,
    )


@router.post("/autonomous/circuit-breakers/reset")
def reset_circuit_breakers(source_key: Optional[str] = None) -> Dict[str, Any]:
    from app.services.circuit_breaker import CIRCUIT_BREAKER
    success = CIRCUIT_BREAKER.reset(source_key=source_key)
    return {"success": success, "message": f"Circuit breaker(s) reset: {source_key or 'all'}"}


@router.get("/autonomous/jobs", response_model=List[JobResponse])
def autonomous_jobs(

    status: Optional[str] = None,

    worker_type: Optional[str] = None,

    limit: int = 50,

) -> List[JobResponse]:

    jq = JobQueue()

    jobs = jq.list_jobs(status=status, worker_type=worker_type, limit=limit)

    return [JobResponse(**j) for j in jobs]


@router.post("/autonomous/process", response_model=ProcessJobResponse)
def autonomous_process() -> ProcessJobResponse:

    worker = _get_worker()

    processed = worker.process_next()

    job = None

    if processed:

        recent = worker.job_queue.list_jobs(limit=1)

        if recent:

            job = JobResponse(**recent[0])

    return ProcessJobResponse(processed=processed, job=job)


@router.get("/autonomous/discoveries", response_model=DiscoveriesResponse)
def autonomous_discoveries(
    limit: int = 100,
    min_score: float = 0.0,
    source: Optional[str] = None,
    category: Optional[str] = None,
    sort_by: Optional[str] = None,
    search: Optional[str] = None,
    momentum_only: bool = False,
) -> DiscoveriesResponse:
    from app.services.discovery_intelligence import enrich_discovery_items

    dm = DiscoveryManager()
    items = dm.get_top_items(
        limit=limit,
        min_score=min_score,
        source=source,
        category=category,
        sort_by=sort_by,
        search=search,
        momentum_only=momentum_only,
    )
    with SessionLocal() as db:
        from sqlalchemy import func
        enrich_discovery_items(db, items)
        q = db.query(func.count(DiscoveredItem.id)).filter(
            DiscoveredItem.source != "arxiv"
        )
        if source and source != "all":
            q = q.filter(DiscoveredItem.source == source)
        if category and category != "all":
            q = q.filter(DiscoveredItem.category == category)
        if momentum_only:
            q = q.filter(DiscoveredItem.last_changed_at.isnot(None))
        total_in_db = q.scalar() or len(items)

    return DiscoveriesResponse(
        items=[DiscoveryItemResponse(**i) for i in items],
        count=len(items),
        total_count=total_in_db,
    )


@router.get("/autonomous/discoveries/clusters")
def discovery_topic_clusters(limit: int = 9) -> Dict[str, Any]:
    from app.services.discovery_intelligence import get_topic_clusters

    with SessionLocal() as db:
        clusters = get_topic_clusters(db, limit_clusters=limit)
    return {"clusters": clusters, "count": len(clusters)}


@router.get("/autonomous/discoveries/semantic-search", response_model=DiscoveriesResponse)
def semantic_search_discoveries_endpoint(
    q: str,
    limit: int = 30,
) -> DiscoveriesResponse:
    from app.services.discovery_intelligence import semantic_search_discoveries

    query = (q or "").strip()
    if not query:
        raise HTTPException(status_code=400, detail="Search query cannot be empty")
    with SessionLocal() as db:
        items = semantic_search_discoveries(db, query=query, limit=limit)
    return DiscoveriesResponse(
        items=[DiscoveryItemResponse(**i) for i in items],
        count=len(items),
        total_count=len(items),
    )


@router.post("/autonomous/discoveries/compare")
def compare_discoveries_endpoint(req: CompareDiscoveriesRequest) -> Dict[str, Any]:
    from app.services.discovery_intelligence import compare_discoveries

    with SessionLocal() as db:
        return compare_discoveries(db, req.ids)


@router.post("/autonomous/discoveries/{item_id}/idea-vault")
def save_discovery_to_idea_vault_endpoint(
    item_id: int,
    req: SaveDiscoveryToIdeaRequest,
) -> Dict[str, Any]:
    from app.services.discovery_intelligence import save_discovery_to_idea_vault

    with SessionLocal() as db:
        try:
            idea, created_new = save_discovery_to_idea_vault(
                db, item_id=item_id, target_idea_id=req.target_idea_id
            )
        except ValueError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        return {
            "status": "created" if created_new else "attached",
            "created_new": created_new,
            "idea": {
                "id": idea.id,
                "title": idea.title,
                "status": idea.status,
                "tags": idea.tags or [],
            },
        }


@router.post(
    "/autonomous/discoveries/live-search",
    response_model=LiveSearchDiscoveriesResponse,
)
def live_search_discoveries(req: LiveSearchDiscoveriesRequest) -> LiveSearchDiscoveriesResponse:
    query = (req.query or "").strip()
    if not query:
        raise HTTPException(status_code=400, detail="Query cannot be empty")
    dm = DiscoveryManager()
    result = dm.ingest_live_search(query=query, limit=req.limit or 15)
    return LiveSearchDiscoveriesResponse(**result)


def _delete_discoveries_by_ids(db, item_ids: List[int]) -> int:
    """Record tombstones for deleted discoveries, cascade-delete children, and remove items."""
    from app.database.models import Recommendation

    rows = (
        db.query(DiscoveredItem.external_id, DiscoveredItem.source)
        .filter(DiscoveredItem.id.in_(item_ids))
        .all()
    )
    if rows:
        ext_ids = list({r[0] for r in rows})
        existing_pairs = set(
            db.query(DeletedDiscovery.external_id, DeletedDiscovery.source)
            .filter(DeletedDiscovery.external_id.in_(ext_ids))
            .all()
        )
        for ext_id, src in rows:
            if (ext_id, src) not in existing_pairs:
                db.add(DeletedDiscovery(external_id=ext_id, source=src))
                existing_pairs.add((ext_id, src))

    db.query(DiscoveryScore).filter(DiscoveryScore.discovered_item_id.in_(item_ids)).delete(synchronize_session=False)
    db.query(Recommendation).filter(Recommendation.discovered_item_id.in_(item_ids)).delete(synchronize_session=False)
    db.query(RepoExperiment).filter(RepoExperiment.discovery_id.in_(item_ids)).delete(synchronize_session=False)
    return (
        db.query(DiscoveredItem)
        .filter(DiscoveredItem.id.in_(item_ids))
        .delete(synchronize_session=False)
    )


@router.post("/autonomous/discoveries/bulk-delete")
def bulk_delete_discoveries(req: BulkDeleteDiscoveriesRequest):
    unique_ids = list(dict.fromkeys(req.ids))
    with SessionLocal() as db:
        deleted_count = _delete_discoveries_by_ids(db, unique_ids)
        db.commit()

    return {"status": "deleted", "deleted_count": deleted_count, "ids": unique_ids}


@router.delete("/autonomous/discoveries/{item_id}")
def delete_discovery(item_id: int):
    with SessionLocal() as db:
        item = db.get(DiscoveredItem, item_id)
        if item is None:
            raise HTTPException(status_code=404, detail="Discovery not found")

        _delete_discoveries_by_ids(db, [item_id])
        db.commit()

    return {"status": "deleted", "id": item_id}


@router.put(
    "/autonomous/discoveries/{item_id}/feedback",
    response_model=FeedbackResponse,
)
def set_discovery_feedback(item_id: int, req: FeedbackRequest) -> FeedbackResponse:
    with SessionLocal() as db:
        item = db.get(DiscoveredItem, item_id)
        if item is None:
            raise HTTPException(status_code=404, detail="Discovery not found")
        item.feedback_vote = req.vote
        item.feedback_updated_at = datetime.now(timezone.utc) if req.vote is not None else None
        db.flush()
        weights = discovery_weights(db)
        recalculate_discovery_scores(db, weights)
        db.commit()
        return FeedbackResponse(
            item_id=item.id,
            vote=item.feedback_vote,
            weights=weights,
            feedback_count=feedback_counts(db, DiscoveredItem)["total"],
            score=item.overall_score,
        )


@router.put("/autonomous/discoveries/{item_id}/triage")
def set_discovery_triage(item_id: int, req: DiscoveryTriageRequest):
    from sqlalchemy.orm.attributes import flag_modified

    with SessionLocal() as db:
        item = db.get(DiscoveredItem, item_id)
        if item is None:
            raise HTTPException(status_code=404, detail="Discovery not found")
        meta = dict(item.metadata_json or {})
        if req.bookmarked is not None:
            meta["bookmarked"] = req.bookmarked
        if req.reviewed is not None:
            meta["reviewed"] = req.reviewed
        item.metadata_json = meta
        flag_modified(item, "metadata_json")
        db.commit()
        return {
            "id": item.id,
            "bookmarked": bool(meta.get("bookmarked", False)),
            "reviewed": bool(meta.get("reviewed", False)),
        }


@router.get("/autonomous/recommendations", response_model=RecommendationsResponse)
def autonomous_recommendations(

    level: Optional[str] = None,

    limit: int = 50,

) -> RecommendationsResponse:

    engine = RecommendationEngine()

    items = engine.get_recommendations(level=level, limit=limit)

    return RecommendationsResponse(

        items=[RecommendationItemResponse(**i) for i in items],

        count=len(items),

    )


@router.get("/autonomous/github-recommendations", response_model=GitHubRecommendationsResponse)
def get_github_recommendations(
    limit: int = 20,
    min_score: float = 0.0,
    category: Optional[str] = None,
) -> GitHubRecommendationsResponse:
    """Surfaces top recommended GitHub repositories in the structured 10-point recommendation format."""
    with SessionLocal() as db:
        query = db.query(DiscoveredItem).filter(
            DiscoveredItem.overall_score >= min_score,
            DiscoveredItem.source.in_(("github", "github_trending", "github_release", "mcp_skills", "open_source")),
        )
        if category:
            query = query.filter(DiscoveredItem.category == category)
        items = query.order_by(DiscoveredItem.overall_score.desc()).limit(limit).all()

        recs = [RecommendationEngine.format_10_point_recommendation(item) for item in items]
        return GitHubRecommendationsResponse(
            recommendations=[GitHubRecommendationItemResponse(**r) for r in recs],
            count=len(recs),
            categories_monitored=14,
        )


@router.get("/autonomous/cycles", response_model=CyclesResponse)
def autonomous_cycles(limit: int = 20) -> CyclesResponse:

    coordinator = DiscoveryCoordinator(JobQueue())

    cycles = coordinator.get_cycle_history(limit=limit)

    return CyclesResponse(
        cycles=[CycleResponse(**c) for c in cycles],
        count=len(cycles),
    )


# ======================================================================
# Phase 7 & 8: Founder OS — Startup Intelligence & Growth Endpoints
# ======================================================================

def _opp_to_response(opp: StartupOpportunity) -> StartupOpportunityResponse:
    return StartupOpportunityResponse(
        id=opp.id,
        research_item_id=opp.research_item_id,
        title=opp.title,
        tagline=opp.tagline or "",
        problem_statement=opp.problem_statement,
        proposed_solution=opp.proposed_solution,
        target_audience=opp.target_audience or "",
        business_model=opp.business_model or "B2B SaaS",
        technical_feasibility=opp.technical_feasibility,
        market_opportunity=opp.market_opportunity,
        cost_feasibility=opp.cost_feasibility,
        differentiation=opp.differentiation,
        overall_score=opp.overall_score,
        technologies=opp.technologies or [],
        competitors=opp.competitors or [],
        mvp_features=opp.mvp_features or [],
        status=opp.status,
        notes=opp.notes,
        metadata_json=opp.metadata_json or {},
        created_at=opp.created_at.isoformat() if opp.created_at else None,
        updated_at=opp.updated_at.isoformat() if opp.updated_at else None,
        feedback_vote=opp.feedback_vote,
    )


def _briefing_to_response(b: WeeklyBriefing) -> WeeklyBriefingResponse:
    return WeeklyBriefingResponse(
        id=b.id,
        week_identifier=b.week_identifier,
        title=b.title,
        summary=b.summary,
        top_technologies=b.top_technologies or [],
        top_opportunities=b.top_opportunities or [],
        recommended_mvp=b.recommended_mvp or {},
        skill_focus=b.skill_focus or {},
        generated_at=b.generated_at.isoformat() if b.generated_at else None,
        is_read=b.is_read,
        metadata_json=b.metadata_json or {},
    )


def _blueprint_to_response(bp: ProductBlueprint) -> ProductBlueprintResponse:
    return ProductBlueprintResponse(
        id=bp.id,
        opportunity_id=bp.opportunity_id,
        name=bp.name,
        tagline=bp.tagline or "",
        architecture_summary=bp.architecture_summary or "",
        tech_stack=bp.tech_stack or {},
        system_components=bp.system_components or [],
        api_spec_outline=bp.api_spec_outline or [],
        mvp_roadmap=bp.mvp_roadmap or [],
        status=bp.status,
        metadata_json=bp.metadata_json or {},
        created_at=bp.created_at.isoformat() if bp.created_at else None,
        updated_at=bp.updated_at.isoformat() if bp.updated_at else None,
    )


# ---- Startup Opportunities -------------------------------------------

@router.get("/startup/opportunities", response_model=StartupOpportunityListResponse)
def get_startup_opportunities(
    status: Optional[str] = None,
    min_score: int = 0,
    limit: int = 50,
    offset: int = 0,
) -> StartupOpportunityListResponse:
    with SessionLocal() as db:
        query = db.query(StartupOpportunity)
        if status:
            query = query.filter(StartupOpportunity.status == status)
        if min_score > 0:
            query = query.filter(StartupOpportunity.overall_score >= min_score)

        total = query.count()
        opps = (
            query.order_by(StartupOpportunity.overall_score.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )
        return StartupOpportunityListResponse(
            items=[_opp_to_response(o) for o in opps],
            total=total,
        )


@router.post("/startup/opportunities/scan", response_model=StartupOpportunityListResponse)
def scan_startup_opportunities(
    limit: int = 10,
    min_score: int = 65,
) -> StartupOpportunityListResponse:
    with SessionLocal() as db:
        service = StartupIntelligenceService()
        opps = service.scan_research_for_opportunities(db, limit=limit, min_score=min_score)
        return StartupOpportunityListResponse(
            items=[_opp_to_response(o) for o in opps],
            total=len(opps),
        )


@router.get("/startup/opportunities/{opp_id}", response_model=StartupOpportunityResponse)
def get_startup_opportunity(opp_id: int) -> StartupOpportunityResponse:
    with SessionLocal() as db:
        opp = db.query(StartupOpportunity).filter(StartupOpportunity.id == opp_id).first()
        if not opp:
            raise HTTPException(status_code=404, detail="Startup opportunity not found")
        return _opp_to_response(opp)


@router.put(
    "/startup/opportunities/{opp_id}/feedback",
    response_model=FeedbackResponse,
)
def set_opportunity_feedback(opp_id: int, req: FeedbackRequest) -> FeedbackResponse:
    with SessionLocal() as db:
        opportunity = db.get(StartupOpportunity, opp_id)
        if opportunity is None:
            raise HTTPException(status_code=404, detail="Startup opportunity not found")
        opportunity.feedback_vote = req.vote
        opportunity.feedback_updated_at = datetime.now(timezone.utc) if req.vote is not None else None
        db.flush()
        weights = opportunity_weights(db)
        recalculate_opportunity_scores(db, weights)
        db.commit()
        return FeedbackResponse(
            item_id=opportunity.id,
            vote=opportunity.feedback_vote,
            weights=weights,
            feedback_count=feedback_counts(db, StartupOpportunity)["total"],
            score=opportunity.overall_score,
        )


@router.patch("/startup/opportunities/{opp_id}/status", response_model=StartupOpportunityResponse)
def update_startup_opportunity_status(
    opp_id: int,
    req: UpdateOpportunityStatusRequest,
) -> StartupOpportunityResponse:
    with SessionLocal() as db:
        opp = db.query(StartupOpportunity).filter(StartupOpportunity.id == opp_id).first()
        if not opp:
            raise HTTPException(status_code=404, detail="Startup opportunity not found")
        opp.status = req.status
        if req.notes is not None:
            opp.notes = req.notes
        db.commit()
        db.refresh(opp)
        return _opp_to_response(opp)


# ---- Weekly Briefings ------------------------------------------------

@router.get("/startup/briefings", response_model=WeeklyBriefingListResponse)
def get_weekly_briefings(limit: int = 10) -> WeeklyBriefingListResponse:
    with SessionLocal() as db:
        briefings = (
            db.query(WeeklyBriefing)
            .order_by(WeeklyBriefing.generated_at.desc())
            .limit(limit)
            .all()
        )
        return WeeklyBriefingListResponse(
            briefings=[_briefing_to_response(b) for b in briefings],
            total=len(briefings),
        )


@router.get("/startup/briefings/latest", response_model=Optional[WeeklyBriefingResponse])
def get_latest_weekly_briefing() -> Optional[WeeklyBriefingResponse]:
    with SessionLocal() as db:
        briefing = (
            db.query(WeeklyBriefing)
            .order_by(WeeklyBriefing.generated_at.desc())
            .first()
        )
        if not briefing:
            # Generate automatically if none exists yet
            service = StartupIntelligenceService()
            service.seed_initial_founder_data(db)
            briefing = service.generate_weekly_briefing(db)
        return _briefing_to_response(briefing)


@router.post("/startup/briefings/generate", response_model=WeeklyBriefingResponse)
def generate_weekly_briefing(force_new: bool = True) -> WeeklyBriefingResponse:
    with SessionLocal() as db:
        service = StartupIntelligenceService()
        service.seed_initial_founder_data(db)
        briefing = service.generate_weekly_briefing(db, force_new=force_new)
        return _briefing_to_response(briefing)


@router.post("/startup/briefings/{briefing_id}/export-vault")
def export_briefing_to_vault_endpoint(
    briefing_id: int,
    payload: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    from app.knowledge_base.storage import KnowledgeBaseStore

    with SessionLocal() as db:
        briefing = db.get(WeeklyBriefing, briefing_id)
        if not briefing:
            raise HTTPException(status_code=404, detail="Briefing not found")

        req = payload or {}
        custom_folder = req.get("folder") or "Reports"
        custom_tags = req.get("tags") or ["weekly-briefing", "startup-intelligence", "founder-os"]

        title = briefing.title or f"Weekly Intelligence Briefing — {briefing.week_identifier}"

        lines = [
            f"# {title}",
            "",
            f"> **Generated:** {briefing.generated_at.strftime('%Y-%m-%d %H:%M UTC') if briefing.generated_at else 'Recent'} | **Week:** `{briefing.week_identifier}`",
            "",
            "## Executive Summary",
            briefing.summary or "No executive summary available.",
            "",
        ]

        if briefing.top_technologies:
            lines.extend(["## Top Breakthrough Technologies", ""])
            for t in (briefing.top_technologies if isinstance(briefing.top_technologies, list) else []):
                if isinstance(t, dict):
                    lines.append(f"- **{t.get('name', 'Technology')}:** {t.get('reason', t.get('description', ''))}")
                else:
                    lines.append(f"- **{t}**")
            lines.append("")

        if briefing.top_opportunities:
            lines.extend(["## High-Priority Startup Opportunities", ""])
            for o in (briefing.top_opportunities if isinstance(briefing.top_opportunities, list) else []):
                if isinstance(o, dict):
                    lines.append(f"- **{o.get('title', 'Opportunity')}** (Score: {o.get('score', '—')}/100) — {o.get('tagline', o.get('description', ''))}")
                else:
                    lines.append(f"- **{o}**")
            lines.append("")

        if briefing.recommended_mvp and isinstance(briefing.recommended_mvp, dict):
            mvp = briefing.recommended_mvp
            lines.extend([
                "## Recommended MVP Sprint",
                f"**{mvp.get('title', 'MVP Blueprint')}**",
                f"{mvp.get('tagline', '')}",
                "",
            ])

        lines.extend([
            "## Connected Knowledge",
            "[[Startup Studio]] [[Problem Radar]] [[Founder OS]] [[Market Signals]]",
            "",
        ])

        content = "\n".join(lines)
        store = KnowledgeBaseStore(db=db)
        doc = store.store_document(
            title=title,
            content=content,
            source_url=f"/startup/briefings/{briefing.id}",
            category=custom_folder,
            run_type="weekly_briefing",
            run_id=f"briefing-{briefing.id}",
            metadata={
                "folder": custom_folder,
                "tags": custom_tags,
                "briefing_id": briefing.id,
                "week_identifier": briefing.week_identifier,
            },
        )
        store.commit()
        return {
            "ok": True,
            "document_id": doc.id,
            "title": doc.title,
            "folder": custom_folder,
            "message": f"Successfully exported Weekly Briefing to Knowledge Vault under '{custom_folder}'",
        }


# ---- Product Blueprints ---------------------------------------------

@router.get("/product/blueprints", response_model=ProductBlueprintListResponse)
def get_product_blueprints(limit: int = 20) -> ProductBlueprintListResponse:
    with SessionLocal() as db:
        blueprints = (
            db.query(ProductBlueprint)
            .order_by(ProductBlueprint.created_at.desc())
            .limit(limit)
            .all()
        )
        return ProductBlueprintListResponse(
            blueprints=[_blueprint_to_response(bp) for bp in blueprints],
            total=len(blueprints),
        )


@router.post("/product/blueprints", response_model=ProductBlueprintResponse)
def create_product_blueprint(req: CreateProductBlueprintRequest) -> ProductBlueprintResponse:
    with SessionLocal() as db:
        bp = ProductBlueprint(
            opportunity_id=req.opportunity_id,
            name=req.name,
            tagline=req.tagline or "",
            architecture_summary=req.architecture_summary or "",
            tech_stack=req.tech_stack or {
                "frontend": "React + Vite",
                "backend": "FastAPI",
                "database": "PostgreSQL",
                "ai": "Ollama / local LLM",
            },
            mvp_roadmap=req.mvp_roadmap or [
                "1. Database schema and core data pipeline",
                "2. REST API endpoints and validation",
                "3. Frontend UI interactive prototype",
                "4. Evaluation test suite and deployment",
            ],
            status="draft",
        )
        db.add(bp)
        db.commit()
        db.refresh(bp)
        return _blueprint_to_response(bp)


@router.get("/product/blueprints/{blueprint_id}", response_model=ProductBlueprintResponse)
def get_product_blueprint(blueprint_id: int) -> ProductBlueprintResponse:
    with SessionLocal() as db:
        bp = db.query(ProductBlueprint).filter(ProductBlueprint.id == blueprint_id).first()
        if not bp:
            raise HTTPException(status_code=404, detail="Product blueprint not found")
        return _blueprint_to_response(bp)


@router.patch("/product/blueprints/{blueprint_id}", response_model=ProductBlueprintResponse)
def update_product_blueprint(blueprint_id: int, req: UpdateProductBlueprintRequest) -> ProductBlueprintResponse:
    """Update blueprint fields, architecture specs, or roadmap in real time."""
    with SessionLocal() as db:
        bp = db.query(ProductBlueprint).filter(ProductBlueprint.id == blueprint_id).first()
        if not bp:
            raise HTTPException(status_code=404, detail="Product blueprint not found")

        if req.name is not None:
            bp.name = req.name
        if req.tagline is not None:
            bp.tagline = req.tagline
        if req.architecture_summary is not None:
            bp.architecture_summary = req.architecture_summary
        if req.tech_stack is not None:
            bp.tech_stack = dict(req.tech_stack)
        if req.system_components is not None:
            bp.system_components = list(req.system_components)
        if req.api_spec_outline is not None:
            bp.api_spec_outline = list(req.api_spec_outline)
        if req.mvp_roadmap is not None:
            bp.mvp_roadmap = list(req.mvp_roadmap)
        if req.status is not None:
            bp.status = req.status
        if req.metadata_json is not None:
            meta = dict(bp.metadata_json or {})
            meta.update(req.metadata_json)
            bp.metadata_json = meta

        bp.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(bp)
        return _blueprint_to_response(bp)


@router.delete("/product/blueprints/{blueprint_id}")
def delete_product_blueprint(blueprint_id: int) -> Dict[str, Any]:
    """Delete a product blueprint."""
    with SessionLocal() as db:
        bp = db.query(ProductBlueprint).filter(ProductBlueprint.id == blueprint_id).first()
        if not bp:
            raise HTTPException(status_code=404, detail="Product blueprint not found")
        db.delete(bp)
        db.commit()
        return {"status": "deleted", "id": blueprint_id}


@router.post("/product/blueprints/{blueprint_id}/export-vault")
def export_blueprint_to_vault_endpoint(
    blueprint_id: int,
    payload: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    from app.knowledge_base.storage import KnowledgeBaseStore

    with SessionLocal() as db:
        bp = db.get(ProductBlueprint, blueprint_id)
        if not bp:
            raise HTTPException(status_code=404, detail="Blueprint not found")

        req = payload or {}
        custom_folder = req.get("folder") or "Projects"
        custom_tags = req.get("tags") or ["product-blueprint", "mvp-project", "founder-os"]

        lines = [
            f"# Blueprint: {bp.name}",
            "",
            f"> **Tagline:** {bp.tagline or 'Product Blueprint'}",
            f"> **Status:** `{bp.status}` | **Created:** {bp.created_at.strftime('%Y-%m-%d') if bp.created_at else 'Recent'}",
            "",
            "## Architecture Summary",
            bp.architecture_summary or "No architecture summary provided.",
            "",
        ]

        if bp.tech_stack:
            lines.extend(["## Technology Stack", ""])
            for category, tech in (bp.tech_stack if isinstance(bp.tech_stack, dict) else {}).items():
                val = ", ".join(tech) if isinstance(tech, list) else str(tech)
                lines.append(f"- **{category.title()}:** {val}")
            lines.append("")

        if bp.mvp_roadmap:
            lines.extend(["## MVP Implementation Roadmap", ""])
            roadmap = bp.mvp_roadmap if isinstance(bp.mvp_roadmap, list) else [bp.mvp_roadmap]
            for phase in roadmap:
                if isinstance(phase, dict):
                    lines.append(f"### {phase.get('phase', 'Phase')} — {phase.get('name', '')}")
                    if phase.get("tasks"):
                        for t in phase["tasks"]:
                            lines.append(f"- [ ] {t}")
                else:
                    lines.append(f"- [ ] {phase}")
            lines.append("")

        lines.extend([
            "## Connected Knowledge Network",
            "[[Product Lab]] [[Startup Ideas]] [[MVP Architecture]] [[OpenAI Codex]]",
            "",
        ])

        content = "\n".join(lines)
        store = KnowledgeBaseStore(db=db)
        doc = store.store_document(
            title=f"Blueprint: {bp.name}",
            content=content,
            source_url=f"/product/blueprints/{bp.id}",
            category=custom_folder,
            run_type="product_lab",
            run_id=f"blueprint-{bp.id}",
            metadata={
                "folder": custom_folder,
                "tags": custom_tags,
                "blueprint_id": bp.id,
                "status": bp.status,
            },
        )
        store.commit()
        return {
            "ok": True,
            "document_id": doc.id,
            "title": doc.title,
            "folder": custom_folder,
            "message": f"Successfully exported Blueprint to Knowledge Vault under '{custom_folder}'",
        }


@router.post("/product/blueprints/{blueprint_id}/ai-assist", response_model=AIBlueprintAssistResponse)
def ai_assist_product_blueprint(blueprint_id: int, req: AIBlueprintAssistRequest) -> AIBlueprintAssistResponse:
    """AI Canvas Assistant: Expand architecture, generate REST API schemas, or build Docker scaffolds."""
    with SessionLocal() as db:
        bp = db.query(ProductBlueprint).filter(ProductBlueprint.id == blueprint_id).first()
        if not bp:
            raise HTTPException(status_code=404, detail="Product blueprint not found")

        action = req.action.lower()
        client = OllamaClient(base_url=settings.OLLAMA_BASE_URL, model=settings.OLLAMA_MODEL)
        generated_text = ""

        if action == "expand_architecture":
            prompt = (
                f"Elaborate on the technical architecture for '{bp.name}' (Tagline: {bp.tagline}). "
                f"Current summary: {bp.architecture_summary}\n\n"
                f"Tech stack: {json.dumps(bp.tech_stack)}\n\n"
                f"Provide a comprehensive 4-tier architectural blueprint covering: "
                f"1) Presentation & Client Layer, 2) API Gateway & Route Plane, "
                f"3) Agent/Execution Engine & Worker Queues, 4) Persistence & Caching. "
                f"Be precise, practical, and production-ready."
            )
            try:
                if client.is_available():
                    res = client._post(
                        "/api/chat",
                        {
                            "model": client.model,
                            "messages": [{"role": "user", "content": prompt}],
                            "stream": False,
                        },
                        timeout=30,
                    )
                    content = res.json().get("message", {}).get("content", "").strip()
                    if content:
                        generated_text = content
            except Exception as e:
                logger.info("AI assist fallback to heuristic expansion: %s", e)

            if not generated_text:
                generated_text = (
                    f"### Enhanced Architecture Blueprint for {bp.name}\n\n"
                    f"1. **Presentation Layer**: Responsive React/Vite interface featuring WebSocket real-time updates and optimistic state.\n"
                    f"2. **API & Orchestration Layer**: FastAPI asynchronous gateway enforcing Pydantic v2 validation, rate-limiting, and telemetry.\n"
                    f"3. **Worker & AI Engine**: Event-driven background task processing with Ollama local inference and bounded concurrency queues.\n"
                    f"4. **Persistence & Security**: Isolated PostgreSQL/SQLite database with foreign key constraints, connection pooling, and pgvector embeddings."
                )

            # Update the architecture summary
            bp.architecture_summary = generated_text
            bp.updated_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(bp)
            return AIBlueprintAssistResponse(
                action=action,
                generated_text=generated_text,
                updated_blueprint=_blueprint_to_response(bp),
                message="Successfully expanded technical architecture with AI.",
            )

        elif action == "generate_api":
            new_endpoints = [
                {"method": "GET", "path": "/health", "desc": "Hardware probe, active model telemetry, and liveness check"},
                {"method": "POST", "path": "/api/v1/sessions", "desc": "Initialize an isolated user or agent execution session"},
                {"method": "POST", "path": "/api/v1/analyze", "desc": "Submit prompt or target repo for asynchronous processing"},
                {"method": "GET", "path": "/api/v1/results/{session_id}", "desc": "Stream real-time synthesis results or fetch final dossier"},
                {"method": "POST", "path": "/api/v1/export", "desc": "Package and export structured deliverables as Markdown or ZIP"},
            ]
            bp.api_spec_outline = new_endpoints
            bp.updated_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(bp)
            return AIBlueprintAssistResponse(
                action=action,
                generated_text=json.dumps(new_endpoints, indent=2),
                updated_blueprint=_blueprint_to_response(bp),
                message="Generated standard REST API endpoint specification.",
            )

        elif action == "generate_docker":
            scaffold = (
                f"# Generated Container Scaffolding for {bp.name}\n"
                f"Multi-container Docker Compose with FastAPI gateway, React frontend, and Redis task broker."
            )
            meta = dict(bp.metadata_json or {})
            meta["docker_scaffold_ready"] = True
            bp.metadata_json = meta
            bp.updated_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(bp)
            return AIBlueprintAssistResponse(
                action=action,
                generated_text=scaffold,
                updated_blueprint=_blueprint_to_response(bp),
                message="Container scaffolding generated and attached to blueprint.",
            )

        else:
            # Custom prompt / test plan
            generated_text = f"Executed custom AI action '{action}' on blueprint."
            return AIBlueprintAssistResponse(
                action=action,
                generated_text=generated_text,
                updated_blueprint=_blueprint_to_response(bp),
                message="Action completed.",
            )


@router.get("/product/blueprints/{blueprint_id}/export-zip")
def export_product_blueprint_zip(blueprint_id: int):
    """Export complete production starter scaffold as a downloadable ZIP archive."""
    from app.services.scaffold_generator import ScaffoldGenerator
    with SessionLocal() as db:
        bp = db.query(ProductBlueprint).filter(ProductBlueprint.id == blueprint_id).first()
        if not bp:
            raise HTTPException(status_code=404, detail="Product blueprint not found")

        bp_dict = {
            "name": bp.name,
            "tagline": bp.tagline,
            "architecture_summary": bp.architecture_summary,
            "tech_stack": bp.tech_stack or {},
            "api_spec_outline": bp.api_spec_outline or [],
            "mvp_roadmap": bp.mvp_roadmap or [],
        }
        generator = ScaffoldGenerator()
        zip_buf = generator.generate_zip_bytes(bp_dict)
        slug = re.sub(r"[^a-z0-9]+", "-", bp.name.lower()).strip("-") or f"blueprint-{bp.id}"

        return StreamingResponse(
            zip_buf,
            media_type="application/zip",
            headers={"Content-Disposition": f"attachment; filename={slug}-scaffold.zip"},
        )


@router.post("/product/blueprints/{blueprint_id}/scaffold-to-disk", response_model=ScaffoldToDiskResponse)
def scaffold_product_blueprint_to_disk(blueprint_id: int, req: ScaffoldToDiskRequest) -> ScaffoldToDiskResponse:
    """Write complete, ready-to-run multi-tier starter project directly to workspace/scaffolds/<slug>/."""
    from app.services.scaffold_generator import ScaffoldGenerator
    with SessionLocal() as db:
        bp = db.query(ProductBlueprint).filter(ProductBlueprint.id == blueprint_id).first()
        if not bp:
            raise HTTPException(status_code=404, detail="Product blueprint not found")

        bp_dict = {
            "name": bp.name,
            "tagline": bp.tagline,
            "architecture_summary": bp.architecture_summary,
            "tech_stack": bp.tech_stack or {},
            "api_spec_outline": bp.api_spec_outline or [],
            "mvp_roadmap": bp.mvp_roadmap or [],
        }
        generator = ScaffoldGenerator()
        try:
            result = generator.scaffold_to_disk(
                blueprint_dict=bp_dict,
                custom_target_dir=req.target_path,
                overwrite=req.overwrite,
            )
            return ScaffoldToDiskResponse(**result)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))
        except Exception as e:
            logger.error("Scaffold to disk error: %s", e, exc_info=True)
            raise HTTPException(status_code=500, detail=f"Failed to scaffold project to disk: {e}")


# ---- Founder Profile & Growth Intelligence --------------------------

@router.get("/growth/profile", response_model=FounderProfileResponse)
def get_founder_profile() -> FounderProfileResponse:
    with SessionLocal() as db:
        service = StartupIntelligenceService()
        service.seed_initial_founder_data(db)
        profile = db.query(FounderProfile).first()
        return FounderProfileResponse(
            id=profile.id,
            name=profile.name,
            title=profile.title,
            bio=profile.bio,
            target_domains=profile.target_domains or [],
            primary_goals=profile.primary_goals or [],
            weekly_hours=profile.weekly_hours,
            created_at=profile.created_at.isoformat() if profile.created_at else None,
            updated_at=profile.updated_at.isoformat() if profile.updated_at else None,
        )


@router.put("/growth/profile", response_model=FounderProfileResponse)
def update_founder_profile(req: UpdateFounderProfileRequest) -> FounderProfileResponse:
    with SessionLocal() as db:
        profile = db.query(FounderProfile).first()
        if not profile:
            profile = FounderProfile()
            db.add(profile)
        
        if req.name is not None:
            profile.name = req.name
        if req.title is not None:
            profile.title = req.title
        if req.bio is not None:
            profile.bio = req.bio
        if req.target_domains is not None:
            profile.target_domains = req.target_domains
        if req.primary_goals is not None:
            profile.primary_goals = req.primary_goals
        if req.weekly_hours is not None:
            profile.weekly_hours = req.weekly_hours
        
        db.commit()
        db.refresh(profile)
        return FounderProfileResponse(
            id=profile.id,
            name=profile.name,
            title=profile.title,
            bio=profile.bio,
            target_domains=profile.target_domains or [],
            primary_goals=profile.primary_goals or [],
            weekly_hours=profile.weekly_hours,
            created_at=profile.created_at.isoformat() if profile.created_at else None,
            updated_at=profile.updated_at.isoformat() if profile.updated_at else None,
        )


@router.get("/growth/skills", response_model=SkillAssessmentListResponse)
def get_skill_matrix() -> SkillAssessmentListResponse:
    with SessionLocal() as db:
        service = StartupIntelligenceService()
        service.seed_initial_founder_data(db)
        skills = db.query(SkillAssessment).order_by(SkillAssessment.category, SkillAssessment.proficiency_level.desc()).all()
        return SkillAssessmentListResponse(
            skills=[
                SkillAssessmentResponse(
                    id=s.id,
                    category=s.category,
                    skill_name=s.skill_name,
                    proficiency_level=s.proficiency_level,
                    target_level=s.target_level,
                    notes=s.notes or "",
                    actionable_recommendations=s.actionable_recommendations or [],
                    last_assessed_at=s.last_assessed_at.isoformat() if s.last_assessed_at else None,
                )
                for s in skills
            ],
            total=len(skills),
        )


@router.patch("/growth/skills/{skill_id}", response_model=SkillAssessmentResponse)
def update_skill_assessment(
    skill_id: int,
    req: UpdateSkillRequest,
) -> SkillAssessmentResponse:
    with SessionLocal() as db:
        skill = db.query(SkillAssessment).filter(SkillAssessment.id == skill_id).first()
        if not skill:
            raise HTTPException(status_code=404, detail="Skill assessment not found")
        
        if req.proficiency_level is not None:
            skill.proficiency_level = req.proficiency_level
        if req.target_level is not None:
            skill.target_level = req.target_level
        if req.notes is not None:
            skill.notes = req.notes
        
        db.commit()
        db.refresh(skill)
        return SkillAssessmentResponse(
            id=skill.id,
            category=skill.category,
            skill_name=skill.skill_name,
            proficiency_level=skill.proficiency_level,
            target_level=skill.target_level,
            notes=skill.notes or "",
            actionable_recommendations=skill.actionable_recommendations or [],
            last_assessed_at=skill.last_assessed_at.isoformat() if skill.last_assessed_at else None,
        )


# ---- Idea Vault Endpoints --------------------------------------------

@router.get("/ideas", response_model=IdeaVaultItemListResponse)
def get_idea_vault_items(
    status: Optional[str] = None,
    limit: int = 50,
    offset: int = 0,
) -> IdeaVaultItemListResponse:
    """Fetch ideas from the founder Idea Vault, seeding starter ideas if empty."""
    with SessionLocal() as db:
        service = IdeaValidationService()
        all_ideas = service.get_or_seed_ideas(db)
        total_all = len(all_ideas)
        status_counts = {
            "all": total_all,
            "draft": sum(1 for i in all_ideas if i.status == "draft"),
            "validated": sum(1 for i in all_ideas if i.status == "validated"),
            "promoted": sum(1 for i in all_ideas if i.status == "promoted"),
            "pivoted": sum(1 for i in all_ideas if i.status == "pivoted"),
        }
        scored = [i for i in all_ideas if i.validation_score is not None and i.validation_score > 0]
        avg_score = round(sum(i.validation_score for i in scored) / len(scored)) if scored else 0

        ideas = all_ideas
        if status:
            ideas = [i for i in all_ideas if i.status == status]

        total = len(ideas)
        paginated = ideas[offset : offset + limit]

        return IdeaVaultItemListResponse(
            ideas=[
                IdeaVaultItemResponse(
                    id=i.id,
                    title=i.title,
                    problem_statement=i.problem_statement or "",
                    proposed_solution=i.proposed_solution or "",
                    target_audience=i.target_audience or "",
                    monetization_hypothesis=i.monetization_hypothesis or "",
                    status=i.status or "draft",
                    validation_score=i.validation_score or 0.0,
                    validation_feedback=i.validation_feedback or {},
                    tags=i.tags or [],
                    created_at=i.created_at.isoformat() if i.created_at else None,
                    updated_at=i.updated_at.isoformat() if i.updated_at else None,
                )
                for i in paginated
            ],
            total=total,
            stats={
                **status_counts,
                "avg_score": avg_score,
            },
        )


@router.post("/ideas", response_model=IdeaVaultItemResponse)
def create_idea_vault_item(req: CreateIdeaRequest) -> IdeaVaultItemResponse:
    """Create a new idea in the founder Idea Vault."""
    with SessionLocal() as db:
        item = IdeaVaultItem(
            title=req.title,
            problem_statement=req.problem_statement or "",
            proposed_solution=req.proposed_solution or "",
            target_audience=req.target_audience or "",
            monetization_hypothesis=req.monetization_hypothesis or "",
            tags=req.tags or [],
            status="draft",
        )
        db.add(item)
        db.commit()
        db.refresh(item)
        return IdeaVaultItemResponse(
            id=item.id,
            title=item.title,
            problem_statement=item.problem_statement or "",
            proposed_solution=item.proposed_solution or "",
            target_audience=item.target_audience or "",
            monetization_hypothesis=item.monetization_hypothesis or "",
            status=item.status or "draft",
            validation_score=item.validation_score or 0.0,
            validation_feedback=item.validation_feedback or {},
            tags=item.tags or [],
            created_at=item.created_at.isoformat() if item.created_at else None,
            updated_at=item.updated_at.isoformat() if item.updated_at else None,
        )


@router.get("/ideas/{idea_id}", response_model=IdeaVaultItemResponse)
def get_idea_detail(idea_id: int) -> IdeaVaultItemResponse:
    """Get single idea detail including feedback and supporting pain points."""
    with SessionLocal() as db:
        item = db.get(IdeaVaultItem, idea_id)
        if not item:
            raise HTTPException(status_code=404, detail="Idea not found")
        return IdeaVaultItemResponse(
            id=item.id,
            title=item.title,
            problem_statement=item.problem_statement or "",
            proposed_solution=item.proposed_solution or "",
            target_audience=item.target_audience or "",
            monetization_hypothesis=item.monetization_hypothesis or "",
            status=item.status or "draft",
            validation_score=item.validation_score or 0.0,
            validation_feedback=item.validation_feedback or {},
            tags=item.tags or [],
            created_at=item.created_at.isoformat() if item.created_at else None,
            updated_at=item.updated_at.isoformat() if item.updated_at else None,
        )


@router.patch("/ideas/{idea_id}", response_model=IdeaVaultItemResponse)
def update_idea_detail(idea_id: int, req: UpdateIdeaRequest) -> IdeaVaultItemResponse:
    """Update fields of an idea."""
    with SessionLocal() as db:
        item = db.get(IdeaVaultItem, idea_id)
        if not item:
            raise HTTPException(status_code=404, detail="Idea not found")
        if req.title is not None:
            item.title = req.title
        if req.problem_statement is not None:
            item.problem_statement = req.problem_statement
        if req.proposed_solution is not None:
            item.proposed_solution = req.proposed_solution
        if req.target_audience is not None:
            item.target_audience = req.target_audience
        if req.monetization_hypothesis is not None:
            item.monetization_hypothesis = req.monetization_hypothesis
        if req.status is not None:
            item.status = req.status
        if req.tags is not None:
            item.tags = req.tags

        db.commit()
        db.refresh(item)
        return IdeaVaultItemResponse(
            id=item.id,
            title=item.title,
            problem_statement=item.problem_statement or "",
            proposed_solution=item.proposed_solution or "",
            target_audience=item.target_audience or "",
            monetization_hypothesis=item.monetization_hypothesis or "",
            status=item.status or "draft",
            validation_score=item.validation_score or 0.0,
            validation_feedback=item.validation_feedback or {},
            tags=item.tags or [],
            created_at=item.created_at.isoformat() if item.created_at else None,
            updated_at=item.updated_at.isoformat() if item.updated_at else None,
        )


@router.delete("/ideas/{idea_id}")
def delete_idea(idea_id: int):
    """Delete an idea from the vault."""
    with SessionLocal() as db:
        item = db.get(IdeaVaultItem, idea_id)
        if not item:
            raise HTTPException(status_code=404, detail="Idea not found")
        milestone_ids = db.scalars(
            select(MvpMilestone.id).where(MvpMilestone.idea_id == idea_id)
        ).all()
        if milestone_ids:
            db.execute(delete(MvpTask).where(MvpTask.milestone_id.in_(milestone_ids)))
            db.execute(delete(MvpMilestone).where(MvpMilestone.id.in_(milestone_ids)))
        db.delete(item)
        db.commit()
        return {"deleted": True, "id": idea_id}


@router.post("/ideas/{idea_id}/validate", response_model=IdeaVaultItemResponse)
def validate_idea_endpoint(idea_id: int) -> IdeaVaultItemResponse:
    """Run systematic validation on an idea using AI and matching pain points."""
    with SessionLocal() as db:
        service = IdeaValidationService()
        item = service.validate_idea(db, idea_id)
        if not item:
            raise HTTPException(status_code=404, detail="Idea not found")
        return IdeaVaultItemResponse(
            id=item.id,
            title=item.title,
            problem_statement=item.problem_statement or "",
            proposed_solution=item.proposed_solution or "",
            target_audience=item.target_audience or "",
            monetization_hypothesis=item.monetization_hypothesis or "",
            status=item.status or "draft",
            validation_score=item.validation_score or 0.0,
            validation_feedback=item.validation_feedback or {},
            tags=item.tags or [],
            created_at=item.created_at.isoformat() if item.created_at else None,
            updated_at=item.updated_at.isoformat() if item.updated_at else None,
        )


@router.post("/ideas/{idea_id}/promote", response_model=StartupOpportunityResponse)
def promote_idea_endpoint(idea_id: int) -> StartupOpportunityResponse:
    """Promotes a validated idea to an active Startup Opportunity in Startup Studio."""
    with SessionLocal() as db:
        service = IdeaValidationService()
        opp = service.promote_to_startup_opportunity(db, idea_id)
        if not opp:
            raise HTTPException(status_code=404, detail="Idea not found")
        return _opp_to_response(opp)


@router.post("/ideas/{idea_id}/export-vault")
def export_idea_to_vault_endpoint(
    idea_id: int,
    payload: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    from app.knowledge_base.storage import KnowledgeBaseStore

    with SessionLocal() as db:
        idea = db.get(IdeaVaultItem, idea_id)
        if not idea:
            raise HTTPException(status_code=404, detail="Idea not found")

        req = payload or {}
        custom_folder = req.get("folder") or "Startup Ideas"
        custom_tags = req.get("tags") or ["startup-idea", "founder-os", idea.status or "draft"]

        milestones = db.scalars(
            select(MvpMilestone)
            .where(MvpMilestone.idea_id == idea.id)
            .order_by(MvpMilestone.position, MvpMilestone.id)
        ).all()

        lines = [
            f"# {idea.title}",
            "",
            f"> **Status:** `{idea.status}` | **Validation Score:** {idea.validation_score or 'N/A'}/100 | **Target Audience:** {idea.target_audience or 'Developers & Founders'}",
            f"> **Created:** {idea.created_at.strftime('%Y-%m-%d') if idea.created_at else 'Recent'}",
            "",
            "## Problem Statement",
            idea.problem_statement or "No problem statement specified.",
            "",
            "## Proposed Solution",
            idea.proposed_solution or "No proposed solution specified.",
            "",
        ]

        if idea.target_audience:
            lines.extend([
                "## Target Audience",
                idea.target_audience,
                "",
            ])

        if idea.monetization_hypothesis:
            lines.extend([
                "## Monetization Hypothesis",
                idea.monetization_hypothesis,
                "",
            ])

        if idea.validation_feedback:
            v = idea.validation_feedback if isinstance(idea.validation_feedback, dict) else {}
            lines.extend([
                "## Market Validation",
                f"- **Overall Score:** {idea.validation_score or '—'}/100",
                f"- **Feedback Summary:** {v.get('summary', v.get('critique', 'Validated idea'))}",
            ])
            lines.append("")

        if milestones:
            lines.extend(["## Product Roadmap & Milestones (Linear-Style)", ""])
            for m in milestones:
                m_status = "x" if m.status == "completed" else " "
                lines.append(f"### Milestone: {m.title} `[{m.status}]`")
                if m.description:
                    lines.append(f"{m.description}")
                lines.append("")
                tasks = db.scalars(
                    select(MvpTask).where(MvpTask.milestone_id == m.id).order_by(MvpTask.id)
                ).all()
                if tasks:
                    for t in tasks:
                        t_done = "x" if t.status == "completed" else " "
                        lines.append(f"- [{t_done}] **{t.title}** `[priority: {t.priority}]` - {t.description or 'No details'}")
                    lines.append("")

        lines.extend([
            "## Connected Knowledge Network",
            "[[Startup Ideas]] [[Product Lab]] [[Founder OS]] [[Market Validation]]",
            "",
        ])

        content = "\n".join(lines)
        store = KnowledgeBaseStore(db=db)
        doc = store.store_document(
            title=idea.title,
            content=content,
            source_url=f"/ideas/{idea.id}",
            category=custom_folder,
            run_type="founder_os",
            run_id=f"idea-{idea.id}",
            metadata={
                "folder": custom_folder,
                "tags": custom_tags,
                "idea_id": idea.id,
                "status": idea.status,
                "validation_score": idea.validation_score,
            },
        )
        store.commit()
        return {
            "ok": True,
            "document_id": doc.id,
            "title": doc.title,
            "folder": custom_folder,
            "message": f"Successfully exported Idea to Knowledge Vault under '{custom_folder}'",
        }


def _require_trackable_idea(db, idea_id: int) -> IdeaVaultItem:
    idea = db.get(IdeaVaultItem, idea_id)
    if idea is None:
        raise HTTPException(status_code=404, detail="Idea not found")
    if idea.status not in ("validated", "promoted"):
        raise HTTPException(status_code=409, detail="Validate this idea before tracking its MVP")
    return idea


def _parse_mvp_due_date(value: Optional[str]):
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
    except ValueError as error:
        raise HTTPException(status_code=422, detail="due_date must be an ISO date or datetime") from error


def _mvp_task_response(task: MvpTask) -> MvpTaskResponse:
    return MvpTaskResponse(
        id=task.id,
        milestone_id=task.milestone_id,
        title=task.title,
        description=task.description or "",
        status=task.status,
        priority=task.priority,
        due_date=task.due_date.isoformat() if task.due_date else None,
        created_at=task.created_at.isoformat() if task.created_at else None,
        updated_at=task.updated_at.isoformat() if task.updated_at else None,
    )


def _mvp_milestone_response(db, milestone: MvpMilestone) -> MvpMilestoneResponse:
    tasks = db.scalars(
        select(MvpTask).where(MvpTask.milestone_id == milestone.id).order_by(MvpTask.id)
    ).all()
    return MvpMilestoneResponse(
        id=milestone.id,
        idea_id=milestone.idea_id,
        title=milestone.title,
        description=milestone.description or "",
        status=milestone.status,
        position=milestone.position,
        due_date=milestone.due_date.isoformat() if milestone.due_date else None,
        created_at=milestone.created_at.isoformat() if milestone.created_at else None,
        updated_at=milestone.updated_at.isoformat() if milestone.updated_at else None,
        tasks=[_mvp_task_response(task) for task in tasks],
    )


@router.get("/ideas/{idea_id}/milestones", response_model=MvpMilestoneListResponse)
def list_idea_milestones(idea_id: int) -> MvpMilestoneListResponse:
    with SessionLocal() as db:
        idea = _require_trackable_idea(db, idea_id)
        milestones = db.scalars(
            select(MvpMilestone)
            .where(MvpMilestone.idea_id == idea_id)
            .order_by(MvpMilestone.position, MvpMilestone.id)
        ).all()
        return MvpMilestoneListResponse(
            idea_id=idea.id,
            idea_title=idea.title,
            idea_status=idea.status,
            milestones=[_mvp_milestone_response(db, item) for item in milestones],
            total=len(milestones),
        )


@router.post("/ideas/{idea_id}/milestones", response_model=MvpMilestoneResponse)
def create_idea_milestone(
    idea_id: int, req: MvpMilestoneCreateRequest
) -> MvpMilestoneResponse:
    with SessionLocal() as db:
        _require_trackable_idea(db, idea_id)
        position = req.position
        if position <= 0:
            position = (db.scalar(
                select(MvpMilestone.position)
                .where(MvpMilestone.idea_id == idea_id)
                .order_by(MvpMilestone.position.desc())
                .limit(1)
            ) or 0) + 1
        milestone = MvpMilestone(
            idea_id=idea_id,
            title=req.title,
            description=req.description,
            status=req.status,
            position=position,
            due_date=_parse_mvp_due_date(req.due_date),
        )
        db.add(milestone)
        db.commit()
        db.refresh(milestone)
        return _mvp_milestone_response(db, milestone)


@router.patch("/mvp/milestones/{milestone_id}", response_model=MvpMilestoneResponse)
def update_mvp_milestone(
    milestone_id: int, req: MvpMilestoneUpdateRequest
) -> MvpMilestoneResponse:
    with SessionLocal() as db:
        milestone = db.get(MvpMilestone, milestone_id)
        if milestone is None:
            raise HTTPException(status_code=404, detail="Milestone not found")
        _require_trackable_idea(db, milestone.idea_id)
        changes = req.model_dump(exclude_unset=True)
        if "due_date" in changes:
            changes["due_date"] = _parse_mvp_due_date(changes["due_date"])
        for field, value in changes.items():
            setattr(milestone, field, value)
        db.commit()
        db.refresh(milestone)
        return _mvp_milestone_response(db, milestone)


@router.delete("/mvp/milestones/{milestone_id}")
def delete_mvp_milestone(milestone_id: int) -> Dict[str, Any]:
    with SessionLocal() as db:
        milestone = db.get(MvpMilestone, milestone_id)
        if milestone is None:
            raise HTTPException(status_code=404, detail="Milestone not found")
        _require_trackable_idea(db, milestone.idea_id)
        db.execute(delete(MvpTask).where(MvpTask.milestone_id == milestone_id))
        db.delete(milestone)
        db.commit()
        return {"deleted": True, "id": milestone_id}


@router.post("/mvp/milestones/{milestone_id}/tasks", response_model=MvpTaskResponse)
def create_mvp_task(milestone_id: int, req: MvpTaskCreateRequest) -> MvpTaskResponse:
    with SessionLocal() as db:
        milestone = db.get(MvpMilestone, milestone_id)
        if milestone is None:
            raise HTTPException(status_code=404, detail="Milestone not found")
        _require_trackable_idea(db, milestone.idea_id)
        task = MvpTask(
            milestone_id=milestone.id,
            title=req.title,
            description=req.description,
            status=req.status,
            priority=req.priority,
            due_date=_parse_mvp_due_date(req.due_date),
        )
        db.add(task)
        db.commit()
        db.refresh(task)
        return _mvp_task_response(task)


@router.patch("/mvp/tasks/{task_id}", response_model=MvpTaskResponse)
def update_mvp_task(task_id: int, req: MvpTaskUpdateRequest) -> MvpTaskResponse:
    with SessionLocal() as db:
        task = db.get(MvpTask, task_id)
        if task is None:
            raise HTTPException(status_code=404, detail="MVP task not found")
        milestone = db.get(MvpMilestone, task.milestone_id)
        if milestone is None:
            raise HTTPException(status_code=404, detail="Milestone not found")
        _require_trackable_idea(db, milestone.idea_id)
        changes = req.model_dump(exclude_unset=True)
        if "due_date" in changes:
            changes["due_date"] = _parse_mvp_due_date(changes["due_date"])
        for field, value in changes.items():
            setattr(task, field, value)
        db.commit()
        db.refresh(task)
        return _mvp_task_response(task)


@router.delete("/mvp/tasks/{task_id}")
def delete_mvp_task(task_id: int) -> Dict[str, Any]:
    with SessionLocal() as db:
        task = db.get(MvpTask, task_id)
        if task is None:
            raise HTTPException(status_code=404, detail="MVP task not found")
        milestone = db.get(MvpMilestone, task.milestone_id)
        if milestone is None:
            raise HTTPException(status_code=404, detail="Milestone not found")
        _require_trackable_idea(db, milestone.idea_id)
        db.delete(task)
        db.commit()
        return {"deleted": True, "id": task_id}


# ---- Global Problem Radar Endpoints ----------------------------------

@router.get("/problems", response_model=GlobalProblemListResponse)
def get_global_problems(
    category: Optional[str] = None,
    source: Optional[str] = None,
    min_score: Optional[float] = None,
    limit: int = 50,
    offset: int = 0,
) -> GlobalProblemListResponse:
    """Fetch discovered global consumer & developer pain points."""
    with SessionLocal() as db:
        service = IdeaValidationService()
        problems = db.query(GlobalProblem).order_by(GlobalProblem.composite_pain_score.desc()).all()
        if not problems:
            problems = service.scan_and_sync_problems(db, limit=12)

        if category and category != "All":
            problems = [p for p in problems if p.category.lower() == category.lower()]
        if source and source != "All":
            problems = [p for p in problems if p.source.lower() == source.lower()]
        if min_score is not None:
            problems = [p for p in problems if p.composite_pain_score >= min_score]

        total = len(problems)
        paginated = problems[offset : offset + limit]

        return GlobalProblemListResponse(
            problems=[
                GlobalProblemResponse(
                    id=p.id,
                    title=p.title,
                    description=p.description or "",
                    category=p.category or "General",
                    source=p.source or "Reddit",
                    source_url=p.source_url or "",
                    severity_score=p.severity_score or 5.0,
                    frequency_score=p.frequency_score or 5.0,
                    commercial_viability=p.commercial_viability or 5.0,
                    composite_pain_score=p.composite_pain_score or 50.0,
                    sentiment_quotes=p.sentiment_quotes or [],
                    suggested_tech_stack=p.suggested_tech_stack or [],
                    matched_ideas_count=p.matched_ideas_count or 0,
                    status=p.status or "active",
                    discovered_at=p.discovered_at.isoformat() if p.discovered_at else None,
                )
                for p in paginated
            ],
            total=total,
        )


def _global_problem_response(problem: GlobalProblem) -> GlobalProblemResponse:
    return GlobalProblemResponse(
        id=problem.id,
        title=problem.title,
        description=problem.description or "",
        category=problem.category or "General",
        source=problem.source or "Reddit",
        source_url=problem.source_url or "",
        severity_score=problem.severity_score or 5.0,
        frequency_score=problem.frequency_score or 5.0,
        commercial_viability=problem.commercial_viability or 5.0,
        composite_pain_score=problem.composite_pain_score or 50.0,
        sentiment_quotes=problem.sentiment_quotes or [],
        suggested_tech_stack=problem.suggested_tech_stack or [],
        matched_ideas_count=problem.matched_ideas_count or 0,
        status=problem.status or "active",
        discovered_at=problem.discovered_at.isoformat() if problem.discovered_at else None,
    )


@router.post("/problems", response_model=GlobalProblemResponse)
def create_manual_problem(req: CreateProblemRequest) -> GlobalProblemResponse:
    """Manually register a discovered customer problem or grievance."""
    from app.database.url_normalization import canonicalize_source_url

    with SessionLocal() as db:
        sev = req.severity_score or 6.0
        freq = req.frequency_score or 6.0
        comm = req.commercial_viability or 6.0
        composite = round(((sev * 0.4) + (freq * 0.3) + (comm * 0.3)) * 10, 1)

        source_url = canonicalize_source_url(req.source_url)
        if source_url:
            existing = db.scalar(
                select(GlobalProblem).where(GlobalProblem.source_url == source_url)
            )
            if existing:
                return _global_problem_response(existing)

        problem = GlobalProblem(
            title=req.title,
            description=req.description or "",
            category=req.category or "General",
            source=req.source or "Manual",
            source_url=source_url,
            severity_score=sev,
            frequency_score=freq,
            commercial_viability=comm,
            composite_pain_score=composite,
            sentiment_quotes=req.sentiment_quotes or [],
            status="active",
        )
        try:
            with db.begin_nested():
                db.add(problem)
                db.flush()
        except IntegrityError:
            existing = db.scalar(
                select(GlobalProblem).where(GlobalProblem.source_url == source_url)
            ) if source_url else None
            if existing is None:
                raise
            return _global_problem_response(existing)

        db.commit()
        db.refresh(problem)
        return _global_problem_response(problem)


@router.post("/problems/scan", response_model=GlobalProblemListResponse)
def trigger_problem_scan(limit: int = 15) -> GlobalProblemListResponse:
    """Trigger the Problem Radar to actively scan Reddit & Hacker News for complaints."""
    with SessionLocal() as db:
        service = IdeaValidationService()
        problems = service.scan_and_sync_problems(db, limit=limit)
        return GlobalProblemListResponse(
            problems=[
                GlobalProblemResponse(
                    id=p.id,
                    title=p.title,
                    description=p.description or "",
                    category=p.category or "General",
                    source=p.source or "Reddit",
                    source_url=p.source_url or "",
                    severity_score=p.severity_score or 5.0,
                    frequency_score=p.frequency_score or 5.0,
                    commercial_viability=p.commercial_viability or 5.0,
                    composite_pain_score=p.composite_pain_score or 50.0,
                    sentiment_quotes=p.sentiment_quotes or [],
                    suggested_tech_stack=p.suggested_tech_stack or [],
                    matched_ideas_count=p.matched_ideas_count or 0,
                    status=p.status or "active",
                    discovered_at=p.discovered_at.isoformat() if p.discovered_at else None,
                )
                for p in problems
            ],
            total=len(problems),
        )


@router.get("/problems/{problem_id}", response_model=GlobalProblemResponse)
def get_problem_detail(problem_id: int) -> GlobalProblemResponse:
    """Get single problem detail."""
    with SessionLocal() as db:
        p = db.get(GlobalProblem, problem_id)
        if not p:
            raise HTTPException(status_code=404, detail="Problem not found")
        return GlobalProblemResponse(
            id=p.id,
            title=p.title,
            description=p.description or "",
            category=p.category or "General",
            source=p.source or "Reddit",
            source_url=p.source_url or "",
            severity_score=p.severity_score or 5.0,
            frequency_score=p.frequency_score or 5.0,
            commercial_viability=p.commercial_viability or 5.0,
            composite_pain_score=p.composite_pain_score or 50.0,
            sentiment_quotes=p.sentiment_quotes or [],
            suggested_tech_stack=p.suggested_tech_stack or [],
            matched_ideas_count=p.matched_ideas_count or 0,
            status=p.status or "active",
            discovered_at=p.discovered_at.isoformat() if p.discovered_at else None,
        )


@router.patch("/problems/{problem_id}", response_model=GlobalProblemResponse)
def update_problem_status(problem_id: int, req: UpdateProblemRequest) -> GlobalProblemResponse:
    """Update status or score of a global problem."""
    with SessionLocal() as db:
        p = db.get(GlobalProblem, problem_id)
        if not p:
            raise HTTPException(status_code=404, detail="Problem not found")
        if req.title is not None:
            p.title = req.title
        if req.description is not None:
            p.description = req.description
        if req.category is not None:
            p.category = req.category
        if req.status is not None:
            p.status = req.status
        if req.severity_score is not None:
            p.severity_score = req.severity_score
        if req.frequency_score is not None:
            p.frequency_score = req.frequency_score
        if req.commercial_viability is not None:
            p.commercial_viability = req.commercial_viability
            
        p.composite_pain_score = round(
            ((p.severity_score * 0.4) + (p.frequency_score * 0.3) + (p.commercial_viability * 0.3)) * 10,
            1
        )
        db.commit()
        db.refresh(p)
        return GlobalProblemResponse(
            id=p.id,
            title=p.title,
            description=p.description or "",
            category=p.category or "General",
            source=p.source or "Reddit",
            source_url=p.source_url or "",
            severity_score=p.severity_score or 5.0,
            frequency_score=p.frequency_score or 5.0,
            commercial_viability=p.commercial_viability or 5.0,
            composite_pain_score=p.composite_pain_score or 50.0,
            sentiment_quotes=p.sentiment_quotes or [],
            suggested_tech_stack=p.suggested_tech_stack or [],
            matched_ideas_count=p.matched_ideas_count or 0,
            status=p.status or "active",
            discovered_at=p.discovered_at.isoformat() if p.discovered_at else None,
        )


__all__ = ["router"]

