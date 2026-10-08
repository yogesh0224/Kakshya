from rest_framework import status
from rest_framework.test import APITestCase

from authenticate.models import TeachingEntitlement, User
from .models import ClassMembership, Classroom, Resource


class ClassroomApiTests(APITestCase):
    def setUp(self):
        self.teacher = User.objects.create_user(
            username="teacher",
            email="teacher@example.com",
            display_name="Teacher",
            password="Correct-Horse-71!",
        )
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        self.student = User.objects.create_user(
            username="student",
            email="student@example.com",
            display_name="Student",
            password="Correct-Horse-71!",
        )

    def test_create_class_creates_teacher_membership(self):
        self.client.force_login(self.teacher)
        response = self.client.post(
            "/api/classes/",
            {"name": "DBMS", "subject": "Database Management Systems"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        classroom = Classroom.objects.get(id=response.data["id"])
        membership = ClassMembership.objects.get(
            classroom=classroom,
            user=self.teacher,
        )
        self.assertEqual(membership.role, ClassMembership.Role.TEACHER)
        self.assertEqual(membership.status, ClassMembership.Status.ACTIVE)

    def test_account_without_teaching_access_cannot_create_class(self):
        self.client.force_login(self.student)
        response = self.client.post(
            "/api/classes/",
            {"name": "Should not exist"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(Classroom.objects.count(), 0)

    def test_students_only_receive_class_visible_resources(self):
        classroom = Classroom.objects.create(
            name="DBMS",
            subject="Database Management Systems",
            created_by=self.teacher,
        )
        ClassMembership.objects.create(
            classroom=classroom,
            user=self.teacher,
            role=ClassMembership.Role.TEACHER,
        )
        ClassMembership.objects.create(
            classroom=classroom,
            user=self.student,
            role=ClassMembership.Role.STUDENT,
        )
        Resource.objects.create(
            classroom=classroom,
            uploaded_by=self.teacher,
            name="Shared.pdf",
            kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.CLASS_VISIBLE,
        )
        Resource.objects.create(
            classroom=classroom,
            uploaded_by=self.teacher,
            name="Teacher notes.pdf",
            kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.TEACHER_PRIVATE,
        )

        self.client.force_login(self.student)
        response = self.client.get(f"/api/classes/{classroom.id}/resources/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item["name"] for item in response.data], ["Shared.pdf"])
