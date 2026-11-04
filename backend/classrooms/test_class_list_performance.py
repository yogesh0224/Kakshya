"""Regressions for batched, authorization-safe institution classroom lists."""
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework import status
from rest_framework.test import APITestCase

from authenticate.models import TeachingEntitlement, User
from classrooms.models import Classroom, ClassMembership
from operations.models import Institution, InstitutionMembership


class InstitutionClassListQueryTests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            username="list-owner", email="list-owner@example.test", password="Correct-Horse-71!",
        )
        self.teacher = User.objects.create_user(
            username="list-teacher", email="list-teacher@example.test", display_name="Allowed Teacher",
            password="Correct-Horse-71!",
        )
        self.disabled = User.objects.create_user(
            username="list-disabled", email="list-disabled@example.test", display_name="Disabled Teacher",
            password="Correct-Horse-71!",
        )
        self.wrong_role = User.objects.create_user(
            username="list-wrong-role", email="list-wrong-role@example.test", display_name="Wrong Role",
            password="Correct-Horse-71!",
        )
        self.inactive = User.objects.create_user(
            username="list-inactive", email="list-inactive@example.test", display_name="Inactive Teacher",
            password="Correct-Horse-71!",
        )
        self.student = User.objects.create_user(
            username="list-student", email="list-student@example.test", password="Correct-Horse-71!",
        )
        self.institution = Institution.objects.create(
            name="Performance College", code="PERF-COLLEGE",
            created_by=self.owner,
        )
        for user, role, active in (
            (self.teacher, InstitutionMembership.Role.TEACHER, True),
            (self.disabled, InstitutionMembership.Role.TEACHER, True),
            (self.wrong_role, InstitutionMembership.Role.STUDENT, True),
            (self.inactive, InstitutionMembership.Role.TEACHER, False),
            (self.student, InstitutionMembership.Role.STUDENT, True),
        ):
            InstitutionMembership.objects.create(
                institution=self.institution, user=user,
                role=role, active=active,
            )
        # A teacher role in some other institution must never authorize a
        # name for a classroom in this institution.
        another = Institution.objects.create(
            name="Unrelated College", code="UNRELATED-COLLEGE",
            created_by=self.owner,
        )
        InstitutionMembership.objects.create(
            institution=another, user=self.wrong_role,
            role=InstitutionMembership.Role.TEACHER, active=True,
        )
        for user, enabled in (
            (self.teacher, True),
            (self.disabled, False),
            (self.wrong_role, True),
            (self.inactive, True),
        ):
            TeachingEntitlement.objects.create(user=user, enabled=enabled)
        self.client.force_login(self.teacher)

    def add_class(self, number):
        room = Classroom.objects.create(
            name=f"College room {number}",
            organization=self.institution,
            created_by=self.owner,
        )
        ClassMembership.objects.bulk_create([
            ClassMembership(
                classroom=room, user=user, role=role,
            )
            for user, role in (
                (self.teacher, ClassMembership.Role.TEACHER),
                (self.disabled, ClassMembership.Role.TEACHER),
                (self.wrong_role, ClassMembership.Role.TEACHER),
                (self.inactive, ClassMembership.Role.TEACHER),
                (self.student, ClassMembership.Role.STUDENT),
            )
        ])
        return room

    def list_with_query_count(self):
        with CaptureQueriesContext(connection) as queries:
            response = self.client.get("/api/classes/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        return response.data, len(queries)

    def test_organization_teacher_names_are_batched_and_authorized(self):
        first = self.add_class(0)
        one, single_count = self.list_with_query_count()
        self.assertEqual(len(one), 1)
        for number in range(1, 12):
            self.add_class(number)
        many, multi_count = self.list_with_query_count()
        self.assertEqual(len(many), 12)
        self.assertIn(str(first.id), {item["id"] for item in many})
        for item in many:
            self.assertEqual(item["membership_role"], "teacher")
            self.assertEqual(item["student_count"], 1)
            self.assertEqual(item["teacher_name"], "Allowed Teacher")
        self.assertLessEqual(
            multi_count, single_count + 1,
            f"Institution classroom query count grew from {single_count} to {multi_count}",
        )
        self.assertLessEqual(multi_count, 9)

    def test_teacher_name_follows_current_institution_roles_and_entitlement(self):
        room = self.add_class(0)
        TeachingEntitlement.objects.filter(user=self.disabled).update(enabled=True)
        listing, _ = self.list_with_query_count()
        self.assertEqual(
            set(listing[0]["teacher_name"].split(", ")),
            {"Allowed Teacher", "Disabled Teacher"},
        )
        detail = self.client.get(f"/api/classes/{room.id}/")
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(
            set(detail.data["teacher_name"].split(", ")),
            {"Allowed Teacher", "Disabled Teacher"},
        )
        InstitutionMembership.objects.filter(
            institution=self.institution, user=self.disabled,
        ).update(active=False)
        listing, _ = self.list_with_query_count()
        self.assertEqual(listing[0]["teacher_name"], "Allowed Teacher")
