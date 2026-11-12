# AI Tech Research Agent & Founder OS

**Version:** 2.1.0  
**Stack:** Python 3.10+ · FastAPI · SQLAlchemy 2.0 · Dual LLM Runtime (Infospica Cloud / Local Ollama) · React 18 + Vite · SQLite / PostgreSQL

An autonomous personal AI research and startup intelligence ecosystem that continuously discovers emerging technology, searches the live web with Perplexity-style citations, identifies commercial business opportunities, architects product MVPs, and tracks personal technical growth.

It combines a **Technology Research Analyst**, **Perplexity-Style Live Web Researcher**, **AI Startup Co-Founder**, **Product Architect**, and **Personal Learning Mentor** into one interconnected intelligence loop:

> **Discover → Think → Build → Learn → Grow**

---

## Key Capabilities

| Capability | Description |
|---|---|
| **Perplexity-Style Live Web Search & Source Reader** | 5-step search flow (**Understand → Search → Select & Read → Synthesize → Cite**) with `Standard`, `Pro Search`, `Deep Research`, and `Internal KB` modes; source focus filters (`All Web`, `Academic`, `Code & GitHub`, `Gov & Official`); inline domain citation pills (`[ibm +1]`); Markdown comparison tables; domain trust badges (`Government`, `Academic`, `Code & Repo`, `Trusted`, `Internal KB`); and a right-hand **Source Data Reader** side panel that fetches and displays clean extracted webpage text on click. |
| **Dual AI Runtime (Infospica Cloud & Local Ollama)** | Supports Infospica Cloud through the OpenAI-compatible `/v1/chat/completions` endpoint (Gemma 4) and local private Ollama (`/api/chat`, `/api/embed`). Hot-switch providers and models directly in the UI (**Settings** & **Brainstorming**) without restarting. |
| **Expanded Agent Tool Registry** | Built-in tools in `app/agent/tools.py`: `WebTools.fetch_webpage`, `GitHubTools.inspect_github_repo`, `ArxivTools.search_arxiv`, `CustomerPainTools.find_customer_pain_points`, `MathTools.calculate_formula` (safe AST math), and `DatabaseTools`. |
| **Adaptive 3-Strike Daily Circuit Breaker** | Persistent `SourceCircuitBreaker` tracks consecutive zero-yield or failing runs across autonomous discovery categories and Problem Radar crawlers. After 3 consecutive misses, automatically pauses the source until `00:00 UTC` the next day (or until manually reset). |
| **Founder Idea Vault & Validation Engine** | Persistent idea capture with multi-dimensional AI scoring (Demand, Technical Feasibility, Market Competition, Founder Fit), verdicts, MVP action plans, and 1-click promotion to Startup Studio. |
| **Founder Feedback & MVP Execution** | Rate discoveries and startup opportunities to adapt ranking weights conservatively; plan validated ideas with MVP milestones and task tracking in Startup Studio. |
| **Founder Report Exports** | Export weekly briefings, product blueprints, and feasibility reports as Markdown or print-ready PDF. |
| **Global Problem & Pain-Point Radar** | Live scanner collecting customer friction from Hacker News (Algolia), Reddit RSS, GitHub Issues, App Store reviews, Stack Overflow, and Dev.to, classified into domains with composite pain scores. |
| **Startup Opportunity Intelligence** | Scans research discoveries to extract commercial opportunities with 4-axis scoring (Technical Feasibility, Market Opportunity, Cost Feasibility, Differentiation), ICP targeting, and MVP feature lists. |
| **Weekly "What Should I Build Next?" Briefing** | Scheduled autonomous synthesis: 3 technologies to explore, 3 startup opportunities, 1 recommended MVP architecture, and 1 high-leverage skill to develop (every Monday 08:00). |
| **AI Product Architect & Builder** | Translates validated opportunities into technical blueprints, system topologies, tech stack selections, API outlines, and MVP implementation epics. |
| **Personal Self-Growth & Skill Matrix** | Tracks competencies across AI/LLM, Agentic AI, Backend Systems, Frontend, and Startup Strategy, with target levels and actionable micro-learning exercises. |
| **Multi-Agent Research Orchestration** | Coordinates specialist agents (`ai_llm`, `agentic_ai`, `react_native`, `developer_tools`, `open_source`, `general`) with shared memory, traceable citations, and evidence validation. |
| **Deep Agent Coordinator (16-Tool Control Plane)** | Pure-Python coordinator (`app/agent/deep_agent.py`) with 16 tools (5 Planning, 5 Sub-agent, 6 Workspace Filesystem), DAG task decomposition & dynamic replanning (`DynamicReplanner`), parallel task scheduling (`ParallelTaskScheduler`), self-correction recovery (`SelfCorrectionEngine`), and session checkpoint/restore. |
| **Deep Agent Governance, Memory & Benchmarks** | Enforced tool permission profiles (`PermissionPolicy`), human-in-the-loop approval workflows with fencing-token reconciliation, centralized secret redaction (`app/security/secret_redaction.py`), unified token/cost usage & budget enforcement (`DeepUsageTracker`), long-term project memory (`MemoryManager`), independent evaluation (`IndependentEvaluator`), and a benchmark & regression suite (`core` / `holdout` splits). |
| **Hybrid Knowledge Base & Interactive Topology** | Hybrid search (BM25 + vector embeddings + RRF reranking), radial topological Knowledge Graph synced with the active AI runtime, interactive node inspector, and searchable indexed document catalog. |
| **Autonomous Execution Engine & Repo Telemetry** | Background APScheduler cycles with live GitHub (stars/forks/language), Hugging Face, arXiv, and RSS collection, persistent SQLite job queue, retry logic, and stale-job recovery. |

