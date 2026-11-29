"""No database connections: configuration and SQL-report contract checks."""
from datetime import datetime, timezone
from io import StringIO
import json
from unittest.mock import MagicMock, patch

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase, override_settings

from .management.commands.keop_infrastructure_report import (
    configuration, postgres_baseline, DATABASE_SQL, TABLE_SQL,
)


class InfrastructureReportTests(SimpleTestCase):
    @override_settings(
        CACHES={"default": {"BACKEND": "django.core.cache.backends.redis.RedisCache",
                            "LOCATION": "redis://private-secret.invalid"}},
        STORAGES={"default": {"BACKEND": "storages.backends.s3.S3Storage",
                              "OPTIONS": {"access_key": "private-key"}}},
    )
    def test_configuration_does_not_connect_or_emit_credentials(self):
        db = MagicMock()
        db.vendor = "postgresql"
        db.settings_dict = {"CONN_MAX_AGE": 60, "PASSWORD": "private-password",
                            "HOST": "private-host"}
        result = configuration(db)
        self.assertEqual(result["cache_backend"], "redis")
        self.assertEqual(result["storage_backend"], "s3")
        self.assertEqual(result["connection_max_age_seconds"], 60)
        self.assertNotIn("private-", json.dumps(result))
        db.cursor.assert_not_called()

    def test_default_command_never_connects(self):
        with patch("operations.management.commands.keop_infrastructure_report.connection") as db:
            db.vendor = "sqlite"
            db.settings_dict = {"CONN_MAX_AGE": 0}
            out = StringIO()
            call_command("keop_infrastructure_report", stdout=out)
            data = json.loads(out.getvalue())
            self.assertNotIn("postgres", data)
            self.assertEqual(data["configuration"]["database_backend"], "sqlite")
            db.cursor.assert_not_called()

    def test_postgres_report_uses_two_fixed_selects_and_preserves_unknowns(self):
        db = MagicMock()
        db.vendor = "postgresql"
        cursor = db.cursor.return_value.__enter__.return_value
        reset = datetime(2026, 11, 29, tzinfo=timezone.utc)
        cursor.fetchone.return_value = (1000, 100, 3, 50, 2, 4, 60, 1, 90, 0, reset)
        cursor.fetchall.return_value = [("teaching", 2, 400, 8, None)]
        result = postgres_baseline(db)
        self.assertEqual(result["current_database_connections"], 3)
        self.assertEqual(result["cluster_max_connections"], 100)
        self.assertEqual(result["stats_reset"], reset.isoformat())
        self.assertEqual(result["cumulative"]["temporary_bytes"], 90)
        self.assertIsNone(result["table_groups"][0]["estimated_dead_rows"])
        self.assertEqual([call.args for call in cursor.execute.call_args_list],
                         [(DATABASE_SQL,), (TABLE_SQL,)])
        self.assertTrue(all(sql.lstrip().startswith("SELECT") for sql in (DATABASE_SQL, TABLE_SQL)))

    def test_sqlite_refuses_postgres_mode_before_cursor(self):
        db = MagicMock()
        db.vendor = "sqlite"
        with self.assertRaisesMessage(CommandError, "requires the existing PostgreSQL"):
            postgres_baseline(db)
        db.cursor.assert_not_called()
