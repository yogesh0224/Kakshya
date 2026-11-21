# Library and institution teacher workspace: attacker-path review

**Date:** 21 November 2026  
**Scope:** My Library (`/library`, library assets, per-class share/preview/download/delete) and institution teacher workspace (assigned classes, PIN issuance/reveal, QR/manual approval, room board boundaries).  
**Status:** draft hardening branch; source-level review, not a completed penetration test. The existing database was not connected or changed.

## Trust boundaries tested

1. A signed-in but unauthorized user guesses Library asset, class resource, teacher workspace and PIN URLs.
2. An authorized teacher forges direct API values rather than using the Library's form (link schemes, credentialed URLs, visibility and asset ownership).
3. An account switches or logs out in a shared browser while an upload, teacher PIN, scan or class fetch is in flight.
4. A school or staff operator removes and later reattaches a teacher on the same day.
5. An authenticated account repeatedly submits deliberately malformed or large files to exhaust document parsers and storage.
6. Cache or reverse proxy reuses an authenticated institutional roster, one-time password or PIN-status response.
7. A teacher controls malicious PPTX/PDF content or an external link and tries to cross the browser, file-preview and board boundaries.

## Confirmed issues and changes

| Severity | Attacker path | What was confirmed | Patch |
| --- | --- | --- | --- |
| **High** | Revoked teacher later reattached | Removing the institution role or last assigned class blocked PIN use at that moment but left the daily PIN verifier unrevoked. Explicit reattachment could restore use of the old known PIN. | Retire all active issued teacher PINs on institution removal (school or platform staff) and last-class unassignment, increment generation, audit each revocation, lock institution before issuance eligibility checks. |
| **High** | Shared browser, account change | Library held resource names and pending upload/share results in component state; teacher workspace held the daily PIN, scanner and old roster. Neither component was directly subscribed to auth changes. | Clear account-specific state and close sensitive overlays on auth change; reject older asynchronous responses via version/epoch fences. |
| **Medium** | Former school/class metadata via owned Library asset | Asset listing filtered by uploader but serialized every linked classroom name, classroom UUID and resource UUID, even after the uploader's school role or classroom assignment was revoked. Direct file APIs already denied access, but class metadata could still be enumerated. | Restrict prefetched Library associations to current active teacher classroom membership and matching active institution/entitlement. Serialize **only** approved association rows; retaining owned assets never grants class details. |
| **Medium** | Student/unenrolled account uploads | Any authenticated account could POST uploads into the teacher Library without teaching entitlement, consuming parser/byte quota across unlimited accounts. | Require current teaching entitlement on Library upload POST, before serializer or file parsing. GET and owner-authorized deletion remain available to former teachers for cleanup. |
| **Medium** | Untrusted upload flood | Library upload endpoint validated potentially complex PDF/PPTX/image payloads without any specific per-user request-rate budget. Byte quota only applied after validation. | Configurable `library_upload` throttle (default 30/hour per authenticated user), applied to POST before parsing. GET listing and quota remain unthrottled by this scope. |
| **Medium** | Forged classroom link | Django's general URL validation can accept non-HTTP(S) URLs and misleading credential-bearing URLs that the form should not encourage. | Enforce HTTP or HTTPS with a real hostname and no embedded username/password on both client and serializer (including direct POST/PATCH). Existing historic links are not rewritten. |
| **Medium** | Unsafe historic external link still rendered | Before the new-write rules, stored `Resource.source_url` could contain `javascript:`, `data:`, non-web schemes or embedded credentials. Authorized resource/preview APIs returned those values and the document viewer placed them in an outbound `href`. | Centralize HTTP(S) parsing, redact unsafe historic links from both resource and preview API responses, and independently guard every browser link and creation path. The saved row remains unchanged so the teacher can repair it. |
| **Medium** | Private response reused | Institution roster, teacher workspace and one-time managed-account password responses lacked the explicit `private, no-store` header used for protected Library files and PIN endpoints. | Reuse `PrivateClassroomResponseMixin` for institution listing, owner overview, teacher workspace and managed account creation. |
| **Medium** | PIN issuer permission changed while request waits | Daily teacher and legacy shared PIN issue/revoke services previously checked the coordinator's role before locking the institution. A concurrent role revocation could invalidate that earlier decision while the request waited. | Check delegated issuer authority **after** the institution row lock, using the current active account and membership from the database. Refresh self-service teacher status after locking. |
| **Defense in depth** | Board-start eligibility changed mid-request | The board used an earlier teacher eligibility check before locking the institution. Its later PIN-verifier already rechecked current class/institution membership, preventing the obvious class-revocation bypass, but cached `User.is_active` could be stale if account disable happened mid-request. | Reload the teacher's active status and recheck teaching eligibility under the institution lock **before** PIN comparison or lesson creation, preserving the existing classroom → shift → institution lock order. |
| **Medium** | PIN recovery authorization changed while awaiting reveal | The authenticated reveal HTTP view checked current teaching access before invoking a recovery service that read the HMAC verifier without taking the institution revocation lock. A revocation between the two checks could race disclosure. | Make the recovery service transactional: obtain institution lock, reload current account status and institution/class assignment, then lock the PIN record and recover plaintext only if still authorized. No plaintext is stored in a persistent cache. |

## Protections observed before this patch

