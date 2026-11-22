# Native Windows test workflow (no Docker, no self-hosted runner)

Owner decision (2026-11-22): run Kakshya validation **directly on the Windows
development computer**, with native PostgreSQL and the normal local Python/Node
tooling. Do not provision WSL, Docker Desktop or any GitHub Actions runner.
The earlier Docker-based draft PR #346 was closed without merging.

## Preflight

1. Work in your normal local repository (e.g. `C:\Users\PC\Desktop\Kakshya`)
   and ensure Python, Node.js/npm and your **local** PostgreSQL service work.
2. Use the `backend/.env` file documented in
   [LOCAL_POSTGRESQL.md](./LOCAL_POSTGRESQL.md); do **not** put production
   DATABASE_URL/POSTGRES_* credentials here. A locally running Django server
   can still be pointed at a remote database, so inspect `POSTGRES_HOST`.
3. Install dependencies once from the project root (use your usual activated
   Python venv if one is configured):

   ```bat
   npm ci
   python -m pip install -r backend\requirements.txt
   ```

4. Make sure your development PostgreSQL role has `CREATEDB` privilege, used
   by Django's test runner to create its **separate disposable test DB**.
   If it does not, ask your local PostgreSQL administrator to grant it to
   your local-only developer role; **never** change production role grants.

## Run verification with PowerShell, directly on Windows

From the repository root in **Windows CMD**:

```bat
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\verify_local_windows.ps1
```

This safe default runs:
- `python scripts/no_db_verify.py`
- `python -m unittest discover -s tests -p test_no_db_verify.py -v`
- `npm run check` (full frontend tests + a real Vite production build)
- `python backend/manage.py check`

It **does not create, migrate or query** a PostgreSQL database. It reads only
source files for the verifier, runs frontend checks, and loads Django config
for the system check.

For the targeted institution API tests, **after confirming the locally
configured PostgreSQL target**:

```bat
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\verify_local_windows.ps1 -Mode Focused -ConfirmLocalPostgres
```

For the **full Django backend test suite**:

```bat
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\verify_local_windows.ps1 -Mode Full -ConfirmLocalPostgres
```

In both modes, the script:
- refuses remote/non-loopback PG hostnames and unexpected base database names
- requires affirmative `-ConfirmLocalPostgres` before any database access
- generates an unpredictable `test_kakshya_local_<32 hex digits>` test DB
- queries `pg_database` read-only and **aborts if the chosen test DB already
  exists** before starting Django's test runner
- runs Django test migrations against that disposable database, **not the
  existing `kakshya` development database**
- disables Redis and remote object storage for that test process, isolates
  test-upload files in a temporary directory, and restores process settings
  afterward
- stops at the first failed step and returns a failing exit code.

PostgreSQL still needs to be installed and running **natively**, as already
described in `LOCAL_POSTGRESQL.md`. The local role needs permission to
create a test database. The PostgreSQL base database will be connected to
read-only to check that the candidate test DB name does not exist.
The guard uses `scripts/verify_local_postgres_target.py` as a normal Python
file, avoiding PowerShell's loss of nested quote characters in `manage.py
shell -c` commands. It is read-only and does not apply migrations. A loopback
address is **not proof** that an SSH tunnel is not redirecting the connection
to production. Never run `-ConfirmLocalPostgres` if you have a tunnel or
production-forwarding proxy active.

If a test run is interrupted, a disposable database with a name beginning
`test_kakshya_local_` may remain. Inspect it by name and verify its owner
and contents before cleaning it up manually. The script never deletes a
pre-existing database.

### Browser acceptance tests

The repository also contains **real Chromium/Firefox browser tests**.
They require a running Django/Vite pair, Python Playwright, compatible browser
binaries, and an isolated local PostgreSQL database populated with
browser-only test fixtures. Their fixtures intentionally create logins and
institution data. **Do not** run `python tests/run_browser_suite.py`
against your everyday database, let alone production. This script currently
runs all frontend and Django backend checks; it **does not claim to run the
browser suite**. We should implement or verify an equally isolated native
Windows browser harness before counting browser acceptance as passing.

## The deployment constraint this does not remove

The GitHub-hosted Actions jobs are blocked by the account's exhausted
included minutes (the verified annotation reads: "The job was not started
because recent account payments have failed or your spending limit needs to
be increased."). Native local test runs **do not publish GitHub check results**.

Cloudflare Pages successfully deployed the frontend commit `fc0c7bac`.
The production institution API still returned HTTP 404 on
`GET /api/institution-access/requests/`. The documented upstream is a Railway
backend run by a collaborator, outside the currently connected Railway
workspace. If Railway's **Wait for CI** option is enabled, local passing tests
alone will **not** unblock the automatic backend deployment. Whether Wait for
CI is enabled has **not** been verified.

No test script should falsely mark GitHub checks as passing or remove
required workflow checks solely to force a Railway release. Do not attempt
production database migrations from a local environment unless the actual
production database, service identity, backup, and migration order have been
verified. The new institution phone code expects operations migrations
`0005` and `0006`; running that backend against an unmigrated database
produces HTTP 500 errors on institution and class queries.

**Release gate:** Pass native frontend and Django checks; establish a valid
backend release mechanism (or regain authorized access to the existing
Railway service), back up the production database, plan/apply migrations,
then verify authenticated institution onboarding and classes live.
