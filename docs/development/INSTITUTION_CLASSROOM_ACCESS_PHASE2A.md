# Institution Classroom Access — Phase 2A: restricted class login and QR shift activation

**Staged / not validated / no deployment:** Integration branch `integration/manage-validation-20261105`, [draft PR #309](https://github.com/yogesh0224/Kakshya/pull/309), [issue #310](https://github.com/yogesh0224/Kakshya/issues/310).

This slice implements the *server-side* portable class lobby and the first assigned teacher's personally authenticated **shift activation**. It does **not** unlock teaching or serve the QR/teacher experience in React. The backend endpoint returns an opaque challenge for a future QR-rendering screen.

## What is implemented

- New additive Django migration `classroom_access.0002_class_lobby_shift_activation`.
- **`ClassLobbySession`**: independent, server-revocable eight-hour class-only session. A random opaque token is stored as a **SHA-256 digest** in PostgreSQL and sent as an HttpOnly class-scoped cookie; it does **not** authenticate a Django `User`.
- **`ShiftActivationChallenge`**: expiring, one-time challenge linked to one class lobby and one dated class shift. The raw token is returned to that lobby exactly on issuance, never stored in plaintext.
- Separate feature flag `KAKSHYA_CLASSROOM_LOBBY_ENABLED=0` by default. The existing preparation feature flag `KAKSHYA_CLASSROOM_ACCESS_ENABLED=0` must also be on before enabling the lobby.
- **Class account login:** validates coordinator-issued strong class credentials, class/institution active status, login rate limits; password rotation invalidates old lobby sessions by credential generation. When entering class-only mode, any **pre-existing personal Django login on that same shared browser is explicitly logged out** to prevent residual access via ordinary teacher endpoints. No board ID, room binding or personal teacher password.
- **Restricted class lobby:** shows the logical class, today's institution-local dated shifts, and only the **remaining period entries for the active shift**. Planned shifts show no teacher queue until activated. No private file, student list, personal teacher library or Class Memory API is exposed.
- **QR activation:** lobby requests a challenge during the first period's activation window (15 minutes early to 15 minutes late). A teacher **already authenticated in their own personal Django account** previews the institution/class/shift and explicitly approves. Django verifies that teacher is the active, entitled, first scheduled teacher for the class and that the challenge/lobby is still valid. The shift becomes active once. QR reuse, other teachers, expired challenges and cross-class challenges are rejected.
- **Logout:** class cookie is cleared, lobby session is revoked server-side and its pending QR challenges are consumed.
- **CSRF:** class-only POST endpoints use explicit Django CSRF protection even though the restricted class cookie is not a Django user session. Dedicated class CSRF bootstrap endpoint. Secret responses are `Cache-Control: private, no-store`.
- **Production guard:** when lobby endpoints are enabled outside Django DEBUG, settings require `KAKSHYA_REDIS_URL` for shared login/challenge rate limits and `KAKSHYA_CLASS_PIN_PEPPER` (32+ characters) from the earlier foundation.

### New API contract (illustrative for upcoming UI)

| Method | Route | Caller | Effect |
|---|---|---|---|
| GET | `/api/classroom-access/csrf/` | Browser | Set CSRF cookie; return masked token for `X-CSRFToken` |
| POST | `/api/classroom-access/login/` | Class-only login | `{login_name,password}` → restricted, HttpOnly class cookie; **not** personal login |
| GET | `/api/classroom-access/lobby/` | Valid class cookie | Minimal local-day active-shift schedule; never resource bytes |
| POST | `/api/classroom-access/logout/` | Valid class cookie | Revoke session, consume pending challenge and clear cookie |
| POST | `/api/classroom-access/shifts/{shift_id}/activation-challenge/` | Class cookie | Issue short-lived opaque QR challenge; only for own planned shift |
| POST | `/api/classroom-access/activation/preview/` | **Personal teacher Django session** | `{challenge}` → class/shift details for explicit confirmation |
| POST | `/api/classroom-access/activation/approve/` | **Personal teacher Django session** | `{challenge, confirm:true}` → activate once; **does not** start teaching |

The QR must ultimately be rendered by the React board app as an **opaque challenge**. The authenticated teacher's personal-device UI should request preview, display class/shift for confirmation and call approve. Do not put personal credentials, teacher PINs, or full board cookies in the QR.

## What is NOT yet implemented

- Frontend route and QR drawing/scanning approval screen; the backend returns only the opaque QR payload.
- **No PIN redemption, classroom TeachingSession creation, teacher privilege escalation, shared-board resource access, annotations or autosave through the class cookie.** All existing teaching APIs continue to require the normal personally authenticated teacher.
- No teacher-owned personal resource transfer to the new board scope; no live Class Memory integration.
- No automatic shift closing, shift-to-shift forced sign-out and cache wipe, class-session transfer to replacement board, coordinator substitute/override, timed period ending or coordinator messages.
- The cross-period borrowing service in Phase 1 is **not** available via an unauthenticated board route.

## Security boundaries

1. Class password alone identifies a **restricted logical class**, not a human and not an active teaching session.
2. Class cookie is a separate HttpOnly credential scoped to `/api/classroom-access/`. An existing human `sessionid` is never minted by class login.
3. A first-period teacher's QR approval changes only the **ClassShift** to active. It does **not** grant teaching authorization; Phase 2B must still require validated teacher identity/PIN plus narrow one-period grant.
4. Login attempts are limited per IP and login name; QR challenge generation per class lobby. Shared Redis is required in non-DEBUG opt-in environments. Auditing of sensitive activity and operational lockout UX need additional review before broader rollout.
5. QR token expires after 90 seconds, is consumed once and becomes invalid when class account credentials rotate or its class lobby logs out.
6. Classroom data is always scoped to its institution-owned class; moving to another physical board works by class login without hardware registration. Another class account on that board has separate identity.
7. Class cookie lifetime is eight hours, but **automatic shift closure and device cleanup are not implemented**. Do not pilot on an unsupervised shared board until those are built and audited.
8. Full HTTP/browser security QA remains required; an API-only test suite is not proof that users cannot misuse a final shared-device UI.

## Local validation (Windows CMD, isolated test database)

```cmd
git status --short
git fetch origin
git switch review-manage
git merge --ff-only origin/integration/manage-validation-20261105

set "KAKSHYA_DATABASE_BACKEND=sqlite"
python backend\manage.py check
python backend\manage.py makemigrations --check --dry-run
python backend\manage.py test classroom_access
set "KAKSHYA_DATABASE_BACKEND="
```

The previous Phase 1 suite had **15 passing tests as reported locally by the user**. Phase 2A adds **11 new tests** (26 total expected). The new tests have **not yet been run or verified**. Never point this test command at an existing user-data database. SQLite tests are a first check; PostgreSQL migrations and concurrency controls require separate testing against an isolated PostgreSQL **test database** before merging.

Do not enable either new feature flag in production and do not run production migrations, merge `main` or deploy as part of this staging work.

## Next slice

1. Build the actual class login/remaining-teachers/QR screen and the first teacher's personal-device approval UI.
2. Build an independently reviewed **one-period teaching grant** for four-digit PIN redemption with shared rate limits, resource/annotation read/write limits, and real teacher attribution. No bypass via ordinary Django `request.user`.
3. Reuse current TeachingSession/Class Memory persistence, scheduled auto-end and adjacent-period borrowing with coordinator policy/notification, and safe server-enforced room/shift handoff.
