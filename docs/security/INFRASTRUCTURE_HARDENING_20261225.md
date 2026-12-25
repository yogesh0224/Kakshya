# Infrastructure hardening — 2026-12-25

## Observed Railway production inventory (read only)

- Kakshya, PostgreSQL and Redis deployments reported SUCCESS.
- PostgreSQL and Redis both have persistent volumes and no configured public
  TCP proxies. This does not establish actual connection routing, ACLs, TLS,
  database privileges or private-network isolation.
- Application service has no attached volume; no object storage bucket or
  explicit media/storage variable was listed. Existing uploaded files may
  disappear on rebuild. Do not redeploy until copies are verified and
  persistent storage is provisioned and tested.
- PostgreSQL and Redis each have zero listed backups and no backup schedule.
  External backup copies may exist but have not been verified.
- OAuth returned setting names only, not values; do not infer secret
  strength, Redis password configuration or origin allowlist from names.

## Code changes

- Unauthenticated DRF throttles no longer accept arbitrary X-Forwarded-For.
  A coordinated server-only edge secret lets the trusted Pages function
  provide the actual visitor IP, shared by account and board rate budgets.
  Without a valid assertion the connection peer is used.
- Pages proxy prevents upstream automatic redirects and rewrites only safe
  same-upstream API redirects. Both app and edge set private, no-store on API
  responses.
- Deployment configuration gate supports the project's Resend HTTPS backend
  and rejects ambiguous Redis URL options; values remain redacted.
- The rate limiter is not a volumetric DDoS defense. DRF's shared-cache
  rate limiting can still permit small bursts under concurrency.

## Release blockers

1. Verify an independent PostgreSQL backup, enable appropriate recurring
   backup retention after owner cost approval, and rehearse restoring to a
   disposable database. Never restore over production to test recovery.
2. Choose persistent private storage. Prefer a private S3-compatible bucket
   or an explicitly mounted volume, inventory current database file keys,
   back up originals and previews, copy and verify hashes and access
   controls before the first redeploy. Do not delete unmatched records or
   files; report missing objects. Verify an upload survives redeploy in
   staging. A database backup alone does not contain teaching files.
3. Review effective proxy/TLS, origins, credentials and service roles in a
   controlled environment. Configure the edge secret in both services before
   the corresponding deployment; test with real independent client networks.
4. Run Redis shared-budget regression against disposable Redis and concurrent
   requests, full backend/browser suites, Docker gate, production backup
   restore rehearsal and owner release approval. No live penetration or
   load test, no production mutations in this phase.
