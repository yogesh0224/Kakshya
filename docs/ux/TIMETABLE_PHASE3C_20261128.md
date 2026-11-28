# Phase 3C — Timetable entry and scope clarity

Stacked on pairing draft #359 at 59084db1ec4856ec739af0cac4f8295bd98d5c52. No backend or database changes. Owner reports short-code pairing working manually; Django tests remained blocked by test-database creation permission, not executed. Prior frontend and browser acceptance remains open.

- Recurring weekly vs date-only changes distinguished, no new schedule model.
- Next-lesson duration and break defaults apply only to additions; previous lesson durations inferred, no automatic edits; no midnight overflow.
- Weekday copy initially selects nothing; optional Sun–Fri shortcut; confirm replacement even for retained off-day drafts.
- Existing unavailable room/teacher shown instead of blank; client blocks saving missing references; server authorization unchanged.
- Synchronous write lock; weekly fields and date lesson fields disabled during saving; malformed timetable read cannot be called empty.
- Date picker count labels and partial-data state; duplicate setup CTA removed.
- Source tests added. Local full npm check, browser and backend acceptance not performed by author.

Local acceptance: at 100% zoom, create 8 lessons with 40-minute durations and a 15-minute break; copy to selected weekdays, cancel replacement and verify drafts; save and reload; date-specific substitute, skip, restore and extra lesson; failed save retains fields; slow save cannot be double-submitted or edited; cancelled browser Back retains edits; failed class data does not imply empty timetable; verify paired board QR/PIN after schedule changes. Preserve existing local database; no migration introduced in this increment.
