# AI Tech Research Agent & Founder OS

**Version:** 2.0.0
**Stack:** Python 3.10+ · FastAPI · SQLAlchemy 2.0 · Ollama (local LLM) · React + Vite · SQLite / PostgreSQL

An autonomous personal AI ecosystem that continuously discovers technology, identifies commercial business opportunities, generates startup concepts, architects product MVPs, and tracks personal technical growth.

It combines a **Technology Research Analyst**, **AI Startup Co-Founder**, **Product Architect**, and **Personal Learning Mentor** into one interconnected intelligence loop:

> **Discover → Think → Build → Learn → Grow**

---

## Key Capabilities

| Capability | Description |
|---|---|
| **Founder Idea Vault & Validation Engine** | Persistent idea capture with multi-dimensional AI scoring (Demand, Technical Feasibility, Market Competition, Founder Fit), verdicts, MVP action plans, and 1-click promotion to Startup Studio. |
| **Founder Feedback & MVP Execution** | Rate discoveries and startup opportunities to adapt ranking weights; plan validated ideas with milestone and task tracking in Startup Studio. |
| **Founder Report Exports** | Export weekly briefings, product blueprints, and feasibility reports as Markdown or print-ready PDF. |
| **Global Problem & Pain-Point Radar** | Live scanner collecting customer friction from Hacker News, Reddit, GitHub Issues, App Store reviews, Stack Overflow, and Dev.to, classified into real-world domains with composite pain scores. |
| **Startup Opportunity Intelligence** | Scans research discoveries to extract commercial opportunities with 4-axis scoring (Technical Feasibility, Market Opportunity, Cost Feasibility, Differentiation), ICP targeting, and MVP feature lists. |
| **Weekly "What Should I Build Next?" Briefing** | Scheduled autonomous synthesis: 3 technologies to explore, 3 startup opportunities, 1 recommended MVP architecture, and 1 high-leverage skill to develop (every Monday 08:00). |
| **AI Product Architect & Builder** | Translates validated opportunities into technical blueprints, system topologies, tech stack selections, API outlines, and MVP implementation epics. |
| **Personal Self-Growth & Skill Matrix** | Tracks competencies across AI/LLM, Agentic AI, Backend Systems, Frontend, and Startup Strategy, with target levels and actionable micro-learning exercises. |
| **Multi-Agent Research Orchestration** | Coordinates specialist agents (`ai_llm`, `agentic_ai`, `react_native`, `developer_tools`, `open_source`, `general`) with shared memory, traceable citations, and evidence validation. |
| **Hybrid Knowledge Base & Vector Store** | Hybrid search (BM25 + vector embeddings + RRF reranking) with entity knowledge graphs and stale-document refresh. |
| **Autonomous Execution Engine** | Background APScheduler cycles with live GitHub, Hugging Face, arXiv, and RSS collection, persistent database-backed jobs, retry logic, and stale-job recovery. |
| **React Cyber-Telemetry Command Center** | High-density OLED-dark dashboard with Command Center, Startup Studio, Product Lab, Growth Center, Tech Radar, Knowledge Graph, and live system telemetry. |

---

## Project Structure

