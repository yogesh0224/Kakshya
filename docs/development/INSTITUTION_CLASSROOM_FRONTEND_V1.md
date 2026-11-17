# Institutional classroom — frontend UI slice 1

**Status: implementation staged in draft PR #309; frontend `npm run check` and browser acceptance not yet verified.** No production deployment, `main` merge or teaching PIN authorization.

## Screen map

| Where | Entry | User intent |
|---|---|---|
| **Institution → Classroom setup** | `/institutions?tab=classroom` | Owner/coordinator chooses a logical class, issues/rotates its class login, adds dated shifts and allocated teacher periods, issues or revokes four-digit daily teacher PINs |
| **Class board** | `/classroom` | Any smart board/computer logs into an independent **class-only** account; sees today's shifts and all remaining teacher periods for the activated shift; shows first-teacher activation QR |
| **Teacher approval** | `/classroom/activate?challenge=…` | Teacher scans the QR on their *own* authenticated device; sees institution/class/shift/time and explicitly authorizes opening the shift. App removes the secret token from browser history after arrival |

The login page also includes a restrained `Open class login` link, and Classroom setup links to the board view. The existing **People** and **Classes** institution tabs remain the source of member invitations and teacher assignments rather than replicating those flows.

### Design direction

- **One primary action per view.** No dashboard of unrelated features. Coordinator: class → shift → periods → PINs, with forms hidden until needed. Board: sign in → open shift → view remaining timetable. Teacher: verify shift → approve.
- **Touch-first board UI:** tall 48–52px controls, large teacher/period rows, clean high-contrast typography, simple status/clock, obvious sign-out for another shift.
- **No misleading functionality:** period rows say *Locked* until Phase 2B implements grant-authorized PIN unlock; QR approval says it does **not** start a teaching session.
- **Safe feedback:** loading, error, empty, permission-denied and expired QR states; restricted credentials shown only in an explicit one-time dialog and never persisted in browser storage.
- **Existing visual language:** Manrope, Kakshya wordmark, brand blue, muted ink/slate, warm white surfaces; rounded panels and deliberate spacing.

## Backend contracts and rollout requirements

This frontend consumes the **existing** feature-flagged backend from Phases 1 and 2A. Those backend APIs are disabled by default:

- `KAKSHYA_CLASSROOM_ACCESS_ENABLED=0`
- `KAKSHYA_CLASSROOM_LOBBY_ENABLED=0`

Leave both **off in production**. When operating in a disposable development or staging environment with the latest Django migrations applied, the authorized developer may opt them in (`=1`). Provision `KAKSHYA_CLASS_PIN_PEPPER` as an independent, high-entropy secret. If `DEBUG=0`, enable shared `KAKSHYA_REDIS_URL` and a 32+ character pepper before enabling the features. **Never commit real secrets**. Do not run `manage.py test` against a working PostgreSQL data database.

Coordinator endpoints require a personally authenticated real owner/coordinator. Class login uses a **separate class-only HttpOnly cookie**; successful class login invalidates any personal login in that shared browser (and clears the cached frontend identity). QR approval is only available from a **personally authenticated teacher** who is the first assigned teacher of the exact shift.

**QR rendering is entirely local** using `qrcode.react@4.2.0`; the code is not uploaded to third-party QR/image hosts. The app sets `Referrer-Policy: no-referrer` via HTML metadata; the teacher page removes the QR token from address history. The SVG QR contains a URL to `/classroom/activate` on the displayed site origin. If the board loads from `localhost`, that link is **not reachable on a separate teacher phone**; use a securely accessible HTTPS deployment or configure `VITE_PUBLIC_SITE_URL` to a reachable, trusted site origin when building the frontend. Do not use a publicly accessible QR generator for this secret.

### Room 201 walkthrough (once the backend flags are enabled in dev)

1. Institution staff creates two logical class accounts: **Management morning** and **Science day**. These are separate, even if both use Room 201.
2. In **Classes**, assign the appropriate teacher membership to each logical class.
3. In **Classroom setup**, pick Management, issue the class login, create the **06:30–11:10** morning shift on a chosen Nepal-local date, add six separate periods in timetable order, and issue daily PINs privately to the assigned teachers. *Private in-app channel messaging is not yet implemented.*
4. On the board, open `/classroom` and sign in as Management. The lobby shows the morning shift as awaiting first-teacher approval; click **Show opening QR**.
5. On their own phone, the first scheduled Management teacher scans the QR, signs into their personal Kakshya account as needed, checks the institution/class/shift details and chooses **Approve and open shift**.
6. The board refreshes automatically and shows that shift's remaining periods. The per-period teaching desk is **still locked** pending Phase 2B.
7. To switch to Science at **11:45**, sign out of Management on the board, sign into the separate Science class account and obtain the Science first teacher's QR approval. **Automatic closing/forced handoff is not yet implemented.**

## Developer verification (Windows CMD from repo root)

```cmd
git status --short
git fetch origin
git merge --ff-only origin/integration/manage-validation-20261105
npm ci
npm run check
```

`npm ci` is necessary because this slice introduces the single additional dependency `qrcode.react` and updates `package-lock.json`. If Git reports conflicts or local edits, stop; do not clean/delete untracked files or force checkout. For the isolated backend smoke test:

```cmd
set "KAKSHYA_DATABASE_BACKEND=sqlite"
py backend\manage.py check
py backend\manage.py makemigrations --check --dry-run
py backend\manage.py test classroom_access
set "KAKSHYA_DATABASE_BACKEND="
```

**These frontend changes are newly authored and are not yet verified by a successful build, browser test, or code reviewer.** The earlier user-confirmed **26/26 Django SQLite tests** belong to the backend Phases 1–2A, not to this frontend slice. PostgreSQL concurrency and integration verification remains mandatory before merge or production deployment.

## Remaining work before a complete class-board rollout

- Scoped, one-controller, one-period **teacher PIN redemption** with shared rate limits, exact teacher assignment and active time window; integrate existing Django TeachingSession, annotations and Class Memory without impersonating a person.
- Automatic shift closure, secure board cache clearing, session recovery and controller transfers.
- Teacher and coordinator notifications and private institution-channel PIN distribution.
- Coordinator delegations/substitutions and broader institution time-zone configuration.
- Real-device QR scan, keyboard/screenreader, responsive UI and shared-board usability evaluation with users.
