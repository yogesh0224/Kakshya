# Shared smartboard → Django Class Memory — local verification gate

Branch: `feat/classboard-class-memory-20261109`, stacked on `feat/classroom-shift-edit-manual-opening-20261109` at `96cd80a6`.

**Status: Experimental. Not merged, not deployed, not run on the owner's persistent PostgreSQL.** This work uses existing `teaching` models. No new migrations, deployment workflows or production settings were changed.

## Core objective

The classroom smartboard must support a teacher's own class-attached materials and real, durable handwriting just as the personal live teaching workspace does. A PIN-authorized room board does **not** receive a personal Django session. It may only save lesson content for the currently PIN-verified, class-assigned teacher on the currently connected and opened shift.

The implementation reuses exactly these established models and services:

- `TeachingSession`: teacher-owned in-person session. A server-controlled `current_stage._board_turn` marker ties it to the precise shift, teacher, board cookie session and claim timestamp without creating an extra table.
- `WhiteboardSheet`: named sheets, backgrounds and ordering.
- `AnnotationDocument`: versioned strokes on a sheet or resource page, using existing `upsert_annotation_document`.
- `TeachingMoment`: ordered visits, each with its own frozen ink and background snapshot, using existing `append_moment`.
- `ClassMemory`: created through existing `end_teaching_session` as part of the same atomic handoff transaction.

## API lifecycle

