# Institution admin UX — simplification review (19 Nov 2026)

Draft PR #323; not merged or deployed. This supersedes the earlier four-tab admin dashboard proposal after local screenshot review.

## What user testing showed

At localhost, the old replacement still required a second four-tab navigation under the global admin sidebar, a second page heading, four summary cards, empty "what needs action" panels, a double empty review-request view, and a click on a school just to see its details. The legacy tools also appeared too prominent. None of those helped the operator complete the actual job.

**Core principle: the operator needs a school and the next action, not a dashboard of internal tables.**

## New daily flow

Open **Admin → Institutions**, at `/staff-console-9f3c2a71/subscriptions`.

1. The page opens on a searchable list of schools, **not another dashboard or tabs**. If at least one school matches, the first school detail is selected automatically. A local database with one school displays that school immediately, with no "Select an institution" placeholder.
2. **Add institution** opens a short, explicit request-and-approval guide and a link copier to the current environment's `/institutions` applicant page. It does **not** falsely claim that copying a link creates a school, gives privileges or charges money.
3. **Review requests (N)** opens the review queue. If empty, display one concise empty state, not two side-by-side cards. When requests exist, select one and view evidence, seats, term, and deliberate approval/decline confirmation. Identity/authority checks remain server-enforced.
4. **Teacher plans** opens individual subscription records, separated from school plans, with explicit editing and confirmation.

The global admin sidebar now says **Institutions**, not "Plans & institutions". The repeated "Admin Console" card in the left nav was removed. The main page has only one heading, from AdminShell.

## Selected-school view

Show only:
- School name and contact email
- Owner identity, teacher count versus recorded seats, organization operating/paused state
- One actionable explanation: "Assign an owner" if no owner, "Set up a subscription" if no recorded plan, or "Review this subscription" when there is a plan that needs attention
- The corresponding form, **only after the action is chosen** (except owner assignment, which is shown for ownerless institutions)
- Teacher membership actions under an expandable **Teachers (N) · Manage** section
- Exceptional pause/reactivation controls under **More options**

No repeated workflow descriptions, no stacked forms for each of four backend entities, and no user-facing "grant" jargon without an explanation.

**Critical honesty:** Recorded subscription status is *not* proof of a payment or universal effective classroom authorization. Do not show a fake "Paid" badge, falsely imply automatic expiry suspension, or silently change teaching privileges.

## Security and technical boundaries kept

- Django `IsAdminUser` guards administrative decisions, and the applicant can only see their own requests.
- Owner assignment requires one unambiguous, active, verified non-staff account, independent authority-verification acknowledgment and auditable atomic write.
- New applications require out-of-band authority proof and issue an institution/owner/manual time-bounded subscription in one auditable transaction.
- No background payment processing or direct self-activation from the frontend.
- Manual legacy tools remain behind an explicit staff-only `/subscriptions/legacy` link and are not part of the primary flow; old backend endpoints still exist for compatibility.
- The additional `operations.0005_institution_access_requests` migration is still required before the review queue can function in a local or staged Django environment.

## Testing and release criteria

- Node contract tests: `tests/institution-operations-redesign.test.mjs`, `tests/institution-onboarding.test.mjs`, existing frontend safety checks.
- Django permission/transaction tests: `operations.test_institution_onboarding` against an **isolated, verified disposable test DB**.
- `npm run check`, `npm run build`, and browser acceptance using the actual local frontend. GitHub Actions is currently billing-blocked; source reviews alone cannot replace runtime tests.
- At 1366×768 and 375×812: no double navigation, no horizontal overflow, clear action at the top; institution details, one open form at a time, keyboard-operable buttons and expandable sections.
- With 1 institution and 0 requests: school detail should be immediately visible; request queue shows a single empty state; Teacher plans shows one clean empty state, not misleading blank cards.
- With 1 pending request: review action is prominent; pending applicant cannot self-approve; approval creates one owner/subscription record and an audit event.
- With an ownerless or expired-plan school: next action is obvious and no automatic destructive pause or privacy change occurs.
- Verify the local review endpoint succeeds after applying migration to **only a confirmed development database**. Never use an unknown PostgreSQL connection for schema migration.
- No merging PR #323 or production deployment without successful local checks and explicit release approval.

## Still not solved

The subscription and institution service layers require central effective-date, seat, grace/suspension, billing and staff-role enforcement. Simplifying this page is not a substitute for that work. Existing manual operations still bypass the request queue by design for legacy compatibility.
