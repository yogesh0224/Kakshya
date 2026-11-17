# Flexible classroom shifts — first implementation slice

**Status:** feature branch, local review only. No production deployment or merge.
**Implementation base:** `fix/classroom-local-doctor-compact-state-20261108` (PR #312).

## Product workflow

A coordinator assigns the teachers to a class. On a teaching day, a coordinator may
create a morning or afternoon **class shift** with its opening/closing time. The
coordinator no longer has to schedule each teacher, subject, or period in advance.

The shared board still has its own class login; it never becomes a personal teacher
account. During the active opening window, the board generates a one-time QR.
**Any active teacher assigned to that class with the required institution and
teaching entitlements** may scan the QR using their signed-in personal Kakshya
account, review the class and shift, and confirm. Confirmation opens the shift,
not a lesson or a teacher's private files.

An unassigned teacher cannot approve. Expired, replayed, cross-class, and
logged-out QR approvals remain denied. Changing a class password revokes old
board sessions. QR approval is allowed from 15 minutes before shift opening
until the shift closing time, but only on the shift's Nepal-local date.

Existing `TeachingPeriod` rows, migrations and data are not removed; the
mandatory per-teacher coordinator period editor and ordered board period queue
are removed from the current setup workflow. The existing period creation API
is retained for compatibility; its PostgreSQL locking query is corrected.

## Not part of this slice

- One common 4-digit PIN per **class per Nepal-local date**, issued/rotated by
  an academic coordinator (proposed model; not yet implemented).
- A teacher PIN redemption endpoint and audited teaching handoff.
- Teacher-bound session grants, private-resource authorization, and lesson start/end.
- Automatic end-of-day close and production security review.

The former **per-teacher** daily PIN UI has been removed rather than left active
with incorrect semantics. The existing per-teacher PIN service remains internally
available for compatibility but **does not** authorize the new shared workflow.
No shared PIN can currently unlock lessons or private materials.

## Local review

Use your existing main local checkout, `C:\Users\PC\Desktop\Kakshya`,
rather than creating a worktree. If your current branch has uncommitted work,
save it safely first; do not discard or reset user data.

```bat
cd /d C:\Users\PC\Desktop\Kakshya
git status --short
git fetch origin
git switch -c feat/classroom-flexible-handoff-20261108 --track origin/feat/classroom-flexible-handoff-20261108
npm ci
npm run check
python backend\manage.py check
python -m py_compile backend\classroom_access\lobby_services.py backend\classroom_access\services.py backend\classroom_access\test_lobby.py
```

`npm run check` is a frontend build/unit suite. The Python checks above
perform no database migration. **Do not** run full Django TestCase tests against
your working database without verifying Django's separate test DB behavior.
Classroom table migrations are not changed by this commit.

If your original ignored `backend\.env` exists, keep it private and untracked.
In the Django server's own CMD window, explicitly enable local-only flags
and restart the server:

```bat
set "DJANGO_DEBUG=1"
set "KAKSHYA_CLASSROOM_ACCESS_ENABLED=1"
set "KAKSHYA_CLASSROOM_LOBBY_ENABLED=1"
python scripts\classroom_local_doctor.py --check-schema
python backend\manage.py runserver 127.0.0.1:8000 --noreload
```

Use a separate CMD window for `npm run dev`. Stop any old server on port
8000 first. All shift creation and class sign-in actions still write to
your **existing PostgreSQL** and should be tested on dates/records you intend
to keep. For QR on a phone, `localhost` on the computer is not reachable
from another device; do not turn on public deployment to work around this.

## Acceptance checklist

- [ ] Authorized teacher B can open a shift by QR without any period rows.
- [ ] Unassigned teacher cannot preview/approve; class-only board login cannot approve.
- [ ] QR expiry/replay/revoked class credential still prevent approval.
- [ ] Opening a shift does **not** grant teaching/private-library access.
- [ ] Class setup shows teachers, shift date/time and QR-ready status, not a per-teacher routine editor.
- [ ] Board shows shift status, not a required ordered teacher queue.
- [ ] No classroom schema migration, `main` merge, or production deployment.

## Deployment avoidance

The feature commit is prefixed with `[CF-Pages-Skip]` to request Cloudflare
Pages skip its build. This is not a global deployment lock: the owner should
keep preview deployments disabled in Cloudflare > Workers & Pages > project >
Build > Branch control for certainty. The branch remains unmerged.
