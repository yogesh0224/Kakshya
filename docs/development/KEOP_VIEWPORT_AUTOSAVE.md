# KEOP — personal teaching autosave: acknowledged viewport history

2026-11-28 | #252 / #250 | Existing revision protocol; no database/schema/API changes.

Personal teaching uses separate revision-checked annotation documents (320 ms)
and stage updates (220 ms). Stage carries current ink for the live follower,
plus optional append-only viewport history used for exact replay. Annotation
documents support durable recovery and per-target conflicts. Do not remove
either path without a separately verified protocol design.

The stage guard now compares optional nonempty viewport history against the
last successfully acknowledged full payload in the same hydrated lesson.
An exactly matching history is omitted from the next stage PATCH. The API
already omits absent viewport_updates; backend apply_viewport_updates
returns early on an empty list. Different history is sent in full, not as a
delta. Failed requests do not advance the acknowledged payload or revision;
hydration clears the cache. Empty/missing history resets the cache
conservatively. Revision conflict behavior and stage/annotation writes remain.

Potential benefit: less repeated request-body data and backend history
validation/lesson-moment reads when a lesson has unchanged saved viewport
events. Costs: one serialized history comparison and a cached string in
browser memory, bounded by the existing client history limit. No claim that
request count, current-stage ink bytes, DB writes or production bills fall.
For repeated history of B serialized bytes across N otherwise identical
history-bearing stage saves after initial success, approximately (N-1)*B
history bytes avoided before HTTP compression/envelope overhead. Actual
wire bytes and CPU must be measured locally.

Owner verification: npm run check; no_db_verify.py; in existing teaching
workspace annotate a material, zoom/pan, wait for save, add ordinary ink
and inspect stage PATCH payloads in browser Network. Confirm unchanged
history is omitted but new viewport events are sent; finish and replay exact
viewport/ink. Test retry or reload without losing history. No new DB/worktree.
