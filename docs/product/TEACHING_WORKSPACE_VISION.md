# Kakshya — Teaching Workspace Product Vision

> **Kakshya is the teaching workspace that remembers every class.**

Kakshya's product is **the in-person act of teaching**, not the administration
of an institution. We want teachers to prepare, teach, capture, continue and
reuse lessons in one connected workflow.

## What Kakshya is not

- Not a school ERP: fees, payroll, attendance administration and accounting
  are outside the core product.
- Not a generic LMS: assignments, grading dashboards and course management
  are not the roadmap's organizing principles.
- Not a video conferencing service: Online/Hybrid teaching remains deferred.
- Not full offline software today: Django-backed state still needs a server.
- Not a claim that Class Memory measures students' understanding. It captures
  **what was taught**.

## Our three development directions

### 1. Exceptional in-person teaching canvas — [Issue #74](https://github.com/yogesh0224/Kakshya/issues/74)

A calm, reliable, fast teaching desk for PDF, PPTX, images, whiteboards and
handwriting. Prioritize uninterrupted explanation, projector-friendly display,
zoom/pan, annotation quality and resilience. No video/audio dependency.

### 2. Living, navigable Class Memory — [Issue #75](https://github.com/yogesh0224/Kakshya/issues/75)

A readable record of the **actual sequence of teaching**, including the
resource page, drawing and whiteboard moments, without rewriting source
documents or fabricating explanations. Preserve student access boundaries
and maintain fidelity across refresh and later visits.

### 3. Reusable lessons — [Issue #76](https://github.com/yogesh0224/Kakshya/issues/76)

Prepare once, teach multiple times. Teachers should be able to open an
earlier Class Memory and launch a fresh classroom preflight with the still
available materials already selected. Distinct lessons must have distinct
annotations, timer, teaching traces and memory records.

## Delivery sequence

1. **First slice (draft):** "Teach again with these materials" from the
   teacher's Class Memory, using existing class resource IDs and a new
   preflight. No copied strokes or new database tables. This ties visions
   2 and 3 together without destabilizing vision 1.
2. Next, enhance teaching canvas transitions and teacher-only projection
   workspace, with real device testing.
3. Next, validate whether teachers can quickly find prior teaching moments and refine opt-in starting positions. Do not add bookmark/search UI to V1 without clear teacher evidence.
4. Later, reusable lesson outlines across batches, with clear ownership
   permissions and privacy boundaries.

Teacher bookmarks/search are explicitly deferred (draft PR #93 was closed unmerged). Prioritize reliable teaching, accurate memories, useful lesson reuse, and repeat teacher adoption.

Ship in reviewable draft PRs; require frontend/backend CI and actual teacher
browser smoke tests before merging. Keep the in-progress materials management
[PR #73](https://github.com/yogesh0224/Kakshya/pull/73) isolated until tested.

## First slice: manual acceptance

1. Teach a lesson with several different resources and whiteboard marks.
   End the session and open its Class Memory as a teacher.
2. Click **Teach again with these materials**.
3. The preflight should select *only* the saved resource IDs that still
   belong to the same class, in first-use order. Teacher can change the
   selected materials before starting.
4. Start teaching; the new session starts fresh with no previous marks,
   whiteboard strokes or old timer. Teach again and create a new Class Memory.
5. Confirm the two memories remain independent, including their writing.
6. Remove or unshare a formerly used resource; verify it is not reselected
   and the preflight explains how many resources are missing.
7. If all former resources are removed, it must remain possible to start
   a new **whiteboard-only** class, not silently select every other resource.
8. Students should **never** see the teacher's reuse button.
9. Reload during the new session to ensure normal recovery still works.

Do not merge on CI alone; verify in the local browser.
