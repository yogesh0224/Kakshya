# KEOP final automated acceptance evidence — 2026-11-29

Application/browser candidate c310fd4ea5b021e8eb96f3503a805ce1d0531bb2.
Owner CMD evidence: final browser 43/43 PASS (376.343s, exit 0, no skips);
post-suite PostgreSQL max_connections=100 and only diagnostic client active.
Browser logs preserved locally, artifacts copied 3.19 MB, final browser
container stopped. Git HEAD and source-final.tar identity both match.
Final source/frontend script PASS_WITH_LOCAL_WRAPPER_EDIT: 1106 source
files inspected, 25 standalone Python tests passed, all frontend checks
passed, build 19.49s, entry 440.56 kB / gzip 128.65 kB; tracked local wrapper
exception remains one before/after, HEAD unchanged. Redis DB10 initially
empty; corrected backend-v2 independent workers returned 400/400/429/400,
PASS. Earlier backend integration 582/583 (one metrics skip), 123 focused
passes, all 12 real PostgreSQL PIN concurrency tests passed; synthetic
backup/restore owner verified. Directory race deterministic red/green and
three end-to-end repetitions passed. Earlier ink reload flake cause unknown,
no recurrence in final suite.

Remaining benchmark: opt in to the existing PostgreSQL synthetic metrics test
only on the known disposable KEOP Docker target. No artificial GITHUB_ACTIONS
flag; no changed measurement assertions, backend runtime or production
settings. Local opt-in is guarded by host, base database and test database
name; Django must create/destroy its own temporary test database. Use exact
disposable Docker network/env; never run on persistent local or production DB.
No production latency, cost or capacity claims from synthetic samples.
Physical/manual acceptance and production deployment/rollback approval remain
open. Release HOLD.
