"""Active institution board lessons must be saved before roster revocation.

These tests use Django's isolated disposable test DB, never production.
"""
from rest_framework import status
from rest_framework.test import APITestCase

from authenticate.models import TeachingEntitlement, User
from operations.models import Institution, InstitutionMembership
from teaching.models import ClassMemory, TeachingSession
from teaching.services import end_teaching_session
from .models import Classroom, ClassMembership


class BoardTurnRevocationTests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            username="board-revocation-owner",
            email="board-revocation-owner@example.test",
            password="Test-Only-Not-Real-Password-42!",
        )
        self.teacher = User.objects.create_user(
            username="board-revocation-teacher",
            email="board-revocation-teacher@example.test",
            password="Test-Only-Not-Real-Password-42!",
        )
        self.other_teacher = User.objects.create_user(
            username="board-revocation-other-teacher",
            email="board-revocation-other-teacher@example.test",
            password="Test-Only-Not-Real-Password-42!",
        )
        self.student = User.objects.create_user(
            username="board-revocation-student",
            email="board-revocation-student@example.test",
            password="Test-Only-Not-Real-Password-42!",
        )
        for teacher in (self.teacher, self.other_teacher):
            TeachingEntitlement.objects.create(user=teacher, enabled=True)
        self.org = Institution.objects.create(
            name="Safe Save School",
            code="SAFE-BOARD-SAVE-SCHOOL",
            created_by=self.owner,
        )
        InstitutionMembership.objects.create(
            institution=self.org, user=self.owner,
            role=InstitutionMembership.Role.OWNER,
        )
        self.member = InstitutionMembership.objects.create(
            institution=self.org, user=self.teacher,
            role=InstitutionMembership.Role.TEACHER,
        )
        self.other_member = InstitutionMembership.objects.create(
            institution=self.org, user=self.other_teacher,
            role=InstitutionMembership.Role.TEACHER,
        )
        self.student_member = InstitutionMembership.objects.create(
            institution=self.org, user=self.student,
            role=InstitutionMembership.Role.STUDENT,
        )
        self.classroom = self.make_classroom("Primary")
        self.client.force_login(self.owner)

    def make_classroom(self, name):
        classroom = Classroom.objects.create(
            name=name, subject="Science", institution=self.org.name,
            organization=self.org, created_by=self.owner,
        )
        for person, role in (
            (self.teacher, ClassMembership.Role.TEACHER),
            (self.other_teacher, ClassMembership.Role.TEACHER),
            (self.student, ClassMembership.Role.STUDENT),
        ):
            ClassMembership.objects.create(
                classroom=classroom, user=person, role=role,
            )
        return classroom

    def make_turn(self, classroom=None, teacher=None, *, board=True):
        classroom = classroom or self.classroom
        teacher = teacher or self.teacher
        stage = {"mode": "whiteboard"}
        if board:
            stage["board_turn"] = {
                "shift_id": "test-shift",
                "teacher_id": str(teacher.pk),
                "started_at": "2026-11-26T08:00:00+05:45",
            }
        return TeachingSession.objects.create(
            classroom=classroom, started_by=teacher,
            mode=TeachingSession.Mode.CLASSROOM, current_stage=stage,
        )

    def unassign(self, member=None, classroom=None):
        member = member or self.member
        classroom = classroom or self.classroom
        return self.client.delete(
            f"/api/institutions/{self.org.pk}/classes/{classroom.pk}/assignments/{member.pk}/"
        )

    def remove_member(self, member=None):
        member = member or self.member
        return self.client.delete(
            f"/api/institutions/{self.org.pk}/members/{member.pk}/"
        )

    def test_unassign_teacher_rejected_while_board_lesson_unsaved(self):
        self.make_turn()
        response = self.unassign()
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["code"], "unfinished_board_lesson")
        membership = ClassMembership.objects.get(
            classroom=self.classroom, user=self.teacher,
        )
        self.assertEqual(membership.status, ClassMembership.Status.ACTIVE)

    def test_remove_teacher_rejected_without_pausing_membership(self):
        self.make_turn()
        response = self.remove_member()
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["code"], "unfinished_board_lesson")
        self.member.refresh_from_db()
        self.assertTrue(self.member.active)
        self.assertEqual(
            ClassMembership.objects.get(
                classroom=self.classroom, user=self.teacher,
            ).status, ClassMembership.Status.ACTIVE,
        )

    def test_after_memory_commits_teacher_can_be_unassigned(self):
        session = self.make_turn()
        memory = end_teaching_session(
            session=session, user=self.teacher, title="Saved lesson",
        )
        self.assertEqual(memory.session_id, session.pk)
        self.assertTrue(ClassMemory.objects.filter(session=session).exists())
        self.assertEqual(self.unassign().status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(ClassMembership.objects.filter(
            classroom=self.classroom, user=self.teacher,
        ).exists())

    def test_after_memory_commits_teacher_can_leave_institution(self):
        session = self.make_turn()
        end_teaching_session(
            session=session, user=self.teacher, title="Saved lesson",
        )
        self.assertEqual(self.remove_member().status_code, status.HTTP_204_NO_CONTENT)
        self.member.refresh_from_db()
        self.assertFalse(self.member.active)
        self.assertEqual(ClassMembership.objects.get(
            classroom=self.classroom, user=self.teacher,
        ).status, ClassMembership.Status.PAUSED)

    def test_other_teacher_unsaved_lesson_does_not_block_unrelated_removal(self):
        self.make_turn(teacher=self.other_teacher)
        self.assertEqual(self.unassign().status_code, status.HTTP_204_NO_CONTENT)
        self.assertTrue(ClassMembership.objects.filter(
            classroom=self.classroom, user=self.other_teacher,
        ).exists())

    def test_class_unassignment_is_scoped_to_that_class(self):
        other_class = self.make_classroom("Secondary")
        self.make_turn(classroom=other_class)
        self.assertEqual(self.unassign().status_code, status.HTTP_204_NO_CONTENT)
        self.assertTrue(ClassMembership.objects.filter(
            classroom=other_class, user=self.teacher,
            status=ClassMembership.Status.ACTIVE,
        ).exists())
        self.assertEqual(self.remove_member().status_code, status.HTTP_409_CONFLICT)

    def test_non_board_session_marker_absent_does_not_block_removal(self):
        self.make_turn(board=False)
        self.assertEqual(self.unassign().status_code, status.HTTP_204_NO_CONTENT)

    def test_student_unassignment_does_not_block_current_teacher(self):
        self.make_turn()
        self.assertEqual(
            self.unassign(member=self.student_member).status_code,
            status.HTTP_204_NO_CONTENT,
        )
        self.assertEqual(
            ClassMembership.objects.get(
                classroom=self.classroom, user=self.teacher,
            ).status, ClassMembership.Status.ACTIVE,
        )

    def test_platform_admin_teacher_removal_rejects_unsaved_board_turn(self):
        self.owner.is_staff = True
        self.owner.save(update_fields=["is_staff"])
        self.make_turn()
        response = self.client.delete(
            f"/api/admin/institutions/{self.org.pk}/teachers/{self.member.pk}/",
        )
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["code"], "unfinished_board_lesson")
        self.member.refresh_from_db()
        self.assertTrue(self.member.active)

    def test_platform_admin_teacher_removal_allows_saved_lesson(self):
        self.owner.is_staff = True
        self.owner.save(update_fields=["is_staff"])
        session = self.make_turn()
        end_teaching_session(
            session=session, user=self.teacher, title="Saved before admin removal",
        )
        response = self.client.delete(
            f"/api/admin/institutions/{self.org.pk}/teachers/{self.member.pk}/",
        )
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.member.refresh_from_db()
        self.assertFalse(self.member.active)
