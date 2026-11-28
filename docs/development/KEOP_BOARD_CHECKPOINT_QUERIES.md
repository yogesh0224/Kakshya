# KEOP — batch existing board checkpoint identities

2026-11-28 | #252 / #249 / #250

Board checkpoint already authorizes the exact room/PIN turn and locks the
active TeachingSession before checking its expected revision. Previously every
submitted whiteboard and visit went through an atomic creation helper, which
relocked that same session and queried the existing client key.

Fetch requested whiteboard keys in one query after locking; invoke the
existing creation helper only for missing keys. Fetch requested moment keys
in one query AFTER annotation writes (which may update the latest moment).
Existing moment identity checks, resource authorization, departure ink,
viewport validation and transactional finalization remain unchanged. New
records retain the shared helper's limits and sequence/position allocation.
No persistent cache or cross-session reuse; unique session/client-key
constraints remain authoritative.

For B existing boards and V existing visits, two batch reads replace
approximately 2*(B+V) lookup/lock SQL statements (not counting nested
savepoints). For 5 boards and 50 visits this is 110 -> 2 such statements,
not total checkpoint queries. O(B+V) bounded auxiliary map space and
linear application processing; data transferred from DB and JSON memory
should be measured. Existing annotation reads, changed writes, resource
checks and viewport processing are not optimized in this slice. No payload
format, schema or migration changes; no measured savings.

Regression: existing keys avoid creation helpers; no-viewport unchanged
checkpoint targets one moment SELECT; key rebinding rejects and rolls back.
Existing exact-visit/authorization/recovery tests remain. Django tests require
a separate test DB and are NOT to be executed under the current owner's
constraint. Run no_db_verify.py and npm run check; manually verify normal
smartboard save, switching, recovery and finish/replay in existing setup.
Actual PostgreSQL query counts and concurrency remain unverified.
