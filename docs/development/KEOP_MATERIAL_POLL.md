# KEOP — smartboard material read polling

2026-11-28 | #252 / #250

Existing lobby/student/heartbeat polls generally already guard in-flight
work. SharedBoardTeachingDesk material refresh used a 15-second interval
with no overlap guard; it discarded earlier replies if a later poll began.
Restricted board fetch had no abort deadline. Slow requests could accumulate
and keep discarding replies.

Use a per-effect bounded read poll, keeping one client request in flight
and the ordinary 15-second interval, with a 30-second abort deadline.
Cleanup aborts the old read and stops the old poll on unmount/turn change.
The existing mounted fence, permission-denial handling, PDF owner cleanup
and server-side authorization remain. Initial read still begins immediately.
The abort signal is forwarded only for this read; no mutation, checkpoint,
heartbeat, lobby or session-renewal timeout/cadence is changed. No hidden-tab
suppression on material permission checks. No persistent cached response.

Tradeoff: while a request is pending, scheduled ticks skip rather than
start another request. Slow/unavailable servers can therefore take longer
to observe a changed permission until the read finishes or times out and
the next interval fires. The file endpoints still authorize each fetch;
the existing transient-failure display behavior is unchanged. Aborting a
browser request does not guarantee cancellation of server work already
started. Normal healthy requests retain the same count. Savings apply to
overlap and abandoned client work, not blanket traffic reduction.

Tests exercise overlap, timeout, cleanup, restart after completion and
source integration. Owner: npm run check and no_db_verify.py, observe
material list in normal teaching, throttled network and handoff. No new
DB/worktree/migrations/deployment; actual network and latency unmeasured.
