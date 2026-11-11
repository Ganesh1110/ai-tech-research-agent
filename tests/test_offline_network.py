"""Verify test suites run strictly offline with zero real DNS or socket network attempts."""

import socket
import unittest
from unittest.mock import patch

import tests  # noqa: F401


class TestOfflineNetworkGuard(unittest.TestCase):
    """Ensure previously network-hitting test suites perform zero DNS lookups."""

    def test_founder_os_idea_validation_and_llm_suites_make_zero_dns_calls(self):
        from tests.test_founder_os import TestFounderOS
        from tests.test_idea_validation import TestIdeaValidationAndProblemRadar
        from tests.test_llm_provider import TestLLMProviderSetup

        loader = unittest.TestLoader()
        suite = unittest.TestSuite(
            [
                loader.loadTestsFromTestCase(TestFounderOS),
                loader.loadTestsFromTestCase(TestIdeaValidationAndProblemRadar),
                loader.loadTestsFromTestCase(TestLLMProviderSetup),
            ]
        )

        dns_calls = []

        def _forbid_dns(*args, **kwargs):
            dns_calls.append(args)
            raise AssertionError(f"Unexpected real DNS lookup attempted during offline tests: {args}")

        with patch.object(socket, "getaddrinfo", side_effect=_forbid_dns):
            result = unittest.TestResult()
            suite.run(result)

        failures = result.failures + result.errors
        self.assertEqual(failures, [], f"Tests failed offline: {failures}")
        self.assertEqual(
            dns_calls,
            [],
            f"Real DNS calls were attempted ({len(dns_calls)} calls); first={dns_calls[:3]}",
        )


if __name__ == "__main__":
    unittest.main()
