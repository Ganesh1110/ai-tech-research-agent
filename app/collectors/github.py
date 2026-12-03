"""GitHub-First Open-Source Technology Intelligence Collector.

Continuously discovers, analyzes, evaluates, and tracks GitHub repositories across
14 core AI and open-source categories using multi-strategy discovery (trending,
recent velocity, new releases, emerging low-star gems, and active updates).
"""

from __future__ import annotations

import logging
import math
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

GITHUB_API = "https://api.github.com/search/repositories"
GITHUB_RELEASES_API = "https://api.github.com/repos"

# 14 Target Discovery Categories for AI & Open-Source
GITHUB_CATEGORIES: Dict[str, Dict[str, Any]] = {
    "ai_llm_apps": {
        "name": "AI & LLM Applications",
        "query": "topic:llm",
        "strategy": "stars",
    },
    "agentic_ai_systems": {
        "name": "Agentic AI & Multi-Agent Systems",
        "query": "topic:ai-agent",
        "strategy": "stars",
    },
    "deep_agents": {
        "name": "Deep Agents and Agent Frameworks",
        "query": "topic:agentic-ai",
        "strategy": "stars",
    },
    "mcp_ecosystem": {
        "name": "MCP Servers and MCP Ecosystem",
        "query": "topic:mcp-server",
        "strategy": "stars",
    },
    "ai_automation": {
        "name": "AI Automation and Workflow Engines",
        "query": "topic:workflow-automation",
        "strategy": "stars",
    },
    "local_llm_inference": {
        "name": "Local LLM Inference and Deployment",
        "query": "topic:local-llm",
        "strategy": "stars",
    },
    "rag_knowledge_graphs": {
        "name": "RAG, Advanced RAG and Knowledge Graphs",
        "query": "topic:rag",
        "strategy": "stars",
    },
    "ai_coding_devtools": {
        "name": "AI Coding Agents and Developer Tools",
        "query": "topic:coding-agent",
        "strategy": "stars",
    },
    "ai_memory_orchestration": {
        "name": "AI Memory, Planning and Orchestration",
        "query": "topic:agent-memory",
        "strategy": "stars",
    },
    "voice_ai": {
        "name": "Voice AI (STT, TTS and Real-Time Voice Agents)",
        "query": "topic:voice-ai",
        "strategy": "stars",
    },
    "computer_use_browser": {
        "name": "Computer Use and Browser Automation",
        "query": "topic:browser-automation",
        "strategy": "stars",
    },
    "mobile_react_native": {
        "name": "React, React Native and Mobile Development",
        "query": "topic:react-native",
        "strategy": "stars",
    },
    "innovative_apps": {
        "name": "Innovative Open-Source Applications",
        "query": "topic:open-source",
        "strategy": "stars",
    },
    "emerging_experimental": {
        "name": "Interesting Experimental and Emerging Projects",
        "query": "topic:developer-tools",
        "strategy": "stars",
    },
    "web_application_tools": {
        "name": "Web Application Tools & SaaS",
        "query": "topic:web-app",
        "strategy": "stars",
    },
    "ui_ux_tools": {
        "name": "UI/UX & Design Systems",
        "query": "topic:ui-library",
        "strategy": "stars",
    },
    "frameworks_runtimes": {
        "name": "Frameworks (JS/TS/PHP/Python)",
        "query": "topic:framework",
        "strategy": "stars",
    },
    "qa_testing_tools": {
        "name": "QA, Selenium & Automated Testing Tools",
        "query": "topic:testing",
        "strategy": "stars",
    },
    "java_ecosystem": {
        "name": "Java & Spring Boot Ecosystem",
        "query": "topic:java language:Java",
        "strategy": "stars",
    },
    "php_ecosystem": {
        "name": "PHP, Laravel & Symfony Ecosystem",
        "query": "topic:php language:PHP",
        "strategy": "stars",
    },
    "python_ecosystem": {
        "name": "Python Frameworks & Libraries",
        "query": "topic:python language:Python",
        "strategy": "stars",
    },
    "ml_deep_learning": {
        "name": "Machine Learning & Deep Learning",
        "query": "topic:deep-learning",
        "strategy": "stars",
    },
    "seo_growth": {
        "name": "SEO, Analytics & Growth Tools",
        "query": "topic:seo",
        "strategy": "stars",
    },
    "devops_cloud": {
        "name": "DevOps, Docker & Cloud Infrastructure",
        "query": "topic:devops",
        "strategy": "stars",
    },
}

