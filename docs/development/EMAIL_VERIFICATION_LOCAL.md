# Email verification — local development and safe migration

**Status:** Staged only on `integration/manage-validation-20261105`, NOT merged into `main`.
Do **not** deploy or migrate any production database from these instructions.

## What changed

- New email/password signups **do not log in**. Django creates an inactive user
  and a matching `EmailVerificationState` row, sends an expiring, single-use
  proof to the supplied email, and returns HTTP 202 with a neutral message.
  An existing email returns the same neutral 202 without exposing account data.
- The link opens `/auth/verify-email#token=...`. Fragment tokens are not sent
  to the Vite/Cloudflare HTTP server or included in Referer headers. The SPA
  clears the fragment and POSTs the token with a CSRF header.
- A successful proof activates only that signup and **does not create a session**.
  The user then signs in normally. Invalid, expired, replayed or superseded
  links fail. Resend rotates the nonce; limits: 5/hour per client IP by default
  and 2 minutes per account (adjustable).
- Existing Django users and institution-created accounts remain usable, even
  without an email; their addresses are *not* silently marked verified.
  To verify an existing address, sign in, go to Settings → Profile, and select
  **Verify my current email**. The signed-in original account must be present
  when confirming an existing or replacement email.
- Changing a sign-in email requires the current password, then verification of
  the new address. The previous sign-in/recovery email remains unchanged until
  confirmation; the verified state is bound to the exact current address.
  After confirmation, Kakshya attempts to notify the previous address.
- Password-reset emails are sent **only to verified current email addresses**.
  For an existing unverified account that has lost its password, use an
  administrator-assisted recovery procedure; users who can still sign in
  should verify their address proactively. Admin-managed no-email accounts
  keep the temporary-password-change workflow.

**Out of scope:** Google OAuth, proving school/teacher membership, spam
classification, guaranteeing a recipient is human, production email delivery
provider selection, and automatic account linking.

## Local Windows CMD — before touching the existing PostgreSQL database

From `C:\Users\PC\Desktop\Kakshya`, preserve any uncommitted work.
If already on your review branch:

```cmd
git branch --show-current
git status --short
git fetch origin
git switch review-manage
git pull --ff-only origin integration/manage-validation-20261105
```

If `review-manage` does not exist, use a new worktree/branch from the
integration remote branch without overwriting your other testing worktrees.
**Do not** use `git clean -fd` or `git reset --hard`; preserve local backups
and untracked files.

New migration: `authenticate.0008_email_verification_state`. It adds a **new
table**, not columns to the existing user table, does not backfill legacy
accounts, and does not contain a destructive migration operation. Still,
applying it modifies persistent PostgreSQL schema.

Read-only inspection:

```cmd
python backend\manage.py showmigrations authenticate
python backend\manage.py migrate --plan
```

Back up and verify the **actual** configured PostgreSQL database before any
migration. Use the installed PostgreSQL tools, e.g.:

```cmd
"C:\Program Files\PostgreSQL\18\pgAdmin 4\runtime\pg_dump.exe" -h 127.0.0.1 -p 5432 -U kakshya -d kakshya -Fc -f "%USERPROFILE%\Desktop\kakshya_before_auth0008.dump"
"C:\Program Files\PostgreSQL\18\pgAdmin 4\runtime\pg_restore.exe" -l "%USERPROFILE%\Desktop\kakshya_before_auth0008.dump" > NUL && echo Backup archive readable
```

Adjust the host, role, database and tool path to your own `backend/.env`.
Preserve file uploads separately from the configured `MEDIA_ROOT`. Check that
the dump is nonempty and readable. **Do not submit this backup or secrets to
GitHub or ChatGPT.**

Only after backup verification and your explicit local approval:

```cmd
python backend\manage.py migrate authenticate 0008_email_verification_state
python backend\manage.py showmigrations authenticate
python backend\manage.py check
```

The new Django views require the new table on every authenticated `/me/` or
login response, so the schema must be updated **before** starting the modified
backend against the existing database.

## Local email delivery and manual browser tests

Configure `backend/.env` (untracked, local only):

```dotenv
FRONTEND_ORIGIN=http://localhost:5173
DJANGO_EMAIL_BACKEND=django.core.mail.backends.console.EmailBackend
DJANGO_DEBUG=1
```

Local `console.EmailBackend` **prints** the link into the Django CMD window;
it does not send real email. Do not paste links or tokens into chat.

In separate CMD windows, start:

```cmd
python backend\manage.py runserver 8000
npm run dev
```

Verify:

1. Sign up with a **new** test email. The browser must show Check your email,
   not automatically enter `/app`. Login should say verification is required.
2. Copy the `/auth/verify-email#token=...` link from the Django terminal.
   Open it in the browser within 30 minutes; success appears, **then** log in.
3. Reopen the same link: it must fail. Request a resend before using a link:
   the older link must fail. Repeated resends should respect cooldown.
4. Test wrong password and invalid email: neither should authenticate.
5. Sign in with an existing user; classrooms/permissions must still work.
   Under Settings → Profile, verify an existing email to enable email recovery.
6. Request a change to the signed-in email. Until the new link is confirmed,
   `/api/auth/me/` and login use the **old** email. Open the new-email link in
   the same account session, then verify the replacement email takes effect.
7. Test a managed learner with no email. Username/password and the required
   managed-password-change flow must still work.

## Automated checks without using the persistent PostgreSQL database

```cmd
python scripts\no_db_verify.py
python -m unittest discover -s tests -p test_no_db_verify.py -v
npm ci
npm run check
```

Django's test runner needs a disposable DB. On Windows CMD, set **only the
test command** to SQLite (Django uses a disposable test database; it does not
migrate the live PostgreSQL database):

```cmd
set "KAKSHYA_DATABASE_BACKEND=sqlite"
python backend\manage.py test authenticate.test_email_verification authenticate.test_profile authenticate.tests authenticate.test_dev_origins
set "KAKSHYA_DATABASE_BACKEND="
```

Do not use `python backend/manage.py test` while pointing to persistent
PostgreSQL without a verified isolated test-database setup. GitHub Actions
runners have recently failed without executing steps, so local results must
be recorded rather than assuming CI is green.

## Production release gates (NOT authorized)

- Configure working transactional email, verified sender/DNS, rate-limiting
  cache shared across workers, and correct `FRONTEND_ORIGIN`.
- Review email-body wording and token handling, support recovery for legacy
  users who cannot sign in, and validate actual frontend/backend CSRF and
  cookie behavior in production-like HTTPS.
- Back up production DB and files, inspect migration plan, execute isolated
  backend/browser suites, and obtain an explicit release authorization.
- The GitHub integration branch may generate automatic **preview** builds on
  push. None of this authorizes merging to `main`, promoting a preview or
  running Railway/production migrations.
