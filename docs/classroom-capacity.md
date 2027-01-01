# Classroom capacity rehearsal

The Classroom capacity rehearsal workflow runs on a pull request to main that changes this document, its workflow or the script. Use the job summary to compare runs on the same revision. It uses a new PostgreSQL service and a dedicated non-superuser role on a disposable GitHub runner. Never point it at existing data.

Each wave uses separate signed-in Django clients split evenly across two managed classes. The first three waves spread one poll per student over five seconds, offering 20, 100 and 200 polls per second. The burst submits 1,000 at once. Both boards submit a revision-checked save at the midpoint of each wave. Waves drain before the next starts. The four request threads represent four application slots in one Python process. The first wave includes first-use session work, and subsequent waves reuse previously seen students. The fixture clock stays fixed for board authorization. Elapsed time uses the monotonic clock.

- Latency runs from planned arrival through response validation, including queue time. Subtracting two percentiles does not give a processing percentile.
- Queue delay includes scheduler lag. Over five seconds indicates a missed poll interval. Wave time includes drain and sampling overhead. Two saves per wave are individual observations with p95 equal to the slower save.
- Peak slots are sampled about every 100 ms during arrivals and 50 ms during drain, including the controller. After the burst, workers disconnect and a separate probe fills only the six slots for this role. The seventh must be refused, followed by a fresh query and a 100-student recovery wave. This measures database refusal and cold reconnection, not application responses during an outage.
- Any incorrect lesson, disabled follow status, failed save, unexpected response or failed recovery fails the rehearsal. Timing is diagnostic. Compare repeated runs before setting thresholds.

This is a short backend exercise with small ink snapshots. It excludes network, browser, reverse proxy, real Gunicorn processes, Redis, media traffic and sustained multi-interval load. It cannot establish a safe production user count.
