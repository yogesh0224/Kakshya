# Full-stage in-person whiteboard and per-sheet backgrounds (V1)

## Purpose

WhiteboardStage was constrained by `max-w-[900px]`, `aspect-[16/9]`,
and a focus-specific `150dvh` width. In tall or wide classroom
workspaces it left large gutters or appeared cut off. Unlike PDF slides,
a whiteboard should fill the full available stage with the existing
1000×1000 normalized annotation coordinate system.

## Behavior

- Board mode now stretches to the entire available teaching stage, with
  no fixed page width, aspect ratio, margins or paper shadow. Focus mode
  provides the same full-bleed writing surface while still retaining
  Exit Focus and teaching controls. PDFs/PPTX keep their existing fitting.
- The toolbar gains a **Background** select for every whiteboard sheet:
  Light grid, Plain white, Ruled, Dotted, Cream, Dark board, Green chalkboard.
- White chalk is available in the pen palette for dark surfaces. Previously
  written strokes retain their original colors and normalized coordinates.
- Backgrounds are **per sheet**, not a global classroom preference.
  Each sheet's style is persisted by Django via a teacher-only,
  version-checked PATCH and survives refresh.
- `WhiteboardSheet.background_style` defaults to `grid` on existing
  sheets. Migration `0004_whiteboard_background` adds the data columns.
- Completed Class Memory includes each sheet's background and the memory
  viewer renders it consistently, including student-safe memories.
- A stale tab receives HTTP 409 and the selector rolls back with a visible
  save warning instead of overwriting the newer background.

## Local acceptance

1. In the project backend directory run `py manage.py migrate` before
   starting Django, then verify `py manage.py showmigrations teaching`
   shows `[X] 0004_whiteboard_background`.
2. Start an in-person whiteboard-only class. Verify the drawing surface
   reaches the edges of the available stage (no centered 16:9 page).
3. Write across left/right edges and top/bottom on laptop and projector;
   refresh and verify strokes remain aligned. Switch Focus on and off
   and verify the board continues filling the available area.
4. Change the first sheet to Green chalkboard, use the White chalk pen,
   and draw. Add another sheet and set it to Ruled paper. Navigate
   between sheets and verify each background is independent.
5. Refresh during the class; backgrounds and strokes must both survive.
6. End the class. Open Class Memory showcase and timeline views;
   verify both board backgrounds are faithfully rendered.
7. In two teacher tabs, attempt conflicting background changes to the
   same sheet. The stale change should fail without replacing the first.
8. Confirm PDF/PPTX layout and handwriting remain unchanged.

## Boundaries

Only in-person classroom board UI is enhanced; no online/hybrid features.
The board is viewport-sized, rather than a fixed printable page. Changing
the viewport aspect ratio reflows the normalized strokes accordingly.
True infinite-canvas pan/zoom is not included.
