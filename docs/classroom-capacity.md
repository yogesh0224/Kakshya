# Classroom capacity rehearsal

The Classroom capacity rehearsal workflow runs on a pull request to main that changes this document, its workflow or the script. Use the job summary to compare runs on the same revision. It uses a new PostgreSQL service and a dedicated non-superuser role on a disposable GitHub runner. Never point it at existing data.

Each wave uses separate signed-in Django clients split evenly across two managed classes. The first three waves spread one poll per student over five seconds, offering 20, 100 and 200 polls per second. The burst submits 1,000 at once. Both boards submit a revision-checked save at the midpoint of each wave. Waves drain before the next starts. The four request threads represent four application slots in one Python process. The first wave includes first-use session work, and subsequent waves reuse previously seen students. The fixture clock stays fixed for board authorization. Elapsed time uses the monotonic clock.

- Latency runs from planned arrival through response validation, including queue time. Processing time is measured per request from worker start through validation, then aggregated separately.
- Queue delay includes scheduler lag. Over five seconds indicates a missed poll interval. Wave time includes drain and sampling overhead. Two saves per wave are individual observations with p95 equal to the slower save.
- Peak slots are sampled about every 100 ms during arrivals and 50 ms during drain, including the controller. After the burst, workers disconnect and a separate probe fills only the six slots for this role. A seventh connection must be refused. A signed-in poll on a drained worker must return 503 while slots are full. This intentional failure is reported separately. A fresh query and a 100-student recovery wave must succeed after release.
- Any incorrect lesson, disabled follow status, failed save, unexpected response or failed recovery fails the rehearsal. Timing is diagnostic. Compare repeated runs before setting thresholds.

This is a short backend exercise with small ink snapshots. It excludes network, browser, reverse proxy, real Gunicorn processes, Redis, media traffic and sustained multi-interval load. It cannot establish a safe production user count.

## Optional live polling limit

KAKSHYA_ACTIVE_POLL_SLOTS defaults to zero (disabled). A positive value caps simultaneous active-lesson GETs per Django process before session database access. Choose a value below the number of threads per process only after measuring headroom. Excess polls return 503 with Retry-After. This does not bound the upstream queue or reserve threads across processes. Reset to zero to disable it. The standard rehearsal leaves it off.

The browser staggers subsequent live-stage reads and backs off after failures. The fixed CI arrival schedule deliberately does not simulate browser timers or retry writes.
