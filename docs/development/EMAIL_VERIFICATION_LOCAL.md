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


## Real inbox delivery during local testing (optional)

### Himalayan Host cPanel mailbox (Kakshya's current sender)

For the sender `no-reply@kakshyaa.com`, an existing Himalayan Host
**cPanel Email Account** can be used as Django's SMTP sender; a separate
transactional provider is not required just to test local inbox delivery.

Log into Himalayan Host's cPanel and go to **Email → Email Accounts**.
Beside `no-reply@kakshyaa.com`, click **Connect Devices**; then look under
**Mail Client Manual Settings → Secure SSL/TLS Settings (Recommended)**.
Copy the **Outgoing Server** hostname exactly as displayed. Depending on
the hosting SSL certificate, the correct value can be a server hostname
rather than `mail.kakshyaa.com`. Do **not** use the separate
Business/Enterprise mailhostbox.com endpoints unless that is the specific
email product assigned to this mailbox.

The owner confirmed that cPanel lists **Outgoing SMTP server
`mail.kakshyaa.com`, port `587`**. Assuming that port supports STARTTLS
(the usual secure configuration for 587), use this in your **private local**
`backend/.env`:

```dotenv
DJANGO_EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend
EMAIL_HOST=mail.kakshyaa.com
EMAIL_PORT=587
EMAIL_HOST_USER=no-reply@kakshyaa.com
EMAIL_HOST_PASSWORD=YOUR_CPANEL_MAILBOX_PASSWORD
EMAIL_USE_TLS=1
EMAIL_USE_SSL=0
EMAIL_TIMEOUT=15
DEFAULT_FROM_EMAIL=Kakshya <no-reply@kakshyaa.com>
FRONTEND_ORIGIN=http://localhost:5173
```

If cPanel's security details say something other than STARTTLS for 587,
confirm the encryption method with Himalayan Host first. Do not turn off
TLS certificate verification or use `EMAIL_USE_TLS=0` just to force an
insecure connection. Restart Django after updating `.env`. Test sending
with the `send_mail` command below to an inbox you own. Receiving the
message (not just an SMTP return value of 1) confirms delivery.

In **cPanel → Email Deliverability**, review the `kakshyaa.com` SPF,
DKIM and DMARC records and fix any warnings using the domain's actual DNS
hosting provider. Do not overwrite existing SPF/DKIM/DMARC records
blindly. Also check Himalayan Host sending quotas and shared-host
deliverability before using this mailbox for larger-scale transactional
email; managed transactional SMTP may be preferable at scale.

The password is **the individual cPanel mailbox password**, never the
cPanel administrator password, and it must not be committed or sent here.


The default `console.EmailBackend` deliberately prints emails in Django's
terminal. To receive them in a *real inbox*, first create a transactional
email account with a provider such as Brevo or Resend, verify a domain you
control, and configure the provider's sender-authentication DNS records (including
DKIM, and appropriate SPF/DMARC policy). Kakshya's sender address is
`no-reply@kakshyaa.com`, but the sender domain must also be authenticated
with your chosen SMTP provider before real delivery can be relied on.
Creating a mailbox alone is not enough. A `@kakshya.local` sender is
intended only for console/development mail.

For example, if using **Brevo SMTP**, place the following in your private
`backend/.env`, using the actual SMTP login and **SMTP key** from Brevo
(not the Brevo API key):

```dotenv
DJANGO_EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend
EMAIL_HOST=smtp-relay.brevo.com
EMAIL_PORT=587
EMAIL_HOST_USER=replace-with-brevo-smtp-login
EMAIL_HOST_PASSWORD=replace-with-brevo-smtp-key
EMAIL_USE_TLS=1
EMAIL_USE_SSL=0
EMAIL_TIMEOUT=15
DEFAULT_FROM_EMAIL=Kakshya <no-reply@kakshyaa.com>
FRONTEND_ORIGIN=http://localhost:5173
```

Alternatively, **Resend SMTP** uses `EMAIL_HOST=smtp.resend.com`,
`EMAIL_PORT=465`, `EMAIL_HOST_USER=resend`, an API key as
`EMAIL_HOST_PASSWORD`, `EMAIL_USE_TLS=0` and `EMAIL_USE_SSL=1`.
Do **not** enable TLS and SSL together.

Restart Django after changing `.env`. From `backend\`, test basic
delivery to an inbox you control (replace the example address):

```cmd
py manage.py shell -c "from django.core.mail import send_mail; from django.conf import settings; print('Messages accepted for sending:', send_mail('Kakshya local SMTP test', 'Testing actual inbox delivery', settings.DEFAULT_FROM_EMAIL, ['your-own-inbox@example.com'], fail_silently=False))"
```

A return value of `1` means SMTP accepted the message for sending;
**check the actual inbox** (and spam/junk folder) to confirm delivery.
If sending fails, inspect SMTP credentials, verified sender/domain and network
restrictions. Your local verification link still points at
`http://localhost:5173`, which must be opened on the computer running Vite;
it will not work from another person's device.

Never commit `backend/.env`, SMTP passwords, API keys, verification
tokens, or email messages containing tokens. For a local-only test, keep
`DJANGO_DEBUG=1` and don't expose your server to the public internet.

## Temporary mailbox mitigation

Email verification establishes **inbox control at that moment**, not that
the mailbox is permanent, that the person is real, or that a teacher belongs
to a school. A temporary mailbox may receive a valid link.

Kakshya has an optional domain-based denylist for signup and sign-in email
changes. Set `KAKSHYA_EMAIL_BLOCKED_DOMAINS` in `backend/.env` to a
comma-separated, operator-reviewed list of **known disposable domains**;
for example, `mailinator.com`. Both the configured domain and its
subdomains will be rejected. The default is empty to prevent unintended
exclusion of students with unusual school or legitimate personal domains.

The list is **not comprehensive**. Keep it updated, measure false positives,
and offer appeals/alternate enrollment rather than treating it as infallible.
Additional protections should include registration/IP rate limits, signup
abuse monitoring, appropriate CAPTCHA or challenge at suspicious traffic
levels, and administrator/institution approval before granting teaching or
staff privileges. Do not grant trusted status solely because the email
domain looks educational. Evaluate any external email-risk service's privacy,
accuracy, operational and cost implications before using it.
