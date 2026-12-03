"""Live sources used by the autonomous category workers."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
import logging
import re

import feedparser
import httpx

logger = logging.getLogger(__name__)

from app.collectors.github import get_headers
from app.config import settings

GITHUB_SEARCH = "https://api.github.com/search/repositories"
HF_MODELS = "https://huggingface.co/api/models"
HF_DATASETS = "https://huggingface.co/api/datasets"


def _since_date() -> str:
    now = datetime.now(timezone.utc)
    if now.year >= 2026:
        return "2024-01-01"
    return (now - timedelta(days=settings.RESEARCH_DAYS)).strftime("%Y-%m-%d")


_CATEGORY_PAGE_MAP: Dict[str, int] = {}


def fetch_github_category(
    category: str,
    query: str,
    sort: str = "updated",
    order: str = "desc",
) -> List[Dict[str, Any]]:
    """Fetch repositories for one curated category query across rotating pages without rigid date cutoffs."""
    global _CATEGORY_PAGE_MAP
    clean_query = query.strip()
    clean_query = re.sub(r'\bstars:[^\s\)]+', '', clean_query).strip()

    page = _CATEGORY_PAGE_MAP.get(category, 1)
    _CATEGORY_PAGE_MAP[category] = (page % 10) + 1

    params = {
        "q": clean_query,
        "sort": sort,
        "order": order,
        "page": page,
        "per_page": min(max(settings.GITHUB_RESULTS_PER_TOPIC, 15), 100),
    }
    with httpx.Client(timeout=httpx.Timeout(15.0, connect=5.0), headers=get_headers()) as client:
        response = client.get(GITHUB_SEARCH, params=params)
        if response.status_code in (401, 403) and "Authorization" in client.headers:
            logger.warning(f"[GITHUB AUTH] 403/401 for category={category}, retrying unauthenticated: {response.text[:120]}")
            client.headers.pop("Authorization", None)
            response = client.get(GITHUB_SEARCH, params=params)
        if response.status_code in (403, 429):
            logger.warning(f"[GITHUB RATE-LIMIT] category={category} status={response.status_code}: {response.text[:120]}")
            return []
        if response.status_code == 422:
            logger.warning(f"[GITHUB 422] category={category} query={params['q']}: {response.text[:120]}")
            return []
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


_HTML_TAG_RE = re.compile(r"<[^>]+>")
_HREF_RE = re.compile(r'href=["\'](https?://[^"\']+)["\']', re.IGNORECASE)
_APP_TOPICS = [
    "topic:self-hosted",
    "topic:productivity",
    "topic:web-app",
    "topic:desktop-app",
]
_ETHICAL_HACKING_TOPICS = [
    "topic:ethical-hacking",
    "topic:pentesting",
    "topic:kali-linux",
    "topic:osint",
    "topic:cybersecurity",
]


def _clean_html(text: str, max_len: int = 320) -> str:
    cleaned = _HTML_TAG_RE.sub(" ", text or "")
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if len(cleaned) > max_len:
        return cleaned[: max_len - 3].rstrip() + "..."
    return cleaned


def _is_valid_official_site(url: Optional[str]) -> bool:
    if not url or not isinstance(url, str):
        return False
    u = url.strip()
    if not (u.startswith("https://") or u.startswith("http://")):
        return False
    lower = u.lower()
    blocked_hosts = (
        "github.com",
        "reddit.com",
        "redd.it",
        "news.ycombinator.com",
        "twitter.com",
        "x.com",
        "youtube.com",
    )
    return not any(host in lower for host in blocked_hosts)


def fetch_interesting_applications(
    timeout: float = 12.0,
    limit: int = 20,
) -> List[Dict[str, Any]]:
    """Fetch interesting websites and applications with their official site links."""
    results: List[Dict[str, Any]] = []
    seen_urls: set[str] = set()
    failures: List[str] = []
    http_timeout = httpx.Timeout(timeout, connect=min(timeout, 4.0), read=timeout)
    headers = {"User-Agent": "Mozilla/5.0 (compatible; AI-Tech-Research-Agent/3.0)"}

    def _add_app(title: str, url: str, description: str, source: str, published_at: Any = None, extra_meta: Optional[Dict[str, Any]] = None) -> None:
        clean_url = (url or "").strip().rstrip("/")
        if not clean_url or clean_url in seen_urls:
            return
        seen_urls.add(clean_url)
        meta = {"official_site": True, "official_url": clean_url}
        if extra_meta:
            meta.update(extra_meta)
        results.append({
            "external_id": clean_url,
            "title": (title or "Untitled App").strip(),
            "url": clean_url,
            "description": _clean_html(description) or "Useful web application / official site.",
            "source": source,
            "category": "applications",
            "published_at": published_at,
            "metadata": meta,
        })

    # 1. RSS feeds for unique websites & launched apps
    app_feeds = [
        ("hackernews", "https://hnrss.org/show"),
        ("hackernews", "https://hnrss.org/frontpage"),
        ("producthunt", "https://www.producthunt.com/feed"),
        ("reddit", "https://www.reddit.com/r/InternetIsBeautiful/.rss"),
        ("reddit", "https://www.reddit.com/r/UsefulWebsites/.rss"),
        ("cooltools", "https://kk.org/cooltools/feed/"),
        ("lobsters", "https://lobste.rs/rss"),
    ]
    with httpx.Client(timeout=http_timeout, follow_redirects=True) as client:
        for source_name, feed_url in app_feeds:
            try:
                response = client.get(feed_url, headers=headers)
                response.raise_for_status()
                parsed = feedparser.parse(response.content)
                for entry in parsed.entries[:10]:
                    link = entry.get("link") or ""
                    summary = entry.get("summary") or ""
                    needs_external = (
                        source_name == "reddit" and not _is_valid_official_site(link)
                    ) or (source_name == "cooltools" and "kk.org" in link.lower())
                    if needs_external:
                        content_blob = summary
                        if entry.get("content"):
                            content_blob += " " + " ".join(c.get("value", "") for c in entry.get("content", []))
                        ext_links = [
                            u
                            for u in _HREF_RE.findall(content_blob)
                            if _is_valid_official_site(u) and "kk.org" not in u.lower()
                        ]
                        link = ext_links[0] if ext_links else ""
                    if not _is_valid_official_site(link):
                        continue
                    title = re.sub(r"^Show HN:\s*", "", entry.get("title", ""), flags=re.IGNORECASE).strip()
                    _add_app(
                        title=title,
                        url=link,
                        description=summary,
                        source=source_name,
                        published_at=entry.get("published"),
                        extra_meta={"feed_url": feed_url},
                    )
            except Exception as exc:
                failures.append(f"{feed_url}: {exc}")

    # 2. GitHub projects that have an explicit official homepage URL
    try:
        topic = _APP_TOPICS[_CATEGORY_PAGE_MAP.get("applications_topic", 0) % len(_APP_TOPICS)]
        _CATEGORY_PAGE_MAP["applications_topic"] = _CATEGORY_PAGE_MAP.get("applications_topic", 0) + 1
        params = {
            "q": topic,
            "sort": "stars",
            "order": "desc",
            "per_page": min(max(limit, 15), 50),
        }
        with httpx.Client(timeout=httpx.Timeout(15.0, connect=5.0), headers=get_headers()) as client:
            resp = client.get(GITHUB_SEARCH, params=params)
            if resp.status_code == 200:
                for repo in resp.json().get("items", []):
                    homepage = (repo.get("homepage") or "").strip()
                    if not _is_valid_official_site(homepage):
                        continue
                    _add_app(
                        title=repo.get("name") or repo.get("full_name", "App"),
                        url=homepage,
                        description=repo.get("description") or "",
                        source="web",
                        published_at=repo.get("created_at"),
                        extra_meta={"source_repo": repo.get("html_url")},
                    )
    except Exception as exc:
        failures.append(f"github_apps: {exc}")

    if not results and failures:
        raise RuntimeError("All application discovery sources failed: " + "; ".join(failures))
    return results[:limit] if limit > 0 else results


def fetch_ethical_hacking_tools(
    timeout: float = 12.0,
    limit: int = 20,
) -> List[Dict[str, Any]]:
    """Fetch ethical hacking, pentesting, OSINT, and Kali Linux-style tools."""
    results: List[Dict[str, Any]] = []
    seen_urls: set[str] = set()
    failures: List[str] = []

    # 1. Rotating GitHub security / Kali / OSINT topics
    try:
        idx = _CATEGORY_PAGE_MAP.get("ethical_hacking_topic", 0)
        topic = _ETHICAL_HACKING_TOPICS[idx % len(_ETHICAL_HACKING_TOPICS)]
        _CATEGORY_PAGE_MAP["ethical_hacking_topic"] = idx + 1
        gh_items = fetch_github_category("ethical_hacking", topic, sort="stars", order="desc")
        for item in gh_items:
            if item["url"] not in seen_urls:
                seen_urls.add(item["url"])
                results.append(item)
    except Exception as exc:
        failures.append(f"github_ethical_hacking: {exc}")

    # 2. Security & Kali Linux RSS feeds
    sec_feeds = [
        ("kali", "https://www.kali.org/rss.xml"),
        ("kitploit", "https://www.kitploit.com/feeds/posts/default?alt=rss"),
    ]
    http_timeout = httpx.Timeout(timeout, connect=min(timeout, 4.0), read=timeout)
    headers = {"User-Agent": "Mozilla/5.0 (compatible; AI-Tech-Research-Agent/3.0)"}
    with httpx.Client(timeout=http_timeout, follow_redirects=True) as client:
        for source_name, feed_url in sec_feeds:
            try:
                response = client.get(feed_url, headers=headers)
                response.raise_for_status()
                parsed = feedparser.parse(response.content)
                for entry in parsed.entries[:8]:
                    url = (entry.get("link") or "").strip()
                    if not url or url in seen_urls:
                        continue
                    seen_urls.add(url)
                    results.append({
                        "external_id": url,
                        "title": (entry.get("title") or "Security Tool").strip(),
                        "url": url,
                        "description": _clean_html(entry.get("summary") or ""),
                        "source": "rss",
                        "category": "ethical_hacking",
                        "published_at": entry.get("published"),
                        "metadata": {
                            "feed_url": feed_url,
                            "source_name": source_name,
                            "official_site": True,
                        },
                    })
            except Exception as exc:
                failures.append(f"{feed_url}: {exc}")

    if not results and failures:
        raise RuntimeError("All ethical hacking sources failed: " + "; ".join(failures))
    return results[:limit] if limit > 0 else results


def fetch_ai_automation_feeds(
    timeout: float = 12.0,
    feeds: Optional[List[str]] = None,
) -> List[Dict[str, Any]]:
    """Fetch automation and AI news RSS feeds (n8n, LangChain, MarkTechPost, The Decoder)."""
    feed_urls = feeds if feeds is not None else [
        "https://blog.n8n.io/rss/",
        "https://blog.langchain.dev/rss/",
        "https://www.marktechpost.com/feed/",
        "https://the-decoder.com/feed/",
        "https://simonwillison.net/atom/everything/",
        "https://github.blog/feed/",
        "https://blog.cloudflare.com/rss/",
        "https://changelog.com/feed",
        "https://dev.to/feed/tag/ai",
        "https://tldr.tech/api/rss/tech",
        "https://tldr.tech/api/rss/ai",
        "https://blog.bytebytego.com/feed",
        "https://cprss.s3.amazonaws.com/javascriptweekly.com.xml",
        "https://pycoders.com/feed",
    ]
    results: List[Dict[str, Any]] = []
    failures = []
    http_timeout = httpx.Timeout(timeout, connect=min(timeout, 4.0), read=timeout)
    with httpx.Client(timeout=http_timeout, follow_redirects=True) as client:
        for feed_url in feed_urls:
            try:
                response = client.get(feed_url, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AI-Tech-Research-Agent/3.0"})
                response.raise_for_status()
                parsed = feedparser.parse(response.content)
                if parsed.bozo and not parsed.entries:
                    raise ValueError(f"Could not parse RSS feed: {parsed.bozo_exception}")
                source_name = "The Decoder" if "the-decoder" in feed_url else "MarkTechPost" if "marktechpost" in feed_url else "RSS"
                feed_category = "ai_llm_apps" if source_name in ("The Decoder", "MarkTechPost") else "ai_automation"
                for entry in parsed.entries[:10]:
                    url = entry.get("link")
                    if not url:
                        continue
                    results.append({
                        "external_id": url,
                        "title": entry.get("title", "Untitled"),
                        "url": url,
                        "description": entry.get("summary", ""),
                        "source": "rss",
                        "category": feed_category,
                        "published_at": entry.get("published"),
                        "metadata": {
                            "feed_url": feed_url,
                            "author": entry.get("author", ""),
                            "source_name": source_name,
                        },
                    })
            except Exception as exc:
                failures.append(f"{feed_url}: {exc}")
    if not results and failures:
        raise RuntimeError("All AI automation RSS feeds failed: " + "; ".join(failures))
    return results
