# Canonical classroom workflow — coordinator launch, QR approval, teacher PIN and Class Memory

**Branch:** `feat/classroom-shift-edit-manual-opening-20261109`  
**Status:** development implementation for local acceptance only. **Do not merge, deploy, or run migrations on existing/persistent PostgreSQL.**

## Why the November 10 screenshots disagreed

The coordinator's **Teaching hours** schedules shifts for the **selected class**, but `/classroom` only shows shifts for classes explicitly assigned to that **paired physical room**. A teaching day for class A never automatically appears in Room 101 if that room lists class B (or if the class is paused). The previous board error “No shifts today” did not explain this distinction.

The coordinator interface now shows **Launch class on Room X** for each planned shift. It enumerates only rooms that have this class assigned and a connected device. If no room is assigned, it points to **Room boards → Edit room → Classes allowed**; if not paired, it tells the coordinator to connect the device first.

## Normal teaching flow — four actual actions

1. **Coordinator prepares:** choose the correct class, date and teaching hours, and ensure the physical room is paired and that class is assigned to the room. This is normally configured once, not recreated every day.
2. **Coordinator clicks Launch class on Room X.** This is a short-lived, room-session-bound authorization (up to 30 minutes, never beyond the scheduled shift close). It does not open the shift, impersonate a teacher or provide PIN access. The paired board polls the server, sees the launch and **automatically displays a 90-second QR plus a one-time manual code**. A renewed QR remains tied to the launch window.
3. **Any eligible assigned teacher approves the opening** on their separately authenticated phone/account by scanning the QR or entering the manual opening code. They see the class/shift/physical room and explicitly confirm. The server activates the shift and binds it to the paired room session. The board automatically transitions to the roster of assigned eligible teachers.
4. **The teacher taking the class selects their own name and enters today's personally generated four-digit PIN.** No teacher login cookie or private Library access is copied to the board. The board opens Kakshya's existing teaching desk; files deliberately attached to *this class* by *this teacher* and marked **Class visible** or **Present only** are accessible. **Teacher private** files are excluded, even when attached to the class. Class Memory writes are authorized only for the current teacher/shift/room/turn.

### Teacher handoff & Class Memory

The teaching desk is built using Kakshya's existing `LiveTopBar`, `PresenterToolbar`, `PresentationWorkspace`, `ResourceDocumentSurface`, `AnnotationLayer` and `WhiteboardStage`. The board-memory service uses native `TeachingSession`, `AnnotationDocument`, `WhiteboardSheet`, `TeachingMoment` and `ClassMemory`, **not a parallel lesson store**. Checkpoints preserve whiteboard ink, per-slide annotations and ordered stage visits. **Finish & hand over** requires a server-acknowledged Class Memory commit before the teacher is cleared and the next teacher may enter their own PIN.

The **next teacher in the already opened shift** does *not* need to ask the coordinator to launch again or scan another QR. Only the next teacher's own daily PIN is required. A distinct planned shift does require its own coordinator launch and opening approval.

### Daily PIN reuse semantics

The PIN value is specific to a teacher, institution and local calendar day. A PIN claim may be used **only once per teacher + shift + physical room** (legacy class-account boards retain once per teacher + shift). That same daily PIN is valid for a different shift on the same board or for an appropriately approved different physical room. A second use in the same shift/room is rejected, including after handoff. Re-pairing the same physical room does not bypass that one-use rule.

This change intentionally introduces **migration `0005_pin_use_per_board_shift.py`** on the development branch to replace the older once-per-class/room/day uniqueness constraints. **It has not been applied to any local persistent or production database.** A developer should only apply this schema change to a specifically provisioned, disposable development database after confirming database credentials and backup practices.

### Risks and restrictions

