# M3 — In-person classroom stage-save concurrency (V1)

Kakshya's teaching stage previously incremented a Django revision on every
PATCH but did not ask the client to provide the revision it had read. Two
teacher tabs could therefore overwrite each other's page, resource, board,
viewport and stage annotation state without an error.

## Updated contract

PATCH `/api/teaching-sessions/{session_id}/state/` now requires:

```json
{
  "expected_revision": 0,
  "current_stage": {
    "mode": "resource",
    "resource": {"id": "<resource-uuid>"},
    "page": 2
  }
}
```

- Missing, string, negative, fractional, or boolean revisions return HTTP 400.
- Revision matches: the server updates the stage and increments the revision
  in the same locked database transaction.
- Stale revision: HTTP 409 with `code: "stale_stage_revision"` and
  `current_revision`. No stage mutation occurs.
- Ended lesson: HTTP 409, distinct from a concurrent-edit conflict.

The React teaching desk initializes its stage revision from Django only
after loading the active session, and uses its existing serialized write
queue to advance the revision after each confirmed save. A conflict blocks
subsequent stage PATCH requests **and ending the class from the stale tab**.
The error remains visible; automatic last-write-wins retries are forbidden.

## Important limitation

**This is stage-save protection, not full cross-tab annotation merging.**
Whiteboard and resource annotation documents use their own PUT endpoints,
which are not yet versioned. A stale client may have unsaved handwriting.
Do not refresh the losing tab and assume it will automatically merge those
marks; inspect the active tab first. The next M3 slice should make
annotation writes versioned, preserve a recoverable local conflict draft, and
provide a safe explicit resume workflow.

## Local acceptance

1. Teach and navigate slides normally in one browser tab. Verify that
   Saved and Class Memory continue working.
2. Open the **same** in-person lesson in a second teacher tab.
3. Change pages in tab A and allow it to save; then navigate in tab B.
   Tab B must display a conspicuous conflict/save issue and stop saving
   its stage, rather than silently overwrite A's current stage.
4. Attempt End class in tab B. It must refuse to finalize the lesson.
5. Return to tab A; verify its page is intact and it can finish the lesson.
6. Repeat normal refresh/recovery of a single-tab lesson, where there is
   no conflicting writer.

The change intentionally leaves Online/Hybrid modes alone.
