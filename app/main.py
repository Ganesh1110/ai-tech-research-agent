import argparse
import logging
import subprocess
import sys

from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from apscheduler.schedulers.blocking import BlockingScheduler
from sqlalchemy import insert
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from app.config import settings

from app.database.db import (
    SessionLocal,
    create_tables
)

from app.database.models import (
    ResearchItem,
    CollectionRun,
)

from app.agent.agent import AutonomousAgent
from app.agent.workflows import (
    TechnologyDiscoveryWorkflow,
    FrameworkComparisonWorkflow,
)
from app.agent.orchestration import Orchestrator
from app.knowledge_base.refresh import KnowledgeRefresher
from app.knowledge_base.storage import KnowledgeBaseStore
from app.monitoring import Evaluator, TestCase
from app.services.intelligence import run_intelligence
from app.autonomous.scheduler import AutonomousScheduler
from app.autonomous.job_queue import JobQueue, run_autonomous_cleanup
from app.autonomous.worker import JobWorker
from app.services.reports import generate_daily_report, format_report_text

from app.collectors.github import (
    fetch_github_repositories
)

from app.collectors.rss import (
    fetch_rss_feeds
)

from app.collectors.arxiv import (
    fetch_arxiv_papers
)


logging.basicConfig(
    level=settings.LOG_LEVEL,
    format="%(asctime)s | %(levelname)s | %(message)s",
    handlers=[
        logging.StreamHandler(),
        logging.FileHandler(
            "logs/research.log"
        )
    ]
)

logger = logging.getLogger(__name__)


def list_ollama_models(base_url: str | None = None) -> list[str]:
    """Return available Ollama models via HTTP /api/tags or local `ollama list` CLI."""
    target_url = (base_url or settings.OLLAMA_BASE_URL).rstrip("/")
    import httpx

    try:
        with httpx.Client(timeout=4) as client:
            res = client.get(f"{target_url}/api/tags")
            if res.status_code == 200:
                data = res.json()
                models = [m.get("name") for m in data.get("models", []) if m.get("name")]
                if models:
                    return models
    except Exception:
        pass

    # Fallback to local ollama CLI if probing localhost
    if "localhost" in target_url or "127.0.0.1" in target_url:
        try:
            result = subprocess.run(
                ["ollama", "list"],
                capture_output=True,
                text=True,
                timeout=10,
            )
            if result.returncode == 0:
                lines = result.stdout.strip().splitlines()
                if len(lines) > 1:
                    return [p.split()[0] for p in lines[1:] if p.split()]
        except (FileNotFoundError, subprocess.TimeoutExpired, OSError):
            pass

    return []


def ollama_is_available(base_url: str | None = None) -> bool:
    """Check whether target Ollama server is reachable."""
    import httpx

    target_url = (base_url or settings.OLLAMA_BASE_URL).rstrip("/")
    try:
        with httpx.Client(timeout=4) as client:
            response = client.get(f"{target_url}/api/tags")
            return response.status_code == 200
    except Exception:
        return False


