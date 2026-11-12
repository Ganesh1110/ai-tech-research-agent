"""Centralized secret detection and redaction for presentation, logs, checkpoints, and APIs."""

from __future__ import annotations

import logging
import re
from typing import Any, Dict, List, Optional, Pattern, Tuple
from urllib.parse import urlsplit, urlunsplit

REDACTED = "[REDACTED]"

SENSITIVE_KEY_PATTERNS: Tuple[str, ...] = (
    "password",
    "passwd",
    "secret",
    "api_key",
    "api-key",
    "apikey",
    "access_token",
    "refresh_token",
    "authorization",
    "bearer",
    "client_secret",
    "private_key",
    "database_url",
    "connection_string",
    "credential",
    "x-api-key",
)

# Ordered list of (name, compiled_regex, replacement)
_TEXT_SECRET_PATTERNS: List[Tuple[str, Pattern[str], str]] = [
    (
        "private_key_block",
        re.compile(
            r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----",
            re.IGNORECASE,
        ),
        REDACTED,
    ),
    (
        "bearer_token",
        re.compile(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE),
        r"\1" + REDACTED,
    ),
    (
        "db_url_credentials",
        re.compile(
            r"((?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp)://)[^:\s/@]+:[^@\s/]+@",
            re.IGNORECASE,
        ),
        r"\1" + REDACTED + "@",
    ),
    (
        "openai_or_sk_key",
        re.compile(r"\bsk-[A-Za-z0-9\-_]{12,}\b"),
        REDACTED,
    ),
    (
        "github_token",
        re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b"),
        REDACTED,
    ),
    (
        "aws_access_key",
        re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
        REDACTED,
    ),
    (
        "google_api_key",
        re.compile(r"\bAIza[0-9A-Za-z\-_]{20,}\b"),
        REDACTED,
    ),
    (
        "slack_token",
        re.compile(r"\bxox[baprs]-[A-Za-z0-9\-]{10,}\b"),
        REDACTED,
    ),
    (
        "inline_kv_secret",
        re.compile(
            r"(\b(?:password|passwd|secret|api_key|api-key|apikey|access_token|refresh_token|client_secret|credential)\s*[:=]\s*[\"']?)([^\s\"',;\}]+)",
            re.IGNORECASE,
        ),
        r"\1" + REDACTED,
    ),
]


def register_secret_pattern(name: str, pattern: str | Pattern[str], replacement: str = REDACTED) -> None:
    """Register an additional regex pattern for secret redaction."""
    compiled = re.compile(pattern) if isinstance(pattern, str) else pattern
    _TEXT_SECRET_PATTERNS.append((name, compiled, replacement))


def is_sensitive_key(key: Any) -> bool:
    """Return True if a mapping key matches a configured sensitive key pattern."""
    low = str(key or "").strip().lower()
    if not low:
        return False
    return any(pat in low for pat in SENSITIVE_KEY_PATTERNS)


def redact_url(url: str) -> str:
    """Strip embedded username:password credentials from a URL while preserving structure."""
    if not isinstance(url, str) or not url:
        return url
    try:
        parts = urlsplit(url)
        if parts.username is not None or parts.password is not None:
            host = parts.hostname or ""
            if parts.port is not None:
                host = f"{host}:{parts.port}"
            netloc = f"{REDACTED}@{host}"
            return urlunsplit((parts.scheme, netloc, parts.path, parts.query, parts.fragment))
    except Exception:
        pass
    return redact_text(url)


def redact_text(text: str) -> str:
    """Redact embedded secrets, tokens, private keys, and DB credentials from text."""
    if not isinstance(text, str) or not text:
        return text
    out = text
    for _, regex, repl in _TEXT_SECRET_PATTERNS:
        out = regex.sub(repl, out)
    return out


def redact_value(value: Any, key_hint: Optional[str] = None) -> Any:
    """Recursively redact dicts, lists, tuples, sets, and strings."""
    if key_hint is not None and is_sensitive_key(key_hint):
        if value is None:
            return None
        return REDACTED

    if isinstance(value, dict):
        return {k: redact_value(v, key_hint=str(k)) for k, v in value.items()}
    if isinstance(value, list):
        return [redact_value(item) for item in value]
    if isinstance(value, tuple):
        return tuple(redact_value(item) for item in value)
    if isinstance(value, set):
        return {redact_value(item) for item in value}
    if isinstance(value, str):
        if key_hint and "url" in key_hint.lower() and "://" in value:
            return redact_url(value)
        return redact_text(value)
    return value


def redact_dict(data: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Return a deep-redacted copy of a dictionary without mutating the input."""
    if not isinstance(data, dict):
        return {}
    return {k: redact_value(v, key_hint=str(k)) for k, v in data.items()}


class RedactingLogFilter(logging.Filter):
    """Logging filter that redacts secrets from log record messages and args."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = redact_text(record.msg)
        if record.args:
            if isinstance(record.args, dict):
                record.args = redact_dict(record.args)
            elif isinstance(record.args, tuple):
                record.args = tuple(redact_value(a) for a in record.args)
        return True
