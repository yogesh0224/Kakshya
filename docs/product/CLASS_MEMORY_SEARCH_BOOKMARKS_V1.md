# M7 — Search and bookmark teaching moments (in-person V1)

## Problem

Class Memory preserves the sequence of what was taught. Longer saved
lessons may contain dozens of returns to different pages, slides and
whiteboards, yet the teacher could only move through them sequentially.

## Behavior

- A **Find moments in this lesson** navigator appears above the lesson
  flow for teachers and students. It searches the accessible teaching
  trace by material name, whiteboard name, page/slide number, time
  (MM:SS into the lesson) and sequential moment number.
- Search matches can be opened directly in the **Showcase** at that moment.
  The original sequence, annotations, and Class Memory snapshot never change.
- Teachers with Django-backed classes can click **Bookmark** on any
  Showcase or Timeline moment. Their bookmarks persist across refresh
  and devices, with a **Bookmarked** filter in the navigator.
- Bookmarks belong to the specific teacher and the specific committed
  Class Memory, not to a class globally. A colleague's bookmarks are
  independent; students never see or retrieve teacher bookmarks.
- Django stores bookmarks in a separate `ClassMemoryBookmark` table.
  `PUT /api/memories/<id>/bookmarks/` is idempotent with a validated
  zero-based `moment_index` and Boolean `bookmarked`. `GET`
  returns the current teacher's sorted moment indexes.
- The teaching snapshot is not rewritten, and this introduces no
  generated explanation, transcript, audio/video feature, AI or ERP.
- For demo/local-only memories the navigator still supports search,
  but saving bookmarks requires a Django-backed authenticated teacher.

## Manual QA

1. In the project's backend directory run `py manage.py migrate`.
   Migration `0006_class_memory_bookmarks` adds a single independent table.
2. Open a saved in-person lesson with several slides/pages and more than
   one whiteboard moment.
3. Type part of a document name and confirm matching moments appear.
   Search for **page 2**, **slide 3**, **whiteboard**, **moment 4**,
   or a timestamp such as **02:15**; choose a match. The correct
   explanation should open in Showcase directly.
4. In Showcase click **Bookmark** on two moments, then switch to Timeline
   and bookmark a third. Toggle **Bookmarked** in the navigator and verify
   only those moments appear.
5. Refresh the page or use a second authenticated teacher browser session.
   The first teacher's bookmarks should still be there.
6. Sign in as another teacher of the same class: the other teacher
   should see their *own* empty bookmark list initially.
7. Sign in as a student: students can search the moments available in
   *their* Class Memory, but must not see teacher bookmark buttons.
8. Verify the original handwriting, background and moment sequence
   remain unchanged, and an older pre-M4 lesson stays searchable.
9. Stop Django before bookmarking: an error should appear without
   implying success. Start Django, press **Reload bookmarks** or
   retry toggling and verify persistence.

## Scope

This is a personal mark on an existing point in a saved lesson, not
editable student notes or transcript search. No Online/Hybrid work.