def select_llm_provider(
    provider: str | None = None,
    model: str | None = None,
    base_url: str | None = None,
) -> str:
    """Choose or configure the active LLM provider (Infospica Cloud vs Local System Ollama).

    Returns the chosen provider ("hosted", "local", or "custom").
    Updates ``settings`` in place.
    """
    if provider is None and not (model or base_url) and sys.stdin.isatty():
        print("\n=======================================================")
        print("         AI Tech Research Agent — LLM Runtime          ")
        print("=======================================================")
        print(f"  1. [Cloud]  Infospica Hosted AI ({settings.HOSTED_OLLAMA_BASE_URL})")
        print(f"              Default Model: {settings.HOSTED_OLLAMA_MODEL}")
        print(f"  2. [Local]  System Ollama ({settings.LOCAL_OLLAMA_BASE_URL})")
        print(f"              Default Model: {settings.LOCAL_OLLAMA_MODEL}")
        print(f"  3. [Custom] Custom Ollama / Cloud endpoint")
        print("-------------------------------------------------------")
        curr_key = "1" if settings.LLM_PROVIDER == "hosted" else "2"
        choice = input(f"Choose LLM Runtime [1/2/3, Enter for {curr_key}]: ").strip() or curr_key
        if choice == "1":
            provider = "hosted"
        elif choice == "2":
            provider = "local"
        elif choice == "3":
            provider = "custom"
        else:
            provider = settings.LLM_PROVIDER

    chosen = (provider or settings.LLM_PROVIDER or "hosted").lower()

    if chosen == "local":
        target_base = (base_url or settings.LOCAL_OLLAMA_BASE_URL).rstrip("/")
        target_model = model or settings.LOCAL_OLLAMA_MODEL

        is_avail = ollama_is_available(target_base)
        if not is_avail:
            print(
                f"\n[WARN] Local Ollama not reachable at {target_base}.\n"
                "       Make sure Ollama is running (`ollama serve`)."
            )
        else:
            models = list_ollama_models(target_base)
            if models and sys.stdin.isatty() and not model:
                print(f"\nAvailable Local Ollama models ({target_base}):")
                for idx, m in enumerate(models, 1):
                    marker = " (default)" if m == target_model else ""
                    print(f"  {idx}. {m}{marker}")
                sel = input(f"Select model [1-{len(models)}] or press Enter to keep {target_model}: ").strip()
                if sel and sel.isdigit() and 1 <= int(sel) <= len(models):
                    target_model = models[int(sel) - 1]

        settings.set_llm_profile("local", base_url=target_base, model=target_model)
        print(f"[OK] Configured Local System Ollama (base: {target_base}, model: {target_model})")
        return "local"

    if chosen == "hosted":
        target_base = (base_url or settings.HOSTED_OLLAMA_BASE_URL).rstrip("/")
        target_model = model or settings.HOSTED_OLLAMA_MODEL

        is_avail = ollama_is_available(target_base)
        if is_avail:
            models = list_ollama_models(target_base)
            if models and sys.stdin.isatty() and not model:
                print(f"\nAvailable Infospica Cloud models ({target_base}):")
                for idx, m in enumerate(models, 1):
                    marker = " (default)" if m == target_model else ""
                    print(f"  {idx}. {m}{marker}")
                sel = input(f"Select model [1-{len(models)}] or press Enter to keep {target_model}: ").strip()
                if sel and sel.isdigit() and 1 <= int(sel) <= len(models):
                    target_model = models[int(sel) - 1]
        else:
            print(f"[WARN] Infospica Cloud endpoint not responding at {target_base}. Will retry during execution.")

        settings.set_llm_profile("hosted", base_url=target_base, model=target_model)
        print(f"[OK] Configured Infospica Cloud AI (base: {target_base}, model: {target_model})")
        return "hosted"

    # Custom endpoint flow
    print("\n=== Custom LLM Endpoint ===")
    custom_base = base_url or (input(f"Base URL [{settings.OLLAMA_BASE_URL}]: ").strip() or settings.OLLAMA_BASE_URL)
    custom_model = model or (input(f"Model name [{settings.OLLAMA_MODEL}]: ").strip() or settings.OLLAMA_MODEL)
    custom_api_key = (input("LLM endpoint API key (optional, leave empty to keep configured key): ").strip() or None) if sys.stdin.isatty() else None

    settings.set_llm_profile("custom", base_url=custom_base, model=custom_model, api_key=custom_api_key)
    print(f"[OK] Custom LLM configured (base: {custom_base}, model: {custom_model})")
    return "custom"


LLM_REQUIRED_COMMANDS = {
    "agent",
    "workflow",
    "orchestrate",
    "intelligence",
    "evaluate",
    "autonomous",
    "report",
}


