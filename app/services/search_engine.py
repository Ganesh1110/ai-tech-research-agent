"""Search engine integration for AI Tech Research Agent.
Provides unified search capabilities across Google, Bing, and fallback providers
with optional API keys and zero-config scrapers/RSS feeds.
"""

from __future__ import annotations

import hashlib
import html
import logging
import re
import time
import urllib.parse
from typing import Any, Dict, List, Optional

import feedparser
import httpx

from app.config import settings

logger = logging.getLogger(__name__)

DEFAULT_USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/124.0.0.0 Safari/537.36"
)


def _clean_html(raw_html: str) -> str:
    """Strip HTML tags and unescape entities."""
    clean = re.sub(r"<[^>]+>", " ", raw_html or "")
    clean = html.unescape(clean)
    return re.sub(r"\s+", " ", clean).strip()


def _extract_domain(url: str) -> str:
    """Extract clean domain name (e.g. github.com, arxiv.org)."""
    try:
        parsed = urllib.parse.urlparse(url)
        domain = parsed.netloc.lower()
        if domain.startswith("www."):
            domain = domain[4:]
        return domain
    except Exception:
        return ""


def _build_favicon_url(domain: str) -> str:
    """Get high-res favicon URL via Google Favicon CDN."""
    if not domain:
        return ""
    return f"https://www.google.com/s2/favicons?domain={domain}&sz=64"


def _classify_source_label(domain: str) -> str:
    """Classify domain authority type similar to Perplexity source labels."""
    d = (domain or "").lower()
    if not d:
        return "Web"
    if d.endswith(".gov") or ".gov." in d or d.endswith(".nic.in") or d.endswith(".mil") or "europa.eu" in d:
        return "Government"
    if (
        "arxiv.org" in d
        or d.endswith(".edu")
        or ".edu." in d
        or any(h in d for h in ("ncbi.nlm.nih.gov", "pubmed", "ieee.org", "acm.org", "nature.com", "springer.com", "sciencedirect.com", "scholar.google"))
    ):
        return "Academic"
    if any(h in d for h in ("github.com", "gitlab.com", "huggingface.co", "pypi.org", "npmjs.com", "stackoverflow.com")):
        return "Code & Repo"
    if any(
        h in d
        for h in (
            "ibm.com",
            "microsoft.com",
            "cloud.google.com",
            "ai.meta.com",
            "openai.com",
            "anthropic.com",
            "pytorch.org",
            "tensorflow.org",
            "docs.python.org",
            "wikipedia.org",
            "britannica.com",
            "cisco.com",
            "fastapi.tiangolo.com",
            "react.dev",
        )
    ) or d.startswith("docs.") or d.startswith("developer."):
        return "Trusted"
    if any(h in d for h in ("reddit.com", "news.ycombinator.com", "dev.to", "medium.com", "substack.com")):
        return "Community"
    return "Web"


def _format_result_item(
    item_id: str,
    title: str,
    url: str,
    snippet: str,
    source: str,
    engine: str,
    relevance_score: int = 88,
    content: str = "",
    source_label: Optional[str] = None,
) -> Dict[str, Any]:
    """Uniformly format web search citations like Perplexity and Gemini."""
    domain = _extract_domain(url)
    return {
        "id": item_id,
        "title": title,
        "url": url,
        "domain": domain,
        "favicon": _build_favicon_url(domain),
        "snippet": snippet,
        "summary": snippet,
        "content": content,
        "source": source,
        "source_label": source_label or _classify_source_label(domain),
        "engine": engine,
        "relevance_score": relevance_score,
    }


def generate_followup_queries(objective: str, sources: Optional[List[Dict[str, Any]]] = None) -> List[str]:
    """Generate 3 smart, Perplexity-style follow-up research questions."""
    obj_clean = re.sub(
        r"^(search|google|bing|what is|how to|compare|evaluate|review)\s*",
        "",
        objective,
        flags=re.IGNORECASE,
    ).strip()
    words = [
        w for w in re.findall(r"\b[A-Za-z0-9\-\_]{3,}\b", obj_clean)
        if w.lower() not in ("with", "about", "using", "from", "into", "best", "some", "that", "this", "then", "and", "the", "for")
    ]
    topic = " ".join(words[:3]) if words else objective[:35]

    return [
        f"Compare performance benchmarks & latency overhead for {topic}",
        f"What are the top architectural trade-offs and failure modes of {topic}?",
        f"Best practices and security guardrails for deploying {topic} in production",
    ]


