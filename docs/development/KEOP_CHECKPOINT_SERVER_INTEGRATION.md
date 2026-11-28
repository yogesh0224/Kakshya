# KEOP — incremental checkpoint phase 3: gated server integration

2026-11-28 | #252 / #294

Moved pure Python reconstruction/proof modules into classroom_access, retaining
the same standard-library tests and one implementation. The existing restore
projection is now shared with checkpoint persistence; annotation row ordering
is deterministic by target_key and pk. No additional query on ordinary full saves.
Existing full GET/POST and finish response shapes are retained.

Experimental full request {snapshot, expected_revision, request_base: true}
can receive base_token only when the exact post-write projection recovers
the submitted payload. Experimental {delta: {...}} requests must be the sole
envelope key, bounded before acquiring lesson locks, authorized through the original
board transaction, checked against the existing lesson revision, then reconstructed
from the CURRENT filtered projection and verified. Native full validation,
resource authorization of all targets, annotation and moment writes,
viewport-prefix checks, and revision update are shared. A rejected proof
returns 409 checkpoint_base_mismatch (distinct from stale revision); no
automatic retry. Finish continues to require full snapshots. The proof signing
key is derived by Django salted_hmac from the server secret with a dedicated
domain; no new secret or stored snapshot. No client runtime change.

KAKSHYA_BOARD_CHECKPOINT_DELTA_ENABLED is deliberately hard-coded False in
settings, not an environment rollout switch. Only isolated tests override it.
Do not enable it on existing persistent data or deploy until integrated
acceptance. Phase 3 code is implemented, not production validated. Invalid
and revoked bases fail closed; projection reads plus hashing may cost more
CPU/DB work than the bandwidth saved. Measure before activation.

Three Django database integration regressions specify disabled gate, exact
save/erase, invalid proof/native validation, stale revision, full finish and
revoked resource behavior. Do not run those tests under the owner's no-new-DB
constraint. The existing nine pure Python tests can run without Django or DB.
One new frontend source guard checks ordering and gate. Run:

    python -m unittest discover -s tests -p "test_keop_checkpoint*.py" -v
    python scripts\no_db_verify.py
    npm run check

Remaining: approved isolated DB/Redis/browser test coverage, replay parity
across page visits/viewport/undo and recovery, actual overhead benchmarks,
and explicit owner approval before any client activation. No schema,
migration, new worktree/database, PR or deployment.
