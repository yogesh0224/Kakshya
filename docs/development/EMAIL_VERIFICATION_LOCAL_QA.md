# Email ownership verification — local development checklist

**Scope:** `integration/manage-validation-20261105` only. Do not merge this integration
branch into `main`, deploy, or migrate a production database as part of local QA.

## What changed

- Email/password signup does not create a session. It creates an **inactive**
  user and an `EmailVerificationState` record and emails a signed link.
- Only a valid, unexpired, single-use token for the **exact address** may
  activate that user. Confirmation does not sign the browser in.
- Signup does not disclose whether an address already belongs to an account.
  New links rotate a random nonce; earlier links are invalidated.
- An existing active user (including institution-managed accounts without an
  email address) remains able to sign in without a verification backfill. Such
  an account is **not automatically marked verified**. An existing user with an
  address can request verification while signed in.
- Changing an account email requires the current password, followed by proof
  of ownership of the new address **while signed in to the original account**.
  The existing login/recovery email stays unchanged until successful proof.
- Password-reset mail is sent only to an address actually verified for that
  account. A legacy account may need to sign in and verify its current address
  before it can use emailed password reset.

## Before touching your local PostgreSQL

The feature adds `authenticate/migrations/0008_email_verification_state.py`,
which **creates a new table**. No existing user or classroom rows are
intentionally modified, and no old account is automatically marked verified.

Inspect but **do not apply** the migration until you have a verified backup
of the exact PostgreSQL database used by Django, have preserved relevant
uploaded media, and approve the schema change:

```cmd
python backend\manage.py showmigrations authenticate
python backend\manage.py migrate --plan
python backend\manage.py check
```

After taking and checking the backups, if you explicitly approve updating the
local database, the targeted migration is:

```cmd
python backend\manage.py migrate authenticate 0008_email_verification_state
```

Never run `flush`, `migrate --fake`, `reset`, `git clean`, or
database-backed Django tests against the existing PostgreSQL database.

## Test safely without touching PostgreSQL

Use an **isolated SQLite test database**, not your persistent Kakshya
PostgreSQL database, for the Django integration assertions:

```cmd
cd /d C:\Users\PC\Desktop\Kakshya
set "KAKSHYA_DATABASE_BACKEND=sqlite"
python backend\manage.py test authenticate.test_email_verification authenticate.tests authenticate.test_profile --noinput
set "KAKSHYA_DATABASE_BACKEND="
```

The override is set only in this CMD session; it is cleared afterward.
These tests create Django's disposable SQLite test database. Check that the
test runner reports tests actually executed (not zero tests). For a quick
frontend check:

```cmd
npm ci
npm run check
```

## Manual end-to-end local signup

Once the **local** PostgreSQL migration is applied and Django is running,
start Vite in another CMD terminal. Your development email backend defaults to
`django.core.mail.backends.console.EmailBackend`: it prints verification
emails in the **Django terminal** instead of delivering real mail.

1. Visit `http://localhost:5173/auth/register` and use a **fresh test email**
   you control. Submit a unique password. You should be sent to "Check your
   email", **not** logged into Kakshya.
2. Locate the emitted email in the Django terminal. Open its full
   `http://localhost:5173/auth/verify-email#token=...` link in the browser.
   Do not share or commit the secret token.
3. After confirmation, sign in with the test account. Before confirmation,
   the correct password must not grant access to protected APIs or classes.
4. Try opening the link again: it should be rejected. Resend a link, then
   confirm that an older link cannot be reused. Excessively repeated resends
   should be throttled/cooldown-limited.
5. Test a **previously existing** account, without changing its permissions or
   data. It should still sign in; email proof is *not* fabricated for it.
6. To test an email change, sign in to a test account, request a new email,
   check that the old email remains active, and open the new-email link
   **in that original signed-in browser session**. The address should change
   only after confirmation.

For actual email delivery outside local development, a transactional SMTP/API
provider must be configured (with credentials held outside Git). Google
sign-in is a separate future feature; it is **not** enabled by this work.

## Known limits and release gates

Local console email proves the flow works, **not deliverability**. The
shared-cache throttles need an appropriate shared Redis backend for
multi-worker environments. A verification link proves inbox control at the
moment of verification; it does not prove real-world identity, school
membership, or eligibility for teacher/admin privileges.

Before any deployment: review legacy password recovery, transactional email
provider setup, HTTPS/CSRF/session settings, production migration/backup plan,
real browser acceptance, and GitHub Actions failures with no assigned runner.
