# Classroom efficiency v1 — safe incremental optimizations

This is a **stacked draft** branch based on `integration/realtime-classroom-media-v1` (PR #66). It does not change the persistent annotation format, remove teaching records, modify LiveKit tracks, or change migrations. Merge PR #66 and complete real audio/screen-share acceptance **before** merging this PR.

## What is optimized

1. **Student stage polling**: `GET /api/classes/<id>/teaching-sessions/active/?since_session=<uuid>&since_revision=<integer>` replies with `204 No Content` when the *same active teaching session* still has the same revision. The common conditional read selects only `id` and `revision` (no large JSON deserialization). A changed revision gets the full original stage; an ended class remains `404`, and a new session with the same revision gets `200`, not `204`.
2. **Browser follow loop**: the student sends the last known session/revision, reuses its cached stage after 204, and coalesces overlapping requests per class. It does not write identical stages to localStorage or issue additional same-class fetches while one is in flight. The existing poll cadence remains one second to preserve responsiveness.
3. **Class discussion roster**: one bulk lookup of active teacher memberships replaces one database query per participant, keeping query counts roughly constant for 10, 50 and 100 users. Attendance/permission rules are unchanged.
4. **Historical Memory list**: `GET /api/classes/<id>/memories/?compact=1` returns metadata, trace references and whiteboard names without annotation points. The default list API and `GET /api/memories/<id>/` remain fully backward-compatible. Student notebook uses compact list; opening a lesson fetches the **complete immutable snapshot**. Compact refreshes never overwrite an already cached complete Memory.
5. **Identical stage saves**: repeated identical state patches return the current revision without updating the database or forcing followers to fetch identical data.

## Complexity and limits

- Stage poll unchanged: lightweight indexed query + short empty HTTP 204; response size O(1), no annotation JSON read; changed state remains O(A) bytes for A points in the current stage.
- Classroom roster: O(N) serialized roster data for N participants per poll but no longer O(N) database membership queries per poll. Aggregate HTTP traffic across N viewers is still O(N²) in roster responses.
- Compact Memory listing: still reads JSON snapshots in the database to derive summaries; it eliminates annotation-array transmission to notebook clients. Full detail remains O(A + E) when requested.
- **Not yet** delta-based annotations, WebSockets/Redis, bounded cross-class client cache, pagination, automatic deletion, database JSON normalization, transcription or recording. Those require a separate, carefully-tested phase. Do not remove or compress existing Class Memories.

## Tests and manual acceptance

- Backend tests: 204 on matching session/revision, 200 on changed/new/malformed revision, 404 after end; repeated stage patch idempotency; compact Memory list contains no stroke points while full detail still returns exact original drawing; roster SQL query budget at 10, 50, 100 students.
- Frontend tests: only one in-flight same-class stage request, no localStorage rewrite on 204, correct recovery on new session; full cached Memory cannot be overwritten by a compact listing.
- Manual teacher/student acceptance: start class, annotate, change slides, zoom/pan, screen-share and speak, reconnect student, end class, replay identical marks in Class Memory. Confirm browser refresh works and students still see screen-share/audio. Compare Network tab responses: unchanged stage polls are 204; after a teacher edit they are 200.

## Future work

- Move realtime stage/comments/roster updates to event-driven delivery, retaining periodic revision-based reconciliation.
- Implement stroke append/delta protocol with ordered IDs, idempotency, acknowledgments, conflict recovery and full checkpoints. This must prove no lost or duplicated marks across reconnects before replacing current full annotation upserts.
- Make historical Memory summaries native DB columns or a materialized table for faster listing, paginate, and implement safe bounded offline/full-detail caching.
- Add separate load/latency/egress benchmarks using a deployed PostgreSQL/LiveKit staging environment. The automated query-count test is **not** a real 100-user media load test.
