# Shared daily PIN and class-board handoff — local review

**Branch:** `feat/classroom-flexible-handoff-20261108`
**State:** development only; do not merge or deploy.

## Workflow

1. A coordinator assigns teachers to each institution class and prepares a
   shift. The coordinator issues **one 4-digit code for the institution, per
   Nepal-local day** and shares it privately with assigned teachers.
2. A paired physical room board displays the QR **automatically** when the
   shift enters its 15-minute pre-opening window.
3. Any teacher currently assigned to that class approves the QR through
   their own personally signed-in Kakshya account.
4. The room board displays **every currently eligible teacher** for that
   class. Whoever actually takes the class selects their own name and
   enters today's shared code.
5. The board records a *claimed* teaching handoff. Select **End teaching**
   before the next assigned teacher uses the code.
6. A teacher can use that code **once for this class on this room board
   today**, even if the class has several shifts. They may reuse it for a
   different class, including on the same board. Other teachers may each
   enter the same shared code once for the class.
7. The previous day's code cannot be used on a new day. The coordinator can
   rotate or revoke today's PIN; the actual code is shown only at issuance.

This resolves the ambiguity between "shared PIN" and "one use": the code
itself is shared, but **each teacher's claim is one-use per class, room and
local date**. Consuming the code for the entire class would prevent the
following teacher from taking over.

## Authorization limits

**PIN + roster-name selection does not authenticate a specific teacher.**
Anyone with the shared PIN and access to the paired board could choose another
teacher's name. This flow controls a restricted board-local class session only:
it does **not** sign in as that teacher, grant personal Kakshya credentials,
open private library documents, change user roles, or write Class Memory.
Teacher-private resources must require a separately verified personal-device
approval / scoped teacher grant before being exposed on a shared board.

The PIN is a four-digit secret and subject to brute-force pressure. We use
a keyed HMAC verifier, no plaintext storage, no secret in GET responses,
CSRF protection, cache-based request throttles and persistent five-failure
board-lockout for 15 minutes. Never deploy as a production-authentication
scheme without a separate security review and distributed rate limits.

A room's teaching state is bound to the QR-approved room-device session.
The same room cannot run two simultaneous board-local teaching claims. A
rotated/re-paired room will not inherit an active claim from an old session.
Re-pairing during an active shift needs a recovery workflow (not in this slice).

Existing per-teacher daily PIN records/endpoints are retained for backward
compatibility but are **not** accepted by this new shared-board flow.

## Implementation scope

- `classroom_access.0004_shared_pin_shift_teaching` is an **additive**
  migration. It creates `InstitutionDailyClassPin`, `ShiftTeachingState`,
  and `ShiftTeacherPinUse`, including a once-per-room/class/day/teacher
  constraint. It does not remove existing data or old PIN tables.
- The first teacher's QR approval binds the shift to the approving board.
- Board lobby returns roster and used status only after QR approval and
  only to the approving board session.
- Coordinator UI issues/rotates/revokes the institution's code in one
  compact row. The raw value is shown once.
- Paired room board exposes a PIN-based teacher claim and end/handoff action.

## Verification required before existing PostgreSQL migration

In `C:\Users\PC\Desktop\Kakshya` after pulling the feature branch:

```bat
git status --short
npm run check
python backend\manage.py check
python backend\manage.py makemigrations --check --dry-run
python backend\manage.py migrate --plan
```

Review the entire plan, not just the expected migration name. **Do not**
apply `migrate` until a fresh, restorable backup of the current PostgreSQL
exists and the owner approves this exact migration plan. The assistant has
not connected to, queried or altered the owner's local PostgreSQL.

Database-backed tests live in
`backend/classroom_access/test_teaching_handoff.py`; they use Django
TestCase's separate test database, **not** the live data. Before executing,
confirm the test DB name/connection settings and available privileges.

## Acceptance

- [ ] On a paired board, opening QR appears at the appropriate start time
- [ ] Only an assigned personally authenticated teacher approves the QR
- [ ] After approval, all currently eligible teacher names appear
- [ ] A teacher may claim with today's shared PIN and end the claim
- [ ] Second assigned teacher may claim using the same PIN after handoff
- [ ] Same teacher cannot claim the same room/class/date again, even later
- [ ] Same teacher can use the shared PIN in another authorized class
- [ ] A wrong PIN fails; five wrong PINs lock the board's PIN flow
- [ ] Revoked/old/previous-day PIN fails, no code in lobby or status GET
- [ ] A class cannot use a different room's QR-approved board session
- [ ] Teacher's private library/identity does not become accessible

**Not yet included:** full authenticated personal teaching desk, private
resource grants, cross-device handoff recovery, durable whiteboard/Class
Memory recording. The word "teaching" in this increment is a board-local
session/occupancy claim, not a completed private teaching workspace.

The commit requests Cloudflare skip builds using `[CF-Pages-Skip]`.
Cloudflare's own Git build controls, not the commit prefix, determine
whether automatic previews are fully disabled. No main merge/deployment.
