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

## PostgreSQL metrics — completed

Owner ran the guarded test on backend-v2 with the ce0177cd test overlay.
PostgreSQL 16.15 (160015); Django created and destroyed test_kakshya_test.
One test passed in 3.147s, exit 0. JSON report (13.4 kB) and container log
saved in the owner's temporary KEOP directory. The printed metrics summary
was supplied; the complete EXPLAIN JSON has not yet been inspected.

| API | Bytes | Max SQL | Median ms | Sample p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Teacher full, 1 lesson | 14692 | 6 | 14.858 | 16.114 |
| Teacher full, 26 lessons | 382415 | 6 | 71.793 | 105.752 |
| Teacher summary, 1 lesson | 279 | 5 | 9.566 | 11.953 |
| Teacher summary, first 20 | 4528 | 5 | 9.684 | 11.763 |
| Teacher summary, all 26 | 5870 | 5 | 10.486 | 10.756 |
| Learner full, 1 lesson | 14692 | 6 | 14.753 | 19.616 |
| Learner full, 26 lessons | 382415 | 6 | 52.966 | 123.812 |
| Single memory detail | 14718 | 5 | 13.059 | 15.555 |

Gzip entity bytes: teacher full 5952, teacher summary 1723, learner full
5827. Summary vs full on the same candidate: about 98.5% less uncompressed
body, 71.1% less gzip body and 85.4% lower median in-process time. Teacher
and learner full-history SQL counts remain 6 at 1 and 26 lessons; compact
teacher summaries remain 5. These are nine sequential in-process samples
per route with 26 synthetic lessons x 6 moments. Not a before/after main
comparison, network SLA, concurrent load test or provider cost estimate.
The legacy full student path still transfers full history; do not confuse
it with the normal compact student metadata index.

The earlier 582/583 backend suite plus this separately executed skipped
measurement account for all 583 backend cases across the two runs. Do not
claim a single 583/583 full-suite run. No application changes since the
browser-tested c310fd4 candidate. Test opt-in and release documents changed.
