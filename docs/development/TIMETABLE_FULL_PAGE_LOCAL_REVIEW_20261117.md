# Kakshya — Full-page timetable editor: local acceptance
**Branch:** `ux/timetable-simplification-20261117`  
**Date:** 17 November 2026  
**Status:** Development-branch UI implementation. No main merge or production approval.

## What changed

The coordinator's **Institutions → Classrooms → Schedule** now has one weekly overview and two separate editing views:
- **Weekly timetable**: Edit normal repeating lessons on a full page with a Sunday-first weekday rail, single selected day, native time fields, subject and teacher assignment, copy to selected days with overwrite confirmation, contextual duplicate/insert/remove actions, and a non-overlapping Save row after the lesson controls. A desktop-sticky timetable context header keeps the selected weekday and teaching room identifiable while scrolling.
- **One-date changes**: Open from the selected date. Inspect actual lesson times/teachers; skip and restore an eligible future class date; add or edit an extra manual class inline; and, only when the backend explicitly supports it, replace lessons for that date or restore the usual timetable.
- **Overview**: Quickly switch class, teaching block and calendar date, then see lessons without opening an editor.

The three views use the existing `/institutions` route with reversible URL state (`ttView`, `ttClass`, `ttDate`), rather than creating new institution fetch logic. Existing sidebar and class/room context remain in place. In full editing mode, the classroom's secondary navigation is hidden to reduce visual clutter. Browser Back, the editor's Back button, and switching institution tabs have unsaved-edit guards; a browser refresh also warns when a timetable or date form is dirty.

No full-page scheduling action opens a dialog. The only confirmations are for destructive/discard/overwrite operations.

## Existing data and safety

- **No new database or migration.** Reuses `WeeklyRoutine`, `WeeklyRoutinePeriod`, dated `ClassShift` and `TeachingPeriod`.
- Backend and smartboard authorization, PIN permissions, room pairing, QR preparation and Class Memory ownership remain unchanged by this UI iteration.
- A shift can hold 6–8 non-overlapping lessons, including the same teacher returning later in the day; that feature was implemented on this branch in earlier commits and still needs Django/physical device acceptance.
- Date-only subject/teacher overrides are **disabled unless the server returns `date_changes_available: true`**. The UI shows a disabled action rather than silently enabling migration 0008 or the `KAKSHYA_WEEKLY_DAY_OVERRIDES_ENABLED` flag.
- Adding an **extra class** still creates an independent manual `ClassShift` containing name and hours. It is not a fake automatically assigned teaching period; its launch belongs in the Today workflow.
- Completed historical classes are read-only. Server conflict checks remain authoritative.

## Pull safely on Windows

Ensure your current local working directory has no changes that would be overwritten when switching branches.

```bat
git status --short
git fetch origin
git switch fix/timetable-editor-layout-20261117
git pull --ff-only origin fix/timetable-editor-layout-20261117
npm test
npm run build
npm run dev
```

If the branch does not exist locally, first run:
```bat
git switch --track origin/fix/timetable-editor-layout-20261117
```

Open **Institutions → Classrooms → Schedule** at 100% browser zoom. The frontend test script includes `tests/classroom-timetable-full-pages.test.mjs` and scheduling-model tests. CSS card-width layout also has a standalone real-browser fixture in `tests/browser_timetable_layout.py`. It measures 1/2/4-column grid behavior in Chromium and Firefox; it is **not** an authenticated application test. These checks cannot replace clicking through the actual timetable.

To run the isolated browser geometry test locally after installing Python Playwright and browser engines:

```bat
python -m pip install playwright==1.56.0
python -m playwright install chromium firefox
python -m unittest discover -s tests -p browser_timetable_layout.py -v
```

The GitHub browser workflow currently targets PRs into `main` (plus direct main pushes and manual dispatch), so this draft PR against a development branch has no automatic browser CI result. A manual isolated workflow run can be requested on the feature branch without merging.

**Do not run Django's database-creating or migration commands against the existing persistent PostgreSQL without reviewing the target settings and obtaining a backup.** The owner requested continued use of the existing database, not a new one. Manual timetable test saves will write to the selected institution; use disposable demo *records* within that database and avoid real class history.

## Coordinator review matrix

1. **Overview:** Select M11. The current week and selected day's subjects, teachers and times should be visible without an editor. Switch weeks/dates and classes. Extra manual classes should be visible distinctly.
2. **Weekly editing:** Open **Edit weekly timetable**. Verify there is no dimmed backdrop or dialog. Check class context and room selector. Navigate Sunday–Saturday in the left rail. Off days are not enabled merely by selecting the rail.
3. **Eight lessons:** Build 06:30–11:50 with alternating teachers A/B, and let teacher A appear in several non-overlapping slots. Add a lesson and duplicate one. Overlapping lessons should be rejected.
4. **Copy a weekday:** Complete one day and copy to others. Existing lessons on a target day should prompt before overwrite. The copied days should become active; edits to Tuesday should not change Monday's row values.
5. **Unsaved protection:** Change a field, then use Back, the Classrooms navigation, or a different institution tab. You should see a discard warning. Merely switching weekdays without editing should not warn. Confirm browser refresh protection.
6. **Date editing:** Open **Change this date**. The normal lessons should be present, not hidden behind a popup. Check skip/restore for eligible dates. One-date substitution must remain disabled if the backend feature flag is off.
7. **Extra class:** Add an independent extra manual class on a future date and edit/cancel it. Verify it displays as manual, with no claim of teacher-period automation. Try invalid/past times.
8. **Safety:** Try invalid room or teacher, repeated teacher in separate periods, genuine teacher/room overlaps, and editing already-started teaching. The backend should reject forbidden changes without rewriting historical teaching data.
9. **Responsive & keyboard:** At 100% zoom and narrow width, lesson fields wrap into readable labeled controls. The full-page editor has no horizontal input grid overflow and the Save row follows all editor fields without obscuring Teacher. Confirm the desktop sticky header does not cover navigation and that 4 columns at wide content widths, 2 at medium widths, and 1 at narrow widths remain readable. Test tab order and keyboard focus.

## What still requires verification

Cloudflare Pages' **branch-preview build** can confirm frontend compilation; it does not prove end-to-end API correctness, responsive behavior, Django authorization, or physical smartboard handoff. The owner must run `npm test` and verify these workflows locally. Date-only replacements must be reviewed and separately enabled after the existing schema is confirmed; this branch **does not** enable them.

No main merge, branch cleanup, production rollout, Railway service change, or persistent database operation was performed as part of this page redesign.
