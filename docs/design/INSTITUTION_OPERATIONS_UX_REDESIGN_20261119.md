# Institution Operations UX redesign — 19 November 2026

Status: **Draft PR #323**, not deployed. This is the operator-facing information architecture on top of the request/approval API introduced in the same branch. The current `kakshyaa.com` admin interface is older production code and is not this design.

## What was wrong with the old admin interface

The screenshot from 19 November shows two unrelated "Create institution" and "Create subscription" forms dominating the page, followed by rows mixing pause, membership changes, plan status and date edits. The older "Marathon studies" institution appears Active while showing "No active subscription". Both statements can be simultaneously true, but they are not differentiated or actionable; the record also lacked a visible accountable owner. Teachers and institution plans share a dense low-readability table. Immediate-action controls in list rows create accidental-change risk.

This is an information-architecture and administrative safety issue, not just an issue with border radii, font weights or brand colors.

## Jobs to be done (in task priority)

1. **Triage:** Which applications need review? Which institutions need an owner, valid term record or seat changes?
2. **Approve:** Verify applicant authority, understand seat/term decision, approve or decline once. No payment is collected.
3. **Manage institution:** See identity/owner, recorded grant, teacher roster and operational status separately. Each action takes place in context.
4. **Manage independent teachers:** View and update individual plan records separately from institution administration.
5. **Recover legacy work:** Existing manual institution/subscription tools remain accessible to platform staff through a clearly labelled advanced route, not as first-page workflows.

### Primary admin page

`/staff-console-9f3c2a71/subscriptions`

A short explanatory heading, refresh/error handling, and accessible view navigation:
- **Overview:** compact indicators (pending reviews; institution count; needs attention; dated grant records), actual actionable institution list, and four-step onboarding explanation. These are *record summaries*, not payment or entitlement compliance metrics.
- **Review requests:** focused two-column request inbox and selected application detail with explicit steps: propose seats/term, verify authority, decide. No endless stack of full forms.
- **Institutions:** searchable, filterable directory. One selected institution detail with ordered sections: accountable owner, access plan record, teachers, organization operations. Sensitive changes require explicit review/confirm; no inline select writes.
- **Teacher plans:** individual user subscription records on their own screen. Changes are explicit Save, never automatically submitted on selection or input blur.

### Advanced fallback

`/staff-console-9f3c2a71/subscriptions/legacy`

Existing admin-only forms remain for compatibility. This is a labelled legacy route, not a new way to bypass institutional review. In the long run, the ownerless create endpoint and unrestricted grant records must be retired or permission-restricted after migrations.

## Critical state distinctions

- **Organization operating:** `Institution.active`. It is separate from plan/billing and separate from teaching privileges.
- **Owner:** currently active `InstitutionMembership(role=owner)`. An organization with no owner is flagged even if its subscription has an active status.
- **Grant record:** latest manually recorded `Subscription` status with effective dates, computed for admin **display only**. Never show "Access granted" as proof of enforcement or "Paid" as proof of charge.
- **Seat count:** active institutional teacher memberships versus recorded teacher seats, if available. Do not treat seat-count UI as a backend authorization control.
- **Teacher teaching right:** `TeachingEntitlement` plus explicit class authorization, managed separately.

Examples:
- Organization operating, no owner, no subscription: "Owner not assigned" + "No grant recorded".
- Organization operating, owner verified, active record with future start: "Grant begins later".
- Record status active but `ends_at` passed: "Grant term ended".
- Organization paused with a dated active plan: separate "Organization paused" and "Grant recorded".
- Individual teacher plans never appear as institution plans, even if the target IDs happen to be equal.

## Owner recovery for legacy institutions

Staff-only `POST /api/admin/institutions/<uuid>/owner/`:
- Only for an institution with **no active owner**; refuses casual replacement.
- Requires independently verified representative, explicit confirmation, account with **current verified email**, 10–500 character internal note.
- Rejects staff accounts and ambiguous case-insensitive email matches.
- Row-locks institution, upserts `InstitutionMembership(role=owner)` and writes `AdminAuditEvent` atomically. No new subscription, payment, independent teaching permission or classroom permission is granted simply by assignment.

## Performance and privacy

- The backend institution serializer returns owner and teacher roster to **staff-only** endpoints, using prefetch-aware reads to avoid one query per institution.
- Staff request notes stay internal; the applicant status list does not contain them.
- Both applicant and operator queues are cleared on account changes and ignore stale asynchronous responses.
- The new reviewer handles one application at a time; the submitted form never grants access directly.
- Search/filter inputs are labels, and every status update has a dedicated review path and no implicit save-on-blur.

## Visual system for acceptance

Use the existing Kakshya brand system, restrained blue accent, a consistent typography scale (~12–15 px supporting data, 18–22 px actionable titles), white cards on the neutral light backdrop, and meaningful whitespace.

Do not optimize for dashboard decoration: no chart or KPI exists without a corresponding operator action. Do not use color alone for status; label "Owner not assigned", "Grant term ended", "Institution paused" explicitly. At 1280 px+ the app should show list beside context panel; on mobile it must stack without horizontal page scrolling. All primary actions should have touch targets at least 40 px and be keyboard reachable.

## Acceptance test before merge

1. Compare the new screen against the 19 November screenshots: no raw create forms above the fold; attention and review are obvious; institution and individual teacher plans separated.
2. For a legacy ownerless institution with one active teacher and no recorded plan: show BOTH owner and plan problems, guide staff to verified owner recovery, no duplicate subscription creation.
3. Operator selects an institution, edits seats/status and confirms; no mutation occurs on input focus, selecting a dropdown or typing.
4. Existing individual teacher plan record can be reviewed and its status changed explicitly without affecting institutional plans.
5. Applicant queue: select one application; verify authority; reject unverified applicant, invalid seat count, duplicate approval and missing rationale. Decline leaves no membership.
6. Account switch mid-request or mid-approval does not show previous account records.
7. New backend migration is absent: existing directory loads, but review queue clearly reports unavailable rather than silently showing zero.
8. Screen reader, keyboard, small screen 375 px and typical 1366–1600 px desktop checks. Test the review and detail panels at 125%/150% browser zoom.
9. Local Django `operations.test_institution_onboarding`, Node `tests/institution-onboarding.test.mjs` and `tests/institution-operations-redesign.test.mjs`, Vite build, and browser smoke must pass on isolated staging data.
10. No live migration or existing institutional record changes until staging review and explicit release approval.

## Remaining systemic work (not solved by the UX)

Subscription expiry and grace policy must be centrally enforced at Django privilege boundaries; the underlying legacy endpoints may allow access without an effective subscription. Payment collection, invoices, refunds, verified webhooks, and renewal state transitions remain unimplemented. The old manual tools and account routes can still bypass request-review workflow. **These must be resolved by deliberate policy and backend work before marketing this as a fully commercial subscription-management system.**
