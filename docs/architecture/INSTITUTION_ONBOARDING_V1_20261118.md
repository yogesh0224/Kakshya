# Kakshya Institution Onboarding — v1 design, implementation and release gates

Date: 18 November 2026. Branch: `feat/institution-onboarding-approval-20261118`.

## Problem confirmed in current code

Institution setup is split across two paths: an approved independent teacher can create an institution via `/api/institutions/` (immediately creating an owner), while staff can create `operations.Institution` separately from an owner via `/api/admin/institutions/`. Staff then choose a `Subscription` and assign teachers using separate forms. The admin and institutional workspaces have no common application/review status.

A subscription record is **not currently a reliable payment receipt or complete authorization gate**. Some classroom APIs check active institution/class memberships and TeachingEntitlement, not subscription start/end. Existing manual teacher assignment enforces seat limits only if it finds an eligible active/trialing subscription. The `current_institution_subscription()` helper does not evaluate `starts_at`/`ends_at`, and an expired subscription record may still be labelled active. **Do not advertise automatic access suspension on expiry.**

## Product model: three different objects

1. **Identity + organizational authority:** an existing Kakshya account with verified current email, plus an out-of-band check that the person can represent the named school/college. Verification of an email inbox alone **does not prove ownership of a school**.
2. **Institution access authorization:** a platform-admin approval creates `Institution`, the applicant's `InstitutionMembership(role=owner)`, and a time-bounded `Subscription` in a single transaction. Institutional owner is not granted independent-class TeachingEntitlement.
3. **Commercial billing:** pricing, invoices, payments, refunds and payment-provider webhooks are **not implemented**. An operator-issued `Subscription` is a manual grant, never proof of collected payment.

## Implemented v1 flow

```
Authenticated applicant with verified email
    → Institutions → Request institutional access
    → POST /api/institution-access/requests/ (pending, no privileges)
    → GET /api/institution-access/requests/ (requester's own statuses)
    → Staff console → Institutions & subscriptions → Institution access requests
    → Independent human authority check + note + explicit checkbox
         ├─ Decline → record reason and audit event; allow a new request
         └─ Approve (atomic)
              → Institution(active=True, fresh non-secret identifier)
              → InstitutionMembership(owner=requester)
              → Subscription(pilot/trialing or institution/active, 1–500 seats,
                             bounded duration 1–365 days)
              → InstitutionAccessRequest(approved, issuer + timestamp)
              → AdminAuditEvent
    → Applicant refreshes /institutions/ → existing owner workspace
```

A person can have at most one pending request; a partial unique DB constraint and account row lock prevent duplicate submissions. New requests are limited to 1–500 seats and a 1,000-character message. A reviewing staff user must record 10–500 characters of justification, and a confirmed independent identity/authority check. Resubmission is permitted after decline.

The review endpoint rejects unverified/inactive users, staff as applicants, already-decided requests, invalid plan or seat/term, and names already belonging to a separate institution. The platform's decision and grant happen in one transaction. No external payment APIs, user passwords or verification tokens are involved.

## Security boundaries and UX principles

- Applicant GET is scoped to `request.user`; only `IsAdminUser` may inspect/decide on the platform queue. All request lists and decisions are no-store responses. Staff-only review notes are **never sent to the applicant**; declined applicants see a generic support direction.
- The applicant **cannot** directly set the subscription status or mark the request approved; server input ignores those fields. A user cannot authorize an institution simply by registering.
- `EmailVerificationState` must verify the **current** account email, not a historical address. This may initially block legacy accounts without verification rows; use the existing Settings email-verification flow first.
- The review screen explicitly states manual grant is not payment or general expiry enforcement.
- The app's institution navigation is available to signed-in Django users even when they have no institution membership, so an applicant can reach the request screen.
- Existing independent teachers retain the legacy self-created institution path by default for backwards compatibility. **It is not an operator-authorized subscription.** The opt-in `KAKSHYA_INSTITUTION_REVIEW_ONLY=1` flag hides the legacy Create button for non-staff and rejects its Django POST, requiring reviewed applications for new institutions. Start with `0`; enable only in staged testing after the new migration has been applied, then explicitly approve a production rollout. Existing institution memberships are not revoked when it is enabled.
- Existing `AdminInstitutionListCreateView` / `AdminSubscriptionListCreateView` staff-only manual endpoints remain available under **Advanced**. They're an existing bypass of an exclusive 'approved request only' commercial workflow. Do not change them without a coordinated migration/permission plan.
- The current `IsAdminUser` check means *all Django staff accounts* can issue grants; true delegated admin roles or superuser-only issuance are **not** yet enforced. A future policy must explicitly define which staff can approve/issue/revoke.
- The owner may administer staff but is **not automatically entitled to teach**; institution teacher teaching rights remain separate.

## Outstanding release gates / future phases

### Phase 1 acceptance

- Confirm existing Django backend and `operations.0005_institution_access_requests` migration can be safely applied against a staged backup, with no duplicate schema state. `KAKSHYA_INSTITUTION_REVIEW_ONLY` defaults to `0` and must **not** be silently enabled in production.
- Run the new `operations.test_institution_onboarding` suite on a **verified disposable DB** and `npm run check`, plus browser smoke of request → admin approval → owner workspace.
- Verify a spoofed contact email/institution name does not obtain access without human authority verification; applicant can't view other applications; a second approval can't create another subscription.
- Test denied and offline requests, account-switch behavior, small mobile screens, keyboard/screen-reader focus and old frontend/backend version skew.
- Review institutional privacy notice, human verification SOP, admin staffing permissions and acceptance of pilot duration.
- Confirm production SMTP email verification works; avoid exposing API error details to clients.
- Validate the new application migration and the active backend service deployment (Cloudflare frontend success is not evidence of backend migration).
- Do not merge or deploy automatically based solely on code review. GitHub Actions is presently blocked at account billing; a local test report is required.

### Phase 2 — subscription enforcement (NOT included)

Define commercial policy first: what happens to a class already in progress if the grant expires? Who may read/export old student work? Should learner access to past saved lessons survive nonpayment? Which owners can invite/assign teachers when a subscription is paused? How is institution access recovered on a billing dispute? Never globally remove or cascade saved Class Memory on expiry.

Implement a central entitlement evaluator based on institution active status, actual effective grant dates, plan and remaining seats. Apply consistently at *write/launch/admit/invite* boundaries, not only the UI. Design non-destructive read-only grace access and auditable suspension/reactivation transitions. Replace fail-open seat checks after checking real pilot institutions and migrations.

### Phase 3 — self-service commerce (NOT included)

Pricing/plan catalog, invoices, payment-provider hosted checkout, asynchronous payment lifecycle, verified webhook signatures, idempotent events, refunds, cancellation and tax/legal requirements. The payment provider, local currency and invoicing model require separate product decisions. **Do not store card details in Kakshya.**

## Tests on Windows CMD

```bat
git status --short
git fetch origin
git switch --track origin/feat/institution-onboarding-approval-20261118
node --experimental-loader ./tests/extensionless-loader.mjs --test tests/institution-onboarding.test.mjs
npm run check
npm run dev
```

Backend tests: only if the Django test DB is verified disposable, **never the live DB**:

```bat
python backend/manage.py test operations.test_institution_onboarding --noinput
python backend/manage.py makemigrations --check --dry-run
```

**Status:** branch feature implemented but not locally executed or CI verified by the assistant. No database was migrated; no live account, institution, subscription or payment has been created or changed.
