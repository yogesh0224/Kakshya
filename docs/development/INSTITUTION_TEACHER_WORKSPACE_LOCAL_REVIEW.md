# Named institution teaching workspace — local review

Branch: `feat/classroom-flexible-handoff-20261108`  
Local development only; do not deploy or merge.

## Institution/independent separation

The same Kakshya account keeps its independent Home, Classes, Library and
Settings. A separately labeled **Your institutions** group lists actual
institution names, e.g., **Everest Academy**, only when the authenticated
user has eligible active assigned-class membership.

The institution workspace lives at
`/institution-workspace/<institution-id>` and contains four concise sections:
Home, My classes, Library and Settings. The institution display name is
taken from the existing `Institution.name`, provided on creation; it
requires no migration. Ordinary teachers cannot enter institution admin
views or access other institutions.

## Home for assigned teachers

- **Scan classroom QR:** approved on their personally signed-in device.
  The QR must match the school, class and board.
- **My teaching PIN:** teacher requests their own daily code directly
  inside their authenticated institution Home. The code is shown once
  and can be deliberately rotated with **Replace PIN**.
- **Assigned classes:** only classes for which that teacher has active
  institution membership and active class-teacher assignment.
- **Teaching hours:** one full day or optional multiple shifts, set
  by authorized coordinators.

PINs are not automatically emailed or pushed; they are generated **on
demand**. The board checks the teacher-specific PIN rather than the
old shared institution PIN, but this is still a board-local occupancy
claim, not verified personal identity for resource authorization.

## Resource and privacy boundaries

Teachers prepare and upload resources on their personal device.
The shared classroom board has no upload/edit function.
**Private files are not available from the board yet.** A separate
phone-approved, short-lived, resource-scoped teaching grant is required
before any institution board can present private teacher materials.

The PIN and board APIs must never substitute for personal authentication;
coordinators cannot read a teacher's issued PIN through status endpoints.

## Local checks

```bat
cd /d C:\Users\PC\Desktop\Kakshya
git fetch origin
git switch feat/classroom-flexible-handoff-20261108
git pull --ff-only
npm run check
python backend\manage.py check
python backend\manage.py makemigrations --check --dry-run
```

The new code changes no models or migrations. Database-backed test runs
need a confirmed isolated test database; do not use your existing
PostgreSQL data for test setup or database resets.

Acceptance: assigned teacher obtains private PIN, other teachers' PINs
are never returned, QR works with personal login, no room-board upload
exists, one-day and multiple shifts both remain possible, independent
teacher workspace unchanged, and no deployment or main merge.
