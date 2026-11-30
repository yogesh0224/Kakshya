# Phase 5.5 — operational signals and budget alert readiness (#251, #295, #252)

Base 43245f771d6b830dd3a180347878f441d366d47f; owner reports Phase 5.4 working/verified, raw Docker/example output absent. No actual provider spending report, production API window or raw Redis INFO available. Local Phase 5.2 observed 31/97 ordinary slots, 30 idle, zero idle-in-transaction, 66 headroom; one snapshot, not peak.

New offline scripts/keop_operational_signals.py consumes sanitized existing connection/cache/storage JSON reports, optional v2 API summary with operator-attested offset-aware window end, optional strictly shaped current UTC billing-month spend snapshot. File cap 1 MiB each, duplicate JSON keys rejected, only fixed signal/workload labels and bounded metrics emitted. No server, external app, network, DB, Redis, raw log reading, live notification or scheduler. Report ages: 24h for DB/cache/API/spend, 7d for storage; stale, future, naive, missing or invalid evidence unknown, not healthy. Scope validation is limited; operator must verify same environment, exact commit, complete windows and trusted evidence. No inference of production status from local measurements. Inputs are snapshots, not cryptographic proof; no alert dedup/escalation/recovery tracking.

| Signal | Advisory trigger |
| --- | --- |
| PostgreSQL ordinary-slot pressure | 70% warning, 90% critical, all observed clients conservatively count |
| Idle in transaction | any warning; unknown client states prevent a normal claim |
| Redis raw used/maxmemory | 70/90%, no cap/unknown unavailable; not exact eviction-accounting headroom |
| Redis historical eviction or connection rejection | any nonzero warning; cumulative, not new incident |
| Redis eviction policy | eviction-capable policies review warning; noeviction still not certified safe |
| Original / derivative / quota / history baseline | known FAIL critical, PASS below threshold only for bounded check, INCONCLUSIVE unknown |
| API 5xx per fixed workload | >=20 requests: 1% warning / 5% critical; smaller cohort any error warning, otherwise unknown |
| Successful API p95 server time | >=20 successful requests with consistent sample count: 500ms warning / 1000ms critical; illustrative triage thresholds, not agreed SLO or browser/stream completion |
| Operator-reported actual spend | 70% warning, 90% critical, >=100% budget_reached; no extrapolation, no cost forecast accepted |

No global healthy/approved claim; REVIEW_REQUIRED if any warning/critical, INCOMPLETE_EVIDENCE if only unknown/below-threshold; unknown coverage retained alongside findings. CLI exit 0 means evaluation completed (not a release pass), 1 invalid/unreadable file. Process-local cache is a warning about shared-state readiness, not a local development outage. Never flush Redis, terminate DB sessions, drop stored history or automatically throttle/scale based on signals.

## Local verification

After Docker source/frontend pass (expected 122 standalone Python / 640 frontend; nine new standalone tests not executed here), collect fresh reports on intended quiet local configuration. Do not create a service. Commands in Windows CMD:

    python backend\manage.py keop_connection_report --confirm-local > "%TEMP%\keop-connections.json"
    python backend\manage.py keop_cache_report > "%TEMP%\keop-cache.json"
    python backend\manage.py keop_phase4_acceptance --confirm-local > "%TEMP%\keop-storage.json"

Check each exit and inspect aggregate output before evaluating. If existing intended local Redis is configured, use keop_cache_report --redis --confirm-local instead. No new Redis. INCONCLUSIVE storage nonzero exit still useful if JSON valid. Run:

    python -B -m scripts.keop_operational_signals --connection "%TEMP%\keop-connections.json" --cache "%TEMP%\keop-cache.json" --storage "%TEMP%\keop-storage.json"

Optional API: existing sanitized v2 summary JSON plus --api-window-end actual window end (offset-aware ISO), do not relabel stale data. Optional spend: local sanitized JSON with exactly basis="operator_reported_provider_spend", currency="USD" (or actual three-letter currency), billing_month_utc="YYYY-MM" (actual matching UTC calendar billing cycle), observed_at_utc=actual offset-aware observation timestamp in that month, budget and spend_to_date decimal strings in same currency. Only actual reported spending (all applicable charges consistent with budget, no credits/tax ambiguity); never use fictional cost-model inputs or forecast. No invoice identifiers, keys or account data; do not commit actual local reports. Non-UTC-calendar billing cycle unsupported; unknown rather than invented. Operator timestamps and reported spend not independently verified.

## Provider monitoring remains a separate gate

Operator must configure actual provider monthly budget, 70/90/100% notifications (where supported), verified recipient/channel, per-service CPU/RAM/DB/Redis/storage/egress monitoring, alert delivery test, escalation owner and runbook. Confirm plan limits and provider alert semantics; budget alerts are not hard spend caps. Suggested operational response: investigate workload, error rates and resource pressure; preserve security throttles and immutable memories; only approve capacity/config changes after matched evidence and rollback plan. No alerts configured or delivered by this commit. No provider access or changes, DB/service creation, migration, dependency, worktree, CI, main merge or deploy. Next Phase 5.6 backup/recovery readiness. Release HOLD.
