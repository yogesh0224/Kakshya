"""Regression tests for the read-only institution data integrity audit.

Tests use Django's normal isolated test database. The command itself is
read-only and is safe for an existing database when run outside the test runner.
"""
import json
from datetime import timedelta
from io import StringIO

from django.core.management import call_command
from django.db import connection
from django.test import TransactionTestCase
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from authenticate.models import User
from classrooms.models import Classroom, ClassMembership
from operations.models import (
    Institution, InstitutionAccessRequest, InstitutionMembership, Subscription,
)


class InstitutionIntegrityAuditTests(TransactionTestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            username="audit-owner", email="owner@audit.example",
            password="Audit-Only-71!",
        )
        self.teacher = User.objects.create_user(
            username="audit-teacher", email="teacher@audit.example",
            password="Audit-Only-71!",
        )
        self.teacher_two = User.objects.create_user(
            username="audit-teacher-two", email="teacher2@audit.example",
            password="Audit-Only-71!",
        )
        self.student = User.objects.create_user(
            username="audit-student", email="student@audit.example",
            password="Audit-Only-71!",
        )

    def read_report(self):
        output = StringIO()
        with CaptureQueriesContext(connection) as captured:
            call_command("audit_institution_integrity", as_json=True, stdout=output)
        self.assertGreater(len(captured), 0)
        for query in captured:
            sql = query["sql"].strip().upper()
            self.assertTrue(
                sql.startswith("SELECT")
                or (sql.startswith('DECLARE "_DJANGO_CURS_') and " NO SCROLL CURSOR FOR SELECT " in sql)
                or sql in {
                    "BEGIN", "COMMIT",
                    "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY",
                },
                f"Unexpected audit statement: {query['sql']}",
            )
        if connection.vendor == "postgresql":
            self.assertTrue(any("READ ONLY" in query["sql"].upper() for query in captured))
        return json.loads(output.getvalue())

    def test_audits_valid_institution_without_raising_findings(self):
        org = Institution.objects.create(
            name="Well Configured Academy", code="AUDIT-OK",
            created_by=self.owner,
        )
        InstitutionMembership.objects.create(
            institution=org, user=self.owner,
            role=InstitutionMembership.Role.OWNER,
        )
        InstitutionMembership.objects.create(
            institution=org, user=self.teacher,
            role=InstitutionMembership.Role.TEACHER,
        )
        room = Classroom.objects.create(
            name="Science", subject="Physics",
            institution=org.name, organization=org, created_by=self.owner,
        )
        ClassMembership.objects.create(
            classroom=room, user=self.teacher,
            role=ClassMembership.Role.TEACHER,
            status=ClassMembership.Status.ACTIVE,
        )
        report = self.read_report()
        self.assertEqual(report.pop("institutions"), 1)
        self.assertTrue(all(value == 0 for value in report.values()), report)

    def test_flags_legacy_and_mismatched_state_without_mutating_rows(self):
        org = Institution.objects.create(
            name="Review Needed College", code="AUDIT-REVIEW",
            created_by=self.owner,
        )
        for user in (self.teacher, self.teacher_two):
            InstitutionMembership.objects.create(
                institution=org, user=user,
                role=InstitutionMembership.Role.TEACHER,
            )
        Subscription.objects.create(
            institution=org, plan=Subscription.Plan.INSTITUTION,
            status=Subscription.Status.ACTIVE, teacher_seats=1,
            starts_at=timezone.now() - timedelta(days=10),
            ends_at=timezone.now() - timedelta(days=1),
        )
        room = Classroom.objects.create(
            name="Grade 9", subject="English",
            institution=org.name, organization=org, created_by=self.owner,
        )
        ClassMembership.objects.create(
            classroom=room, user=self.owner,
            role=ClassMembership.Role.TEACHER,
            status=ClassMembership.Status.ACTIVE,
        )
        ClassMembership.objects.create(
            classroom=room, user=self.student,
            role=ClassMembership.Role.STUDENT,
            status=ClassMembership.Status.ACTIVE,
        )
        InstitutionAccessRequest.objects.create(
            requester=self.owner, institution_name="Unlinked School",
            contact_email="unlinked@audit.example",
            status=InstitutionAccessRequest.Status.APPROVED,
        )
        InstitutionAccessRequest.objects.create(
            requester=self.student, institution_name=org.name,
            contact_email="student@audit.example",
            institution=org, status=InstitutionAccessRequest.Status.APPROVED,
        )

        report = self.read_report()
        self.assertEqual(report, {
            "institutions": 1,
            "active_institutions_without_owner": 1,
            "active_institutions_with_multiple_owners": 0,
            "recorded_teacher_seat_overages": 1,
            "active_teacher_assignments_without_matching_institution_role": 1,
            "active_student_assignments_without_matching_institution_role": 1,
            "approved_requests_without_institution": 1,
            "approved_requests_without_active_requester_owner_role": 1,
            "current_status_subscriptions_past_end_date": 1,
        })
        self.assertTrue(ClassMembership.objects.filter(
            classroom=room, status=ClassMembership.Status.ACTIVE,
        ).count() == 2)
        self.assertEqual(InstitutionMembership.objects.filter(
            institution=org, active=True,
        ).count(), 2)

    def test_text_output_explicitly_says_read_only(self):
        output = StringIO()
        call_command("audit_institution_integrity", stdout=output)
        self.assertIn("read-only", output.getvalue())
        self.assertIn("does not enforce subscriptions", output.getvalue())
