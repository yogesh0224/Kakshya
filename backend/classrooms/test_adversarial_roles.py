"""Synthetic direct-API attacks on personal class authority."""
from rest_framework.test import APITestCase

from authenticate.models import TeachingEntitlement, User
from classrooms.models import ClassMembership, Classroom, ClassJoinRequest
from teaching.models import TeachingSession, WhiteboardSheet


class PersonalClassAuthorityTests(APITestCase):
    def setUp(self):
        self.owner, self.teacher, self.student = [
            User.objects.create_user(username=name, email=f"{name}@example.test",
                                     display_name=name, password="Fixture-Test-Only-123!")
            for name in ("owner", "teacher", "student")
        ]
        for user in (self.owner, self.teacher):
            TeachingEntitlement.objects.create(user=user, enabled=True)
        self.room = Classroom.objects.create(name="Synthetic class", created_by=self.owner)
        self.owner_member = ClassMembership.objects.create(
            classroom=self.room, user=self.owner, role="teacher")
        self.teacher_member = ClassMembership.objects.create(
            classroom=self.room, user=self.teacher, role="teacher")
        self.url = f"/api/classes/{self.room.id}/"

    def test_co_teacher_cannot_demote_creator(self):
        self.client.force_login(self.teacher)
        response = self.client.post(self.url + "memberships/",
                                    {"email": self.owner.email, "role": "student"}, format="json")
        self.assertEqual(response.status_code, 403)
        self.owner_member.refresh_from_db()
        self.assertEqual(self.owner_member.role, "teacher")

    def test_co_teacher_cannot_grant_teacher_role(self):
        new_teacher = User.objects.create_user(username="another", email="another@example.test")
        TeachingEntitlement.objects.create(user=new_teacher, enabled=True)
        self.client.force_login(self.teacher)
        response = self.client.post(self.url + "memberships/",
                                    {"email": new_teacher.email, "role": "teacher"}, format="json")
        self.assertEqual(response.status_code, 403)
        self.assertFalse(ClassMembership.objects.filter(classroom=self.room, user=new_teacher).exists())

    def test_stale_join_request_cannot_demote_existing_teacher(self):
        pending = ClassJoinRequest.objects.create(classroom=self.room, user=self.owner)
        self.client.force_login(self.teacher)
        response = self.client.post(self.url + f"join-requests/{pending.id}/approve/", format="json")
        self.assertEqual(response.status_code, 409)
        self.owner_member.refresh_from_db()
        pending.refresh_from_db()
        self.assertEqual(self.owner_member.role, "teacher")
        self.assertEqual(pending.status, "pending")

    def test_revoked_teacher_cannot_make_live_changes_but_can_finish(self):
        self.client.force_login(self.teacher)
        started = self.client.post(self.url + "teaching-sessions/", {}, format="json")
        self.assertEqual(started.status_code, 201, started.data)
        session = TeachingSession.objects.get(pk=started.data["id"])
        TeachingEntitlement.objects.filter(user=self.teacher).update(enabled=False)
        endpoint = f"/api/teaching-sessions/{session.pk}/"
        denied = self.client.post(endpoint + "whiteboards/", {"name": "Injected sheet"}, format="json")
        self.assertEqual(denied.status_code, 403)
        self.assertFalse(WhiteboardSheet.objects.filter(session=session).exists())
        self.assertEqual(self.client.patch(endpoint + "state/", {
            "expected_revision": 0, "current_stage": {"mode": "idle"},
        }, format="json").status_code, 403)
        session.refresh_from_db()
        self.assertEqual(session.revision, 0)
        self.assertEqual(self.client.post(self.url + "announcements/",
                                         {"text": "Unauthorized post"}, format="json").status_code, 403)
        self.assertEqual(self.client.post(endpoint + "end/", {}, format="json").status_code, 201)
        session.refresh_from_db()
        self.assertEqual(session.status, TeachingSession.Status.ENDED)

    def test_owner_can_add_teacher_and_co_teacher_can_add_students(self):
        self.client.force_login(self.owner)
        self.assertEqual(self.client.post(self.url + "memberships/",
            {"email": self.teacher.email, "role": "teacher"}, format="json").status_code, 200)
        self.client.force_login(self.teacher)
        self.assertEqual(self.client.post(self.url + "memberships/",
            {"email": self.student.email, "role": "student"}, format="json").status_code, 201)

    def test_owner_cannot_remove_or_demote_teacher_during_active_lesson(self):
        self.client.force_login(self.teacher)
        self.assertEqual(self.client.post(self.url + "teaching-sessions/", {}, format="json").status_code, 201)
        self.client.force_login(self.owner)
        self.assertEqual(self.client.delete(self.url + f"memberships/{self.teacher_member.id}/").status_code, 409)
        self.assertEqual(self.client.post(self.url + "memberships/",
            {"email": self.teacher.email, "role": "student"}, format="json").status_code, 409)
        self.teacher_member.refresh_from_db()
        self.assertEqual(self.teacher_member.role, "teacher")

    def test_other_class_ids_and_student_role_cannot_change_membership(self):
        foreign = Classroom.objects.create(name="Foreign class", created_by=self.student)
        self.client.force_login(self.teacher)
        self.assertEqual(self.client.post(f"/api/classes/{foreign.pk}/memberships/",
            {"email": self.teacher.email, "role": "teacher"}, format="json").status_code, 403)
        self.client.force_login(self.student)
        self.assertEqual(self.client.delete(self.url + f"memberships/{self.teacher_member.id}/").status_code, 403)
        self.assertTrue(ClassMembership.objects.filter(pk=self.teacher_member.pk).exists())

    def test_co_teacher_cannot_remove_peer_teacher(self):
        peer = User.objects.create_user(username="peer", email="peer@example.test")
        TeachingEntitlement.objects.create(user=peer, enabled=True)
        member = ClassMembership.objects.create(classroom=self.room, user=peer, role="teacher")
        self.client.force_login(self.teacher)
        self.assertEqual(self.client.delete(self.url + f"memberships/{member.id}/").status_code, 403)
        self.assertTrue(ClassMembership.objects.filter(pk=member.pk).exists())