def classify_repository(title: str, description: str = "", topics: Optional[List[str]] = None, language: str = "") -> str:
    """Intelligently categorize a repository into granular discovery categories."""
    raw_topics = [str(t).lower() for t in (topics or [])]
    text = f"{title} {description} {' '.join(raw_topics)} {language}".lower()

    if any(t in text for t in ["playwright", "cypress", "selenium", "appium", "testng", "junit", "restassured", "vitest", "jest", "pytest", "unit test", "e2e", "qa automation", "testing-framework", "test runner", "load testing", "locust", "k6", "artillery", "gatling", "mocking", "assertion", "test-automation", "security testing", "penetration testing", "api testing", "postman alternative", "bruno", "hoppscotch", "fuzzing", "regression testing", "testing-tools", "qa"]):
        return "qa_testing_tools"
    if any(t in text for t in ["seo", "search engine optimization", "sitemap", "core web vitals", "lighthouse", "structured data", "schema.org", "backlink", "keyword research", "web analytics"]):
        return "seo_growth"
    if any(t in text for t in ["pytorch", "tensorflow", "keras", "deep-learning", "deep learning", "neural network", "machine learning", "scikit-learn", "computer vision", "yolo", "diffusion"]):
        return "ml_deep_learning"
    if any(t in text for t in ["mcp-server", "model-context-protocol", "mcp server", "mcp client", "mcp tool"]):
        return "mcp_ecosystem"
    if any(t in text for t in ["ui library", "ui-library", "design-system", "design system", "component library", "tailwind", "shadcn", "ui kit", "ui-kit", "glass-carousel", "carousel", "splash-motion", "skia-chart", "date-picker", "picker", "animation", "chart", "icons", "radix", "lucide", "css-framework", "css"]):
        return "ui_ux_tools"
    if any(t in text for t in ["laravel", "symfony", "php-framework", "nextjs", "next.js", "remix", "nuxt", "vue", "fastify", "bun", "deno", "astro", "svelte", "express", "django", "fastapi", "spring boot", "spring-boot", "quarkus", "micronaut", "framework"]):
        return "frameworks_runtimes"
    if any(t in text for t in ["docker", "kubernetes", "terraform", "ansible", "ci/cd", "github actions", "helm", "prometheus", "grafana", "devops"]):
        return "devops_cloud"
    if any(t in text for t in ["web app", "web-app", "saas", "dashboard", "admin panel", "fullstack", "webapp", "boilerplate", "api client", "headless cms", "cms", "ecommerce", "crm"]):
        return "web_application_tools"
    if any(t in text for t in ["react-native", "react native", "expo", "android", "ios", "flutter", "swiftui", "kotlin"]):
        return "mobile_react_native"
    if any(t in text for t in ["llama.cpp", "gguf", "vllm", "ollama", "local-llm", "inference engine", "quantization", "onnx"]):
        return "local_llm_inference"
    if any(t in text for t in ["ai-agent", "agentic", "multi-agent", "crewai", "autogen", "langgraph", "autonomous agent"]):
        return "agentic_ai_systems"
    if any(t in text for t in ["llm", "gpt", "gemini", "claude", "transformer", "generative ai", "copilot"]):
        return "ai_llm_apps"
    if any(t in text for t in ["coding agent", "code generation", "developer-tools", "devtools", "linter", "formatter", "debugger", "cli"]):
        return "developer_tools"
    return "innovative_apps"

# Maintain backward compatibility with legacy TOPICS dict
TOPICS: Dict[str, str] = {
    # Legacy topic keys
    "react-native": "topic:react-native",
    "ai-llm": "topic:llm",
    "agentic-ai": "topic:ai-agent",
    "automation": "topic:workflow-automation",
    "mcp-skills": "topic:mcp-server",
    "developer-tools": "topic:developer-tools",
    "open-source": "topic:open-source",
    "most-starred-ai": "topic:llm",
    "latest-ai-agents": "topic:ai-agent",
    # 14 Canonical Category keys
    **{cat_id: meta["query"] for cat_id, meta in GITHUB_CATEGORIES.items()},
}

_CATEGORY_ROTATION_IDX = 0
_TOPIC_PAGE_MAP: Dict[str, int] = {}

