# Kakshya security engineering — phase 1, account and recovery boundaries

Baseline: `b9f57b92df15545844b34823e59c7be8d6a27a04` (notes-only reader).
Scope: repository source review, isolation tests and a staged hardening patch.
No live database, production environment, or real accounts were changed. This
is not an independent penetration test or production security certification.

## Threat model

Kakshya has students, independent teachers, institution teachers, institution
owners/coordinators and platform staff. One teacher may teach in several
institutions and on personal classes. A shared classroom board is a separate,
short-scoped device identity, not a personal authenticated browser. Assets include
account credentials, verified recovery addresses, daily PINs, board grants,
teaching materials, class memory, student details and administrator capabilities.

Trust boundaries: public browser/edge → Django API; account → institution/class;
personal account → shared board; private file → authorized viewer; application
→ PostgreSQL, Redis, email transport and object storage. Every access decision
must remain enforceable on the server, independent of UI visibility.

## Findings and changes

| Area | Source observation | Phase 1 result |
|---|---|---|
| Password recovery | Token verification and password update were not serialized. Invalid UUIDs or non-object JSON could raise errors. | Strict payload bounds, account row lock, token verification inside the transaction, 30-minute expiry, repeat rejection. |
| Reset mail | A first request could send another mail whenever the IP budget allowed, and transport failure could expose different responses. | Atomic shared-cache delivery reservation per normalized verified destination, two-minute cooldown, generic delivery response, sanitized warning. |
| Login identity | Missing-account branch skipped password hashing; inactive-account branch could hash twice. | One dummy hash for an unknown login; avoid the unnecessary second check for an inactive account. Existing valid-credential flow retained. |
| Password change | Authenticated password guessing lacked its own scoped rate limit; input coercion and stale account objects could cause unexpected processing. | Bound credential fields, add account-scoped change-password rate limit, reload and lock account before verifying current password. |
| Recovery link | New reset credentials were in the URL query. | Send fragment links; browser accepts fragment and existing query links and removes credentials from its address/history. |
| Cache privacy | Authentication responses did not consistently specify non-storage. | No-store headers on auth API responses including validation, permission and CSRF failures. |
| Classroom access and materials | Repository already has scoped board permissions, atomic PIN attempt budgets, resource visibility checks and private storage response controls. | Selected existing regression suites rerun; no weakening or redesign in this patch. |

No schema migration. Existing reset tokens older than 30 minutes are now expired.
The two-minute destination cooldown intentionally stays generic, including after
transport failure. Recovery on an unknown or unverified email still does not
send a reset link. Regular sessions become invalid after a successful reset
through Django's password-derived session authentication hash. This does not
claim that separately scoped classroom grants are automatically revoked.

## Verification

- Authentication suite on disposable SQLite: 59 total, 58 passed, one
  PostgreSQL-only concurrency test skipped.
- Disposable PostgreSQL: 63 passed across auth hardening, private media,
  library attack matrix, portable PIN, independent classroom board, PIN races
  and personal/institution teaching boundary. The new race test requires one
  success and one rejection for two simultaneous reset submissions.
- Frontend: 736 tests passed and Vite production build completed.
- Representative secure Django configuration: deployment check passed; no
  model migration drift. This is not a check of current live Railway variables.
- No production traffic, external mail or cloud storage was used.

## Release requirements

1. Review the branch and run CI, including PostgreSQL and browser checks.
2. Publish the reset reader **before** the backend starts sending fragment
   links. The reader still accepts old query links so this is backward
   compatible. If independently rolling back the frontend, restore the
   compatible link sender first. Do not send new fragment links to old clients.
3. Verify production Redis and its failure behavior; the destination cooldown
   is only distributed when the cache is shared. Confirm legitimate school
   networks do not hit unintended limits, monitor deliveries, and verify that
   a successful reset invalidates the former account session.
4. Confirm existing teaching-material backups and persistent private storage
   before any backend redeployment.

## Remaining security gates

- **Priority 0 — production infrastructure:** verify secrets, TLS/HSTS, exact
  host/origin allowlists, trusted proxy configuration, private Redis,
  persistent private media storage, backup restoration and operational alerting.
- **Priority 0 — rate-control architecture:** DRF IP scopes need an explicitly
  verified proxy/edge identity policy. The existing login pair budget counts
  failures *after* password hashing, so it is not a CPU-exhaustion guard. Do not
  blindly trust request-supplied forwarding headers or set a proxy-wide low
  limit that locks an entire school out. Design edge limits and challenge
  escalation with shared NAT and account-targeted attacks in mind.
- **Priority 1 — identity:** privileged-account MFA/passkeys, session/device
  management and a tested incident recovery procedure covering active board
  grants and portable PINs. Password reset does not yet guarantee revocation
  of separate board capabilities; address that without losing unsaved work.
- **Priority 1 — enumeration:** reset email delivery remains synchronous; a
  mail provider can cause timing differences despite consistent HTTP replies.
  Registration/resend provider-outage response asymmetry also needs review.
  Use a durable queue/outbox for mail, without exposing PII in logs, and test
  across known, unknown and unavailable accounts.
- **Priority 1 — tenancy:** exercise authorization matrices across every role
  and class/institution, including changes to membership, entitlement,
  downloadable resources and saved lessons. Expand coverage for cross-account
  and cross-tenant write paths, not just UI routes.
- **Priority 1 — files:** verify content type, upload/processing restrictions,
  malware scanning policy, private object access and lifecycle; isolate heavy
  conversion workers. Verify shared-device cache/draft handling without
  automatically deleting the only copy of unsaved teaching.
- **Priority 2 — delivery security:** recurring dependency, secret and image
  scanning, review failing CI gates, staged deployment and rollback,
  security event logging with redaction, alert ownership, recovery exercises
  and independent authorized penetration testing.

References: OWASP Authentication and Forgot Password Cheat Sheets:
https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html
