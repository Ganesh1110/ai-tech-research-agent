"""Tests for replacing datasets with applications & ethical_hacking in Discovery."""

from unittest.mock import MagicMock, patch

from app.autonomous.coordinator import CATEGORY_WORKER_MAP, DISCOVERY_CATEGORIES
from app.autonomous.worker import JobWorker
from app.collectors.autonomous_sources import (
    _is_valid_official_site,
    fetch_ethical_hacking_tools,
    fetch_interesting_applications,
)


def test_discovery_categories_exclude_datasets_and_include_apps_and_security():
    assert "datasets" not in DISCOVERY_CATEGORIES
    assert "datasets" not in CATEGORY_WORKER_MAP
    assert "applications" in DISCOVERY_CATEGORIES
    assert "ethical_hacking" in DISCOVERY_CATEGORIES
    assert CATEGORY_WORKER_MAP["applications"] == "applications_collector"
    assert CATEGORY_WORKER_MAP["ethical_hacking"] == "ethical_hacking_collector"

    worker = JobWorker()
    assert "datasets_collector" not in worker._worker_handlers
    assert "applications_collector" in worker._worker_handlers
    assert "ethical_hacking_collector" in worker._worker_handlers


def test_is_valid_official_site_filters_social_and_repo_hosts():
    assert _is_valid_official_site("https://obsidian.md") is True
    assert _is_valid_official_site("https://freesewing.eu") is True
    assert _is_valid_official_site("https://github.com/user/repo") is False
    assert _is_valid_official_site("https://www.reddit.com/r/InternetIsBeautiful") is False
    assert _is_valid_official_site("not-a-url") is False


def test_fetch_interesting_applications_extracts_official_site_urls():
    rss_xml = b"""<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel><title>Show HN</title>
      <item>
        <title>Show HN: FreeSewing - Parametric sewing patterns</title>
        <link>https://freesewing.eu/</link>
        <description>&lt;p&gt;Open source sewing pattern platform.&lt;/p&gt;</description>
      </item>
      <item>
        <title>Show HN: GitHub Only Repo</title>
        <link>https://github.com/example/repo</link>
        <description>Should be skipped by official site filter</description>
      </item>
    </channel></rss>"""

    gh_payload = {
        "items": [
            {
                "name": "obsidian-app",
                "full_name": "example/obsidian-app",
                "html_url": "https://github.com/example/obsidian-app",
                "homepage": "https://obsidian.md",
                "description": "Private knowledge base app",
                "created_at": "2026-11-20T00:00:00Z",
            },
            {
                "name": "no-homepage",
                "full_name": "example/no-homepage",
                "html_url": "https://github.com/example/no-homepage",
                "homepage": "",
                "description": "Repo without official site",
            },
        ]
    }

    def fake_get(url, **kwargs):
        resp = MagicMock()
        resp.status_code = 200
        resp.raise_for_status = MagicMock()
        if "api.github.com" in url:
            resp.json.return_value = gh_payload
        elif "hnrss.org" in url:
            resp.content = rss_xml
        else:
            resp.content = b"<rss><channel></channel></rss>"
        return resp

    with patch("app.collectors.autonomous_sources.httpx.Client") as mock_client_cls:
        mock_client = mock_client_cls.return_value.__enter__.return_value
        mock_client.get.side_effect = fake_get

        items = fetch_interesting_applications(limit=10)

    urls = [item["url"] for item in items]
    assert "https://freesewing.eu" in urls
    assert "https://obsidian.md" in urls
    assert "https://github.com/example/repo" not in urls
    assert "https://github.com/example/no-homepage" not in urls
    for item in items:
        assert item["category"] == "applications"
        assert item["metadata"]["official_site"] is True


def test_fetch_ethical_hacking_tools_collects_security_items():
    kali_rss = b"""<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel><title>Kali Linux</title>
      <item>
        <title>Kali Linux 2026 Release</title>
        <link>https://www.kali.org/blog/kali-2026/</link>
        <description>New pentesting tools included.</description>
      </item>
    </channel></rss>"""

    gh_item = {
        "external_id": "https://github.com/sec/tool",
        "title": "sec/tool",
        "url": "https://github.com/sec/tool",
        "description": "OSINT scanner",
        "source": "github",
        "category": "ethical_hacking",
        "published_at": "2026-11-20T00:00:00Z",
        "metadata": {"stars": 500},
    }

    def fake_get(url, **kwargs):
        resp = MagicMock()
        resp.status_code = 200
        resp.raise_for_status = MagicMock()
        if "kali.org" in url:
            resp.content = kali_rss
        else:
            resp.content = b"<rss><channel></channel></rss>"
        return resp

    with patch("app.collectors.autonomous_sources.fetch_github_category", return_value=[gh_item]), \
         patch("app.collectors.autonomous_sources.httpx.Client") as mock_client_cls:
        mock_client = mock_client_cls.return_value.__enter__.return_value
        mock_client.get.side_effect = fake_get

        items = fetch_ethical_hacking_tools(limit=10)

    assert len(items) == 2
    assert all(item["category"] == "ethical_hacking" for item in items)
    assert any(item["url"] == "https://www.kali.org/blog/kali-2026/" for item in items)
