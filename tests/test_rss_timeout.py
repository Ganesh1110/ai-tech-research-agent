"""Step 6 tests: explicit RSS/feedparser fetch timeout verified against a mocked hanging server."""

import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import tests  # noqa: F401


class _HangingRSSHandler(BaseHTTPRequestHandler):
    release_event = threading.Event()

    def do_GET(self):
        # Hold the connection open until test cleanup or timeout triggers on client.
        self.release_event.wait(timeout=5.0)
        try:
            self.send_response(200)
            self.end_headers()
        except OSError:
            pass

    def log_message(self, format, *args):  # noqa: A002
        return


class TestRSSTimeout(unittest.TestCase):
    """Verify RSS and AI automation feed fetchers abort promptly on hanging servers."""

    def setUp(self):
        _HangingRSSHandler.release_event = threading.Event()
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), _HangingRSSHandler)
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        _HangingRSSHandler.release_event.set()
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2.0)

    def test_fetch_rss_feeds_aborts_promptly_on_hanging_server(self):
        from app.collectors.rss import fetch_rss_feeds

        hanging_url = f"http://127.0.0.1:{self.port}/slow-rss.xml"
        t0 = time.monotonic()
        with self.assertRaises(RuntimeError) as ctx:
            fetch_rss_feeds(timeout=0.25, feeds={"test": [hanging_url]})
        elapsed = time.monotonic() - t0
        self.assertLess(elapsed, 2.0, f"RSS fetch hung for {elapsed:.2f}s instead of timing out")
        self.assertIn("failed", str(ctx.exception).lower())

    def test_fetch_ai_automation_feeds_aborts_promptly_on_hanging_server(self):
        from app.collectors.autonomous_sources import fetch_ai_automation_feeds

        hanging_url = f"http://127.0.0.1:{self.port}/slow-automation.xml"
        t0 = time.monotonic()
        with self.assertRaises(RuntimeError) as ctx:
            fetch_ai_automation_feeds(timeout=0.25, feeds=[hanging_url])
        elapsed = time.monotonic() - t0
        self.assertLess(elapsed, 2.0, f"AI automation RSS fetch hung for {elapsed:.2f}s")
        self.assertIn("failed", str(ctx.exception).lower())


    def test_fetch_rss_feeds_configures_explicit_httpx_timeout_and_handles_read_timeout(self):
        """Even offline, verify httpx.Client receives bounded Timeout and ReadTimeout raises RuntimeError."""
        from unittest.mock import MagicMock, patch
        import httpx
        from app.collectors.rss import fetch_rss_feeds

        captured_timeouts = []
        orig_client_cls = httpx.Client

        def _client_factory(*args, **kwargs):
            captured_timeouts.append(kwargs.get("timeout"))
            mock_client = MagicMock()
            mock_client.__enter__.return_value = mock_client
            mock_client.get.side_effect = httpx.ReadTimeout("mocked hanging server read timeout")
            return mock_client

        with patch("app.collectors.rss.httpx.Client", side_effect=_client_factory):
            with self.assertRaises(RuntimeError) as ctx:
                fetch_rss_feeds(timeout=1.5, feeds={"test": ["https://example.com/hang.xml"]})

        self.assertIn("timeout", str(ctx.exception).lower())
        self.assertEqual(len(captured_timeouts), 1)
        self.assertIsInstance(captured_timeouts[0], httpx.Timeout)
        self.assertEqual(captured_timeouts[0].read, 1.5)
        self.assertLessEqual(captured_timeouts[0].connect, 4.0)


if __name__ == "__main__":
    unittest.main()
