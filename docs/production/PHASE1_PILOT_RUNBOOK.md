# Phase 1 — security and production pilot runbook

**Status:** In progress. Tracker: [#248](https://github.com/yogesh0224/Kakshya/issues/248). Roadmap: [#252](https://github.com/yogesh0224/Kakshya/issues/252).

This runbook describes required operational checks; checking in a template does **not**
mean the live service has been configured or verified. Keep development overrides
out of production. Coordinate with the operator responsible for DNS, hosting,
PostgreSQL, Redis, email and backups.

## 1. Validate the code locally before deployment

From the repository root, with PostgreSQL started and `backend/.env`
configured for **development only**:

```bash
python -m pip install -r backend/requirements.txt
python backend/manage.py check
python backend/manage.py makemigrations --check --dry-run
python backend/manage.py migrate
python backend/manage.py test classrooms.test_notifications classrooms.test_class_lookup_throttling
python backend/manage.py test authenticate classrooms teaching operations
npm ci
npm run check
```

On Windows, PostgreSQL test database creation may fail if the local
`POSTGRES_USER` role lacks `CREATEDB`. See
[Windows / PostgreSQL test database permissions](../development/LOCAL_POSTGRESQL.md#running-django-tests-without-database-creation-permission)
for a disposable SQLite smoke test and a separately verified local PostgreSQL
test run. Do not elevate the production database role.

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

GitHub issue [#234](https://github.com/yogesh0224/Kakshya/issues/234)
tracks CI runner-provisioning failures. Recent workflows showed no assigned
runner and no executed steps: do **not** count these as passed tests.

Repository administrators should:

1. Inspect GitHub Actions settings, available runner quotas/billing and job
   initialization errors. Execute a minimal job and confirm an assigned runner
   and **actual checkout/test steps**.
2. Re-run the backend, frontend and real-browser workflows. Review artifacts,
   logs and all assertions. Do not disable checks to hide infrastructure
   failures.
3. Protect `main` with a ruleset requiring reviewed PRs and **working**
   passing checks once CI runs correctly. The branch was observed as
   unprotected at the start of Phase 1.
4. Merge security PRs only after local and CI testing; do not force-push
   over `main`.

## 6. Pilot go/no-go verification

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
