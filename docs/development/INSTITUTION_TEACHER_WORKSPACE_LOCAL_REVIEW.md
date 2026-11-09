# Institution teacher workspace — local-only review

Branch: `feat/classroom-flexible-handoff-20261108`

## Scope and boundaries

This increment gives currently assigned institution teachers a named workspace
without changing an independent teacher's existing Kakshya Home, Classes,
Library or Settings. It is personal-account-only and has no classroom-board
resource upload, teacher impersonation, or private-file grant.

- Institution administration stays at `/institutions` for active
  owner/coordinator/manager memberships.
- An active teacher with an active assignment and teaching entitlement sees
  `/institution-workspace/<institution-id>`, labeled with the institution's
  existing display name. A teacher with no active assignment does not.
- The institution display name is the existing `Institution.name` chosen when
  the organization was created. The institution-creation form now labels it
  “Institution display name”. No new database field or migration is introduced.
- Personal institution teacher Home contains QR scanning, their daily
  teacher-PIN issuance **status**, assigned classes and today's shift windows.
  A Chrome-compatible in-browser QR scanner is available where
  `BarcodeDetector` and camera permissions exist; other browsers should use
  their regular phone camera to open the existing authenticated QR link.
- Library points to the teacher's **personal preparation library**. Uploading
  new materials from the room-board page is not supported. Resource access on
  the board is still locked.
- Institution Settings points to personal account settings; it cannot grant
  coordinator management privileges.

## Current limitations requiring a separate secure implementation

**The personal teacher PIN is NOT yet retrievable in the new workspace.**
The old teacher PIN model stores only a keyed one-way verifier, and the current
class-board handoff still uses the separate *shared* institution PIN.
The new UI reports whether a teacher-specific PIN has been issued, without
pretending that retrieving or verifying one is implemented.

Before teacher-private resources are enabled, implement:

1. Coordinator issuance or rotation of a **unique teacher-specific** daily
   code, with authenticated in-app secure delivery (not an email containing
   plaintext and not a reversible client-side hash).
2. A bound teaching grant proven by **teacher personal authentication** and
   exact institution, class, shift/day, board and approved resource set.
3. Single-use per teacher/class/board/day and revocation at handoff and room
   change, with throttling, audit logs and recovery for accidental termination.
4. No general authenticated teacher session, uploads or private resource
   listings on the shared room board.

There is **no new migration** in this increment and no database work has been
performed.

## Single-day / multiple-shift mode

Institutions without multiple shifts can choose **Set teaching hours**, with a
single “Teaching day” window and editable start and end times. A multi-shift
institution can instead configure additional nonoverlapping windows. These are
internally still `ClassShift` records: the QR authorization API requires an
explicit permitted class/date/time window. This avoids inventing an unbounded
session or guessing school hours.

The user experience no longer requires choosing an AM/PM shift when there is
just one daily teaching window.

## Check locally (without migrating)

```bat
cd /d C:\Users\PC\Desktop\Kakshya
git fetch origin
git switch feat/classroom-flexible-handoff-20261108
git pull --ff-only origin feat/classroom-flexible-handoff-20261108
npm run check
python backend\manage.py check
python backend\manage.py makemigrations --check --dry-run
```

Django regression tests (including
`classrooms.test_institution_teacher_workspace`) require Django's isolated
test database. Never run them against your persistent existing PostgreSQL
without verifying the test DB name and permissions.

Acceptance:
- [ ] Institution teachers with an active class see the real institution name
- [ ] Personal Kakshya Home/Classes/Library/Settings still work unchanged
- [ ] Independent teachers see no institution entry
- [ ] Removed/paused teachers lose institution teacher-workspace access
- [ ] Ordinary institution teachers cannot view coordinator administration
- [ ] QR scan on supported phones opens only Kakshya's activation route
- [ ] Unsupported browsers can use their phone camera
- [ ] Institution teacher workspace and class board have no file-upload control
- [ ] One-day institution can configure one day, multiple shifts remain optional
- [ ] No teacher PIN, other teacher's assets, or private file is exposed by GET
- [ ] No production deployment and no main merge

The commit uses `[CF-Pages-Skip]`. Cloudflare's own Git build configuration
is still the definitive way to prevent automatic branch previews.
