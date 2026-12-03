import logging
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Dict, List, Optional

import feedparser
import httpx

logger = logging.getLogger(__name__)

DEFAULT_RSS_TIMEOUT_SECONDS = 12.0


RSS_FEEDS = {
    "react-native": [
        "https://reactnative.dev/blog/rss.xml",
    ],

    "ai-llm": [
        "https://huggingface.co/blog/feed.xml",
        "https://www.marktechpost.com/feed/",
        "https://the-decoder.com/feed/",
    ],

    "ai-news": [
        "https://www.marktechpost.com/feed/",
        "https://the-decoder.com/feed/",
        "https://tldr.tech/api/rss/ai",
        "https://tldr.tech/api/rss/tech",
    ],

    "agentic-ai": [
        "https://blog.langchain.dev/rss/",
        "https://simonwillison.net/atom/everything/",
        "https://openai.com/news/rss.xml",
    ],

    "automation": [
        "https://blog.n8n.io/rss/",
    ],

    "engineering": [
        "https://github.blog/feed/",
        "https://blog.cloudflare.com/rss/",
        "https://netflixtechblog.com/feed",
        "https://vercel.com/atom",
        "https://blog.bytebytego.com/feed",
        "https://martinfowler.com/feed.atom",
        "https://newsletter.pragmaticengineer.com/feed",
    ],

    "devtools": [
        "https://changelog.com/feed",
        "https://lobste.rs/rss",
        "https://dev.to/feed/tag/opensource",
        "https://tldr.tech/api/rss/webdev",
        "https://cprss.s3.amazonaws.com/javascriptweekly.com.xml",
        "https://css-tricks.com/feed/",
    ],

    "devops": [
        "https://tldr.tech/api/rss/devops",
        "https://kubernetes.io/feed.xml",
        "https://www.docker.com/blog/feed/",
    ],

    "security": [
        "https://tldr.tech/api/rss/infosec",
        "https://krebsonsecurity.com/feed/",
    ],

    "design": [
        "https://tldr.tech/api/rss/design",
    ],

    "qa-testing": [
        "https://www.selenium.dev/blog/index.xml",
        "https://www.ministryoftesting.com/feeds/blogs",
        "https://dev.to/feed/tag/testing",
    ],

    "java": [
        "https://spring.io/blog.atom",
        "https://dev.to/feed/tag/java",
    ],

    "php": [
        "https://laravel-news.com/feed",
        "https://symfony.com/blog/rss.xml",
    ],

    "python": [
        "https://realpython.com/atom.xml",
        "https://blog.python.org/feeds/posts/default",
        "https://pycoders.com/feed",
    ],

    "ml-dl": [
        "https://pytorch.org/blog/feed.xml",
        "https://blog.tensorflow.org/feeds/posts/default",
    ],

    "seo": [
        "https://developers.google.com/search/blog/atom.xml",
        "https://www.searchenginejournal.com/feed/",
        "https://moz.com/blog/feed",
        "https://tldr.tech/api/rss/marketing",
    ],
}


def parse_published(entry):

    parsed = entry.get("published_parsed")

    if parsed:
        return datetime(
            *parsed[:6],
            tzinfo=timezone.utc
        )

    published = entry.get("published")

    if published:
        try:
            return parsedate_to_datetime(published)
        except (TypeError, ValueError):
            pass

    return None


def fetch_rss_feeds(
    timeout: float = DEFAULT_RSS_TIMEOUT_SECONDS,
    feeds: Optional[Dict[str, List[str]]] = None,
):
    """Fetch configured RSS feeds using bounded HTTP timeouts before local feedparser parsing."""

    results = []
    failures = []
    feed_map = feeds if feeds is not None else RSS_FEEDS
    http_timeout = httpx.Timeout(timeout, connect=min(timeout, 4.0), read=timeout)

    with httpx.Client(timeout=http_timeout, follow_redirects=True) as client:

        for category, urls in feed_map.items():

            for feed_url in urls:

                try:

                    response = client.get(feed_url)
                    response.raise_for_status()

                    feed = feedparser.parse(
                        response.content
                    )

                    for entry in feed.entries:

                        url = entry.get("link")

                        if not url:
                            continue

                        results.append({
                            "title": entry.get(
                                "title", "Untitled"
                            ),

                            "url": url,

                            "description": entry.get(
                                "summary", ""
                            ),

                            "source": "rss",

                            "category": category,

                            "published_at": parse_published(
                                entry
                            ),

                            "metadata": {
                                "feed_url": feed_url,
                                "author": entry.get(
                                    "author", ""
                                )
                            }
                        })

                    logger.info(
                        f"[RSS] {category}: {len(feed.entries)} entries"
                    )

                except Exception as error:

                    failures.append(f"{feed_url}: {error}")
                    logger.warning(
                        f"[RSS ERROR] {feed_url}: {error}"
                    )

    if not results and failures:
        raise RuntimeError("All RSS feeds failed: " + "; ".join(failures[:3]))

    return results