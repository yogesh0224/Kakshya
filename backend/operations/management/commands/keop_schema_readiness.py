"""PostgreSQL-only, enforced read-only candidate schema readiness diagnostic."""
import json

from django.apps import apps
from django.core.management.base import BaseCommand, CommandError
from django.db import connection, router, transaction
from django.db.migrations.exceptions import InconsistentMigrationHistory
from django.db.migrations.loader import MigrationLoader


def expected_schema(db):
    tables = {}
    for model in apps.get_models(include_auto_created=True):
        if not model._meta.can_migrate(db) or not router.allow_migrate_model(db.alias, model):
            continue
        tables.setdefault(model._meta.db_table, set()).update(
            field.column for field in model._meta.local_concrete_fields if field.column
        )
    return tables


def compare_schema(expected, found, describe):
    missing_tables = sorted(set(expected) - set(found))
    missing_columns = {}
    for table in sorted(set(expected) & set(found)):
        missing = sorted(expected[table] - set(describe(table)))
        if missing:
            missing_columns[table] = missing
    return {
        "expected_tables": len(expected),
        "missing_tables": missing_tables,
        "missing_columns": missing_columns,
    }


def pending_migrations(loader):
    # Use the loader's effective graph, including its replacement handling.
    # Do not instantiate an executor or run a migration operation.
    required = set()
    for leaf in loader.graph.leaf_nodes():
        required.update(loader.graph.forwards_plan(leaf))
    return sorted(".".join(key) for key in required - set(loader.applied_migrations))


def inspect_schema(db):
    if db.vendor != "postgresql":
        raise CommandError("This audit requires the existing PostgreSQL database.")
    if db.in_atomic_block or not db.get_autocommit():
        raise CommandError("Run outside an existing transaction.")
    with transaction.atomic(using=db.alias):
        with db.cursor() as cursor:
            cursor.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
            cursor.execute("SET LOCAL statement_timeout = '5s'")
            cursor.execute("SET LOCAL lock_timeout = '1s'")
            expected = expected_schema(db)
            found = db.introspection.table_names(cursor)
            report = compare_schema(
                expected, found,
                lambda table: [field.name for field in db.introspection.get_table_description(cursor, table)],
            )
        loader = MigrationLoader(db)
        report["pending_migrations"] = pending_migrations(loader)
        try:
            loader.check_consistent_history(db)
        except InconsistentMigrationHistory:
            report["migration_history_consistent"] = False
        else:
            report["migration_history_consistent"] = True
    report["schema_presence_status"] = (
        "HOLD" if report["missing_tables"] or report["missing_columns"]
        or report["pending_migrations"] or not report["migration_history_consistent"]
        else "PASS"
    )
    return report


class Command(BaseCommand):
    help = "Read-only PostgreSQL table/column and recorded migration presence audit."
    requires_system_checks = []
    requires_migrations_checks = False

    def add_arguments(self, parser):
        parser.add_argument("--confirmed-local-postgres", action="store_true",
                            help="Confirm you privately verified the existing local PostgreSQL configuration.")

    def handle(self, *args, **options):
        if not options["confirmed_local_postgres"]:
            raise CommandError("Privately verify the intended local database before using --confirmed-local-postgres.")
        try:
            report = inspect_schema(connection)
        except CommandError:
            raise
        except Exception as exc:
            # Driver exceptions can contain connection settings. Never print
            # exception text, SQL parameters or database identity.
            raise CommandError("Read-only schema audit failed: " + type(exc).__name__) from None
        report["release_status"] = "HOLD"
        report["scope"] = (
            "Table/column presence and recorded migrations only; "
            "not type, constraint, index, data integrity or runtime acceptance."
        )
        self.stdout.write(json.dumps(report, indent=2))
        if report["schema_presence_status"] != "PASS":
            raise CommandError("Schema presence check requires review; no migrations applied.")
