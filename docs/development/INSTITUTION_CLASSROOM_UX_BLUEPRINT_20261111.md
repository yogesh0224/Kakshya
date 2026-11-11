# Kakshya — Institution and Classrooms UX Blueprint

**Date:** 11 November 2026  
**Branch:** `feat/classroom-shift-edit-manual-opening-20261109`  
**Scope:** UX and navigation only; no changes to production data, schema, deployment, teacher entitlements or Class Memory APIs.  
**Research status:** Engineering/product review of repository source and user-supplied local screenshots. **No interviews or formal moderated tests with academic coordinators have been conducted.** The recommendations below are hypotheses to validate with actual coordinators and teachers.

## 1. Product promise

> A coordinator can prepare rooms and schedules without technical support, launch all ready classes for today in one action, and resolve exceptions by following obvious next steps. Teachers can enter the class using their own daily PIN after the appropriate room-day approval; lessons still save to native Class Memory.

Avoid making academic staff understand `RoomDeviceSession`, device tokens, `ClassShift` revisions, authorization grants, or QR challenge TTL. These are implementation details, not navigation destinations.

## 2. Evidence from the existing product

Source-reviewed implementations already exist:
- Institution-level Overview, People, Classes and Classroom setup tabs.
- Assigned teachers in Classes, with a separate, stricter smartboard eligibility filter.
- Physical rooms with multi-class allocation, pairing, rename/edit, archive/restore and safety checks.
- Future schedule edit and audit-preserving cancellation; per-day, multi-room launch preview and bulk launch.
- A room-day approval with first QR/manual code followed by teacher-specific daily PIN and handoff.
- Class-scoped resources only, a native TeachingSession and Class Memory checkpoint/finalization.

Observed/structural UX issues:
- `InstitutionClassroomAccess.jsx` is a very large mixed-purpose component; changing one state can affect several distinct workflows.
- The previous Classroom setup tab mixed daily operation with rooms, time windows, teacher eligibility and legacy credentials.
- Bulk launch was competing with a selected class's setup controls, even though it affects the *entire institution*.
- Paired-board status was labeled “Board connected” without a live device heartbeat.
- Missing teacher authorization was hard to distinguish from missing class assignment or missing PIN issuance.
- From a class record, there was no obvious contextual route into configuring the class's physical classroom workflow.

## 3. Navigation: one level for institution, one for classrooms

**Institution:** Overview · People · Classes · **Classrooms**

**Classrooms:** Today · Schedule · Rooms & boards · Teacher access

The first level explains **what the coordinator manages**. The second explains **which job is being performed**. Do not add a third copy of those navigation buttons within each task.

### A. Today (default)

- Institution-wide **Launch all today** above the class-specific setup/checklist.
- Readiness counts: “ready to launch”, “already prepared”, “need attention”; always show the skipped reason and how to fix it.
- A class selector clearly labeled as a **filter for class details**, not a limit on institution-wide launch.
- A single class readiness checklist **only while incomplete**. Four steps: assigned eligible teacher, physical room allocated, board paired, teaching hours entered. Each missing step has a direct action. If the status request fails, show Retry—not an indefinite “Checking”.
- When ready, replace the checklist with one compact confirmation line. Avoid duplicate statistics cards and repeated error banners.
- A class-specific launch option remains for exceptional manual operation; bulk launch is the normal daily path.
- Do not claim that “paired” means online or that preparing a shift starts teaching.

### B. Schedule

- Edit or cancel future planned shifts; preserve historical records and refuse unsafe changes.
- Display each shift with date, start/end, class and status.
- Keep launch actions out of Schedule—launches happen on Today.
- Longer term: one institution-wide date timetable with room grouping, conflict detection and weekly recurring templates. Requires a separate design and data-model review.

### C. Rooms & boards

- Simple room list: room name, classes allocated, **Board paired / Needs pairing**; online is unknown until a heartbeat exists.
- Add room → choose allowed classes → receive 10-minute setup code → pair on the physical device.
- Rename, reassign, revoke pairing, archive and restore without exposing internal session concepts.
- Hide legacy class-account credentials in an advanced panel.
- Do not automatically re-pair or transfer a live shift; follow the existing teacher-approved transfer and Class Memory recovery path.

### D. Teacher access

- `N assigned; M eligible` with coordinator-only reasons for each excluded teacher.
- Distinguish “Eligible but PIN not generated” from “Account is not eligible”.
- One contextual “Review teacher assignments and access” action.
- Never display a teacher's PIN or personal account data to the coordinator or room board.
- The teacher's own Home page remains the place to Get, View or Replace today's PIN.

## 4. First-time coordinator journey

A guided checklist—not a technical settings wizard—is sufficient for v1:

1. **Create a class** in Classes.
2. **Add/assign a teacher** with a valid institutional teaching entitlement.
3. **Add a physical room and assign the class** under Rooms & boards.
4. **Pair the smartboard once** using a room setup code from that room card.
5. **Set teaching hours** in Schedule.
6. **Launch all today**. The first assigned teacher at each room approves the board QR/manual code; later lessons use teacher PINs. A lesson only releases the board after Class Memory finalization.

A new/blocked class shows only the incomplete steps; after setup it switches to the Today operations view.

## 5. Daily coordinator journey

1. Go to Institution → Classrooms → Today.
2. Read “ready / already prepared / need attention” for the **whole institution**.
3. Select **Launch all today**. Show exact success and skipped results.
4. If anything needs attention, open its reason and go directly to Rooms, Schedule, Classes, or Teacher access.
5. After the day begins, teachers use room boards, not the coordinator interface, for PIN entry and teaching.