```
ai-tech-research-agent/
├── app/
│   ├── __init__.py
│   ├── main.py                    # CLI entry point (orchestrate, agent, workflow, evaluate, kb-stats, autonomous, collection)
│   ├── config.py                  # Environment-backed Settings; API schemas use Pydantic
│   ├── database/
│   │   ├── db.py                  # SQLAlchemy engine, session, create_tables() + auto-migration + seeding
│   │   └── models.py              # ~20 ORM models (ResearchItem, StartupOpportunity, WeeklyBriefing, ProductBlueprint, FounderProfile, SkillAssessment, IdeaVaultItem, GlobalProblem, DiscoveredItem, AgentJob, DiscoveryCycle, TechFramework, TechResource, TrendingItem, DashboardMetric, SystemConfig, KnowledgeGraph entities/chunks, ResearchDocument, etc.)
│   ├── agent/
│   │   ├── agent.py               # AutonomousAgent (plan → execute → observe loop, tool registry, synthesis)
│   │   ├── planner.py             # LLM-powered task decomposition
│   │   ├── memory.py              # ResearchMemory (in-memory findings + sources per session)
│   │   ├── schemas.py             # AgentResult, AgentStatus, ToolCall, ResearchPlan, SourceRecord
│   │   ├── tools.py               # DatabaseTools (search_by_keyword, search_by_category, get_item_details, list_categories, top_by_score) + ToolRegistry
│   │   ├── orchestration/
│   │   │   ├── orchestrator.py    # Multi-agent Orchestrator (parallel/sequential, shared memory, KB persistence, evidence validation, synthesis)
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
│   │   ├── routes.py              # REST routes (73 route decorators across Founder OS, autonomous, KB, agent, workflow, content)
│   │   └── schemas.py             # Pydantic request/response models for every endpoint
│   ├── collectors/
│   │   ├── github.py              # GitHub repository search (topic-based, created:>=RESEARCH_DAYS)
│   │   ├── rss.py                 # RSS feed ingestion (React Native, Hugging Face, n8n, etc.)
│   │   ├── arxiv.py               # arXiv paper search (cs.AI, cs.CL, cs.LG, cs.SE, agent/automation queries)
│   │   └── problem_radar.py       # Live pain-point scraper (HN Algolia, Reddit RSS, GitHub Issues, App Store, StackOverflow, Dev.to) with keyword severity scoring
│   ├── autonomous/
│   │   ├── scheduler.py           # APScheduler (5-min discovery cycles + Monday 08:00 weekly briefing)
│   │   ├── job_queue.py           # Persistent SQLite job queue (claim/complete/fail/retry/stale recovery)
│   │   ├── worker.py              # JobWorker (category collectors: github, mcp_skills, ai_models, datasets, arxiv, developer_tools, react_native, open_source, ai_automation)
│   │   ├── coordinator.py         # DiscoveryCoordinator (cycle lifecycle, enqueues 9 category jobs per cycle)
│   │   ├── discovery_manager.py   # Dedup, 5-factor scoring (relevance/novelty/technical/maturity/application), storage
│   │   └── recommendation.py      # RecommendationEngine (high_priority / worth_investigating / keep_in_kb / low_priority)
│   ├── knowledge_base/
│   │   ├── storage.py             # KnowledgeBaseStore (documents + chunks CRUD)
│   │   ├── retrieval.py           # HybridRetriever (pure-Python BM25 + cosine vector + Reciprocal Rank Fusion)
│   │   ├── reranker.py            # CrossEncoderReranker (pluggable lexical reranker)
│   │   ├── embeddings.py          # OllamaEmbeddingProvider (nomic-embed-text via /api/embed)
│   │   ├── vector_store.py        # SqliteVectorStore (in-DB cosine similarity, no ChromaDB dependency)
│   │   ├── kgraph.py              # KnowledgeGraph (entity/relationship CRUD, BFS path finding, neighbor traversal)
│   │   ├── memory_retrieval.py    # MemoryRetriever (prior research context for specialists)
│   │   ├── refresh.py             # KnowledgeRefresher (stale-doc detection, missing-embedding report)
│   │   └── models.py              # ResearchDocument, DocumentChunk, KnowledgeGraphEntity, KnowledgeGraphRelationship
│   ├── llm/
│   │   ├── ollama_client.py       # OllamaClient (chat API, analyze(), generate_json(), availability check)
│   │   ├── prompts.py             # SYSTEM_PROMPT + ANALYSIS_PROMPT_TEMPLATE (structured research analysis)
│   │   └── schemas.py             # ResearchAnalysis, IntelligenceResult (Pydantic)
│   ├── monitoring/
│   │   ├── evaluator.py           # Evaluator (test suite: source accuracy, empty handling, duplicates, citations, category filtering, efficiency, min sources)
│   │   └── metrics.py             # MetricsCollector (run lifecycle, step/tool/source-quality metrics, summaries)
│   ├── services/
│   │   ├── intelligence.py        # IntelligenceProcessor (batch LLM analysis of pending research items)
│   │   ├── reports.py             # Daily intelligence report generation (top discoveries, GitHub repos, papers, tools, by category)
│   │   ├── startup_intelligence.py# StartupIntelligenceService (opportunity scanning, weekly briefing, founder data seeding)
│   │   ├── idea_validation.py     # IdeaValidationService (idea seeding, validation, problem matching, promotion to StartupOpportunity)
│   │   ├── tech_frameworks.py     # Tech Frameworks Directory service (DB-backed, seeded from JSON)
│   │   └── content_service.py     # Content service (tech resources, trending items, dashboard metrics, problem filters, KG graph, system config)
│   └── data/                      # JSON seed files (tech_frameworks, tech_resources, trending_items, dashboard_metrics, ideas, kg_entities, kg_relationships, system_config, tech_resources)
├── frontend/                      # React dashboard (Vite, React 18, no UI framework — custom CSS design system)
│   ├── src/
│   │   ├── App.jsx                # Shell: sidebar, header, bottom ticker, tab router, auth banner, scheduler controls, polling telemetry
│   │   ├── main.jsx
│   │   ├── components/
│   │   │   ├── layout/            # Sidebar, Header, BottomTicker
│   │   │   ├── common/            # TechFrameworksDirectory, ErrorBoundary, charts (Sparkline, LineChart, DonutChart), Icons, Pagination
│   │   │   └── overview/          # KpiCards, QuickBrainstormBar, WeeklyBriefingHero
│   │   ├── pages/                 # Overview, Discoveries, Trending, ModelsDatasets, ResearchPapers, SkillsMCP, Brainstorming, Feasibility, KnowledgeGraph, ActivityMetrics, Settings, StartupStudio, ProductLab, GrowthCenter, IdeaVault, ProblemRadar
│   │   ├── services/api.js        # Centralized API client (localStorage API key, X-API-Key header, 401 handler)
│   │   └── styles/theme.css       # OLED dark-mode design system (CSS variables, Inter font, 4/8dp spacing)
│   ├── index.html
│   ├── vite.config.js             # Vite dev server (port 5173), /api proxy to http://localhost:8000 with API key injection
│   ├── package.json
│   └── dist/                      # Production build output
├── docker-compose.yml             # PostgreSQL 18 service (port 5433)
├── requirements.txt               # Python dependencies (fastapi, uvicorn, sqlalchemy, apscheduler, pydantic, httpx, feedparser, psycopg, python-dotenv)
├── .env.example                   # Environment variable template
├── .env                           # Local environment (gitignored)
├── research.db                    # Default SQLite database
└── logs/                          # Application log output
```

