# Daily / weekly classroom timetable and room-board setup

**Development branch:** `feat/classroom-shift-periods-20261111`  
**Scope:** branch-only changes. No merges to `main`, no production deploy/configuration changes, and no database changes were performed by ChatGPT.

## Coordinator experience

### Rooms & boards
- The setup view leads with status counts, three concise setup steps, and compact room cards.
- Pairing and editing are primary actions; re-pairing, unpairing and removal stay under **More** with the existing confirmation safeguards.
- A paired device is accurately described as **online unverified** until real online-presence instrumentation exists.
- The original one-time setup code dialog and class-account fallback are retained.

### Recurring timetable
- **Daily — same schedule:** choose a set of weekdays; each has identical teaching periods. The default is all seven days. A school can choose Sun–Fri instead.
- **Weekly — different by weekday:** choose active weekdays; edit each day's subject/teacher/time separately, and copy one day's schedule onto another.
- One **weekly shift** is an administrative class/room block, with one or more teacher periods. Breaks are the gaps between periods.
- At T−5 before the first teaching period, an eligible paired board prepares its QR. Teacher approval, PIN and Class Memory are unchanged.
- Templates repeat next week without new coordinator setup. Current PIN rules still block the same teacher from returning later in one shift.

### Change one date only
- Select **Change one date** on the recurring shift, then choose an upcoming scheduled date.
- Change that date's shift label, hours, teachers, subjects and periods, optionally including a reason.
- Date-specific overrides persist independently of the weekly rule. The next week uses its unchanged recurring timetable.
- An occurrence already started cannot be edited. If a dated shift was prepared but not started, its pending teaching periods are replaced transactionally and outstanding QR challenges are revoked.
- **Restore weekly** reverts a planned one-date override. **Skip date** remains a separate, intentional holiday/cancellation.
- This first slice does *not* support moving a one-date override to a different physical room. Room reassignment and substitute authorizations beyond eligible class teachers require separate design.

## Schema and approval boundary

The branch adds **migration 0008** (`classroom_access/migrations/0008_weekly_day_overrides.py`) to store explicit date-only replacements. It depends on development migrations 0006 and 0007. The migration file is only committed on this feature branch; **it has not been applied by ChatGPT to any database**.

The owner wants to keep their **existing PostgreSQL database**, not create another database. Before any schema migration, determine whether local PostgreSQL is shared with the live deployed application. If shared, **do not migrate it for unapproved feature-branch code**. Merge/deployment and persistent schema changes remain separately gated by the owner's explicit approval.

A safeguard makes one-date overrides **disabled by default** using `KAKSHYA_WEEKLY_DAY_OVERRIDES_ENABLED=0`. In this mode, Django does **not** query the missing date-override table, so basic room/board and recurring timetable UI remains functional on an existing database with only migrations through 0007. The date-specific editor is visibly disabled.

Only after the owner confirms a safe, non-deployed PostgreSQL database and reviews migration 0008 may they apply it and set `KAKSHYA_WEEKLY_DAY_OVERRIDES_ENABLED=1` on the local backend. **Do not enable the flag before migration 0008 is applied.** Never change production environment flags.

## Local code checks (Windows Command Prompt, existing branch checkout)

```bat
git status --short
git branch --show-current
git fetch origin
git pull --ff-only origin feat/classroom-shift-periods-20261111
npm test
npm run build
python scripts\no_db_verify.py
python scripts\classroom_local_doctor.py --check-schema
python backend\manage.py showmigrations classroom_access
```

These commands do not apply migrations or create another database. The final two inspect the configured database and **do not write to it**. Do not run `migrate`, `flush`, `loaddata`, or data-reset commands against an unidentified/shared database.

### Manual acceptance checklist

1. Pairing workflow, room search, edit assignment and destructive confirmations still work.
2. Daily mode: same lessons on each selected day, repeated in a later week.
3. Weekly mode: different Monday and Tuesday periods repeat on their corresponding weekday next week.
4. Copy Monday to Tuesday changes Tuesday only.
5. Save one-date substitution; following week's schedule remains unchanged.
6. Restore a pending one-date change; original lesson subjects/times return.
7. Attempt to override after shift start: rejected; Class Memory untouched.
8. Teacher not assigned to an override's first period cannot approve its QR.
9. Paired board shows QR no earlier than T−5 before first actual period, never self-authenticates, and never interrupts active unsaved Class Memory.
10. Existing institution, accounts, rooms and one-off shifts remain available on the original connected database.

Backend tests are included for these contracts, but **have not yet been executed by ChatGPT**. Verify the local database target before running database-backed tests or migrations.


## Coordinator UX polish: compact follow-up (November 11)

