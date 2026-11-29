# KEOP — incremental checkpoint phase 4: gated frontend controller

2026-11-29 | #252 / #294

Move the tested delta planner into src/lib and share it with existing fixtures.
A per-teaching-turn controller starts with a full request requesting an
optional base proof. GET restore is never considered proof. On successful
receipt, require saved=true, identical session ID and exactly next safe
revision before retaining the detached submitted wire snapshot and bounded
opaque token. If no valid token is offered, use full snapshots. Choose a
delta only when the planner supports the edit and the actual serialized
envelope (including token) is smaller than ordinary full save.

A failed/ambiguous response, stale conflict or invalid success blocks
subsequent experimental saves; no automatic full retry or revision adoption.
Keep unsaved ink on the device. Recovery UI and safe reconciliation after
ambiguous commits are still acceptance blockers. Concurrent calls do not
start extra writes; cleanup invalidates old controller replies and releases
base references. Full finish remains existing path and depends on flush
success. One additional detached base in browser RAM and serialization work
are trade-offs; no localStorage or duplicated server snapshots.

Both client BOARD_INCREMENTAL_CHECKPOINTS_ENABLED and server
KAKSHYA_BOARD_CHECKPOINT_DELTA_ENABLED are hard-coded False. No user-facing
switch or environment activation; current classroom sends full checkpoints
as before. The new transport uses the same restricted board API/CSRF path.
Do not activate either flag until isolated integration, recovery/replay,
permission/concurrency and real overhead measurements pass. Six new pure
Node tests exercise acknowledgement, missing/invalid token, failure,
detachment/single flight, cleanup and structural fallback. Existing source
guard updated to check both gates. Tests are not run by remote Git editing.

Owner checks:

    python scripts\no_db_verify.py
    python -m unittest discover -s tests -p "test_keop_checkpoint*.py" -v
    npm run check

No new branch/worktree/database/migration/deployment. No realized bandwidth
savings or runtime delta acceptance.