---

## Installation

**Prerequisites:** Python 3.10+ (tested on 3.10, 3.11, 3.12, 3.13) and Node.js 18+.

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
# Edit .env with your settings (see Environment variables section below)

# Initialize the database (creates tables, runs migrations, seeds catalog data)
python -c "from app.database.db import create_tables; create_tables()"
```

### Frontend

```bash
cd frontend
npm install          # or yarn install
npm run dev          # Vite dev server (http://localhost:5173)
npm run build        # production build (outputs to dist/)
npm run preview      # preview production build
cd ..
```

### Run the backend server

```bash
uvicorn app.api.server:app --reload
```

Server runs on `http://localhost:8000` by default (configurable via `HOST` / `PORT`).

Open the frontend at `http://localhost:5173` — it proxies `/api` calls to the backend.

---

## Environment Variables

Copy `.env.example` to `.env` and adjust as needed.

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
| `LLM_PROVIDER` | `hosted` | Default active runtime (`hosted` for Infospica Cloud, `local` for System Ollama) |
| `HOSTED_OLLAMA_BASE_URL` | `https://chatbot.infospica.in` | Infospica Cloud endpoint (OpenAI `/v1` capability) |
| `HOSTED_OLLAMA_MODEL` | `gemma-4-12b-it` | Default model on Infospica Cloud |
| `HOSTED_PROTOCOL` | `openai` | Protocol for cloud runtime (`openai` or `ollama`) |
| `LOCAL_OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | Local machine Ollama endpoint |
| `LOCAL_OLLAMA_MODEL` | `llama3.1:8b` | Default model on Local System Ollama |
| `LOCAL_PROTOCOL` | `ollama` | Protocol for local runtime (`ollama` or `openai`) |
| `OLLAMA_BASE_URL` | `https://chatbot.infospica.in` | Active LLM endpoint |
| `OLLAMA_MODEL` | `gemma-4-12b-it` | Active LLM model |
| `OLLAMA_API_KEY` | `""` | Optional Bearer token for the configured endpoint; separate from the app's `API_KEY` |
| `HOSTED_OLLAMA_API_KEY` / `LOCAL_OLLAMA_API_KEY` / `CUSTOM_OLLAMA_API_KEY` | `""` | Optional endpoint-specific Bearer tokens; preferred over the shared `OLLAMA_API_KEY` |

