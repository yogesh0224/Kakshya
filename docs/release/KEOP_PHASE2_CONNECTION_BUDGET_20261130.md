# Phase 2.5 — PostgreSQL connection capacity (#249, #251)

Base 6d865788686c26968eaf7243a35c8186044c20f4: owner reports Phase 2.4 verification passed; raw log unavailable. No new DB, schema/data change, provider modification, deployment, worker configuration or CI dispatch.

Current settings: PostgreSQL CONN_MAX_AGE=60, default health checks off. Local Phase 2.1 reported one connection to current DB, cluster max100; this does NOT establish cluster usage, ordinary application slots, peak or deployed pool topology. No worker/thread/replica counts committed. Historical browser exhaustion was on a disposable cluster with overlapping browser servers; dedicated tests/keop_browser_settings.py already sets max age zero. Do not use this incident as evidence of production pressure or raise max_connections. Keep production defaults unchanged pending measurement.

Run from verified intended local Windows checkout:

    python backend\manage.py keop_connection_report --confirm-local

The command enforces DEBUG PostgreSQL, loopback/empty host, explicit owner confirmation, top-level read-only repeatable-read transaction with 5s statement/1s lock timeout. A local tunnel can still reach a remote instance; verify actual target. One aggregate pg_stat_activity SELECT, no raw query strings, identifiers, usernames, DB names, IPs, credentials, statistics resets or session termination. Counts client backends cluster-wide and current database, including diagnostic connection. PostgreSQL pre-16 does not expose additional reserved_connections; missing setting contributes zero. State visibility may be restricted: NULL state counted as unknown, not idle. Conservative ordinary headroom subtracts all observed client backends, even if some occupy reserved slots. Snapshot is not a high-water mark, cannot describe provider-side pools, and database observer contributes its own connection.

Optional explicit scenario (illustration ONLY, not actual deployment configuration):

    python backend\manage.py keop_connection_report --confirm-local --replicas 2 --workers 2 --threads 4 --rollout-extra-replicas 1 --other-clients 8 --safety-headroom 10

All six values required for modeling, no guessed deployment defaults. Direct synchronous one DB connection per worker thread; steady app = replicas * workers * threads; rolling app = (replicas + extra replicas) * workers * threads; required ordinary slots = rolling app + other simultaneous clients + safety headroom. Other clients is owner-provided peak assumption, not current observed count (which could double count app workers). Ordinary ceiling excludes PostgreSQL reserved slots. This is a conservative planning model for a single direct DB alias, not proof of safe deployment, not valid for arbitrary ASGI/async executors, multiple aliases, transaction poolers or unspecified worker classes. Use actual deployment maximum concurrent workers, background jobs, migrations, admin, monitoring and rolling overlap. Persistent connections change retention/churn, not concurrency ceiling. Do not reduce max age, add pooler or alter health-check settings without measured connect overhead and peak workload. Compare representative fixed-window samples and errors before changing config. No hosting savings claimed.

Six standalone mock/arithmetic tests added to Docker allowlist; expected 36 Python, unchanged 604 frontend. Runtime report and tests pending owner verification; Phase 2.2 DB tests remain open. Next Phase 2.6: sanitized timing and repeatable existing-data measurements; release HOLD.
