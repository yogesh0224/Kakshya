# KEOP — board annotation comparison batching

2026-11-28 | #252 / #249 / #250

Resolve submitted sheet and resource-page identities under the existing
authorized lesson transaction, retaining the resource permission check for
each page. Fetch only requested canonical annotation keys in one query
(project key, ink and revision), then compare in the existing board-before-page
order. Changed or missing documents still pass through the native revision-
checked upsert and its latest-visit update. Refresh the request-local map on
every successful upsert to handle equivalent UUID spellings safely.
Moment reads remain after annotation writes. No persistent cache or change
to resource visibility/authorization, stage, snapshot format or transaction
lock order. All mutations remain atomic; resource checks now precede the
annotation comparison/write loop.

For B boards and P resource pages whose documents already exist and whose
ink is unchanged, B+P separate document SELECTs become one. E.g. 5 boards
and 50 pages: 55 -> 1 comparison queries. This is not the total checkpoint
query count. Changed/new documents still incur normal upsert queries and
writes. The extra request-local map and batched decoded JSON can increase
peak memory; the board payload limits bound target count but existing stored
ink sizes also matter. Measure PostgreSQL latency, transferred bytes and peak
RAM before further expansion. Repeated resource authorization reads are
deliberately retained pending concurrency/permission review.

Regression: unchanged mixed board/material documents use one document SELECT
and no upserts; one changed page increments only its revision; subsequent
visibility revocation rejects the checkpoint. The Django test requires an
isolated database and is not run under the current owner constraint. Use
no_db_verify.py and npm run check; manually verify regular smartboard save,
restore and replay. No database/worktree creation, migrations or deployment.