> **Security:** Never commit real secrets. Do not include actual `GITHUB_TOKEN` or `API_KEY` values in version control. `.env` is gitignored.

### Dual LLM Setup: Infospica Cloud (OpenAI v1) vs Local System Ollama

The system natively supports two configured profiles with protocol auto-detection:
1. **Infospica Cloud AI (`https://chatbot.infospica.in`)**: High-throughput cloud inference via standard OpenAI API (`/v1/models`, `/v1/chat/completions`) with `gemma-4-12b-it`.
2. **Local System Ollama (`http://localhost:11434`)**: Completely local, private, and offline inference (`llama3.1:8b`) with local embeddings (`nomic-embed-text`).

You can choose your provider in three ways:
- **In `.env`**: Set `LLM_PROVIDER=hosted` or `LLM_PROVIDER=local`.
- **In Web Dashboard**: Under **Settings > AI Model & Runtime Setup**, view live connectivity status for both endpoints, choose models, and switch with a single click. In **Brainstorming**, toggle the runtime pill (`[☁️ Infospica]` / `[💻 Local Ollama]`) dynamically per-query!
- **In CLI**: Pass `--provider hosted` or `--provider local`, or choose interactively at startup.

---

## LLM Provider Selection at Startup

When you run an LLM-dependent CLI command (`--agent`, `--workflow`, `--orchestrate`, `--intelligence`, `--evaluate`, `--autonomous`, or `--report`), the app prompts you to choose the LLM provider **unless** you pass `--provider`:

```bash
# Interactive prompt (shows clean numbered menu with Infospica Cloud vs Local Ollama)
python -m app.main --agent --objective "Research local AI agent frameworks"

# Force Infospica Cloud AI
python -m app.main --agent --objective "..." --provider hosted --model qwen2.5:14b

# Force Local System Ollama
python -m app.main --agent --objective "..." --provider local --model llama3.1:8b

# Custom endpoint
python -m app.main --agent --objective "..." --provider custom --base-url "http://custom:11434" --model "llama3.1:8b"
```

Custom endpoints must implement the Ollama API routes used by this application. Configure endpoint-specific credentials with `CUSTOM_OLLAMA_API_KEY`; OpenAI-compatible endpoints without Ollama routes are not supported.

### Option 1 — Local system LLM (Ollama)

If you choose **local**, the app:

1. Checks that Ollama is reachable at `LOCAL_OLLAMA_BASE_URL` (`http://localhost:11434`).
2. Discovers locally installed models via `/api/tags` and `ollama list`.
3. Lets you pick a model from the list (e.g. `llama3.1:8b`), or keep the configured one.

Make sure Ollama is running and the model is pulled before starting:

```bash
ollama serve
ollama pull llama3.1:8b
```

Example `ollama list` output:

```
NAME                       ID              SIZE      MODIFIED     
llama3.1:8b                46e0c10c039e    4.9 GB    2 months ago
nomic-embed-text           ...             ...         ...
```

### Option 2 — Hosted endpoint (Ollama-compatible)

For the hosted profile, configure:

- **Base URL** — an endpoint that implements the Ollama routes used by this app (`/api/tags`, `/api/chat`, and `/api/embed`). An OpenAI-compatible endpoint alone is not sufficient.
- **Model name** — the model identifier served by that endpoint
- **Endpoint token** (optional) — set `OLLAMA_API_KEY`; requests send it as a Bearer token

CLI custom endpoint settings apply for the current process. The API only permits configured profiles and rejects per-request endpoint overrides to limit server-side request forgery risk.

The selection is logged at startup so you can confirm which provider is active.

---

## CLI (`app/main.py`)

Run orchestrated research:

```bash
python -m app.main --orchestrate --objective "Research local AI agent frameworks for Ollama deployment"
```

Limit to specific specialists (comma-separated):

```bash
python -m app.main --orchestrate --objective "..." --specialists ai_llm,agentic_ai
```

Run a single autonomous agent:

