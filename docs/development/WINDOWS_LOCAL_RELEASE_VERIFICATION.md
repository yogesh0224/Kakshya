# Native Windows release verification

Reconciles #347 into the integrated candidate without Docker or hosted runners. From Windows CMD at repo root, existing Python/Node dependencies installed:

    scripts\verify_local_windows.cmd

Safe mode runs source, frontend/build, verifier regression and Django system checks, not database tests. Use the actual candidate SHA printed by the existing release_acceptance.cmd.

Only after confirming native local PostgreSQL (no tunnel or shared server), use:

    scripts\verify_local_windows.cmd -Mode Focused -ConfirmLocalPostgres
    scripts\verify_local_windows.cmd -Mode Full -ConfirmLocalPostgres

Focused covers institution onboarding, roster revocation, storage, pairing, board memory, handoff, PIN concurrency, emergency recovery, teacher boundaries and viewport/student index tests. Full runs the five Django apps. Both generate unique DB and media names, reject unexpected PostgreSQL host/base database, verify actual server/database identity, require CREATEDB on a non-superuser local role, reject preexisting test databases, keepdb and parallel clones, and isolate cache, email, media and signing secrets. The test runner rechecks target immediately before Django database setup. The preflight queries the existing development DB read-only. A loopback address cannot detect a tunnel; explicit owner confirmation is necessary. A fresh random name reduces but does not mathematically eliminate the race between existence check and creation. Do not run competing jobs with the same test name. The wrapper intentionally retains test media for reviewed cleanup; interrupted runs can leave a disposable DB. Never remove a database merely by name prefix.

If permission is missing, ask your local DBA to provision a dedicated non-superuser local test role with CREATEDB and access to the known development DB; do not grant privileges on production or use superuser credentials. Do not post passwords or environment dumps. No production migration, deployment or branch deletion from these scripts. Browser suite and real Redis distributed tests require a separately isolated environment. Native local results do not publish GitHub CI statuses. No merge until the exact integrated candidate passes all agreed gates.

The earlier pasted 530-test log was for QR enrollment before its test fix; it is not evidence for this candidate.
