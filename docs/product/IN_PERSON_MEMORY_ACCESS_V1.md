# In-person Class Memory access contract — M1

This slice changes only **in-person teaching access and history**. It does not
implement, enable, or depend on Online/Hybrid sessions.

## Teacher-authoritative memory

Ending a lesson commits all teaching moments, annotation documents, and
whiteboards, including teacher-private resources, to the canonical Django
Class Memory snapshot. Previously committed snapshots that omitted private
moments cannot retroactively recover those moments.

## Student projection

A student with active membership receives a server-filtered view of active
stage state, teaching moments, annotations, and Class Memory.

- **Teacher-private** resources are never student-readable through these APIs.
- **Present-only** resources are accessible only while actively presented;
  they do not become a part of student-accessible saved Class Memory.
- **Class-visible** resources can be shown to students in active and saved
  lessons until the teacher changes their visibility.
- Whiteboards are class-visible under the current product rules. A future
  teacher-private whiteboard requires a separate explicit visibility feature.

If a completed lesson contains no student-visible teaching moments, students
will not see it in the list and the direct detail returns HTTP 404. Teachers
see their full recorded version.

## Revocation and limitations

Switching a resource from class-visible to teacher-private revokes its file
and preview APIs and removes it from *subsequent server responses* for student
Class Memory. Historic memories remain intact for the teacher.

This does not erase bytes already downloaded or cached on student devices.
Client caches should be invalidated on reload and on membership/visibility
changes as a separate frontend follow-up. Production deployments must also
enforce no-store behavior for sensitive responses and secure media storage.

## Acceptance on local devices

1. Teacher starts an in-person class with a class-visible PDF, a private
   answer sheet, and a shared whiteboard.
2. While the teacher presents the private PDF, student state, moments and
   annotation APIs must not expose that PDF or its strokes.
3. End the class: teacher's Class Memory retains all three; student sees only
   the class-visible PDF and the whiteboard moments.
4. Change the formerly visible PDF to teacher-private. Refresh the student's
   notebook. The PDF, memory moment, preview and file endpoint become
   inaccessible; teacher retains them.
5. Teach using a present-only PDF. Student can access it while it is on the
   active stage, never afterward as a saved class resource.
6. Test on PostgreSQL and SQLite plus a real browser. In-person resource
   navigation, drawing and end-class recovery must remain functional.

No database migration is required in this slice. Follow up with real-browser
E2E tests, reliable retry/recovery, and client cache invalidation.