```bash
python -m app.main --agent --objective "Compare LangGraph vs CrewAI for multi-agent workflows"
```

Run a workflow:

```bash
# Technology discovery
python -m app.main --workflow technology_discovery --objective "Emerging MCP server tools"

# Framework comparison
python -m app.main --workflow framework_comparison --objective "Local LLM serving frameworks" --criteria "architecture, tool-calling, memory, deployment"
```

Run evaluation suite:

```bash
python -m app.main --evaluate
```

View knowledge base stats:

```bash
python -m app.main --kb-stats
```

Run research collection once:

```bash
python -m app.main --once
```

Schedule daily collection (8 AM):

```bash
python -m app.main --schedule
```

Run LLM intelligence processing on pending items:

```bash
# One batch (default 10)
python -m app.main --intelligence

# Process all pending items
python -m app.main --intelligence --all
```

Generate daily intelligence report:

```bash
python -m app.main --report
```

Run autonomous discovery engine (scheduler + job workers):

```bash
python -m app.main --autonomous
```

### CLI Flags Summary

| Flag | Description |
|---|---|
| `--once` | Execute research collection once |
| `--schedule` | Run collection daily at 08:00 (APScheduler) |
| `--intelligence` | Run LLM intelligence processing on pending items |
| `--all` | Process all pending items (with `--intelligence`) |
| `--report` | Generate daily intelligence report |
| `--agent` | Run autonomous research agent (requires `--objective`) |
| `--workflow` | Run a workflow (`technology_discovery` / `framework_comparison`, requires `--objective`) |
| `--criteria` | Optional comparison criteria (with `--workflow framework_comparison`) |
| `--evaluate` | Run evaluation suite and print reliability report |
| `--orchestrate` | Run multi-agent orchestrator with specialist agents (requires `--objective`) |
| `--specialists` | Comma-separated specialist types (with `--orchestrate`) |
| `--kb-stats` | Show knowledge base statistics |
| `--autonomous` | Run autonomous discovery engine (scheduler + workers) |
| `--objective` | Research objective for agent/workflow/orchestrate |

### Specialist Types

`ai_llm`, `agentic_ai`, `react_native`, `developer_tools`, `open_source`, `general`

Invalid specialist strings are ignored; valid ones are normalized automatically.

---

## API Endpoints

All API routes are mounted under `/api`. The FastAPI interactive docs are available at `/docs` and `/redoc`.

### Health & System

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Health check + Ollama availability |
| `GET` | `/api/kg/graph` | Knowledge graph nodes & edges |
| `GET` | `/api/config/{key}` | Get system config value |
| `POST` | `/api/config` | Create system config |
| `PATCH` | `/api/config/{key}` | Update system config |
| `DELETE` | `/api/config/{key}` | Delete system config |

### Agent

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/agent/run` | Run a single autonomous agent |

**Request:** `{ "objective": "string" }`

### Workflows

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/workflow/run` | Run a workflow (`technology_discovery` / `framework_comparison`) |

**Request:** `{ "workflow_type": "string", "objective": "string", "criteria": "string?" }`

### Orchestration (Multi-Agent)

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/orchestrate/run` | Run multi-agent orchestration |

**Request:** `{ "objective": "string", "specialists": "string?", "parallel": bool }`

Research agent and orchestration runs share a 120-second execution deadline across planning, specialist work, tools, and synthesis. If the deadline expires, completed findings are returned as a partial result. Scraped web and repository content is marked as untrusted source data in model prompts.

### Knowledge Base (RAG)

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/kb/search` | Hybrid search (BM25 + vector + RRF rerank) |
| `GET` | `/api/kb/stats` | Knowledge base statistics |
| `GET` | `/api/kb/documents` | List stored research documents |

**Search request:** `{ "query": "string", "top_k": int, "category": "string?" }`

### Evaluation

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/evaluate/run` | Run evaluation test suite |

### Autonomous Engine

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/autonomous/start` | Start autonomous scheduler |
| `POST` | `/api/autonomous/stop` | Stop autonomous scheduler |
| `GET` | `/api/autonomous/status` | Scheduler status + job counts |
| `GET` | `/api/autonomous/jobs` | List jobs (filter by status, worker_type) |
| `POST` | `/api/autonomous/process` | Process a single job |
| `GET` | `/api/autonomous/discoveries` | Top discovered items |
| `GET` | `/api/autonomous/recommendations` | Recommendations (filter by level) |
| `GET` | `/api/autonomous/cycles` | Discovery cycle history |