---

## Project Structure

```
ai-tech-research-agent/
├── app/
│   ├── __init__.py
│   ├── main.py                    # CLI entry point (orchestrate, agent, workflow, evaluate, kb-stats, autonomous, collection)
│   ├── config.py                  # Environment-backed Settings + dynamic LLM runtime switching
│   ├── database/
│   │   ├── db.py                  # SQLAlchemy engine, session, create_tables() + auto-migration + seeding
│   │   └── models.py              # ORM models (ResearchItem, StartupOpportunity, WeeklyBriefing, ProductBlueprint, FounderProfile, SkillAssessment, IdeaVaultItem, MvpMilestone, MvpTask, GlobalProblem, DiscoveredItem, AgentJob, DiscoveryCycle, SourceCircuitBreaker, DeepAgentRun, DeepAgentTodo, DeepAgentApproval, DeepAgentUsageEvent, DeepAgentRunBudget, DeepAgentBudgetReservation, DeepProjectMemory, DeepAgentEvaluation, DeepAgentBenchmarkRun, TechFramework, TechResource, TrendingItem, DashboardMetric, SystemConfig, etc.)
│   ├── agent/
│   │   ├── agent.py               # AutonomousAgent (plan → execute → observe loop, Perplexity search modes, numbered citations, synthesis)
│   │   ├── deep_agent.py          # DeepAgentCoordinator (16-tool control plane, checkpointing, session restore, synthesis)
│   │   ├── deep_approvals.py      # ApprovalPolicy, human-in-the-loop approval requests, recovery & fencing-token reconciliation
│   │   ├── deep_permissions.py    # PermissionPolicy (enforced tool access profiles outside the LLM)
│   │   ├── deep_planning.py       # DynamicReplanner, DAG validation, and task decomposition
│   │   ├── deep_scheduler.py      # ParallelTaskScheduler with budget reservation
│   │   ├── deep_self_correction.py# SelfCorrectionEngine for error classification and recovery
│   │   ├── deep_state.py          # DeepAgentSession, DeepAgentResult, TodoStatus, checkpoint persistence
│   │   ├── deep_subagents.py      # Advanced sub-agent hierarchy, spawning, and lifecycle tracking
│   │   ├── deep_usage_tracker.py  # DeepUsageTracker, token/cost accounting, and run budget enforcement
│   │   ├── deep_tools/            # 16-tool registry: planning (5), subagents (5), filesystem (6)
│   │   ├── deep_memory/           # Long-term project memory (extractor, consolidator, retriever, manager)
│   │   ├── deep_evaluator/        # IndependentEvaluator and output validators
│   │   ├── deep_benchmarks/       # Benchmark dataset (core/holdout), runner, evaluator, regression & reporting
│   │   ├── deadline.py            # Thread-safe execution budget enforcement (DEFAULT_EXECUTION_BUDGET_SECONDS)
│   │   ├── planner.py             # LLM-powered task decomposition
│   │   ├── memory.py              # ResearchMemory (numbered citation indexing [1], [2], source trust metadata, extracted excerpts)
│   │   ├── schemas.py             # AgentResult, AgentStatus, ToolCall, ToolResult, ResearchPlan
│   │   ├── tools.py               # WebTools, GitHubTools, ArxivTools, CustomerPainTools, MathTools, DatabaseTools + ToolRegistry
│   │   ├── orchestration/
│   │   │   ├── orchestrator.py    # Multi-agent Orchestrator (parallel/sequential, shared memory, KB persistence, evidence validation)
│   │   │   ├── schemas.py         # SpecialistType, AgentTask, TaskResult, OrchestratorResult
│   │   │   ├── shared_memory.py   # Thread-safe SharedMemory (findings, answers, dedup by URL)
│   │   │   ├── validation.py      # EvidenceValidator (URL/title/duplicate/source-quality checks)
│   │   │   └── specialists/       # ai_llm, agentic_ai, react_native, developer_tools, open_source specialist agents
│   │   └── workflows/
│   │       ├── base.py            # ResearchWorkflow base class (step-based execution + synthesis)
│   │       ├── technology_discovery.py   # 3-step emerging-tech landscape workflow
│   │       └── framework_comparison.py   # 5-step framework comparison + recommendation workflow
│   ├── api/
│   │   ├── server.py              # FastAPI app factory (CORS, API-key auth middleware, security headers)
│   │   ├── routes.py              # REST routes across Founder OS, Perplexity search/fetch, LLM runtime, autonomous, circuit breakers, KB, agent, workflow, content
│   │   └── schemas.py             # Pydantic request/response models
│   ├── collectors/
│   │   ├── github.py              # GitHub repository search (topic-based, stars/forks/language telemetry)
│   │   ├── rss.py                 # RSS feed ingestion (React Native, Hugging Face, n8n, etc.)
│   │   ├── arxiv.py               # arXiv paper search (cs.AI, cs.CL, cs.LG, cs.SE)
│   │   └── problem_radar.py       # Live pain-point scraper (HN Algolia, Reddit RSS, GitHub Issues, App Store, StackOverflow, Dev.to) with circuit-breaker integration
│   ├── autonomous/
│   │   ├── scheduler.py           # APScheduler (5-min discovery cycles + Monday 08:00 weekly briefing)
│   │   ├── job_queue.py           # Persistent SQLite job queue (claim/complete/fail/retry/stale recovery)
│   │   ├── worker.py              # JobWorker (9 category collectors + circuit breaker yield recording)
│   │   ├── coordinator.py         # DiscoveryCoordinator (cycle lifecycle, skips paused circuit-broken categories)
│   │   ├── discovery_manager.py   # Dedup, 5-factor scoring, adaptive rating weight updates, metadata preservation
│   │   └── recommendation.py      # RecommendationEngine (high_priority / worth_investigating / keep_in_kb / low_priority)
│   ├── knowledge_base/
│   │   ├── storage.py             # KnowledgeBaseStore (documents + chunks CRUD)
│   │   ├── retrieval.py           # HybridRetriever (pure-Python BM25 + cosine vector + Reciprocal Rank Fusion)
│   │   ├── reranker.py            # CrossEncoderReranker (pluggable lexical reranker)
│   │   ├── embeddings.py          # OllamaEmbeddingProvider (nomic-embed-text via /api/embed)
│   │   ├── vector_store.py        # SqliteVectorStore (in-DB cosine similarity, no ChromaDB dependency)
│   │   ├── kgraph.py              # KnowledgeGraph (entity/relationship CRUD, BFS path finding)
│   │   ├── memory_retrieval.py    # MemoryRetriever (prior research context for specialists)
│   │   ├── refresh.py             # KnowledgeRefresher (stale-doc detection, missing-embedding report)
│   │   └── models.py              # ResearchDocument, DocumentChunk, KnowledgeGraphEntity, KnowledgeGraphRelationship
│   ├── llm/
│   │   ├── ollama_client.py       # Dual-protocol client (OpenAI /v1/chat/completions & Ollama /api/chat, endpoint probing, error extraction)
│   │   ├── prompts.py             # SYSTEM_PROMPT + ANALYSIS_PROMPT_TEMPLATE
│   │   ├── deep_prompts.py        # Deep Agent coordinator step & system prompt loader
│   │   └── schemas.py             # ResearchAnalysis, IntelligenceResult (Pydantic)
│   ├── monitoring/
│   │   ├── evaluator.py           # Evaluator (test suite: source accuracy, empty handling, duplicates, citations, efficiency)
│   │   └── metrics.py             # MetricsCollector (run lifecycle, step/tool/source-quality metrics)
│   ├── security/
│   │   └── secret_redaction.py    # Centralized secret detection & redaction for logs, checkpoints, URLs, and APIs
│   ├── services/
│   │   ├── search_engine.py       # Unified Google, Bing, DuckDuckGo, arXiv search + focus filters + domain trust labels + page content extraction
│   │   ├── circuit_breaker.py     # SourceCircuitBreaker service (3-strike zero-yield daily pause & auto-resume)
│   │   ├── intelligence.py        # IntelligenceProcessor (batch LLM analysis of pending research items)
│   │   ├── reports.py             # Daily intelligence report generation
│   │   ├── startup_intelligence.py# StartupOpportunity scanning, weekly briefing, founder data seeding
│   │   ├── idea_validation.py     # IdeaVault seeding, AI/heuristic validation, problem matching, promotion
│   │   ├── feedback_learning.py   # Conservative adaptive scoring weight calibration from founder ratings
│   │   ├── tech_frameworks.py     # Tech Frameworks Directory service
│   │   └── content_service.py     # Content catalogs, dynamic KG graph deduplication & runtime sync, system config
│   └── data/                      # JSON seed files (tech_frameworks, tech_resources, trending_items, dashboard_metrics, ideas, kg_entities, kg_relationships, system_config)
├── frontend/                      # React dashboard (Vite, React 18, custom OLED dark-mode CSS design system)
│   ├── src/
│   │   ├── App.jsx                # Shell: sidebar, header, bottom ticker, tab router, auth banner, scheduler controls, polling telemetry
│   │   ├── main.jsx
│   │   ├── components/
│   │   │   ├── layout/            # Sidebar, Header, BottomTicker
│   │   │   ├── common/            # FormattedMessage (Perplexity domain pills + Markdown tables), TechFrameworksDirectory, ErrorBoundary, charts, Icons, Pagination
│   │   │   └── overview/          # KpiCards, QuickBrainstormBar, WeeklyBriefingHero
│   │   ├── pages/                 # Overview, Discoveries, Trending, ModelsDatasets, ResearchPapers, SkillsMCP, Brainstorming, Feasibility, KnowledgeGraph, ActivityMetrics, Settings, StartupStudio, ProductLab, GrowthCenter, IdeaVault, ProblemRadar
│   │   ├── services/api.js        # Centralized API client (localStorage API key, X-API-Key header, LLM switch, search/fetch)
│   │   └── styles/theme.css       # OLED dark-mode design system
│   ├── index.html
│   ├── vite.config.js             # Vite dev server (port 5173), /api proxy to http://localhost:8000
│   ├── package.json
│   └── dist/                      # Production build output
├── tests/                         # Comprehensive unittest suite (190 tests across Deep Agent, planning, subagents, memory, benchmarks, approvals, secret redaction, tools, search, circuit breaker, LLM provider, Founder OS)
├── agent_workspace/               # Sandboxed workspace directory for Deep Agent filesystem tools
├── docker-compose.yml             # PostgreSQL 18 service (port 5433)
├── requirements.txt               # Python dependencies
├── .env.example                   # Environment variable template
├── .env                           # Local environment (gitignored)
├── research.db                    # Default SQLite database
└── logs/                          # Application log output
```

