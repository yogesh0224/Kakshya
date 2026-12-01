# KEOP production configuration review — 2026-12-01

Baseline c6d6c12f0ae473b9e27b6f7314f7919b00cc16ce. Verified source/frontend 143 standalone Python + 646 frontend; local schema/institution/teaching diagnostics pass, active board sample empty. Local synthetic runtime parity and original storage bounded baseline pass. No live application deployment established. Connected Railway read-only inventory showed a single PostgreSQL 18 service (one replica, 500 MB mounted volume) and another project with detached volume. No API or Redis visible. Neither database mapping nor actual invoices/backup coverage established. No provider or data changes.

## Configuration-only gate

New command checks effective Django settings for a full institution pilot: DEBUG off, reasonable secret shape and distinct PIN pepper, explicit host allowlist, HTTPS cookies/redirect/HSTS, trusted frontend origin and HTTPS CORS, PostgreSQL non-placeholder password, both classroom flags, configured Redis URL, S3 private-storage settings or explicit media root, SMTP configuration. These are conservative shape checks, NOT entropy, origin ownership, TLS, persistence, ACL, connectivity, delivery or worker proof. Custom email backends and other valid deployments require explicit review. Local DEBUG/LocMem/console email are expected REVIEW; do not change working development settings to pass. The report contains fixed statuses only, no values. It does not call database/cache/storage/email or Django system/migration checks. Django startup may fail on existing invalid settings before this command runs; do not share raw secret-bearing error output. Always release HOLD.

    python backend\manage.py keop_deployment_config

Use existing Python environment and current local configuration first. Exit 0 PASS_CONFIGURATION_ONLY; nonzero HOLD. Repeat on a reviewed target environment only once authorized. No production secrets in Git or chat. Eight pure tests added, expected 151 standalone Python / 646 frontend. No runtime logic change; tests not executed here.

## Packaging and host contract (OPEN, not a deployment instruction)

Repository backend/requirements.txt installs Django, DRF, PostgreSQL driver, Redis and storage clients but does not declare a production WSGI server; no checked-in production launch configuration. Existing backend README uses runserver for development. Actual host may supply its own server; this is an unresolved reproducibility gap, not evidence that a live service runs runserver. Choose target host first, then pin a reviewed supported WSGI server and a reproducible build/start command, bind assigned port, establish a safe health check and static admin asset delivery. Do not auto-migrate during startup or expose private media as static. No new dependency, startup command, Docker runtime image or provider config chosen in this slice.

Cloudflare historical proxy docs establish intended same-origin API routing, not current deployed configuration. Verify frontend/backend exact artifact refs and target API mapping before rollout, no secrets or public exposure. Confirm target TLS/proxy trust and browser cookies, database TLS/role/actual schema, Redis shared-state behavior, private storage persistence, SMTP delivery and backup schedules. One approved candidate and previous rollback artifact; no production writes, migrations, service creation or deployment until separate owner approval. Prior locally verified candidate remains evidence for unchanged application behavior, but new exact-head source verification needed for this diagnostic increment.

## Unresolved gates
Active board and D01–D15, current-head isolated Django/PostgreSQL and Redis tests (no new DB authorized), native device and long lesson, current provider inventory/billing/capacity, actual backup/restore, protection and explicit release approval. Do not delete detached volumes or change replica counts. Release HOLD.