### Content Catalog (DB-backed, seedable)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/frameworks` | List tech frameworks + categories |
| `GET` | `/api/frameworks/{id}` | Get single tech framework |
| `POST` | `/api/frameworks` | Create tech framework |
| `PATCH` | `/api/frameworks/{id}` | Update tech framework |
| `DELETE` | `/api/frameworks/{id}` | Delete tech framework |
| `GET` | `/api/content/tech-resources` | List AI models, datasets, benchmarks |
| `POST` | `/api/content/tech-resources` | Create tech resource |
| `PATCH` | `/api/content/tech-resources/{id}` | Update tech resource |
| `DELETE` | `/api/content/tech-resources/{id}` | Delete tech resource |
| `GET` | `/api/content/trending` | List trending repos & topics |
| `POST` | `/api/content/trending` | Create trending item |
| `PATCH` | `/api/content/trending/{id}` | Update trending item |
| `DELETE` | `/api/content/trending/{id}` | Delete trending item |
| `GET` | `/api/content/dashboard-metrics` | Dashboard KPI / chart metrics |
| `POST` | `/api/content/dashboard-metrics` | Create dashboard metric |
| `PATCH` | `/api/content/dashboard-metrics/{name}` | Update dashboard metric |
| `DELETE` | `/api/content/dashboard-metrics/{name}` | Delete dashboard metric |
| `GET` | `/api/content/problem-categories` | Distinct problem categories |
| `GET` | `/api/content/problem-sources` | Distinct problem sources |

### Founder OS — Startup Intelligence

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/startup/opportunities` | List startup opportunities (filter by status, min_score) |
| `POST` | `/api/startup/opportunities/scan` | Scan research for new opportunities |
| `GET` | `/api/startup/opportunities/{id}` | Get single opportunity |
| `PATCH` | `/api/startup/opportunities/{id}/status` | Update opportunity status |
| `GET` | `/api/startup/briefings` | List weekly briefings |
| `GET` | `/api/startup/briefings/latest` | Get latest weekly briefing (auto-generates if none) |
| `POST` | `/api/startup/briefings/generate` | Generate weekly briefing |
| `GET` | `/api/product/blueprints` | List product blueprints |
| `POST` | `/api/product/blueprints` | Create product blueprint |
| `GET` | `/api/product/blueprints/{id}` | Get single blueprint |

### Founder OS — Growth (Founder Profile & Skill Matrix)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/growth/profile` | Get founder profile |
| `PUT` | `/api/growth/profile` | Update founder profile |
| `GET` | `/api/growth/skills` | List skill assessments |
| `PATCH` | `/api/growth/skills/{id}` | Update skill assessment |

### Founder OS — Idea Vault

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/ideas` | List ideas (filter by status, with stats) |
| `POST` | `/api/ideas` | Create idea |
| `GET` | `/api/ideas/{id}` | Get idea detail |
| `PATCH` | `/api/ideas/{id}` | Update idea |
| `DELETE` | `/api/ideas/{id}` | Delete idea |
| `POST` | `/api/ideas/{id}/validate` | Run AI validation on idea |
| `POST` | `/api/ideas/{id}/promote` | Promote validated idea to StartupOpportunity |

### Founder OS — Global Problem Radar

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/problems` | List global problems (filter by category, source, min_score) |
| `POST` | `/api/problems` | Create manual problem |
| `POST` | `/api/problems/scan` | Trigger live problem scan |
| `GET` | `/api/problems/{id}` | Get problem detail |
| `PATCH` | `/api/problems/{id}` | Update problem (recomputes composite pain score) |

---

## Frontend Pages

The React dashboard (Vite, port 5173) includes:

