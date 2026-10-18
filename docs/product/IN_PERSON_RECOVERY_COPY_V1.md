# In-person Teaching Recovery Copy — V1 (M3)

## Why

Stage and annotation revisions now reject stale edits. That prevents a
second browser tab from overwriting newer Django teaching work, but a losing
tab may contain handwriting that did not reach the server.

The ordinary `getClassMemoryDraft(classId)` checkpoint is shared by tabs
through browser localStorage. **That shared draft is not safe as the only
recovery store for a conflict.** It can be replaced by another tab.

## Behavior

If a stage or annotation save returns a concurrency conflict, the losing tab:

1. Stops unsafe server writes and refuses to finalize Class Memory.
2. Archives its current teaching draft in a **separate per-tab localStorage
   entry**, bound to the teacher's user ID, class ID and session ID.
3. Shows **Unsaved lesson copy** with a per-page/whiteboard stroke summary and
   a **Download recovery copy** action.
4. Archives subsequent in-tab changes separately instead of overwriting the
   shared class page-exit checkpoint.
5. Preserves a failed checkpoint when automatic recovery detects server
   revisions it cannot safely replay. A normal refresh may reveal the
   existing emergency copy again while the same lesson is open.

Each tab's archive is stored under a separate key, so a losing tab cannot
replace another tab's emergency copy. Archives remain in that browser until
site storage is cleared (there is no automatic expiry/cleanup in V1).

## Download format

The downloaded JSON contains the teaching draft, resource references,
whiteboard identifiers, annotation strokes and last acknowledged
annotation revisions. It can include **teacher-private content** and must
be handled as a sensitive local file.

**It does NOT automatically merge or import into Kakshya.** This is an
emergency preservation artifact for manual inspection and future tooling.

Browser storage can be full, cleared, disabled, or inaccessible. If storage
fails while the tab remains open, the interface warns that the copy is only
available in memory and offers the download action. A successful click
starts a browser download, subject to browser permissions.

## Classroom acceptance

1. Start an in-person class and draw distinctive notes on a whiteboard.
2. Open the same lesson in a second tab.
3. Save changes in A. Make conflicting changes in B. Verify B displays a
   save warning, marked surfaces and **Download recovery copy**.
4. Download the JSON from B. Check it includes B's local annotations and
   revision baselines; it must not be mistaken for the authoritative lesson.
5. Continue on A and end normally. A's strokes must remain intact in Class
   Memory; B's emergency JSON must not overwrite them.
6. Repeat with a PDF page and verify page names/numbers in the B summary.
7. Refresh B while the server lesson is still active. Verify the saved
   emergency copy can be downloaded again without automatic merging.
8. Verify M3's ordinary single-tab, refresh, restore and end-class flow
   continues working.
9. Avoid sharing downloaded JSON publicly because it may include private
   teaching material.

## Known limitation and next gate

This is a *safe export*, not a full in-app review/merge interface. A future
iteration should provide a protected diff/reapply workflow with explicit
teacher control and real-browser automated tests.

Online/Hybrid, payments, AI, LMS and ERP remain outside scope.
