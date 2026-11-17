# Kakshya Timetable V2 — product reset
**2026-11-17 · isolated UX branch · design proposal, not a live migration**

## Problem confirmed in existing branch
The coordinator currently encounters two large scheduling components: `WeeklyRoutinePanel.jsx` (~917 lines) and the scheduling portion of `InstitutionClassroomAccess.jsx` (~1,338-line parent). This exposes recurrence modes, shift configuration, period templates, one-off class shifts, weekday presets, one-date replacements, skips and restores across **two separate screens**. Changes to a particular date open an editing form in the weekly routine area, with scroll-to-form behavior. Multiple labels describe the same user goal.

This is a product architecture problem, not a visual-density problem. Further cosmetic patching will not resolve it.

## The new user mental model
**One timetable. One week. One selected date.**

- Every school/college class has a **normal weekly timetable**. It repeats until the coordinator changes it.
- *Same lessons across days* is a **copy/apply shortcut**, not a separate scheduling mode called "Daily".
- The week displays actual calendar dates. Selecting a date shows that day's lessons and any one-time additions or exceptions.
- An **Edit normal timetable** action changes future repeating weekdays.
- A **Change just this date** action changes/cancels an occurrence **without altering the repeating pattern**.
- A school may have more than one continuous room block (morning/evening) for the same class. The default first block is automatic; **Add another teaching block** is an advanced action only when needed.

Do not show coordinators model names `WeeklyRoutine`, `ClassShift`, `TeachingPeriod`, `DayOverride`, `materialization`, `date-only`, `revision`, etc.

## Single screen, no competing sections

```
Classrooms  /  Timetable                         [Class: Grade 9A ▼]
                                                     [Edit normal timetable]
    ‹   Week of Nov 15–21, 2026   ›                  [Today]
SUN 15     MON 16     TUE 17     WED 18     THU 19     FRI 20     SAT 21
3 lessons  3 lessons  3 lessons  3 lessons  2 lessons  3 lessons  No class

Tuesday, Nov 17                            [Change just this date ▼]
Room 204 · Morning classes
08:00–08:45  Science             Ms. Rai
09:00–09:45  English             Mr. Karki
09:45–10:00  Break
10:00–10:45  Computer            Ms. Sharma

[Add one-time class]
```

Normal view: lessons visible, no form, no duplicated explanations, no large KPI cards.
Selected date: one place for "change lessons", "skip/restore", "add extra session".
The default week starts on **Sunday** for Nepal, while weekday storage remains compatible with the existing 0=Mon ... 6=Sun backend format.

## Create/edit normal timetable
Single focused editor (modal/drawer on wide screens, full-screen on mobile):
1. **Room & days**: select room; tick days class meets (Sun–Fri suggested but editable).
2. **Lessons**: fields in a simple table: Start, End, Subject, Teacher, Remove. "Add lesson" defaults to the next free slot.
3. **Reuse**: "Apply this day's lessons to other selected days" and "Copy [weekday] to [weekday]". No "daily vs weekly schedule" selector, no separate "routine/shift" list for ordinary users.
4. **Save timetable**: preview concise summary; detect overlaps, missing teachers, empty active days, invalid bounds. Show errors by row. A small "More settings" region covers effective dates, block name, auto QR policy (default on) and pausing a rule.

Do **not** silently erase a different weekday plan when applying a copied day; require confirmation and undo affordance.

## Change just one date
A coordinator selects the date on the calendar. From the same date view:
- Change teacher/subject/time for a single scheduled lesson, without affecting next week.
- Skip all lessons for the date, or restore a previously skipped date.
- Add an extra one-time class (distinct from replacing an existing lesson).
- Restore the normal timetable where date overrides are enabled.

Show a one-sentence confirmation: "Changes apply only to Tue, Nov 17." Never open a form inside an unrelated "weekly routines" card.

## Backend compatibility and hard safety boundary
- Preserve `WeeklyRoutine` + `WeeklyRoutinePeriod` and dated `ClassShift` + `TeachingPeriod` behind a view-model/service adapter.
- Preserve permissions, paired-room QR approval, PIN handoffs and Class Memory history; UI cannot mutate a started/historical teaching period.
- Preserve existing room assignment and teacher entitlements; avoid introducing phantom room availability or claiming paired = online.
- **No migration to production or existing PostgreSQL in this UX phase.**
- Single-date teacher/subject replacements currently depend on branch migration `0008_weekly_day_overrides.py` and `KAKSHYA_WEEKLY_DAY_OVERRIDES_ENABLED=1`. Until deliberately enabled on a reviewed safe schema, do not falsely present those edits as functional; skip/restore can work on existing schema.
- Do not change `main` or deployment settings. New branch pushes may automatically create **Cloudflare preview builds**, not production releases.

