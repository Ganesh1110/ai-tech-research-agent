from __future__ import annotations

from typing import Optional

from datetime import datetime, timezone

from sqlalchemy import (
    String,
    Text,
    DateTime,
    JSON,
    UniqueConstraint,
    Index,
    Integer,
    ForeignKey,
    Boolean,
    Float,
    text,
)

from sqlalchemy.orm import Mapped, mapped_column

from app.database.db import Base


class TechFramework(Base):

    """Tech framework directory entries sourced from the database (no hardcoded data)."""

    __tablename__ = "tech_frameworks"

    __table_args__ = (
        Index("idx_tech_framework_category", "category"),
        Index("idx_tech_framework_framework_id", "framework_id"),
        Index("idx_tech_framework_active", "is_active"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    framework_id: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
        unique=True,
        index=True,
    )

    category: Mapped[str] = mapped_column(String(100), nullable=False)

    name: Mapped[str] = mapped_column(String(200), nullable=False)

    framework: Mapped[str] = mapped_column(String(200), default="")

    runtime: Mapped[str] = mapped_column(String(200), default="")

    maturity: Mapped[str] = mapped_column(String(100), default="")

    maturity_color: Mapped[str] = mapped_column(String(20), default="#6366f1")

    tagline: Mapped[str] = mapped_column(Text, default="")

    key_features: Mapped[list] = mapped_column(JSON, default=list)

    best_for: Mapped[str] = mapped_column(Text, default="")

    docs_url: Mapped[str] = mapped_column(String(500), default="")

    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class TechResource(Base):

    """AI models, datasets, and benchmarks — DB-backed, no hardcoded content."""

    __tablename__ = "tech_resources"

    __table_args__ = (
        Index("idx_tech_resource_type", "resource_type"),
        Index("idx_tech_resource_active", "is_active"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    resource_id: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
        unique=True,
        index=True,
    )

    resource_type: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
    )  # model, dataset, benchmark

    name: Mapped[str] = mapped_column(String(200), nullable=False)

    org: Mapped[str] = mapped_column(String(200), default="")

    context: Mapped[str] = mapped_column(String(200), default="")

    strengths: Mapped[str] = mapped_column(Text, default="")

    suitability: Mapped[str] = mapped_column(Text, default="")

    benchmark: Mapped[str] = mapped_column(String(200), default="")

    size: Mapped[str] = mapped_column(String(200), default="")

    desc: Mapped[str] = mapped_column(Text, default="")

    url: Mapped[str] = mapped_column(String(500), default="")

    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class TrendingItem(Base):

    """Trending repositories and topics — DB-backed, no hardcoded content."""

    __tablename__ = "trending_items"

    __table_args__ = (
        Index("idx_trending_item_type", "item_type"),
        Index("idx_trending_item_active", "is_active"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    item_id: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
        unique=True,
        index=True,
    )

    item_type: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
    )  # repo, topic

    name: Mapped[str] = mapped_column(String(200), nullable=False)

    stars: Mapped[str] = mapped_column(String(50), default="")

    forks: Mapped[str] = mapped_column(String(50), default="")

    growth: Mapped[str] = mapped_column(String(100), default="")

    category: Mapped[str] = mapped_column(String(100), default="")

    desc: Mapped[str] = mapped_column(Text, default="")

    count: Mapped[str] = mapped_column(String(100), default="")

    url: Mapped[str] = mapped_column(String(500), default="")

    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class DashboardMetric(Base):

    """Dashboard KPI / chart metrics — DB-backed, no hardcoded content."""

    __tablename__ = "dashboard_metrics"

    __table_args__ = (
        Index("idx_dashboard_metric_name", "metric_name"),
        Index("idx_dashboard_metric_active", "is_active"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    metric_name: Mapped[str] = mapped_column(String(100), nullable=False)

    metric_type: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
    )  # sparkline, line, donut, kpi

    label: Mapped[str] = mapped_column(String(200), default="")

    value: Mapped[int] = mapped_column(Integer, default=0)

    color: Mapped[str] = mapped_column(String(20), default="#6366f1")

    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class SystemConfig(Base):

    """System-wide configuration key/value store — DB-backed, no hardcoded config."""

    __tablename__ = "system_config"

    __table_args__ = (
        Index("idx_system_config_key", "config_key"),
        Index("idx_system_config_active", "is_active"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    config_key: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
        unique=True,
        index=True,
    )

    config_value: Mapped[str] = mapped_column(Text, default="")

    config_type: Mapped[str] = mapped_column(String(50), default="string")

    description: Mapped[str] = mapped_column(Text, default="")

    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class ResearchItem(Base):

    __tablename__ = "research_items"

    __table_args__ = (
        UniqueConstraint(
            "url",
            name="uq_research_item_url"
        ),
        Index("idx_research_category", "category"),
        Index("idx_research_published", "published_at"),
    )

    id: Mapped[int] = mapped_column(
        primary_key=True,
        autoincrement=True
    )

    title: Mapped[str] = mapped_column(
        String(1000),
        nullable=False
    )

    url: Mapped[str] = mapped_column(
        Text,
        nullable=False
    )

    description: Mapped[str] = mapped_column(
        Text,
        default=""
    )

    source: Mapped[str] = mapped_column(
        String(100),
        nullable=False
    )

    category: Mapped[str] = mapped_column(
        String(100),
        nullable=False
    )

    published_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    discovered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc)
    )

    metadata_json: Mapped[dict] = mapped_column(
        JSON,
        default=dict
    )

    processing_status: Mapped[str] = mapped_column(
        String(50),
        default="pending",
        nullable=False,
    )

    ai_summary: Mapped[Optional[str]] = mapped_column(
        Text,
        nullable=True,
    )

    ai_category: Mapped[Optional[str]] = mapped_column(
        String(100),
        nullable=True,
    )

    relevance_score: Mapped[Optional[int]] = mapped_column(
        Integer,
        nullable=True,
    )

    technical_value_score: Mapped[Optional[int]] = mapped_column(
        Integer,
        nullable=True,
    )

    novelty_score: Mapped[Optional[int]] = mapped_column(
        Integer,
        nullable=True,
    )

    key_topics: Mapped[Optional[list]] = mapped_column(
        JSON,
        nullable=True,
    )

    technologies: Mapped[Optional[list]] = mapped_column(
        JSON,
        nullable=True,
    )

    implementation_ideas: Mapped[Optional[list]] = mapped_column(
        JSON,
        nullable=True,
    )

    limitations: Mapped[Optional[list]] = mapped_column(
        JSON,
        nullable=True,
    )

    analysis_model: Mapped[Optional[str]] = mapped_column(
        String(100),
        nullable=True,
    )

    analyzed_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    processing_error: Mapped[Optional[str]] = mapped_column(
        Text,
        nullable=True,
    )


class CollectionRun(Base):

    __tablename__ = "collection_runs"

    id: Mapped[int] = mapped_column(
        primary_key=True,
        autoincrement=True
    )

    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc)
    )

    finished_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    duration_seconds: Mapped[float | None] = mapped_column(
        nullable=True
    )

    fetched_count: Mapped[int] = mapped_column(
        Integer,
        default=0
    )

    inserted_count: Mapped[int] = mapped_column(
        Integer,
        default=0
    )

    failed_sources: Mapped[list] = mapped_column(
        JSON,
        default=list
    )

    status: Mapped[str] = mapped_column(
        String(50),
        default="running"
    )


