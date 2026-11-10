# First class on a paired Kakshya board — coordinator launch

**Status:** Development-branch local acceptance only. Never merge to `main` or deploy before on-device tests. Do not apply migrations or change production data.

## Target experience

- The coordinator selects the **exact institution class**, the **correct Nepal-local date**, and the **paired physical room** in Institution → Classroom setup → Teaching hours. The class must be assigned to that room. Scheduled shifts for other classes or different dates are not the same shift.
- At the start of the class (or in the allowed opening window), the coordinator clicks **Launch class on Room ___**. This publishes a short-lived, room-session-bound launch intent. It does **not** begin a teacher's lesson or give access to private files.
- The paired board at `/classroom` polls and automatically displays the one-time **QR and camera-free manual code inline** beneath the class name. No second button or full-screen QR popup is required. The normal code rotates when it expires; only an authorized paired board can request it.
- The **first assigned teacher** approves the QR or code in their **personally signed-in Institution Home**. Anyone not assigned to that class is denied. The board then shows the eligible teachers for the class.
- The teacher taking the lesson selects their name and enters their **own daily four-digit PIN**. A teacher PIN is not a Django personal login. The board starts a native TeachingSession for that teacher, with only their class-attached, explicitly `class-visible` or `present-only` resources. Private Library files and `teacher-private` classroom resources remain inaccessible.
- Pen, PPTX/PDF annotations, new whiteboard sheets, material visits and replay go through the existing TeachingSession, AnnotationDocument and ClassMemory implementation. On **Finish & hand over**, the backend must acknowledge the save and finalize ClassMemory before the next teacher can begin.
- Each teacher may claim **once for the same shift and physical board**. The same day's PIN can be used in a different shift or on another authorized paired room board; it is not a single-use code for the entire day.

## When the board says there are no shifts

`/classroom` only displays a shift if it belongs to a class assigned to the paired room, and its Nepal-local date matches today's date. The room screen now shows its assigned class names to help coordinators diagnose this mismatch.

Check **class name, class-to-room assignment, teaching date, and shift window** before launching. A Teaching day for Class A does not appear on a board assigned only to Class B. Never manually alter database rows to make a shift appear.

## Exceptions and safety

- An unpaired browser must first pair to a room with a one-time setup code; this is an occasional device setup, not a daily action.
- Moving an already-open idle shift to another board requires separate teacher-approved QR/manual transfer. A live or interrupted TeachingSession blocks transfer and must be recovered through the legitimate teacher flow.
- A low-entropy daily PIN is only usable on a paired device during an active approved shift. Rate limits and access checks are necessary but do not prevent shoulder surfing; do not treat a PIN as personal-account authentication.
- A teacher's Class Memory should contain only allowed class resource references; previously saved private ink and materials must not become visible to a later teacher on that physical board.
- If checkpointing or finalization fails, block handover and show a save failure; never claim 'Saved' without a backend receipt.

## Windows local validation

First preserve any uncommitted local changes:

```bat
git status --short
git pull --ff-only origin feat/classroom-shift-edit-manual-opening-20261109
npm run check
python backend\manage.py check
python backend\manage.py makemigrations --check --dry-run
```

Run tests only against a **verified disposable, isolated Django test database** (the following is the repository's documented SQLite testing override; confirm it actually selects SQLite in your configuration before proceeding):

```bat
set "KAKSHYA_DATABASE_BACKEND=sqlite"
python backend\manage.py test classroom_access.test_direct_pin_open classroom_access.test_room_pairing classroom_access.test_teaching_handoff classroom_access.test_board_materials classroom_access.test_board_memory --noinput
set "KAKSHYA_DATABASE_BACKEND="
```

## Actual-device checks

- [ ] In Classroom setup, select the same class that Room 101 is assigned to and create **today's** shift. Verify room assignment and dates on both screens.
- [ ] Open `/classroom` in a separate browser/profile paired to Room 101. With no launch, it shows **Waiting for the coordinator**.
- [ ] Coordinator presses **Launch class**. Without touching the board, its QR and manual code appear **inline**.
- [ ] First assigned teacher scans QR on their phone or enters manual code in Institution Home, signs in if necessary, and confirms. An unassigned teacher cannot approve.
- [ ] Teacher roster appears on the board. Teacher A enters today's personal PIN; the original live teaching desk opens with only that teacher's explicitly shared class materials.
- [ ] Add whiteboard strokes, annotate a PDF/PPTX, switch pages, return, refresh, and confirm server-acknowledged Class Memory state is correct.
- [ ] End teaching. The Class Memory receipt is saved before handoff and Teacher A's board materials are removed.
- [ ] Teacher B uses their own PIN on the same open class and cannot read Teacher A's private account/library.
- [ ] Teacher A cannot claim the same shift again on this board, but the day's PIN can be used in a separately approved shift or another authorized room.
- [ ] Try opening a different class in a room not assigned to that class: board must not display or expose it.
- [ ] Confirm transfer/re-pairing, expired challenge, class reassignment, duplicate or mistyped PIN, and offline save failure remain safe.

**Current verification:** Source-level checks only. The assistant has not executed the full local build, Django tests, or physical-board acceptance.
