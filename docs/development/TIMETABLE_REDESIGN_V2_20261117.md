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
