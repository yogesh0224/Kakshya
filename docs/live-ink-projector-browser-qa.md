# Real teaching ink and projector persistence acceptance (#74, #80, #82)

## Automated (Django/PostgreSQL + Chromium)
A teacher and two independent learner/nonmember browser contexts run the following in a real in-person teaching session, rather than mocking the annotation layer:

1. Create a genuine teacher-owned class, enroll a learner, begin a classroom session and create a whiteboard and teaching moment.
2. Open the teacher's live teaching canvas, choose **Pen**, and draw an actual mouse pointer path across the SVG. Confirm the rendered stroke and its stored Django points.
3. Undo and redo through the visible toolbar. Confirm both the canvas and persisted server annotations match, including the restored original points.
4. Enter presentation focus. Verify keyboard focus moves to **Exit**, previous marks remain visible, and new handwriting entered at presentation size persists to the same whiteboard.
5. Exit via Escape, verify keyboard focus restoration and that the two strokes are unchanged.
6. End the session. Verify the immutable Class Memory's saved annotation document exactly matches the two strokes. Nonmembers cannot access the memory; an authorized learner can open it on a 390px viewport.
7. Retain screenshot artifacts of both projected teaching and mobile learner replay.

Existing browser tests also cover saved lesson chronology, account isolation, admin permissions, slow-network polling, Class Memory navigation and resource reuse.

## What still needs physical teacher acceptance
An actual Windows active-pen device, palm rejection, multi-monitor/extended projector output, PDF/PPTX/image overlays at 100% and 200% zoom, and a 45-minute lesson with real network interruptions are not simulated by Chromium mouse movement. Verify those before closing Vision #74, #80 or #82. A passing browser test is necessary but not sufficient for full hardware validation.
