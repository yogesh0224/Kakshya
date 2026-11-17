# Classroom board: QR → teacher handoff → teaching stage

Branch: `feat/classroom-flexible-handoff-20261108`  
Scope: institution classroom board only. Local testing; **do not merge or deploy**.

## Current behavior

The room board at `/classroom` is a shared classroom appliance, not a
personal Kakshya account or Library. It focuses on exactly one of:

1. **Opening class** — if only one class shift is ready, offer its QR
   automatically in the 15-minute window before opening. When two or
   more competing class shifts are ready, require an explicit class
   choice and then a manual QR request.
2. **Next teacher** — after first QR approval, display currently
   eligible assigned teachers. Teachers already finished in this
   class/room/day are hidden from selection. A teacher selects their
   name and enters *their own* private Nepal-local daily PIN obtained
   from their personally authenticated named institution Home.
3. **Teaching stage** — after server-confirmed PIN acceptance, open a
   board-only whiteboard immediately. Mouse/touch pen, eraser, color,
   undo, clear and **Finish & hand over** work without uploads.
4. **Handoff** — the server ends only the current teacher's turn; the
   class shift stays open. The stage unmounts immediately and the
   remaining-teacher selection appears, even if a subsequent refresh
   fails.
5. **Next shift/class** — once a shift expires or closes, no previous
   teacher session is displayed; the board waits for the next class.
   The next class requires its own approved QR. A room may have one
   full teaching-day window or multiple optional shifts.

The board polls for session changes. A teacher actively presenting
takes priority and is never interrupted by another shift's QR. If an
opened class overlaps another ready class, the board offers an explicit
class switch; after a teacher handoff it keeps the current class selected
until someone chooses **Change class**. A newly selected class still
requires its own QR approval. Competing classes are **not auto-selected**.

## Subjects

The board shows class-level subject metadata from `Classroom.subject`.
Teacher-specific subject badges come only from existing
`TeachingPeriod.subject` records for that teacher and that shift.
No teacher timetable is required: where there is no explicit
teacher-subject assignment, the board omits that label rather than
guessing. A future coordinator-managed teacher-subject assignment
could provide full labels without fixed order.

## Security and persistence

- Board PIN claims do **not** authenticate teacher identity, reveal a
  personal Kakshya session, grant private material access or permit
  personal file upload/edit. Knowing another teacher's daily PIN could
  still impersonate their *board-only* turn. Private teaching files
  **remain locked** until a personal-phone-approved resource-scoped
  grant has been implemented and audited.
- Board whiteboard ink is **ephemeral** and never sent to the server.
  It is intentionally cleared after handoff, unpairing, or reload.
  Do not treat it as a saved class lesson or Class Memory.
- One successful PIN claim per teacher/class/room/Nepal-local day
  remains enforced by the existing backend and migration 0004.
  There is not yet a safe self-service resumption or coordinator
  recovery flow for accidental teacher-end.
- **No new database migrations** and no modifications to independent
  teacher routes or personal library APIs are part of this increment.

## Local check commands

In the existing parent repository checkout on Windows:

```bat
git status --short
git fetch origin
git switch feat/classroom-flexible-handoff-20261108
git pull --ff-only origin feat/classroom-flexible-handoff-20261108
npm run check
python backend\manage.py check
python backend\manage.py makemigrations --check --dry-run
```

Do not run migrations, database seeds or test-DB creation against the
existing PostgreSQL without confirming isolation and an approved backup.

### Manual acceptance

- [ ] Paired board without an active shift shows a single next-class screen
- [ ] A single ready class shows the opening QR automatically
- [ ] Overlapping ready classes prompt for the correct class
- [ ] QR approval works only for an assigned personally signed-in teacher
- [ ] After approval, assigned teachers appear; only explicit recorded
      subject assignments display individual subjects
- [ ] An issued teacher-specific PIN opens the whiteboard stage
- [ ] Pen, eraser, undo and clear respond to mouse/touch
- [ ] Normal 15-second polling does not erase active ink
- [ ] Finish & hand over immediately clears ink and shows remaining teachers
- [ ] Teacher who already claimed this class on this room today cannot claim again
- [ ] Another eligible teacher can take over without another opening QR
- [ ] A different class on this board requires its own opening QR
- [ ] No Library, upload control or personal teaching materials appear on the board
- [ ] Independent teacher Home, Classes, Library and Settings are unchanged

**Verification status:** pure board-state behavior and source-level
frontend contracts can be verified without DB access. The full local
browser build and PostgreSQL-backed tests must still be run by the
owner in a safe environment. No cloud deployment or main merge.