---

## Installation

**Prerequisites:** Python 3.10+ (tested through 3.14) and Node.js 18+.

### Backend

```bash
# Clone the repository
git clone <repo-url>
cd ai-tech-research-agent

# Create and activate a virtual environment
python -m venv .venv
source .venv/bin/activate

# Install Python dependencies
pip install -r requirements.txt

# Copy and configure environment variables
cp .env.example .env
# Edit .env with your settings (see Environment Variables section below)

# Initialize the database (creates tables, runs migrations, seeds catalog data)
python -c "from app.database.db import create_tables; create_tables()"
```

### Frontend

```bash
cd frontend
npm install
npm run dev          # Vite dev server (http://localhost:5173)
npm run build        # Production build (outputs to dist/)
npm run preview      # Preview production build
cd ..
```

### Run the Backend Server

```bash
python -m app.api.server
# or with hot-reload (single worker only):
uvicorn app.api.server:app --reload --workers 1
```

> **Embedded Worker Platform Limits:** When `WORKER_ENABLED=true` (default), the API server runs the autonomous background worker loop inside the single `uvicorn` process protected by a POSIX `fcntl.flock` leader lockfile.
> - **OS & Host Scope:** `fcntl.flock` works on **macOS and Linux only** (not Windows) and enforces single-leader exclusivity on a **single host** only.
> - **Single Uvicorn Worker Only:** Running multiple `uvicorn` workers (`--workers > 1`) is **unsupported** with the embedded worker loop. Run `uvicorn` with `--workers 1`, or set `WORKER_ENABLED=false` when scaling API workers horizontally.
> - **Backlog Cleanup Gate:** If stale pending jobs older than `JOB_MAX_AGE_SECONDS` exist, worker startup is blocked until you inspect and run `python -m app.main --autonomous-cleanup --apply`.

