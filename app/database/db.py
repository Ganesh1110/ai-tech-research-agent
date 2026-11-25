from __future__ import annotations

from sqlalchemy import (
    create_engine,
    event,
    inspect,
    text,
)
from sqlalchemy.orm import sessionmaker, DeclarativeBase

from app.config import settings


_engine_kwargs = {
    "pool_pre_ping": True,
    "pool_size": 5,
    "max_overflow": 10,
}
if settings.DATABASE_URL.startswith("sqlite"):
    _engine_kwargs["connect_args"] = {"check_same_thread": False, "timeout": 15}

engine = create_engine(
    settings.DATABASE_URL,
    **_engine_kwargs,
)


@event.listens_for(engine, "connect")
def _configure_sqlite_connection(dbapi_connection, _connection_record):
    if engine.dialect.name == "sqlite":
        cursor = dbapi_connection.cursor()
        try:
            cursor.execute("PRAGMA busy_timeout = 5000")
            mode_row = cursor.execute("PRAGMA journal_mode").fetchone()
            if not mode_row or str(mode_row[0]).lower() != "wal":
                cursor.execute("PRAGMA journal_mode = WAL")
        except Exception:
            pass
        finally:
            cursor.close()


SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    expire_on_commit=False
)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()

    try:

        yield db

    finally:

        db.close()


def _column_exists(connection, table_name: str, column_name: str) -> bool:

    dialect = connection.dialect.name

    if dialect == "sqlite":

        result = connection.execute(
            text(f"PRAGMA table_info({table_name})")
        )

        return any(
            row[1] == column_name for row in result.fetchall()
        )

    result = connection.execute(
        text(
            "SELECT 1 FROM information_schema.columns "
            "WHERE table_name = :table AND column_name = :column"
        ),
        {"table": table_name, "column": column_name},
    )

    return result.fetchone() is not None


def _ensure_founder_database_invariants():
    """Deduplicate legacy rows, then install database-enforced unique indexes."""
    from app.database.url_normalization import canonicalize_source_url

    with engine.begin() as connection:
        tables = set(inspect(connection).get_table_names())

        if "weekly_briefings" in tables:
            rows = connection.execute(
                text(
                    "SELECT id, week_identifier FROM weekly_briefings "
                    "ORDER BY generated_at DESC, id DESC"
                )
            ).all()
            kept_weeks = set()
            for row in rows:
                if row.week_identifier in kept_weeks:
                    connection.execute(
                        text("DELETE FROM weekly_briefings WHERE id = :id"),
                        {"id": row.id},
                    )
                else:
                    kept_weeks.add(row.week_identifier)

            connection.execute(
                text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS uq_weekly_briefing_week "
                    "ON weekly_briefings (week_identifier)"
                )
            )

        if "global_problems" in tables:
            rows = connection.execute(
                text(
                    "SELECT id, source_url FROM global_problems "
                    "ORDER BY composite_pain_score DESC, discovered_at DESC, id DESC"
                )
            ).all()
            canonical_rows = {}
            for row in rows:
                canonical_url = canonicalize_source_url(row.source_url)
                if not canonical_url:
                    if row.source_url is None:
                        connection.execute(
                            text("UPDATE global_problems SET source_url = '' WHERE id = :id"),
                            {"id": row.id},
                        )
                    continue
                canonical_rows.setdefault(canonical_url, []).append(row)

            # Delete duplicates before rewriting canonical URLs, so an index
            # left by a prior startup cannot reject the normalization update.
            winners = []
            for canonical_url, matching_rows in canonical_rows.items():
                winners.append((canonical_url, matching_rows[0]))
                for duplicate in matching_rows[1:]:
                    connection.execute(
                        text("DELETE FROM global_problems WHERE id = :id"),
                        {"id": duplicate.id},
                    )

            for canonical_url, winner in winners:
                if winner.source_url != canonical_url:
                    connection.execute(
                        text("UPDATE global_problems SET source_url = :url WHERE id = :id"),
                        {"url": canonical_url, "id": winner.id},
                    )

            connection.execute(
                text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS "
                    "uq_global_problem_source_url_nonempty "
                    "ON global_problems (source_url) "
                    "WHERE source_url IS NOT NULL AND source_url <> ''"
                )
            )


