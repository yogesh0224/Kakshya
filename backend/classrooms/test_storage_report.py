"""The storage diagnostic is bounded and must not disclose individual data."""
from io import StringIO

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase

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
