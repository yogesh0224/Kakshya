# Remaining school-day workflow hardening — 2026-12-02

Candidate base: 4d355bbccdc29157ee71305d12f43e549c361578 (W09). This batch does not certify W08/W09 as Docker-verified: the owner instructed continuation but did not provide a successful run for those revisions.

## Implementation
- W10: dated periods, actual shift hours and status take precedence over current templates. Retain recorded shifts even if their routine is disabled, changed or missing. Do not invent historical room assignments; current scheduled rooms are identified only as scheduled.
- W12: separate the live Nepal school date from a browsed timetable date, refresh the day plan and guard bulk launch with the expected date.
- W13: display closed/cancelled/recovery/closing states and prevent new openings from bypassing an unresolved teaching turn.
- W14/W18: distinguish exact four-digit teaching PIN, six-digit board connection code, twelve-character teacher opening code and legacy setup token. Retain compatibility routes under troubleshooting, not as the primary path.
- W15: route setup blockers to teacher, room or timetable setup while preserving class context and existing navigation guards.
- W16: validate material list identity, visibility, uniqueness and current turn. Private and unverified materials are excluded; presentation-only and class-visible are distinguished. Existing per-file authorization remains mandatory.
- W17: retain the exact in-flight checkpoint payload and expected revision/session. Record a canonical digest in existing teaching-session metadata and accept only an exact authorized replay. Unconfirmed final saves remain behind a recovery screen; replay checks the ended session and exact memory before handoff. No second lesson or automatic rebase.
- Lock-order mitigation: weekly mutations lock the affected class before the institution and rule. Recheck coordinator authority after the institution lock. Materialization retains a non-blocking rule acquisition.

## Verification
Seven additional frontend regression tests, two Django integration test definitions, updated prior assertions. Expected combined local Docker source suite: 692 frontend and 222 standalone Python tests, then Vite build. Isolated JavaScript execution against fetched committed sources: all ten schedule test cases and 81 assertions total (including credential, receipt and materials checks) passed. This is not a full Node, Docker or PostgreSQL run.

## Outstanding release gates
- Owner must pull and run the complete existing Docker verifier. W08 onward lacks a confirmed owner run.
- Django integration tests, PostgreSQL concurrent transactions, complete lock-order audit (including room, institution, membership, and FK lock interactions), browser and physical-board acceptance remain outstanding.
- W17 is not durable across an arbitrary browser/process restart: unsynced ink is kept in memory, not persisted in browser storage. An unresolved final-write recovery screen survives polling in the current tab, not a full restart. After restart, use the original teacher's authenticated Class Memory/recovery path and verify the last acknowledged server checkpoint. Do not claim unsynced ink recovery. Legacy uncertain credential writes also remain subject to recovery acceptance.
- Historical room snapshot cannot be recovered where the original data was never recorded.

No new worktree, database, schema migration, dependency, hosted CI, main merge or deployment was created or requested. Release remains HOLD pending acceptance.