def run_collection():

    logger.info("Starting research collection")

    start_time = datetime.now(timezone.utc)

    all_items = []

    failed_sources = []

    collectors = [
        ("GitHub", fetch_github_repositories),
        ("RSS", fetch_rss_feeds),
        ("arXiv", fetch_arxiv_papers),
    ]

    for name, collector in collectors:

        try:

            items = collector()

            all_items.extend(items)

            logger.info(
                "%s collected %s items",
                name,
                len(items)
            )

        except Exception:

            logger.exception(
                "%s collector failed",
                name
            )

            failed_sources.append(name)

    fetched_count = len(all_items)

    if not all_items:

        logger.warning("No research items collected")

        _record_collection_run(
            start_time,
            fetched_count=0,
            inserted_count=0,
            failed_sources=failed_sources,
            status="completed_no_items"
        )

        return

    rows = []

    for item in all_items:

        if not item.get("url") or not item.get("title"):
            continue

        rows.append({

            "title": item["title"][:1000],

            "url": item["url"],

            "description": item.get(
                "description", ""
            ),

            "source": item["source"],

            "category": item["category"],

            "published_at": item.get(
                "published_at"
            ),

            "metadata_json": item.get(
                "metadata", {}
            )
        })

    if not rows:
        logger.warning("No valid records to save")

        _record_collection_run(
            start_time,
            fetched_count=fetched_count,
            inserted_count=0,
            failed_sources=failed_sources,
            status="completed_no_valid_rows"
        )

        return

    try:

        create_tables()

        inserted = 0

        with SessionLocal.begin() as db:

            if "sqlite" in settings.DATABASE_URL:

                statement = sqlite_insert(ResearchItem).values(rows).prefix_with("OR IGNORE")

            else:

                statement = pg_insert(ResearchItem).values(rows).on_conflict_do_nothing(
                    index_elements=["url"]
                )

            result = db.execute(statement)

            inserted = result.rowcount or 0

        logger.info(
            "Collection completed: %s fetched, %s new records",
            len(rows),
            inserted
        )

        _record_collection_run(
            start_time,
            fetched_count=fetched_count,
            inserted_count=inserted,
            failed_sources=failed_sources,
            status="completed"
        )

    except Exception:

        logger.exception(
            "Database storage failed"
        )

        _record_collection_run(
            start_time,
            fetched_count=fetched_count,
            inserted_count=0,
            failed_sources=failed_sources + ["database"],
            status="failed"
        )


def _record_collection_run(
    started_at: datetime,
    fetched_count: int,
    inserted_count: int,
    failed_sources: list,
    status: str,
) -> None:

    finished_at = datetime.now(timezone.utc)
    duration = (finished_at - started_at).total_seconds()

    try:

        create_tables()

        with SessionLocal.begin() as db:

            db.add(
                CollectionRun(
                    started_at=started_at,
                    finished_at=finished_at,
                    duration_seconds=duration,
                    fetched_count=fetched_count,
                    inserted_count=inserted_count,
                    failed_sources=failed_sources,
                    status=status,
                )
            )

        logger.info(
            "Collection run recorded: %s fetched, %s inserted, %s duration",
            fetched_count,
            inserted_count,
            duration,
        )

    except Exception:

        logger.exception(
            "Failed to record collection run"
        )


