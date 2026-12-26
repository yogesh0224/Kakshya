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


    def test_managed_roster_counts_and_names_exclude_stale_assignments(self):
        room = self.add_class(0)
        # Wrong role at this institution, even if the same user is a
        # student in a different school, cannot authorize this assignment.
        wrong_student = User.objects.create_user(username="wrong-student", email="wrong-student@example.test", display_name="Hidden wrong student")
        inactive_student = User.objects.create_user(username="inactive-student", email="inactive-student@example.test", is_active=False)
        revoked_student = User.objects.create_user(username="revoked-student", email="revoked-student@example.test")
        paused_student = User.objects.create_user(username="paused-student", email="paused-student@example.test")
        for user, role, active in (
            (wrong_student, "teacher", True),
            (inactive_student, "student", True),
            (revoked_student, "student", False),
            (paused_student, "student", True),
        ):
            InstitutionMembership.objects.create(institution=self.institution, user=user, role=role, active=active)
            ClassMembership.objects.create(classroom=room, user=user, role="student",
                status="paused" if user == paused_student else "active")
        another = Institution.objects.get(code="UNRELATED-COLLEGE")
        InstitutionMembership.objects.create(institution=another, user=wrong_student, role="student")
        TeachingEntitlement.objects.filter(user=self.disabled).update(enabled=True)
        User.objects.filter(pk=self.disabled.pk).update(is_active=False)
        listing, queries = self.list_with_query_count()
        detail = self.client.get(f"/api/classes/{room.pk}/")
        roster = self.client.get(f"/api/classes/{room.pk}/memberships/")
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(roster.status_code, 200)
        self.assertEqual(listing[0]["student_count"], 1)
        self.assertEqual(detail.data["student_count"], 1)
        self.assertEqual(listing[0]["teacher_name"], "Allowed Teacher")
        self.assertEqual(detail.data["teacher_name"], "Allowed Teacher")
        self.assertEqual({item["user_id"] for item in roster.data},
                         {str(self.teacher.pk), str(self.student.pk)})
        self.assertLessEqual(queries, 9)

        # A former student cannot even query their old managed join state.
        url = f"/api/classes/{room.pk}/join-requests/mine/"
        self.client.force_login(self.student)
        self.assertEqual(self.client.get(url).data["membership_role"], "student")
        InstitutionMembership.objects.filter(institution=self.institution, user=self.student).update(active=False)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.client.get("/api/classes/").data, [])

    def test_personal_roster_still_shows_paused_students_for_management(self):
        room = Classroom.objects.create(name="Personal tuition", created_by=self.teacher)
        ClassMembership.objects.create(classroom=room, user=self.teacher, role="teacher")
        ClassMembership.objects.create(classroom=room, user=self.student, role="student", status="paused")
        response = self.client.get(f"/api/classes/{room.pk}/memberships/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual({item["user_id"]: item["status"] for item in response.data},
                         {str(self.teacher.pk): "active", str(self.student.pk): "paused"})
        self.assertEqual(self.client.get(f"/api/classes/{room.pk}/").data["student_count"], 0)

    def test_stale_in_memory_authenticated_user_cannot_keep_class_access(self):
        from rest_framework.test import APIClient
        room = self.add_class(0)
        client = APIClient()
        client.force_authenticate(user=self.teacher)
        User.objects.filter(pk=self.teacher.pk).update(is_active=False)
        self.assertTrue(self.teacher.is_active)
        self.assertEqual(client.get("/api/classes/").data, [])
        self.assertEqual(client.get(f"/api/classes/{room.pk}/").status_code, 403)
        self.assertEqual(client.get(f"/api/classes/{room.pk}/memberships/").status_code, 403)
