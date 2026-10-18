# M4 — Per-visit Class Memory snapshots (V1)

## Problem

A lesson trace records each whiteboard and document visit, but earlier
Class Memory readers populated **every visit to the same surface** from
the final saved annotation document. The first visit could therefore
show writing only added during a later revisit, and the frontend showed
a misleading `atSeconds: 0` on all server moments.

## New in-person capture contract

- `TeachingMoment.strokes_snapshot` is nullable JSON:
  - `null` indicates a legacy moment not captured under this contract.
  - `[]` means the surface was captured while blank.
  - A nonempty array stores the actual strokes from that visit.
- On first visiting a surface, Django initializes the moment from its
  then-current saved annotation document.
- As the teacher draws, **successful annotation PUTs** update the latest
  teaching moment only when its target matches the changed surface.
  Earlier visits stay frozen once the teacher switches away.
- Whiteboard visit snapshots also store the board background at that
  time. Later background changes do not rewrite earlier visits.
- The completed Class Memory snapshot retains these fields on each trace
  entry, as well as the original created timestamp.
- React uses the captured strokes and visit background in showcase,
  timeline and lesson artifacts, and calculates each moment's elapsed
  time from the server session start. A blank captured moment does not
  fall back to final page annotations.
- **Legacy lessons remain readable**: when a moment has no capture,
  the viewer uses the final annotation document but explicitly labels
  it as older/final-state writing. Old data cannot be retroactively
  reconstructed at higher fidelity.

## Validation

1. Run `py manage.py migrate` in `backend` before starting Django.
   Migration `0005_teaching_moment_snapshots` is additive.
2. Start an in-person lesson. On Board 1 draw a large **A**.
3. Move to a PDF page, annotate it, then return to Board 1 and draw **B**.
4. End the lesson. In Class Memory, the **first** Board 1 moment should
   show A without B; the **second** should show A and B.
5. Repeat with a resource page: revisit the same page and add more ink.
   Confirm the first visit does not gain later strokes.
6. Change Board 1 from light to dark between visits and confirm each
   moment retains its own background.
7. Check the elapsed-time labels and view both Showcase and Timeline.
8. Open an older pre-migration lesson. It should remain readable and
   explicitly indicate that its displayed annotations are final-state.
9. Verify permissions: students must not receive private resource
   moments or associated annotations.

## Boundaries

This is a **per-visit saved-state capture**, not a video or animated
stroke-by-stroke replay. A write that has not yet reached Django before
a page transition may not be included in that moment. The current
debounced annotation write path still needs dedicated real-browser
navigation testing under slow or unreliable network conditions.

No Online/Hybrid, AI, LMS or ERP changes.
