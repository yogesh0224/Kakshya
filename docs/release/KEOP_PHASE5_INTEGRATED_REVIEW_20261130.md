# Phase 5.7 — integrated engineering review and replay ACL correction

Base 744a41b55eeef3b2789438b824662a9ddc025107; owner reports Phase 5.6 working, no raw log or actual backup bundle. Release HOLD. This is NOT final independent acceptance. Phase 5.7 review found an existing authorization gap and a separate board turn mutation risk, so do not close release issues.

## Corrective implementation

Teacher Class Memory single/detail and batch/full-list previously authorized only nested trace IDs and returned the raw snapshot if those were authorized. Foreign annotation-only references or legacy flattened trace could bypass this shortcut. Replace teacher raw pass-through with a teacher-only row projection, using current class + uploader + valid asset provenance for all recognized canonical resource IDs in both trace and annotations. Recognize nested and known flattened legacy IDs and kind-less legacy annotations; resource target_key must agree with explicit ID if supplied. Invalid/mismatched/ambiguous rows are omitted, unknown top-level fields not returned. Preserve exact authorized modern rows, owned annotation-only ink, known legacy row shape, unvisited owned lesson whiteboards, order, duplicates and null/empty ink. No rewriting stored history. Current teacher ownership of lesson remains enforced in serialize_memory_for_member; caller scope required. Single/batch same policy, one batch resource query, no student or institution trace-index rule change. Teacher malformed ID no longer sent to DB. Does not sanitize arbitrary nested arbitrary free text or prove all historical import shapes; unsupported legacy rows require explicit review, not silent grant. No schema/runtime write changes. Six standalone pure tests and one Django APITestCase authored; expected 137 standalone Python / 640 frontend. New tests not executed here; exact-head Docker and independent API regression still pending.

## Evidence ledger

| Area | Evidence | Scope / remaining |
| --- | --- | --- |
| Prior automated backend/browser | Nov 29 earlier candidate c310fd4; 582 plus separately passed metrics case; 43/43 browser; Redis smoke | Historical only; not exact current head |
| Phase 1 source/auth fencing | owner reports, earlier raw logs | runtime browser and cross-account adversarial cases remain |
| Phase 2 local read parity | 0c754dec raw source 49 Python/604 frontend, local 10/10 lessons, 5/5 room comparisons | bounded existing-data read; current exact-head runtime not certified |
| Phase 3 teaching performance | owner reports through Phase 3.7 | raw synthetic benchmark output absent, native 45–60 minute lesson pending |
| Phase 4 storage | actual 2026-11-30T16:10:40.121935+00:00 PASS_BOUNDED_BASELINE; 11 originals/6,026,106 bytes; 4 quota owners; 20 recent snapshots/7 class-resource pairs | derivatives INCONCLUSIVE; no HTTP ACL, concurrency, media restore or egress certified |
| Phase 5 worker capacity | actual 2026-11-30T16:39:01.174026+00:00: 97 ordinary slots, 31 clients, 30 idle, 66 conservative headroom | local snapshot not peak, no config tuning |
| Phase 5 synthetic resource, cache, cost, signals, backup verifier | owner reports working; raw current outputs absent | no production CPU/RAM/Redis, invoices, alert delivery, restore or RPO/RTO |
| Current teacher replay correction | source review and tests authored | exact source gate, isolated API/permission and browser test pending |

## Blocking findings / next work

1. Board mutation fence: checkpoint and finish requests send expected_revision only; after turn changes a delayed request may reach a different lesson with same revision. Server selects current board lesson under locks, then compares revision only. Response session verification happens AFTER mutation. Require explicit expected session identity checked under transaction locks BEFORE writes, update all clients/tests, and verify stale checkpoint AND finish cannot alter next teacher's turn. Do not rely on unmount or response receipt alone. Separate follow-up implementation required.
2. Run current-head isolated PostgreSQL/Redis/backend/browser and adversarial tests, including malformed/foreign annotation-only replay, revocation, permission isolation, historical reference replacement, quota concurrency and board handoff. Current instruction prohibits another DB; no test DB, migrate/flush or fixture writes authorized. No merge/deploy.
3. D01-D15 manual practice and native board/phone acceptance remain open; physical input and slow/offline recovery cannot be certified by synthetic kernels.
4. Verify actual provider topology, peak resources/concurrency, actual billing, storage/egress/backup coverage, distributed throttling and alert delivery. No spend or provider changes. No demonstrated production cost reduction. No automatic orphan deletion or archive/codec migration.
5. Obtain backup/isolated restore and rollback evidence, main protection/independent approval and explicit owner release decision. Exact-head Docker source pass alone never grants release approval.

Phase 5 planned implementation delivered with corrective acceptance slice; final integration/security acceptance is OPEN. Continue board fence remediation before further release sign-off. No new database, schema, dependency, worktree, CI dispatch, main merge or deployment.
