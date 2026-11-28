# Reconciliation 7 — compact student history

Teacher history is already paged and snapshot-free. Student overview requests only latest visible lesson plus exact authorized resume lesson. Student notebook requests a compact full date index, preserving date filters and resume without loading ink. Current resource visibility uses the same projection as detail, in batches of 20; hidden-only lessons are omitted. Existing full-history endpoint remains for legacy callers. No new schema or saved lesson mutation. Exact replay still downloads its original authorized snapshot. Index records never enter replay cache. Account checks reject late cross-account replies.

Limitations: full student notebook metadata scales with history length; server must inspect historical snapshots for current visibility until an indexed projection is designed. Latest may scan more than 20 records when many lessons are hidden. No performance numbers claimed without measurement. Browser and isolated Django/PostgreSQL tests pending; no new migration or deployment.

Local check: npm run check; python backend/manage.py check; isolated DB only: teaching.test_memory_summary_performance. Compare devtools Network response bytes with older branch, check calendar on older dates, latest and resume, revoked visibility, exact replay including As taught snapshots, slow requests and account switches.

Follow-up: post-lesson summary now verifies the exact saved ID (or one teacher summary then exact detail if opened without navigation state), and detail fetch refuses late cross-account or wrong-memory responses before caching. Existing full-history consumers such as the legacy resource viewer remain outside this increment.
