# KEOP — bounded PostgreSQL storage accounting

2026-11-28 | #252 / #295

The existing asset quota, protected deletion and read-only orphan audit remain.
Storage diagnostics previously transferred full Class Memory JSON to Python
to estimate compact JSON size, and did not quantify retained stage, annotation,
moment ink or viewport data. No evidence currently justifies deduplication or
deleting retained lesson objects.

The existing classroom_storage_report now supports an opt-in PostgreSQL-only
mode. It projects pg_column_size(field) for a deterministic bounded recent
sample of each of five JSON fields; only scalar lengths cross the connection.
It sums in Python without deserializing private lesson JSON. Null values
contribute zero bytes. The normal portable estimate remains unchanged.

Run only against your verified existing local configuration:

    python backend\manage.py classroom_storage_report --max-memories 500 --postgres-json-sizes

The cap applies independently to each field (up to 2500 scalar rows for the
example), not a global cap. The PostgreSQL datum size may reflect compression;
it is neither compact JSON text length nor total physical table/TOAST/index
allocation. The database still must inspect rows; query plans, lock/I/O and
CPU are unmeasured. Samples are not a consistent point-in-time inventory or
a provider bill. Derivative object bytes, originals' actual disk use, orphan
objects, backups and bandwidth require separate inventory. No content or
identifiers printed, no file opens, object-store requests, cleanup, schema
changes or migrations. Native mode refuses SQLite; omit flag there.

Two mock-only SimpleTestCase checks cover scalar projection and vendor refusal;
one PostgreSQL integration test specifies bounded SQL and output, requires a
disposable DB and must NOT be executed under current owner constraints.
Run no_db_verify.py and npm run check; optionally run only the named
StorageReportScalarTests class, and the read-only report above. No new
worktree/database or deployment. Costs and actual storage sizes are unknown.
