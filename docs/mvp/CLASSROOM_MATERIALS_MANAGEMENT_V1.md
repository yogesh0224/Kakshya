# Classroom materials management V1

This draft builds on the merged In-Person Classroom MVP in `main`.

## Changes

- **Class Resources:** teachers can preview persisted PDF, PPTX, and image
  materials without launching a teaching session. Page/slide navigation uses
  the existing authenticated resource-preview service.
- **Class-specific names:** rename a persisted class resource through the
  existing teacher-only PATCH API. The asset file and resource ID do not
  change, and other classes sharing the same uploaded asset keep their labels.
- **Access controls:** explicitly choose Shared with class, Present only, or
  Private from each class resource row. API access rules still enforce the
  chosen visibility for students.
- **My Library:** select multiple PDF/PPTX/image files; valid files upload
  individually, with per-file errors for unsupported or failed uploads.
  Unsupported legacy `.ppt` files are no longer shown as accepted by the
  chooser. Library filtering remains and resource sorting offers Recently
  used, Newest uploaded, Name A-Z, and File type.
- Demo/local file listings remain metadata-only; a Django-backed upload is
  required to persist actual file bytes.

## Manual browser verification

1. In **My Library**, upload a PDF, a PPTX, and an image in one selection.
   Confirm all appear and can be shared with a real Django class. Try a
   legacy `.ppt` to confirm the error explains why it is unsupported.
2. Sort by name, date, and type; confirm search filters remain effective.
3. Open the class's **Resources** page. Preview PDF pages, PPTX slides, and
   the image. Ensure previews work before starting teaching, including
   navigation between pages.
4. Rename a shared resource, refresh the page, and confirm the new label
   persists. Check that another class sharing the same file keeps its own
   label.
5. Set the resource to Private, confirm students cannot open it; set back to
   Shared and confirm that authorized student access works.
6. Use the same resource in a teaching session, create Class Memory, rename
   it later, then reopen the memory and verify the original presentation
   history/annotations still work.
7. Recheck In-Person Classroom, keyboard shortcuts and recovery.
8. Confirm frontend and backend CI both pass.

**Deferred:** whole-library asset renaming before sharing, bulk delete, and
unshared-file previews require additional server-side design and are not
claimed as part of this PR.
