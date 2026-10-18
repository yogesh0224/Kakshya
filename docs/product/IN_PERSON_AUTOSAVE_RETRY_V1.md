# M6 — In-person save feedback and safe retry (V1)

## Problem

During a live class, stage and handwriting autosave on separate timers.
The stage often completes first, while the ink request is still pending.
The header could say **Saved** before the teacher's latest writing was
acknowledged. A temporary network outage could also leave the UI on
**Memory save issue** with no retry action other than refreshing.

Repeated autosave of unchanged strokes also consumed annotation revisions
and increased the chance of unnecessary conflicts between tabs.

## Updated behavior

- The client remembers the last server-acknowledged strokes per PDF page /
  whiteboard. An identical document is a local no-op; it sends no PUT and
  consumes no new annotation revision.
- After the stage request finishes, the UI only reports **Saved** when
  there are no outstanding local strokes and the latest stage revision
  completed. Otherwise it continues to show **Saving…**.
- A non-conflict **Save issue** now shows an inline **Retry saves**
  action in the teaching desk, including Focus mode and narrow windows.
- Retry drains the existing serialized write queue, resends teaching moments
  idempotently by `client_key`, saves current annotation targets with their
  expected revisions, and then saves the current stage. Only a successful
  run with no newer edits reports **Saved**.
- Retry cannot run while the session is hydrating, while another retry or
  End Class is in progress, or after a revision conflict. A conflicted
  tab keeps its recovery copy rather than writing over another tab.
- End Class refuses to start while a manual save retry is in progress.
- This is an in-person frontend reliability improvement; no migration
  or Online/Hybrid changes.

## Manual QA

1. Start a server-backed in-person class, draw on a whiteboard and leave
   the classroom open. Watch the header remain **Saving…** until the ink
   save completes. Continue normally; the status should become **Saved**.
2. Draw and pause without changes. Identical annotation documents should
   not keep generating extra PUT requests or increment revision counters.
   Confirm the browser network panel if convenient.
3. While teaching, stop Django, make another mark and wait for the
   **Memory save issue** banner. Restart Django, then select **Retry saves**.
   The banner should disappear and saving return to **Saved**.
4. End and reopen Class Memory. All marks from the retry should survive.
5. Open the same class in two tabs, create a *real* conflicting ink change.
   The losing tab must show conflict/recovery UI, not an unsafe Retry saves.
6. Retry while making another pen stroke. New edits should remain pending
   until their own saves finish; the UI must not claim them saved early.
7. Verify keyboard, full-stage whiteboard, PDF/PPTX and Focus mode still
   work as before.

## Limits

This does not enable offline teaching or automatic merging of two tabs'
competing edits. If a server write succeeded but its acknowledgement was
lost, a stale-revision response can still require the existing conflict
recovery process. Do not clear browser storage while recovering unsaved ink.
