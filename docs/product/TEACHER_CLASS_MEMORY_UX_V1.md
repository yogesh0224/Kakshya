# Teacher Classroom / Class Memory UX V1

Kakshya's core promise is **the teaching workspace that remembers every class**.
Saved explanations must not become invisible when a teacher ends a session.

## What changed

- Class Overview features a teaching-focused hero, most recent saved lesson,
  and a **Past lessons** list. Every listed lesson links to the original
  Class Memory, and reusable lessons can preselect their previous materials.
- All teacher class pages include a **Past lessons** tab and shortcut.
- `/classes/:classId/memories` is a teacher-only, class-scoped archive.
  It uses the existing Class Notebook browsing experience but is not exposed
  to learners. Completed teacher records remain listed even without replayable
  moments; student history retains its prior filtering.
- Saved-memory screens return to **Past lessons**, display readable
  filenames without modifying saved metadata, and handle direct-link refresh
  with a visible loading/retry state.
- Teaching preflight prioritizes **In-person classroom** and preparation.
  Disabled Online/Hybrid chooser cards are removed from the page. Materials,
  automatic memory and past lesson access are made more prominent.

No database migrations or new API endpoints; Django already provides
`GET /api/classes/:id/memories/` and `GET /api/memories/:id/`.

## Browser acceptance (manual, required before merge)

1. Use a Django-backed teacher account with **SQLite**, and verify
   `KAKSHYA_DATABASE_BACKEND=sqlite` is configured.
2. Open **Classes → your class**: latest saved lesson and Past lessons
   section should be visible near the top, with readable titles and
   Review/Teach again actions.
3. Select **Past lessons** from class tabs, open an old lesson, then return
   to **Past lessons** using the breadcrumb or top-right link.
4. Paste a saved lesson's URL into a *new browser tab* and refresh. The
   page should wait for the backend, rather than falsely saying it is missing.
5. Stop Django temporarily and retry the lesson direct link. An informative
   error + Retry should appear; restart Django and retry successfully.
6. Create a second class. Its Past lessons must contain only lessons from
   that class, **not** memories from the first class.
7. From the latest saved lesson, use **Teach again**. Confirm preselected
   materials and new independent annotations and teaching history.
8. Sign in as a student: the teacher-only `/classes/:id/memories` route
   must be inaccessible. The student notebook must still work normally.
9. Review Class Overview, preflight and memory on a laptop display and a
   narrow window. Check long PPTX filenames, action hierarchy, empty/error
   states, keyboard focus, and no horizontal overflow.

## Known scope boundary

A memory is saved **per class**. Two similarly named classes do not share
teaching history. Finding or reusing lessons **across different classes**
would require an explicitly designed, permission-safe global teaching
library. That is not part of this first UX pass.

The original saved memory snapshot, file identifiers, session state, and
visibility/access controls are unchanged. No ERP, LMS or Online/Hybrid
features have been added.

## Revision after teacher screenshot feedback (October 18)

- Removed the oversized deep-navy Class Overview hero. The teaching action
  area is now a compact, light surface with a latest-lesson shortcut so
  more past lessons appear sooner on laptop screens.
- Reclaimed header height and removed duplicate top-bar navigation actions.
- The classroom presenter now uses white/soft-neutral top and materials
  surfaces rather than navy blocks, emphasizing the actual content.
- Fixed a live autosave feedback loop: the empty annotation value is now a
  stable shared constant, so elapsed timer renders do not retrigger a
  stage save while idle. The Save status waits 750 ms before showing
  'Saving' for slow requests; genuine errors remain visible.
- Keep a regression check for stable annotation dependencies and delayed
  save status updates.

### Additional manual checks before merge

1. Open an in-person session, leave the pen untouched for 20–30 seconds,
   and watch the save badge. It should **stay Saved** rather than blinking
   to Saving every second. If needed, verify that Django does not receive
   an idle PATCH to the teaching stage every second.
2. Draw, navigate to the next slide, and wait for save. Reload to verify
   the strokes and current stage still recover. A broken connection should
   still show a save issue, not an incorrect Saved badge.
3. Compare Class Overview and the live desk on a laptop. Look for
   comfortable spacing, visible classroom resources, and a Past lessons
   section reachable without a long scroll. No large dark navy card should
   dominate the overview.
4. Try a portrait screenshot/image: choose **Read full image** to inspect
   fine print, then return to annotation canvas. Full-image fit and reading
   mode remain separate by design.

## Handwriting and preflight refinement (teacher feedback, October 18)

### Natural handwriting
- Live annotation previews collect pointer samples using
  `PointerEvent.getCoalescedEvents()` where supported. A single SVG draft
  updates on animation frames **inside the annotation layer** instead of
  synchronously updating the entire teaching desk for every pointer event.
- On pen lift (or pointer cancellation), the complete ordered raw sample
  list is committed to the existing lesson annotation state and autosave
  pipeline. Page/stage history, resource IDs and persistence schema remain
  unchanged.
- Both the live stage and Class Memory viewer render smooth quadratic
  curves from the same stored raw points. Existing saved strokes remain
  compatible; their raw coordinates are never rewritten.
- A single tap produces a visible dot; two points retain a straight
  segment; rapid curved writing is rendered as a continuous smooth path.
- This is a first pass at stylus-quality inking: pressure variation and
  device-level latency still need hands-on stylus testing.

### Preflight
- Removed the large explanatory “in-person classroom” and duplicate
  memory-description cards. The first visible panel is **Teaching
  materials**, next to a single readiness and **Start teaching** action.
- Past lessons remain one click away.
- An explicitly empty selection stays whiteboard-only even after the
  server resource list hydrates.

### Must-test interactions before merge
1. On the teaching desk choose Pen and write a sentence slowly, then
   quickly with loops and cursive letters. Check corners are natural,
   pointer movement stays aligned, and strokes are not replaced with
   long straight chords.
2. Compare mouse and stylus/touch if available, using the same pen size.
   On touch, ensure drawing does not scroll the page.
3. Lift the pen after a single tap: confirm a dot is visible. Repeat
   with highlighter and eraser.
4. Draw on a PDF/PPTX and a whiteboard. End the lesson, then open Class
   Memory; curves and strokes must match the live desk.
5. Test browser refresh after completing strokes and confirm annotations
   recover unchanged. Try temporarily stopping Django and restarting to
   verify the save issue remains visible until the write succeeds.
6. On preflight, select several resources and launch. Repeat with none
   selected; it must open whiteboard-only and **stay** whiteboard-only
   after resource hydration.
7. At a laptop resolution, confirm the file list and Start button are
   visible without scrolling through explanatory cards.
