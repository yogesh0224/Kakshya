# Teacher-specific daily PIN and class-board handoff — local review

**Branch:** `feat/classroom-flexible-handoff-20261108`  
**Status:** Local testing only. Do not deploy or merge.

## Current day-to-day flow

1. The coordinator assigns teachers to institution classes and sets one
   **Teaching day** window or several optional nonoverlapping shifts. There is
   no fixed teacher order.
2. Each assigned teacher opens their named institution workspace on their
   **personally authenticated device**, then selects **Get my PIN**. A unique
   four-digit code is generated for that teacher and Nepal-local day. The
   response shows it **once**. Ordinary GET/status requests never return it.
   **Replace PIN** explicitly rotates it; the old code immediately stops working.
3. The paired room board shows the opening QR for the ready shift. An assigned,
   signed-in teacher approves the class and room on their own device.
4. The board lists eligible assigned teachers. Each teacher's roster row
   indicates whether their personal PIN is ready. The teacher selects their
   own name, enters their own PIN, and starts a **board-local teaching turn**.
   The old shared institution PIN **is not accepted**.
5. Select **End teaching · Hand over** before a second teacher takes over.
   A teacher can claim only once for the same class/room/local-date, across
   multiple shifts. They may use the same code once in a different class
   to which they are assigned, including in the same physical room.
6. One physical room board cannot simultaneously run two teaching turns.

## Important authorization boundary

A four-digit code plus a selected roster name is not sufficient proof of a
teacher's identity: someone who learns another teacher's code could claim
that teacher's *board-local turn*. It is NOT permission to view another
teacher's private materials. The backend returns
`personal_identity_verified: false` and
`private_resources_unlocked: false` even after a successful PIN claim.

Do **not** expose personal resources until a separate signed-in-phone
approval creates a short-lived, revocable, resource-scoped grant bound to
the exact institution, class, shift, room session and teacher. Board
endpoints must be read-only with no upload or edit capability.

The PIN uses a keyed HMAC verifier in PostgreSQL, and there is per-board
persistent lockout after five failed attempts plus request throttling.
PIN issuance is limited to actively entitled teachers assigned to the
institution and is rate limited; a teacher can generate **only their own
code**. The coordinator-only legacy issue/revoke endpoint remains
available, but it does not privately deliver a code to a teacher.
Old shared-PIN API/records remain for compatibility but are no longer
accepted by the room-board teaching claim.

This is **in-app on-demand code generation**, not automatic notification,
email delivery or a timed push ten minutes before class. Those are future
work and should never be described as currently implemented.

## Database and tests

This increment does **not** add a migration. It uses the existing
`TeacherDailyPin` table (migration 0001) and
`ShiftTeacherPinUse` (migration 0004). Existing PostgreSQL records are
not rewritten and the assistant did not run database commands.

In the existing local checkout, after pulling the branch:

```bat
npm run check
python backend\manage.py check
python backend\manage.py makemigrations --check --dry-run
python backend\manage.py showmigrations classroom_access
```

All migrations 0001–0004 should already be applied. Do **not** run
`migrate` unless the plan demonstrates a separately reviewed change
and a verified backup exists.

Database-backed tests in
`backend/classroom_access/test_teaching_handoff.py` must run only in
Django's separate test database with confirmed isolation from the
user's live PostgreSQL.

## Manual acceptance

- [ ] Assigned teacher in Everest Academy sees **Get my PIN**
- [ ] Code is shown only once; another GET never reveals the secret
- [ ] Different assigned teachers get different codes
- [ ] Teacher A's code cannot start teacher B's board turn
- [ ] Coordinator screen no longer offers the obsolete shared PIN
- [ ] Room QR is approved by a personally signed-in assigned teacher
- [ ] After QR approval, each roster row shows correct PIN readiness
- [ ] One-use same teacher/class/room/day; another class permits reuse
- [ ] Old shared PIN, wrong PIN and revoked PIN are rejected
- [ ] No private files or upload controls become available on the board
- [ ] Independent teacher routes remain unchanged

No Cloudflare, deployment, main branch or live database action was made.
