# Vision 1 — In-person teaching canvas navigation V1

Kakshya is a teaching workspace, not an ERP, LMS or video platform.
This increment prioritizes fast, safe navigation of real teaching material
**before** building Projector / Presentation Focus Mode.

## What this draft changes

- A mouse/touch **Hand (pan)** drag is now previewed locally at animation-frame
  speed. The completed viewport is committed only on pointer release, rather
  than updating the React classroom and its autosave dependencies on every
  pointer move. Pointer cancellation commits the last observed position.
  A click without movement produces no viewport commit.
- Documents expose **Fit page** and **Fit width** directly on the canvas; **Fit width** is also in the main teaching toolbar (keyboard **Shift+F**), while **F** resets the page.
  Fit page resets zoom and pan; Fit width expands narrow PDFs/images up to
  the existing 250% zoom limit, resetting pan to center. Teachers use the
  Hand tool to navigate around the enlarged document.
- Document aspect ratio is scoped to the resource and page. Switching from
  portrait material to PPTX, or between differently sized PDF pages,
  will not reuse a stale ratio for fit-width calculations.
- Viewport state is unchanged: `{zoom, panX, panY}`; saved annotation
  samples, lesson snapshots and Class Memory are not modified. No backend
  migration or new endpoint.

## Browser acceptance — Django + local SQLite

1. Open a class with a **portrait PDF**, an image and a PPTX.
2. On the portrait PDF, click **Fit width**. The document should enlarge.
   Choose the Hand tool (keyboard **2**) and drag to inspect the top/bottom.
3. Click **Fit page** to reset. Verify the whole page reappears and pan returns
   to center. Check toolbar **Width** and **Shift+F** both enlarge it; existing
   zoom buttons and **F** must still reset it.
4. Switch to the PPTX and choose Fit width. Slides should not inherit the
   PDF's portrait dimensions or unexpectedly zoom past the stage width.
5. Annotate a zoomed document, switch pages, return, refresh the browser and
   reopen Class Memory: ink must remain on its original saved page/position.
6. Drag a page repeatedly; verify the **Saving** indicator is not constantly
   retriggered during dragging. It may save once when the drag ends.
7. Try clicking in Pan mode without dragging; it must not trigger an update.
8. Verify one-handed pan operation using mouse and touch if available.
9. Test a PDF whose pages have different sizes; Fit width should follow
   the currently loaded page. Projector mode is **not** part of this PR.

## Next milestone, after teacher acceptance

**Projector / Presentation Focus Mode**: separate teacher-only controls and
uncluttered classroom display. Do not mix it into this navigation PR.

Related vision roadmap: [#74](https://github.com/yogesh0224/Kakshya/issues/74).
