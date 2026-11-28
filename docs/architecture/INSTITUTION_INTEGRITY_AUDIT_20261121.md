# Read-only institution integrity audit

**Status:** reconciled into the integrated candidate, 28 November 2026. No schema migration, DB repair or deployment.

Use the configured existing Django database **without** creating a new database or running `manage.py test`. This command executes read-only ORM queries and prints aggregate counts only; it never saves, deletes, activates, suspends or modifies account/organization data.

## Run (Windows Command Prompt)

```bat
cd C:\Users\PC\Desktop\Kakshya
git status --short
git fetch origin
git switch chore/reconcile-isolated-windows-tests-20261128
git pull --ff-only
python backend/manage.py check
python backend/manage.py audit_institution_integrity
```

The command is included in the combined release candidate.

For structured aggregate output:

```bat
python backend/manage.py audit_institution_integrity --json
```

On PostgreSQL the command runs within an explicit REPEATABLE READ, READ ONLY transaction, providing a consistent snapshot and database-level write protection. It refuses nested transactions. SQLite fallback uses SELECT-only ORM queries without that database-level guarantee. The command uses the Django database connection selected by your existing environment/settings. Verify that it points at the intended database first. It does not make a new test database, change `DATABASES`, or call migrations. Read-only queries can still produce normal load; run outside peak hours on a large live deployment.

## Meaning of the counts

- `institutions`: all institution records, active or inactive.
- `active_institutions_without_owner`: active schools with no active owner membership. Older manually created schools may intentionally be ownerless.
- `active_institutions_with_multiple_owners`: schools with more than one active owner membership. Needs policy review, not an automatic deletion.
- `recorded_teacher_seat_overages`: schools with more active teacher memberships than the seats in their most recently updated subscription **record** marked `active` or `trialing`. This mirrors the current recorded-status behavior; it is not a claim that an expired subscription grants/denies access.
- `active_teacher_assignments_without_matching_institution_role`: active school classroom teacher roles without an active institution owner, coordinator, manager or teacher membership.
- `active_student_assignments_without_matching_institution_role`: active school classroom student roles without an active institution student membership.
- `approved_requests_without_institution`: applications labeled approved without a linked institution.
- `approved_requests_without_active_requester_owner_role`: approved applications with an institution but whose original applicant is no longer an active owner there. Owner replacement or recovery may be legitimate.
- `current_status_subscriptions_past_end_date`: institution subscription records still labeled `active` or `trialing` despite a past `ends_at`. The application does **not** currently enforce subscription expiry consistently across classroom APIs.

The command does not identify or automatically fix individuals. **A nonzero value is a review signal, not automatically a data-corruption verdict.** Use normal institutional authorization and audit procedures to investigate specific cases before any corrective action.

## Regression tests (isolated test database only)

```bat
python backend/manage.py test operations.test_institution_integrity --noinput
```

Django `test` normally creates and drops an isolated temporary database, unlike the audit command. Do **not** point the test database at a production DB or treat it as a read-only operation. The command's regression cases cover an ordinary institution, inconsistent historical records, privacy-safe counts, and its SELECT-only query contract.

## Boundaries

This command does not determine payment eligibility, run a billing reconciliation, check the complete class/session state machine, guarantee request concurrency safety, or replace API/browser acceptance testing. Django's normal authentication/permission checks remain authoritative. Owner has declined creation of any further database; isolated Django tests are therefore deferred, not passed. Record the existing database diagnostic and manual acceptance separately. No automatic repair, merge or deployment.