Server runs on `http://127.0.0.1:8000` by default. Open the dashboard at `http://localhost:5173` — Vite proxies `/api` requests directly to the backend.

---

## Environment Variables

Copy `.env.example` to `.env` and adjust as needed.

### Core & Security

| Variable | Default | Description |
|---|---|---|
| `APP_NAME` | `AI Tech Research Agent` | Application name |
| `DATABASE_URL` | `sqlite:///./research.db` | SQLAlchemy database URL (SQLite or PostgreSQL) |
| `API_KEY` | `""` | API key for protected endpoints (empty = unauthenticated local dev) |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000` | Comma-separated allowed CORS origins |
| `HOST` | `127.0.0.1` | Server binding host |
| `PORT` | `8000` | Server binding port |
| `ENVIRONMENT` | `development` | `development` \| `test` \| `production` |
| `GITHUB_TOKEN` | `""` | GitHub personal access token (higher rate limits) |
| `RESEARCH_DAYS` | `14` | Lookback window for collection (days) |
| `GITHUB_RESULTS_PER_TOPIC` | `10` | Results per GitHub topic search |
| `TIMEZONE` | `Asia/Kolkata` | Application timezone (scheduler + weekly briefing) |
| `LOG_LEVEL` | `INFO` | Logging level |
| `WORKER_ENABLED` | `true` | Enable in-process autonomous job worker loop inside API server |
| `WORKER_CONCURRENCY` | `1` (SQLite) / `2` (Postgres) | Worker thread count inside API server |
| `JOB_MAX_AGE_SECONDS` | `3600` | Expire pending jobs older than this age at claim time |
| `JOB_RETRY_BASE_SECONDS` | `5.0` | Base exponential retry backoff delay (seconds, with jitter) |
| `JOB_RETRY_MAX_SECONDS` | `300.0` | Maximum retry backoff delay (seconds) |

### Dual LLM Runtime (`hosted` vs `local`)

| Variable | Default | Description |
|---|---|---|
| `LLM_PROVIDER` | `hosted` | Active runtime (`hosted` for Infospica Cloud, `local` for System Ollama) |
| `HOSTED_OLLAMA_BASE_URL` | `https://chatbot.infospica.in` | Infospica Cloud endpoint |
| `HOSTED_OLLAMA_MODEL` | `gemma-4` | Model ID served by Infospica Cloud |
| `HOSTED_PROTOCOL` | `openai` | Protocol for cloud runtime (`openai` or `ollama`) |
| `LOCAL_OLLAMA_BASE_URL` | `http://localhost:11434` | Local machine Ollama endpoint |
| `LOCAL_OLLAMA_MODEL` | `llama3.1:8b` | Default model on Local System Ollama |
| `LOCAL_PROTOCOL` | `ollama` | Protocol for local runtime (`ollama` or `openai`) |
| `OLLAMA_BASE_URL` | `https://chatbot.infospica.in` | Active LLM endpoint |
| `OLLAMA_MODEL` | `gemma-4` | Active LLM model |
| `LLM_PROTOCOL` | `openai` | Active API protocol for the hosted runtime |
| `LLM_TEMPERATURE` | `0.7` | Balanced sampling for ordinary chat (0.0–2.0) |
| `LLM_STRUCTURED_TEMPERATURE` | `0.3` | Lower-variance generation for JSON/tool decisions (0.0–2.0) |
| `OLLAMA_API_KEY` | `""` | Optional Bearer token for configured endpoint |
| `HOSTED_OLLAMA_API_KEY` / `LOCAL_OLLAMA_API_KEY` / `CUSTOM_OLLAMA_API_KEY` | `""` | Endpoint-specific Bearer tokens (preferred over `OLLAMA_API_KEY`) |

