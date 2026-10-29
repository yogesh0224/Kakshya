# M5 — Reuse a saved lesson's materials in another in-person batch (V1)

## Goal

Teachers running two batches of the same subject should not have to re-upload
the same files and rebuild their teaching-material selection. The original
Class Memory, student context, handwriting, whiteboards and timestamps must
stay exclusively with the source class.

## Workflow

1. Open the **teacher** view of a saved Class Memory containing at least
   one resource moment.
2. Click **Reuse in another class**.
3. Choose another **active class where you are a teacher**.
4. By default, imported materials are **teacher-private** in the new
   class. To explicitly share them with students, check the visibility
   option before copying.
5. Click **Copy materials and prepare class**.
6. Kakshya creates new *resource records* for those materials in the
   destination class (existing matching records are reused), then
   opens the destination's **Prepare lesson** screen with those resource
   IDs selected.
7. The teacher can check/uncheck any material before starting the new
   in-person teaching session, which begins with clean whiteboards and
   annotations.

## Security and repeatability

- Both source and destination require **active teacher membership**.
- The teacher must have teaching entitlement and the destination must
  be active.
- Material IDs are derived from the saved server Class Memory trace,
  not trusted from arbitrary browser-selected source IDs.
- Only the teacher's **own** uploaded file assets or their own link
  resources can be copied. Referenced materials uploaded by other
  teachers, revoked files and unavailable resources are skipped.
- One file asset is **referenced** in multiple classes; it is not
  duplicated on disk. File downloads remain behind per-class access
  control checks.
- Previously existing destination assets and identical links are reused
  without changing names or their visibility. Repeating the action
  doesn't create duplicate files or links.
- Only resource metadata/asset references are copied. No teaching
  moments, Class Memory snapshots, annotation documents or board
  sheets cross the class boundary.
- All destination writes run under a transaction and row lock.
- The response reports how many items were created, reused or skipped.
  An all-skipped result won't navigate into an empty prepared lesson.
- **Teacher-private materials are not student-readable**: to include
  copied materials in students' Class Memory, the teacher must explicitly
  make them class-visible in class resources before teaching.

## Manual acceptance

1. Make two active in-person classes owned by the same teacher.
2. In Class A, upload a PDF or PPTX to My Library, attach it to Class A,
   teach using it and one external reference link, then end the lesson.
3. Open the saved lesson and click **Reuse in another class**.
4. Choose Class B with the student-sharing checkbox **off**. Verify
   Class B's preparation screen opens with copied PDF/link selected.
5. Verify a Class B student cannot see the teacher-private copied
   resources. In Class B Resources, deliberately change the access
   to class-visible if you want the resources included in students'
   saved memories.
6. Start and end a new Class B lesson. Its Class Memory must have only
   Class B's own writing and snapshots; Class A is unchanged.
7. Repeat reuse from Class A to B: no duplicate resources should appear.
8. Repeat with sharing **on** for newly copied resources to another class
   and confirm students can read only those shared materials.
9. Verify copying is forbidden when you only belong as a student,
   lack teacher membership in the target or the target is suspended.

No Online/Hybrid, AI, LMS, billing or ERP expansion is introduced.