Avoid a daily QR-generation task for each room in the coordinator interface: the room board owns its short-lived code once the coordinator launches it.

## 6. Teacher journey and privacy

Teacher's personal Institution Home:
- Generate a personal daily PIN once.
- View the *same* PIN if forgotten; do not rotate without a deliberate choice.
- Replace only if compromised, and never during an active class.
- First room-day QR/manual approval is separate from personal PIN generation.
- On shared board: choose correct class/teacher, enter daily PIN, teach only using explicitly attached `class-visible` or `present-only` materials.
- Finish/handoff is gated on acknowledged Class Memory finalization. No private Library or personal Django account session appears on the board.

## 7. Terminology and status contract

| User-facing label | Required evidence |
|---|---|
| Needs pairing | Room has no valid paired device |
| Board paired | Room has an active pairing record; **not** evidence of online connectivity |
| Online | Only after an independently verified, recent device heartbeat (future feature) |
| Scheduled | Class shift exists, not activated or started |
| Ready to launch | Backend launch preview deems it eligible at current time |
| Prepared | Launch intent exists for the board/shift; not teacher teaching |
| Waiting for approval | First room-day QR/manual teacher confirmation outstanding |
| Teaching now | Native active TeachingSession plus valid board turn |
| Saved lesson | Server has acknowledged a committed ClassMemory record |
| Needs attention | Specific skipped/blocked reason; user can navigate to resolution |

Color is a secondary signal. Always pair state colors with text and an action when intervention is needed.

## 8. UX engineering guardrails

- Preserve current Django permissions, tenant isolation, CSRF and room-bound tokens.
- A new frontend layout does **not** imply new permissions or a live-board heartbeat.
- Focus/keyboard navigation: at least 44px hit targets, visible focus rings, semantic headings, buttons, and aria-current on workspace navigation.
- Desktop and laptop first, while supporting tablet widths and 1366px / 1024px displays without horizontal page overflow.
- No destructive “delete class shift” after teaching starts; existing cancellation preserves history.
- Failed fetches should distinguish unavailable, incomplete and genuinely empty; avoid presenting 0 while loading.
- Use one error message at the relevant scope, and do not duplicate setup warnings in several cards.
- Do not convert a skipped bulk launch into a fake success. Display each skipped class/room reason.

## 9. Code delivered in first implementation slice

- Renamed Institution's top-level “Classroom setup” tab to **Classrooms**; linked each class detail to **Prepare classroom**.
- Added a single task navigation in `InstitutionClassroomAccess.jsx`: Today, Schedule, Rooms & boards, Teacher access.
- Render only the active setup section, rather than all three sections in one scrolling page. Preserve old `#board-section-title`, `#shift-section-title`, `#teacher-pins-section` URLs.
- Promoted bulk institution launch ahead of any class-specific readiness steps.
- Added four-step checklist with direct actions, loading/error handling, and a concise ready state instead of duplicate summary cards.
- Removed duplicate launch controls from Schedule.
- Replaced “Board connected / not connected” with honest paired-state language.
- Kept all core backend classroom/security flows unchanged.

This is a **first navigation/design slice**, not a claim that the entire Institution experience has completed redesign or acceptance.

## 10. Product validation required before merging

Conduct five moderated tasks with **at least three coordinators of varying technical ability** and teachers using a realistic room setup. These are proposed tests, not completed research.

| Task | Target (proposed, not measured) |
|---|---|
| Create class, assign teacher, pair one room | Success without facilitator intervention |
| Set up teaching hours and edit/cancel a future shift | No misrouting into QR or pairing steps |
| Launch a day's ready rooms | One action, visible failures and resolutions |
| Identify why 3 assigned teachers yields 1 board-eligible teacher | Correctly explain and resolve without revealing another person's PIN |
| Handle teacher handoff and interrupted lesson | Never lose acknowledged Class Memory or leak private materials |

Suggested measurable hypotheses: at least 90% task completion unassisted, median time to launch eligible institution shifts under 30 seconds once configured, zero unacknowledged-save handoffs, zero unauthorized private-resource exposure. These are goals to test, not achieved results.

### Subsequent phases (not part of this commit)

1. Dedicated institution-wide Schedule and room/class timetable with conflict detection, backed by a suitable API instead of class-by-class loading.
2. True room online/offline heartbeat, last-seen times and connectivity troubleshooting.
3. URL-backed classroom subsection navigation, deep links, and route-level prefetch/caching.
4. Break the large coordinator component into small tested TodayDashboard, ScheduleEditor, RoomManager and TeacherAccessPanel units.
5. Usability testing, accessibility audit (keyboard/assistive tech) and physical smartboard verification before any main/deployment decision.

## Local acceptance (Windows CMD)

Preserve local edits before pulling. Never clean or reset untracked files without inspection.

```bat
git status --short
git pull --ff-only origin feat/classroom-shift-edit-manual-opening-20261109
npm run check
python backend\manage.py check
```

No migration is needed **by this UX slice**. Classroom backend tests remain optional to re-run here because no access/backend code changed, but must still pass the release gate against a verified disposable isolated test database:

```bat
set "KAKSHYA_DATABASE_BACKEND=sqlite"
python backend\manage.py test classroom_access.test_room_day_launch classroom_access.test_teaching_handoff classroom_access.test_board_memory --noinput
set "KAKSHYA_DATABASE_BACKEND="
```

Manual acceptance: Today bulk launch, Schedule edit/cancel, Rooms pair/reassign, Teacher access diagnostics, class detail → Prepare classroom, and finished Class Memory handoff. Do not merge or deploy before manual local verification.
