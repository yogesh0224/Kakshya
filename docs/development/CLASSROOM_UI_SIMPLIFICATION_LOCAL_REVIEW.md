# Classroom UI simplification — local review

Branch: `feat/classroom-flexible-handoff-20261108`
Status: local testing only. No main merge, deployment or database migration.

## Why this revision

The previous layout exposed nested Shifts / Board access tabs and
large repeated panels on a page that was already inside the
Institution > Classroom setup tab. The shared class board then
repeated the instructions in a second sidebar.

## Coordinator workflow

1. See the **selected class** and its assigned teachers. Use **Manage teachers**
   only when the roster needs to change.
2. See **Class shifts** for the selected Nepal-local date. Choose **New shift**
   only to create one; the form is collapsed by default.
3. **Open board** when setting up the classroom device. **Manage board login**
   is in a disclosure and should only be opened for issuing/rotating class
   credentials.
4. **Daily class PIN** appears only as a small unavailable-status row until the
   actual shared class PIN and authenticated handoff are built.

There is no mandatory per-teacher timetable, ordered period queue, or
per-teacher PIN issuance control in this UI.

## Shared board workflow

- Class-only sign-in.
- One straightforward list of today's shifts, without a safety sidebar.
- A planned shift shows **Show opening QR** only within the backend's
  15-minute-before-opening through closing window.
- An assigned teacher confirms the QR with a personal Kakshya account.
- An opened shift shows its status and explicitly does not claim that
  teaching PIN access is available.

## Local acceptance

In your original `C:\Users\PC\Desktop\Kakshya` checkout:

```bat
git status --short
git fetch origin
git switch feat/classroom-flexible-handoff-20261108
git pull --ff-only
npm ci
npm run check
python backend\manage.py check
```

Keep the current ignored `backend\.env` and your existing PostgreSQL
settings unchanged. The build and Django system check do not run migrations.
For a live browser test, Django and Vite must both run from this branch;
restart Django with local classroom feature flags enabled.

Review at 390px, tablet width, desktop, keyboard Tab/Shift+Tab and 200% zoom.

- [ ] Selected class and assigned teacher names are visible without a nested tab
- [ ] Date selector filters shifts; new-shift form is hidden until requested
- [ ] Credential rotation is hidden under **Manage board login**
- [ ] Daily PIN has no fake action/button or personal-file access
- [ ] Board QR is unavailable before the activation window and after closing
- [ ] QR approval still requires an assigned, authenticated teacher
- [ ] Cross-class, expired and replayed QR approvals remain rejected
- [ ] Personal teacher materials remain inaccessible to class-only sessions
- [ ] No unrelated pages, existing PostgreSQL records, main branch or deployments changed

**Not built in this revision:** shared daily class PIN issuance/rotation,
PIN redemption, teacher switching/teaching grants and lesson resource access.

The commit uses the Cloudflare Pages skip-build message prefix. This requests
no preview build, but branch control in Cloudflare must be disabled for a
strict guarantee. No production deployment is requested.
