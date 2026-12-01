# Backend deployment packaging — 2026-12-01

Base 870046c861a4d89e8124a5d46859bdbe1a3b3c90; owner reports 151 Python/646 frontend and build pass, raw Docker log not supplied. Local production diagnostic HOLD as expected, 3/14 configuration checks pass. Actual deployed application host unconfirmed; no new database or production service authorized. This is a provider-neutral Linux backend image candidate, not a live deployment.

Add separate requirements-production.txt with Gunicorn 27.0.1 and WhiteNoise 6.12.0 (PyPI releases verified 2026-12-01); existing local requirements/settings untouched. Upstream Django and other dependencies remain ranged, base tag mutable: exact source archive is NOT byte-reproducible dependency lock, SBOM/vulnerability scan and immutable base digest remain release tasks. Image allowlists backend code from committed archive; never build from dirty directory or copy .env/media. Build installs dependencies over network; static collection and boot smoke use network none. Non-root UID/GID 10001, read-only application files, no writable media volume provisioned. Build static collection uses isolated dummy database backend, no test DB creation. Runtime entrypoint forces production settings, requires existing configuration gate, then execs one sync Gunicorn worker (60s timeout / 30s graceful), no access log. No automatic migrations. No production capacity claim; worker sizing, uploads/streaming/timeout behavior must be measured. Platform PORT defaults 8000. Gunicorn forwarding scheme header trust disabled; Django proxy setting only after verification of actual trusted proxy stripping. Production-only /healthz GET/HEAD process liveness no DB/cache check; HTTPS redirect exemption limited to that path. Cookie-bearing health requests can still traverse normal session middleware; use anonymous platform probe. WhiteNoise serves collected static admin assets, not private media. No new public file paths or changes to authorization. Existing startup guard is conservative configuration-shape only. If HOLD, stop rather than weakening production settings.

## Verify locally from repository root (CMD)

    git rev-parse HEAD
    python -B scripts\docker_verify.py
    python -B -m scripts.docker_backend_verify

Expected standalone 157 Python / 646 frontend; six source tests authored. Separate backend build runs actual Gunicorn entrypoint in offline build container with synthetic config, localhost probe (no host port), admin CSS response, HTTP redirect, media route denial and HEAD liveness. PostgreSQL/Redis/SMTP unreachable port 1; no service or database created. Test settings not persisted as image ENV; smoke command is not a deploy. Expected BACKEND_PACKAGE_PASS plus wrapper PASS backend package/offline smoke only. No live API/DB/Redis integration or browser testing. New tests and image not executed by assistant. If build fails send relevant output; do not use real credentials to make smoke pass.

## Pending

Target service mapping, production settings/secret transport, private media mount or bucket, actual shared Redis and TLS, role/schema/backup and restore, CI or approved isolated tests, actual native classroom and performance, rollout/rollback artifact and protection. No deploy, provider configuration, migrations, new database, worktree or main merge. Release HOLD.
