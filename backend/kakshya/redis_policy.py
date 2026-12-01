"""Single-primary Redis connection policy; no connection is opened here."""
from urllib.parse import urlsplit

CONNECT_TIMEOUT = 2
SOCKET_TIMEOUT = 2


def supported_redis_url(value):
    # Django splits LOCATION on commas/semicolons; redis-py URL query options
    # override pool kwargs. Restrict to one TCP endpoint, percent-encoded
    # credentials if needed, and an optional database path.
    if not isinstance(value, str) or not value or len(value) > 4096:
        return False
    if any(ord(c) <= 32 or ord(c) == 127 or c in "? #;,\\"
           for c in value):
        return False
    try:
        parsed = urlsplit(value)
        host = parsed.hostname
        return (
            parsed.scheme in ("redis", "rediss")
            and bool(host) and "%" not in host
            and (parsed.port is None or 1 <= parsed.port <= 65535)
            and (parsed.path in ("", "/") or (
                parsed.path.startswith("/") and parsed.path[1:].isascii()
                and parsed.path[1:].isdecimal() and len(parsed.path) <= 10
            ))
        )
    except (ValueError, UnicodeError):
        return False


def redis_options():
    from redis.backoff import NoBackoff
    from redis.retry import Retry

    return {
        "socket_connect_timeout": CONNECT_TIMEOUT,
        "socket_timeout": SOCKET_TIMEOUT,
        "retry": Retry(NoBackoff(), 0),
        "retry_on_timeout": False,
    }


def matches_redis_options(options):
    # Only accept the exact application policy for the local diagnostics.
    # Retry.get_retries is public in pinned redis-py 6.4.
    from redis.retry import Retry

    if not isinstance(options, dict) or set(options) != {
        "socket_connect_timeout", "socket_timeout", "retry", "retry_on_timeout",
    }:
        return False
    return (
        type(options["socket_connect_timeout"]) is int
        and options["socket_connect_timeout"] == CONNECT_TIMEOUT
        and type(options["socket_timeout"]) is int
        and options["socket_timeout"] == SOCKET_TIMEOUT
        and options["retry_on_timeout"] is False
        and type(options["retry"]) is Retry
        and options["retry"].get_retries() == 0
    )
