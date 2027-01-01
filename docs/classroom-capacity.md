# Isolated classroom worker comparison

This integration draft combines #397, #399 and #401 (including #400). Run only on disposable GitHub-hosted Linux CI. The workflow has no deployment step or external load target. It provisions PostgreSQL 16 with an eight-connection non-superuser role. Every run seeds 1,000 signed-in students and two classrooms at one school.

## Read the job summary

Each row reports completed successes and a separate count of other outcomes. Latencies cover successes only. Always compare success counts first. A busy result is an explicit HTTP 503 poll_busy with a five-second retry hint. The fixed workload never retries. Any other error in a wave fails CI. Both board saves must succeed with the expected lesson and revision, even with admission limits enabled.

| Processes | Threads each | Poll slots per process | Available DB slots including monitor |
| --- | --- | --- | --- |
| 1 | 4 | unlimited | 6 |
| 2 | 2 | unlimited | 6 |
| 2 | 2 | 1 | 6 |
| 3 | 2 | unlimited | 8 |

The script closes database handles before forking. Each process gets its own thread pool and one shared student middleware chain. Students and boards are distributed round-robin. Processes are recreated for each profile. Two idle connections reserve capacity in the six-slot profiles and are excluded from reported peaks. The controller samples about every 50 ms and counts as one slot. Each configuration leaves one theoretical spare after accounting for all threads and the controller. Extra production clients, additional replicas and overlapping deployments need separate budgets.

Each profile runs in forward and reverse order on the same runner. Each student sends one poll per wave. The first three waves spread 100, 500 and 1,000 polls over five seconds. The burst releases 1,000 together. Two boards save small ink snapshots halfway through each arrival sequence. Requests drain before the next wave. The fixture clock stays fixed for board authorization. Latency uses monotonic time from scheduled arrival and includes queueing. The over-five-second count flags missed intervals. With two saves the p95 is the slower save. Session state persists across waves and passes. Timing is diagnostic and includes test-client overhead.

After the profiles exit, a separate check occupies all eight role connections. A ninth connection must be refused and a signed-in poll must return HTTP 503. After release, a new query, 100 polls and two saves must succeed. Final revisions must match.

## Limits

This measures a short Django workload with real local PostgreSQL and independent Python processes. It excludes Gunicorn scheduling, HTTP transport, Redis, proxies, browser backoff, media traffic and sustained production load. The cap bounds active session reads inside a worker, without controlling an upstream queue. KAKSHYA_ACTIVE_POLL_SLOTS remains zero by default. No Railway capacity or pricing decision should rely on this exercise alone.