def _get_rotated_categories(batch_size: int = 4) -> List[str]:
    """Rotate 4 target categories per cycle to stay well within GitHub's 30 req/min rate limit."""
    global _CATEGORY_ROTATION_IDX
    cats = list(GITHUB_CATEGORIES.keys())
    if not cats:
        return []
    start = _CATEGORY_ROTATION_IDX % len(cats)
    _CATEGORY_ROTATION_IDX = (start + batch_size) % len(cats)
    if start + batch_size <= len(cats):
        return cats[start : start + batch_size]
    return cats[start:] + cats[: (start + batch_size) % len(cats)]


def get_headers() -> Dict[str, str]:
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "AI-Tech-Research-Agent/3.0",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    if settings.GITHUB_TOKEN:
        headers["Authorization"] = f"Bearer {settings.GITHUB_TOKEN}"
    return headers


# ---- Intelligent Repository Analysis ----------------------------------------

def analyze_github_repository(repo: Dict[str, Any], readme_text: str = "") -> Dict[str, Any]:
    """Intelligently analyze a repository to extract purpose, architecture, standout features,

    use cases, and implementation complexity without requiring heavy runtime dependencies.
    """
    full_name = repo.get("full_name") or repo.get("title") or ""
    description = (repo.get("description") or "").strip()
    topics = [t.lower() for t in repo.get("topics") or []]
    primary_language = repo.get("language") or "Multi-language"
    stars = int(repo.get("stargazers_count") or (repo.get("metadata") or {}).get("stars") or 0)
    forks = int(repo.get("forks_count") or (repo.get("metadata") or {}).get("forks") or 0)
    created_at = repo.get("created_at") or repo.get("published_at")

    text_corpus = f"{full_name} {description} {' '.join(topics)} {readme_text[:2000]}".lower()

    # 1. What does it actually do?
    if description:
        what_it_does = description
    elif readme_text:
        # First non-empty paragraph of README
        paragraphs = [p.strip() for p in readme_text.split("\n\n") if len(p.strip()) > 30]
        what_it_does = paragraphs[0] if paragraphs else f"Open-source technology project for {full_name}."
    else:
        what_it_does = f"Open-source repository focusing on {primary_language} tooling and AI development."

    # 2. Problem solved
    if any(k in text_corpus for k in ("inference", "quantization", "gguf", "ggml", "vllm", "ollama", "simd")):
        problem_solved = "High computational cost, GPU scarcity, and memory bottlenecks in running local quantization and LLM inference."
    elif any(k in text_corpus for k in ("agent", "multi-agent", "orchestrat", "workflow", "dag")):
        problem_solved = "Coordinating autonomous agent planning, tool execution, multi-agent communication, and error recovery."
    elif any(k in text_corpus for k in ("mcp", "model-context-protocol")):
        problem_solved = "Lack of standardized protocol connectors between LLMs and external enterprise databases/tools."
    elif any(k in text_corpus for k in ("rag", "knowledge graph", "graphrag", "embedding", "vector")):
        problem_solved = "Information retrieval accuracy, hallucination reduction, and context grounding across complex document corpuses."
    elif any(k in text_corpus for k in ("coding", "copilot", "developer tools", "devtools", "editor")):
        problem_solved = "Developer friction, repetitive boilerplate, debugging latency, and code synthesis overhead."
    elif any(k in text_corpus for k in ("voice", "stt", "tts", "speech", "audio", "webrtc")):
        problem_solved = "High latency and unnatural interruption handling in real-time conversational voice AI."
    elif any(k in text_corpus for k in ("browser", "computer-use", "playwright", "scraping", "automation")):
        problem_solved = "Automating complex, authenticated, dynamic web applications and visual desktop tasks without brittle selectors."
    elif any(k in text_corpus for k in ("react-native", "mobile", "expo", "ios", "android")):
        problem_solved = "Cross-platform mobile client performance and running AI workloads directly on client devices."
    elif any(k in text_corpus for k in ("explainer", "interactive", "visualization", "visual")):
        problem_solved = "Lack of transparent, visual, and intuitive understanding of complex AI/ML model internals and algorithms."
    else:
        problem_solved = f"Developer tooling and practical infrastructure challenges in the {primary_language} open-source ecosystem."

    # 3. Key standout features
    standout_features = []
    if any(k in text_corpus for k in ("zero dependency", "no dependencies", "standalone", "single header", "pure")):
        standout_features.append("Zero-dependency or minimal-dependency standalone architecture")
    if any(k in text_corpus for k in ("mcp", "model context protocol")):
        standout_features.append("Native Model Context Protocol (MCP) server & client integration")
    if any(k in text_corpus for k in ("quantization", "gguf", "int4", "4-bit", "awq")):
        standout_features.append("High-efficiency quantized model execution for low-memory environments")
    if any(k in text_corpus for k in ("multi-agent", "hierarchical", "subagent", "swarm")):
        standout_features.append("Multi-agent collaborative orchestration with dynamic role delegation")
    if any(k in text_corpus for k in ("real-time", "streaming", "low latency", "websocket", "webrtc")):
        standout_features.append("Ultra-low latency streaming architecture for instant user responsiveness")
    if any(k in text_corpus for k in ("interactive", "webgl", "canvas", "visualizer")):
        standout_features.append("Interactive visual explainer interface rendering state in real time")
    if any(k in text_corpus for k in ("self-healing", "reflection", "self-correct", "eval")):
        standout_features.append("Automated self-correction and evaluation feedback loop")
    if not standout_features:
        standout_features = [
            f"Optimized {primary_language} implementation with clear modular APIs",
            "Production-ready tooling designed for modern developer workflows",
            f"Active open-source community support with {stars} stars",
        ]

    # 4. Tech stack & architecture
    stack_items = [primary_language] if primary_language and primary_language != "Multi-language" else []
    for candidate in ("Python", "TypeScript", "JavaScript", "Rust", "C++", "Go", "React", "React Native", "FastAPI", "Node.js", "Docker", "PyTorch", "Tailwind"):
        if candidate.lower() in text_corpus and candidate not in stack_items:
            stack_items.append(candidate)
    tech_stack = stack_items if stack_items else [primary_language]

    if "c++" in text_corpus or "rust" in text_corpus:
        architecture = "Low-level compiled systems architecture with SIMD/hardware acceleration"
    elif "multi-agent" in text_corpus or "dag" in text_corpus or "langgraph" in text_corpus:
        architecture = "Graph-based directed acyclic (DAG) multi-agent orchestration architecture"
    elif "mcp" in text_corpus:
        architecture = "Standardized Client-Server Model Context Protocol (JSON-RPC over stdio/SSE)"
    elif "rag" in text_corpus or "vector" in text_corpus:
        architecture = "Hybrid lexical + dense vector retrieval grounding pipeline"
    elif "interactive" in text_corpus or "visualization" in text_corpus:
        architecture = "Browser-native interactive rendering architecture (HTML5/Canvas/WebGL)"
    elif "browser" in text_corpus or "playwright" in text_corpus:
        architecture = "Headless browser automation controller with vision grounding"
    else:
        architecture = f"Modular {primary_language} software library with decoupled API surfaces"

    # 5. Installation & deployment complexity
    if any(k in text_corpus for k in ("cuda", "compile from source", "cmake", "make", "c++", "kernel")):
        installation_complexity = "Medium-High (C++/CUDA or source build requirements)"
    elif any(k in text_corpus for k in ("docker", "docker-compose", "container")):
        installation_complexity = "Medium (Docker containerized deployment)"
    else:
        installation_complexity = "Low (standard package manager: pip, npm, or brew)"

    # 6. Comparisons with similar projects
    if "llama.cpp" in full_name.lower():
        comparison = "The gold standard for low-level CPU/GPU quantized inference, outperforming heavy Python runtimes."
    elif any(k in text_corpus for k in ("mcp", "model-context-protocol")):
        comparison = "Standardizes external tool access under Anthropic's open protocol, replacing fragmented proprietary plugins."
    elif any(k in text_corpus for k in ("agent", "crewai", "autogen")):
        comparison = "Offers more deterministic execution and tighter execution control compared to generic single-prompt agent wrappers."
    elif any(k in text_corpus for k in ("rag", "graphrag")):
        comparison = "Provides higher recall and relationship traversal than naive top-k vector chunking."
    elif any(k in text_corpus for k in ("explainer", "transformer-explainer")):
        comparison = "Renders mathematical and transformer operations visually, significantly clearer than text documentation."
    else:
        comparison = f"Modern, focused open-source alternative solving key gaps in the {primary_language} developer ecosystem."

    # 7. Potential practical applications
    practical_applications = [
        f"Drop-in integration into local AI workflows and agent tool planes.",
        f"Reference architecture for building high-performance {primary_language} applications.",
        "Rapid prototyping and benchmarking for next-generation developer products.",
    ]

    # 8. Why explore
    why_explore = (
        f"Demonstrates innovative architecture in {primary_language} with high technical value. "
        f"Provides immediate reusable components or architectural insights for real-world projects."
    )

    # 9. Maintenance status
    if stars > 1000:
        maintenance_status = "Mainstream & Highly Active"
    elif stars > 100:
        maintenance_status = "Growing Community & Active"
    else:
        maintenance_status = "Emerging Technical Gem"

    return {
        "full_name": full_name,
        "what_it_does": what_it_does,
        "problem_solved": problem_solved,
        "standout_features": standout_features,
        "tech_stack": tech_stack,
        "architecture": architecture,
        "comparison": comparison,
        "practical_applications": practical_applications,
        "why_explore": why_explore,
        "installation_complexity": installation_complexity,
        "maintenance_status": maintenance_status,
        "analyzed_at": datetime.now(timezone.utc).isoformat(),
    }


