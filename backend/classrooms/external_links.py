"""Fail-closed external URL policy for both new and historic class resources.

Do not rewrite saved links in migrations; unsafe legacy URLs simply stop being
returned as actionable destinations until an authorized teacher repairs them.
"""
from urllib.parse import urlsplit


def safe_external_http_url(value):
    if not isinstance(value, str):
        return ""
    url = value.strip()
    if not url or "\\" in url or any(ord(char) < 32 or ord(char) == 127 for char in url):
        return ""
    try:
        parsed = urlsplit(url)
        if parsed.scheme.lower() not in ("http", "https") or not parsed.hostname:
            return ""
        if parsed.username is not None or parsed.password is not None:
            return ""
        # urlsplit accepts ports outside the TCP range until parsed.port is
        # accessed. Never provide a potentially misleading destination.
        if parsed.port is not None and not 1 <= parsed.port <= 65535:
            return ""
    except ValueError:
        return ""
    return url
