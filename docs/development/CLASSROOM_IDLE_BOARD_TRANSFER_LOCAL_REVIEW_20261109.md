# Room board shows "Class is open on another board" with nobody teaching

**Fix branch:** `feat/classroom-shift-edit-manual-opening-20261109`  
**State:** experimental, GitHub development branch only. No deployment, `main` merge, schema migration, production settings or persistent database action.

## Root cause

Shift opening approval writes `ClassShift.status=active` and binds its `ShiftTeachingState` to a **particular RoomDeviceSession or ClassLobbySession**, not just its physical room. A fresh browser profile, a newly paired room cookie, or an earlier legacy class board can therefore see `teaching_ready=false`, even when `current_teacher=null`. The old UI interpreted the mismatch as "Class is open on another board" without distinguishing an actively teaching class from a stale opening on an old session.

**Do not delete the ShiftTeachingState row or manipulate the database manually.** That could orphan a native TeachingSession and its Class Memory.

## Fixed behavior

1. The current board can see that a shift is open elsewhere, but is *eligible for transfer only* if no current teacher exists, the turn's start time is cleared, and **no active native TeachingSession exists for that class**.
2. The screen offers **Move opening to this board** (not the four-digit PIN). Press it to generate the ordinary 90-second QR and camera-free opening code.
3. An **assigned teacher signs in on their own device**, reviews the specific class/shift and sees the explicit **Approve board transfer** action, with a reminder to check the physical room first.
4. The approval rechecks the idle state under the shift row lock. It changes only the shift's board session binding, resets old PIN-entry failures, increments the shift revision, consumes outstanding approval challenges and writes an audit record. The shift's original activation history and any committed Class Memory remain intact.
5. The board refreshes and shows the assigned-teacher / daily PIN handoff UI. Materials and Class Memory saving then use the restricted board identity and the same native TeachingSession workflow.
6. If a teacher is currently teaching, a native lesson is unfinished, or the shift is no longer in the allowed time window, **no transfer is offered**. The message explicitly avoids claiming another class is running. The original teacher should use **Institution Home → Recover interrupted teaching** if an abandoned native lesson needs finalization.

A second board cannot silently steal a shift by knowing its room login or pairing code alone. Transfer requires an eligible personally authenticated teacher's one-time approval. The four-digit daily PIN is never sufficient for this action.

## Local commands — Windows Command Prompt

Preserve uncommitted work before pulling.

```bat
git status --short
git pull --ff-only origin feat/classroom-shift-edit-manual-opening-20261109
npm run check
python backend\manage.py check
```

For **disposable, isolated SQLite test databases only**:

```bat
set "KAKSHYA_DATABASE_BACKEND=sqlite"
python backend\manage.py test classroom_access.test_idle_board_transfer classroom_access.test_room_pairing classroom_access.test_board_memory classroom_access.test_teaching_handoff classroom_access.test_shift_edit_manual_open --noinput
set "KAKSHYA_DATABASE_BACKEND="
```

These tests must not target the existing persistent PostgreSQL. The physical-board workflow itself needs a development database where the classroom schema and test fixtures already exist.

## Physical-device acceptance

- [ ] Open a shift using board A's QR; leave it idle, with no teaching PIN claimed.
- [ ] Re-pair the same physical room in a different browser/profile, or use another authorized board B. B offers **Move opening to this board**, not the misleading "another class is running" message.
- [ ] Teacher scans B's QR or enters its manual opening code in their personal Institution Home, and explicitly approves transfer.
- [ ] B now offers teacher PIN entry; A loses authorization for this shift. No personal account cookie is transferred.
- [ ] Start a lesson on B, draw, open a PDF, checkpoint Class Memory, and confirm transfer is *not* possible during teaching.
- [ ] Simulate an interrupted but still-active native TeachingSession; transfer must remain blocked until legitimate recovery.
- [ ] A signed-out/nonassigned teacher cannot preview or approve B's transfer code.
- [ ] Expired QR/manual code and duplicate approval fail.
- [ ] Verify teaching handoff, Class Memory attribution and previous teacher material isolation remain intact.
- [ ] Confirm the original planned-shift opening and legacy class-board flow still work.

No automated or real-device tests were run by the assistant; GitHub source/contract checks do not establish release readiness.
