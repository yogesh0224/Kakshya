# Institution Classroom Access — Phase 1 backend foundation

**Status:** Staged on `integration/manage-validation-20261105`, **feature disabled by default**. Work item: [#310](https://github.com/yogesh0224/Kakshya/issues/310). Canonical product design: [Institution Classroom Access specification](../architecture/INSTITUTION_CLASSROOM_ACCESS_SPEC_V1.md).

This is an *incremental backend foundation*, **not a working smart-board product**. It does **not** modify existing teacher personal login, existing TeachingSession authorization, any resource ACL, or the Class Memory writers.

## What this branch includes

- New, isolated Django `classroom_access` app and additive initial migration `0001_initial`:
  - `ClassAccount`: one institution class login identifier and **hashed** password per logical class, independently rotatable, not a `User`.
  - `ClassShift`: dated, time-zone-labelled morning/day shift belonging to **one logical class**, with activation state reserved for a later QR flow.
  - `TeachingPeriod`: ordered, assigned human teacher, subject, original/effective period times and optional unique link to the existing teaching session. Completion state reserved for later.
  - `TeacherDailyPin`: **one four-digit teacher PIN per institution/local date**, stored only as a keyed HMAC verifier, never plaintext in the database; uniqueness prevents two teachers in one institution receiving the same PIN on that date.
  - `ClassroomAccessAudit`: coordinator action audit trail recording IDs/event names but **never raw passwords or PINs**.
- Coordinator-only service functions enforcing institution membership and active class-teacher assignment. Class-login credential and four-digit PINs are generated using cryptographic randomness, rotated/revoked server-side; actual secrets are returned **once to the coordinator** on issue/rotation.
- Shift and period creation with explicit time zones, overlap/duplicate checks and ownership validation. Independent Management/Science class accounts can operate on the same physical board; the backend does not register or fingerprint the board.
- Internal function for **single-next-period +5/+10-minute borrowing**, enforcing an active shift/period, an adjacent unstarted next period, its minimum duration, at most 10 total borrowed minutes and no shift overrun. This is **not exposed as an HTTP route** until notifications, coordinator policy and scoped teacher grants exist.
- Feature-flagged **personal-account coordinator APIs** for class credential issuance, daily PIN issue/revoke, shift listing/creation and teacher period creation. No classroom lobby login or PIN redemption endpoint exists yet.
- Django tests covering identity separation, unauthorized coordinator access, PIN uniqueness/rotation/revocation, per-class assignments, portable shift schedules, no-cascade extensions, invalid input and feature flag.

### Security constraints

1. **Never** treat a four-digit PIN as a standalone password. PIN verification is presently only a server-side primitive; no untrusted caller can redeem it for teaching permission.
2. A future public PIN entry endpoint must enforce an authenticated **restricted class lobby**, approved first-teacher **QR shift activation**, actual class/teacher/period assignment, narrow time windows, **shared Redis-based attempt limits** and a scoped revocable teaching grant. None of those authorization endpoints is claimed as implemented here.
3. Never add `ClassAccount` to `authenticate.User`, normal `SessionAuthentication`, `IsAdminUser` or teacher resource APIs. The class login must not impersonate the teacher.
4. The four-digit verifier requires a separate, high-entropy production `KAKSHYA_CLASS_PIN_PEPPER`. Enabling these endpoints outside DEBUG without a 32+ character pepper fails configuration checks.
5. The coordinator API currently returns newly issued secrets **only once** over an authenticated no-store response. **The proposed private institution-channel PIN distribution feature is not implemented**; do not send these values to a general group feed. Do not print response bodies in console/logs/screenshots.
6. Retain existing teacher-owned class resources, institution permission checks, completed Class Memory and personal account behavior.
7. All new app endpoints **404 by default** until the flag is explicitly enabled. They are not needed for existing class functionality.

## Routes (preparation only, behind the flag)

| Method | Path | Effect |
|---|---|---|
| POST | `/api/institutions/{org_id}/classes/{class_id}/access-credential/` | Issue or rotate separate class-account login, returns new password once |
| POST / DELETE | `/api/institutions/{org_id}/classroom-pins/{teacher_id}/` | Issue/rotate or revoke one day-specific teacher PIN, requires `local_date` |
| GET / POST | `/api/institutions/{org_id}/classes/{class_id}/class-shifts/` | Coordinator-only list or create a dated shift |
| POST | `/api/institutions/{org_id}/classes/{class_id}/class-shifts/{shift_id}/periods/` | Add an assigned teacher period to an unstarted shift |

All routes require a **real personal Django account** with active institutional owner/coordinator status. Only owner/coordinator roles are supported initially; a future delegated "routine manager" role needs a narrow, explicitly reviewed authority model before access is granted. Responses containing credentials are marked `Cache-Control: private, no-store`.

## Local verification (Windows CMD, isolated development environment)

**Do not run production migrations, merge `main`, or deploy as part of Phase 1.** Keep local work safe before changing branches.

```cmd
git status --short
git fetch origin
git switch review-manage
git merge --ff-only origin/integration/manage-validation-20261105
python backend\manage.py check
python backend\manage.py makemigrations --check --dry-run
python backend\manage.py test classroom_access
python backend\manage.py test authenticate classrooms teaching operations
npm run check
```

Django tests automatically create their **own test database**; verify that your local environment targets isolated development/test PostgreSQL before invoking them. The committed migration is **not applied just by pulling the branch**. The `makemigrations --check --dry-run` command validates migration/model parity and does not apply migrations.

For an isolated dev sandbox only, enable the coordinator preparation API with:

```env
KAKSHYA_CLASSROOM_ACCESS_ENABLED=1
KAKSHYA_CLASS_PIN_PEPPER=<independent-long-random-secret>
```

Never commit a real secret or share it in chat. Leave the flag **0** in production until QR activation, narrow board sessions and threat tests are implemented.

## Next planned slices

1. **Shift activation**: short-lived one-time QR challenge displayed from class account lobby, approved by the *first assigned teacher's separately authenticated personal account*; coordinator substitute/fallback. No board identification.
2. **Restricted class login + lobby**: dedicated short-lived class cookie and revocation; today's full remaining teacher-period queue for *that shift/class*, no personal APIs/files.
3. **Teaching unlock & session attribution**: four-digit PIN plus activated shift, eligible teacher/period and shared guess limits → revocable, one-controller grant. Reuse existing TeachingSession, protected materials, annotations and Class Memory without impersonating Django users.
4. **Timed ending and adjacent borrowing**: server enforces end, idempotent memory finalization, notices/coordinator policy for +5/+10, shift handoff, crash recovery and negative cross-account/cross-class tests.
5. **React classroom/coordinator UX and browser pilot**: genuine class login, QR, remaining-teachers list and per-period teaching desk; private PIN messaging in institution channel after channel access design.

The issue and architecture specification remain the canonical checklist; this file documents what is actually staged in code.
