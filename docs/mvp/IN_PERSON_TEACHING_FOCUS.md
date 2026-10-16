# In-person teaching desk: focused presentation acceptance

This draft UI iteration is stacked on PR #69, which gates new sessions to
in-person teaching. It responds to screenshots of a portrait image appearing
tiny inside Kakshya's standard 16:9 annotated presentation stage.

## Teaching-stage changes

- **Materials** in the desktop header opens a 232px resource and whiteboard
  sidebar. It starts collapsed for in-person lessons so the stage is larger.
- **Present** and **Board** are labeled switches in the desktop header rather
  than an overlapping floating dock. The original dock remains available below
  the desktop breakpoint.
- The no-subject placeholder and irrelevant in-person **0 following** badge
  do not clutter the header. **Saving…** and **Saved** remain honest status
  labels from the existing persistence state.
- For a **server-backed image**, **Read full image** changes to a scrollable,
  width-first image view. The original fixed 16:9 canvas is still the
  authoritative annotation surface and is restored by
  **Back to annotation canvas**. Reading view deliberately does not permit
  annotation: it must not change annotation coordinates or memory recording.
- Ctrl+mouse-wheel zoom now clamps its zoom value safely.

## Manual acceptance

1. Load an in-person class with the narrow, portrait image used in the report.
   Confirm **Read full image** shows a legible image in a vertically scrollable
   reading view without clipping top or bottom.
2. Return to the original annotation canvas, add and erase marks, toggle the
   reading view twice, and verify existing marks are unchanged.
3. Show and hide Materials; select a different resource; switch between Present
   and Board. Confirm resources and whiteboards remain reachable.
4. At a narrow viewport, verify the mobile floating Present/Board dock is
   available and no controls obscure the slide.
5. End teaching; reopen Class Memory; verify the original annotations and
   slides/whiteboard are preserved. Confirm the class timer remains visible.
6. Confirm the app's frontend test/build pipeline passes.
7. Confirm PDF/PPTX handling is unaffected; those resources remain on the
   original fixed-aspect annotated presentation canvas.

## Header flicker regression

The desktop Materials / Present / Board controls are memoized with stable
callbacks. They no longer animate background colors on render. The adjacent
Saved / Saving badge reserves a fixed width, so autosave label changes do not
shift the group. This is a defensive flicker fix; verify it in Firefox while
the elapsed timer advances and while Class Memory autosaves. The still
screenshot alone cannot prove that flicker is gone.

No server migration or change to the recording model. A successful screenshot
of the new layout is **not** itself proof of the Class Memory regression check.