### Deep Agent Coordinator

| Variable | Default | Description |
|---|---|---|
| `DEEP_AGENT_MAX_STEPS` | `20` | Maximum coordinator steps per Deep Agent run |
| `DEEP_AGENT_MAX_SUBAGENTS` | `5` | Maximum sub-agents spawned per Deep Agent run |
| `DEEP_AGENT_MAX_TOKENS_PER_RUN` | `0` | Token budget per run (`0` = unlimited) |
| `DEEP_AGENT_MAX_COST_USD_PER_RUN` | `0.0` | USD cost budget per run (`0.0` = unlimited) |

### Live Web Search (Perplexity-Style Retrieval)

| Variable | Default | Description |
|---|---|---|
| `ENABLE_WEB_SEARCH` | `true` | Enable live web search during interactive research |
| `DEFAULT_SEARCH_ENGINES` | `google,bing` | Default engines (`google,bing`, `google`, or `bing`) |
| `GOOGLE_SEARCH_API_KEY` | `""` | Optional Google Custom Search JSON API key |
| `GOOGLE_SEARCH_CX` | `""` | Optional Google Custom Search Engine ID |
| `SERPER_API_KEY` | `""` | Optional Serper.dev Google SERP API key (recommended for fast full-web Google results) |
| `SERPAPI_API_KEY` | `""` | Optional SerpApi Google search API key |
| `BING_SEARCH_API_KEY` | `""` | Optional Azure Bing Web Search v7 API key |

> **Zero-Config Fallback:** When search API keys are empty, `SearchEngineService` automatically falls back to direct Google/Bing web scraping, Google/Bing News RSS feeds, and DuckDuckGo HTML search. Configuring `SERPER_API_KEY` or `GOOGLE_SEARCH_API_KEY` + `GOOGLE_SEARCH_CX` provides higher reliability and richer full-web organic snippets.

> **Security:** Never commit real secrets (`.env` is gitignored).

---

## Dual LLM Setup & Runtime Switching

The system supports both **OpenAI-compatible** (`/v1/models`, `/v1/chat/completions`) and **Ollama-native** (`/api/tags`, `/api/chat`, `/api/embed`) protocols via `OllamaClient`:

1. **Infospica Cloud AI (`https://chatbot.infospica.in`)**: Remote inference via the OpenAI v1 Chat Completions API using the `gemma-4` model.
2. **Local System Ollama (`http://127.0.0.1:11434`)**: Private offline inference (`llama3.1:8b`) with local embeddings (`nomic-embed-text`).

