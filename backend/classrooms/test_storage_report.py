"""The storage diagnostic is bounded and must not disclose individual data."""
from io import StringIO
from unittest.mock import patch, MagicMock

from django.db import connection

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase, TestCase

from authenticate.models import User
from teaching.models import ClassMemory, TeachingSession
from .models import Classroom, ResourceAsset


class ClassroomStorageReportTests(TestCase):
    def setUp(self):
        self.person = User.objects.create_user(
            username="storage-report-private-teacher",
            password="Test-Only-Storage-Report-42!",
        )
        self.classroom = Classroom.objects.create(
            name="Private Student Info", created_by=self.person,
        )
        ResourceAsset.objects.create(
            uploaded_by=self.person,
            original_name="do-not-show-this-file.pdf",
            kind=ResourceAsset.Kind.PDF,
            file="private/test-only-object-name.pdf",
            size_bytes=123,
        )
        for index in range(2):
            session = TeachingSession.objects.create(
                classroom=self.classroom, started_by=self.person,
                mode=TeachingSession.Mode.CLASSROOM,
                status=TeachingSession.Status.ENDED,
            )
            ClassMemory.objects.create(
                classroom=self.classroom, session=session,
                committed_by=self.person,
                title="Very private classroom lesson",
                snapshot={"trace": [{"private": "Sensitive lesson details"}], "index": index},
            )

    def test_command_reports_bounded_aggregates_not_names_or_contents(self):
        output = StringIO()
        call_command("classroom_storage_report", max_memories=1, stdout=output)
        report = output.getvalue()
        self.assertIn("Original Library assets: 1", report)
        self.assertIn("Original upload bytes (DB metadata): 123", report)
        self.assertIn("Class Memory records: 2", report)
        self.assertIn("Class Memory snapshots inspected: 1", report)
        self.assertIn("Partial sample only", report)
        for private_value in (
            "storage-report-private-teacher", "Private Student Info",
            "do-not-show-this-file.pdf", "Sensitive lesson details",
            "Very private classroom lesson", "private/test-only-object-name.pdf",
        ):
            self.assertNotIn(private_value, report)

    def test_invalid_sample_limit_is_rejected_before_reading(self):
        with self.assertRaises(CommandError):
            call_command("classroom_storage_report", max_memories=0)


    def test_native_report_returns_scalar_sizes_without_selecting_snapshot_json(self):
        if connection.vendor != "postgresql":
            self.skipTest("PostgreSQL datum size diagnostic")
        from django.test.utils import CaptureQueriesContext
        output = StringIO()
        with CaptureQueriesContext(connection) as queries:
            call_command("classroom_storage_report", max_memories=1,
                         postgres_json_sizes=True, stdout=output)
        report = output.getvalue()
        self.assertIn("Inspected snapshot PostgreSQL datum bytes:", report)
        self.assertIn("Teaching moment viewport history:", report)
        self.assertIn("Partial sample only", report)
        self.assertNotIn("Sensitive lesson details", report)
        sizes = [q["sql"] for q in queries.captured_queries
                 if "pg_column_size(" in q["sql"]]
        self.assertEqual(len(sizes), 5, sizes)
        self.assertTrue(all("LIMIT 1" in sql for sql in sizes))
        self.assertTrue(all('AS "keop_bytes"' in sql for sql in sizes))


class StorageReportScalarTests(SimpleTestCase):
    def test_sample_projects_only_bounded_scalar_lengths(self):
        from .management.commands.classroom_storage_report import postgres_json_sample
        model = MagicMock()
        query = model.objects.order_by.return_value.annotate.return_value
        values = query.values_list.return_value
        values.__getitem__.return_value.iterator.return_value = iter([12, None, 28])
        self.assertEqual(postgres_json_sample(
            model, "snapshot", ("-created_at", "-pk"), 3,
        ), (3, 40))
        model.objects.order_by.assert_called_once_with("-created_at", "-pk")
        expression = model.objects.order_by.return_value.annotate.call_args.kwargs["keop_bytes"]
        self.assertEqual(expression.extra["function"], "pg_column_size")
        self.assertEqual(expression.source_expressions[0].name, "snapshot")
        query.values_list.assert_called_once_with("keop_bytes", flat=True)
        values.__getitem__.assert_called_once_with(slice(None, 3))

    def test_native_mode_rejects_non_postgresql_before_queries(self):
        with patch("classrooms.management.commands.classroom_storage_report.connection") as db:
            db.vendor = "sqlite"
            with self.assertRaisesMessage(CommandError, "requires PostgreSQL"):
                call_command("classroom_storage_report", max_memories=1,
                             postgres_json_sizes=True, stdout=StringIO())
