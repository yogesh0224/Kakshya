# In-Person Classroom: refresh and consecutive-lesson reliability

This recovery draft is stacked on PR #71 (keyboard shortcuts), #70
(teaching UI), and #69 (in-person MVP gate).

## Data recovery contract

- When the teacher closes, reloads or backgrounds a browser page, Kakshya
  synchronously snapshots current classroom state to local storage instead of
  waiting for normal debounced writes.
- On returning, the Django *active* session ID is authoritative. A browser
  checkpoint is replayed only for that same ID and only if saved recently
  (within 12 hours).
- Restored unsent annotations are reconciled to Django **before enabling**
  ordinary autosave. If fetching boards, annotations, or teaching moments fails,
  recovery remains incomplete and autosave must not overwrite existing work.
- Normal draft snapshots now always include zoom/pan state, not just the
  snapshot saved after changing a slide.
- New Django sessions start with fresh resource positions and annotations.
  Old Class Memory records and finished sessions remain separate.

## Browser acceptance test

1. In the local In classroom mode, start a PPTX lesson. Advance to slide 4,
   make one pen mark, and switch to a whiteboard to draw a mark.
2. Press **F5 immediately**, without ending the lesson. Confirm the existing
   session ID, slide selection, whiteboard mark, annotation, and elapsed timer
   are restored. Reload once again to confirm state is not duplicated.
3. Return to PPTX slide 4 and check its original annotation; use undo/redo.
4. End the lesson. Reopen Class Memory and refresh the memory page, verifying
   presentation position, marks, and whiteboard are still present.
5. Start a **second** lesson in the same class. Verify its initial stage
   contains no marks from lesson one. End it with a different annotation.
6. Reopen both Class Memory records and verify that each lesson shows only
   its own annotations.
7. Test a temporarily unavailable Django backend while refreshing. Kakshya
   should show a save/recovery problem and must not wipe persisted marks by
   assuming the empty response is a successfully loaded lesson.
8. Retry with backend available; verify the previously saved work recovers.
9. Verify keyboard shortcuts, image reading, PPTX, annotation tools, and
   mobile layout still operate as before.

No migration, LiveKit change or automatic merge. Local manual success is
required in addition to frontend and backend tests.
