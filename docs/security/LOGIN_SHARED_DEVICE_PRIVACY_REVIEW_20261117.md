# Kakshya — login and shared-device privacy review (17 November 2026)

**Branch:** `security/login-shared-device-privacy-20261117` (stacked on the draft activation-hardening PR). **No production rollout, database operations, or migrations.** This is source review plus a staged patch, not a penetration test.

## Confirmed starting behavior

- `backend/authenticate/views.py` used DRF's IP-scoped `auth_login` rate throttle. Valid personal login created a Django HttpOnly session cookie and stored an absolute login timestamp; `authenticate/middleware.py` enforced its bounded lifetime.
- Unrestricted nested/long JSON login fields were converted to strings and used in user lookup/password authentication; the patch rejects non-string and oversized credentials before lookup.
- `localAuth.js` already clears its server class/membership/resource/memory caches when the authenticated user switches or signs out. Offline file caches are cleared asynchronously. The frontend's localStorage identity is only a hint, not server authorization.
- `localSessions.js` stored saved teaching drafts under `classId` alone. Server-backed teaching normally checked the recorded user before using one, but this keying could overwrite another teacher's draft or expose it through other local reads.
- `teachingConflictRecovery.js` deliberately preserved emergency unsaved-ink copies in persistent localStorage across logout. **Deleting them silently could destroy the only copy of a lesson.**

## Changes in this branch

### Login hardening

- Reject login requests with non-string identifier/password, identifiers longer than 254 characters, or passwords longer than 512 characters, before any database lookup.
- Add an **HMAC-keyed failure budget** of 12 failed attempts in 5 minutes per normalized login identifier and Django `REMOTE_ADDR`. This adds a second dimension to the existing IP-wide DRF throttle, without putting emails/usernames into cache keys.
- This budget counts **failures after authentication**, not all attempts. A correct password remains valid even if another caller has exhausted the budget, preventing an attacker from easily locking a teacher out on a shared school proxy.
- Limitation: counting after authentication does **not** avoid the CPU cost of verifying a wrong password, nor does it stop high-volume distributed abuse from many IPs. Configure shared Redis plus upstream bot/rate controls and tune thresholds using observed traffic. `REMOTE_ADDR` may represent a proxy rather than the client, so the design intentionally avoids trusting unauthenticated forwarding headers.
- Tests cover invalid input, case-insensitive identifier budgets, same-source limits, separate network sources, and a correct login after accumulated failures.

### Local teaching data isolation

- New drafts made under a verified Django account use a per-user/per-class browser-storage key. No verified account may read or delete another teacher's owned draft through the normal helper.
- An older class-only key is **read-only fallback** if it declares the same verified owner. Anonymous/demo drafts remain available only outside a verified account; ambiguous old data is preserved, not reassigned to the wrong teacher.
- Sign-out continues to clear cached server metadata/authorized offline files through existing code. **Unsaved draft and emergency copy bytes are not silently deleted.**
- Security Settings includes an explicitly confirmed `Remove my local teaching copies` action for the current verified account. The confirmation warns that unsaved ink may be irrecoverable and should be downloaded first. It removes only current-account browser drafts and conflict-recovery copies and leaves server Class Memory untouched.
- Tests cover A/B users teaching the same class, failed cross-account writes and clears, safe handling of owned legacy drafts, preserved recovery on sign-out, and owner-only explicit cleanup.

**Privacy caveat:** account-scoped localStorage keys isolate application reads, **not the underlying browser profile**. Someone with physical access to the same browser profile or developer tools can still inspect plaintext recovery data until it is cleared. For truly public/shared devices, use a separate browser profile and explicitly clear own local teaching copies before signing out. Encryption/recovery-key handling requires separate product design; do not claim this patch makes offline copies cryptographically private.

## Validation before releasing

Use the current branch and run:

```bat
git fetch origin
git switch --track origin/security/login-shared-device-privacy-20261117
npm run check
node --test tests/security-shared-device-drafts.test.mjs
```

Run the Django authentication tests **only after confirming disposable, separate PostgreSQL test settings** (not the live database):

```bat
python backend/manage.py test authenticate.tests --noinput
```

Manual shared-computer acceptance:
1. Teacher A saves a live draft, signs out; teacher B signs into the same class and must not load or overwrite teacher A's recoverable draft. Teacher A signing back in must find it intact.
2. Teacher A opens **Account → Security** and reviews `Remove my local teaching copies`. Cancel keeps the copies; confirm deletes only A's drafts and emergency copies. Download important recovery first.
3. Confirm normal login, logout, password changes, signed-in session expiry, and new login after expiration continue to behave normally.
4. Verify non-string and extreme-size login payloads return a generic 400 and excess incorrect attempts return 429 without locking out valid credentials.

## Release hold

Source checks are not a substitute for running frontend/Django suites in isolation and real browser acceptance. Do not deploy or merge into `main` until stacked PRs have review and CI evidence. Do not delete historical unsaved teaching drafts automatically; no user-approved archival or backup path currently exists.
