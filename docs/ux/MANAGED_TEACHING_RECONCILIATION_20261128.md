# Reconciliation slice 1 — managed teaching boundary

Base: PR #371, f00cb149f1f214a553f3d822a69f4db6842e877b. Donor: PR #349, 9ed7d312628f2c07bbef1841bd534b44c311254f. Refs #350, #354, #356.

The latest stack lacked the pilot's server-side guards against personal session creation for managed classes, legacy managed-session writes, and forged board_turn stage markers. This increment ports only those guards and matching personal-route/class-action guidance. Preserve independent classes with identical freeform institution names and keep existing CM-2B viewport persistence.

## Verify locally

- Run npm run check and python backend/manage.py check.
- Run the focused Django test only with an independently verified disposable test database: python backend/manage.py test teaching.test_institution_personal_session_boundary --noinput (with your isolated test settings).
- Verify a managed class header and overview direct to its institution teacher workspace, resource rows don't offer personal teaching, old /start and /live URLs redirect, and independent classes still teach, save, and replay. Verify board PIN/QR, handoff and Class Memory still work; the board API is unchanged.
- Check historical managed sessions without board_turn cannot be changed through the personal API. Existing legacy sessions may require authorized recovery, not an exception to the boundary.

## Remaining reconciliation (not implemented here)

The pilot also has room heartbeat/presence, board-first QR pairing (different from the stack's six-digit enrollment), emergency revocation, storage reports and orphan audit, private response headers, payload budgets, memory pagination, class material composer and scoped launch repairs. #348 has public onboarding/navigation. Audit each before integration; do not merge whole branches blindly. Class Memory reader reuse affordances and managed-class preparation flows still need browser review.

No new migration in this slice. The inherited stack already contains classroom_access.0009 and teaching.0008; do not apply to production. Full npm, Django and browser execution pending. Source checks are not runtime evidence.