# ---- Multi-Strategy Repository Fetchers ---------------------------------------

def fetch_github_repositories(
    categories: Optional[List[str]] = None,
    per_category: Optional[int] = None,
) -> List[Dict[str, Any]]:
    """Primary discovery engine: discovers repositories across target categories

    using multi-strategy querying (trending, velocity, updated, emerging).
    """
    results: List[Dict[str, Any]] = []
    failures: List[str] = []
    seen_urls: set = set()

    limit_per_topic = per_category or settings.GITHUB_RESULTS_PER_TOPIC
    since_days = max(settings.RESEARCH_DAYS, 7)
    now_utc = datetime.now(timezone.utc)
    if now_utc.year >= 2026:
        since_date = "2024-01-01"
    else:
        since_date = (now_utc - timedelta(days=since_days)).strftime("%Y-%m-%d")

    target_categories = categories or _get_rotated_categories(batch_size=4)

    with httpx.Client(timeout=30.0, headers=get_headers(), follow_redirects=True) as client:
        for idx, category in enumerate(target_categories):
            query = TOPICS.get(category)
            if not query:
                continue

            if idx > 0:
                import time
                time.sleep(1.0)

            clean_query = query.strip()
            page = _TOPIC_PAGE_MAP.get(category, 1)
            _TOPIC_PAGE_MAP[category] = (page % 5) + 1

            params = {
                "q": clean_query,
                "sort": "stars",
                "order": "desc",
                "page": page,
                "per_page": limit_per_topic,
            }

            try:
                response = client.get(GITHUB_API, params=params)
                if response.status_code in (401, 403) and "Authorization" in client.headers:
                    logger.warning(
                        f"[GITHUB AUTH] 403/401 for category={category}, retrying unauthenticated: {response.text[:100]}"
                    )
                    client.headers.pop("Authorization", None)
                    response = client.get(GITHUB_API, params=params)

                if response.status_code in (403, 429):
                    logger.warning(f"[GITHUB RATE-LIMIT] category={category} status={response.status_code}: {response.text[:100]}")
                    failures.append(f"{category}: rate limited ({response.status_code})")
                    continue

                if response.status_code == 422:
                    logger.warning(f"[GITHUB 422] category={category} query={params['q']}: {response.text[:120]}")
                    failures.append(f"{category}: query syntax 422")
                    continue

                response.raise_for_status()
                data = response.json()

                for repo in data.get("items", []):
                    html_url = repo.get("html_url")
                    if not html_url or html_url in seen_urls:
                        continue
                    seen_urls.add(html_url)

                    created_at = repo.get("created_at")
                    age_days = 1.0
                    if created_at:
                        try:
                            created_dt = datetime.fromisoformat(created_at.replace("Z", "+00:00"))
                            age_days = max((datetime.now(timezone.utc) - created_dt).total_seconds() / 86400.0, 1.0)
                        except ValueError:
                            pass

                    stars = int(repo.get("stargazers_count") or 0)
                    stars_per_day = round(stars / age_days, 2)

                    analysis = analyze_github_repository(repo)

                    results.append({
                        "external_id": html_url,
                        "title": repo.get("full_name") or repo.get("name"),
                        "url": html_url,
                        "description": repo.get("description") or "",
                        "source": "github",
                        "category": category,
                        "published_at": (
                            datetime.fromisoformat(created_at.replace("Z", "+00:00"))
                            if created_at
                            else datetime.now(timezone.utc)
                        ),
                        "metadata": {
                            "stars": stars,
                            "forks": int(repo.get("forks_count") or 0),
                            "language": repo.get("language") or "",
                            "topics": repo.get("topics") or [],
                            "owner": (repo.get("owner") or {}).get("login", ""),
                            "updated_at": repo.get("updated_at"),
                            "created_at": repo.get("created_at"),
                            "default_branch": repo.get("default_branch", "main"),
                            "license": (repo.get("license") or {}).get("name") if repo.get("license") else None,
                            "average_stars_per_day_since_creation": stars_per_day,
                            "analysis": analysis,
                        },
                    })

                logger.info(f"[GITHUB DISCOVERY] {category}: {len(data.get('items', []))} repositories")

            except httpx.HTTPError as error:
                failures.append(f"{category}: {error}")
                logger.warning(f"[GITHUB ERROR] {category}: {error}")

    if not results and failures:
        raise RuntimeError("All GitHub topic queries failed: " + "; ".join(failures[:3]))

    return results