## Acceptance criteria, not aesthetics
1. From a classroom, a first-time coordinator can create a standard week's timetable without needing to know what a shift, routine or period template is.
2. From the timetable screen, a coordinator can identify a specific day's teacher, subject, room and time **without clicking an editor**.
3. Copy Monday's lessons to Tuesday with one explicit action and a clear overwrite confirmation. Monday remains unchanged.
4. Edit Tuesday's repeating lessons; next week's Tuesday matches, Monday does not change.
5. Change one future date only (once feature gate/schema safely enabled); following week remains unchanged.
6. Skip one future date then restore it; safe failures for time/room/teacher conflicts.
7. A teacher can still approve the first board QR and hand off with PIN without seeing the coordinator scheduler.
8. Normal view is keyboard accessible, fits a phone, and requires minimal explanatory text.
9. Test data and prototype are labeled as mock; real classroom data never copied to a public prototype.

## Delivery plan
A. Validate a **standalone, interactive, mock-data prototype** under `docs/prototypes/timetable-v2.html`; no actual backend integration.
B. Build a new isolated coordinator timetable component + adapter on this UX branch, initially behind a default-off preview gate.
C. Replace the two old scheduling areas only after critical contract tests and local owner acceptance; remove unused UI without deleting old data or migrations.
D. Treat enabling one-date replacement and schema changes as a separate reviewed decision.

## Prototype review

Open `docs/prototypes/timetable-v2.html` in a browser after pulling this UX branch. It is a standalone HTML/CSS/JavaScript mock using invented subjects, dates and teachers. No network calls, live authentication, migrations, API writes or classroom data access. It is **not wired into the actual Kakshya scheduler**.

Review whether a coordinator can identify lessons in one glance, edit the normal weekly pattern, copy a weekday's lessons, and change or skip one date without understanding how shifts or routine records are stored. This prototype demonstrates the intended journey; production permissions, actual scheduling conflict checks, historical protection, room-day approval and feature-gated one-date persistence remain the responsibility of the future integrated implementation.

## Implemented React coordinator timetable (November 17, 2026)

The visual concept is now mounted at **Institutions → Classrooms → Schedule** on the isolated `ux/timetable-simplification-20261117` feature branch. It replaces the old `WeeklyRoutinePanel` + standalone `Schedule for a date` presentation, without changing their established backend models, existing migrations, or smartboard authorization.

Files:
- `src/components/TimetableWorkspace.jsx` — one week/date view, class selector, compact visible lessons, date actions, one-time classes.
- `src/components/TimetableEditor.jsx` — class/room, teaching days, weekday lesson editor, copy-with-overwrite confirmation, advanced settings; responsive modal.
- `src/components/TimetableLessonDrawer.jsx` — change a lesson for its normal weekday or (where enabled) for one selected date.
- `src/lib/timetableModel.js` — Sunday-first week model, weekday copy, draft validation, backend routine payload grouping.
- `src/components/InstitutionClassroomAccess.jsx` — schedules routed to the new component; existing Today, Rooms & boards, Teacher access and legacy access flows retained.
- `tests/classroom-timetable-model.test.mjs` — model tests; `npm test` now also includes the existing standalone `classroom-day-schedule.test.mjs`. Prior source-contract tests updated to the actual mounted UI.

Known product limitations:
1. **One-date lesson substitution** is gated behind `KAKSHYA_WEEKLY_DAY_OVERRIDES_ENABLED=1` and existing development migration 0008. This implementation does **not** apply that migration, create another database or enable the flag. The choice is disabled unless the server reports availability. Skipping/restoring an upcoming class date uses existing endpoints.
2. **Skipping an individual lesson** is not provided by the backend; the user can skip the upcoming day/block, or use full date overrides after separately approved setup.
3. **Add extra class** creates a manual one-off `ClassShift` with hours/name; it is not automatically assigned teaching periods. The manual launch is still handled in Today.
4. Multi-block classes are supported by an optional block selector; editing a standard block affects the recurring timetable. Changes to already-materialized or started shifts are rejected server-side.
5. The retired `WeeklyRoutinePanel.jsx` remains in the repository for a safe rollback but is not rendered in the coordinator schedule route.