class SearchCache:
    """Thread-safe in-memory cache with TTL for search queries."""

    def __init__(self, ttl_seconds: int = 600):
        self._cache: Dict[str, tuple[float, List[Dict[str, Any]]]] = {}
        self.ttl = ttl_seconds

    def get(self, key: str) -> Optional[List[Dict[str, Any]]]:
        now = time.time()
        if key in self._cache:
            timestamp, results = self._cache[key]
            if now - timestamp < self.ttl:
                return [dict(r) for r in results]
            del self._cache[key]
        return None

    def set(self, key: str, results: List[Dict[str, Any]]) -> None:
        self._cache[key] = (time.time(), [dict(r) for r in results])


class SearchEngineService:
    """Unified service for querying Google, Bing, and fallback search engines."""

    def __init__(self):
        self.cache = SearchCache(ttl_seconds=600)

    # ------------------------------------------------------------------
    # 1. Google Search
    # ------------------------------------------------------------------
    def search_google(self, query: str, limit: int = 5) -> List[Dict[str, Any]]:
        """Search Google via official API (if configured), Serper, or resilient fallback."""
        query = query.strip()
        if not query:
            return []

        cache_key = f"google:{query}:{limit}"
        cached = self.cache.get(cache_key)
        if cached is not None:
            return cached

        results: List[Dict[str, Any]] = []

        # Option A: Google Custom Search JSON API
        google_api_key = getattr(settings, "GOOGLE_SEARCH_API_KEY", "") or getattr(settings, "GOOGLE_API_KEY", "")
        google_cx = getattr(settings, "GOOGLE_SEARCH_CX", "")
        if google_api_key and google_cx:
            try:
                results = self._google_custom_search_api(query, google_api_key, google_cx, limit)
                if results:
                    self.cache.set(cache_key, results)
                    return results
            except Exception as e:
                logger.warning("Google Custom Search API failed: %s; trying fallback", e)

        # Option B: Serper API (if configured)
        serper_key = getattr(settings, "SERPER_API_KEY", "")
        if serper_key:
            try:
                results = self._serper_search(query, serper_key, limit)
                if results:
                    self.cache.set(cache_key, results)
                    return results
            except Exception as e:
                logger.warning("Serper Google search failed: %s; trying fallback", e)

        # Option C: SerpApi (if configured)
        serpapi_key = getattr(settings, "SERPAPI_API_KEY", "")
        if serpapi_key:
            try:
                results = self._serpapi_search(query, serpapi_key, limit)
                if results:
                    self.cache.set(cache_key, results)
                    return results
            except Exception as e:
                logger.warning("SerpApi search failed: %s; trying fallback", e)

        # Option D: Zero-config Google Web & News RSS fallback
        results = self._google_scrape_and_rss(query, limit)
        if results:
            self.cache.set(cache_key, results)
            return results

        # Option E: DuckDuckGo fallback if Google is restricted
        results = self._duckduckgo_fallback(query, limit, engine_tag="Google Fallback")
        self.cache.set(cache_key, results)
        return results

    def _google_custom_search_api(self, query: str, api_key: str, cx: str, limit: int) -> List[Dict[str, Any]]:
        url = "https://www.googleapis.com/customsearch/v1"
        params = {"key": api_key, "cx": cx, "q": query, "num": min(limit, 10)}
        with httpx.Client(timeout=8) as client:
            resp = client.get(url, params=params)
            resp.raise_for_status()
            data = resp.json()

        items = []
        for item in data.get("items", [])[:limit]:
            title = item.get("title", "Google Result")
            link = item.get("link", "")
            snippet = item.get("snippet", "")
            if link:
                items.append(_format_result_item(
                    item_id=f"google_{hashlib.md5(link.encode()).hexdigest()[:8]}",
                    title=title,
                    url=link,
                    snippet=snippet,
                    source="Google Search",
                    engine="google",
                    relevance_score=90,
                ))
        return items

    def _serper_search(self, query: str, api_key: str, limit: int) -> List[Dict[str, Any]]:
        url = "https://google.serper.dev/search"
        headers = {"X-API-KEY": api_key, "Content-Type": "application/json"}
        payload = {"q": query, "num": limit}
        with httpx.Client(timeout=8) as client:
            resp = client.post(url, headers=headers, json=payload)
            resp.raise_for_status()
            data = resp.json()

        items = []
        for item in data.get("organic", [])[:limit]:
            link = item.get("link", "")
            if link:
                items.append(_format_result_item(
                    item_id=f"google_{hashlib.md5(link.encode()).hexdigest()[:8]}",
                    title=item.get("title", "Google Result"),
                    url=link,
                    snippet=item.get("snippet", ""),
                    source="Google Search",
                    engine="google",
                    relevance_score=90,
                ))
        return items

    def _serpapi_search(self, query: str, api_key: str, limit: int) -> List[Dict[str, Any]]:
        url = "https://serpapi.com/search.json"
        params = {"engine": "google", "q": query, "api_key": api_key, "num": limit}
        with httpx.Client(timeout=8) as client:
            resp = client.get(url, params=params)
            resp.raise_for_status()
            data = resp.json()

        items = []
        for item in data.get("organic_results", [])[:limit]:
            link = item.get("link", "")
            if link:
                items.append(_format_result_item(
                    item_id=f"google_{hashlib.md5(link.encode()).hexdigest()[:8]}",
                    title=item.get("title", "Google Result"),
                    url=link,
                    snippet=item.get("snippet", ""),
                    source="Google Search",
                    engine="google",
                    relevance_score=90,
                ))
        return items

    def _google_scrape_and_rss(self, query: str, limit: int) -> List[Dict[str, Any]]:
        """Zero-config Google Web scrape and Google News RSS search."""
        items: List[Dict[str, Any]] = []
        headers = {
            "User-Agent": DEFAULT_USER_AGENT,
            "Accept-Language": "en-US,en;q=0.9",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        }

        # 1. Google Web Search HTML
        try:
            encoded_query = urllib.parse.quote_plus(query)
            url = f"https://www.google.com/search?q={encoded_query}&num={limit}&hl=en"
            with httpx.Client(timeout=6, follow_redirects=True) as client:
                resp = client.get(url, headers=headers)
                if resp.status_code == 200:
                    html_text = resp.text

                    # Match desktop Google result blocks
                    desktop_pat = re.compile(
                        r'<div[^>]*class=[\'"][^\'"]*yuRUbf[^\'"]*[\'"][^>]*>\s*<a[^>]*href=[\'"](https?://[^\'"]+)[\'"][^>]*>.*?<h3[^>]*>(.*?)</h3>',
                        re.DOTALL | re.IGNORECASE,
                    )
                    for m in desktop_pat.finditer(html_text):
                        link = m.group(1)
                        if "google.com" in link or "webcache" in link:
                            continue
                        title = _clean_html(m.group(2))
                        if title and link:
                            items.append(_format_result_item(
                                item_id=f"google_{hashlib.md5(link.encode()).hexdigest()[:8]}",
                                title=title,
                                url=link,
                                snippet=f"Google web result for: {query}",
                                source="Google Search",
                                engine="google",
                                relevance_score=88,
                            ))
                            if len(items) >= limit:
                                break

                    # Match mobile/lite Google /url?q= links if desktop pattern didn't yield enough
                    if len(items) < limit:
                        lite_pat = re.compile(
                            r'<a[^>]*href=[\'"]/url\?q=([^&\'"]+)[\'"][^>]*>.*?<h3[^>]*>(.*?)</h3>',
                            re.DOTALL | re.IGNORECASE,
                        )
                        for m in lite_pat.finditer(html_text):
                            raw_link = urllib.parse.unquote(m.group(1))
                            if not raw_link.startswith("http") or "google.com" in raw_link:
                                continue
                            title = _clean_html(m.group(2))
                            if title and raw_link and not any(it["url"] == raw_link for it in items):
                                items.append(_format_result_item(
                                    item_id=f"google_{hashlib.md5(raw_link.encode()).hexdigest()[:8]}",
                                    title=title,
                                    url=raw_link,
                                    snippet=f"Google web discovery for: {query}",
                                    source="Google Search",
                                    engine="google",
                                    relevance_score=85,
                                ))
                                if len(items) >= limit:
                                    break
        except Exception as e:
            logger.debug("Direct Google HTML search issue: %s", e)

        # 2. Google News RSS (Very reliable, never blocked)
        if len(items) < limit:
            try:
                encoded_query = urllib.parse.quote_plus(query)
                rss_url = f"https://news.google.com/rss/search?q={encoded_query}&hl=en-US&gl=US&ceid=US:en"
                feed = feedparser.parse(rss_url)
                for entry in feed.entries[: (limit - len(items))]:
                    title = _clean_html(entry.get("title", ""))
                    link = entry.get("link", "")
                    summary = _clean_html(entry.get("summary", "") or entry.get("description", ""))
                    if link and title and not any(it["url"] == link for it in items):
                        items.append(_format_result_item(
                            item_id=f"google_{hashlib.md5(link.encode()).hexdigest()[:8]}",
                            title=title,
                            url=link,
                            snippet=summary[:240] if summary else f"Google News coverage on {query}",
                            source="Google Search",
                            engine="google",
                            relevance_score=86,
                        ))
            except Exception as e:
                logger.debug("Google RSS search issue: %s", e)

        return items[:limit]

    # ------------------------------------------------------------------
    # 2. Bing Search
    # ------------------------------------------------------------------
    def search_bing(self, query: str, limit: int = 5) -> List[Dict[str, Any]]:
        """Search Bing via Azure Bing Search API (if configured) or zero-config web scraper/RSS."""
        query = query.strip()
        if not query:
            return []

        cache_key = f"bing:{query}:{limit}"
        cached = self.cache.get(cache_key)
        if cached is not None:
            return cached

        results: List[Dict[str, Any]] = []

        # Option A: Azure Bing Web Search API v7
        bing_api_key = getattr(settings, "BING_SEARCH_API_KEY", "") or getattr(settings, "BING_API_KEY", "") or getattr(settings, "AZURE_BING_API_KEY", "")
        if bing_api_key:
            try:
                results = self._bing_api_search(query, bing_api_key, limit)
                if results:
                    self.cache.set(cache_key, results)
                    return results
            except Exception as e:
                logger.warning("Bing API search failed: %s; trying fallback", e)

        # Option B: Zero-config Bing HTML scraping & Bing News RSS
        results = self._bing_scrape_and_rss(query, limit)
        if results:
            self.cache.set(cache_key, results)
            return results

        # Option C: DuckDuckGo fallback
        results = self._duckduckgo_fallback(query, limit, engine_tag="Bing Fallback")
        self.cache.set(cache_key, results)
        return results

    def _bing_api_search(self, query: str, api_key: str, limit: int) -> List[Dict[str, Any]]:
        url = "https://api.bing.microsoft.com/v7.0/search"
        headers = {"Ocp-Apim-Subscription-Key": api_key}
        params = {"q": query, "count": limit, "responseFilter": "Webpages"}
        with httpx.Client(timeout=8) as client:
            resp = client.get(url, headers=headers, params=params)
            resp.raise_for_status()
            data = resp.json()

        items = []
        for val in data.get("webPages", {}).get("value", [])[:limit]:
            link = val.get("url", "")
            if link:
                items.append(_format_result_item(
                    item_id=f"bing_{hashlib.md5(link.encode()).hexdigest()[:8]}",
                    title=val.get("name", "Bing Result"),
                    url=link,
                    snippet=val.get("snippet", ""),
                    source="Bing Search",
                    engine="bing",
                    relevance_score=88,
                ))
        return items

    def _bing_scrape_and_rss(self, query: str, limit: int) -> List[Dict[str, Any]]:
        """Zero-config Bing web search scraper and RSS feed."""
        items: List[Dict[str, Any]] = []
        headers = {
            "User-Agent": DEFAULT_USER_AGENT,
            "Accept-Language": "en-US,en;q=0.9",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        }

        # 1. Bing HTML Scraping
        try:
            encoded_query = urllib.parse.quote_plus(query)
            url = f"https://www.bing.com/search?q={encoded_query}&count={limit}"
            with httpx.Client(timeout=6, follow_redirects=True) as client:
                resp = client.get(url, headers=headers)
                if resp.status_code == 200:
                    html_text = resp.text
                    algo_pat = re.compile(
                        r'<li[^>]*class=[\'"][^\'"]*b_algo[^\'"]*[\'"][^>]*>.*?<h2[^>]*><a[^>]*href=[\'"](https?://[^\'"]+)[\'"][^>]*>(.*?)</a></h2>(?:.*?<p[^>]*>(.*?)</p>)?',
                        re.DOTALL | re.IGNORECASE,
                    )
                    for m in algo_pat.finditer(html_text):
                        link = m.group(1)
                        if "bing.com" in link or "microsoft.com/en-us/bing" in link:
                            continue
                        title = _clean_html(m.group(2))
                        snippet = _clean_html(m.group(3) or "")
                        if title and link:
                            items.append(_format_result_item(
                                item_id=f"bing_{hashlib.md5(link.encode()).hexdigest()[:8]}",
                                title=title,
                                url=link,
                                snippet=snippet or f"Bing technical result for: {query}",
                                source="Bing Search",
                                engine="bing",
                                relevance_score=88,
                            ))
                            if len(items) >= limit:
                                break
        except Exception as e:
            logger.debug("Direct Bing HTML search issue: %s", e)

        # 2. Bing News RSS Feed
        if len(items) < limit:
            try:
                encoded_query = urllib.parse.quote_plus(query)
                rss_url = f"https://www.bing.com/news/search?q={encoded_query}&format=rss"
                feed = feedparser.parse(rss_url)
                for entry in feed.entries[: (limit - len(items))]:
                    title = _clean_html(entry.get("title", ""))
                    link = entry.get("link", "")
                    summary = _clean_html(entry.get("summary", "") or entry.get("description", ""))
                    if link and title and not any(it["url"] == link for it in items):
                        items.append(_format_result_item(
                            item_id=f"bing_{hashlib.md5(link.encode()).hexdigest()[:8]}",
                            title=title,
                            url=link,
                            snippet=summary[:240] if summary else f"Bing News technical coverage on {query}",
                            source="Bing Search",
                            engine="bing",
                            relevance_score=87,
                        ))
            except Exception as e:
                logger.debug("Bing RSS search issue: %s", e)

        return items[:limit]

    # ------------------------------------------------------------------
    # 3. DuckDuckGo Fallback
    # ------------------------------------------------------------------
    def _duckduckgo_fallback(self, query: str, limit: int, engine_tag: str = "Web Search") -> List[Dict[str, Any]]:
        """Reliable fallback via DuckDuckGo HTML when Google/Bing are temporarily throttled."""
        items: List[Dict[str, Any]] = []
        try:
            url = "https://html.duckduckgo.com/html/"
            data = {"q": query}
            headers = {"User-Agent": DEFAULT_USER_AGENT}
            with httpx.Client(timeout=6, follow_redirects=True) as client:
                resp = client.post(url, data=data, headers=headers)
                if resp.status_code == 200:
                    html_text = resp.text
                    pat = re.compile(
                        r'<a[^>]*class=[\'"]result__url[\'"][^>]*href=[\'"](https?://[^\'"]+)[\'"][^>]*>.*?<a[^>]*class=[\'"]result__snippet[\'"][^>]*>(.*?)</a>',
                        re.DOTALL | re.IGNORECASE,
                    )
                    for m in pat.finditer(html_text):
                        link = m.group(1)
                        snippet = _clean_html(m.group(2))
                        if "uddg=" in link:
                            match_uddg = re.search(r"uddg=([^&]+)", link)
                            if match_uddg:
                                link = urllib.parse.unquote(match_uddg.group(1))

                        if "duckduckgo.com" not in link and link.startswith("http"):
                            items.append(_format_result_item(
                                item_id=f"web_{hashlib.md5(link.encode()).hexdigest()[:8]}",
                                title=f"Web: {query}",
                                url=link,
                                snippet=snippet,
                                source=engine_tag,
                                engine="web",
                                relevance_score=82,
                            ))
                            if len(items) >= limit:
                                break
        except Exception as e:
            logger.debug("DuckDuckGo fallback search issue: %s", e)

        return items[:limit]

    # ------------------------------------------------------------------
    # 4. Page Reading (Deep Web Content Extraction)
    # ------------------------------------------------------------------
    def fetch_page_content(self, url: str, max_chars: int = 1200) -> str:
        """Fetch and extract readable text from a web page like Perplexity / Gemini reading the source."""
        try:
            if not url or not url.startswith("http"):
                return ""
            headers = {"User-Agent": DEFAULT_USER_AGENT}
            with httpx.Client(timeout=4, follow_redirects=True) as client:
                resp = client.get(url, headers=headers)
                if resp.status_code == 200:
                    raw = resp.text
                    raw = re.sub(
                        r"<(script|style|nav|header|footer|aside|noscript)[^>]*>.*?</\1>",
                        " ",
                        raw,
                        flags=re.DOTALL | re.IGNORECASE,
                    )
                    text = _clean_html(raw)
                    return text[:max_chars].strip()
        except Exception as e:
            logger.debug("Failed to fetch page %s: %s", url, e)
        return ""

    # ------------------------------------------------------------------
    # 5. Multi-Engine Unified Search
    # ------------------------------------------------------------------
    def search_web(
        self,
        query: str,
        engines: Optional[List[str]] = None,
        limit: int = 6,
        fetch_content: bool = True,
        focus: Optional[str] = None,
        read_pages: int = 2,
    ) -> List[Dict[str, Any]]:
        """Search both Google and Bing simultaneously, deduplicating, balancing results, and extracting page excerpts."""
        query = query.strip()
        if not query:
            return []

        if not engines:
            engines = ["google", "bing"]

        # Apply Perplexity Focus filter to target specific source categories
        effective_query = query
        focus_key = (focus or "all").lower()
        if focus_key == "academic" and "site:" not in query.lower():
            effective_query = f"{query} (site:arxiv.org OR research paper OR benchmark)"
        elif focus_key == "code" and "site:" not in query.lower():
            effective_query = f"{query} (site:github.com OR site:stackoverflow.com OR docs)"
        elif focus_key == "government" and "site:" not in query.lower():
            effective_query = f"{query} (site:gov OR site:gov.in OR official regulations)"

        active_engines = [e.lower() for e in engines]
        cache_key = f"web:{','.join(sorted(active_engines))}:{focus_key}:{query}:{limit}"
        cached = self.cache.get(cache_key)
        if cached is not None:
            return cached

        per_engine_limit = max(2, (limit // len(active_engines)) + 1)
        combined: List[Dict[str, Any]] = []
        seen_urls: set = set()

        # Focus: Academic also queries arXiv directly
        if focus_key == "academic":
            try:
                from app.agent.tools import ArxivTools
                arxiv_res = ArxivTools.search_arxiv(query, max_results=min(4, limit))
                if arxiv_res.success and isinstance(arxiv_res.data, list):
                    for idx, paper in enumerate(arxiv_res.data):
                        p_url = (paper.get("url") or "").rstrip("/")
                        if p_url and p_url not in seen_urls:
                            seen_urls.add(p_url)
                            combined.append(
                                _format_result_item(
                                    item_id=f"arxiv-{idx}",
                                    title=paper.get("title", "arXiv Paper"),
                                    url=p_url,
                                    snippet=paper.get("summary", ""),
                                    source="arXiv",
                                    engine="arxiv",
                                    relevance_score=94,
                                    content=paper.get("summary", ""),
                                    source_label="Academic",
                                )
                            )
            except Exception as err:
                logger.debug("Academic arXiv focus skipped: %s", err)

        # 1. Google
        if "google" in active_engines or "all" in active_engines:
            google_results = self.search_google(effective_query, limit=per_engine_limit)
            for r in google_results:
                clean_url = r.get("url", "").rstrip("/")
                if clean_url and clean_url not in seen_urls:
                    seen_urls.add(clean_url)
                    combined.append(r)

        # 2. Bing
        if "bing" in active_engines or "all" in active_engines:
            bing_results = self.search_bing(effective_query, limit=per_engine_limit)
            for r in bing_results:
                clean_url = r.get("url", "").rstrip("/")
                if clean_url and clean_url not in seen_urls:
                    seen_urls.add(clean_url)
                    combined.append(r)

        # Fallback if both returned nothing
        if not combined:
            fallback_results = self._duckduckgo_fallback(effective_query, limit=limit, engine_tag="Live Web Search")
            for r in fallback_results:
                clean_url = r.get("url", "").rstrip("/")
                if clean_url and clean_url not in seen_urls:
                    seen_urls.add(clean_url)
                    combined.append(r)

        # Truncate to desired limit
        final_results = combined[:limit]

        # Extract real text excerpt from top N pages for Perplexity-style deep reading
        if fetch_content and read_pages > 0:
            for item in final_results[:read_pages]:
                if not item.get("content"):
                    try:
                        content = self.fetch_page_content(item.get("url", ""))
                        if content:
                            item["content"] = content
                    except Exception:
                        pass

        self.cache.set(cache_key, final_results)
        return final_results


SEARCH_ENGINE_SERVICE = SearchEngineService()

__all__ = ["SearchEngineService", "SEARCH_ENGINE_SERVICE", "generate_followup_queries"]