1. The assigned teacher selects their name and supplies a valid personal daily PIN on the already opened room board. `claim_shift_teacher` creates a real, teacher-owned `TeachingSession` in the same transaction as the PIN use and active teacher claim. If a conflicting personal teaching session is active, PIN consumption rolls back.
2. The board performs `POST /api/classroom-access/shifts/<id>/teaching/memory/` to start or resume its lesson. This is idempotent and can safely adopt a legacy **PIN turn without any existing teaching session** (not a different teacher's existing personal lesson). `GET` on the same endpoint remains read-only and returns acknowledged revision, sheets, resource annotations, visit chronology and active stage.
3. Changes are queued in the board UI for ~850 ms, then `PUT` the complete checkpoint with `expected_revision`. Backend revalidates the room/lobby cookie, current teacher, shift/day, assignment and current PIN generation, and updates the existing Django whiteboards, annotations and TeachingMoments under one atomic lock. A stale revision returns HTTP 409; the client **locks** the board instead of overwriting newer ink.
4. The board only shows **Saved** after receiving a valid successful Django revision. Lost connectivity, authorization failure or a conflict must display a save issue; a retry is offered for transient failures. A refresh restores the last acknowledged state. Unsaved changes on refresh are not claimed to be recovered.
5. **Finish & hand over** flushes pending ink and requires confirmation. Django's `end_shift_teacher` commits `ClassMemory` first; only if that succeeds does it clear the active teacher from `ShiftTeachingState`. The response includes `memory_id`. A failed commit leaves the teacher's turn active.
6. A room board cannot self-unpair while an active teacher turn exists. The board's personal teacher API endpoints remain blocked for writes to the tagged session.

## Existing permissions retained

- Only the PIN-verified teacher's own files attached to the exact current class can be presented.
- Board cannot use personal Django teaching/memory write routes, enumerate private My Library assets or edit class resources.
- A browser-stored PIN is never created. The actual board credential remains the restricted HttpOnly room/lobby cookie plus valid current PIN claim, checked server-side on each request.
- Student memory reads remain protected by the existing Class Memory projection of resource visibility, so teacher-private and present-only resources should not become student-readable because a teacher showed them on a shared board.
- This is *not* protection against someone physically looking at or photographing an already presented page.

## Important product and engineering limitations

These changes connect the essential ink-to-Class-Memory path but **do not declare the entire classroom workflow complete**:

- Once-per-teacher/class/room/day PIN use still prevents a legitimate second class or accidental handoff recovery on the same day.
- If the coordinator revokes/unpairs a room or revokes a teacher PIN during active teaching, an incomplete lesson may require a separate coordinator recovery workflow. Emergency revocation, shift expiry finalization and orphan-session cleanup still need dedicated design and tests.
- A 4-digit PIN is lower-assurance than personal phone approval; restrict highly sensitive resources, rate-limit, and stress-test shoulder-surfing and shared-board compromise.
- The UI sends full revisioned checkpoints. A 2 MB checkpoint cap (20 whiteboards, 150 annotated pages, 250 visits) is appropriate only for initial local acceptance. Long sessions need profiling, chunking and a clear recovery strategy when the cap is reached.
- Only confirmed Django ink checkpoints survive refresh. A sudden power loss before acknowledgment may lose unacknowledged in-memory strokes. No sensitive private document copies are written to browser localStorage.
- Saving a slide/whiteboard and **committing Class Memory** are two separate acknowledgments. The green Saved badge means the latest checkpoint is acknowledged, not that the lesson is already final.
- Existing board material previews and all database-backed replay still require acceptance on real PDFs/PPTX, pen/touch and network failures.

## Pull and verify (Windows Command Prompt)

**First check `git status --short`**. Protect uncommitted changes before switching. This branch is distinct from the room-management branch.

```bat
git status --short
git fetch origin
git switch -c feat/classboard-class-memory-20261109 --track origin/feat/classboard-class-memory-20261109
npm ci
npm run check
python backend\manage.py check
python backend\manage.py makemigrations --check --dry-run
```

If the new branch already exists locally: `git switch feat/classboard-class-memory-20261109` and `git pull --ff-only origin feat/classboard-class-memory-20261109`.

Run Django integration tests only on a **confirmed isolated test database**, such as the project's disposable SQLite test setup:

```bat
set "KAKSHYA_DATABASE_BACKEND=sqlite"
python backend\manage.py test classroom_access.test_board_memory classroom_access.test_board_materials classroom_access.test_teaching_handoff classroom_access.test_room_management classroom_access.test_shift_edit_manual_open --noinput
set "KAKSHYA_DATABASE_BACKEND="
```

Do **not** apply migrations or run these tests against the existing persistent PostgreSQL or real institution data. The normal `npm run check` first runs frontend tests, then the production Vite build; a failing frontend assertion prevents the build.

## Manual acceptance on a separate local development fixture

- [ ] Start a fresh PIN teacher turn on a paired board; normal personal teacher live routes cannot mutate the board lesson.
- [ ] Draw with a pen and eraser on Whiteboard 1; the save indicator moves to **Saving**, then **Saved** only after HTTP 200 with revision.
- [ ] Change whiteboard background; create Whiteboard 2. Confirm both sheets are recoverable from a hard refresh after Saved.
- [ ] Open the teacher's real class-attached PDF and PPTX, annotate slide/page 2, change pages, and revisit a previous page. Confirm annotation placement matches its page and remains after refresh.
- [ ] On a previously visited sheet, add different handwriting and background. After finish, inspect Class Memory: the first and second visits must show **different historical ink and backgrounds** rather than both showing the final state.
- [ ] Disconnect the backend briefly; draw and confirm **Save issue** or **Saving** without a false Saved badge. Reconnect and retry, then verify refresh recovery.
- [ ] In a separate board tab, try concurrent changes with stale revision: server must reject HTTP 409 without silently overwriting.
- [ ] Select **Finish & hand over**: it must not hand off if an ink checkpoint failed. On success check the resulting teacher's Class Memory history and expected visibility to students.
- [ ] Confirm PIN revocation, foreign class/teacher resource IDs and a disconnected board cannot read or write protected lesson data.
- [ ] Confirm ordinary board **Unpair** is blocked during an active teacher lesson and allowed after successful handoff.
- [ ] Confirm an old ephemeral-only PIN turn can be safely bootstrapped into a new Django session without impersonating another existing teacher session.
- [ ] Test in both Chrome/Brave and Firefox with actual touch/stylus input, fast page changes, low bandwidth, refresh and late handoff.

**Release gates:** frontend build, isolated Django tests, real-device acceptance, concurrency and recovery tests, coordinator emergency recovery, and explicit owner approval. No merge into `main` or deployment until then.
