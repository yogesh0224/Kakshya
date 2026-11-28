# KEOP — incremental checkpoint protocol, phase 1 (offline prototype)

2026-11-28 | #252 / #294

The owner supplied local storage evidence: 69 memories, 387 moments, 175
annotation documents, 3,046,129 bytes across five stored JSON fields, zero
viewport-history bytes. It is not a representative active teaching workload.
Prioritize bandwidth/CPU evidence over deleting old content.

## Scope

No runtime imports or HTTP changes in phase 1. The two prototype modules live
in scripts/ and share a deterministic JSON fixture. The current full snapshot
save/restore/finish and authorization remain untouched. A full snapshot is
still the only production wire format. No claimed production traffic saving.

## Proposed v1 format

A delta envelope has version, session_id, expected_revision, base_token,
changes and stage. Each changed collection specifies base_count and ordered
unique index/value replacements or contiguous tail additions. Values are
complete board/page/visit records; an empty strokes array is an explicit
erase. Collection identity and ordering are preserved. Visits require
explicit stable client keys and cannot rebind kind/resource/page/board.
Deletions, insertion/reordering, legacy missing keys, incompatible structure,
missing base proof and non-smaller envelopes fall back to full snapshot.
The stage is always present. This is target replacement, not stroke deltas.
Changing ink on one growing page still sends that entire page.

The Python reconstruction prototype rejects scope mismatch, malformed
patches, duplicate identities and excessive collection counts. It does NOT
validate full ink/viewport payloads, authorization, input-byte limits or
historical append-only semantics. Production MUST run existing checkpoint
validation on the reconstructed result and enforce request limits before
reconstruction. Do not expose this helper as a standalone endpoint.

## Required integration gates

1. Define an exact acknowledged wire base/token scoped to the locked lesson,
   board turn and revision. Server restored data can omit revoked resources,
   normalize fields, and include previously persisted visits absent from the
   last request. Never reconstruct against a guessed GET projection or rely
   on a revision alone. Establish a bounded, server-verified base retention
   design; do not silently duplicate full snapshots into PostgreSQL or Redis.
2. Recheck current board/PIN/class/resource authorization before using any
   base, including untouched targets. Keep all current lock ordering,
   revision conflicts, size/viewport budgets, identity and finalization.
3. Advance base only on a valid acknowledgement, reset on reload/handoff,
   and recover safely on ambiguous commit/timeout; never overwrite a newer
   revision automatically. Old servers must continue accepting full saves.
4. Compare exact reconstructed payload and resulting DB/replay semantics for
   erasing, undo/redo, revisits, viewport-prefix checks, resource revocation,
   failure, recovery, and concurrent revisions. Finish remains full snapshot
   until separate acceptance. Require owner approval before enabling.
5. Measure encoded bytes (and real compressed wire traffic), CPU, peak RAM,
   queries and latency on synthetic growing lessons and existing devices.
   A per-target replacement approach cannot guarantee linear cumulative
   traffic when a single growing target is repeatedly edited.

## Local checks (no DB or worktree)

    python -m unittest discover -s tests -p test_keop_checkpoint_delta.py -v
    node --test tests/keop-checkpoint-delta.test.mjs
    python scripts\no_db_verify.py
    npm run check

Shared fixture uses synthetic data only. Runtime activation and backend
integration tests remain blocked pending a safe base design and explicit
isolated-test authorization. No migrations, storage changes or deployment.
