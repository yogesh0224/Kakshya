# Phase 5.3 — shared cache resource and security diagnostics (#251, #252)

Base ec2ec800f7e38f992470d36e953dee14b5afa15e. Phase 5.2 local observation 2026-11-30T16:39:01.174026+00:00: 97 ordinary connection slots, 31 observed clients (1 active incl diagnostic, 30 idle, 0 idle-in-transaction), 66 conservative headroom, CONN_MAX_AGE 60s. No connection tuning based on one snapshot. Phase 5.1 raw resource reports still absent.

Repository audit: default cache is process-local unless KAKSHYA_REDIS_URL configured. Non-debug classroom lobby requires a shared Redis URL. DRF scoped throttles and ephemeral board presence share default cache; room heartbeat freshness 75s and last-seen TTL seven days, generation/session-specific, missing/cache failure is unknown, not authorization. Existing Redis worker smoke test deliberately mutates its disposable test throttle keys; not to be run against current Redis. Shared cache is necessary, not proof of atomic/global enforcement: DRF throttling can race under concurrent requests. No TTL, throttle rate, cache backend, presence or permission behavior changed.

New keop_cache_report defaults to allowlisted configuration only, no DB/cache access. Optional --redis --confirm-local requires DEBUG, exact built-in RedisCache, single supported loopback TCP URL (redis/rediss), no URL option overrides/custom OPTIONS; confirm actual target because local tunnels can forward elsewhere. Existing Redis only, no new service, no cache mutation. Direct redis-py client with 2s socket/connect timeouts and zero retries configured, no wall-clock guarantee for connection/DNS/handshake. Fixed INFO memory/stats/clients only (normal Redis connection handshake may send AUTH/SELECT/client metadata; no application keys). No CONFIG/KEYS/SCAN/GET/SET/TTL/FLUSH, raw replies, URL, identities or exception strings emitted. INFO can require permissions; partial ACL denial/unavailable reported, no broadening permissions. INFO_OBSERVED means sections returned dictionaries, not all fields known; no Redis configured explicitly NOT_CONFIGURED. Unknown counters remain null. No metrics without opt-in; no background poll. Close private diagnostic client.

Server-wide used/RSS/peak/maxmemory and non-eviction accounting buffer metric where available; raw used/maxmemory 70/90% advisory thresholds (not exact eviction headroom or hosting limit). maxmemory zero means no Redis-level cap, not unlimited host RAM. Policy allowlist: eviction policies can discard security/presence state including volatile TTL keys; noeviction can reject writes under pressure. Do not recommend changing policy or lowering memory absent provider/security review. Eviction/expiry/lookup hit/miss/commands/rejected-connections cumulative server counters, client counts, hit ratio only for positive denominator. No reset, rate computation or cross-server comparison. Counters include unrelated workloads, can reset, and high hit rates do not demonstrate valid throttling. Actual TTL distribution, per-key/tenant memory, Redis peak under load, shared-state fault tolerance and actual billed usage remain unmeasured.

After exact archive Docker pass:
    python backend\manage.py keop_cache_report
    echo %ERRORLEVEL%

Only if already using intended local Redis:
    python backend\manage.py keop_cache_report --redis --confirm-local
    echo %ERRORLEVEL%

No need to create Redis to run default report. Seven standalone tests, expected 105 Python / 640 frontend; not executed here. Actual Redis INFO/runtime and concurrency acceptance pending. No new DB/cache service, migration, dependency, worktree, CI, merge or deployment. Release HOLD.
