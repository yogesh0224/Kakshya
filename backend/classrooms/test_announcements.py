from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from authenticate.models import TeachingEntitlement, User
from .models import ClassAnnouncement, Classroom, ClassMembership


class ClassAnnouncementApiTests(APITestCase):
    def setUp(self):
        self.teacher = User.objects.create_user(username="teacher114", email="teacher114@example.com", display_name="Teacher", password="Test-Pass-114!")
        self.colleague = User.objects.create_user(username="colleague114", email="colleague114@example.com", display_name="Colleague", password="Test-Pass-114!")
        self.student = User.objects.create_user(username="student114", email="student114@example.com", display_name="Student", password="Test-Pass-114!")
        self.outsider = User.objects.create_user(username="outsider114", email="outsider114@example.com", display_name="Outsider", password="Test-Pass-114!")
        for teacher in (self.teacher, self.colleague):
            TeachingEntitlement.objects.create(user=teacher, enabled=True)
        self.classroom = Classroom.objects.create(name="Chemistry", created_by=self.teacher)
        for user, role in ((self.teacher, "teacher"), (self.colleague, "teacher"), (self.student, "student")):
            ClassMembership.objects.create(classroom=self.classroom, user=user, role=role)
        self.url = f"/api/classes/{self.classroom.id}/announcements/"

    def client_as(self, user):
        client = APIClient()
        client.force_authenticate(user=user)
        return client

    def test_two_accounts_read_true_post_and_preserve_history(self):
        self.assertIsNone(self.client_as(self.student).get(self.url).data["announcement"])
        response = self.client_as(self.teacher).post(self.url, {"text": "  Bring lab notebook.  "}, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["text"], "Bring lab notebook.")
        self.assertIsNotNone(response.data["created_at"])
        student_view = self.client_as(self.student).get(self.url)
        self.assertEqual(student_view.status_code, status.HTTP_200_OK)
        self.assertEqual(student_view.data["announcement"]["text"], "Bring lab notebook.")
        self.assertEqual(student_view.data["announcement"]["posted_by_name"], "Teacher")
        self.client_as(self.colleague).post(self.url, {"text": "Please revise acids."}, format="json")
        self.assertEqual(ClassAnnouncement.objects.filter(classroom=self.classroom).count(), 2)
        self.assertEqual(self.client_as(self.student).get(self.url).data["announcement"]["text"], "Please revise acids.")

    def test_students_nonmembers_paused_teachers_and_archived_class_are_blocked(self):
        for user in (self.student, self.outsider):
            self.assertEqual(self.client_as(user).post(self.url, {"text": "No permission"}, format="json").status_code, 403)
        self.assertEqual(self.client_as(self.outsider).get(self.url).status_code, 403)
        self.assertEqual(self.client_as(self.student).get(self.url).status_code, 200)
        ClassMembership.objects.filter(classroom=self.classroom, user=self.colleague).update(status="paused")
        self.assertEqual(self.client_as(self.colleague).post(self.url, {"text": "Cannot post"}, format="json").status_code, 403)
        self.classroom.operational_status = "archived"
        self.classroom.save(update_fields=["operational_status"])
        self.assertNotEqual(self.client_as(self.teacher).post(self.url, {"text": "No"}, format="json").status_code, 201)
        self.assertEqual(ClassAnnouncement.objects.count(), 0)

    def test_server_validates_length_and_never_writes_invalid_messages(self):
        client = self.client_as(self.teacher)
        for value in ("", "  ", "x" * 281, 7, False, []):
            with self.subTest(value=str(value)[:30]):
                self.assertEqual(client.post(self.url, {"text": value}, format="json").status_code, 400)
        self.assertEqual(ClassAnnouncement.objects.count(), 0)