### Local acceptance on Windows (owner controls local files and credentials)

```bat
git status --short
git fetch origin
git switch ux/timetable-simplification-20261117
git pull --ff-only origin ux/timetable-simplification-20261117
npm test
npm run build
npm run dev
```

If the branch is not yet available locally, use `git switch --track origin/ux/timetable-simplification-20261117` instead. First ensure switching will not overwrite local uncommitted work.

Review at 100% zoom on desktop and phone width:
- View Tuesday lessons immediately, change selected date, navigate previous/next week, and switch classes.
- Set up a normal timetable for one class, choose an assigned room, fill one day's lessons, copy to other selected weekdays, adjust Tuesday only and save.
- Confirm invalid overlaps, missing teacher, and repeated teacher in one block are rejected without saving.
- Edit a saved weekday; verify next week repeats correctly, and existing lesson history is untouched.
- Skip/restore an upcoming date; try a conflict and a past date.
- Check one-time class creation, manual opening in Today, and authorized board QR/PIN handoff/Memory behavior.
- Check full controls on narrow screens, keyboard tab/Escape, and dropdown closing behavior.

**Execution boundary:** The GitHub branch-preview frontend build is the only external build evidence available in this session. The owner must execute npm tests and real UI/physical device acceptance locally. No live data, deployment configuration, `main`, or persistent PostgreSQL were modified.

### Editor refinement — November 17, 2026

- The timetable modal has **one** weekday selector rather than separate teaching-day and lesson-day strips. Selecting an off day does not schedule it; the coordinator explicitly enables that day if desired.
- New timetables start with **one active day**, not six empty days that silently block saving. The copy action explicitly includes other days in the saved recurrence and requests confirmation before overwriting their existing lessons.
- Class appears once in the header; room selection remains in the main area. Lessons use compact fields, modest buttons and responsive small-screen layouts.
- Weekday tabs show Off, Draft or the completed lesson count; errors appear beside the lesson controls. Uncommon effective-date and QR settings remain collapsed.
- Existing Django rule validation, teacher permissions, PIN handoffs and the physical classroom backend were not changed.


### Multiple teachers and returning teachers — November 17

A continuous shift supports **up to 80 serialized period templates** (enough for 6–8 ordinary lessons), with individually assigned teacher/subject and adjacent start/end times. The same eligible teacher may appear in multiple **non-overlapping** periods on one day; actual room and cross-class teacher collisions remain rejected by Django.

The paired smartboard uses one opening QR for the shift/room. Each teacher starts their own specific dated `TeachingPeriod` with today's personal PIN; Class Memory is saved separately at each handoff. If teacher A teaches early and returns after teacher B, A must enter their PIN again. A return is allowed only when the prior period has a completed TeachingSession and acknowledged Class Memory, the new period is still `scheduled`, and its start time has arrived. Repeating the **same** period after saving is denied. No one gains personal account or private-library access through a board PIN.

Changes:
- `timetableModel.js`, `TimetableWorkspace.jsx` and `weekly_routines.py` no longer reject a teacher who appears twice on different non-overlapping periods
- `teaching_services.py` records the native TeachingSession on the corresponding dated TeachingPeriod, allows a securely audited return only to a later period, revalidates the current PIN and updates the unique PIN-use row's generation after rotation
- `board_memory.py` marks that period completed in the **same transaction** as Class Memory finalization
- `ClassBoardDayView.jsx` shows teachers eligible **for the current time slot** rather than exposing unavailable future-slot choices

Regression coverage includes a full eight-period **06:30–11:50** Sunday morning (repeated teacher A), overlap rejection, separate teaching turns A → B → A, saved Class Memory, denied same-slot replay and PIN rotation.

**Operational boundary:** No migration/schema change, new database, branch merge, or manually triggered production deployment. This is branch-only code; the new Django handoff test is committed but **must be executed against an isolated disposable test DB**, not the owner's persistent database. Review PIN handoff and real smartboard behavior locally before considering merge.
