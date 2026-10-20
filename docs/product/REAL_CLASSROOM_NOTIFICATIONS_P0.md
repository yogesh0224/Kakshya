# P0 #116 — Genuine classroom notifications

## Implementation and dependence

This change builds on **P0 #114** classroom announcements (PR #160).
It requires `classrooms/0006_class_announcements` and adds
`classrooms/0007_notification_reads` and `classrooms/0008_resource_shared_at`.

- Django lists actual **pending join requests** to eligible teachers.
- Students receive **approved join requests**, newly shared class-visible
  resources, **real teacher announcements** and **active in-person lessons**.
- Resource events use the actual time a resource becomes class-visible, not the
  time a file was first uploaded privately. Hiding and re-sharing a resource
  produces a new unread event; editing an already shared resource does not.
  Events open the specific shared material.
- The `classrooms/0008_resource_shared_at` migration backfills the first
  share time for existing visible resources.
- The feed is constructed from persisted classroom records. A teacher's
  own announcement is not a notification for them.
- No seeded/demo notifications appear for genuine Django accounts.
- Only events in **currently active member classes** are visible.
  Losing a membership removes visibility, including read permissions.
- User-specific read receipts persist across browsers in Django, not local
  storage. PATCH rejects guessed or inaccessible event IDs atomically.
- The bell checks for events while the browser is visible; the
  Notifications page shows loading, errors, Retry and actual read status.

## QA

1. Start from the #114 branch (or merged main once PR #160 lands).
2. `py manage.py migrate`, then run Django and Vite.
3. Teacher and student in separate browsers: create a request and approve;
   student should see approval notification.
4. Post a class announcement (#114); student gets a real announcement event.
5. Share a class-visible PDF/link; student gets a material notification
   linking to that material, but never teacher-private materials. Upload a
   teacher-private item first, change it to class-visible and verify the
   student receives a fresh unread update. Hide and re-share it to verify
   another unread update; renaming it while visible must not trigger one.
6. Start an in-person class; active students see its notification, which
   disappears when the lesson ends.
7. Mark a notification read and refresh/sign in on another device;
   unread state remains acknowledged.
8. Pause a membership: prior events disappear and cannot be
   acknowledged with an old event ID.
9. Stop Django: no invented notifications, and Retry shows network failure.

## Limits

This is a lightweight **real-event feed**, not push messaging. The bell
polls while visible; it is not an instant delivery guarantee. No
out-of-scope Online/Hybrid communications features were added.

Keep PR draft until CI and teacher/student local acceptance pass.

## Integration review notes (2026-10-20)

- On notification-click, the UI waits for a server-confirmed read
  acknowledgement before navigating. If it fails, the visible error remains
  on the notification page and the unread state stays intact.
- When Django is unavailable and no events have ever been loaded,
  show an explicit unavailability state rather than `No notifications yet`.
- Announcement author/time, foreground updates and classroom identity guards
  from the #114 review are carried into this stacked branch.
- Test this whole stack against `main` in CI; keep this PR dependent on
  #160 until the user validates and merges #160. Then retarget onto
  main and reconfirm tests before merging #162.