- API authorization checks current Django session and class/institution membership. Library assets are uploader-scoped. File URLs pass per-request class and resource checks, not merely a UUID.
- Class-resource visibility is distinct from ownership. Teacher-only files are not readable by unrelated class teachers, and student files require explicit class-visible access. Restricted smartboards have their own cookie and current teacher/PIN/shift checks.
- Library file types and size are validated; PPTX archives have metadata/entry/member/decompressed-size limits. Storage budget is serialized on the owning user row.
- Upload deletion is guarded by association checks and saved teaching history protections. Private resource files respond `no-store` and `nosniff`.
- Teacher PIN is a daily, per-institution HMAC verifier, not a personal password. PIN reveal is an authenticated, audited, rate-limited endpoint. Manual opening codes have high entropy, short lifetime, and class-scoped verification. Class-only board credentials do not grant teacher login.

These observations are code-review findings, **not** proof that every route is secure under an actual reverse proxy, multiple database workers, and concurrent requests.

## Residual risks / release blockers

1. **Untrusted document processing:** File signature/ZIP bounds are not malware scanning. Run preview generation in a locked-down worker/container with CPU, memory and time budgets; scan files or use a dedicated trusted document-conversion service. Do not process files as privileged backend processes.
2. **Infrastructure upload protection:** Set request-body-size limits, ingress timeouts, maximum concurrent parses, object-storage privacy and request logging at the proxy. DRF throttles normally depend on a **shared Redis/Memcached cache** in multi-worker production. A per-process LocMemCache is not sufficient.
3. **Four-digit daily PIN:** Online board entry remains vulnerable to guessing if server-side per-teacher/room attempt counts, global limits, and audit alerts are misconfigured. Ensure the PIN HMAC pepper is independent of the database and rotated through an incident procedure.
4. **Old snapshots and external links:** Legacy unsafe links are now redacted from resource/preview API responses and browser `href` values, without rewriting saved records. A link is intentionally third-party content; HTTP is still permitted for compatibility and can be intercepted. Consider an explicit external-domain indicator and HTTPS preference. Review historical snapshot/link export routes for alternate exposure.
5. **Race tests:** New `classroom_access.test_pin_revocation_lock_order` injects role/account changes at the institution lock boundary, but is a deterministic same-transaction simulation, **not** evidence that concurrent PostgreSQL workers cannot deadlock or that later user deactivation is impossible. Test real remove-vs-issue, teacher deactivation vs board claim, and classroom/shift locking across separate PostgreSQL connections.
6. **Browser/runtime:** Confirm auth-change event ordering, PIN hiding, QR scanner cleanup, keyboard focus, and state changes under real browser navigation. Frontend source tests are not equivalent to browser tests.
7. **Former-teacher asset cleanup:** A revoked class association is now intentionally invisible in personal Library metadata, but it still blocks deletion of the original while linked. An institution administrator or support workflow may need to detach old, non-historical references. Do not restore former access or cascade-delete lesson data as a workaround.
8. **Full scope:** This is a bounded review of these two surfaces and their main API paths, **not** a claim that all possible Kakshya vulnerabilities have been found. Admin recovery, payments, external uploads, notification links, all classroom-replay endpoints, CSP, dependency vulnerabilities, and full threat simulation require separate work.

## Regression and acceptance plan

**Frontend:** `npm run check` includes `tests/security-library-teacher-boundaries.test.mjs`. Test sign-in → upload starts → sign out/switch → no previous user's Library rows or completion notice. Test PIN displayed → account change → PIN and camera close immediately; late API results never restore them. Check class access, view-only board resources and no regressions to upload/share/delete.

**Backend (only with an isolated disposable Django test DB):** Newly added `classrooms.test_library_attack_matrix` exercises uploader/other teacher/student/outsider/anonymous access with real HTTP requests and temporary file bytes. `classrooms.test_storage_budgets` now verifies former-school association metadata is hidden while keeping personally owned files available, and a non-teacher cannot upload. The `classroom_access.test_pin_revocation_lock_order` deterministic tests inject role removal and account deactivation while a PIN operation waits for the institution lock; `classroom_access.test_pin_reveal` additionally injects revocation before the recovery service can disclose the existing code. These do **not** replace real multi-connection concurrency tests.
```bat
python backend/manage.py test classrooms.test_library_attack_matrix classrooms.test_storage_budgets classrooms.test_library_link_security classrooms.test_institution_teacher_workspace classrooms.test_institutions classroom_access.test_pin_reveal classroom_access.test_pin_revocation_lock_order operations.tests --noinput
```

Tests include: attempts to upload malformed documents after rate limit (429 before parsing), two distinct teachers' quota scopes, direct forged URL schemes/credentials (400), no-store private responses, school/staff teacher removal and final-class unassignment invalidating PIN across reattachment (not just immediately), and audit records. Run separately against configured PostgreSQL test credentials for concurrency and transactional validation.

**Do not run Django's test runner against the deployed live database.** The fix itself is code-only; no migration, production configuration action or data changes have been executed.

## Deployment decision

Keep the PR **draft**, verify full Vite build, isolated Django suite, representative browser scenarios, production-cache and reverse-proxy behavior, and reviewer approval. Never infer test success from source-level checks alone. The production `main` branch and current DB stay untouched until a separate authorized release.
