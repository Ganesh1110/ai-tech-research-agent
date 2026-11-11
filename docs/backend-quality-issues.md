# Backend Queue Stalled Issue (Top Priority)

**Observed:** Scheduler shows "Active" with multiple running discovery cycles but no items collected and a large number of pending jobs. Backend workers are not completing jobs.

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

