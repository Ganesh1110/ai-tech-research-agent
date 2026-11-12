# Backend Queue Stalled Issue (Top Priority)

**Observed:** Scheduler shows "Active" with multiple running discovery cycles (`113` total cycles, all `status='running'`, `items_collected=0`) and `1,012` pending jobs (`1,017` total = `113 × 9` jobs per cycle; only `5` historical jobs ever completed).

### Root-Cause Diagnosis (Read-Only Inspection)

1. **Where `JobWorker` runs (CLI only, not uvicorn/API):**
   - Only `python -m app.main --autonomous` instantiates a `JobWorker()` and runs `worker.run_forever(max_jobs=5)` in a loop (`app/main.py:1118-1156`).
   - `uvicorn` / FastAPI (`app/api/server.py:16-87`) has no lifespan hook or background worker loop. The only API job execution is single-shot manual `POST /api/autonomous/process` → `JobWorker().process_next()` (`app/api/routes.py:1916-1933`).
2. **What `POST /api/autonomous/start` starts (scheduler only):**
   - `autonomous_start()` (`app/api/routes.py:1812-1835`) only starts `AutonomousScheduler.start()` (`app/autonomous/scheduler.py:47-85`).
   - Every `300s`, `_run_discovery_cycle()` (`app/autonomous/scheduler.py:104-126`) calls `coordinator.start_cycle()` + `coordinator.enqueue_collection_jobs(cycle.id)`, inserting 9 `pending` `AgentJob` rows per cycle with no worker running to consume them.
3. **Where `JobQueue.recover_stale_jobs()` is called:**
   - Only inside `JobWorker.process_next()`, throttled to every 60s (`app/autonomous/worker.py:64-71`). Because no `JobWorker` loop runs under uvicorn/API mode, stale-job recovery is never triggered automatically either. *(Method implementation: `app/autonomous/job_queue.py:297-364`.)*
