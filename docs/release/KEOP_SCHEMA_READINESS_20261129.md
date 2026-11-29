# KEOP — existing PostgreSQL schema presence acceptance

2026-11-29 | #252 / #356 | Release HOLD

Owner reported consolidated source/frontend checks verified at 256d6f5;
no exact new log was provided. The older classroom local doctor only
checks classroom_access table names. The new command checks managed,
routed Django model tables and local concrete columns (including automatic
many-to-many through tables), plus pending effective migration graph nodes
and recorded migration history consistency. It does not execute migrations.

In the existing Windows checkout and Python environment:

    python backend\manage.py test operations.test_keop_schema_readiness.SchemaReadinessTests -v 2
    python scripts\no_db_verify.py

Five SimpleTestCase mock-only tests, no test database or Redis.

Privately verify backend/.env and the intended existing PostgreSQL
configuration. Do not use production, a tunnel or shared infrastructure.
Then explicitly confirm:

    python backend\manage.py keop_schema_readiness --confirmed-local-postgres

The diagnostic rejects other engines and nested transactions. It requests
PostgreSQL REPEATABLE READ, READ ONLY before introspection, with per-statement
5-second and lock-wait 1-second timeouts. It uses schema catalogs and
migration recorder reads only; no model-row data, DDL, migrations or Redis.
Outputs known schema identifiers and pending migration names, never actual
record identifiers or connection details. It exits nonzero for missing
tables/columns, pending migrations, inconsistent history or audit failure.
A PASS does not verify types, nullability, constraints, indexes, migration
side effects, data correctness or the running server. A transaction may
take longer than the per-statement timeout overall. No new schema, database,
branch/worktree, CI dispatch, merge or deployment.

Use the existing read-only institution integrity audit if the schema
presence gate passes:

    python backend\manage.py audit_institution_integrity --json

Review counts in context; historical owner changes and expired terms may
be intentional, and no repairs are authorized. Do not run full Django or
automated browser suites against persistent data. The integrated acceptance
runbook's D01-D15, concurrency, Redis, recovery and exact replay still need
isolated runtime evidence; schema checks cannot satisfy them. No manual
mutation of real records for QA. All experimental flags remain disabled.
