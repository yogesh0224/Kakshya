# PIN / classroom board concurrency gate — PostgreSQL

**Status:** Draft regression gate, 21 November 2026. No deployment, migrations, or live database changes.

## Why real database concurrency matters

The preceding `test_pin_revocation_lock_order` tests simulate role or account changes when the institution lock is requested. They do **not** establish that PostgreSQL actually blocks another connection or that our lock ordering avoids deadlocks.

`backend/classroom_access/test_pin_postgres_concurrency.py` adds real two-connection tests using Django `TransactionTestCase`, one parent transaction, and a separate worker thread with its own PostgreSQL connection. The parent locks the institution row. The worker attempts a real service call and must block in `SELECT ... FOR UPDATE`. The parent polls PostgreSQL `pg_blocking_pids(worker_pid)` and **requires** its own backend PID to appear as a blocker. Only then does the parent commit an authorization change and let the worker finish.

This means the tests cannot accidentally pass solely from a thread sleep, early permission rejection, or the mock-based timing harness. A permission change is applied only **after observing the real PostgreSQL blocker**. Worker fixture errors are sent to the parent explicitly instead of appearing as an unexplained readiness timeout. Every negative case checks the post-commit state. The control case confirms a valid teacher can still issue a PIN after an uncontested lock is released.

## Scenarios

| Test case | Expected outcome after the competing transaction commits |
| --- | --- |
| Delegated PIN issue vs revoked coordinator | PermissionDenied; no new daily PIN |
| Shared institution PIN issue vs revoked coordinator | PermissionDenied; no new shared PIN |
| Teacher PIN revoke vs revoked coordinator | PermissionDenied; existing PIN not revoked |
| Shared PIN revoke vs revoked coordinator | PermissionDenied; existing shared PIN not revoked |
| Delegated PIN issue vs disabled coordinator account | PermissionDenied; no new PIN |
| Self-service PIN issue vs removed institution/class assignment | ValidationError; no new PIN |
| Self-service PIN issue vs disabled teacher account | ValidationError; no new PIN |
| PIN reveal vs removed teacher and revoked PIN | PermissionDenied; no plaintext reveal audit |
| PIN reveal vs disabled teacher account | PermissionDenied; no plaintext reveal audit |
| Board PIN claim vs school teacher removal | PermissionDenied; no active classroom TeachingSession |
| Legitimate self-service PIN issue after lock released | Succeeds; one valid PIN exists |

The board claim case uses a deliberately fabricated *test-only* lobby session and patches its board-binding validation to isolate **institution row-lock authorization**; other board/QR HTTP tests continue to verify actual pairing, board token and activation security. It must not be interpreted as an end-to-end board penetration test.

## Safe Windows Command Prompt execution

From a local checkout **with a disposable PostgreSQL test database configuration**, not with a Django TEST database alias pointing to your existing live data:

```bat
cd C:\Users\PC\Desktop\Kakshya
git status --short
git fetch origin
git switch --track origin/test/postgres-pin-concurrency-20261121
python backend/manage.py check
python backend/manage.py test classroom_access.test_pin_postgres_concurrency --noinput --parallel 1
```

If this branch already exists locally, `git switch test/postgres-pin-concurrency-20261121` and `git pull --ff-only`.

**Important:** Django's test runner normally creates and destroys a separate database such as `test_kakshya` on the configured PostgreSQL server. A test run is *not* a read-only operation, and `TransactionTestCase` flushes rows. If you have configured `DATABASES["default"]["TEST"]["NAME"]`, check that it is **not** the deployed database name. Never point these tests at the current application database. No existing data needs to be migrated or copied for the test fixtures. For read-only checks of your current database, use `python backend/manage.py check` or the separate integrity-audit command on its draft branch instead.

The database user must have CREATE DATABASE permission (or an independently provisioned disposable test database). If that is unavailable, do **not** work around it by running TransactionTestCase on production data. SQLite and other non-PostgreSQL databases are intentionally treated as **test failures**, not skips: a green run with eleven skipped race checks would be a false release signal. Use a verified disposable PostgreSQL test database.

## Pass/fail interpretation

- Any PostgreSQL lock wait not detected through `pg_blocking_pids()` fails the test rather than giving false confidence, **without executing the test's permission mutation**.
- PostgreSQL is mandatory; using SQLite causes the suite to fail instead of quietly skipping all 11 security cases.
- The reused classroom fixture calls `cache.clear()`, so this suite explicitly overrides Django's default cache with an isolated in-memory cache. It cannot inadvertently flush the application's configured shared Redis cache.
- A worker blocked beyond its PostgreSQL session lock timeout fails. A suspected deadlock, lost connection, unhandled IntegrityError or unexpected successful authorization must be investigated, not retried blindly.
- The suite should run with `--parallel 1` because it creates its own internal worker threads.
- Run the earlier mock-based tests and HTTP attack tests as a separate gate:
  ```bat
  python backend/manage.py test classroom_access.test_pin_revocation_lock_order classroom_access.test_pin_reveal classrooms.test_library_attack_matrix --noinput --parallel 1
  ```
- After these pass, carry out a real browser session-switch check and manual board/QR approval. None of this proves every possible lock-order cycle across the whole application.

## Engineering limits

These tests use **two distinct PostgreSQL backend PIDs**, not an actual two-server deployment. They prove the tested row-lock contention, post-lock authorization and final state. They cannot prove behavior under every reverse proxy, cache, physical board, external worker or network fault. Full Vite/build and Playwright acceptance remain separate release gates.

**Not executed by this assistant:** Access to the private repository is via GitHub operations only, without the complete Django checkout, dependencies or a disposable PostgreSQL database. Run the gate locally and use the output to drive any follow-up fixes before merging.