class SourceCircuitBreaker(Base):

    """Tracks consecutive zero-yield runs and daily cooldowns for autonomous sources and collectors."""

    __tablename__ = "source_circuit_breakers"

    __table_args__ = (
        Index("idx_circuit_breaker_source", "source_key"),
        Index("idx_circuit_breaker_paused_until", "paused_until"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    source_key: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
        unique=True,
        index=True,
    )

    consecutive_zero_count: Mapped[int] = mapped_column(Integer, default=0)

    total_runs_today: Mapped[int] = mapped_column(Integer, default=0)

    total_yield_today: Mapped[int] = mapped_column(Integer, default=0)

    is_paused: Mapped[bool] = mapped_column(Boolean, default=False)

    paused_until: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    pause_reason: Mapped[str] = mapped_column(String(255), default="")

    last_run_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    last_yield_count: Mapped[int] = mapped_column(Integer, default=0)

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class DiscoveryCycle(Base):

    """Every scheduled discovery cycle execution."""

    __tablename__ = "discovery_cycles"

    __table_args__ = (
        Index("idx_discovery_cycle_started", "started_at"),
        Index("idx_discovery_cycle_status", "status"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    finished_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    duration_seconds: Mapped[float | None] = mapped_column(nullable=True)

    items_collected: Mapped[int] = mapped_column(Integer, default=0)

    items_new: Mapped[int] = mapped_column(Integer, default=0)

    items_deduped: Mapped[int] = mapped_column(Integer, default=0)

    high_potential_count: Mapped[int] = mapped_column(Integer, default=0)

    failed_collectors: Mapped[list] = mapped_column(JSON, default=list)

    status: Mapped[str] = mapped_column(String(50), default="running")


class DiscoveredItem(Base):

    """A discovered repository, skill, model, paper, or tool."""

    __tablename__ = "discovered_items"

    __table_args__ = (
        UniqueConstraint(
            "external_id",
            "source",
            name="uq_discovered_item_external_source",
        ),
        Index("idx_discovered_item_category", "category"),
        Index("idx_discovered_item_source", "source"),
        Index("idx_discovered_item_score", "overall_score"),
        Index("idx_discovered_item_first_seen", "first_seen_at"),
        Index("idx_discovered_item_last_checked", "last_checked_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    external_id: Mapped[str] = mapped_column(String(500), nullable=False)

    source: Mapped[str] = mapped_column(String(100), nullable=False)

    title: Mapped[str] = mapped_column(String(1000), nullable=False)

    description: Mapped[str] = mapped_column(Text, default="")

    url: Mapped[str] = mapped_column(Text, nullable=False)

    category: Mapped[str] = mapped_column(String(100), nullable=False)

    first_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    last_checked_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    last_changed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    metadata_json: Mapped[dict] = mapped_column(JSON, default=dict)

    overall_score: Mapped[float | None] = mapped_column(nullable=True)

    recommendation_level: Mapped[str | None] = mapped_column(
        String(50), nullable=True
    )

    feedback_vote: Mapped[int | None] = mapped_column(Integer, nullable=True)

    feedback_updated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class DeletedDiscovery(Base):
    """Tombstone record for user-deleted discoveries so scanners do not re-add them."""

    __tablename__ = "deleted_discoveries"

    __table_args__ = (
        UniqueConstraint(
            "external_id",
            "source",
            name="uq_deleted_discovery_external_source",
        ),
        Index("idx_deleted_discovery_deleted_at", "deleted_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    external_id: Mapped[str] = mapped_column(String(500), nullable=False)

    source: Mapped[str] = mapped_column(String(100), nullable=False)

    deleted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )


class DiscoveryScore(Base):

    """Ranking factor scores for a discovered item."""

    __tablename__ = "discovery_scores"

    __table_args__ = (
        Index("idx_discovery_score_item", "discovered_item_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    discovered_item_id: Mapped[int] = mapped_column(
        ForeignKey("discovered_items.id", ondelete="CASCADE"),
        nullable=False,
    )

    relevance_score: Mapped[float] = mapped_column(default=0.0)

    novelty_score: Mapped[float] = mapped_column(default=0.0)

    technical_usefulness_score: Mapped[float] = mapped_column(default=0.0)

    maturity_score: Mapped[float] = mapped_column(default=0.0)

    application_value_score: Mapped[float] = mapped_column(default=0.0)

    overall_score: Mapped[float] = mapped_column(default=0.0)

    scored_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    model_used: Mapped[str | None] = mapped_column(String(100), nullable=True)


class Recommendation(Base):

    """AI-generated recommendation for a discovered item."""

    __tablename__ = "recommendations"

    __table_args__ = (
        Index("idx_recommendation_item", "discovered_item_id"),
        Index("idx_recommendation_level", "recommendation_level"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    discovered_item_id: Mapped[int] = mapped_column(
        ForeignKey("discovered_items.id", ondelete="CASCADE"),
        nullable=False,
    )

    recommendation_level: Mapped[str] = mapped_column(String(50), nullable=False)

    reason: Mapped[str] = mapped_column(Text, default="")

    suggested_action: Mapped[str] = mapped_column(Text, default="")

    confidence: Mapped[float] = mapped_column(default=0.0)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )


class AgentJob(Base):

    """Queued and executing research tasks."""

    __tablename__ = "agent_jobs"

    __table_args__ = (
        Index("idx_agent_job_status", "status"),
        Index("idx_agent_job_created", "created_at"),
        Index("idx_agent_job_worker", "worker_type"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    job_type: Mapped[str] = mapped_column(String(100), nullable=False)

    worker_type: Mapped[str] = mapped_column(String(100), nullable=False)

    payload: Mapped[dict] = mapped_column(JSON, default=dict)

    status: Mapped[str] = mapped_column(
        String(50), default="pending"
    )  # pending, running, completed, failed

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    finished_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    result: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    error: Mapped[str | None] = mapped_column(Text, nullable=True)

    retry_count: Mapped[int] = mapped_column(Integer, default=0)

    max_retries: Mapped[int] = mapped_column(Integer, default=3)

    claimed_by: Mapped[str | None] = mapped_column(String(100), nullable=True, index=True)

    lease_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, index=True
    )

    heartbeat_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    next_attempt_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, index=True
    )


class BrainstormSession(Base):

    """Persistent brainstorming conversation session."""

    __tablename__ = "brainstorm_sessions"

    __table_args__ = (
        Index("idx_brainstorm_session_updated", "updated_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    title: Mapped[str] = mapped_column(String(500), nullable=False)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )


class BrainstormMessage(Base):

    """User and agent messages in a brainstorming session."""

    __tablename__ = "brainstorm_messages"

    __table_args__ = (
        Index("idx_brainstorm_message_session", "session_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    session_id: Mapped[int] = mapped_column(
        ForeignKey("brainstorm_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )

    role: Mapped[str] = mapped_column(String(50), nullable=False)  # user, agent

    content: Mapped[str] = mapped_column(Text, nullable=False)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )


class FeasibilityReport(Base):

    """Technical feasibility assessment for a brainstormed idea."""

    __tablename__ = "feasibility_reports"

    __table_args__ = (
        Index("idx_feasibility_session", "session_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    session_id: Mapped[int] = mapped_column(
        ForeignKey("brainstorm_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )

    technically_feasible: Mapped[bool] = mapped_column(default=False)

    architecture_compatibility: Mapped[str | None] = mapped_column(
        String(500), nullable=True
    )

    integration_notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    security_implications: Mapped[str | None] = mapped_column(
        Text, nullable=True
    )

    performance_overhead: Mapped[str | None] = mapped_column(
        Text, nullable=True
    )

    recommended_action: Mapped[str | None] = mapped_column(
        String(200), nullable=True
    )

    confidence: Mapped[float] = mapped_column(default=0.0)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )


class SourceCheck(Base):

    """Verification and freshness history for external sources."""

    __tablename__ = "source_checks"

    __table_args__ = (
        Index("idx_source_check_source", "source"),
        Index("idx_source_check_checked_at", "checked_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    source: Mapped[str] = mapped_column(String(200), nullable=False)

    checked_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    items_found: Mapped[int] = mapped_column(Integer, default=0)

    items_new: Mapped[int] = mapped_column(Integer, default=0)

    status: Mapped[str] = mapped_column(String(50), default="ok")

    error: Mapped[str | None] = mapped_column(Text, nullable=True)


class StartupOpportunity(Base):

    """Identified startup and business opportunities derived from technology research."""

    __tablename__ = "startup_opportunities"

    __table_args__ = (
        Index("idx_startup_opp_status", "status"),
        Index("idx_startup_opp_score", "overall_score"),
        Index("idx_startup_opp_created", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    research_item_id: Mapped[int | None] = mapped_column(
        ForeignKey("research_items.id"),
        nullable=True,
    )

    title: Mapped[str] = mapped_column(String(500), nullable=False)

    tagline: Mapped[str] = mapped_column(String(500), default="")

    problem_statement: Mapped[str] = mapped_column(Text, nullable=False)

    proposed_solution: Mapped[str] = mapped_column(Text, nullable=False)

    target_audience: Mapped[str] = mapped_column(String(500), default="")

    business_model: Mapped[str] = mapped_column(String(255), default="B2B SaaS")

    technical_feasibility: Mapped[int] = mapped_column(Integer, default=75)

    market_opportunity: Mapped[int] = mapped_column(Integer, default=75)

    cost_feasibility: Mapped[int] = mapped_column(Integer, default=80)

    differentiation: Mapped[int] = mapped_column(Integer, default=70)

    overall_score: Mapped[int] = mapped_column(Integer, default=75)

    technologies: Mapped[list] = mapped_column(JSON, default=list)

    competitors: Mapped[list] = mapped_column(JSON, default=list)

    mvp_features: Mapped[list] = mapped_column(JSON, default=list)

    status: Mapped[str] = mapped_column(
        String(50),
        default="discovered",
        nullable=False,
    )

    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    feedback_vote: Mapped[int | None] = mapped_column(Integer, nullable=True)

    feedback_updated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    metadata_json: Mapped[dict] = mapped_column(JSON, default=dict)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class WeeklyBriefing(Base):

    """Weekly synthesis: 3 Tech, 3 Opportunities, 1 MVP Blueprint, 1 Skill focus."""

    __tablename__ = "weekly_briefings"

    __table_args__ = (
        Index("idx_weekly_briefing_week", "week_identifier"),
        Index("uq_weekly_briefing_week", "week_identifier", unique=True),
        Index("idx_weekly_briefing_created", "generated_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    week_identifier: Mapped[str] = mapped_column(String(50), nullable=False)

    title: Mapped[str] = mapped_column(String(500), nullable=False)

    summary: Mapped[str] = mapped_column(Text, nullable=False)

    top_technologies: Mapped[list] = mapped_column(JSON, default=list)

    top_opportunities: Mapped[list] = mapped_column(JSON, default=list)

    recommended_mvp: Mapped[dict] = mapped_column(JSON, default=dict)

    skill_focus: Mapped[dict] = mapped_column(JSON, default=dict)

    generated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    is_read: Mapped[bool] = mapped_column(Boolean, default=False)

    metadata_json: Mapped[dict] = mapped_column(JSON, default=dict)


class ProductBlueprint(Base):

    """Executable MVP blueprints generated for startup opportunities."""

    __tablename__ = "product_blueprints"

    __table_args__ = (
        Index("idx_blueprint_status", "status"),
        Index("idx_blueprint_created", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    opportunity_id: Mapped[int | None] = mapped_column(
        ForeignKey("startup_opportunities.id"),
        nullable=True,
    )

    name: Mapped[str] = mapped_column(String(500), nullable=False)

    tagline: Mapped[str] = mapped_column(String(500), default="")

    architecture_summary: Mapped[str] = mapped_column(Text, default="")

    tech_stack: Mapped[dict] = mapped_column(JSON, default=dict)

    system_components: Mapped[list] = mapped_column(JSON, default=list)

    api_spec_outline: Mapped[list] = mapped_column(JSON, default=list)

    mvp_roadmap: Mapped[list] = mapped_column(JSON, default=list)

    status: Mapped[str] = mapped_column(String(50), default="draft")

    metadata_json: Mapped[dict] = mapped_column(JSON, default=dict)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class FounderProfile(Base):

    """Personal founder settings, core preferences, and focus domains."""

    __tablename__ = "founder_profiles"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    name: Mapped[str] = mapped_column(String(100), default="Founder")

    title: Mapped[str] = mapped_column(String(200), default="AI Engineer & Founder")

    bio: Mapped[str] = mapped_column(Text, default="")

    target_domains: Mapped[list] = mapped_column(JSON, default=list)

    primary_goals: Mapped[list] = mapped_column(JSON, default=list)

    weekly_hours: Mapped[int] = mapped_column(Integer, default=20)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class SkillAssessment(Base):

    """Founder personal skill matrix and learning paths."""

    __tablename__ = "skill_assessments"

    __table_args__ = (
        Index("idx_skill_category", "category"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    category: Mapped[str] = mapped_column(String(100), nullable=False)

    skill_name: Mapped[str] = mapped_column(String(200), nullable=False)

    proficiency_level: Mapped[int] = mapped_column(Integer, default=50)

    target_level: Mapped[int] = mapped_column(Integer, default=85)

    notes: Mapped[str] = mapped_column(Text, default="")

    actionable_recommendations: Mapped[list] = mapped_column(JSON, default=list)

    last_assessed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )


class IdeaVaultItem(Base):
    """Founder Idea Bank storing ideas with systematic validation scoring."""

    __tablename__ = "idea_vault_items"

    __table_args__ = (
        Index("idx_idea_status", "status"),
        Index("idx_idea_created", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    title: Mapped[str] = mapped_column(String(500), nullable=False)

    problem_statement: Mapped[str] = mapped_column(Text, default="")

    proposed_solution: Mapped[str] = mapped_column(Text, default="")

    target_audience: Mapped[str] = mapped_column(String(300), default="")

    monetization_hypothesis: Mapped[str] = mapped_column(Text, default="")

    status: Mapped[str] = mapped_column(String(50), default="draft")  # draft, validating, validated, pivoted, shelved, promoted

    validation_score: Mapped[float] = mapped_column(Float, default=0.0)

    validation_feedback: Mapped[dict] = mapped_column(JSON, default=dict)

    tags: Mapped[list] = mapped_column(JSON, default=list)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class MvpMilestone(Base):
    """Milestone for the MVP execution plan of a validated founder idea."""

    __tablename__ = "mvp_milestones"

    __table_args__ = (
        Index("idx_mvp_milestone_idea", "idea_id"),
        Index("idx_mvp_milestone_status", "status"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    idea_id: Mapped[int] = mapped_column(
        ForeignKey("idea_vault_items.id", ondelete="CASCADE"), nullable=False
    )

    title: Mapped[str] = mapped_column(String(300), nullable=False)

    description: Mapped[str] = mapped_column(Text, default="")

    status: Mapped[str] = mapped_column(String(30), default="planned", nullable=False)

    position: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    due_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class MvpTask(Base):
    """Trackable task belonging to an MVP milestone."""

    __tablename__ = "mvp_tasks"

    __table_args__ = (
        Index("idx_mvp_task_milestone", "milestone_id"),
        Index("idx_mvp_task_status", "status"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    milestone_id: Mapped[int] = mapped_column(
        ForeignKey("mvp_milestones.id", ondelete="CASCADE"), nullable=False
    )

    title: Mapped[str] = mapped_column(String(300), nullable=False)

    description: Mapped[str] = mapped_column(Text, default="")

    status: Mapped[str] = mapped_column(String(30), default="todo", nullable=False)

    priority: Mapped[str] = mapped_column(String(20), default="medium", nullable=False)

    due_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class GlobalProblem(Base):
    """Real-world user/consumer complaints and unmet needs discovered globally."""

    __tablename__ = "global_problems"

    __table_args__ = (
        Index("idx_problem_category", "category"),
        Index("idx_problem_status", "status"),
        Index("idx_problem_composite_score", "composite_pain_score"),
        Index("idx_problem_source_url", "source_url"),
        Index(
            "uq_global_problem_source_url_nonempty",
            "source_url",
            unique=True,
            sqlite_where=text("source_url IS NOT NULL AND source_url <> ''"),
            postgresql_where=text("source_url IS NOT NULL AND source_url <> ''"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    title: Mapped[str] = mapped_column(String(500), nullable=False)

    description: Mapped[str] = mapped_column(Text, default="")

    category: Mapped[str] = mapped_column(String(100), default="General")

    source: Mapped[str] = mapped_column(String(100), default="Reddit")

    source_url: Mapped[str] = mapped_column(String(1000), default="")

    severity_score: Mapped[float] = mapped_column(Float, default=5.0)

    frequency_score: Mapped[float] = mapped_column(Float, default=5.0)

    commercial_viability: Mapped[float] = mapped_column(Float, default=5.0)

    composite_pain_score: Mapped[float] = mapped_column(Float, default=50.0)

    sentiment_quotes: Mapped[list] = mapped_column(JSON, default=list)

    suggested_tech_stack: Mapped[list] = mapped_column(JSON, default=list)

    matched_ideas_count: Mapped[int] = mapped_column(Integer, default=0)

    status: Mapped[str] = mapped_column(String(50), default="active")

    discovered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )


class DeepAgentRun(Base):

    """Persisted Deep Agent execution run, plan, sub-agents, and workspace artifacts."""

    __tablename__ = "deep_agent_runs"

    run_id: Mapped[str] = mapped_column(String(64), primary_key=True)

    objective: Mapped[str] = mapped_column(Text, nullable=False)

    status: Mapped[str] = mapped_column(String(50), default="completed")

    total_steps: Mapped[int] = mapped_column(Integer, default=0)

    final_answer: Mapped[str | None] = mapped_column(Text, nullable=True)

    plan_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    sub_agents_json: Mapped[list] = mapped_column(JSON, default=list)

    sources_json: Mapped[list] = mapped_column(JSON, default=list)

    workspace_artifacts_json: Mapped[list] = mapped_column(JSON, default=list)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    completed_at: Mapped[str | None] = mapped_column(String(64), nullable=True)


class DeepAgentTodo(Base):

    """Persisted todo item belonging to a DeepAgentRun."""

    __tablename__ = "deep_agent_todos"

    __table_args__ = (
        Index("idx_deep_agent_todos_run_id", "run_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    run_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("deep_agent_runs.run_id", ondelete="CASCADE"),
        nullable=False,
    )

    todo_id: Mapped[str] = mapped_column(String(64), nullable=False)

    title: Mapped[str] = mapped_column(String(500), nullable=False)

    description: Mapped[str] = mapped_column(Text, default="")

    status: Mapped[str] = mapped_column(String(32), default="pending")

    priority: Mapped[int] = mapped_column(Integer, default=1)

    assigned_agent_id: Mapped[str | None] = mapped_column(String(64), nullable=True)

    dependencies_json: Mapped[list] = mapped_column(JSON, default=list)

    claimed_by: Mapped[str | None] = mapped_column(String(64), nullable=True)

    lease_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    attempt_count: Mapped[int] = mapped_column(Integer, default=0)

    max_attempts: Mapped[int] = mapped_column(Integer, default=2)

    fencing_token: Mapped[int] = mapped_column(Integer, default=0)

    notes: Mapped[str] = mapped_column(Text, default="")

    updated_at: Mapped[str | None] = mapped_column(String(64), nullable=True)


class DeepAgentApproval(Base):

    """Persisted human-in-the-loop approval request bound to an exact tool + arguments hash."""

    __tablename__ = "deep_agent_approvals"

    __table_args__ = (
        Index("idx_deep_agent_approvals_run_id", "run_id"),
        Index("idx_deep_agent_approvals_status", "status"),
    )

    approval_id: Mapped[str] = mapped_column(String(64), primary_key=True)

    run_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("deep_agent_runs.run_id", ondelete="CASCADE"),
        nullable=False,
    )

    tool_name: Mapped[str] = mapped_column(String(64), nullable=False)

    arguments_json: Mapped[dict] = mapped_column(JSON, default=dict)

    arguments_hash: Mapped[str] = mapped_column(String(64), nullable=False)

    reason: Mapped[str] = mapped_column(Text, default="")

    status: Mapped[str] = mapped_column(String(32), default="awaiting_approval")

    requested_by: Mapped[str] = mapped_column(String(64), default="deep_agent")

    decided_by: Mapped[str | None] = mapped_column(String(128), nullable=True)

    decision_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )

    decided_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    executed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    execution_attempts: Mapped[int] = mapped_column(Integer, default=0)

    execution_started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    execution_heartbeat_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    worker_id: Mapped[str | None] = mapped_column(String(64), nullable=True)

    recovery_metadata_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    reconciled_by: Mapped[str | None] = mapped_column(String(128), nullable=True)

    reconciled_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    reconciliation_note: Mapped[str | None] = mapped_column(Text, nullable=True)


class DeepAgentUsageEvent(Base):

    """Persisted per-LLM-call token, latency, and cost record for Deep Agent runs."""

    __tablename__ = "deep_agent_usage_events"

    __table_args__ = (
        Index("idx_deep_agent_usage_run_id", "run_id"),
        Index("idx_deep_agent_usage_agent_id", "agent_id"),
        Index("uq_deep_agent_usage_event_id", "event_id", unique=True),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    event_id: Mapped[str | None] = mapped_column(String(128), nullable=True, unique=True)

    run_id: Mapped[str] = mapped_column(String(64), nullable=False)

    task_id: Mapped[str | None] = mapped_column(String(64), nullable=True)

    step_number: Mapped[int] = mapped_column(Integer, default=0)

    agent_id: Mapped[str] = mapped_column(String(64), default="coordinator")

    provider: Mapped[str] = mapped_column(String(32), default="hosted")

    model: Mapped[str] = mapped_column(String(128), default="")

    operation: Mapped[str] = mapped_column(String(64), default="coordinator_step")

    input_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)

    output_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)

    total_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)

    usage_source: Mapped[str] = mapped_column(String(32), default="provider_reported")

    is_estimated: Mapped[bool] = mapped_column(Boolean, default=False)

    actual_cost_usd: Mapped[float | None] = mapped_column(Float, nullable=True)

    actual_billed_cost_usd: Mapped[float | None] = mapped_column(Float, nullable=True)

    estimated_cost_usd: Mapped[float | None] = mapped_column(Float, nullable=True)

    local_estimated_cost_usd: Mapped[float] = mapped_column(Float, default=0.0)

    raw_usage_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    latency_ms: Mapped[float] = mapped_column(Float, default=0.0)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )


class DeepAgentRunBudget(Base):

    """Row-level lockable per-run budget state for cross-process atomic reservations."""

    __tablename__ = "deep_agent_run_budgets"

    run_id: Mapped[str] = mapped_column(String(64), primary_key=True)

    max_tokens: Mapped[int] = mapped_column(Integer, default=0)

    max_cost_usd: Mapped[float] = mapped_column(Float, default=0.0)

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class DeepAgentBudgetReservation(Base):

    """Database-backed atomic budget reservation with lease expiration & reconciliation."""

    __tablename__ = "deep_agent_budget_reservations"

    __table_args__ = (
        Index("idx_deep_budget_res_run_status", "run_id", "status"),
    )

    reservation_id: Mapped[str] = mapped_column(String(64), primary_key=True)

    run_id: Mapped[str] = mapped_column(String(64), nullable=False)

    worker_id: Mapped[str] = mapped_column(String(64), default="default")

    reserved_tokens: Mapped[int] = mapped_column(Integer, default=0)

    reserved_cost_usd: Mapped[float] = mapped_column(Float, default=0.0)

    actual_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)

    actual_cost_usd: Mapped[float | None] = mapped_column(Float, nullable=True)

    status: Mapped[str] = mapped_column(String(24), default="active")

    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class DeepProjectMemory(Base):

    """Long-term project-scoped memory (episodic, semantic, procedural) for Deep Agent."""

    __tablename__ = "deep_project_memories"

    __table_args__ = (
        Index("idx_deep_mem_project_type", "project_id", "memory_type"),
        Index("idx_deep_mem_hash", "project_id", "content_hash"),
    )

    memory_id: Mapped[str] = mapped_column(String(64), primary_key=True)

    project_id: Mapped[str] = mapped_column(String(128), nullable=False, default="default")

    memory_type: Mapped[str] = mapped_column(String(32), nullable=False)

    title: Mapped[str] = mapped_column(String(500), nullable=False)

    content: Mapped[str] = mapped_column(Text, nullable=False)

    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)

    embedding_json: Mapped[list | None] = mapped_column(JSON, nullable=True)

    trust_level: Mapped[str] = mapped_column(String(32), default="agent_assumption")

    confidence: Mapped[float] = mapped_column(Float, default=0.7)

    source_run_id: Mapped[str | None] = mapped_column(String(64), nullable=True)

    source_step: Mapped[int | None] = mapped_column(Integer, nullable=True)

    source_agent_id: Mapped[str] = mapped_column(String(64), default="coordinator")

    evidence_urls_json: Mapped[list] = mapped_column(JSON, default=list)

    tags_json: Mapped[list] = mapped_column(JSON, default=list)

    importance: Mapped[float] = mapped_column(Float, default=0.5)

    status: Mapped[str] = mapped_column(String(32), default="active")

    last_accessed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    linked_doc_id: Mapped[int | None] = mapped_column(Integer, nullable=True)

    metadata_json: Mapped[dict] = mapped_column(JSON, default=dict)

    access_count: Mapped[int] = mapped_column(Integer, default=0)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )


class DeepAgentEvaluation(Base):

    """Persisted independent evaluation record for a Deep Agent run."""

    __tablename__ = "deep_agent_evaluations"

    __table_args__ = (
        Index("idx_deep_agent_eval_run_id", "run_id"),
    )

    evaluation_id: Mapped[str] = mapped_column(String(64), primary_key=True)

    run_id: Mapped[str] = mapped_column(String(64), nullable=False)

    objective: Mapped[str] = mapped_column(Text, nullable=False)

    decision: Mapped[str] = mapped_column(String(32), nullable=False)

    passed: Mapped[bool] = mapped_column(Boolean, default=False)

    overall_score: Mapped[float] = mapped_column(Float, default=0.0)

    scores_json: Mapped[dict] = mapped_column(JSON, default=dict)

    criteria_json: Mapped[list] = mapped_column(JSON, default=list)

    issues_json: Mapped[list] = mapped_column(JSON, default=list)

    feedback: Mapped[str] = mapped_column(Text, default="")

    revision_round: Mapped[int] = mapped_column(Integer, default=0)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )


class DeepAgentBenchmarkRun(Base):

    """Persisted benchmark and regression suite run for Deep Agent."""

    __tablename__ = "deep_agent_benchmark_runs"

    __table_args__ = (
        Index("idx_deep_bench_version_baseline", "dataset_version", "is_baseline"),
    )

    benchmark_run_id: Mapped[str] = mapped_column(String(64), primary_key=True)

    dataset_version: Mapped[str] = mapped_column(String(32), default="1.0.0")

    model: Mapped[str] = mapped_column(String(128), default="")

    provider: Mapped[str] = mapped_column(String(32), default="hosted")

    prompt_version: Mapped[str] = mapped_column(String(64), default="system_prompt.txt")

    is_baseline: Mapped[bool] = mapped_column(Boolean, default=False)

    total_cases: Mapped[int] = mapped_column(Integer, default=0)

    passed_cases: Mapped[int] = mapped_column(Integer, default=0)

    success_rate: Mapped[float] = mapped_column(Float, default=0.0)

    avg_eval_score: Mapped[float] = mapped_column(Float, default=0.0)

    avg_latency_ms: Mapped[float] = mapped_column(Float, default=0.0)

    p95_latency_ms: Mapped[float] = mapped_column(Float, default=0.0)

    total_tokens: Mapped[int] = mapped_column(Integer, default=0)

    total_cost_usd: Mapped[float] = mapped_column(Float, default=0.0)

    results_json: Mapped[list] = mapped_column(JSON, default=list)

    regression_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )


class RepoExperiment(Base):
    """Odysseus-inspired 'Try This Repo' Actionable Experiment Tracker."""

    __tablename__ = "repo_experiments"

    __table_args__ = (
        Index("idx_repo_experiment_stage", "stage"),
        Index("idx_repo_experiment_created", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    discovery_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    repo_name: Mapped[str] = mapped_column(String(255), nullable=False)
    repo_url: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    primary_language: Mapped[str] = mapped_column(String(100), default="Python")
    stage: Mapped[str] = mapped_column(String(50), default="backlog")  # backlog, cloned, benchmarking, adopted, archived
    checklist: Mapped[dict] = mapped_column(JSON, default=dict)
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


__all__ = [

    "TechFramework",

    "TechResource",

    "SystemConfig",

    "TrendingItem",

    "DashboardMetric",

    "ResearchItem",

    "CollectionRun",

    "DiscoveryCycle",

    "DiscoveredItem",

    "DeletedDiscovery",

    "DiscoveryScore",

    "Recommendation",

    "AgentJob",

    "BrainstormSession",

    "BrainstormMessage",

    "FeasibilityReport",

    "SourceCheck",

    "StartupOpportunity",

    "WeeklyBriefing",

    "ProductBlueprint",

    "FounderProfile",

    "SkillAssessment",

    "IdeaVaultItem",

    "GlobalProblem",

    "DeepAgentRun",

    "DeepAgentTodo",

    "DeepAgentApproval",

    "DeepAgentUsageEvent",

    "DeepAgentRunBudget",

    "DeepAgentBudgetReservation",

    "DeepProjectMemory",

    "DeepAgentEvaluation",

    "DeepAgentBenchmarkRun",

    "RepoExperiment",

]
