# Coordinator Today: action-first workflow (20 Nov 2026)

**Scope:** School `Institutions → Classrooms → Today` for institution owners and academic coordinators. Draft UI-only update based on the product-wide clutter audit branch; **not merged or deployed**.

## Problem found in source
Previously, institution-wide day records were rendered in backend order. Automatic slots, already-prepared rooms, manually launchable classes, and shifts missing setup were given the same visual weight. The status heading also reported `0 manual` even when previously launched manual classes existed. Coordinators had to read every row to find work.

The per-class readiness list also counted a lesson on **today's date** as a permanent school setup requirement. On a normal non-teaching day, the class appeared incomplete even when teachers and boards were correctly configured. A separate three-step guide displayed a hard-coded `complete: false` for timetable setup.

## New task order

1. **Needs setup:** skipped/blocked classes first, with the unchanged **Fix setup** route into per-class or recurring schedule repair.
2. **Ready for manual launch:** only unlaunched non-automatic shifts. The existing **Launch all today** operation stays available, with the same backend preview and confirmation.
3. **Scheduled or prepared:** automatic and already-prepared classes remain in a collapsed disclosure, never deleted.
4. **Manage one class:** existing contextual class selector, genuine technical-readiness steps (eligible teacher, assigned room, paired board), and individual launch controls remain available behind a user-initiated button.
5. **No class today is not a failed setup:** teacher/room/board status is separate from whether a teaching shift happens to be scheduled today. A voluntary **Add a lesson** action opens the existing timetable editor.

The three-step room guide is still available on demand, but shows **steps** rather than unverifiable checkmarks. Pairing continues to mean paired, **not confirmed online**.

## Preserved boundaries
- Only approved institution operators may see this workspace. All Django access and launch authorization are untouched.
- No new QR/PIN issuance, no permissions changes, no changes to teacher approval, board setup codes, or recovery.
- No structural change to full weekly timetable, date overrides, teacher PIN readiness, room pairing or manual launch APIs.
- Legacy `#board-section-title`, `#shift-section-title`, `#teacher-pins-section` links, timetable deep links, and navigation exit guard remain in place.
- Backend day preview classifications are passed through without mutation. No records are deleted or written by the grouping helper.

## Acceptance before merge
- [ ] Coordinator with 0 planned shifts: see **No classes scheduled today**, with access to weekly timetable. Do not show erroneous 0/3 failed setup.
- [ ] Coordinator with mixed blocked, manual, automatic and already-prepared shifts: blocked and manual appear first; remaining records are accessible by opening the disclosure.
- [ ] Coordinator with five rooms and one problem: blocked room and exact reason appear without expanding all rooms; **Fix setup** targets the correct class.
- [ ] Manual launch still requires the same backend confirmation and teacher QR approval. Verify first QR and subsequent room-day PIN restrictions.
- [ ] Changing section while editing a timetable still prompts through the existing unsaved-changes navigation guard.
- [ ] Direct deep links to timetable and old hash targets still land at the right section.
- [ ] Teacher PIN is never shown to coordinator; room paired status never claims the board is currently online.
- [ ] Check 375 px, 768 px, 1366 px and 150% zoom; keyboard focus on disclosure, tabs, status refresh, and modal.
- [ ] Run `npm run check` and applicable Django/Playwright classroom acceptance tests using a local test backend.

## Implementation/test notes
- Pure `classifyCoordinatorDayPlan` helper isolates three groups, handles malformed/empty API payloads, and leaves server arrays unchanged.
- New `tests/coordinator-day-priority.test.mjs` checks classification and route-preservation source contracts; existing coordinator source tests updated.
- **This source-level review does not prove runtime success.** GitHub Actions may not run if the account's billing/spending limits block jobs. Validate locally before merging this stacked draft PR.