def migrate_database():

    from app.database.models import ResearchItem

    # Import knowledge_base models so they are registered on Base

    from app.knowledge_base.models import (  # noqa: F401

        ResearchDocument,

        DocumentChunk,

        KnowledgeGraphEntity,

        KnowledgeGraphRelationship,

    )

    # Import autonomous models so they are registered on Base

    from app.database.models import (  # noqa: F401

        TechFramework,

        TechResource,

        SystemConfig,

        TrendingItem,

        DashboardMetric,

        DiscoveryCycle,

        DiscoveredItem,

        DeletedDiscovery,

        DiscoveryScore,

        Recommendation,

        AgentJob,

        BrainstormSession,

        BrainstormMessage,

        FeasibilityReport,

        SourceCheck,

        StartupOpportunity,

        WeeklyBriefing,

        ProductBlueprint,

        FounderProfile,

        SkillAssessment,

        IdeaVaultItem,

        MvpMilestone,

        MvpTask,

        GlobalProblem,

        DeepAgentRun,

        DeepAgentTodo,

        DeepAgentApproval,

        DeepAgentUsageEvent,

        DeepAgentRunBudget,

        DeepAgentBudgetReservation,

        DeepProjectMemory,

        DeepAgentEvaluation,

        DeepAgentBenchmarkRun,

        RepoExperiment,

    )

    Base.metadata.create_all(bind=engine)
    apply_schema_migrations(engine)

    _ensure_founder_database_invariants()

    feedback_columns = (
        ("discovered_items", "feedback_vote", "INTEGER"),
        ("discovered_items", "feedback_updated_at", "TIMESTAMP"),
        ("startup_opportunities", "feedback_vote", "INTEGER"),
        ("startup_opportunities", "feedback_updated_at", "TIMESTAMP"),
        ("agent_jobs", "claimed_by", "VARCHAR(100)"),
        ("agent_jobs", "lease_expires_at", "TIMESTAMP"),
        ("agent_jobs", "heartbeat_at", "TIMESTAMP"),
        ("agent_jobs", "next_attempt_at", "TIMESTAMP"),
    )

    with engine.begin() as connection:
        for table_name, column_name, column_type in feedback_columns:
            if not _column_exists(connection, table_name, column_name):
                connection.execute(
                    text(
                        f"ALTER TABLE {table_name} "
                        f"ADD COLUMN {column_name} {column_type}"
                    )
                )

    # Seed all catalog content from JSON seed files (idempotent — skips if present)

    from app.database.db import SessionLocal as _SessionLocal

    with _SessionLocal() as _seed_db:

        from app.services.content_service import (  # noqa: F401

            seed_dashboard_metrics,

            seed_kg_graph,

            seed_system_config,

            seed_tech_resources,

            seed_trending_items,

        )

        seed_tech_resources(_seed_db)

        seed_trending_items(_seed_db)

        seed_dashboard_metrics(_seed_db)

        seed_kg_graph(_seed_db)

        seed_system_config(_seed_db)

    new_columns = [
        ("processing_status", "VARCHAR(50) DEFAULT 'pending'"),
        ("ai_summary", "TEXT"),
        ("ai_category", "VARCHAR(100)"),
        ("relevance_score", "INTEGER"),
        ("technical_value_score", "INTEGER"),
        ("novelty_score", "INTEGER"),
        ("key_topics", "JSON"),
        ("technologies", "JSON"),
        ("implementation_ideas", "JSON"),
        ("limitations", "JSON"),
        ("analysis_model", "VARCHAR(100)"),
        ("analyzed_at", "TIMESTAMP"),
        ("processing_error", "TEXT"),
    ]

    with engine.connect() as connection:

        for column_name, column_type in new_columns:

            if not _column_exists(connection, "research_items", column_name):

                connection.execute(
                    text(
                        f"ALTER TABLE research_items "
                        f"ADD COLUMN {column_name} {column_type}"
                    )
                )

        connection.commit()