- The **room pairing code** is an infrequent physical-device setup credential. The **opening QR/manual code** is one-time, expires after 90 seconds, and requires an authenticated assigned teacher's explicit approval. The **daily PIN** is a separate teacher-specific four-digit secret that starts one authorized teaching turn.
- Four-digit PINs are low assurance; physical observers may learn them. The paired room cookie, shift time, class membership, per-room failed attempts and session-based permissions mitigate but do not eliminate this risk. Do not use it to unlock an entire teacher account or Library.
- A coordinator cannot launch a class on an unrelated or unpaired room; another teacher cannot approve the QR; old board sessions cannot consume a new pairing's launch; no automatic device transfer occurs for active/unfinished teaching.
- A QR's approval is not the same as entering a teaching PIN: **no personal files are unlocked until the correct teacher's PIN starts the turn**.
- A document marked `present-only` is available for the teacher's live presentation but is not intended for normal student replay/download. The Class Memory student projection applies visibility rules separately.
- Checkpointed drawings are durable only once the server acknowledges them. Offline strokes not yet acknowledged remain a known reliability gap; never show a false “Saved” status.
- The coordinator launch intent uses the configured Django cache; multi-worker deployments require the existing shared Redis cache. A server/cache restart may require launching again. No migration is used for the short-lived launch signal.

## Local test commands, Windows Command Prompt

First preserve any local edits, verify the branch, then pull:

```bat
git status --short
git switch feat/classroom-shift-edit-manual-opening-20261109
git pull --ff-only origin feat/classroom-shift-edit-manual-opening-20261109

npm run check
python backend\manage.py check
python backend\manage.py makemigrations --check --dry-run
```

Run Django tests **only against an explicitly disposable isolated test DB**. `KAKSHYA_DATABASE_BACKEND=sqlite` is the existing local test choice; check that it truly selects your isolated test settings before running:

```bat
set "KAKSHYA_DATABASE_BACKEND=sqlite"
python backend\manage.py test classroom_access.test_direct_pin_open classroom_access.test_room_pairing classroom_access.test_teaching_handoff classroom_access.test_board_materials classroom_access.test_board_memory classroom_access.test_idle_board_transfer classroom_access.test_shift_edit_manual_open --noinput
set "KAKSHYA_DATABASE_BACKEND="
```

Django's test runner creates and migrates a disposable test database. This does **not** update the persistent PostgreSQL that serves your regular `runserver` instance. For manual browser testing of the *new PIN reuse behavior*, use a separate disposable **development** database that has `0005` applied; don't run `migrate` against your existing database just to get past a schema error.

## Real-device acceptance checklist

- [ ] In coordinator setup, select the same class as the room's **Classes allowed**. Date/time and room pairing are visible. A mismatch is explained rather than misreported as “No shifts today.”
- [ ] Schedule an 8 AM–5 PM class shift and pair Room 101. Before coordinator launch the board says **Waiting for the coordinator**, with no PIN entry or QR.
- [ ] Coordinator clicks **Launch class on Room 101** while in the allowed opening window. Room 101 automatically presents a QR and fallback manual code without clicking a second button on the board.
- [ ] A signed-in, assigned teacher can scan and approve; an unrelated teacher or signed-out phone cannot. The phone shows the target room.
- [ ] When approved, the QR disappears and the board lists the teachers. Each teacher's PIN is required before accessing teaching resources.
- [ ] Teacher A sees their own files marked **Class visible** or **Present only** for that class, not Teacher B's files, another class's resources, teacher-private class attachments or the entire personal Library.
- [ ] The PDF/PPTX presenter, pen, eraser, whiteboards, slide navigation, annotations, undo/redo and saving behave like the existing original live teaching desk.
- [ ] Finish after annotating multiple whiteboard sheets and slides. The native Class Memory contains the correct teacher identity, resource sequence and strokes; student replay applies current sharing visibility.
- [ ] Teacher B's PIN starts the next turn without scanning another QR, but cannot fetch Teacher A's materials.
- [ ] Teacher A cannot reuse the same PIN in the same shift/room after handoff. Teacher A can reuse it in another authorized room/shift following that shift's opening approval.
- [ ] Wrong PINs lock out repeated attempts. A planned shift never accepts a PIN without the QR approval.
- [ ] With overlapping classes assigned to one physical room, the board requires selecting the class; it must not silently use the wrong shift.
- [ ] Old QR codes cannot approve a second time; expired QR codes renew only while the coordinator launch intent is active.
- [ ] Unpairing/re-pairing the board invalidates an old launch, and unfinished teaching blocks transfer.
- [ ] No automatic merge, deployment, live migrations or production-data writes.

**Source/contract tests and GitHub commits do not prove local acceptance.** The frontend build, Django test suite and actual touchscreen/phone flow still need independent execution.
