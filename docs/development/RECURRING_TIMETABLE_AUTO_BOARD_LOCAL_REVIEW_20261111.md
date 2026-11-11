# Kakshya recurring timetable and automatic physical board opening

**Review scope:** development branch `feat/classroom-shift-edit-manual-opening-20261109`, local-only until approved. No main merge, deployment, or migration of the user's persistent database.

## What coordinators configure once

Institution → Classrooms → Schedule → choose a class → **Weekly timetable**.

- Choose a room already assigned to that class and an eligible teacher, or leave the teacher blank for a whole-shift eligible roster.
- Pick **Sun–Fri school week**, **Mon–Fri**, **Every day**, **Weekends**, or choose individual weekdays.
- Set the Nepal-local start/end times and effective dates.
- Enable **Open board QR automatically 5 minutes early** for the default hands-off flow.
- Use **All institution classes** to review every enabled weekly rule without visiting each class.
- Use **Skip date** for holidays. Edits to future routine definitions do not rewrite already materialized teaching history.

One-off shifts remain under **Single-day changes**. They retain explicit coordinator launch and a separate 15-minute early QR window. Recurring shifts can be paused or edited, and conflicts are rejected.

## Exact automation contract

A paired room board polls its restricted room lobby. The lobby idempotently materializes **today's** eligible weekly occurrences as dated ClassShift and TeachingPeriod records; the coordinator Today screen does the same.

For a recurring automatic rule, room readiness starts at **scheduled start minus five minutes**, never earlier. The server validates:
- Institution/class/room relationship and a valid paired device session
- Rule enabled, effective date, weekday, correct explicit room, and no skip/holiday
- The same scheduled time as the rule and no overlapping conflicting room shift
- At least one currently eligible class teacher (including unnamed all-day rules)
- The shift is still planned and not expired

**Preparation is not approval.** The first assigned teacher approves a short-lived QR or manual opening code from a personally signed-in device. At the allowed teaching start, the teacher enters their own daily PIN. Later shifts on the same approved room/day continue with PIN handoff. A different room, new device pairing, or next day requires the normal independent opening approval.

The original Class Memory checkpoint/finalization and teacher materials authorization are not changed by scheduling.

## Coordinator errors and recovery

Today shows each prepared, manual, or automatic shift. If a recurring occurrence cannot be created because its teacher is no longer eligible, a room assignment was removed, or a conflicting shift exists, it appears under **Needs attention** with a **Fix setup** link to the class's weekly timetable.

Skipped holidays are deliberate and do not appear as broken shifts. Changes made for future dates never automatically delete saved lessons.

## Local validation commands (Windows CMD)

Inspect local files before pulling; **do not clean/reset unknown files or database backups**.

```bat
git status --short
git pull --ff-only origin feat/classroom-shift-edit-manual-opening-20261109
npm run check
set "KAKSHYA_DATABASE_BACKEND=sqlite"
python backend\manage.py test classroom_access.test_weekly_routines classroom_access.test_room_day_launch classroom_access.test_teaching_handoff classroom_access.test_board_memory --noinput
set "KAKSHYA_DATABASE_BACKEND="
```

The development branch contains migration `classroom_access/0006_weekly_routines.py`. Apply it **only on a verified disposable local test database**, not to the persistent/deployed database.

## Manual acceptance scenarios

1. **Once-only coordinator setup:** Pair Room 204, assign M11 and an eligible teacher, create a Sun–Fri rule for a start 10–15 minutes in the future. Confirm day preview shows the scheduled auto slot without requiring daily launch.
2. **Exact boundary:** Before T−5, the room shows its next scheduled class but no opening QR. At T−5, the paired board automatically displays the opening QR/manual code (allowing a few seconds for the poll). No teacher is authenticated yet.
3. **Teacher privacy:** Another class's teacher cannot approve that opening. The assigned teacher approves on their own authenticated device and enters today's PIN when class begins. Only resources explicitly shared to the class appear.
4. **Handoff and memory:** Write on the whiteboard, annotate material, finish and save Class Memory. The next teacher on the same board/day gets the PIN chooser, not another room-approval QR.
5. **Holiday:** Skip the next occurrence; it does not appear, does not prewarm, and the following week's occurrence is still generated.
6. **Conflicts:** Overlapping room/class/teacher weekly rules are rejected. An exception or invalid teacher after setup appears with an actionable Today warning, never as a false successful launch.
7. **No teacher eligible:** Disable the sole eligible teacher in an isolated test environment. Verify automatic QR is blocked even for an unnamed all-day slot.
8. **Offline/late board:** Disconnect the board before T−5, reconnect after T−5 but before shift end; the next poll should find the correct occurrence. No auto-approval, login, or Class Memory mutation occurs.
9. **Manual fallback:** A one-off shift still requires coordinator launch and follows its original fifteen-minute window.
10. **Concurrent polls:** Multiple lobby polls for the same room/date create at most one dated shift and one period per recurring rule.

## Limits before release

- Only **today's** occurrence is materialized on demand. There is no cron job or long-horizon materialization.
- The board must be paired, signed into its dedicated Windows account, and online; there is no independent online-heartbeat guarantee.
- Manual tests on a physical board, migrations in a disposable database, and complete backend/frontend test suites still must pass.
- The routine skip UI currently supports skipping, but not undoing a skip in the same form. Correction and exception workflows need their own reviewed recovery flow.
- No academic-coordinator interviews are claimed; this is an engineering acceptance plan to validate with real staff.

**Release gate:** no merge or deployment until the user personally verifies the local workflow.