| Page | Purpose |
|---|---|
| **Overview** | Command Center with KPI cards, scheduler controls, job processing, quick brainstorm, weekly briefing hero |
| **Discoveries** | Top discovered items across categories with source validity |
| **Trending** | Trending repositories and topics |
| **Models & Datasets** | AI models, datasets, and benchmarks catalog |
| **Research Papers** | arXiv research papers from the knowledge base |
| **Skills & MCP** | Skills matrix and Model Context Protocol skills |
| **Brainstorming** | Founder brainstorming conversation with feasibility generation |
| **Feasibility** | Technical feasibility assessment |
| **Knowledge Graph** | Entity relationship graph visualization |
| **Activity Metrics** | Discovery cycles, job queue activity, telemetry charts |
| **Settings** | API authentication, health, scheduler control |
| **Startup Studio** | Startup opportunities, scanning, status management |
| **Product Lab** | Product blueprints (MVP architecture, tech stack, roadmap) |
| **Growth Center** | Founder profile and personal skill matrix |
| **Idea Vault** | Founder idea bank with validation and promotion |
| **Problem Radar** | Global consumer/developer pain points |

The frontend proxies `/api` to `http://localhost:8000`. Ensure the FastAPI backend is running before using live data.

---

## Tech Frameworks Directory

The directory (`frontend/src/components/common/TechFrameworksDirectory.jsx`) is fully dynamic: it fetches frameworks from `GET /api/frameworks` at render time. The backend source of truth is the `tech_frameworks` database table, seeded once from `app/data/tech_frameworks_seed.json` (no hardcoded data in code, no frontend fallback). Frameworks can be added/updated/deleted directly via the API without redeploying the frontend.

Available categories: `Agentic AI`, `Local LLM Serving`, `Model Context Protocol`, `Vector & RAG`, `Mobile & React Native`, `Backend & Web`.

---

## Knowledge Base (RAG)

- **Storage**: `ResearchDocument` + `DocumentChunk` tables (SQLite/PostgreSQL)
- **Embeddings**: Ollama `nomic-embed-text` via `/api/embed` (no heavy ML dependencies)
- **Vector store**: In-DB cosine similarity (`SqliteVectorStore`) — no ChromaDB/Pinecone required
- **Hybrid search**: Pure-Python BM25 + vector search combined with Reciprocal Rank Fusion (RRF)
- **BM25 cache**: Tokenized chunks and BM25 indexes are cached per process and database/category; knowledge-base document or chunk writes invalidate the cache
- **Chunking**: Stored research is split into up to 500-character chunks with 100-character overlap, favoring paragraph and sentence boundaries
- **Reranking**: Pluggable `CrossEncoderReranker` (default lexical scorer)
- **Knowledge graph**: Entities + directed relationships with BFS path finding (`/api/kg/graph`)
- **Memory retrieval**: Specialists query prior research before executing (`MemoryRetriever`)
- **Refresh**: `KnowledgeRefresher` flags stale documents (>90 days) and missing embeddings

CLI: `python -m app.main --kb-stats`

---

## Autonomous Execution Engine

- **Scheduler** (`AutonomousScheduler`): APScheduler `BackgroundScheduler`
  - Discovery cycle every 300 seconds (5 minutes) — enqueues 9 category collection jobs
  - Weekly Founder Briefing every Monday at 08:00 (timezone-aware)
- **Job Queue** (`JobQueue`): `agent_jobs` table in the configured database. Claims use row locking where supported and a conditional status update; retries are capped at 3, and workers periodically recover jobs running longer than 600 seconds.
- **Worker** (`JobWorker`): Uses GitHub search for MCP servers, developer tools, React Native, and active open-source repositories; Hugging Face Hub APIs for text-generation models and datasets; arXiv for papers; and n8n/LangChain RSS feeds for AI automation. Public source APIs may return empty results or rate-limit requests.
- **Discovery Manager**: Dedup by `external_id` + `source`, 5-factor scoring (relevance 30% / novelty 20% / technical usefulness 20% / maturity 15% / application value 15%); novelty uses an age-normalized GitHub star-count proxy, not a time-series star-growth measurement. Recommendation levels: `high_priority` ≥85, `worth_investigating` ≥70, `keep_in_kb` ≥50, `low_priority` <50.
- **Coordinator**: `DiscoveryCoordinator` aggregates cycle counts and marks the cycle complete after all nine category jobs reach a terminal state.

CLI: `python -m app.main --autonomous`

API: `POST /api/autonomous/start`, `GET /api/autonomous/status`, etc.

---

## Founder OS

