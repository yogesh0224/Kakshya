# Production-hardening batch 1 (2026-10-30)

## Phase 1 authentication/session hardening — staged 2026-11-07

This batch is on `integration/manage-validation-20261105`, **not merged or
deployed**. It does not modify production users, PostgreSQL or class memories.

- All real sign-in, signup, password changes, password resets and managed
  account actions must use Django. The old browser-local credential mutation
  exports now fail closed. A legacy demo-only student enrollment dialog may
  therefore show a server-account instruction; a Django class uses the
  server-backed enrollment dialog.
- The old browser-only `auth-accounts:v1/v2` password fields and
  `auth-reset:v2` request are removed when the updated app loads. Nonpassword
  account metadata, custom membership records, class drafts and lesson files
  are left intact. **If any real users still rely on browser-only accounts,
  migrate/provision them in Django before deploying this change.** Browser
  plaintext passwords are not safe recovery credentials.
- `auth-session:v2` stores only a nonsecret account ID hint; older cached
  names, role flags and email fields are stripped at startup. The SPA does not
  grant authenticated access until `/api/auth/me/` confirms the HttpOnly
  Django cookie. Other tabs discard their verified UI state on logout/account
  switch.
- Django session TTL defaults to 12 hours (`KAKSHYA_SESSION_TTL_SECONDS=43200`).
  Login records a server-side timestamp and middleware enforces its maximum
  age, including when other activity changes session data. Existing sessions
  without a timestamp begin a bounded grace period on first use. Full account
  sessions must **not** be considered appropriate permanent access on shared
  classroom boards.
- If Django is unreachable, the SPA must not display a fake sign-out button:
  clearing a browser hint cannot revoke an HttpOnly server session. The
  restricted connection-error screen remains until the server can be reached.

Validation before any release: `npm run check`, `python backend/manage.py check`,
auth/session tests in an **isolated test database**, browser verification of
login, logout, expiration and reload with forged localStorage, a shared-browser
account-switch check, and a no-loss check on unsaved Class Memory drafts.
Do not use `localStorage.clear()` to test this; it would erase unrelated
offline data. Other personal-profile and classroom metadata caches still need
their own privacy review.


This batch intentionally does **not** declare the application production-ready.
GitHub Actions runner provisioning may still be blocked (see issue #234);
do not treat failed-to-start workflows as successful test results.

## Per-teacher material ownership

A classroom may have multiple teachers, but **each teacher can access only
their own uploaded files and links** through class resource lists, direct
resource/detail/download/preview/media APIs, and teaching endpoints.
The `class-visible` flag means **shared with enrolled students**, not
shared with co-teachers. Old saved lessons containing another uploader's
materials are redacted at the read boundary without rewriting their immutable
history. Co-teachers cannot read or modify each other's teaching sessions or
private bookmarks. Institution owner/coordinator/manager oversight is a
separate explicitly authorized administrative workflow.

Private offline resource bytes are cached per signed-in account and cleared
on sign-out; the previous shared resource cache is not used for authenticated
files. Retest on a fresh browser session and ensure both Django and Vite
servers run the latest code. Class-wide student materials remain accessible
to students when explicitly shared.

## Changes

- Django defaults to `DJANGO_DEBUG=0` unless explicitly opted into local
  development with `DJANGO_DEBUG=1` in `backend/.env`. With debug disabled,
  startup refuses a missing or known placeholder secret. The checked-in
  `.env.example` retains the local development opt-in.
- Production mode defaults to HTTPS redirects, secure session/CSRF cookies and
  a one-hour HSTS policy. Do not enable HSTS preload or all subdomains until
  every relevant domain is HTTPS-only.
- If TLS terminates at a proxy, set `DJANGO_TRUST_PROXY_SSL_HEADER=1` only
  if that trusted proxy **removes inbound X-Forwarded-Proto** and rewrites it.
  Otherwise, Django may accept spoofed scheme information.
- Backend password changes now refuse reuse of the current password.
- Anonymous registration, login and password reset endpoints have scoped
  per-IP DRF throttles (429 when exceeded); rates are configurable via
  `KAKSHYA_AUTH_*_RATE` environment variables. These rates need tuning.
  **LocMemCache is per process**, so configure a shared cache for real
  multi-worker deployment and add edge-level/account-level abuse protection.
- Classroom session starts lock the classroom row transactionally. A partial
  unique database index allows only one active session per classroom.
- Uploads now require format signatures, and PPTX ZIP entries are inspected for
  expansion, path, count, compression and XML limits before parsing or serving.
  PDF preview page counts and embedded PPTX media responses are bounded.
  These are defense-in-depth controls, not full malware scanning or parser
  process isolation; valid but complex source documents still need staging tests.
- The frontend does not discard its browser identity when server logout fails;
  both user and admin menus display an error and allow retrying.

## Migrations: check existing live data first

The new constraint may fail to install if a database already contains multiple
active teaching sessions for the same classroom. Check and resolve those
sessions **manually**, preserving legitimate lesson history, before migration:

```sql
SELECT classroom_id, COUNT(*)
FROM teaching_teachingsession
WHERE status = 'active'
GROUP BY classroom_id
HAVING COUNT(*) > 1;
```

If the query returns rows, inspect the affected lessons with their teachers.
End incorrect/stale sessions using the normal workflow before running migrate.
Do not blindly delete old rows or teaching memories.

## Local verification (PostgreSQL recommended)

From the repository root with your local backend environment set:

```bash
npm ci
npm run check
python -m pip install -r backend/requirements.txt
python backend/manage.py check
python backend/manage.py check --deploy
python backend/manage.py makemigrations --check --dry-run
python backend/manage.py migrate --noinput
python backend/manage.py test authenticate teaching classrooms operations
```

Try manually: managed-password change with the same password must return 400;
a second simultaneous lesson start must not create another active lesson;
logout when Django is unavailable should show a retry error and keep the
browser identity; after reconnecting, logout must clear it.

## Production settings checklist

Set `DJANGO_DEBUG=0`, a random `DJANGO_SECRET_KEY` (at least 50 characters),
`DJANGO_ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS`, and `FRONTEND_ORIGIN`
for the real HTTPS hostnames. Configure TLS, a trusted reverse proxy,
persistent storage, external email, database backups, health checks and
observability. Production settings should pass:

```bash
python backend/manage.py check --deploy
```

The local browser CI explicitly sets HTTPS redirects and secure cookies off
because it runs Django on loopback HTTP. **Do not copy that CI override to the
production environment.** CI also raises throttling limits to avoid its shared
loopback IP exhausting a scope; the backend test separately verifies a 429.
Distributed rate-limit storage, account-level abuse protections, file-content
validation, robust production deployments and remaining audit items are still
outstanding.
