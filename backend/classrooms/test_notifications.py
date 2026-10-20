from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from authenticate.models import User
from teaching.models import TeachingSession
from .models import (
    ClassAnnouncement, ClassJoinRequest, ClassMembership,
    ClassNotificationRead, Classroom, Resource,
)


class RealNotificationsApiTests(APITestCase):
    def setUp(self):
        self.teacher = User.objects.create_user(username="teacher116", email="teacher116@example.com", display_name="Teacher", password="Pass-116!")
        self.student = User.objects.create_user(username="student116", email="student116@example.com", display_name="Student", password="Pass-116!")
        self.other_student = User.objects.create_user(username="other116", email="other116@example.com", display_name="Other Student", password="Pass-116!")
        self.outsider = User.objects.create_user(username="outsider116", email="outsider116@example.com", display_name="Outsider", password="Pass-116!")
        self.classroom = Classroom.objects.create(name="Chemistry", created_by=self.teacher)
        for user, role in ((self.teacher, "teacher"), (self.student, "student"), (self.other_student, "student")):
            ClassMembership.objects.create(classroom=self.classroom, user=user, role=role)
        self.url = "/api/notifications/"

    def client_as(self, user):
        client = APIClient()
        client.force_authenticate(user=user)
        return client

    def items(self, user):
        response = self.client_as(user).get(self.url)
        self.assertEqual(response.status_code, 200)
        return response.data["notifications"]

    def test_announcement_is_real_and_read_receipt_is_per_user_and_cross_session(self):
        announcement = ClassAnnouncement.objects.create(
            classroom=self.classroom, posted_by=self.teacher, text="Revise acids",
        )
        event_id = "announcement:" + str(announcement.id)
        self.assertIn(event_id, [item["id"] for item in self.items(self.student)])
        self.assertNotIn(event_id, [item["id"] for item in self.items(self.teacher)])
        response = self.client_as(self.student).patch(
            self.url, {"ids": [event_id]}, format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertFalse(next(item for item in self.items(self.student) if item["id"] == event_id)["unread"])
        self.assertTrue(next(item for item in self.items(self.other_student) if item["id"] == event_id)["unread"])
        self.assertEqual(ClassNotificationRead.objects.count(), 1)

    def test_join_request_and_approval_are_real_events(self):
        waiting = ClassJoinRequest.objects.create(
            classroom=self.classroom, user=self.outsider,
        )
        events = self.items(self.teacher)
        self.assertTrue(any(item["id"] == "join:" + str(waiting.id) for item in events))
        self.assertEqual(self.items(self.outsider), [])
        waiting.status = ClassJoinRequest.Status.APPROVED
        waiting.resolved_at = timezone.now()
        waiting.save(update_fields=["status", "resolved_at"])
        ClassMembership.objects.create(classroom=self.classroom, user=self.outsider, role="student")
        self.assertFalse(any(item["id"] == "join:" + str(waiting.id) for item in self.items(self.teacher)))
        self.assertTrue(any(item["id"] == "approved:" + str(waiting.id) for item in self.items(self.outsider)))

    def test_only_visible_resources_and_active_class_sessions_generate_events(self):
        visible = Resource.objects.create(
            classroom=self.classroom, uploaded_by=self.teacher,
            name="Chapter 1", kind="link", visibility="class-visible",
            source_url="https://example.com/chapter1",
        )
        hidden = Resource.objects.create(
            classroom=self.classroom, uploaded_by=self.teacher,
            name="Teacher planning", kind="link", visibility="teacher-private",
            source_url="https://example.com/private",
        )
        live = TeachingSession.objects.create(
            classroom=self.classroom, started_by=self.teacher, mode="classroom",
        )
        events = self.items(self.student)
        ids = {item["id"] for item in events}
        self.assertIn("resource:" + str(visible.id), ids)
        self.assertNotIn("resource:" + str(hidden.id), ids)
        self.assertIn("live:" + str(live.id), ids)
        live.status = TeachingSession.Status.ENDED
        live.ended_at = timezone.now()
        live.save(update_fields=["status", "ended_at"])
        self.assertNotIn("live:" + str(live.id), [item["id"] for item in self.items(self.student)])

    def test_revoked_users_cannot_see_or_approve_notification_ids(self):
        post = ClassAnnouncement.objects.create(
            classroom=self.classroom, posted_by=self.teacher, text="Test",
        )
        event_id = "announcement:" + str(post.id)
        ClassMembership.objects.filter(classroom=self.classroom, user=self.student).update(status="paused")
        self.assertEqual(self.items(self.student), [])
        self.assertEqual(self.client_as(self.student).patch(
            self.url, {"ids": [event_id]}, format="json",
        ).status_code, 403)
        self.assertFalse(ClassNotificationRead.objects.exists())
        self.assertEqual(self.client_as(self.outsider).patch(
            self.url, {"ids": [event_id]}, format="json",
        ).status_code, 403)

    def test_invalid_and_unauthorized_receipts_never_partially_write(self):
        post = ClassAnnouncement.objects.create(
            classroom=self.classroom, posted_by=self.teacher, text="Test",
        )
        event_id = "announcement:" + str(post.id)
        client = self.client_as(self.student)
        for payload in ({"ids": "all"}, {"ids": ["missing"]}, {"ids": [event_id, "fake"]}, {"ids": [5]}, {"ids": ["x"] * 51}):
            with self.subTest(payload=str(payload)[:35]):
                self.assertIn(client.patch(self.url, payload, format="json").status_code, (400, 403))
        self.assertEqual(ClassNotificationRead.objects.count(), 0)
        self.assertIn(APIClient().get(self.url).status_code, (401, 403))