- The stacked classroom setup heading is removed; one compact Rooms & boards header summarizes the workspace.
- Room status metrics are short inline counts, the three-step guide is collapsed, and room cards occupy less height.
- The room's More menu uses a right-aligned absolute popover: opening it does **not** stretch Pair board, Edit, or the card itself. Confirmations remain intact.
- The timetable introductory explainer cards and duplicate empty-state button are removed.
- Daily/weekly selection is a compact segmented control; the core fields show first. Effective date, optional end date, and legacy teacher/subject settings are available in a collapsed **Dates & optional settings** section.
- Week overview is a compact weekday strip. Long period lists are collapsible until an editor is opened.
- Teaching periods are responsive single-row entries; new periods fill the next 45-minute slot when available.
- Period validation displays actionable weekday-specific errors, with Save timetable in a sticky footer.
- The one-date editor has denser rows and gives missing/overlapping period feedback inline.

This revision deliberately changes **only feature-branch React UI and source-based tests/docs**. No migration files, Django behavior, room pairing contracts, production configuration, live data or `main` are changed by this polish. The Cloudflare GitHub integration automatically builds and publishes **branch previews** when this feature branch is pushed; this is a preview artifact and not a requested production deployment. To avoid even preview publication in future pushes, the repository's Cloudflare build settings would need to be reviewed separately with the owner.

### Review at normal zoom

Inspect the interface at 100% browser zoom, then 125% and narrow/mobile viewport. Validate that More opens without shifting buttons, the weekly editor's Save stays discoverable when scrolling, and timetable inputs remain keyboard-operable.


## Date-focused scheduling clarification

The old **Extra shifts & cancellations** card has been replaced with **Schedule for a date**. One date picker displays a combined read-only schedule for the selected class: recurring weekly lessons (including future occurrences not yet materialized), date-only overrides/skips where enabled, and independently added one-time class shifts. Weekly dates are not silently double-counted when dated shift rows already exist.

The date view's contextual actions are: **Change lessons** (only when the date-only override backend is enabled), **Skip this date** for a future recurring occurrence, and **Edit hours / Cancel class** for a future standalone one-time class. Existing saved lessons are never edited from this panel. Recurring timetable cards now expose only **Edit recurring**; one-date actions use the selected-date panel and open the corresponding coordinator form. This is a React/helper/test change, not a backend API or database change.

The one-date override flag remains disabled by default unless reviewed migration 0008 is explicitly applied. The user requested no new database and no changes to their existing database in this implementation. Current skip action is not reversible through the coordinator UI; the confirmation explicitly warns about that restriction. Server permissions, teacher approval, QR, PIN, Class Memory, and `main` are unchanged.

Check that selecting a future Monday displays its weekly template even before Django has materialized a ClassShift row, that adding a one-time class does not rewrite that Monday's template, and that no recurring entry can be edited via the standalone shift editor.


## Next branch improvement: restore a skipped date (November 12)

A coordinator can now **skip a scheduled day and later restore that same occurrence**, without creating a substitute shift or modifying the weekly timetable. In **Schedule for a date**, a skipped future recurring entry is marked **Skipped** and provides **Restore class**. The reason remains visible until the restore completes. The editor and the date view refresh together.

This uses the existing `WeeklyRoutineSkip` and `ClassShift` tables introduced in migrations already on the development branch. **No new migration or database was created.** A new coordinator-only `DELETE .../weekly-routines/<id>/skip/` API removes the skip record only after validating the date, current teacher eligibility, room assignment, and conflicting bookings. It re-plans a previously materialized but cancelled shift, safely re-creating any untouched scheduled periods if the weekly template changed. Historical/started teaching cannot be reopened and outstanding QR challenges remain revoked.

Tests cover restoration before and after same-day materialization, stale weekly hours, conflicting new bookings, invalid dates, unauthorized teachers, and post-start rejection. They are authored but must be executed in the owner's approved local test environment, not against production data. The optional migration 0008 date-substitution feature remains separately gated and **is not** enabled by this change.


## Read-only lesson details in the selected-date view (November 14)

**Schedule for a date** now has a compact `View lessons (N)` expander on shifts with scheduled teaching periods. Opening it shows each period's **start and end time, subject, and assigned teacher**; the main schedule stays uncluttered. The display is read-only and never grants board access or edits the lesson.

- On a future unmaterialized date, derive the lesson list from the matching weekly routine's weekday-specific period templates.
- For an enabled date-specific replacement, use that occurrence's period list; resolve substitute names from the institution class's assigned teacher roster without claiming an unknown teacher is unassigned.
- For an already materialized `ClassShift`, prefer the saved dated `TeachingPeriod` snapshot and shift hours over a newer weekly template. Never rewrite the original teaching history merely to display the plan.
- One-time shifts use their own saved period list. When none exists, no lesson details expander is shown; the shift itself remains visible.
- Lists are sorted by period start time and render the existing Nepal-local clock time, not raw UTC timestamps.

**No backend models, API endpoints, database schema, production configuration, or `main` were changed.** The existing Cloudflare integration may automatically publish a branch preview when this commit is pushed. Added source and data-projection regression cases for multiple weekdays, one-date substitutes, materialized snapshots and one-off lessons. Run locally: `node --test tests/classroom-day-schedule.test.mjs`, `npm run build`, then review the date view at normal browser zoom. Do not apply migrations to the owner's existing PostgreSQL as part of this update.