def main():

    parser = argparse.ArgumentParser(
        description="AI Technology Research Collector"
    )

    parser.add_argument(
        "--once",
        action="store_true",
        help="Execute collection once"
    )

    parser.add_argument(
        "--schedule",
        action="store_true",
        help="Run collection every day at 8 AM"
    )

    parser.add_argument(
        "--intelligence",
        action="store_true",
        help="Run LLM intelligence processing on pending items"
    )

    parser.add_argument(
        "--all",
        action="store_true",
        help="Process all pending items (not just one batch)"
    )

    parser.add_argument(
        "--report",
        action="store_true",
        help="Generate daily intelligence report"
    )

    parser.add_argument(
        "--agent",
        action="store_true",
        help="Run autonomous research agent"
    )

    parser.add_argument(
        "--objective",
        type=str,
        default="",
        help="Research objective for the autonomous agent"
    )

    parser.add_argument(
        "--workflow",
        type=str,
        default="",
        help="Workflow type to run (technology_discovery, framework_comparison)"
    )

    parser.add_argument(
        "--criteria",
        type=str,
        default="",
        help="Optional comparison criteria for framework_comparison workflow"
    )

    parser.add_argument(
        "--evaluate",
        action="store_true",
        help="Run evaluation suite and print reliability report"
    )

    parser.add_argument(
        "--orchestrate",
        action="store_true",
        help="Run multi-agent orchestrator with specialist agents"
    )

    parser.add_argument(
        "--deep-agent",
        action="store_true",
        help="Run Deep Agent coordinator (16-tool planning, sub-agents, filesystem)"
    )

    parser.add_argument(
        "--benchmark",
        action="store_true",
        help="Run the Deep Agent benchmark and regression suite"
    )
    parser.add_argument(
        "--benchmark-split",
        choices=["core", "holdout"],
        default="core",
        help="Benchmark dataset split to run (core or holdout)"
    )
    parser.add_argument(
        "--benchmark-model",
        type=str,
        default=None,
        help="Model override for benchmark run"
    )
    parser.add_argument(
        "--benchmark-provider",
        choices=["local", "hosted", "custom"],
        default=None,
        help="LLM provider override for benchmark run"
    )
    parser.add_argument(
        "--benchmark-baseline",
        action="store_true",
        help="Mark this benchmark run as the reference baseline (core split only; requires --benchmark-confirm-baseline)"
    )
    parser.add_argument(
        "--benchmark-confirm-baseline",
        action="store_true",
        help="Explicit authorization required to create a baseline"
    )
    parser.add_argument(
        "--benchmark-force-baseline",
        action="store_true",
        help="Allow overwriting an existing baseline"
    )

    parser.add_argument(
        "--specialists",
        type=str,
        default="",
        help="Comma-separated specialist types (ai_llm, agentic_ai, react_native, developer_tools, open_source)"
    )

    parser.add_argument(
        "--kb-stats",
        action="store_true",
        help="Show knowledge base statistics",
    )

    parser.add_argument(
        "--provider",
        type=str,
        choices=["local", "hosted", "custom"],
        default=None,
        help="LLM provider: 'hosted' (Infospica Cloud AI) or 'local' (System Ollama) or 'custom'. "
        "Prompts interactively if omitted.",
    )

    parser.add_argument(
        "--model",
        type=str,
        default=None,
        help="LLM model name override (e.g. gemma-4-12b-it, llama3.1:8b)",
    )

    parser.add_argument(
        "--base-url",
        type=str,
        default=None,
        help="LLM base URL override (e.g. https://chatbot.infospica.in or http://localhost:11434)",
    )

    parser.add_argument(
        "--autonomous",
        action="store_true",
        help="Run autonomous discovery engine (scheduler + job workers)"
    )

    parser.add_argument(
        "--autonomous-cleanup",
        action="store_true",
        help="Inspect (dry run) or expire stale pending jobs and abandon orphan running cycles"
    )

    parser.add_argument(
        "--apply",
        action="store_true",
        help="Apply changes when used with --autonomous-cleanup (default is dry run)"
    )

    args = parser.parse_args()

    create_tables()

    # ---- LLM provider selection (local Ollama vs hosted endpoint) ----
    active_llm_command = any(
        getattr(args, cmd, False)
        for cmd in LLM_REQUIRED_COMMANDS
    )

    if active_llm_command or args.provider or args.model or args.base_url:
        selected = select_llm_provider(
            provider=args.provider,
            model=args.model,
            base_url=args.base_url,
        )
        logger.info(
            "LLM provider active: %s (model=%s, base=%s)",
            selected,
            settings.OLLAMA_MODEL,
            settings.OLLAMA_BASE_URL,
        )

    if args.once:

        run_collection()

    elif args.schedule:

        scheduler = BlockingScheduler(
            timezone=ZoneInfo(settings.TIMEZONE)
        )

        scheduler.add_job(
            run_collection,
            trigger="cron",
            hour=8,
            minute=0,
            id="daily_research",
            max_instances=1,
            coalesce=True
        )

        logger.info(
            "Daily research scheduler started at 08:00 %s",
            settings.TIMEZONE
        )

        scheduler.start()

    elif args.intelligence:

        result = run_intelligence(
            process_all_items=args.all,
        )

        logger.info(
            "Intelligence processing complete: %s processed, %s succeeded, %s failed",
            result["processed"],
            result["succeeded"],
            result["failed"],
        )

    elif args.report:

        report = generate_daily_report()

        print(format_report_text(report))

    elif args.agent:

        if not args.objective:

            logger.error(
                "--objective is required with --agent"
            )

            parser.print_help()

        else:

            agent = AutonomousAgent()

            result = agent.run(objective=args.objective)

            print("\n" + "=" * 60)

            print("AUTONOMOUS RESEARCH AGENT - RESULT")

            print("=" * 60)

            print(f"Objective: {result.objective}")

            print(f"Status: {result.status.value}")

            print(f"Total steps: {result.total_steps}")

            print(f"Sources: {len(result.sources)}")

            print("=" * 60)

            print("\nFINAL ANSWER:\n")

            print(result.final_answer)

            print("\n" + "=" * 60)

            if result.sources:

                print("\nSOURCES:")

                for source in result.sources:

                    title = getattr(source, "title", source) if not isinstance(source, str) else source

                    url = getattr(source, "url", "") if not isinstance(source, str) else ""

                    print(f"- {title}")

                    if url:

                        print(f"  {url}")

            if result.metrics:

                print("\n" + "=" * 60)

                print("EXECUTION METRICS")

                print("=" * 60)

                m = result.metrics

                print(f"Status: {m.get('status')}")

                print(f"Duration: {m.get('duration_seconds')}s")

                print(f"Total steps: {m.get('total_steps')}")

                step_sum = m.get("step_summary", {})

                print(f"Completed steps: {step_sum.get('completed_steps', 0)}")

                print(f"Failed steps: {step_sum.get('failed_steps', 0)}")

                print(f"Avg step latency: {step_sum.get('avg_step_latency_seconds', 0)}s")

                print(f"Tool success rate: {m.get('overall_success_rate', 0)}")

                print("\nTool usage:")

                for tool, stats in m.get("tool_usage", {}).items():

                    print(

                        f"  {tool}: {stats['calls']} calls, "

                        f"{stats['successes']} ok, {stats['failures']} fail, "

                        f"avg {stats['avg_latency_seconds']}s"

                    )

                sq = m.get("source_quality", {})

                print("\nSource quality:")

                print(f"  Total sources: {sq.get('total_sources', 0)}")

                print(f"  With URL: {sq.get('sources_with_url', 0)}")

                print(f"  With title: {sq.get('sources_with_title', 0)}")

                print(f"  With score: {sq.get('sources_with_score', 0)}")

                print(f"  Avg relevance: {sq.get('avg_relevance_score')}")

                if sq.get("sources_by_category"):

                    print("  By category:")

                    for cat, cnt in sq["sources_by_category"].items():

                        print(f"    {cat}: {cnt}")

                if m.get("errors"):

                    print("\nErrors:")

                    for err in m["errors"]:

                        print(f"  - {err}")

    elif args.workflow:

        if not args.objective:

            logger.error(
                "--objective is required with --workflow"
            )

            parser.print_help()

        else:

            workflow_map = {

                "technology_discovery": TechnologyDiscoveryWorkflow,

                "framework_comparison": FrameworkComparisonWorkflow,

            }

            workflow_cls = workflow_map.get(args.workflow)

            if not workflow_cls:

                logger.error(

                    "Unknown workflow type: %s. Available: %s",

                    args.workflow,

                    ", ".join(workflow_map.keys()),

                )

                parser.print_help()

            else:

                context = {}

                if args.criteria:

                    context["criteria"] = args.criteria

                agent = AutonomousAgent()

                workflow = workflow_cls(agent=agent)

                result = workflow.run(objective=args.objective, context=context)

                print("\n" + "=" * 60)

                print(f"WORKFLOW RESULT: {result.workflow_type.upper()}")

                print("=" * 60)

                print(f"Objective: {result.objective}")

                print(f"Steps completed: {len(result.steps)}")

                print(f"Sources: {len(result.sources)}")

                print("=" * 60)

                print("\nFINAL ANSWER:\n")

                print(result.final_answer)

                print("\n" + "=" * 60)

                if result.sources:

                    print("\nSOURCES:")

                    for idx, source in enumerate(result.sources, 1):

                        title = getattr(source, "title", "Unknown")

                        src = getattr(source, "source", "unknown")

                        score = getattr(source, "relevance_score", None)

                        score_str = f" (relevance: {score}/100)" if score else ""

                        url = getattr(source, "url", "")

                        print(f"[{idx}] {title} [{src}]{score_str}")

                        if url:

                            print(f"    {url}")

                if result.metrics:

                    print("\n" + "=" * 60)

                    print("EXECUTION METRICS")

                    print("=" * 60)

                    m = result.metrics

                    print(f"Status: {m.get('status')}")

                    print(f"Duration: {m.get('duration_seconds')}s")

                    print(f"Total steps: {m.get('total_steps')}")

                    step_sum = m.get("step_summary", {})

                    print(f"Completed steps: {step_sum.get('completed_steps', 0)}")

                    print(f"Failed steps: {step_sum.get('failed_steps', 0)}")

                    print(f"Avg step latency: {step_sum.get('avg_step_latency_seconds', 0)}s")

                    print(f"Tool success rate: {m.get('overall_success_rate', 0)}")

                    print("\nTool usage:")

                    for tool, stats in m.get("tool_usage", {}).items():

                        print(

                            f"  {tool}: {stats['calls']} calls, "

                            f"{stats['successes']} ok, {stats['failures']} fail, "

                            f"avg {stats['avg_latency_seconds']}s"

                        )

                    sq = m.get("source_quality", {})

                    print("\nSource quality:")

                    print(f"  Total sources: {sq.get('total_sources', 0)}")

                    print(f"  With URL: {sq.get('sources_with_url', 0)}")

                    print(f"  With title: {sq.get('sources_with_title', 0)}")

                    print(f"  With score: {sq.get('sources_with_score', 0)}")

                    print(f"  Avg relevance: {sq.get('avg_relevance_score')}")

                    if sq.get("sources_by_category"):

                        print("  By category:")

                        for cat, cnt in sq["sources_by_category"].items():

                            print(f"    {cat}: {cnt}")

                    if m.get("errors"):

                        print("\nErrors:")

                        for err in m["errors"]:

                            print(f"  - {err}")

    elif args.evaluate:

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

        print(evaluator.report(results))

    elif args.benchmark:

        from app.agent.deep_benchmarks import ReportGenerator, run_benchmark_with_guards

        try:
            summary = run_benchmark_with_guards(
                split=args.benchmark_split,
                model=args.benchmark_model,
                provider=args.benchmark_provider,
                mark_as_baseline=args.benchmark_baseline,
                confirm_baseline=args.benchmark_confirm_baseline,
                force_overwrite_baseline=args.benchmark_force_baseline,
            )
        except (ValueError, RuntimeError) as exc:
            logger.error("Benchmark aborted: %s", exc)
            raise SystemExit(1)

        print(ReportGenerator.to_markdown(summary))
        if summary.regression and summary.regression.regressed:
            raise SystemExit(2)

    elif args.deep_agent:

        if not args.objective:

            logger.error("--objective is required with --deep-agent")

            parser.print_help()

        else:

            from app.agent.deep_agent import DeepAgent

            deep_agent = DeepAgent()
            result = deep_agent.run(objective=args.objective)
            print(f"\nDeep Agent Run: {result.run_id} ({result.status.value})")
            print(f"Steps: {result.total_steps} | Todos: {len(result.todos)} | Sub-agents: {len(result.sub_agents)}")
            if result.workspace_artifacts:
                print(f"Artifacts: {', '.join(result.workspace_artifacts)}")
            print("\n" + (result.final_answer or "(no final answer)"))

    elif args.orchestrate:

        if not args.objective:

            logger.error(

                "--objective is required with --orchestrate"

            )

            parser.print_help()

        else:

            specialist_types = None

            if args.specialists:

                type_map = {

                    "ai_llm": "ai_llm",

                    "agentic_ai": "agentic_ai",

                    "react_native": "react_native",

                    "developer_tools": "developer_tools",

                    "open_source": "open_source",

                }

                requested = [

                    s.strip()

                    for s in args.specialists.split(",")

                    if s.strip()

                ]

                specialist_types = [

                    type_map[s]

                    for s in requested

                    if s in type_map

                ]

                if not specialist_types:

                    logger.error(

                        "No valid specialist types in: %s. Valid: %s",

                        args.specialists,

                        ", ".join(type_map.keys()),

                    )

                    parser.print_help()

            orchestrator = Orchestrator()

            result = orchestrator.run(

                objective=args.objective,

                specialist_types=specialist_types,

                parallel=True,

            )

            print("\n" + "=" * 60)

            print("MULTI-AGENT ORCHESTRATION RESULT")

            print("=" * 60)

            print(f"Objective: {result.objective}")

            print(f"Specialists: {len(result.specialist_results)}")

            print(f"Total tasks: {result.total_tasks}")

            print(f"Completed: {result.completed_tasks}")

            print(f"Failed: {result.failed_tasks}")

            print(f"Duration: {result.duration_seconds:.2f}s")

            print(f"Sources: {len(result.all_sources)}")

            print("=" * 60)

            print("\nFINAL ANSWER:\n")

            print(result.final_answer)

            print("\n" + "=" * 60)

            if result.all_sources:

                print("\nSOURCES:")

                for idx, source in enumerate(result.all_sources, 1):

                    title = getattr(source, "title", "Unknown")

                    src = getattr(source, "source", "unknown")

                    score = getattr(source, "relevance_score", None)

                    score_str = f" (relevance: {score}/100)" if score else ""

                    url = getattr(source, "url", "")

                    print(f"[{idx}] {title} [{src}]{score_str}")

                    if url:

                        print(f"    {url}")

            if result.metrics:

                print("\n" + "=" * 60)

                print("ORCHESTRATION METRICS")

                print("=" * 60)

                print(f"Total findings: {result.metrics.get('total_findings', 0)}")

                print(f"Total tasks: {result.metrics.get('total_tasks', 0)}")

                print(f"Completed tasks: {result.metrics.get('completed_tasks', 0)}")

                print(f"Failed tasks: {result.metrics.get('failed_tasks', 0)}")

                print("Findings by specialist:")

                for spec, cnt in (

                    result.metrics.get("findings_by_specialist", {}).items()

                ):

                    print(f"  {spec}: {cnt}")

    elif args.kb_stats:

        store = KnowledgeBaseStore()

        refresher = KnowledgeRefresher(store)

        summary = refresher.summary()

        print("\n" + "=" * 60)

        print("KNOWLEDGE BASE STATISTICS")

        print("=" * 60)

        print(f"Total documents: {summary['total_documents']}")

        print(f"Total chunks: {summary['total_chunks']}")

        print(f"Embedded chunks: {summary['embedded_chunks']}")

        print(f"Embedding coverage: {summary['embedding_coverage']}")

        print(f"Stale documents: {summary['stale_document_count']}")

        print("=" * 60)

        store.close()

    elif args.autonomous_cleanup:

        run_autonomous_cleanup(apply=args.apply)

    elif args.autonomous:

        backlog = JobQueue().count_stale_backlog()
        if backlog["stale_pending_jobs"] > 0:
            print(
                f"ERROR: {backlog['stale_pending_jobs']} stale pending jobs older than "
                f"{backlog['max_age_seconds']}s found. Run "
                "'python -m app.main --autonomous-cleanup --apply' before starting --autonomous."
            )
            return

        scheduler = AutonomousScheduler()

        worker = JobWorker()

        print("Starting autonomous discovery engine...")

        print("Scheduler interval: 300 seconds (5 minutes)")

        print("Categories:", ", ".join(

            [

                "github", "mcp_skills", "ai_models", "applications", "ethical_hacking",

                "research_papers", "developer_tools", "react_native",

                "open_source", "ai_automation",

            ]

        ))

        print("Press Ctrl+C to stop.")

        scheduler.start()

        try:

            while True:

                processed = worker.run_forever(max_jobs=5)

                if processed == 0:

                    import time

                    time.sleep(2)

        except KeyboardInterrupt:

            print("\nStopping autonomous engine...")

            scheduler.stop()

            print("Stopped.")

    else:

        parser.print_help()


if __name__ == "__main__":
    main()
