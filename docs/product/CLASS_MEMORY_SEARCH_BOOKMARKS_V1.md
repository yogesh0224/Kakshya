# M7 — Private teaching-moment bookmarks (in-person V1)

## Scope after teacher feedback

The experimental **Class Memory search panel was rejected and removed**
before merge. Do not add a search field or result cards to the saved lesson.
Keep the existing simple, sequential Lesson flow/Showcase/Timeline navigation.

The focused improvement retained here is optional teacher-only bookmarks:

- A teacher can mark a specific moment in Showcase or Timeline using the
  small **Bookmark** button. The moment stays in its original teaching order.
- Only once bookmarks exist, a compact **Bookmarks** shortcut row appears
  above the lesson flow. Each shortcut jumps straight to the saved moment
  in Showcase. No separate search interface or full result list.
- Bookmarks persist across refresh and devices for Django-backed teachers.
  Each teacher has their own bookmarks, and students never see them.
- Bookmarks live in an independent Django table. Committed Class Memory
  snapshots, handwriting, board backgrounds, teaching order and existing
  student permissions are untouched.
- `GET /api/memories/<id>/bookmarks/` returns the authenticated teacher's
  indexes. `PUT` safely adds/removes a zero-based `moment_index` using
  `bookmarked: true/false` and validates it against the committed trace.
- Local/demo lessons keep the existing navigation without bookmark UI.

## Manual acceptance

1. From `backend`, run `py manage.py migrate` to apply
   `0006_class_memory_bookmarks`. Do not clear your database.
2. Open a completed Django-backed in-person class. Verify there is
   **no search field and no search-results area**.
3. Open a moment in Showcase and click **Bookmark**; a small shortcut
   should appear. Bookmark a different moment from Timeline.
4. Select a bookmark shortcut. It should return directly to that
   saved moment in Showcase.
5. Unbookmark one moment; its shortcut should disappear. Refresh and
   verify remaining bookmarks are preserved.
6. Check with a second teacher in the same class: their bookmark list
   begins separately. Students see the normal teaching history without
   teacher-only bookmark UI.
7. Confirm ink, board style, moment timestamps and lesson order are not
   changed by bookmarking.

## Not included

No full-text or metadata search, AI, transcript, video replay, Online/Hybrid,
or LMS/ERP additions.
