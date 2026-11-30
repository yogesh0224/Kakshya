"""Allowlisted cache diagnostics; no Django/Redis import or key operations."""
from urllib.parse import urlsplit

MAX_COUNTER = 2**63 - 1
REDIS_BACKEND = "django.core.cache.backends.redis.RedisCache"
CACHE_LABELS = {
    REDIS_BACKEND: "redis",
    "django.core.cache.backends.locmem.LocMemCache": "process-local",
    "django.core.cache.backends.dummy.DummyCache": "dummy",
}
POLICIES = frozenset({
    "noeviction", "allkeys-lru", "allkeys-lfu", "allkeys-random",
    "volatile-lru", "volatile-lfu", "volatile-random", "volatile-ttl",
    "allkeys-lrm", "volatile-lrm",
})


def local_redis_url(location):
    """Only a single explicit loopback TCP URL; reject option overrides.

    A tunnel may still reach a remote server. Operator confirmation of the
    target is mandatory. Never return parsed URL details in a report.
    """
    if not isinstance(location, str) or not location or len(location) > 4096:
        return False
    if any(ord(char) <= 32 or ord(char) == 127 for char in location):
        return False
    try:
        parsed = urlsplit(location)
        port = parsed.port
        return (
            parsed.scheme in ("redis", "rediss")
            and parsed.hostname in ("localhost", "127.0.0.1", "::1")
            and (port is None or 1 <= port <= 65535)
            and not parsed.query and not parsed.fragment
            and "?" not in location and "#" not in location
            and (parsed.path in ("", "/") or (
                parsed.path.startswith("/") and parsed.path[1:].isascii()
                and parsed.path[1:].isdecimal() and len(parsed.path) <= 10
            ))
        )
    except (ValueError, UnicodeError):
        return False


def integer(value):
    return value if type(value) is int and 0 <= value <= MAX_COUNTER else None


def fields(source, names):
    if not isinstance(source, dict):
        source = {}
    return {name: integer(source.get(name)) for name in names}


def cache_configuration(backend, lobby_enabled, debug):
    label = CACHE_LABELS.get(backend, "other") if isinstance(backend, str) else "other"
    return {
        "backend": label,
        "classroom_lobby_enabled": bool(lobby_enabled),
        "debug": bool(debug),
        "distributed_cache_configured": label == "redis",
        "distributed_throttle_enforcement_verified": False,
        "risk": "shared_cache_requires_runtime_verification" if label == "redis" else
                "no_verified_shared_throttle_or_presence_state",
    }


def summarize(memory, stats, clients):
    """INFO counters describe the server, not Kakshya's keys or users."""
    mem = fields(memory, (
        "used_memory", "used_memory_rss", "used_memory_peak", "maxmemory",
        "mem_not_counted_for_evict",
    ))
    counters = fields(stats, (
        "keyspace_hits", "keyspace_misses", "evicted_keys", "expired_keys",
        "rejected_connections", "total_commands_processed",
    ))
    connections = fields(clients, (
        "connected_clients", "blocked_clients", "maxclients",
    ))
    policy_value = memory.get("maxmemory_policy") if isinstance(memory, dict) else None
    policy = policy_value if isinstance(policy_value, str) and policy_value in POLICIES else None
    used, maximum = mem["used_memory"], mem["maxmemory"]
    # Redis excludes some replication/AOF buffers from eviction accounting.
    # Do not present raw used_memory/maxmemory as exact eviction headroom.
    ratio = 100 * used / maximum if used is not None and maximum is not None and maximum > 0 else None
    hits, misses = counters["keyspace_hits"], counters["keyspace_misses"]
    hit_pct = (100 * hits / (hits + misses)
               if hits is not None and misses is not None and hits + misses > 0 else None)
    if maximum == 0:
        pressure = "no_redis_maxmemory_configured"
    elif ratio is None:
        pressure = "unknown"
    elif used * 10 >= maximum * 9:
        pressure = "critical"
    elif used * 10 >= maximum * 7:
        pressure = "warning"
    else:
        pressure = "below_advisory_threshold"
    return {
        "scope": "server_wide_info_not_application_attribution",
        "memory_bytes": mem,
        "raw_used_vs_maxmemory_pct": round(ratio, 2) if ratio is not None else None,
        "raw_memory_pressure_signal": pressure,
        "maxmemory_policy": policy,
        "security_state_eviction_risk": (
            "unknown" if policy is None else
            "writes_can_fail_at_capacity" if policy == "noeviction" else
            "policy_can_evict_throttle_or_presence_state"
        ),
        "cumulative_stats": counters,
        "cumulative_lookup_hit_pct": round(hit_pct, 2) if hit_pct is not None else None,
        "client_counts": connections,
        "historical_eviction_signal": (
            "unknown" if counters["evicted_keys"] is None else
            "observed_since_counter_start" if counters["evicted_keys"] > 0 else
            "zero_in_reported_counter"
        ),
        "not_certified": [
            "current_throttle_correctness", "atomic_rate_limit_enforcement",
            "per_application_hit_rate_or_memory", "key_ttl_distribution",
            "peak_load_or_provider_memory_limit", "billing",
        ],
    }


def collect_info(client):
    """Three fixed INFO sections, never enumerate keys, clients or config."""
    values = {}
    unavailable = []
    for section in ("memory", "stats", "clients"):
        try:
            result = client.info(section)
            if not isinstance(result, dict):
                raise ValueError("Unavailable INFO section.")
            values[section] = result
        except Exception:
            # ACL denial/outage/protocol errors can contain private endpoints.
            # Do not expose or retry with broader commands or credentials.
            values[section] = {}
            unavailable.append(section)
    return {
        "status": "INFO_OBSERVED" if not unavailable else "PARTIAL_OR_UNAVAILABLE",
        "unavailable_sections": unavailable,
        **summarize(values["memory"], values["stats"], values["clients"]),
    }