Switch providers or models in three ways:
- **In `.env`**: Set `LLM_PROVIDER=hosted` or `LLM_PROVIDER=local`.
- **In Web Dashboard**: Under **Settings > AI Model & Runtime Setup**, probe both endpoints, pick any available model from the dropdown, and click **`Switch to {model}`** or **`Use Local Ollama`**. In **Brainstorming**, toggle `[☁️ Infospica]` / `[💻 Local Ollama]` per query.
- **In CLI**: Pass `--provider hosted` or `--provider local`, or select interactively at startup:

```bash
# Interactive menu prompt
python -m app.main --agent --objective "Research local AI agent frameworks"

# Force Infospica Cloud AI
python -m app.main --agent --objective "..." --provider hosted --model gemma-4

# Force Local System Ollama
python -m app.main --agent --objective "..." --provider local --model llama3.1:8b
```

For local Ollama, make sure the daemon and required models are available:
```bash
ollama serve
ollama pull llama3.1:8b
ollama pull nomic-embed-text
```

---

## Perplexity-Style Internet Search (`Brainstorming`)

`Brainstorming.jsx` + `FormattedMessage.jsx` + `app/services/search_engine.py` implement a complete Perplexity-style search experience:

1. **5-Step Pipeline**:
   - **Understand**: `Planner` decomposes query intent and logs an `UNDERSTAND` step.
   - **Search**: `SearchEngineService` queries Google, Bing, DuckDuckGo, and/or arXiv based on engine and focus selection.
   - **Select & Read**: Extracts clean webpage text from top sources (`2` in Standard, `5` in Pro, `6` in Deep).
   - **Synthesize**: `ResearchMemory.get_context_summary` feeds numbered excerpts (`[1]`, `[2]`, ...) into the LLM to generate structured prose and comparison tables.
   - **Cite & Inspect**: Inline `[1]` references render as clickable domain pills (`[ibm +1]`, `[github]`).
2. **Search Modes**:
   - `Standard` — Fast live web search (6 sources, reads top 2 pages).
   - `Pro Search` — Extended multi-source retrieval (10 sources, reads top 5 full pages).
   - `Deep Research` — Parallel multi-specialist orchestration across web, code, and architecture specialists.
   - `Internal KB` — Queries your local Vector Knowledge Base (`HybridRetriever`) and attaches citations pointing to indexed KB documents.
3. **Source Focus Filters**: `All Web` · `Academic` (`arxiv.org`, `.edu`, IEEE/ACM) · `Code & GitHub` · `Gov & Official`.
4. **Right-Hand Sources & Data Reader Panel**:
   - Displays all consulted sources with favicons, verified badges, engine origin (`Google`, `Bing`, `arXiv`, `Internal KB`), and domain trust labels (`Government`, `Academic`, `Code & Repo`, `Trusted`, `Community`).
   - Clicking any source card or inline citation pill opens the **Source Data Reader**, automatically fetching and rendering the clean readable page content via `GET /api/search/fetch?url=...` (protected against SSRF/private IPs).

---

## CLI (`app/main.py`)

```bash
# Single autonomous agent
python -m app.main --agent --objective "Compare LangGraph vs CrewAI for multi-agent workflows"

# Multi-agent orchestrator (parallel specialist agents)
python -m app.main --orchestrate --objective "Research local AI agent frameworks" --specialists ai_llm,agentic_ai

# Deep Agent coordinator (16-tool planning, sub-agents, filesystem)
python -m app.main --deep-agent --objective "Design and document a local RAG evaluation pipeline"

# Deep Agent benchmark & regression suite
python -m app.main --benchmark --benchmark-split core
python -m app.main --benchmark --benchmark-split holdout --benchmark-provider hosted --benchmark-model gemma-4
python -m app.main --benchmark --benchmark-split core --benchmark-baseline --benchmark-confirm-baseline

# Workflows
python -m app.main --workflow technology_discovery --objective "Emerging MCP server tools"
python -m app.main --workflow framework_comparison --objective "Local LLM serving frameworks" --criteria "architecture, tool-calling, memory, deployment"

# Autonomous discovery engine (APScheduler + job workers)
python -m app.main --autonomous
python -m app.main --autonomous-cleanup           # Dry-run stale backlog/cycle inspection
python -m app.main --autonomous-cleanup --apply   # Expire old pending jobs & abandon orphan cycles

# Collection, intelligence, reporting, evaluation, KB stats
python -m app.main --once
python -m app.main --schedule
python -m app.main --intelligence [--all]
python -m app.main --report
python -m app.main --evaluate
python -m app.main --kb-stats
```

**Specialist Types:** `ai_llm`, `agentic_ai`, `react_native`, `developer_tools`, `open_source`, `general`.

---

## API Endpoints

All API routes are mounted under `/api`. Interactive FastAPI docs are available at `/docs` and `/redoc`.