4. **Why cycles are never marked complete:**
   - `AutonomousScheduler._run_discovery_cycle()` creates cycles in `status="running"` (`app/autonomous/scheduler.py:110`) and only calls `finish_cycle(..., status="failed")` on an enqueue exception (`L122-126`).
   - Normal completion lives in `DiscoveryCoordinator.update_cycle_from_jobs(cycle_id)` (`app/autonomous/coordinator.py:203-234`), which is only invoked after `JobWorker.process_next()` (`app/autonomous/worker.py:100-104`) or `recover_stale_jobs()` (`app/autonomous/job_queue.py:359-363`) and requires `len(jobs) >= len(DISCOVERY_CATEGORIES) and len(terminal) == len(jobs)` (`coordinator.py:229`). With no worker processing jobs, zero jobs become terminal so every cycle stays `running` indefinitely. *(Secondary note: if any source's circuit breaker skips enqueueing via `coordinator.py:158-165`, `len(jobs) < len(DISCOVERY_CATEGORIES)` would also block finalization.)*
5. **Runtime verification note:**
   - Not verified whether a separate `python -m app.main --autonomous` process was running earlier when the 5 completed jobs executed; static code paths and current DB row counts (`1,012` pending / `5` completed / `113` unfinalized cycles) are directly verified.

### Backlog: Server-Side Summary Stats Endpoint

- **Need:** Expose a lightweight stats endpoint with true database totals (total `discovered_items` + per-source breakdown, total `discovery_cycles`, and `agent_jobs` counts by status) so UI KPIs and ticker labels can show exact counts (`133`, `113`) instead of capped `50+` / `20+` indicators.

**Database statistics (generated on 2026-11-11):**

### Agent Jobs Status

| status    | count |
|-----------|-------|
| completed | 5 |
| pending   | 1012 |

### Recent Discovery Cycles (last 20)

| id | status | items_collected | started_at |
|----|--------|-----------------|------------|
| 113 | running | 0 | 2026-11-11 06:27:42.032951 |
| 112 | running | 0 | 2026-11-11 06:22:42.035907 |
| 111 | running | 0 | 2026-11-11 06:17:42.032668 |
| 110 | running | 0 | 2026-11-11 06:12:42.035270 |
| 109 | running | 0 | 2026-11-11 06:07:42.032310 |
| 108 | running | 0 | 2026-11-11 06:02:42.036503 |
| 107 | running | 0 | 2026-11-11 05:57:42.032626 |
| 106 | running | 0 | 2026-11-11 05:52:42.033940 |
| 105 | running | 0 | 2026-11-11 05:47:42.037233 |
| 104 | running | 0 | 2026-11-11 05:42:42.029979 |
| 103 | running | 0 | 2026-11-11 05:37:42.034750 |
| 102 | running | 0 | 2026-11-11 05:32:42.041381 |
| 101 | running | 0 | 2026-11-10 11:37:52.032066 |
| 100 | running | 0 | 2026-11-10 11:32:52.029378 |
| 99  | running | 0 | 2026-11-10 11:27:52.030242 |
| 98  | running | 0 | 2026-11-10 11:22:52.026622 |
| 97  | running | 0 | 2026-11-10 11:17:52.033707 |
| 96  | running | 0 | 2026-11-10 11:12:52.026390 |
| 95  | running | 0 | 2026-11-10 11:07:52.025801 |
| 94  | running | 0 | 2026-11-10 11:02:52.027521 |

**Impact:** Front‑end UI shows an active scheduler but no progress, misleading users. Backend workers appear stalled.

**Suggested Front‑end Action:** Add a warning banner in Activity Metrics (and Overview) when the scheduler is active but `items_collected` remains zero for recent cycles.

---

# Backend Quality Issues Found During UI Work

> Observed via read-only queries against `research.db` and API inspection during frontend restyling. No backend logic or database rows were modified.

## 1. Discovery Source Skew (`discovered_items`)

- **Observation:** Of `133` total rows in `discovered_items`, `121` (`91.0%`) come from GitHub (`64`) and arXiv (`57`), while two categories contain only `1` item each (`ai_models`: `1`, `mcp_skills`: `1`), and `huggingface` has `10`.
- **Exact DB aggregate query result:**
  ```text
  [('github', 64), ('arxiv', 57), ('huggingface', 10), ('ai_models', 1), ('mcp_skills', 1)]
  ```
- **API vs UI pagination context:** `GET /api/autonomous/discoveries?limit=50` returns the latest `50` items (e.g. `44 arxiv · 6 github` in recent testing) without a total-database breakdown field (`count` is `len(items)`), so the frontend labels these counts explicitly as the latest `50`-item window until a dedicated aggregate count endpoint is exposed.
- **Related audit gap:** Matches audit **F03** (placeholder/under-populated collectors for non-GitHub/arXiv sources).

## 2. Templated / Boilerplate `startup_opportunities` Records

- **Observation:** Top-scored rows in `startup_opportunities` share near-identical template-stamped titles (`"Autonomous <Title> Studio"`), identical `value_proposition` strings (`"Production-grade automation solution for automated engineering workflows"` / `"developer tools solution"`), and boilerplate `problem_statement` prefixes (`"Teams building <Category> face high engineering overhead, manual tuning, and integration friction when deploying <raw title>."`).
- **Exact verbatim records from `research.db` (`startup_opportunities`, ordered by score desc):**
  ```json
  [
    [
      3,
      "Autonomous Adaptation of Computer Use Studio",
      "Production-grade automation solution for automated engineering workflows",
      "Teams building automation face high engineering overhead, manual tuning, and integration friction when deploying Adaptation of Computer Use Agents to New Software with User Manuals.",
      89,
      "discovered"
    ],
    [
      2,
      "Autonomous TESS LLM-guided Translation Exploration Studio",
      "Production-grade automation solution for automated engineering workflows",
      "Teams building Automation face high engineering overhead, manual tuning, and integration friction when deploying TESS: LLM-guided Translation, Exploration, Simulation, and Search for Embodied Task Planning.",
      89,
      "discovered"
    ],
    [
      1,
      "Autonomous HELIX HEterogeneous LLM Inference Studio",
      "Production-grade developer tools solution for automated engineering workflows",
      "Teams building Developer Tools face high engineering overhead, manual tuning, and integration friction when deploying HELIX: HEterogeneous LLM Inference with FleXible and Fine-Grained Partitioning.",
      88,
      "discovered"
    ]
  ]
  ```

## 3. Discovery Score Calibration (`discovered_items` — arXiv vs GitHub)

- **Observation:** Across the latest `50` discoveries returned by `GET /api/autonomous/discoveries?limit=50` (`44` `arxiv` + `6` `github`), the UI reports an average score of **`37/100`** and **`0` breakthroughs (`>= 90`)** (`0` high impact `>= 80`).
- **Interpretation:** Scoring appears poorly calibrated / systematically compressed for arXiv papers (88% of the latest window), preventing high-relevance research papers from crossing the `>= 80` high-impact or `>= 90` breakthrough thresholds.

## 4. Historical Placeholder `discovered_items` Rows (`ai_models` & `mcp_skills`)

- **Observation (Read-Only Query on `research.db`):** Two existing rows in `discovered_items` originated from the pre-`ccadaf5` (`2026-11-07`) hard-coded placeholder collectors rather than live API fetches (preserved untouched, not deleted):

  | id | source | category | title | external_id / url | overall_score | recommendation_level | first_seen_at |
  |---|---|---|---|---|---|---|---|
  | `65` | `mcp_skills` | `mcp_skills` | `MCP Server Registry` | `https://github.com/modelcontextprotocol/servers` | `9.0` | `low_priority` | `2026-11-07 12:21:34.581399` |
  | `66` | `ai_models` | `ai_models` | `Qwen2.5-14B` | `https://huggingface.co/Qwen/Qwen2.5-14B` | `5.0` | `low_priority` | `2026-11-07 12:21:35.279324` |

  *(By contrast, the 10 `huggingface` / `datasets` rows `id=67..76` were ingested on `2026-11-09 12:04:54` by the live HuggingFace datasets API collector introduced in `ccadaf5`.)*

- **Proposed Marker for Review (Non-Destructive):**
  - Add `is_sample: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)` to `DiscoveredItem` (plus `ALTER TABLE discovered_items ADD COLUMN is_sample BOOLEAN NOT NULL DEFAULT 0` in `migrate_database()`).
  - Flag known historical placeholder rows (`id IN (65, 66)`, or `source IN ('ai_models', 'mcp_skills')`) with `is_sample = 1` via an explicit cleanup/backfill flag (`--mark-samples` or reviewed migration step) rather than deleting historical rows or losing linked `discovery_scores` / `recommendations` foreign keys.
  - Default `GET /api/autonomous/discoveries` and dashboard KPIs to `is_sample = False` (with an optional `?include_samples=true` query toggle) so UI metrics reflect live discoveries only.

## 5. Missing `category_outcomes` Timestamps (`last_success_at` & Cycle-Level `finished_at`)

- **Observation (`GET /api/autonomous/status` & `GET /api/autonomous/cycles`):**
  1. In `/api/autonomous/status`, `category_outcomes[category]` exposes a single `finished_at` timestamp (latest attempt) and omits `last_success_at`. When a collector category is currently in `failed` state, the UI can display when the latest attempt failed, but cannot also show when that category last succeeded.
  2. In `/api/autonomous/cycles`, `category_outcomes` entries include `status`, `worker_type`, `job_id`, `duration_seconds`, `collected`, `new`, and `error`, without per-category `finished_at` (only cycle-level `finished_at` is returned).
- **Recommended Backend Addition:**
  - Include `last_success_at: Optional[str]` in `JobQueue.get_category_last_outcomes()` (and `category_outcomes` entries on `/api/autonomous/status`).
  - Include per-category `finished_at: Optional[str]` in cycle-level `category_outcomes` returned by `/api/autonomous/cycles`.



