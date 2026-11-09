"""Canonicalize source URLs used as deduplication keys."""

from urllib.parse import urlsplit, urlunsplit


def canonicalize_source_url(url: str | None) -> str:
    value = (url or "").strip()
    if not value:
        return ""

    parsed = urlsplit(value)
    if not parsed.scheme or not parsed.netloc:
        return value.split("#", 1)[0].split("?", 1)[0].strip().lower()

    scheme = parsed.scheme.lower()
    hostname = (parsed.hostname or "").lower()
    try:
        port = parsed.port
    except ValueError:
        port = None
    if ":" in hostname and not hostname.startswith("["):
        hostname = f"[{hostname}]"
    if port and not ((scheme == "http" and port == 80) or (scheme == "https" and port == 443)):
        hostname = f"{hostname}:{port}"

    path = parsed.path.rstrip("/") or "/"
    return urlunsplit((scheme, hostname, path, "", ""))


__all__ = ["canonicalize_source_url"]