def fetch_github_trending(limit: int = 20) -> List[Dict[str, Any]]:
    """Discover high-impact, trending open-source AI & developer repositories across GitHub without date restrictions."""
    query = "(topic:ai-agent OR topic:llm OR topic:mcp-server OR topic:developer-tools OR topic:agentic-ai OR topic:open-source ) stars:>100"
    params = {
        "q": query,
        "sort": "stars",
        "order": "desc",
        "per_page": min(max(limit, 1), 50),
    }

    results: List[Dict[str, Any]] = []
    with httpx.Client(timeout=20.0, headers=get_headers()) as client:
        try:
            res = client.get(GITHUB_API, params=params)
            if res.status_code in (401, 403) and "Authorization" in client.headers:
                unauth_headers = {k: v for k, v in get_headers().items() if k != "Authorization"}
                res = client.get(GITHUB_API, params=params, headers=unauth_headers)
            if res.status_code in (403, 429, 422):
                logger.warning(f"[GITHUB TRENDING] status={res.status_code}: {res.text[:120]}")
                return []
            res.raise_for_status()
            data = res.json()
        except Exception as exc:
            logger.warning(f"[GITHUB TRENDING] fetch failed: {exc}")
            return []

        for repo in data.get("items", []):
            analysis = analyze_github_repository(repo)
            results.append({
                "external_id": repo["html_url"],
                "title": repo["full_name"],
                "url": repo["html_url"],
                "description": repo.get("description") or "",
                "source": "github_trending",
                "category": "trending_open_source",
                "published_at": repo.get("created_at"),
                "metadata": {
                    "stars": int(repo.get("stargazers_count") or 0),
                    "forks": int(repo.get("forks_count") or 0),
                    "language": repo.get("language") or "",
                    "topics": repo.get("topics") or [],
                    "owner": (repo.get("owner") or {}).get("login", ""),
                    "analysis": analysis,
                },
            })

    return results


