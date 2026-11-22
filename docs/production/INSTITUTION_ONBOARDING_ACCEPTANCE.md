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

## Phone contact and readable UI

- New applications require a school contact phone **with international country code** (example: `+977 9812345678`). Both browser and Django normalize separators to `+9779812345678`; the number is **not independently verified** by simply collecting it.
- The field is shown during application review, persisted in the applicant record, available to authenticated applicants and authorized platform reviewers, and copied to the approved institution's staff-facing contact record. Never add phone numbers to audit metadata, logs or public responses.
- Older applications and institutions use an empty phone value rather than a fabricated placeholder. The operator review screen says when an earlier record has none.
- `operations.0006_institution_contact_phone` adds nullable-in-practice/blank-safe text fields without deleting old rows. It is still a **real schema migration**: before deploying this backend code, verify the real Railway service, check the migration plan on a separate environment, and take a restorable production backup. Deploy the backend with the migration before enabling frontend submissions. Do not run migrations against production until the separate 404 deployment mismatch is understood.
- Institution onboarding labels and inputs should be legible at 320px and 1440px. Support text uses stronger contrast, with no essential guidance below 13px; input text is 15px. Verify actual rendering and text contrast instead of assuming that class names guarantee accessibility.
- Transitions are limited to entering a new onboarding step or status state (220ms, 6px translation). Confirm that `prefers-reduced-motion: reduce` disables them and that the submission spinner does not animate when motion is reduced.

## Local PostgreSQL 500 after pulling the contact-phone branch

The symptom `django.db.utils.ProgrammingError: column operations_institution.contact_phone does not exist`
is **not** a frontend failure or a missing Django endpoint. Code from this PR has
been started against an older database schema. Both `GET /api/institutions/` and
`GET /api/classes/` can fail because queries on `Institution` request the
new column. The same issue can occur for `operations_institutionaccessrequest`.

**Windows CMD — from the repository root, with the usual backend environment:**

```bat
python backend\manage.py shell -c "from django.db import connection; c=connection.settings_dict; print('DB engine:',c.get('ENGINE')); print('DB host:',c.get('HOST')); print('DB name:',c.get('NAME'))"
python backend\manage.py showmigrations operations
python backend\manage.py migrate operations 0006 --plan
```

Confirm the displayed database is **your development PostgreSQL database**,
not production, staging, an SSH tunnel to production, or a shared cloud database.
Neither `localhost:5173` nor running Django on your laptop proves the DB is
local. The commands above inspect metadata and do not apply schema changes.
Do not share passwords or full environment variable dumps.

**Only after confirming this is a development database** (and preserving anything
important with a backup), run:

```bat
python backend\manage.py migrate operations 0006
python backend\manage.py migrate --check
python backend\manage.py check
```

The `migrate operations 0006` command will apply any unapplied dependencies
required to reach 0006; inspect `--plan` first. The final `--check` detects
other unapplied migrations (it does not apply them). Restart Django, refresh
`/institutions`, and verify `/api/classes/` also responds without HTTP 500.

Never use `flush`, `reset_db`, `migrate operations zero`, `--fake` or
manually `ALTER TABLE` to fix this. Do not run `manage.py test` against
production PostgreSQL. If 0006 shows as applied but the column is absent,
**stop**: that is a migration-history/schema inconsistency requiring an
investigation, not another attempt at migration.

This local schema mismatch is separate from the previously observed production
`GET /api/institution-access/requests/` HTTP 404. That production route still
requires diagnosis of the deployed backend and API proxy. Do not use this
local fix as authorization to change the production database.

## Release requirements

- `npm run check` succeeds locally and builds using the exact proposed branch.
- `node --test tests/institution-onboarding.test.mjs` succeeds.
- Django onboarding API tests run **only on a separate test database**, not production.
- Browser QA confirms the important user journeys above; attach screenshots of choice, details, review, and status states at desktop and mobile widths.
- Live `GET /api/institution-access/requests/` must stop returning HTTP 404. A successful unauthenticated `401/403` from the correct route proves routing but not complete application behavior; additionally verify an authenticated read from a safe test account.
- Production's actual Cloudflare Pages project and Railway backend service/commit must be identified before release.
- No schema migration, database reset, seed, or production configuration change without a reviewed migration plan and restorable backup.

**Do not merge the draft PR solely because static assertions pass or GitHub Actions jobs show a generic failure without running steps.**