### Startup Intelligence
- Scans completed, high-scoring `ResearchItem`s and generates `StartupOpportunity` records with 4-axis scoring (technical feasibility, market opportunity, cost feasibility, differentiation) and weighted overall score
- LLM-powered or heuristic fallback generation
- Weekly briefing: top 3 technologies, top 3 opportunities, 1 recommended MVP blueprint, 1 skill focus
- Endpoints: `/api/startup/opportunities`, `/api/startup/briefings`, `/api/product/blueprints`

### Idea Vault & Validation
- Persistent idea bank (`IdeaVaultItem`) seeded from `app/data/ideas_seed.json`
- AI validation with demand/feasibility/market/founder-fit scores, verdict, MVP action plan, risks, and pivot suggestion
- Heuristic fallback validator when Ollama is unavailable
- Matches ideas against global problems; 1-click promotion to `StartupOpportunity`
- Endpoints: `/api/ideas`, `/api/ideas/{id}/validate`, `/api/ideas/{id}/promote`
- Validated and promoted ideas can own MVP milestones and tasks through `/api/ideas/{id}/milestones`, `/api/mvp/milestones/{id}`, and `/api/mvp/tasks/{id}`.
- Startup Studio includes an MVP execution tracker; milestones and tasks have status, priority (tasks), and optional due dates.

### Discovery Feedback & Report Exports
- Discoveries and startup opportunities support thumbs-up/down feedback, persisted on their records.
- Scoring weights begin with documented baseline factors and adapt conservatively after at least five ratings containing both vote types; each factor's adjustment is bounded.
- Feedback endpoints: `PUT /api/autonomous/discoveries/{id}/feedback` and `PUT /api/startup/opportunities/{id}/feedback`.
- Weekly briefings, Product Lab blueprints, and Feasibility reports provide Markdown download and a print dialog for saving as PDF.

### Global Problem Radar
- Live crawler across Hacker News (Algolia), Reddit RSS, GitHub Issues, Apple App Store reviews, Stack Overflow, Dev.to
- Pain-language severity heuristics and engagement-based frequency signals (votes, comments, views, and review volume where exposed by the source), plus cross-domain category detection (Healthcare, Fintech, Real Estate, Education, Retail, AI Workflow, DevTools, SaaS, Consumer)
- Composite pain score = (severity×0.4 + frequency×0.3 + commercial×0.3) × 10; this remains a heuristic and is not yet calibrated against feedback.
- Strict URL/title deduplication; offline fallback dataset for sandbox testing
- Endpoints: `/api/problems`, `/api/problems/scan`

### Growth Center
- `FounderProfile`: name, title, bio, target domains, primary goals, weekly hours
- `SkillAssessment`: category, skill name, proficiency/target levels, notes, actionable recommendations
- Seeded with initial founder data across AI/LLM Engineering, Agentic AI, Backend Systems, Frontend, Startup Strategy
- Endpoints: `/api/growth/profile`, `/api/growth/skills`

---

## Evaluation

The `Evaluator` runs a test suite scoring agent/workflow runs on:
- Source accuracy (valid URL + title)
- Empty-result handling
- Duplicate prevention
- Citation traceability
- Category filtering
- Multi-step execution efficiency
- Minimum sources met

CLI: `python -m app.main --evaluate`
API: `POST /api/evaluate/run`

---

## Running with PostgreSQL (Docker)

```bash
# Start PostgreSQL
docker-compose up -d postgres

# Set DATABASE_URL in .env
DATABASE_URL="postgresql+psycopg://research_user:research_password@localhost:5433/tech_research"

# The app auto-creates tables, runs migrations, and seeds catalog data on startup
uvicorn app.api.server:app --reload
```

The `docker-compose.yml` maps host port `5433` to container `5432` with database `tech_research`, user `research_user`, password `research_password`.

---

## Default Models

- **Chat model**: determined by `LLM_PROVIDER` / `OLLAMA_MODEL` (the provided `.env.example` selects hosted `qwen2.5:14b`; local profile defaults to `llama3.1:8b`)
- **Embedding model**: `nomic-embed-text` (via Ollama, `OllamaEmbeddingProvider`)

Ensure the selected endpoint is reachable and the configured chat and embedding models are available before using LLM-dependent features. For local Ollama, run `ollama serve` and pull the required models.

---

## License

MIT
