# Shared smartboard → native Django Class Memory: local acceptance

**Branch** `feat/classroom-shift-edit-manual-opening-20261109`  
**State** Experimental; must pass isolated automated tests and the owner's physical-device acceptance before any merge or release.  
**Production** No main merge, deployment action, settings change or database migration in this slice. The source code has been committed only to the development branch.

## Exactly what changed

The paired/legacy board's personal four-digit daily PIN **continues to be a restricted board credential**, not a personal login. After an eligible assigned teacher enters the valid code during an opened shift, Django now creates a real `teaching.TeachingSession` in `classroom` mode, owned by that teacher, with an immutable `current_stage.board_turn` binding to the shift, board session, teacher and start instant.

- `GET /api/classroom-access/shifts/<shift_id>/teaching/memory/` restores the latest acknowledged whiteboard/slide ink, teaching stage and revision. The board **does not allow new drawing if restore fails**.
- `POST /api/classroom-access/shifts/<shift_id>/teaching/memory/` accepts a bounded checkpoint with `boards`, `pages`, `visits`, `stage` and `expected_revision`. It checks current PIN generation, assignment, board binding, current shift, resource ownership and optimistic lesson revision. It reuses the existing `create_whiteboard`, `upsert_annotation_document` and `append_moment` services and normal `TeachingSession` revision.
- The React board autosaves after a short idle interval and displays **Saving / Saved / Save issue** only against the real acknowledged revision; a changed stroke cannot appear saved before its server acknowledgment. Annotated pages use the existing projector and handwriting engine.
- `POST .../teaching/memory/finish/` writes a final checkpoint, calls the existing `end_teaching_session` to create `teaching.ClassMemory`, then clears the active board teacher **in one database transaction**. If saving or commit fails, the transaction rolls back and the teacher remains active. The retired `/teaching/end/` route returns 409 so it cannot silently bypass memory.
- Each teaching visit can carry its ink snapshot at the moment the teacher leaves a page. This feeds the existing moment/annotation snapshot format. Repeated visits must not all show the final strokes. Student access still uses existing resource-visibility projection; teacher-private file marks must not appear in student Class Memory.
- A personal teacher account cannot alter a board-owned TeachingSession through the regular private teaching editor.
- **Interrupted device recovery:** `GET /api/classroom-access/teaching/recovery/` returns the original teacher's unfinished board sessions. If the shift expired, the room disconnected or its teaching PIN was revoked/rotated, the teacher can commit the **last server-acknowledged checkpoint** through their institution Home → *Recover interrupted teaching*. Recovery is refused while a valid room board is still teaching.

All writes use existing tables: `TeachingSession`, `WhiteboardSheet`, `TeachingMoment`, `AnnotationDocument`, `ClassMemory`, `ShiftTeachingState` and existing audit/role data. There is **no schema migration** in this branch slice.

## Security and remaining limitations

The daily PIN is only four digits; physical access to the board + a leaked PIN is a lower-assurance credential. Board routes still cannot access a teacher's personal Library, other classes, other teachers' files, uploads, account settings or personal session. They can present current teacher-owned class-attached materials, and save that teacher's teaching ink to Class Memory. This limited delegation is an explicit product tradeoff requiring a real classroom threat-model review.

A full checkpoint is bounded (1.5 MB JSON, up to 20 sheets, 160 page targets, 400 visits, 1,600 strokes per target). Very long/highly annotated lessons may reach these budgets. *Save issue* blocks handoff; never silently truncate ink. Autosave is not offline persistence: ink drawn since the last acknowledgment cannot be reconstructed if the device crashes. A lost response to the final commit can be ambiguous: check the teacher's Class Memory before attempting a new lesson. Recovery finalizes only server-confirmed strokes, not unsent client pixels.

Existing one-use teacher/class/room/day PIN limitations remain. We have not addressed legitimate repeated classes on the same day, offline queued ink, student live-follow on all display types, substitution/escalation, or recovery after a teacher loses active class membership. These are separate release criteria; **this branch should not yet be considered production safe**.

## Local Windows Command Prompt checks

In a clean local worktree on the development branch, without resetting uncommitted changes:

```bat
git status --short
git fetch origin
git switch feat/classroom-shift-edit-manual-opening-20261109
git pull --ff-only origin feat/classroom-shift-edit-manual-opening-20261109

npm run check
python backend\manage.py check
python backend\manage.py makemigrations --check --dry-run
```

Run integration tests **only in your verified disposable SQLite test configuration**. Never point the Django test runner, migrations or fixture creation to persistent institution PostgreSQL:

```bat
set "KAKSHYA_DATABASE_BACKEND=sqlite"
python backend\manage.py test classroom_access.test_board_memory classroom_access.test_board_materials classroom_access.test_teaching_handoff classroom_access.test_room_management classroom_access.test_room_pairing classroom_access.test_shift_edit_manual_open --noinput
set "KAKSHYA_DATABASE_BACKEND="
```

If a test fails, paste the first failure and the full traceback. Do **not** conclude that a source inspection or 300+ green Node assertions means the physical smartboard is accepted.

## Manual local device acceptance

Using a disposable local environment (with existing classroom schema already applied) and a separate browser profile for the shared board:

1. In the teacher's personal workspace, attach a PDF and PPTX to the assigned class, including at least one class-visible and one teacher-private document.
2. In coordinator setup, confirm room/classes and a valid shift. Pair/open the board and enter the selected teacher's daily PIN.
3. Confirm materials and the original full teaching controls appear. Write on the grid whiteboard, open the PDF, annotate page 1, switch to PPTX, annotate slide 2, revisit PDF page 1 and add a different mark.
4. Watch the **Saving → Saved** change after each server-acknowledged checkpoint. Disconnect local network before a stroke, verify **Save issue** and blocked handoff; reconnect and retry until Saved.
5. Refresh the board while the shift is active, verify the last acknowledged ink/page is restored and no stale teacher's materials appear.
6. Click **Finish & hand over**; verify Class Memory is created under the correct teacher/class with chronological moments, annotations and whiteboard backgrounds. Verify student memory only exposes currently class-visible resources.
7. Verify a second assigned teacher sees only their own class files. No ink from teacher A or old PDF cache survives handoff.
8. Try tampered resource IDs, expired/revoked PIN and a second browser with stale revision; verify access denial or 409 and no overwrite.
9. Open another shift or unpair the board after checkpoint, then as the original teacher open **Institution Home → Recover interrupted teaching**. Confirm only the last acknowledged ink is committed. A valid active board must refuse recovery.
10. Check repeated PIN claim and shift expiry separately. The previous one-use daily PIN behavior is still a known unresolved constraint.

The server's real `ClassMemory` record and teacher/student readers are the source of truth. No mock or browser-local "Saved" flag can substitute.