def fetch_github_releases(limit: int = 15) -> List[Dict[str, Any]]:
    """Discover new releases and major updates from prominent open-source projects."""
    # Track reference high-signal repos
    seed_repos = [
        "ggml-org/llama.cpp",
        "odysseus-dev/odysseus",
        "poloclub/transformer-explainer",
        "modelcontextprotocol/servers",
        "anthropics/anthropic-quickstarts",
        "langchain-ai/langgraph",
        "run-llama/llama_index",
        "vllm-project/vllm",
        "ollama/ollama",
        "browser-use/browser-use",
    ]

    results: List[Dict[str, Any]] = []
    with httpx.Client(timeout=15.0, headers=get_headers()) as client:
        for repo_slug in seed_repos[:limit]:
            try:
                res = client.get(f"{GITHUB_RELEASES_API}/{repo_slug}/releases", params={"per_page": 1})
                if res.status_code != 200:
                    continue
                releases = res.json()
                if not releases or not isinstance(releases, list):
                    continue
                latest = releases[0]
                tag = latest.get("tag_name") or latest.get("name") or "latest"
                published_at = latest.get("published_at")

                results.append({
                    "external_id": latest.get("html_url") or f"https://github.com/{repo_slug}/releases/tag/{tag}",
                    "title": f"{repo_slug} release {tag}",
                    "url": latest.get("html_url") or f"https://github.com/{repo_slug}",
                    "description": latest.get("body", "")[:400] or f"New release {tag} for {repo_slug}",
                    "source": "github_release",
                    "category": "github_releases",
                    "published_at": published_at,
                    "metadata": {
                        "repo_slug": repo_slug,
                        "tag_name": tag,
                        "prerelease": latest.get("prerelease", False),
                        "release_name": latest.get("name"),
                        "published_at": published_at,
                    },
                })
            except Exception as exc:
                logger.debug(f"Could not fetch releases for {repo_slug}: {exc}")

    return results