### Health, LLM Runtime & System

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Health check + active LLM provider/model availability |
| `GET` | `/api/llm/status` | Probe both Infospica Cloud and Local System Ollama endpoints |
| `POST` | `/api/llm/switch` | Hot-switch active LLM provider and/or model (`hosted` / `local`) |
| `GET` | `/api/kg/graph` | Deduplicated knowledge graph nodes & edges synced with active AI runtime |
| `GET` / `POST` / `PATCH` / `DELETE` | `/api/config` | System config CRUD |

### Agent, Search, Workflows & Orchestration

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/agent/run` | Run autonomous research agent (`objective`, `enable_web_search`, `search_engine`, `search_mode`, `source_focus`) |
| `GET` | `/api/search/web` | Direct multi-engine web search (`query`, `engine`, `limit`) |
| `GET` | `/api/search/fetch` | Extract clean readable text from a public web URL (`url`) with SSRF protection |
| `POST` | `/api/workflow/run` | Run workflow (`technology_discovery` / `framework_comparison`) |
| `POST` | `/api/orchestrate/run` | Run multi-agent parallel/sequential orchestration |
| `POST` | `/api/evaluate/run` | Run agent evaluation test suite |

### Deep Agent, Approvals, Usage, Memory & Benchmarks

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/deep-agent/run` | Run (or resume) Deep Agent coordinator with planning, sub-agents, and workspace tools |
| `GET` | `/api/deep-agent/runs/{run_id}` | Fetch persisted Deep Agent run status, plan, todos, sub-agents, and artifacts |
| `GET` | `/api/deep-agent/runs/{run_id}/agents` | Inspect sub-agent hierarchy and per-agent usage history for a run |
| `GET` | `/api/deep-agent/approvals` | List human-in-the-loop tool approvals (filter by `run_id` or `status`) |
| `POST` | `/api/deep-agent/approvals/{approval_id}/decide` | Approve or reject a pending Deep Agent tool approval request |
| `POST` | `/api/deep-agent/approvals/recover` | Recover stale pending approvals |
| `POST` | `/api/deep-agent/approvals/{approval_id}/reconcile` | Reconcile an approval decision with fencing-token safety |
| `GET` | `/api/deep-agent/usage` | Query LLM token and cost usage events (`run_id`, `limit`) |
| `GET` / `POST` | `/api/deep-agent/memory` | Search or store long-term project memories (`query`, `project_id`, `memory_type`) |
| `GET` | `/api/deep-agent/evaluations` | List independent Deep Agent evaluation records |
| `GET` | `/api/deep-agent/benchmarks` | List benchmark & regression suite runs |
| `GET` | `/api/deep-agent/benchmarks/report/{benchmark_run_id}` | Retrieve full benchmark report for a run |

### Knowledge Base (RAG)

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/kb/search` | Hybrid search (BM25 + vector cosine similarity + RRF rerank) |
| `GET` | `/api/kb/stats` | Knowledge base document, chunk, and embedding coverage stats |
| `GET` | `/api/kb/documents` | List stored research documents with chunk metadata |

### Autonomous Engine & Circuit Breakers

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/autonomous/start` | Start background APScheduler |
| `POST` | `/api/autonomous/stop` | Stop background APScheduler |
| `GET` | `/api/autonomous/status` | Scheduler status + job counts |
| `GET` | `/api/autonomous/jobs` | List queued/completed/failed jobs |
| `POST` | `/api/autonomous/process` | Process a single queued job |
| `GET` | `/api/autonomous/discoveries` | Top discovered items with GitHub star/fork/language `metadata` |
| `PUT` | `/api/autonomous/discoveries/{id}/feedback` | Submit thumbs-up/down rating to adapt scoring weights |
| `GET` | `/api/autonomous/recommendations` | Recommendations filtered by priority level |
| `GET` | `/api/autonomous/cycles` | Discovery cycle history |
| `GET` | `/api/autonomous/circuit-breakers` | View 3-strike daily circuit-breaker state across all sources |
| `POST` | `/api/autonomous/circuit-breakers/reset` | Manually reset paused circuit breakers (`source_key` optional) |

### Content Catalog & Founder OS

| Method | Endpoint | Description |
|---|---|---|
| `GET` / `POST` / `PATCH` / `DELETE` | `/api/frameworks` | Tech Frameworks Directory CRUD |
| `GET` / `POST` / `PATCH` / `DELETE` | `/api/content/tech-resources` | AI models, datasets, benchmarks CRUD |
| `GET` / `POST` / `PATCH` / `DELETE` | `/api/content/trending` | Trending repositories & topics CRUD |
| `GET` / `POST` / `PATCH` / `DELETE` | `/api/content/dashboard-metrics` | Dashboard metrics CRUD |
| `GET` | `/api/startup/opportunities` | List/scan/update startup opportunities + feedback (`PUT .../feedback`) |
| `GET` / `POST` | `/api/startup/briefings` | Latest / generate / list weekly founder briefings |
| `GET` / `POST` | `/api/product/blueprints` | List / create / inspect MVP product blueprints |
| `GET` / `PUT` / `PATCH` | `/api/growth/profile`, `/api/growth/skills` | Founder profile & skill matrix management |
| `GET` / `POST` / `PATCH` / `DELETE` | `/api/ideas` | Idea Vault CRUD, AI validation (`POST .../validate`), promotion (`POST .../promote`), MVP milestones & tasks |
| `GET` / `POST` / `PATCH` | `/api/problems` | Global Problem Radar list, manual creation, live scan (`POST /api/problems/scan`), score updates |

