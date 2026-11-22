# Institution onboarding — product and release acceptance

## Problem we are solving

A first-time user at `/institutions` could not tell whether to request a new institution, join an existing institution, or create an independent teaching workspace. Repeated descriptions and a two-column explanation/form layout added effort without answering that decision. A platform operator was also shown the applicant journey before the role-specific correction.

## User journeys

| User | Initial next action | Outcome |
| --- | --- | --- |
| Principal, owner or authorized representative | Set up my school or college | School details -> review summary -> submit -> server-confirmed pending status |
| Teacher or staff at an existing school | Join a school already on Kakshya | Learn to obtain invitation via authorized institution staff, check account email, return to `/institutions` to accept |
| Platform administrator without school membership | Review school applications | Admin Console subscriptions / institution review; no self-application |
| User with pending application | Check status | Existing record displayed, no second application |
| User with approved application | Open institution workspace | Reload institution membership after server-confirmed approval |
| User with declined application | Submit corrected application or contact support | Never imply automatic approval |
| User with legacy independent-workspace entitlement | Optional secondary pathway | Clearly separate from school access; respect `can_create` |

## Quality gates for manual browser validation

1. **Desktop (1440px and 1280px)**: a single purposeful entry card; two clearly distinct actionable paths; no overlapping side columns, horizontally overflowing content, duplicate headings or misleading primary action.
2. **Tablet (768px)** and **mobile (375px and 320px)**: no horizontal scroll, truncated labels or covered buttons; card actions retain touch targets at least 44px.
3. **Keyboard**: Tab reaches both choice cards, Enter/Space activates them, the school form receives focus, review heading receives focus, Edit returns to the first input, and Back to choices restores focus to the entry heading. The invitation guide heading receives focus on entry.
4. **Applicant validation**: missing name, invalid contact email, noninteger/negative/0/501 teacher count, and note longer than 1000 characters do not trigger POST. Correct values are preserved through Back/Edit. No double POST on repeated clicks.
5. **Account boundary**: switch user while a list/submit response is pending; never show the old applicant's name, contact, status or approval.
6. **Email status**: unverified login is informed *before submission* with an actionable Settings link; verified account can submit; school contact email remains distinct from account email.
7. **Server state**: verify loading, pending, approved, declined, 409 duplicate, 401 expired session, 404 missing endpoint, 500/502 service errors, and unexpected response payloads. Never claim success without a server-confirmed application record.
8. **Invitations**: teacher instructions match the real authorized-staff invitation flow, with no fake self-enrollment action. Pending invitations in the parent Institutions page remain actionable.
9. **Accessibility**: labels associated with inputs, validation messages announced with `role=alert`, actionable controls have visual focus, progress has a current step, and reduced-motion preference is respected.

## Release requirements

- `npm run check` succeeds locally and builds using the exact proposed branch.
- `node --test tests/institution-onboarding.test.mjs` succeeds.
- Django onboarding API tests run **only on a separate test database**, not production.
- Browser QA confirms the important user journeys above; attach screenshots of choice, details, review, and status states at desktop and mobile widths.
- Live `GET /api/institution-access/requests/` must stop returning HTTP 404. A successful unauthenticated `401/403` from the correct route proves routing but not complete application behavior; additionally verify an authenticated read from a safe test account.
- Production's actual Cloudflare Pages project and Railway backend service/commit must be identified before release.
- No schema migration, database reset, seed, or production configuration change without a reviewed migration plan and restorable backup.

**Do not merge the draft PR solely because static assertions pass or GitHub Actions jobs show a generic failure without running steps.**
