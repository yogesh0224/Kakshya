# One QR per room-day + Launch all today — local review

Branch: `feat/classroom-shift-edit-manual-opening-20261109`  
State: **development-only, unverified**. No changes to main, deployment, production settings, live DB, or schema migrations were made by this feature slice.

## What was already built and verified by source review

The native smartboard `/classroom` already routes an **active teacher** into the same live teaching desk as Kakshya's other classrooms. **Finish & hand over** first calls the server-side `/teaching/memory/finish/` action. It only clears the teacher and unmounts the live workspace after a response containing `saved`, `memory_id`, and `ended`. The shift remains opened and its teacher roster marks claimed teachers as finished. A next eligible teacher on that same shift can enter their own daily PIN, with no new QR.

A *different ClassShift* (even in the same physical room) previously required another QR. Coordinator launch was also limited to one selected class/shift with at most a 30-minute launch permission.

## New workflow

1. Coordinator pairs each physical board once, assigns classes to rooms, assigns eligible teachers, and sets shift times.
2. Coordinator goes to Institution → Classroom setup → **Run today's classes → Launch all today**. One click prepares all **today's** unopened shifts across the institution with exactly one eligible paired room and at least one entitled assigned teacher. The preview shows **ready**, **already prepared**, and **need attention**; ambiguous/unpaired/unassigned rooms are skipped, never guessed. The operation is idempotent. These launch intents do **not** open any lesson or reveal class materials.
3. **The first scheduled class in each room** displays its QR and camera-free temporary opening code when its 15-minute early activation window arrives. An assigned teacher uses their signed-in personal account to approve. This marks that specific **paired room session** as approved only for the current Nepal-local day.
4. First teacher selects their name, enters their own private daily four-digit PIN, and teaches using that class's specifically shared teaching materials and native Class Memory.
5. After **Finish & hand over** acknowledges Class Memory, the board shows the remaining-teacher list for that shift. Each eligible teacher uses **their own** PIN; a teacher may claim at most once per shift/room.
6. When a *different, already-prepared class shift* comes due on that same approved room board, it also shows its assigned-teacher roster and daily PIN entry **without another QR**. If multiple classes overlap, the board asks **Which class is here now?** rather than selecting a class secretly. The teacher's PIN opens only the shift and class to which they are assigned; it does not log them into their personal account or give access to another teacher's Library.
7. The same personal daily PIN may be reused on other authorized shifts or physical boards as permitted by the per-shift/room claim record. Each separate physical board needs its own first personally approved QR of the day.
8. If the room is **unpaired and paired again**, its device session changes. The old room-day approval and launch tokens cannot authenticate the new session. A new coordinator launch and teacher QR approval are required. A live/unfinished lesson still blocks transfer.

## Security limits and operational caveats

- This is **room/day device approval**, not teacher identity proof. PIN-only later turns remain low-assurance compared with personal login. Rate limits and teacher/class/shift/room/clock checks are mandatory.
- Day approval is cached, keyed to the **room session and Nepal-local date**, and expires at Nepal-local midnight. Intents expire no later than their shift end. A shared Redis cache should be used across multiple backend workers; losing the cache fails closed and can require another QR.
- Launch-all does **not** activate shifts ahead of teaching time. It only prepares their room-specific authorizations. Teacher QR challenge approval is still limited to the first shift's proper opening window. Later PIN-only shifts may start only during their scheduled hours.
- A teacher who completed a shift cannot claim that same shift/room again. The PIN remains valid for different authorized shifts/rooms.
- No board-level API may enumerate the teacher's private Library or access teacher-private class resources. Shared class materials are filtered by the teacher, class and explicit visibility.
- Class Memory writes must be server-acknowledged before changing teacher. The old `/teaching/end/` endpoint is intentionally blocked.
- If the scheduled end passes while the original teacher is still teaching, the board continues to show that active unsaved lesson on the **same Nepal-local day**. Normal material reads and ongoing checkpoint requests remain time-bound, but **Finish & hand over** may submit its final checkpoint and save Class Memory after the clock boundary. Another class on that physical room remains blocked while the previous native TeachingSession is unsaved, even if the earlier shift has expired. Across midnight, personal interrupted-lesson recovery is required; do not delete the teaching state manually.
- The batch launch has **partial success**, not all-or-nothing semantics: skipped shifts are listed. Coordinators must review reasons and fix ambiguous room assignments manually. Merely paired does not prove the board is presently online.

## Local test commands — Windows CMD

Preserve any uncommitted work first; do not reset, clean, run migrations, or overwrite the existing PostgreSQL:

```bat
git status --short
git pull --ff-only origin feat/classroom-shift-edit-manual-opening-20261109
npm run check
python backend\manage.py check
python backend\manage.py makemigrations --check --dry-run
```

Only using a confirmed **isolated disposable test database**:

```bat
set "KAKSHYA_DATABASE_BACKEND=sqlite"
python backend\manage.py test classroom_access.test_room_day_launch classroom_access.test_teaching_handoff classroom_access.test_room_pairing classroom_access.test_board_memory classroom_access.test_board_materials classroom_access.test_idle_board_transfer --noinput
set "KAKSHYA_DATABASE_BACKEND="
```

## Manual smartboard acceptance checklist

- [ ] Prepare three classes for today's Nepal-local date across two paired rooms; confirm coordinator can preview and launch them in one click.
- [ ] Verify all prepared classes remain **planned**, with no teacher materials exposed and no TeachingSession created.
- [ ] Room A first class displays QR/manual code only in its opening window; an authorized teacher approves in a personally signed-in account.
- [ ] First teacher's valid PIN opens only their class-attached materials and native teaching workspace; wrong/unassigned PIN fails.
- [ ] Write on a whiteboard, present and annotate PDF/PPTX, revisit pages, and finish. Verify Class Memory saved and linked to the correct teacher/class before handoff.
- [ ] After finish, Room A automatically displays the remaining teacher roster for the **same shift** if applicable; teacher B's PIN opens the next session, with teacher A's materials hidden.
- [ ] When another shift/class becomes due in Room A, select that class; verify no second QR is required after the first personal approval today.
- [ ] With overlapping classes, board asks explicitly which class is present; it never silently chooses the wrong class.
- [ ] Room B independently requires its first QR of the day; it does not reuse Room A's approval.
- [ ] Re-pair Room A and confirm the new board session is not silently authorized by the earlier QR.
- [ ] Test a class with no assigned teacher, no paired room, or multiple potential rooms: Launch all skips it with a useful explanation rather than selecting arbitrarily.
- [ ] Confirm teacher PIN reuse is permitted for a distinct authorized shift or room, but not the same shift/room twice.
- [ ] Simulate a failed Class Memory save or network disconnect: handoff must not clear the active teacher or announce success.

**Do not merge/deploy** until the Windows frontend check, isolated Django tests and physical-board flow are passing. This file records source changes and expected behavior, not verified results.
