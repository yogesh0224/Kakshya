from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from authenticate.models import TeachingEntitlement, User
from operations.models import Institution, InstitutionMembership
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
        shared = next(item for item in events if item["kind"] == "resource")
        self.assertTrue(shared["id"].startswith("resource:" + str(visible.id) + ":"))
        self.assertEqual(shared["target"], f"/student/resources/{visible.id}")
        self.assertFalse(any(item["kind"] == "resource" and str(hidden.id) in item["id"] for item in events))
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

    def test_institution_notification_access_follows_role_and_active_org(self):
        org = Institution.objects.create(
            name="Science College", code="SCIENCE-COLLEGE-116",
        )
        self.classroom.organization = org
        self.classroom.save(update_fields=["organization"])
        InstitutionMembership.objects.create(
            institution=org, user=self.teacher,
            role=InstitutionMembership.Role.TEACHER,
        )
        student_roster = InstitutionMembership.objects.create(
            institution=org, user=self.student,
            role=InstitutionMembership.Role.STUDENT,
        )
        post = ClassAnnouncement.objects.create(
            classroom=self.classroom, posted_by=self.teacher,
            text="Lab results are ready",
        )
        event_id = "announcement:" + str(post.id)
        self.assertIn(event_id, [item["id"] for item in self.items(self.student)])

        # A stale class membership does not authorize an institution role
        # mismatch, even though it is still marked active on the classroom.
        student_roster.role = InstitutionMembership.Role.TEACHER
        student_roster.save(update_fields=["role"])
        self.assertEqual(self.items(self.student), [])
        self.assertEqual(
            self.client_as(self.student).patch(
                self.url, {"ids": [event_id]}, format="json",
            ).status_code, 403,
        )

        student_roster.role = InstitutionMembership.Role.STUDENT
        student_roster.save(update_fields=["role"])
        self.assertIn(event_id, [item["id"] for item in self.items(self.student)])

        # Organization deactivation must revoke every classroom read surface.
        org.active = False
        org.save(update_fields=["active"])
        self.assertEqual(self.items(self.student), [])
        self.assertEqual(
            self.client_as(self.student).patch(
                self.url, {"ids": [event_id]}, format="json",
            ).status_code, 403,
        )

        org.active = True
        org.save(update_fields=["active"])
        student_roster.active = False
        student_roster.save(update_fields=["active"])
        self.assertEqual(self.items(self.student), [])
        self.assertEqual(ClassNotificationRead.objects.count(), 0)

    def test_institution_teacher_notifications_require_teaching_entitlement(self):
        org = Institution.objects.create(
            name="Teaching College", code="TEACHING-COLLEGE-116",
        )
        self.classroom.organization = org
        self.classroom.save(update_fields=["organization"])
        InstitutionMembership.objects.create(
            institution=org, user=self.teacher,
            role=InstitutionMembership.Role.TEACHER,
        )
        entitlement = TeachingEntitlement.objects.create(
            user=self.teacher, enabled=True,
        )
        # A second assigned teacher can post an institution announcement.
        colleague = User.objects.create_user(
            username="colleague116", email="colleague116@example.com",
        )
        InstitutionMembership.objects.create(
            institution=org, user=colleague, role=InstitutionMembership.Role.TEACHER,
        )
        TeachingEntitlement.objects.create(user=colleague, enabled=True)
        ClassMembership.objects.create(
            classroom=self.classroom, user=colleague, role=ClassMembership.Role.TEACHER,
        )
        post = ClassAnnouncement.objects.create(
            classroom=self.classroom, posted_by=colleague, text="Lab schedule",
        )
        event_id = "announcement:" + str(post.id)

        # Managed classes use coordinator enrollment, even with stale requests.
        waiting = ClassJoinRequest.objects.create(
            classroom=self.classroom, user=self.outsider,
        )
        stale_id = "join:" + str(waiting.id)
        ids = [item["id"] for item in self.items(self.teacher)]
        self.assertIn(event_id, ids)
        self.assertNotIn(stale_id, ids)
        self.assertEqual(
            self.client_as(self.teacher).patch(
                self.url, {"ids": [stale_id]}, format="json",
            ).status_code, 403,
        )

        entitlement.enabled = False
        entitlement.save(update_fields=["enabled"])
        self.assertEqual(self.items(self.teacher), [])
        self.assertEqual(
            self.client_as(self.teacher).patch(
                self.url, {"ids": [event_id]}, format="json",
            ).status_code, 403,
        )
        self.assertFalse(ClassNotificationRead.objects.exists())

    def test_private_resource_becomes_visible_and_resharing_creates_new_unread_event(self):
        teacher = self.client_as(self.teacher)
        created = teacher.post(
            f"/api/classes/{self.classroom.id}/resources/",
            {
                "name": "Lab handout", "kind": "link",
                "source_url": "https://example.com/handout",
                "visibility": "teacher-private",
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201)
        resource_id = created.data["id"]
        detail_url = f"/api/resources/{resource_id}/"
        self.assertFalse(any(item["kind"] == "resource" for item in self.items(self.student)))

        # This must use the time of sharing, not the old private-upload time.
        visible = teacher.patch(detail_url, {"visibility": "class-visible"}, format="json")
        self.assertEqual(visible.status_code, 200)
        first = next(item for item in self.items(self.student) if item["kind"] == "resource")
        self.assertEqual(first["target"], f"/student/resources/{resource_id}")
        self.assertEqual(first["time"], Resource.objects.get(id=resource_id).shared_at.isoformat())
        self.assertTrue(first["unread"])

        acknowledged = self.client_as(self.student).patch(
            self.url, {"ids": [first["id"]]}, format="json",
        )
        self.assertEqual(acknowledged.status_code, 200)
        self.assertFalse(next(item for item in self.items(self.student) if item["kind"] == "resource")["unread"])

        # Updating an already shared record is not a new share.
        unchanged = teacher.patch(detail_url, {"visibility": "class-visible"}, format="json")
        self.assertEqual(unchanged.status_code, 200)
        self.assertEqual(next(item for item in self.items(self.student) if item["kind"] == "resource")["id"], first["id"])

        hidden = teacher.patch(detail_url, {"visibility": "teacher-private"}, format="json")
        self.assertEqual(hidden.status_code, 200)
        self.assertFalse(any(item["kind"] == "resource" for item in self.items(self.student)))
        self.assertEqual(
            self.client_as(self.student).patch(
                self.url, {"ids": [first["id"]]}, format="json",
            ).status_code, 403,
        )

        reopened = teacher.patch(detail_url, {"visibility": "class-visible"}, format="json")
        self.assertEqual(reopened.status_code, 200)
        second = next(item for item in self.items(self.student) if item["kind"] == "resource")
        self.assertNotEqual(first["id"], second["id"])
        self.assertTrue(second["unread"])
        self.assertEqual(
            self.client_as(self.outsider).patch(
                self.url, {"ids": [second["id"]]}, format="json",
            ).status_code, 403,
        )

    def test_sharing_new_resource_has_stable_timestamp_and_no_false_reshares(self):
        teacher = self.client_as(self.teacher)
        posted = teacher.post(
            f"/api/classes/{self.classroom.id}/resources/",
            {
                "name": "Unit two", "kind": "link",
                "source_url": "https://example.com/unit-two",
                "visibility": "class-visible",
            },
            format="json",
        )
        self.assertEqual(posted.status_code, 201)
        resource_id = posted.data["id"]
        first = next(item for item in self.items(self.student) if item["kind"] == "resource")
        self.assertIn(str(resource_id), first["id"])
        self.assertEqual(first["time"], Resource.objects.get(id=resource_id).shared_at.isoformat())
        renamed = teacher.patch(
            f"/api/resources/{resource_id}/", {"name": "Unit two updated"}, format="json",
        )
        self.assertEqual(renamed.status_code, 200)
        after = next(item for item in self.items(self.student) if item["kind"] == "resource")
        self.assertEqual(after["id"], first["id"])
        self.assertEqual(after["time"], first["time"])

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