def apply_schema_migrations(target_engine=None) -> list[str]:
    """Idempotent, transactional, versioned schema migrations for existing databases."""
    eng = target_engine or engine
    applied: list[str] = []

    with eng.begin() as connection:
        connection.execute(
            text(
                "CREATE TABLE IF NOT EXISTS schema_migrations ("
                "version VARCHAR(64) PRIMARY KEY, "
                "description VARCHAR(255) NOT NULL, "
                "applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)"
            )
        )

        migrations = [
            (
                "v1_deep_agent_todo_scheduler_columns",
                "Add DAG dependency and lease/retry columns to deep_agent_todos",
                (
                    ("deep_agent_todos", "dependencies_json", "JSON DEFAULT '[]'"),
                    ("deep_agent_todos", "claimed_by", "VARCHAR(64)"),
                    ("deep_agent_todos", "lease_expires_at", "TIMESTAMP"),
                    ("deep_agent_todos", "attempt_count", "INTEGER DEFAULT 0"),
                    ("deep_agent_todos", "max_attempts", "INTEGER DEFAULT 2"),
                ),
            ),
            (
                "v2_deep_agent_todo_fencing_token",
                "Add fencing_token column to deep_agent_todos for lease fencing",
                (
                    ("deep_agent_todos", "fencing_token", "INTEGER DEFAULT 0"),
                ),
            ),
            (
                "v3_deep_agent_approval_crash_recovery",
                "Add crash recovery and reconciliation columns to deep_agent_approvals",
                (
                    ("deep_agent_approvals", "execution_attempts", "INTEGER DEFAULT 0"),
                    ("deep_agent_approvals", "execution_started_at", "TIMESTAMP"),
                    ("deep_agent_approvals", "worker_id", "VARCHAR(64)"),
                    ("deep_agent_approvals", "recovery_metadata_json", "JSON"),
                    ("deep_agent_approvals", "reconciled_by", "VARCHAR(128)"),
                    ("deep_agent_approvals", "reconciled_at", "TIMESTAMP"),
                    ("deep_agent_approvals", "reconciliation_note", "TEXT"),
                ),
            ),
            (
                "v4_deep_agent_approval_heartbeat",
                "Add execution_heartbeat_at to deep_agent_approvals for liveness checks",
                (
                    ("deep_agent_approvals", "execution_heartbeat_at", "TIMESTAMP"),
                ),
            ),
            (
                "v5_deep_agent_usage_unified_tracking",
                "Add idempotency, task_id, raw usage, and local cost columns to deep_agent_usage_events",
                (
                    ("deep_agent_usage_events", "event_id", "VARCHAR(128)"),
                    ("deep_agent_usage_events", "task_id", "VARCHAR(64)"),
                    ("deep_agent_usage_events", "raw_usage_json", "JSON"),
                    ("deep_agent_usage_events", "local_estimated_cost_usd", "FLOAT DEFAULT 0.0"),
                ),
            ),
            (
                "v6_deep_agent_usage_billed_cost_and_budget_reservations",
                "Add actual_billed_cost_usd column to deep_agent_usage_events",
                (
                    ("deep_agent_usage_events", "actual_billed_cost_usd", "FLOAT"),
                ),
            ),
            (
                "v7_deep_project_memory_persistence",
                "Add importance, status, last_accessed_at, linked_doc_id, metadata_json to deep_project_memories",
                (
                    ("deep_project_memories", "importance", "FLOAT DEFAULT 0.5"),
                    ("deep_project_memories", "status", "VARCHAR(32) DEFAULT 'active'"),
                    ("deep_project_memories", "last_accessed_at", "TIMESTAMP"),
                    ("deep_project_memories", "linked_doc_id", "INTEGER"),
                    ("deep_project_memories", "metadata_json", "JSON"),
                ),
            ),
        ]

        for version, description, columns in migrations:
            already = connection.execute(
                text("SELECT 1 FROM schema_migrations WHERE version = :v"),
                {"v": version},
            ).fetchone()

            for table_name, column_name, column_type in columns:
                if inspect(connection).has_table(table_name) and not _column_exists(
                    connection, table_name, column_name
                ):
                    connection.execute(
                        text(
                            f"ALTER TABLE {table_name} "
                            f"ADD COLUMN {column_name} {column_type}"
                        )
                    )

            if already is None:
                connection.execute(
                    text(
                        "INSERT INTO schema_migrations (version, description) "
                        "VALUES (:v, :d)"
                    ),
                    {"v": version, "d": description},
                )
                applied.append(version)

        if inspect(connection).has_table("deep_agent_usage_events"):
            connection.execute(
                text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS "
                    "uq_deep_agent_usage_event_id "
                    "ON deep_agent_usage_events (event_id)"
                )
            )

    return applied


def create_tables():

    migrate_database()
