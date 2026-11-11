"""Live sources used by the autonomous category workers."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import feedparser
import httpx

from app.collectors.github import get_headers
from app.config import settings

GITHUB_SEARCH = "https://api.github.com/search/repositories"
HF_MODELS = "https://huggingface.co/api/models"
HF_DATASETS = "https://huggingface.co/api/datasets"


def _since_date() -> str:
    return (datetime.now(timezone.utc) - timedelta(days=settings.RESEARCH_DAYS)).strftime("%Y-%m-%d")


def fetch_github_category(category: str, query: str) -> List[Dict[str, Any]]:
    """Fetch recent repositories for one curated category query."""
    params = {
        "q": f"({query}) pushed:>={_since_date()}",
        "sort": "updated",
        "order": "desc",
        "per_page": min(max(settings.GITHUB_RESULTS_PER_TOPIC, 1), 100),
    }
    with httpx.Client(timeout=httpx.Timeout(12.0, connect=4.0), headers=get_headers()) as client:
        response = client.get(GITHUB_SEARCH, params=params)
        response.raise_for_status()
        payload = response.json()

    results = []
    for repo in payload.get("items", []):
        created_at = repo.get("created_at")
        age_days = 1.0
        if created_at:
            try:
                created = datetime.fromisoformat(created_at.replace("Z", "+00:00"))
                age_days = max((datetime.now(timezone.utc) - created).total_seconds() / 86400, 1.0)
            except ValueError:
                pass
        stars = int(repo.get("stargazers_count") or 0)
        results.append({
            # Match the established GitHub collector's URL-based dedup key.
            "external_id": repo["html_url"],
            "title": repo["full_name"],
            "url": repo["html_url"],
            "description": repo.get("description") or "",
            "source": "github",
            "category": category,
            "published_at": created_at,
            "metadata": {
                "stars": stars,
                "average_stars_per_day_since_creation": round(stars / age_days, 2),
                "forks": int(repo.get("forks_count") or 0),
                "language": repo.get("language"),
                "topics": repo.get("topics", []),
                "owner": (repo.get("owner") or {}).get("login"),
                "updated_at": repo.get("updated_at"),
            },
        })
    return results


def _parse_hf_date(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def _fetch_hf_repositories(endpoint: str, kind: str, search: str, limit: int) -> List[Dict[str, Any]]:
    params = {"search": search, "sort": "lastModified", "direction": "-1", "limit": limit}
    if kind == "ai_models":
        params["pipeline_tag"] = "text-generation"
    with httpx.Client(timeout=httpx.Timeout(15.0, connect=4.0), follow_redirects=True) as client:
        response = client.get(endpoint, params=params, headers={"User-Agent": "AI-Founder-OS-Radar/3.0"})
        response.raise_for_status()
        records = response.json()

    items = []
    for record in records:
        repo_id = record.get("id")
        if not repo_id:
            continue
        items.append({
            "external_id": repo_id,
            "title": repo_id,
            "url": f"https://huggingface.co/{repo_id}",
            "description": ", ".join((record.get("tags") or [])[:8]),
            "source": "huggingface",
            "category": kind,
            "published_at": _parse_hf_date(record.get("lastModified")),
            "metadata": {
                "downloads": int(record.get("downloads") or 0),
                "likes": int(record.get("likes") or 0),
                "pipeline_tag": record.get("pipeline_tag"),
                "tags": record.get("tags", []),
                "last_modified": record.get("lastModified"),
                "repository_type": kind,
            },
        })
    return items


def fetch_ai_models(limit: int = 20) -> List[Dict[str, Any]]:
    return _fetch_hf_repositories(HF_MODELS, "ai_models", "", limit)


def fetch_datasets(limit: int = 20) -> List[Dict[str, Any]]:
    return _fetch_hf_repositories(HF_DATASETS, "datasets", "", limit)


def fetch_ai_automation_feeds(
    timeout: float = 12.0,
    feeds: Optional[List[str]] = None,
) -> List[Dict[str, Any]]:
    """Fetch automation-related RSS feeds with explicit HTTP timeouts."""
    feed_urls = feeds if feeds is not None else ["https://blog.n8n.io/rss/", "https://blog.langchain.dev/rss/"]
    results: List[Dict[str, Any]] = []
    failures = []
    http_timeout = httpx.Timeout(timeout, connect=min(timeout, 4.0), read=timeout)
    with httpx.Client(timeout=http_timeout, follow_redirects=True) as client:
        for feed_url in feed_urls:
            try:
                response = client.get(feed_url, headers={"User-Agent": "AI-Founder-OS-Radar/3.0"})
                response.raise_for_status()
                parsed = feedparser.parse(response.content)
                if parsed.bozo and not parsed.entries:
                    raise ValueError(f"Could not parse RSS feed: {parsed.bozo_exception}")
                for entry in parsed.entries:
                    url = entry.get("link")
                    if not url:
                        continue
                    results.append({
                        "external_id": url,
                        "title": entry.get("title", "Untitled"),
                        "url": url,
                        "description": entry.get("summary", ""),
                        "source": "rss",
                        "category": "ai_automation",
                        "published_at": entry.get("published"),
                        "metadata": {"feed_url": feed_url, "author": entry.get("author", "")},
                    })
            except Exception as exc:
                failures.append(f"{feed_url}: {exc}")
    if not results and failures:
        raise RuntimeError("All AI automation RSS feeds failed: " + "; ".join(failures))
    return results
