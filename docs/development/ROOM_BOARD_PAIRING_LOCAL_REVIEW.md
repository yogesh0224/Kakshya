# Physical room pairing — implementation review

**Branch:** `feat/classroom-flexible-handoff-20261108` (local-only development)
**Status:** implemented for review, not yet validated on an actual device or database.
**Do not merge to main or deploy.**

## Why this is different from class-account login

A **room device** is a physical smart board (e.g., Room 101). It is not a
Django user, an academic class, a teacher, or a teaching grant. A coordinator
can assign more than one existing institution class to the same room, and
can later change that class list without asking the physical board to pair
again. Changing assignments invalidates any outstanding room QR challenges.

One-time setup:

1. Coordinator opens Institutions → Classroom setup → Room boards → Add room.
2. Enters the physical room name and selects the classes that can use it.
3. Receives a **one-use 32-character pairing code**, valid for 10 minutes.
4. On the physical board, visits `/classroom`, enters that pairing code once.
5. The board receives a revocable HttpOnly, SameSite=Lax, room-scoped cookie
   valid for at most 30 days. It stores no personal teacher credentials.
6. On subsequent days, the board reconnects automatically until explicitly
   unpaired, expired, or re-paired by a coordinator.

Daily flow:

1. Coordinator prepares a **class shift** (morning/afternoon) for each
   relevant class. No teacher order or period assignment is required.
2. The room board lists today's shifts for its **assigned** classes only.
3. Within 15 minutes before opening, an authorized teacher chooses the
   relevant class/shift QR on the board and scans it with their own personal
   Kakshya account.
4. The teacher confirms the class and shift on their personal device.
5. The board shows **Shift open**. This does **not** start a teaching session
   or unlock private library resources.

Existing class-account login remains hidden under the legacy option, for
backward compatibility only.

## Security and lifecycle

- Pairing and board cookies are independent of personal Django sessions.
  Pairing clears any personal browser session on that shared device.
- A code is never returned by GET or included in audits; only its SHA-256
  digest is stored. The original code is revealed once on issue.
- Pairing is CSRF protected and limited to 12 attempts per serving IP per
  15 minutes, with stronger room codes than 4-digit daily teaching PINs.
- Any class not explicitly linked to the room is excluded from the lobby
  and cannot receive a QR challenge from this room's cookie.
- QR preview/approval still requires an authenticated teacher who is
  currently assigned to the **chosen class**.
- QR tokens expire after 90 seconds, are one-use, and cannot open a
  teacher's files. When a room is unpaired or re-paired, old sessions and
  unused room QR challenges are invalidated.
- The visible Unpair action requires confirmation. It only revokes this
  board's session; a coordinator can unpair the room while retaining its class assignments.
- There is no new teaching grant or shared daily PIN implementation in
  this increment. Existing per-teacher PIN services are not connected to
  the room board.

## Migration 0003 — review before running on existing PostgreSQL

`classroom_access.0003_room_board_pairing` is additive. It creates:
`RoomDevice`, `RoomPairingCode`, `RoomDeviceSession`, the room-to-class
mapping table, and a nullable `room_session` field on existing QR challenges.
It changes `ShiftActivationChallenge.lobby_session` to nullable and adds a
constraint requiring **exactly one** board session FK. It does not delete or
copy teacher, institution, class, shift, or teaching-resource rows.

**Do not apply migrations until the owner reviews the plan and verifies a
restorable backup of the existing database.** No database operation was run
by the assistant. On the owner's PC, use read-only planning first:

```bat
cd /d C:\Users\PC\Desktop\Kakshya
git switch feat/classroom-flexible-handoff-20261108
git fetch origin
git pull --ff-only
npm ci
npm run check
python backend\manage.py check
python backend\manage.py migrate --plan
```

These checks do not migrate the live DB. If the migration plan contains
anything beyond the reviewed room-pairing changes, stop. After backup and
explicit approval, the owner may choose to migrate the **existing local
PostgreSQL**. Verify migration output and `classroom_local_doctor.py`.

## Acceptance tests

- [ ] A coordinator can create Room 101 and assign both SM87 and another class.
- [ ] Changing room/class assignments immediately changes the visible shifts and\n      invalidates old QR challenges without requiring a new pairing code.
- [ ] A pairing code is displayed once, accepted once, and rejected on replay
      or after expiry; a teacher cannot create/rotate/revoke rooms.
- [ ] The paired board reconnects on refresh without entering passwords.
- [ ] The board lists only assigned classes' shifts for the correct day.
- [ ] Unauthorized teachers and other institutions cannot approve QR challenges.
- [ ] Pairing-code rotation invalidates the prior board session and unused QR.
- [ ] Board unpair and coordinator-wide unpair revoke sessions; the room can
      be paired again without recreating its record.
- [ ] A class-account legacy board can still sign in and use its old QR path.
- [ ] No board-only session can call personal teaching/resource endpoints.
- [ ] Test at narrow mobile widths, on the physical board, with keyboard, and
      verify the QR phone can access a secure/local reachable host.

Backend regression tests are in `backend/classroom_access/test_room_pairing.py`.
They use Django `TestCase` and **create their own test database**. Do not run
them against your existing PostgreSQL without first validating Django's test
DB configuration. The assistant has not run them.

## Deployment boundary

No main merge or production deployment is part of this feature. The commit
uses `[CF-Pages-Skip]` to request that Cloudflare Pages skip its build. Only
Cloudflare branch-build controls can guarantee no automatic preview build.
