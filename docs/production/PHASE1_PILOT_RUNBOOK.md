# Phase 1 — security and production pilot runbook

**Status:** In progress. Tracker: [#248](https://github.com/yogesh0224/Kakshya/issues/248). Roadmap: [#252](https://github.com/yogesh0224/Kakshya/issues/252).

This runbook describes required operational checks; checking in a template does **not**
mean the live service has been configured or verified. Keep development overrides
out of production. Coordinate with the operator responsible for DNS, hosting,
PostgreSQL, Redis, email and backups.

## 1. Validate the code locally before deployment

From the repository root, verify that the intended branch/commit is checked
out, then install dependencies and run frontend tests:

```bash
git rev-parse --short HEAD
python -m pip install -r backend/requirements.txt
npm ci
npm run check
npm audit
```

**Never run Django's test runner against the configured persistent PostgreSQL
database.** Django creates a `test_*` database when PostgreSQL is selected.
Do not grant the existing application role `CREATEDB`, create a second local
PostgreSQL database, or use `--keepdb` to work around this. The full
PostgreSQL suite is run with an **isolated, disposable PostgreSQL service**
in GitHub Backend CI. On a local machine, use the SQLite override instead.

Windows **Command Prompt** (the override applies only to this terminal):

```cmd
set "KAKSHYA_DATABASE_BACKEND=sqlite"
python backend\manage.py test classrooms.test_notifications classrooms.test_class_lookup_throttling
python backend\manage.py test authenticate classrooms teaching operations
set "KAKSHYA_DATABASE_BACKEND="
```

Linux/macOS shell (each command has a disposable SQLite test database):

```bash
KAKSHYA_DATABASE_BACKEND=sqlite python backend/manage.py test classrooms.test_notifications classrooms.test_class_lookup_throttling
KAKSHYA_DATABASE_BACKEND=sqlite python backend/manage.py test authenticate classrooms teaching operations
```

After clearing the override, only **inspect** the existing PostgreSQL
configuration and migration state:

```bash
python backend/manage.py check --database default
python backend/manage.py migrate --check
python backend/manage.py makemigrations --check --dry-run
```

These commands do not apply migrations. If the schema needs an upgrade, stop,
verify a restorable backup and migration plan, then arrange an explicitly
approved deployment; do **not** run `migrate` as part of this test checklist.
See [local PostgreSQL safety notes](../development/LOCAL_POSTGRESQL.md).

The class-notification tests cover inactive organizations, mismatched or disabled
institution memberships, revoked teaching entitlement, and denied read receipts.
Public class-code lookup is rate-limited; its test temporarily lowers the
rate to assert HTTP 429. Tests must actually execute and pass, not merely show
a GitHub Actions 'completed' badge.

## 2. Production environment and TLS

Set these as secrets/environment configuration **at the host**; do not commit
real credentials in `.env`:

- `DJANGO_DEBUG=0` and a unique, high-entropy `DJANGO_SECRET_KEY` (at least 50 characters).
- `DJANGO_ALLOWED_HOSTS=api.example.edu` with real names only; no `*`.
- `CSRF_TRUSTED_ORIGINS=https://app.example.edu` and
  `CORS_ALLOWED_ORIGINS=https://app.example.edu` if the SPA is on
  another origin. If the SPA and API are same-origin, review whether CORS is
  needed at all.
- `FRONTEND_ORIGIN=https://app.example.edu` for password-reset links.
- `DJANGO_SECURE_COOKIES=1` and `DJANGO_SECURE_SSL_REDIRECT=1`.
  `SESSION_COOKIE_HTTPONLY`, Secure, SameSite and CSRF checks must work
  in the deployed browser.
- `DJANGO_TRUST_PROXY_SSL_HEADER=1` **only if** a trusted proxy strips
  inbound client `X-Forwarded-Proto` and sets the real scheme itself.
  Otherwise leave it disabled; do not trust arbitrary internet headers.
- Enable HSTS only after HTTPS functions correctly; include all subdomains
  or enable preload only after checking **every** affected domain.
- Configure an external `DJANGO_EMAIL_BACKEND` and required provider
  credentials. The default console backend **prints reset links**; it
  must not be used to deliver production password resets.
- Use private persistent PostgreSQL and private object storage. Ensure the
  database is not exposed to the internet. The development `compose.yml`
  password and published database port must **not** be reused in production.

Run `python backend/manage.py check --deploy` with the **actual production
configuration** and investigate all applicable warnings; passing that check
is not a penetration test. Serve Django via a production-capable process
manager and TLS reverse proxy, not `runserver`. Configure request/body limits
at the edge and preserve safe authorization for file downloads.

## 3. Shared cache and abuse controls

DRF's scoped throttles use Django's default cache. When
`KAKSHYA_REDIS_URL` is unset, that defaults to per-process LocMemCache,
which **cannot enforce global limits across multiple API workers**.

For multi-worker deployment, configure a privately reachable Redis instance,
for example a managed TLS connection URL supplied as the
`KAKSHYA_REDIS_URL` secret. This branch selects Django's
`django.core.cache.backends.redis.RedisCache` when that variable is set.
Verify connectivity, timeouts, access restrictions, retention and cache
eviction behavior in staging. Avoid sharing the same Redis database with
unrelated untrusted applications.

Relevant scopes and initial defaults:

| Rate variable | Default | Scope |
| --- | --- | --- |
| `KAKSHYA_AUTH_LOGIN_RATE` | `60/min` | Anonymous login per source IP |
| `KAKSHYA_AUTH_REGISTRATION_RATE` | `30/hour` | Registration per source IP |
| `KAKSHYA_AUTH_PASSWORD_RESET_RATE` | `10/hour` | Reset request per source IP |
| `KAKSHYA_AUTH_RESET_CONFIRM_RATE` | `30/hour` | Reset confirmation per source IP |
| `KAKSHYA_CLASS_LOOKUP_RATE` | `240/min` | Public class-code lookup per source IP |

These are initial values, **not proven safe limits**. A school NAT may place
many legitimate users behind one IP, and attackers may use multiple IPs.
Add reverse-proxy/WAF abuse protection and account-aware protections for login.
Revisit the eight-hex-character class-code entropy when designing public
discovery for scale; throttling is not a replacement for strong identifiers.
Do not trust arbitrary forwarding headers for IP detection.

## 4. Private files and backups

- For a single Railway backend instance using `FileSystemStorage`, attach a
  durable volume to the backend service. Django uses
  `RAILWAY_VOLUME_MOUNT_PATH` automatically as `MEDIA_ROOT`; set
  `KAKSHYA_MEDIA_ROOT` only when files need to live in a subdirectory. Local
  development keeps using `backend/media` unless that override is set. A
  database row does not contain the uploaded bytes, so files already missing
  from the configured storage must be re-uploaded or restored from backup.
- With multiple API replicas, local `FileSystemStorage` is insufficient
  unless all instances share a durable private volume. Prefer a private
  S3-compatible bucket (`KAKSHYA_STORAGE_BACKEND=s3`) with least-privilege
  credentials, server-side encryption and lifecycle policies.
- Uploading objects to S3 **does not automatically enforce classroom access**.
  Keep authorization at the Django endpoints; do not make the bucket public
  or expose unrestricted object URLs.
- Restrict request-body sizes at the proxy. Existing Django upload checks
  provide a second layer; add malware scanning/isolation before public pilot
  for untrusted documents.
- Implement automated, encrypted, retention-controlled PostgreSQL backups
  and object-storage recovery/versioning in the hosting provider.
- Test restoration into a separate staging database and isolated storage.
  Verify memberships, annotations, committed Class Memory, and sample uploads
  after restore. Never test a destructive `pg_restore --clean` on production.

## 5. GitHub Actions, branch protection and release gates

GitHub runner provisioning issue [#234](https://github.com/yogesh0224/Kakshya/issues/234)
was resolved. Browser acceptance issue [#254](https://github.com/yogesh0224/Kakshya/issues/254)
was also resolved with an actual 32/32 Chromium/Firefox pass. **Recheck all
workflows on the final PR commit**, not just an earlier green revision. On
`317a41b`, the completed [Frontend #1037](https://github.com/yogesh0224/Kakshya/actions/runs/41292378204),
[Backend #332](https://github.com/yogesh0224/Kakshya/actions/runs/41292377977),
and [Browser #443](https://github.com/yogesh0224/Kakshya/actions/runs/41292377979)
all passed (job names: `build`, `test`, `browser-smoke`).

**Current release blocker:** `main` was observed unprotected. The private
repository rulesets endpoint returned HTTP 403 requiring an eligible GitHub
plan or making the repository public. **Keep the repository private.** See
[P0 issue #255](https://github.com/yogesh0224/Kakshya/issues/255).
The connected GitHub app lacks repository administration permission;
enforcement requires an authorized repository administrator and eligible
private-repository plan. A workflow file alone does not prevent direct pushes.

Administrator checklist:

1. Enable branch protection or an active ruleset targeting `main`, once the
   private-repository plan supports it.
2. Require a PR, at least one independent approval, dismissal of stale
   approvals, and all three successful GitHub Actions checks:
   **`build`**, **`test`** and **`browser-smoke`**. Keep required
   branches up to date; block force pushes/deletion and review bypass.
3. Verify GitHub **actually enforces** those requirements; do not count a
   draft or evaluate-only ruleset as enforcement. Obtain independent review.
4. Do not merge [PR #253](https://github.com/yogesh0224/Kakshya/pull/253)
   until all final-commit CI and the staging/backup gates in this runbook
   pass. Never force-push to `main`.

## 6. Pilot go/no-go verification

**Staging evidence must be collected by the deployment operator.** The CI
service containers are disposable and are **not** a production-like staging
deployment. No staging hostname, secrets, Redis service, object store or backup
destination has been verified as of this runbook update.

Before marking any box complete, record in
[Phase 1 #248](https://github.com/yogesh0224/Kakshya/issues/248): the
staging environment identifier (not passwords/tokens), deployed Git commit,
test date, person responsible, sanitized test outputs and any rollback needed.
Do not paste session cookies, database passwords, secret keys, password-reset
tokens or private resource URLs into issues.

- [ ] Staging login/logout, password reset, teacher-managed account and CSRF
      flows pass over real HTTPS with correct cookie behavior.
- [ ] Personal and institution permission tests pass, including revocation and
      notification access, across different accounts and browser sessions.
- [ ] File/PDF/PPTX download and preview honor visibility after sharing changes.
- [ ] Shared Redis-backed throttling works across multiple API workers.
- [ ] Backups exist and a staged restore has been successfully rehearsed.
- [ ] Logs, errors, health checks and alerts are available to an operator.
- [ ] A real browser workflow and backend integration suite execute and pass.
- [ ] Main is protected and the proposed PR is approved.

**Deployment status:** Not verified by this document. Record actual environment
name, dates, test results, and operator sign-off in issue #248 before marking
Phase 1 complete.