---

## Frontend Pages (`frontend/src/pages/`)

| Page | Purpose |
|---|---|
| **Overview** | Command Center with live KPI cards, scheduler controls, job processing, quick brainstorm bar, weekly briefing hero |
| **Discoveries** | Top discovered items with GitHub star/fork/language telemetry, 1-click **Filter to Repos**, rating feedback, and link to Trending Repos |
| **Trending** | Trending repositories with velocity metrics and emerging tech topics |
| **Models & Datasets** | AI models, datasets, and benchmarks catalog |
| **Research Papers** | arXiv research papers indexed in the knowledge base |
| **Skills & MCP** | Skills matrix and Model Context Protocol servers/capabilities |
| **Brainstorming** | Perplexity-style live search & research chat with Standard/Pro/Deep/Internal/Deep Agent modes, Focus filters, inline domain citations, interactive Sources Data Reader, live Deep Agent plan/todo/sub-agent/artifact inspection, token & cost telemetry, and pending approval controls |
| **Feasibility** | Technical feasibility assessment and Markdown/PDF report exports |
| **Knowledge Graph** | Telemetry cards, deduplicated radial topology synced with active AI runtime, interactive node inspector drawer, and indexed KB document catalog |
| **Activity Metrics** | Discovery cycles, job queue activity, and telemetry charts |
| **Settings** | Dual LLM runtime status & model switcher, autonomous scheduler control, API authentication, manual agent/workflow testing |
| **Startup Studio** | Startup opportunities, scanning, rating feedback, and embedded MVP milestone/task execution tracker |
| **Product Lab** | Product blueprints (MVP architecture, tech stack, roadmap, Markdown/PDF export) |
| **Growth Center** | Founder profile and personal skill matrix |
| **Idea Vault** | Founder idea bank with AI validation, problem matching, and promotion to Startup Studio |
| **Problem Radar** | Global consumer/developer pain points scanner across 6 platforms with circuit-breaker resilience |

---

## Autonomous Engine & Adaptive Circuit Breaker

- **Scheduler (`AutonomousScheduler`)**:
  - Runs discovery cycles every 300 seconds (5 minutes) — enqueues 9 category collection jobs (`github`, `mcp_skills`, `ai_models`, `datasets`, `arxiv`, `developer_tools`, `react_native`, `open_source`, `ai_automation`).
  - Generates Weekly Founder Briefing every Monday at 08:00 (timezone-aware).
- **3-Strike Daily Circuit Breaker (`SourceCircuitBreaker`)**:
  - Tracks consecutive zero-yield or failing executions per source key (`discovery:<category>` and `problem_radar:<source>`).
  - After **3 consecutive strikes** (`max_strikes=3`), the source is paused for the remainder of the UTC day (`paused_until` next `00:00 UTC`) so workers skip redundant scraping.
  - Finding $\ge 1$ new item immediately resets `consecutive_zero_runs` to `0`.
  - Automatically resumes the following day or anytime via `POST /api/autonomous/circuit-breakers/reset`.
- **Discovery Scoring**:
  - 5-factor scoring (relevance 30% / novelty 20% / technical usefulness 20% / maturity 15% / application value 15%) with conservative adaptive weight tuning from founder thumbs-up/down ratings.

---

## Testing

The backend includes a comprehensive `unittest` suite covering Deep Agent coordination, dynamic planning & DAG validation, parallel task scheduling, long-term project memory, evaluator & benchmark regression, approval recovery & fencing tokens, usage tracking & budgets, secret redaction, agent tools, Perplexity web search & SSRF fetch guards, circuit breakers, LLM provider switching, Knowledge Base retrieval, and Founder OS workflows:

```bash
# Run the full test suite (190 tests)
.venv/bin/python -m unittest discover tests

# Build frontend for production
cd frontend && npm run build
```

---

## Running with PostgreSQL (Docker)

```bash
# Start PostgreSQL
docker-compose up -d postgres

# Set DATABASE_URL in .env
DATABASE_URL="postgresql+psycopg://research_user:research_password@localhost:5433/tech_research"

# Start server (auto-creates tables, runs migrations, and seeds catalog data)
uvicorn app.api.server:app --reload
```

`docker-compose.yml` maps host port `5433` to container `5432` with database `tech_research`, user `research_user`, and password `research_password`.

---

## License

MIT
