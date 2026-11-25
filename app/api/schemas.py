"""Phase 6.1 — FastAPI backend API schemas.

Request/response models for the research platform API.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional
from typing import Literal

from pydantic import BaseModel, Field


# ---- Agent -----------------------------------------------------------

class AgentRunRequest(BaseModel):
    objective: str = Field(..., description="Research objective")
    enable_web_search: bool = Field(True, description="Enable live web research via Google & Bing")
    search_engine: Optional[str] = Field("all", description="Search engine to use: all, google, or bing")
    search_mode: Optional[str] = Field("standard", description="Perplexity mode: standard, pro, deep, or internal")
    source_focus: Optional[str] = Field("all", description="Source focus: all, academic, code, government, or internal")
    provider: Optional[str] = Field(None, description="Provider override: 'local', 'hosted', or 'custom'")
    model: Optional[str] = Field(None, description="Model override (e.g. qwen2.5:14b or llama3.1:8b)")
    base_url: Optional[str] = Field(None, description="Ollama endpoint override")


class AgentRunResponse(BaseModel):
    objective: str
    status: str
    total_steps: int
    sources: int
    final_answer: str
    completed_at: Optional[str] = None
    source_items: Optional[List[Dict[str, Any]]] = None
    search_queries: Optional[List[str]] = None
    search_activity: Optional[List[Dict[str, Any]]] = None
    suggested_followups: Optional[List[str]] = None
    model_used: Optional[str] = None
    provider_used: Optional[str] = None
    base_url_used: Optional[str] = None


# ---- Workflow --------------------------------------------------------

class WorkflowRunRequest(BaseModel):
    workflow_type: str = Field(
        ..., description="technology_discovery or framework_comparison"
    )
    objective: str
    criteria: Optional[str] = None


class WorkflowRunResponse(BaseModel):
    objective: str
    workflow_type: str
    steps_completed: int
    sources: int
    final_answer: str
    created_at: Optional[str] = None


# ---- Orchestration ---------------------------------------------------

class OrchestrateRunRequest(BaseModel):
    objective: str
    specialists: Optional[str] = Field(
        None, description="Comma-separated specialist types"
    )
    parallel: bool = True
    enable_web_search: bool = Field(True, description="Enable live web research via Google & Bing")
    search_engine: Optional[str] = Field("all", description="Search engine to use: all, google, or bing")
    provider: Optional[str] = Field(None, description="'local', 'hosted', or 'custom'")
    model: Optional[str] = Field(None, description="Model override")
    base_url: Optional[str] = Field(None, description="Base URL override")


class OrchestrateRunResponse(BaseModel):
    objective: str
    specialists: int
    total_tasks: int
    completed_tasks: int
    failed_tasks: int
    duration_seconds: Optional[float]
    sources: int
    final_answer: str
    source_items: Optional[List[Dict[str, Any]]] = None
    search_queries: Optional[List[str]] = None
    search_activity: Optional[List[Dict[str, Any]]] = None
    suggested_followups: Optional[List[str]] = None
    created_at: Optional[str] = None


class DeepAgentRunRequest(BaseModel):
    objective: str
    max_steps: Optional[int] = Field(None, ge=1, le=50)
    resume_run_id: Optional[str] = Field(None, description="Optional run_id to resume a prior plan & todos")
    project_id: str = Field("default", description="Project scope for long-term memory isolation")
    approval_id: Optional[str] = Field(None, description="Approved approval_id to execute on resume")
    require_approval_for: Optional[List[str]] = Field(None, description="Optional list of tool names requiring human approval")
    permission_profile: str = Field("full", description="Tool permission profile: full, research_only, read_only, planner_only")
    max_tokens: Optional[int] = Field(None, ge=1, description="Optional per-run token budget")
    max_cost_usd: Optional[float] = Field(None, ge=0.0, description="Optional per-run USD cost budget")
    enable_web_search: bool = Field(True, description="Enable live web research in sub-agents")
    search_engine: Optional[str] = Field("all", description="Search engine: all, google, or bing")
    provider: Optional[str] = Field(None, description="'local', 'hosted', or 'custom'")
    model: Optional[str] = Field(None, description="Model override")
    base_url: Optional[str] = Field(None, description="Base URL override")


class DeepAgentRunResponse(BaseModel):
    run_id: str
    objective: str
    status: str
    total_steps: int
    final_answer: Optional[str] = None
    plan: Optional[Dict[str, Any]] = None
    todos: List[Dict[str, Any]] = Field(default_factory=list)
    sub_agents: List[Dict[str, Any]] = Field(default_factory=list)
    sources: List[Dict[str, Any]] = Field(default_factory=list)
    workspace_artifacts: List[str] = Field(default_factory=list)
    pending_approvals: List[Dict[str, Any]] = Field(default_factory=list)
    approvals: List[Dict[str, Any]] = Field(default_factory=list)
    self_correction: Optional[Dict[str, Any]] = None
    usage: Optional[Dict[str, Any]] = None
    evaluation: Optional[Dict[str, Any]] = None
    completed_at: Optional[str] = None


class DeepAgentApprovalDecisionRequest(BaseModel):
    decision: str = Field(..., description="'approved' or 'rejected'")
    decided_by: str = Field("founder", description="Authenticated user/operator identifier")
    note: str = Field("", description="Optional approval/rejection note")


class DeepAgentApprovalReconcileRequest(BaseModel):
    outcome: str = Field(
        ...,
        description="'confirmed_succeeded', 'confirmed_failed', 'allow_retry', or 'undetermined'",
    )
    note: str = Field("", description="Audit note explaining reconciliation (required for allow_retry)")
    confirm_retry: bool = Field(
        False,
        description="Explicit confirmation required for allow_retry to guard against duplicate side effects",
    )


# ---- Frameworks (Tech Frameworks Directory) --------------------------

class FrameworkItem(BaseModel):
    id: str
    category: str
    name: str
    framework: str
    runtime: str
    maturity: str
    maturityColor: str
    tagline: str
    keyFeatures: List[str]
    bestFor: str
    docsUrl: str


class FrameworksResponse(BaseModel):
    frameworks: List[FrameworkItem]
    categories: List[str]
    count: int


# ---- Content: Tech Resources, Trending Items, Dashboard Metrics ----------

class TechResourceItem(BaseModel):
    id: str
    type: str
    name: str
    org: str = ""
    context: str = ""
    strengths: str = ""
    suitability: str = ""
    benchmark: str = ""
    size: str = ""
    desc: str = ""
    url: str = ""
    is_active: bool = True


class TechResourceListResponse(BaseModel):
    items: List[TechResourceItem]
    total: int


class TrendingItemResponse(BaseModel):
    id: str
    type: str
    name: str
    stars: str = ""
    forks: str = ""
    growth: str = ""
    category: str = ""
    desc: str = ""
    count: str = ""
    url: str = ""
    is_active: bool = True


class TrendingItemListResponse(BaseModel):
    items: List[TrendingItemResponse]
    total: int


class DashboardMetricItem(BaseModel):
    id: str
    name: str
    type: str
    label: str = ""
    value: int = 0
    color: str = "#6366f1"
    is_active: bool = True


class DashboardMetricListResponse(BaseModel):
    items: List[DashboardMetricItem]
    total: int


class ProblemCategoriesResponse(BaseModel):
    categories: List[str]


class ProblemSourcesResponse(BaseModel):
    sources: List[str]


# ---- Knowledge Base --------------------------------------------------

class KbSearchRequest(BaseModel):
    query: str
    top_k: int = 10
    category: Optional[str] = None


class KbSearchResult(BaseModel):
    chunk_id: int
    document_id: int
    chunk_index: int
    content: str
    title: str
    source_url: Optional[str] = None
    category: Optional[str] = None
    run_type: Optional[str] = None
    rrf_score: Optional[float] = None
    bm25_score: Optional[float] = None
    vector_similarity: Optional[float] = None


class KbSearchResponse(BaseModel):
    query: str
    results: List[KbSearchResult]
    count: int


class KbStatsResponse(BaseModel):
    total_documents: int
    total_chunks: int
    embedded_chunks: int
    embedding_coverage: float
    stale_documents: int


# ---- Document --------------------------------------------------------

class DocumentSummary(BaseModel):
    id: int
    title: str
    category: Optional[str] = None
    run_type: Optional[str] = None
    created_at: Optional[str] = None
    source_url: Optional[str] = None


class DocumentsResponse(BaseModel):
    documents: List[DocumentSummary]
    count: int


class DocumentDetail(BaseModel):
    id: int
    title: str
    content: str
    category: Optional[str] = None
    run_type: Optional[str] = None
    run_id: Optional[str] = None
    created_at: Optional[str] = None
    source_url: Optional[str] = None
    metadata_json: Dict[str, Any] = Field(default_factory=dict)
    tags: List[str] = Field(default_factory=list)
    outgoing_links: List[str] = Field(default_factory=list)
    backlinks: List[Dict[str, Any]] = Field(default_factory=list)


class DocumentCreateRequest(BaseModel):
    title: str
    content: str
    category: Optional[str] = "Research"
    source_url: Optional[str] = None
    run_type: Optional[str] = "user_note"
    metadata: Optional[Dict[str, Any]] = None
    tags: Optional[List[str]] = None


class DocumentUpdateRequest(BaseModel):
    title: Optional[str] = None
    content: Optional[str] = None
    category: Optional[str] = None
    source_url: Optional[str] = None
    metadata: Optional[Dict[str, Any]] = None
    tags: Optional[List[str]] = None


class DocumentResolveResponse(BaseModel):
    exists: bool
    document: Optional[DocumentDetail] = None
    title: str


# ---- Evaluation ------------------------------------------------------

class EvaluationResponse(BaseModel):
    total_tests: int
    passed: int
    failed: int
    average_score: float
    results: List[Dict[str, Any]]


# ---- Health ----------------------------------------------------------

class HealthResponse(BaseModel):
    status: str
    ollama_available: bool
    ollama_model: str
    ollama_base_url: str
    llm_provider: Optional[str] = None
    available_models: Optional[List[str]] = None


# ---- LLM Profiles & Runtime Management --------------------------------

class LLMProfileInfo(BaseModel):
    name: str  # "hosted" | "local" | "custom"
    label: str
    base_url: str
    model: str
    available: bool
    protocol: Optional[str] = "ollama"
    models: List[str] = Field(default_factory=list)
    error: Optional[str] = None


class LLMStatusResponse(BaseModel):
    active_provider: str
    active_base_url: str
    active_model: str
    active_protocol: Optional[str] = "ollama"
    is_available: bool
    active_models: List[str] = Field(default_factory=list)
    profiles: Dict[str, LLMProfileInfo]


class LLMSwitchRequest(BaseModel):
    provider: str = Field(..., description="'hosted' or 'local'")
    model: Optional[str] = None
    base_url: Optional[str] = None


class LLMRunningModelInfo(BaseModel):
    name: str
    model: str
    size_bytes: int = 0
    size_vram_bytes: int = 0
    size_vram_mb: float = 0.0
    format: str = "gguf"
    family: str = ""
    parameter_size: str = ""
    quantization_level: str = "Unknown"
    expires_at: Optional[str] = None


class LLMTelemetryResponse(BaseModel):
    active_provider: str
    base_url: str
    active_model: str
    protocol: Optional[str] = "ollama"
    is_available: bool
    loaded_models: List[LLMRunningModelInfo] = Field(default_factory=list)
    installed_models: List[Dict[str, Any]] = Field(default_factory=list)
    total_vram_mb: float = 0.0
    total_ram_mb: float = 0.0
    hardware: Dict[str, Any] = Field(default_factory=dict)


class LLMBenchmarkRequest(BaseModel):
    model: Optional[str] = None


class LLMBenchmarkResponse(BaseModel):
    success: bool
    model: str
    tokens_per_second: float
    eval_tokens: int
    prompt_tokens: int
    total_duration_ms: float
    eval_duration_ms: float
    message: str


class ModelArenaCompareRequest(BaseModel):
    prompt: str
    model_a: str = "llama3.1:8b"
    model_b: str = "deepseek-r1:8b"
    system_prompt: Optional[str] = None
    temperature: float = 0.7


class ModelArenaResultItem(BaseModel):
    model: str
    content: str
    tokens_generated: int
    tokens_per_second: float
    latency_ms: float
    status: str = "success"
    offline_simulated: bool = False


class ModelArenaCompareResponse(BaseModel):
    prompt: str
    timestamp: str
    total_wall_time_ms: float
    model_a: ModelArenaResultItem
    model_b: ModelArenaResultItem
    metrics: Dict[str, Any] = Field(default_factory=dict)


class ModelArenaPresetPromptsResponse(BaseModel):
    presets: List[Dict[str, str]]



class DeepRepoAnalysisRequest(BaseModel):
    repo: str
    discovery_id: Optional[int] = None
    cached_readme: Optional[str] = None
    cached_meta: Optional[Dict[str, Any]] = None


class DeepRepoAnalysisResponse(BaseModel):
    repo_name: str
    owner: str
    full_name: str
    html_url: str
    description: str
    stars: int
    forks: int
    open_issues: int
    primary_language: str
    license_spdx: Optional[str] = "None specified"
    topics: List[str] = Field(default_factory=list)
    architecture_blueprint: Dict[str, Any] = Field(default_factory=dict)
    dependency_audit: Dict[str, Any] = Field(default_factory=dict)
    production_readiness: Dict[str, Any] = Field(default_factory=dict)
    integration_guide: Dict[str, Any] = Field(default_factory=dict)
    mvp_blueprint_recommendation: Dict[str, Any] = Field(default_factory=dict)
    analyzed_at: str


# ---- "Try This Repo" Experiment Tracker ------------------------------

class RepoExperimentResponse(BaseModel):
    id: int
    discovery_id: Optional[int] = None
    repo_name: str
    repo_url: str
    description: str = ""
    primary_language: str = "Python"
    stage: str = "backlog"  # backlog | cloned | benchmarking | adopted | archived
    checklist: Dict[str, bool] = Field(default_factory=dict)
    notes: str = ""
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class RepoExperimentListResponse(BaseModel):
    experiments: List[RepoExperimentResponse]
    total: int


class CreateRepoExperimentRequest(BaseModel):
    discovery_id: Optional[int] = None
    repo_name: str
    repo_url: str
    description: Optional[str] = ""
    primary_language: Optional[str] = "Python"
    stage: Optional[str] = "backlog"
    notes: Optional[str] = ""


class UpdateRepoExperimentRequest(BaseModel):
    stage: Optional[str] = None
    checklist: Optional[Dict[str, bool]] = None
    notes: Optional[str] = None



# ---- Model Context Protocol (MCP) ------------------------------------

class McpToolSchema(BaseModel):
    name: str
    description: str = ""
    input_schema: Dict[str, Any] = Field(default_factory=dict)


class McpServerResponse(BaseModel):
    id: str
    name: str
    server_type: str  # "preset" | "stdio" | "sse"
    command_or_url: str
    description: str = ""
    status: str = "connected"
    enabled: bool = True
    tools: List[McpToolSchema] = Field(default_factory=list)
    created_at: Optional[str] = None


class McpServerListResponse(BaseModel):
    servers: List[McpServerResponse]
    total: int


class McpServerCreateRequest(BaseModel):
    name: str
    server_type: str = Field("stdio", description="'preset' | 'stdio' | 'sse'")
    command_or_url: str
    description: Optional[str] = ""


class McpToolCallRequest(BaseModel):
    tool_name: str
    arguments: Dict[str, Any] = Field(default_factory=dict)


class McpToolCallResponse(BaseModel):
    tool_name: str
    content: List[Dict[str, Any]] = Field(default_factory=list)
    isError: bool = False


class McpConnectDiscoveryRequest(BaseModel):
    discovery_id: int



# ---- Autonomous ------------------------------------------------------

class AutonomousStartResponse(BaseModel):
    started: bool
    interval_seconds: int


class AutonomousStatusResponse(BaseModel):
    running: bool
    interval_seconds: int
    job_counts: Dict[str, int]
    circuit_breakers: Optional[List[Dict[str, Any]]] = None
    worker: Optional[Dict[str, Any]] = None
    category_outcomes: Dict[str, Any] = {}


class CircuitBreakerStatusResponse(BaseModel):
    source_key: str
    consecutive_zero_count: int
    is_paused: bool
    paused_until: Optional[str] = None
    pause_reason: Optional[str] = None
    last_yield_count: int
    total_runs_today: int
    total_yield_today: int
    last_run_at: Optional[str] = None


class CircuitBreakersListResponse(BaseModel):
    circuit_breakers: List[CircuitBreakerStatusResponse]
    active_count: int
    paused_count: int


class JobResponse(BaseModel):
    id: int
    job_type: str
    worker_type: str
    payload: Dict[str, Any]
    status: str
    created_at: Optional[str] = None
    started_at: Optional[str] = None
    finished_at: Optional[str] = None
    result: Optional[Dict[str, Any]] = None
    error: Optional[str] = None
    retry_count: int
    max_retries: int


class ProcessJobResponse(BaseModel):
    processed: bool
    job: Optional[JobResponse] = None


class DiscoveryItemResponse(BaseModel):
    id: int
    external_id: str
    source: str
    title: str
    description: str
    url: str
    category: str
    overall_score: Optional[float] = None
    recommendation_level: Optional[str] = None
    first_seen_at: Optional[str] = None
    last_changed_at: Optional[str] = None
    has_momentum: bool = False
    feedback_vote: Optional[int] = None
    metadata: Optional[Dict[str, Any]] = None
    install_snippet: Optional[Dict[str, str]] = None
    fit_match: Optional[Dict[str, Any]] = None


class DiscoveriesResponse(BaseModel):
    items: List[DiscoveryItemResponse]
    count: int
    total_count: Optional[int] = None


class LiveSearchDiscoveriesRequest(BaseModel):
    query: str
    limit: Optional[int] = 15


class LiveSearchDiscoveriesResponse(BaseModel):
    query: str
    new_count: int
    total_found: int
    stored_ids: List[int] = []
    items: List[DiscoveryItemResponse] = []


class BulkDeleteDiscoveriesRequest(BaseModel):
    ids: List[int] = Field(..., min_length=1, max_length=500)


class CompareDiscoveriesRequest(BaseModel):
    ids: List[int] = Field(..., min_length=2, max_length=4)


class SaveDiscoveryToIdeaRequest(BaseModel):
    target_idea_id: Optional[int] = None


class DiscoveryTriageRequest(BaseModel):
    bookmarked: Optional[bool] = None
    reviewed: Optional[bool] = None


class RecommendationItemResponse(BaseModel):
    id: int
    discovered_item_id: int
    title: Optional[str] = None
    source: Optional[str] = None
    recommendation_level: str
    reason: str
    suggested_action: str
    confidence: float
    created_at: Optional[str] = None


class GitHubRecommendationItemResponse(BaseModel):
    repository_name: str
    github_link: str
    short_explanation: str
    why_interesting: str
    standout_features: List[str]
    tech_stack_and_architecture: str
    comparison_with_similar: str
    potential_practical_applications: List[str]
    why_should_explore: str
    overall_score: float
    recommendation_priority: str


class GitHubRecommendationsResponse(BaseModel):
    recommendations: List[GitHubRecommendationItemResponse]
    count: int
    categories_monitored: int


class RecommendationsResponse(BaseModel):
    items: List[RecommendationItemResponse]
    count: int


class CycleResponse(BaseModel):
    id: int
    started_at: Optional[str] = None
    finished_at: Optional[str] = None
    duration_seconds: Optional[float] = None
    items_collected: int
    items_new: int
    items_deduped: int
    high_potential_count: int
    failed_collectors: List[str]
    category_outcomes: Dict[str, Any] = {}
    status: str


class CyclesResponse(BaseModel):
    cycles: List[CycleResponse]
    count: int


# ---- Founder OS: Startup & Growth Models ----------------------------

class StartupOpportunityResponse(BaseModel):
    id: int
    research_item_id: Optional[int] = None
    title: str
    tagline: str = ""
    problem_statement: str
    proposed_solution: str
    target_audience: str = ""
    business_model: str = "B2B SaaS"
    technical_feasibility: int = 75
    market_opportunity: int = 75
    cost_feasibility: int = 80
    differentiation: int = 70
    overall_score: int = 75
    technologies: List[str] = Field(default_factory=list)
    competitors: List[str] = Field(default_factory=list)
    mvp_features: List[str] = Field(default_factory=list)
    status: str = "discovered"
    notes: Optional[str] = None
    metadata_json: Dict[str, Any] = Field(default_factory=dict)
    created_at: Optional[str] = None
    updated_at: Optional[str] = None
    feedback_vote: Optional[int] = None


class FeedbackRequest(BaseModel):
    vote: Optional[Literal[-1, 1]] = None


class FeedbackResponse(BaseModel):
    item_id: int
    vote: Optional[int] = None
    weights: Dict[str, float]
    feedback_count: int
    score: Optional[float] = None


class StartupOpportunityListResponse(BaseModel):
    items: List[StartupOpportunityResponse]
    total: int


class UpdateOpportunityStatusRequest(BaseModel):
    status: str
    notes: Optional[str] = None


class MvpTaskCreateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=300)
    description: str = ""
    status: Literal["todo", "in_progress", "done", "blocked"] = "todo"
    priority: Literal["low", "medium", "high"] = "medium"
    due_date: Optional[str] = None


class MvpTaskUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=300)
    description: Optional[str] = None
    status: Optional[Literal["todo", "in_progress", "done", "blocked"]] = None
    priority: Optional[Literal["low", "medium", "high"]] = None
    due_date: Optional[str] = None


class MvpTaskResponse(BaseModel):
    id: int
    milestone_id: int
    title: str
    description: str = ""
    status: str = "todo"
    priority: str = "medium"
    due_date: Optional[str] = None
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class MvpMilestoneCreateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=300)
    description: str = ""
    status: Literal["planned", "in_progress", "completed", "blocked"] = "planned"
    position: int = 0
    due_date: Optional[str] = None


class MvpMilestoneUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=300)
    description: Optional[str] = None
    status: Optional[Literal["planned", "in_progress", "completed", "blocked"]] = None
    position: Optional[int] = None
    due_date: Optional[str] = None


class MvpMilestoneResponse(BaseModel):
    id: int
    idea_id: int
    title: str
    description: str = ""
    status: str = "planned"
    position: int = 0
    due_date: Optional[str] = None
    created_at: Optional[str] = None
    updated_at: Optional[str] = None
    tasks: List[MvpTaskResponse] = Field(default_factory=list)


class MvpMilestoneListResponse(BaseModel):
    idea_id: int
    idea_title: str
    idea_status: str
    milestones: List[MvpMilestoneResponse]
    total: int


class WeeklyBriefingResponse(BaseModel):
    id: int
    week_identifier: str
    title: str
    summary: str
    top_technologies: List[Dict[str, Any]] = Field(default_factory=list)
    top_opportunities: List[Dict[str, Any]] = Field(default_factory=list)
    recommended_mvp: Dict[str, Any] = Field(default_factory=dict)
    skill_focus: Dict[str, Any] = Field(default_factory=dict)
    generated_at: Optional[str] = None
    is_read: bool = False
    metadata_json: Dict[str, Any] = Field(default_factory=dict)


class WeeklyBriefingListResponse(BaseModel):
    briefings: List[WeeklyBriefingResponse]
    total: int


class ProductBlueprintResponse(BaseModel):
    id: int
    opportunity_id: Optional[int] = None
    name: str
    tagline: str = ""
    architecture_summary: str = ""
    tech_stack: Dict[str, Any] = Field(default_factory=dict)
    system_components: List[Dict[str, Any]] = Field(default_factory=list)
    api_spec_outline: List[Dict[str, Any]] = Field(default_factory=list)
    mvp_roadmap: List[str] = Field(default_factory=list)
    status: str = "draft"
    metadata_json: Dict[str, Any] = Field(default_factory=dict)
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class ProductBlueprintListResponse(BaseModel):
    blueprints: List[ProductBlueprintResponse]
    total: int


class CreateProductBlueprintRequest(BaseModel):
    opportunity_id: Optional[int] = None
    name: str
    tagline: Optional[str] = ""
    architecture_summary: Optional[str] = ""
    tech_stack: Optional[Dict[str, Any]] = None
    mvp_roadmap: Optional[List[str]] = None


class UpdateProductBlueprintRequest(BaseModel):
    name: Optional[str] = None
    tagline: Optional[str] = None
    architecture_summary: Optional[str] = None
    tech_stack: Optional[Dict[str, Any]] = None
    system_components: Optional[List[Dict[str, Any]]] = None
    api_spec_outline: Optional[List[Dict[str, Any]]] = None
    mvp_roadmap: Optional[List[str]] = None
    status: Optional[str] = None
    metadata_json: Optional[Dict[str, Any]] = None


class AIBlueprintAssistRequest(BaseModel):
    action: str = Field(..., description="'expand_architecture' | 'generate_api' | 'generate_docker' | 'generate_test_plan' | 'custom'")
    instruction: Optional[str] = None


class AIBlueprintAssistResponse(BaseModel):
    action: str
    generated_text: str
    updated_blueprint: Optional[ProductBlueprintResponse] = None
    message: str


class ScaffoldToDiskRequest(BaseModel):
    target_path: Optional[str] = None
    overwrite: bool = True


class ScaffoldToDiskResponse(BaseModel):
    success: bool
    slug: str
    target_dir: str
    absolute_path: str
    files_created: List[str] = Field(default_factory=list)
    total_files: int
    run_command: str
    message: str




class FounderProfileResponse(BaseModel):
    id: int
    name: str
    title: str
    bio: str
    target_domains: List[str] = Field(default_factory=list)
    primary_goals: List[str] = Field(default_factory=list)
    weekly_hours: int = 20
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class UpdateFounderProfileRequest(BaseModel):
    name: Optional[str] = None
    title: Optional[str] = None
    bio: Optional[str] = None
    target_domains: Optional[List[str]] = None
    primary_goals: Optional[List[str]] = None
    weekly_hours: Optional[int] = None


class SkillAssessmentResponse(BaseModel):
    id: int
    category: str
    skill_name: str
    proficiency_level: int
    target_level: int
    notes: str = ""
    actionable_recommendations: List[str] = Field(default_factory=list)
    last_assessed_at: Optional[str] = None


class SkillAssessmentListResponse(BaseModel):
    skills: List[SkillAssessmentResponse]
    total: int


class UpdateSkillRequest(BaseModel):
    proficiency_level: Optional[int] = None
    target_level: Optional[int] = None
    notes: Optional[str] = None


# ---- Idea Vault & Global Problems ------------------------------------

class IdeaVaultItemResponse(BaseModel):
    id: int
    title: str
    problem_statement: str = ""
    proposed_solution: str = ""
    target_audience: str = ""
    monetization_hypothesis: str = ""
    status: str = "draft"
    validation_score: float = 0.0
    validation_feedback: Dict[str, Any] = Field(default_factory=dict)
    tags: List[str] = Field(default_factory=list)
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class IdeaVaultItemListResponse(BaseModel):
    ideas: List[IdeaVaultItemResponse]
    total: int
    stats: Optional[Dict[str, Any]] = None


class CreateIdeaRequest(BaseModel):
    title: str = Field(..., min_length=3, description="Idea title")
    problem_statement: Optional[str] = ""
    proposed_solution: Optional[str] = ""
    target_audience: Optional[str] = ""
    monetization_hypothesis: Optional[str] = ""
    tags: Optional[List[str]] = Field(default_factory=list)


class UpdateIdeaRequest(BaseModel):
    title: Optional[str] = None
    problem_statement: Optional[str] = None
    proposed_solution: Optional[str] = None
    target_audience: Optional[str] = None
    monetization_hypothesis: Optional[str] = None
    status: Optional[str] = None
    tags: Optional[List[str]] = None


class GlobalProblemResponse(BaseModel):
    id: int
    title: str
    description: str = ""
    category: str = "General"
    source: str = "Reddit"
    source_url: str = ""
    severity_score: float = 5.0
    frequency_score: float = 5.0
    commercial_viability: float = 5.0
    composite_pain_score: float = 50.0
    sentiment_quotes: List[str] = Field(default_factory=list)
    suggested_tech_stack: List[str] = Field(default_factory=list)
    matched_ideas_count: int = 0
    status: str = "active"
    discovered_at: Optional[str] = None


class GlobalProblemListResponse(BaseModel):
    problems: List[GlobalProblemResponse]
    total: int


class CreateProblemRequest(BaseModel):
    title: str = Field(..., min_length=5)
    description: Optional[str] = ""
    category: Optional[str] = "General"
    source: Optional[str] = "Manual"
    source_url: Optional[str] = ""
    severity_score: Optional[float] = 6.0
    frequency_score: Optional[float] = 6.0
    commercial_viability: Optional[float] = 6.0
    sentiment_quotes: Optional[List[str]] = Field(default_factory=list)


class UpdateProblemRequest(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    category: Optional[str] = None
    status: Optional[str] = None
    severity_score: Optional[float] = None
    frequency_score: Optional[float] = None
    commercial_viability: Optional[float] = None



# ============================================================================
# Content Validation Schemas (Create / Update requests with Pydantic validation)
# ============================================================================

class TechResourceCreate(BaseModel):
    resource_id: str = Field(..., min_length=1, max_length=100, description="Unique resource identifier")
    resource_type: str = Field(..., pattern=r"^(model|dataset|benchmark)$", description="Type: model, dataset, or benchmark")
    name: str = Field(..., min_length=1, max_length=200, description="Resource name")
    org: str = Field(default="", max_length=200, description="Organization / vendor")
    context: str = Field(default="", max_length=200, description="Context / token window")
    strengths: str = Field(default="", description="Key strengths")
    suitability: str = Field(default="", description="Best use / deployment suitability")
    benchmark: str = Field(default="", max_length=200, description="Benchmark scores")
    size: str = Field(default="", max_length=200, description="Dataset size")
    desc: str = Field(default="", description="Description")
    url: str = Field(default="", max_length=500, description="Documentation / weights URL")
    is_active: bool = Field(default=True)


class TechResourceUpdate(BaseModel):
    resource_type: Optional[str] = Field(None, pattern=r"^(model|dataset|benchmark)$")
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    org: Optional[str] = Field(None, max_length=200)
    context: Optional[str] = Field(None, max_length=200)
    strengths: Optional[str] = None
    suitability: Optional[str] = None
    benchmark: Optional[str] = Field(None, max_length=200)
    size: Optional[str] = Field(None, max_length=200)
    desc: Optional[str] = None
    url: Optional[str] = Field(None, max_length=500)
    is_active: Optional[bool] = None


class TrendingItemCreate(BaseModel):
    item_id: str = Field(..., min_length=1, max_length=100, description="Unique item identifier")
    item_type: str = Field(..., pattern=r"^(repo|topic)$", description="Type: repo or topic")
    name: str = Field(..., min_length=1, max_length=200, description="Item name")
    stars: str = Field(default="", max_length=50, description="Star count")
    forks: str = Field(default="", max_length=50, description="Fork count")
    growth: str = Field(default="", max_length=100, description="Growth rate")
    category: str = Field(default="", max_length=100, description="Category")
    desc: str = Field(default="", description="Description")
    count: str = Field(default="", max_length=100, description="Item count")
    url: str = Field(default="", max_length=500, description="URL")
    is_active: bool = Field(default=True)


class TrendingItemUpdate(BaseModel):
    item_type: Optional[str] = Field(None, pattern=r"^(repo|topic)$")
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    stars: Optional[str] = Field(None, max_length=50)
    forks: Optional[str] = Field(None, max_length=50)
    growth: Optional[str] = Field(None, max_length=100)
    category: Optional[str] = Field(None, max_length=100)
    desc: Optional[str] = None
    count: Optional[str] = Field(None, max_length=100)
    url: Optional[str] = Field(None, max_length=500)
    is_active: Optional[bool] = None


class DashboardMetricCreate(BaseModel):
    metric_name: str = Field(..., min_length=1, max_length=100, description="Unique metric name")
    metric_type: str = Field(..., pattern=r"^(sparkline|line|donut|kpi)$", description="Metric type")
    label: str = Field(default="", max_length=200, description="Display label")
    value: int = Field(default=0, ge=0, description="Numeric value")
    color: str = Field(default="#6366f1", max_length=20, description="Hex color")
    is_active: bool = Field(default=True)


class DashboardMetricUpdate(BaseModel):
    metric_type: Optional[str] = Field(None, pattern=r"^(sparkline|line|donut|kpi)$")
    label: Optional[str] = Field(None, max_length=200)
    value: Optional[int] = Field(None, ge=0)
    color: Optional[str] = Field(None, max_length=20)
    is_active: Optional[bool] = None


class SystemConfigCreate(BaseModel):
    config_key: str = Field(..., min_length=1, max_length=100, description="Unique config key")
    config_value: str = Field(default="", description="Config value")
    config_type: str = Field(default="string", max_length=50, description="Value type")
    description: str = Field(default="", description="Human-readable description")
    is_active: bool = Field(default=True)


class SystemConfigUpdate(BaseModel):
    config_value: Optional[str] = None
    config_type: Optional[str] = Field(None, max_length=50)
    description: Optional[str] = None
    is_active: Optional[bool] = None


class FrameworkCreate(BaseModel):
    framework_id: str = Field(..., min_length=1, max_length=100, description="Unique framework identifier")
    category: str = Field(..., min_length=1, max_length=100, description="Category")
    name: str = Field(..., min_length=1, max_length=200, description="Framework name")
    framework: str = Field(default="", max_length=200, description="Underlying framework")
    runtime: str = Field(default="", max_length=200, description="Runtime")
    maturity: str = Field(default="", max_length=100, description="Maturity level")
    maturity_color: str = Field(default="#6366f1", max_length=20, description="Hex color")
    tagline: str = Field(default="", description="Tagline")
    key_features: List[str] = Field(default_factory=list, description="Key features")
    best_for: str = Field(default="", description="Best fit use case")
    docs_url: str = Field(default="", max_length=500, description="Documentation URL")
    is_active: bool = Field(default=True)


class FrameworkUpdate(BaseModel):
    category: Optional[str] = Field(None, min_length=1, max_length=100)
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    framework: Optional[str] = Field(None, max_length=200)
    runtime: Optional[str] = Field(None, max_length=200)
    maturity: Optional[str] = Field(None, max_length=100)
    maturity_color: Optional[str] = Field(None, max_length=20)
    tagline: Optional[str] = None
    key_features: Optional[List[str]] = None
    best_for: Optional[str] = None
    docs_url: Optional[str] = Field(None, max_length=500)
    is_active: Optional[bool] = None


class AgentMemoryItem(BaseModel):
    memory_id: str
    project_id: str
    memory_type: str
    title: str
    content: str
    trust_level: str
    confidence: float
    importance: float = 0.5
    status: str = "active"
    source_run_id: Optional[str] = None
    source_step: Optional[int] = None
    source_agent_id: str = "coordinator"
    evidence_urls: List[str] = Field(default_factory=list)
    tags: List[str] = Field(default_factory=list)
    access_count: int = 0
    created_at: Optional[str] = None
    updated_at: Optional[str] = None
    last_accessed_at: Optional[str] = None
    expires_at: Optional[str] = None
    linked_doc_id: Optional[int] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)
    relevance_score: Optional[float] = None


class AgentMemoryListResponse(BaseModel):
    memories: List[AgentMemoryItem]
    total: int
    limit: int
    offset: int


class CreateAgentMemoryRequest(BaseModel):
    project_id: str = "default"
    memory_type: str = "semantic"
    title: str
    content: str
    trust_level: str = "user_approved"
    confidence: float = 1.0
    importance: float = 0.75
    evidence_urls: List[str] = Field(default_factory=list)
    tags: List[str] = Field(default_factory=list)
    linked_doc_id: Optional[int] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)


class UpdateAgentMemoryRequest(BaseModel):
    title: Optional[str] = None
    content: Optional[str] = None
    trust_level: Optional[str] = None
    confidence: Optional[float] = None
    importance: Optional[float] = None
    status: Optional[str] = None
    tags: Optional[List[str]] = None
    evidence_urls: Optional[List[str]] = None
    linked_doc_id: Optional[int] = None
    metadata: Optional[Dict[str, Any]] = None


class AgentMemoryStatsResponse(BaseModel):
    total_memories: int
    by_type: Dict[str, int]
    by_status: Dict[str, int]
    by_trust: Dict[str, int]
    user_approved_count: int
    verified_evidence_count: int
    active_count: int

__all__ = [

    "AgentRunRequest",

    "AgentRunResponse",

    "WorkflowRunRequest",

    "WorkflowRunResponse",

    "OrchestrateRunRequest",

    "OrchestrateRunResponse",

    "DeepAgentRunRequest",

    "DeepAgentRunResponse",

    "KbSearchRequest",

    "KbSearchResponse",

    "KbStatsResponse",

    "DocumentSummary",

    "DocumentsResponse",

    "EvaluationResponse",

    "FrameworkItem",

    "FrameworksResponse",

    "HealthResponse",

    "AutonomousStartResponse",

    "AutonomousStatusResponse",

    "JobResponse",

    "ProcessJobResponse",

    "DiscoveryItemResponse",

    "DiscoveriesResponse",

    "LiveSearchDiscoveriesRequest",

    "LiveSearchDiscoveriesResponse",

    "RecommendationItemResponse",

    "RecommendationsResponse",

    "CycleResponse",

    "CyclesResponse",

    "StartupOpportunityResponse",

    "StartupOpportunityListResponse",

    "UpdateOpportunityStatusRequest",

    "WeeklyBriefingResponse",

    "WeeklyBriefingListResponse",

    "ProductBlueprintResponse",

    "ProductBlueprintListResponse",

    "CreateProductBlueprintRequest",

    "UpdateProductBlueprintRequest",

    "AIBlueprintAssistRequest",

    "AIBlueprintAssistResponse",

    "ScaffoldToDiskRequest",

    "ScaffoldToDiskResponse",

    "LLMTelemetryResponse",

    "LLMBenchmarkRequest",

    "LLMBenchmarkResponse",

    "DeepRepoAnalysisRequest",

    "DeepRepoAnalysisResponse",

    "RepoExperimentResponse",

    "RepoExperimentListResponse",

    "CreateRepoExperimentRequest",

    "UpdateRepoExperimentRequest",

    "ModelArenaCompareRequest",

    "ModelArenaResultItem",

    "ModelArenaCompareResponse",

    "ModelArenaPresetPromptsResponse",

    "McpToolSchema",

    "McpServerResponse",

    "McpServerListResponse",

    "McpServerCreateRequest",

    "McpToolCallRequest",

    "McpToolCallResponse",

    "McpConnectDiscoveryRequest",

    "FounderProfileResponse",

    "UpdateFounderProfileRequest",

    "SkillAssessmentResponse",

    "SkillAssessmentListResponse",

    "UpdateSkillRequest",

    "IdeaVaultItemResponse",

    "IdeaVaultItemListResponse",

    "CreateIdeaRequest",

    "UpdateIdeaRequest",

    "GlobalProblemResponse",

    "GlobalProblemListResponse",

    "CreateProblemRequest",

    "UpdateProblemRequest",

    "TechResourceItem",

    "TechResourceListResponse",

    "TrendingItemResponse",

    "TrendingItemListResponse",

    "DashboardMetricItem",

    "DashboardMetricListResponse",

    "ProblemCategoriesResponse",

    "ProblemSourcesResponse",

    "TechResourceCreate",

    "TechResourceUpdate",

    "TrendingItemCreate",

    "TrendingItemUpdate",

    "DashboardMetricCreate",

    "DashboardMetricUpdate",

    "SystemConfigCreate",

    "SystemConfigUpdate",

    "FrameworkCreate",

    "FrameworkUpdate",

    "AgentMemoryItem",

    "AgentMemoryListResponse",

    "CreateAgentMemoryRequest",

    "UpdateAgentMemoryRequest",

    "AgentMemoryStatsResponse",

]
