# Redis attempt acceptance — 2026-12-01

Base 713361dd5c34d90a19151b4e441479d11e2ca665. Previous atomic attempt implementation verification not yet supplied. Add an offline Docker integration smoke (real Django LocMem/RedisCache classes and DRF error mapping; mock Redis client only, dummy DB, network disabled) to verify namespace, primary selection, 429, 503 and no-store without relying solely on standalone mocks. Existing production image boot checks remain unchanged. No production application code changes in this increment.

Run exact-head Docker source/frontend and backend builds. Expected 176 standalone Python / 649 frontend plus PASS_OFFLINE_ATTEMPT_ADAPTER and BACKEND_PACKAGE_PASS. Offline checks do not execute Lua on Redis.

Existing local Redis only: first run python backend/manage.py keop_cache_report. If configured Redis, and operator has confirmed it is genuinely local (not a tunnel, shared production or other application's Redis), run:

    python backend/manage.py keop_redis_attempt_acceptance --confirm-local

Requires DEBUG, one loopback URL and no custom OPTIONS. No .env edits, provisioning, migrations, DB test runner or DB operations. Temporary in-process cache override uses same endpoint, fresh random key prefix, bounded timeouts and zero configured retries. 32 attempts including one initial reservation and 31 across eight threads; expect exactly 5 allowed, 27 limited, 0 unavailable, exact stored count, nonextended positive TTL, independent allowance, malformed counter refusal and preservation. Three synthetic keys with 60-second expiration; no scans, clear, deletes, production data or persistent keys. Concurrent threads, not independent OS worker processes or HTTP requests. Missing Redis is HOLD, not a pass. Do not create a Redis service merely to pass this check. Redis eviction/restart, actual expiry-boundary stress, cross-process presence, distributed DRF throttles, real PIN and DB concurrency still pending. No new DB/worktree/deploy/main changes. Release HOLD.
