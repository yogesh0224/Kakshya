# Projector / Presentation Focus Mode — V1

This is the **next Vision 1 milestone after navigation PR #81**. The
purpose is a calm, expanded teaching stage for physical classroom screens.

## First slice

- **Focus** appears in the ordinary in-person classroom top bar.
- Entering focus hides the standard classroom header, materials rail and
  mobile communication dock. An enlarged slide / PDF / image / whiteboard
  takes center stage, without changing stored material or ink coordinates.
- A slim focus bar provides materials/whiteboard switching, keyboard help,
  save error visibility and **Exit focus (Esc)**.
- Existing annotation toolbar, page/sheet controls, drawing, zoom, pan,
  undo/redo, Class Memory and autosave stay in place.
- Browsers that support and allow the Fullscreen API can fullscreen the
  **existing teaching desk** on a teacher click. If fullscreen is unavailable
  or denied, the in-app focus layout works without it.
- Pressing Escape or the Exit button restores the normal teaching layout.
  Exiting browser fullscreen with Escape also synchronizes React focus state.
- The initial version works on **one screen**. It is not an extended-display
  presenter view and does not route private teacher controls separately
  to a second monitor.

## Manual acceptance on Windows + SQLite

1. Start a teaching session containing PDF, PPTX and an image. Enter **Focus**
   on the laptop, and if available again with a projector connected.
2. Confirm standard header/sidebar are hidden, teaching content enlarges,
   page/sheet navigation and pen/highlighter/eraser still work, and no
   administrative screens are exposed.
3. Switch from materials to a whiteboard in the focus bar, draw a sentence,
   and return to materials. Confirm it does not reset prior writing.
4. Navigate a multi-page PDF/PPTX, use **F** / **Shift+F**, draw on two
   distinct pages, pan, undo/redo, and check all marks remain correctly placed.
5. Exit focus using the on-screen button and then re-enter. Test browser
   Escape while fullscreen; ensure the normal classroom returns.
6. If browser fullscreen is refused, check the in-app focus layout and
   Escape/Exit fallback. Verify no stuck fullscreen state.
7. Temporarily disconnect Django (SQLite server) while focused and check
   that **Save issue** is still visible. Restore the service and check that
   recovery works before ending class.
8. End the lesson normally (after exiting focus), then open Class Memory.
   Check the exact teaching order, annotations and whiteboard moments.
9. Test a smaller laptop/window width to ensure the Exit button remains
   available. Use the keyboard and a stylus/touch device if possible.

## Next design decision

After user testing: explore a **separate projector output** with teacher-only
controls staying on the laptop. That requires multi-display/browser
permission and stylus-coordinate design; do not imply this first version
already provides it.

No Django/schema changes. No LMS/ERP or LiveKit scope. Related:
[Vision #74](https://github.com/yogesh0224/Kakshya/issues/74),
[Projector milestone #82](https://github.com/yogesh0224/Kakshya/issues/82).
