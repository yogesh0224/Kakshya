"""Mock-only schema readiness checks, no DB connections."""
from unittest.mock import MagicMock, patch

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase

from .management.commands.keop_schema_readiness import (
    compare_schema, pending_migrations, inspect_schema,
)


class SchemaReadinessTests(SimpleTestCase):
    def test_missing_tables_and_columns(self):
        describe = MagicMock(return_value=["id"])
        result = compare_schema({"teaching_example": {"id", "revision"},
                                 "missing": {"id"}}, {"teaching_example", "unrelated"}, describe)
        self.assertEqual(result["missing_tables"], ["missing"])
        self.assertEqual(result["missing_columns"], {"teaching_example": ["revision"]})
        self.assertEqual(result["expected_tables"], 2)
        describe.assert_called_once_with("teaching_example")

    def test_pending_migrations_uses_effective_graph(self):
        loader = MagicMock()
        loader.graph.leaf_nodes.return_value = [("app", "0002"), ("other", "0001")]
        loader.graph.forwards_plan.side_effect = [
            [("app", "0001"), ("app", "0002")], [("other", "0001")],
        ]
        loader.applied_migrations = {("app", "0001"): object()}
        self.assertEqual(pending_migrations(loader), ["app.0002", "other.0001"])

    def test_confirmation_required_before_inspection(self):
        with patch("operations.management.commands.keop_schema_readiness.inspect_schema") as inspect:
            with self.assertRaisesMessage(CommandError, "Privately verify"):
                call_command("keop_schema_readiness")
            inspect.assert_not_called()

    def test_unsupported_engine_and_nested_transaction_refuse_before_cursor(self):
        db = MagicMock()
        db.vendor = "sqlite"
        with self.assertRaisesMessage(CommandError, "requires the existing PostgreSQL"):
            inspect_schema(db)
        db.vendor = "postgresql"
        db.in_atomic_block = True
        with self.assertRaisesMessage(CommandError, "outside an existing transaction"):
            inspect_schema(db)
        db.cursor.assert_not_called()

    def test_read_only_transaction_precedes_introspection(self):
        db = MagicMock()
        db.vendor = "postgresql"
        db.alias = "default"
        db.in_atomic_block = False
        db.get_autocommit.return_value = True
        cursor = db.cursor.return_value.__enter__.return_value
        db.introspection.table_names.return_value = ["teaching_example"]
        db.introspection.get_table_description.return_value = [MagicMock(name="column")]
        db.introspection.get_table_description.return_value[0].name = "id"
        with patch("operations.management.commands.keop_schema_readiness.transaction.atomic") as atomic, \
                patch("operations.management.commands.keop_schema_readiness.expected_schema",
                      return_value={"teaching_example": {"id"}}), \
                patch("operations.management.commands.keop_schema_readiness.MigrationLoader") as loader:
            loader.return_value.graph.leaf_nodes.return_value = []
            def tables(active_cursor):
                self.assertIs(active_cursor, cursor)
                self.assertEqual(cursor.execute.call_args_list[0].args,
                                 ("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY",))
                return ["teaching_example"]
            db.introspection.table_names.side_effect = tables
            result = inspect_schema(db)
        atomic.assert_called_once_with(using="default")
        self.assertEqual(result["schema_presence_status"], "PASS")
        loader.return_value.check_consistent_history.assert_called_once_with(db)
