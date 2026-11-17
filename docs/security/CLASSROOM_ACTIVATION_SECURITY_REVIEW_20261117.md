# Kakshya — classroom activation security review (November 17, 2026)

**Scope:** development branch `security/classroom-activation-throttles-20261117`, stacked on `fix/timetable-editor-layout-20261117`. This is a source-level review and patch, **not** a penetration test or verification of deployed settings. Do not merge to `main` or deploy on this evidence alone.

## Source-confirmed findings

| Area | Source evidence | Assessment |
| --- | --- | --- |
| Teacher QR preview & approval | `backend/classroom_access/lobby_views.py`: `TeacherActivationPreviewView`, `TeacherActivationApproveView` | Previously no dedicated per-user budget; an authenticated account could repeatedly trigger challenge validation. Added 30 previews / 5 minutes and 12 approvals / 5 minutes per authenticated user. All attempts count, including rejected confirmations. |
| CSRF on personal approval endpoints | `TeacherActivationAPIView`; `src/lib/classroomAccessApi.js` | DRF SessionAuthentication was already configured and the frontend requested CSRF. Explicit `csrf_protect` now guards the approval class independently of future authentication backend changes. |
| Class/room board isolation | `lobby_views.py`, `room_views.py`, `lobby_services.py` | Board-only cookies use restricted authentication and cannot create Django user sessions; QR challenges are one-use, expire after 90 seconds, and require teacher entitlement. No confirmed bypass in this review. |
| Teacher PIN and material authorization | `teaching_services.py`, `board_materials.py` | Teacher PINs are scoped by day, institution and teacher, with server-side attempt locks and current-turn checks for class-attached resources. No confirmed bypass in this review. |
| Deployment settings | `backend/kakshya/settings.py` | Production defaults check for a non-placeholder Django secret and secure cookies; the classroom lobby refuses startup without shared Redis when DEBUG is off. Actual deployed environment was not inspected. |

**Risk interpretation:** the QR limits primarily reduce query/CPU abuse and are not a patch for a demonstrated account takeover. A QR challenge is already high-entropy and short-lived; the rate limits add defense-in-depth, not a replacement for one-use authorization.

## Outstanding security work before production activation

1. **Authentication abuse across rotating IPs:** default DRF login throttling is IP-scoped, not account-scoped. Evaluate an additional shared-cache per-identifier budget with care to avoid letting attackers lock out teachers simply by knowing their email.
2. **Browser-local educational records:** the legacy `localSessions.js` stores some class drafts and metadata by class ID. The server-backed live teaching path checks `userId` before recovering a draft, but other legacy/demo paths and shared-device data-retention behavior deserve a dedicated privacy audit. Do not delete unsaved teacher ink as a quick fix.
3. **Perimeter and operational controls:** verify secrets, HTTPS, CORS, shared cache, durable private media, uploads, security logging, recovery backups, and file scanning in the actual deployment, not merely `settings.py`. Review rotation and revocation of paired room sessions.
4. **Review other resource-heavy paths:** board checkpoint snapshots and document previews need measured abuse protection and an effective proxy request-body cap; limits must not interrupt legitimate frequent autosave.
5. **Permissions matrix:** exercise cross-institution coordinator membership, teacher class assignment removal, board unpairing, historical Class Memory reads, and no-access cases under the real backend.

## Isolated validation

Use a **disposable Django test database**, not the persistent classroom database. Relevant tests are added to `backend/classroom_access/test_lobby.py`:

- 30 authorized challenge previews succeed, the 31st is 429, and a *different teacher* is not affected.
- 12 declined approvals return 400, the 13th is 429, and the shift remains planned.
- Preview and approval POSTs made from a real Django session without CSRF are rejected (403).

Suggested local command when connected to a disposable test PostgreSQL with the repository's usual Django test configuration:

```bat
python backend/manage.py test classroom_access.test_lobby --noinput
```

**Do not run migrations or destructive scripts on the existing production database.** GitHub CI may not automatically run for a draft PR targeting a development branch. A passing unit suite and a real cross-device classroom check are required before promoting this patch.

## Out of scope

No changes to account schema, teacher PIN generation, Class Memory, smartboard sessions, class ownership, schedule data, or production infrastructure. No database operations were performed as part of this review.
