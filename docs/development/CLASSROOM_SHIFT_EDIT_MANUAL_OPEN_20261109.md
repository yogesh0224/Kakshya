# Classroom shift editing and camera-free opening — local acceptance

**Branch:** `feat/classroom-shift-edit-manual-opening-20261109`  
**Base:** `feat/classroom-flexible-handoff-20261108` at `2be6c380`  
**Status:** Experimental, unmerged, not deployed. No settings, production, data or schema migration was changed by this slice.

## What changed

- Coordinators may edit the name, date, start and end of a **planned shift that has not started**. Backend checks institution authorization, future start, max 24-hour duration, local-date consistency, other shift overlap, period inclusion and an optimistic `revision` token. Active and started shifts are not editable. No delete/edit for completed sessions is added.
- The paired room board or legacy class board continues to show its one-use, 90-second QR. It now also shows a **12-character manual opening code** (grouped in threes of four) if its existing Django cache can store it.
- A personally signed-in, class-assigned teacher types the manual code into **Institution workspace → Home → Start teaching**. This retrieves the normal QR challenge only after personal authorization and opens the **same class/shift confirmation screen**. Teacher must explicitly approve.
- Manual-code resolution is throttled per teacher. The code is random (12 characters, base-32-like alphabet), scoped indirectly to the original QR challenge, stored in the existing shared cache for at most 90 seconds, and invalidated by normal challenge consumption/rotation.
- No teacher can use the four-digit daily board PIN to open an unopened shift or gain private-resource access.
- The code-entry fallback requires an authenticated teacher device **with a reachable Kakshya backend**. This is camera-free, **not** a phone-free board-entered override.
- No changes to whiteboard persistence, Class Memory capture, active teaching leases, lesson recovery or teaching PIN one-use rules. Those existing limits still require separate review.

## Worktree and DB safety

Do not checkout over uncommitted work, run destructive `git clean/reset`, migrate a persistent PostgreSQL, deploy or merge to `main`.

To fetch with Windows Command Prompt:

```bat
git status --short
git fetch origin
git switch -c feat/classroom-shift-edit-manual-opening-20261109 --track origin/feat/classroom-shift-edit-manual-opening-20261109
git rev-parse --short HEAD
npm ci
npm run check
python scripts\no_db_verify.py
python backend\manage.py check
python backend\manage.py makemigrations --check --dry-run
```

These commands do not run Django database migrations or create a Django test DB; `npm ci` replaces only local Node packages.

To run Django integration tests **only with verified isolation**:
1. Use a disposable SQLite test setup or separately created disposable PostgreSQL database, not existing institutional data.
2. On Windows CMD, `set "KAKSHYA_DATABASE_BACKEND=sqlite"` in the terminal used for the test run.
3. Run `python backend\manage.py test classroom_access.test_shift_edit_manual_open --noinput`.
4. Afterwards, `set "KAKSHYA_DATABASE_BACKEND="`. No persistent PostgreSQL schema or data should be changed.

PostgreSQL-specific concurrent editing and multiple-board races still require isolated PostgreSQL acceptance.

## Manual acceptance on local devices

Use **disposable example classes/shifts on a development database**. Enabling the classroom feature flags writes classroom data when you create/edit shifts or sign into the board. Do not enable them against existing PostgreSQL unless those records are intended for testing and you have explicitly approved doing so.

For the Django development server, use `KAKSHYA_CLASSROOM_ACCESS_ENABLED=1` and `KAKSHYA_CLASSROOM_LOBBY_ENABLED=1` **only** in a separate local development environment with migrations already applied. A phone's `localhost` is not the computer; use a reachable origin with correct session/cookie/CSRF configuration. Never deploy just to test the camera-free code.

Acceptance checklist:

- [ ] Coordinator edits planned shift name and start/end/date; board refresh shows updated values.
- [ ] Second coordinator's stale edit is rejected and can be retried after refresh.
- [ ] Overlapping shifted windows, expired/active shifts, and edits that strand an existing teaching period are rejected.
- [ ] Cross-institution and ordinary teacher edit attempts fail.
- [ ] The board offers QR and 12-character manual code; refresh replaces the code.
- [ ] Personal teacher types the code and sees the correct institution, class and shift before approving.
- [ ] Unassigned, signed-out and wrong-organization users cannot resolve or approve the code.
- [ ] Previously used, replaced, expired and malformed codes do not open the shift.
- [ ] Approval opens the shift lobby only; private Library files and uploads remain locked.
- [ ] The normal QR path still works, the board refreshes after approval, and the 4-digit teaching PIN still applies only after opening.

## Not included in this slice

- Editing an already active shift's schedule or borrowing time from the next shift.
- Phone-free emergency opening from the board with a passcode.
- Recovery after an accidental handoff, board restart or expiry.
- Safe persistence/commit of ephemeral board whiteboard strokes.

These require separate product authorization, state/lease design, and adversarial tests before release.
