# KEOP — Class Memory index projection

2026-11-28 | #252 / #249

Teacher summary pages already select only display metadata. Student index
keeps current membership and resource provenance authorization, including
hidden-only lessons, latest and exact resume behavior. Previously it
constructed a redacted replay dictionary (trace, annotations, boards) just
to count the visible trace. The new index counts through the same shared
visibility iterator as detail/replay; no replay-only lists or board-ID set.
Student batched authorization selects resource IDs only, using exactly the
existing visibility and provenance query. Teacher authorization unchanged.

This removes O(A+W) annotation/whiteboard scanning and allocations of a
visible trace list, board ID set, annotation and whiteboard lists per index
row (A annotations, W boards). Trace counting still scans T trace entries;
current authorization still scans trace references. The database still
loads and decodes full snapshot JSON in 20-row chunks; no claim of a
snapshot-free student query or reduced index response size. True metadata-
only storage/projection needs a separately verified legacy compatibility
and authorization design. No schema, API contract or snapshot changes.

Tests specify parity for malformed and legacy traces, current visibility,
no replay-only reads and unchanged index shape. Django tests are not
executed under the no-new-database constraint. Owner: no_db_verify.py,
npm run check, verify student Notebook calendar, latest and resume,
teacher history and exact detail replay using existing environment.
No new branch/worktree/database, migrations or deployment.
