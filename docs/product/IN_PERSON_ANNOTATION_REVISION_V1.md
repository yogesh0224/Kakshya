# M3 — Annotation write integrity and safe recovery (V1)

**Scope: in-person teaching only.** No Online/Hybrid work.

The earlier M3 change versioned *stage* updates. The annotation PUT
endpoint still used last-writer-wins replacement, allowing a stale browser
tab to erase a newer page or whiteboard drawing. This slice introduces a
**per-target annotation revision**.

## Server contract

`PUT /api/teaching-sessions/{session}/annotations/` now requires:

```json
{
  "target_kind": "resource",
  "resource_id": "<uuid>",
  "resource_position": 3,
  "strokes": [],
  "expected_revision": 0
}
```

Each resource page / whiteboard document starts at revision **0** when
absent. A successful PUT creates or updates it, then advances the
revision by one. The API returns the document with its `revision`.

- HTTP 400: missing, invalid or negative expected revision.
- HTTP 409: `code: "stale_annotation_revision"` with
  `current_revision`. No strokes are replaced.
- Django transaction locks the session row while reading the current
  revision and replacing strokes. Multiple tabs cannot win the same
  version comparison.

A Django migration adds the revision field to existing annotation
documents, initially at revision 0. Existing strokes are preserved.

## Browser behavior

The teaching desk hydrates server revision numbers for each resource
page/whiteboard and advances them only after successful API responses,
using the existing serialized write queue. A conflicting ink write
pauses future annotation and stage writes and blocks ending the lesson
from the stale tab. A conspicuous warning keeps the user aware.

The browser checkpoint also records its last acknowledged annotation
revisions. On refresh, the app refuses to replay a checkpoint if
Django's document revision has changed since it was recorded.
Unversioned legacy checkpoints may replay if Django holds no document
or its strokes match exactly; otherwise, recovery stops rather than
guessing and overwriting newer server data.

## What this does NOT promise

- No automatic merging of two tabs' incompatible ink edits.
- It does not transform in-person teaching into an offline-capable
  application. The server is still required for normal operation.
- Conflict drafts are retained locally in the originating browser.
  They are **not yet exposed as a dedicated export/side-by-side
  recovery tool**. Do not clear browser storage or refresh a losing tab
  before reviewing its unsaved marks.
- A completed teaching moment still replays the final page annotation
  state, not a time-accurate event-by-event capture.

## Local acceptance checklist

1. Start an in-person lesson; draw on two pages and a whiteboard.
   End the lesson and verify that Class Memory reopens correctly.
2. Open the same active lesson in two teacher tabs.
3. Write on **the same whiteboard** in Tab A, allow saving, then
   write on that board in Tab B. Tab B should show a save conflict;
   Tab A's strokes must remain intact after reload.
4. Repeat on the **same PDF page**. A stale tab must not overwrite
   marks already saved by another.
5. Verify that a conflicting tab cannot end the class.
6. For an ordinary single-tab session, draw a stroke, immediately
   refresh the page and verify correct checkpoint recovery.
7. With Django temporarily unavailable, draw and refresh only after
   Django recovers. Check that pending strokes are restored without
   deleting previously saved strokes.
8. Run Django tests and frontend checks. Verify database migrations
   on a local backup before testing against important data.
