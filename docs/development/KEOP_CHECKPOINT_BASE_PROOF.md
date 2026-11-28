# KEOP — incremental checkpoint base proof, phase 2 (offline)

2026-11-28 | #252 / #294

Phase 1 prototypes changed-target replacements. A revision alone does not
identify the exact last wire payload: restore adds fields, can contain old
visits absent from that payload, and filters current resource access.

## Proposed stateless proof

Use the current authorized persisted projection, never a cached permission
decision. A descriptor selects existing record positions and whitelisted
top-level fields with bit masks, preserving submitted order and omission
versus explicit null. It contains no ink, material text or resource IDs.
For each submitted stable identity, locate its projected row. Issue a
token only if the selected projection exactly equals the submitted base
under deterministic server JSON encoding. Unknown fields, changed content,
missing identities or unsupported shapes fall back to full snapshots.

The token is base64url descriptor plus HMAC-SHA256 over domain/version,
length-delimited session/revision/board-turn scope, descriptor and SHA256 of
the recovered content. The server secret is not transmitted. Token length
is capped at 32 KiB. Recovery rebuilds the selected state and verifies its
signature against the current authorized projection. Any mismatch fails
closed. An unselected historical row is not a deletion request. This
proves exact content, not permission, and does not store a second snapshot.
Strict canonical numeric/field equality can conservatively reject an
otherwise equivalent normalized value; use full snapshots in that case.

## Remaining integration blockers

- Current read_board_memory must be factored to a consistent projection
  callable under the existing authorized session lock. Deterministic
  ordering is required; a different projection order may invalidate a token.
- Issue only after successful persistence, after validating the exact
  submitted base against the post-write projection. HMAC key must be
  server-only and appropriately separated; never log token/ink.
- Before delta acceptance, enforce request and token bounds, reauthorize
  every selected target under the established lock order, verify revision,
  reconstruct and run the complete native checkpoint validator and
  persistence path. Token verification alone is not enough. Handle
  invalid proof distinctly from a revision conflict; never retry blindly
  after uncertain commit. Keep full finish and legacy full request contract.
- The token overhead and post-write projection/HMAC CPU/DB cost may offset
  bandwidth savings. Phase 1's fixture uses a short dummy token, not the
  actual signed descriptor. Benchmark including real token bytes before
  enabling. Base selection and canonicalization still process full JSON.
- No live API or UI imports in this phase. Isolated DB tests and exact
  end-to-end replay/permissions/concurrency acceptance remain required.

Run without Django or DB:

    python -m unittest discover -s tests -p "test_keop_checkpoint*.py" -v
    python scripts\no_db_verify.py
    npm run check

Five new standard-library tests cover normalization, reordered selection,
missing/changed fields, proof scope/tampering/revocation and strict JSON
value equality; phase 1 fixture reconstruction also exercised using a
real proof. No runtime changes, migrations, new DB or deployment.