def search_github_live(query: str, limit: int = 15) -> List[Dict[str, Any]]:
    """Live on-demand search on GitHub for a user-specified keyword or query.

    Returns parsed repositories scored and formatted for direct ingestion.
    """
    clean_query = query.strip()
    if not clean_query:
        return []

    params = {
        "q": clean_query,
        "sort": "stars",
        "order": "desc",
        "per_page": min(limit, 30),
    }

    results: List[Dict[str, Any]] = []
    seen_urls: set = set()

    with httpx.Client(timeout=15.0, headers=get_headers()) as client:
        try:
            res = client.get(GITHUB_API, params=params)
            if res.status_code in (401, 403) and "Authorization" in client.headers:
                unauth_headers = {k: v for k, v in get_headers().items() if k != "Authorization"}
                res = client.get(GITHUB_API, params=params, headers=unauth_headers)

            if res.status_code in (403, 429):
                logger.warning(f"[GITHUB LIVE SEARCH] Rate limited ({res.status_code}): {res.text[:120]}")
                return []

            if res.status_code == 422:
                # Retry with simple query words if qualifiers caused 422
                words = [w for w in clean_query.split() if ":" not in w]
                params["q"] = " ".join(words[:3]) if words else clean_query[:30]
                res = client.get(GITHUB_API, params=params)

            res.raise_for_status()
            data = res.json()

            for repo in data.get("items", []):
                html_url = repo.get("html_url")
                if not html_url or html_url in seen_urls:
                    continue
                seen_urls.add(html_url)

                created_at = repo.get("created_at")
                age_days = 1.0
                if created_at:
                    try:
                        created_dt = datetime.fromisoformat(created_at.replace("Z", "+00:00"))
                        age_days = max((datetime.now(timezone.utc) - created_dt).total_seconds() / 86400.0, 1.0)
                    except ValueError:
                        pass

                stars = int(repo.get("stargazers_count") or 0)
                stars_per_day = round(stars / age_days, 2)
                analysis = analyze_github_repository(repo)

                # Infer category from topics, name, and description
                topics = [t.lower() for t in repo.get("topics") or []]
                text = f"{repo.get('name', '')} {repo.get('description', '')} {' '.join(topics)}".lower()
                category = "developer_tools"
                if any(k in text for k in ("test", "qa", "playwright", "cypress", "jest", "pytest", "spec")):
                    category = "qa_testing_tools"
                elif any(k in text for k in ("agent", "agentic", "swarm", "autonomous")):
                    category = "agentic_ai_systems"
                elif any(k in text for k in ("mcp", "model context protocol")):
                    category = "mcp_ecosystem"
                elif any(k in text for k in ("llm", "rag", "langchain", "prompt")):
                    category = "ai_llm_apps"
                elif any(k in text for k in ("mobile", "react-native", "expo")):
                    category = "mobile_react_native"

                results.append({
                    "external_id": html_url,
                    "title": repo.get("full_name") or repo.get("name"),
                    "url": html_url,
                    "description": repo.get("description") or "",
                    "source": "github",
                    "category": category,
                    "published_at": (
                        datetime.fromisoformat(created_at.replace("Z", "+00:00"))
                        if created_at
                        else datetime.now(timezone.utc)
                    ),
                    "metadata": {
                        "stars": stars,
                        "forks": int(repo.get("forks_count") or 0),
                        "language": repo.get("language") or "",
                        "topics": repo.get("topics") or [],
                        "owner": (repo.get("owner") or {}).get("login", ""),
                        "updated_at": repo.get("updated_at"),
                        "created_at": repo.get("created_at"),
                        "default_branch": repo.get("default_branch", "main"),
                        "license": (repo.get("license") or {}).get("name") if repo.get("license") else None,
                        "average_stars_per_day_since_creation": stars_per_day,
                        "analysis": analysis,
                    },
                })
        except Exception as exc:
            logger.warning(f"[GITHUB LIVE SEARCH] Failed for '{clean_query}': {exc}")

    return results
