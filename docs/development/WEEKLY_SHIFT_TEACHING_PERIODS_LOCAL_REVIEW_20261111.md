# Weekly classroom shifts containing multiple teacher periods

**Branch:** `feat/classroom-shift-periods-20261111` (based on existing classroom feature branch, not main). Development only. No production, persistent database or deployment modifications.

## Scope of this increment

- A `WeeklyRoutine` is a continuous **class + room shift** (e.g. morning 07:00–12:00), recurring on configured weekdays.
- An optional ordered collection of `WeeklyRoutinePeriod` rows defines the teaching subjects, teachers, times and weekdays within that shift. Gaps are breaks. A shift may contain one or more periods.
- The existing `weekly-routines/` POST/PATCH endpoint accepts an optional `periods` array and returns nested `periods`. Legacy routines without a period array behave as before.
- On a matching day, a room poll materializes exactly one `ClassShift` and the matching dated `TeachingPeriod` rows. These are not retroactively rewritten when a template changes.
- The first teacher's QR is ready **five minutes before the first actual teaching period** (not the administrative start). Approval still requires the first assigned teacher's authenticated account. No PIN or materials become available automatically.
- Periods must remain within shift hours; cannot overlap on the same day; all shift days must have a teaching period; assigned teachers must be eligible. Multiple teaching periods from the **same teacher on the same day** are currently rejected because the existing PIN design allows one claim per teacher per shift/board.
- With explicit period templates, the teacher can claim a lesson only within their scheduled period. The board handoff and Class Memory saving rules are not bypassed.

## Deliberate limitations

1. This is class/room-scoped shift grouping, **not yet** a reusable institution-wide shift hours template shared across classes.
2. Date exceptions beyond existing skip dates, true substitutes, individual period cancellation, and changing a single future occurrence need a subsequent slice.
3. Existing one-use shift PIN semantics prevent teachers from returning later in one shift; do **not** silently relax that without a designed period-bound PIN claim and tests.
4. The board uses restricted lobby polling; it has no independently verified online heartbeat.
5. The UI includes a nested period editor, but has not yet passed physical touch-board/teacher-phone or coordinator usability acceptance.
6. Automatic QR readiness means **prepare challenge only**; personal opening approval, PIN and Class Memory remain separately secured.
7. Migration `classroom_access/0007_weekly_routine_periods.py` is new and **must only be run against an isolated disposable database** for local testing.

## Owner-safe local test sequence (Windows Command Prompt)

Run these commands in a **separate checkout/worktree** for the feature branch; preserve any existing uncommitted changes and avoid touching the live server:

```bat
git fetch origin
git worktree add -b review-shift-periods ..\Kakshya-shift-periods origin/feat/classroom-shift-periods-20261111
cd ..\Kakshya-shift-periods
npm ci
npm run check
python scripts\no_db_verify.py
python backend\manage.py check
```

Before **database-backed tests**, check that your environment actually points at an isolated disposable test DB. Do not run migrate, flush, seed or regular Django tests against persistent PostgreSQL. The following uses the repository's documented SQLite test setting (verify it in your checkout first):

```bat
set "KAKSHYA_DATABASE_BACKEND=sqlite"
python backend\manage.py test classroom_access.test_weekly_routines classroom_access.test_room_day_launch classroom_access.test_teaching_handoff classroom_access.test_board_memory --noinput
set "KAKSHYA_DATABASE_BACKEND="
```

Functional coordinator/phone/board review requires a **separate disposable development DB** with migrations through 0007 applied; that is not done by checking out or pulling the branch.

No merges, deploys, production feature flags, GitHub Actions workflow edits, or live database mutations have been performed in this increment.
