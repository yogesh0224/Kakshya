"""Staff-only emergency recovery without restoring suspended teacher authority.

This test runs with --settings=kakshya.test_inmemory_settings; never use
production school data for an API test runner.
"""
from datetime import timedelta

from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from authenticate.models import TeachingEntitlement, User
from classroom_access.models import (
    ClassShift, RoomDevice, RoomDeviceSession, ShiftTeachingState,
    TeacherDailyPin, TeachingPeriod,
)
from classrooms.models import Classroom, ClassMembership
from teaching.models import ClassMemory, TeachingMoment, TeachingSession, WhiteboardSheet

from .models import AdminAuditEvent, Institution, InstitutionMembership


class EmergencyBoardRecoveryTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="emergency-platform-admin", email="emergency-admin@example.test",
            password="Test-Only-Emergency-42!", is_staff=True,
        )
        self.teacher = User.objects.create_user(
            username="emergency-institution-teacher",
            email="emergency-teacher@example.test",
            password="Test-Only-Emergency-42!",
        )
        self.outsider = User.objects.create_user(
            username="emergency-ordinary-user",
            email="emergency-outsider@example.test",
            password="Test-Only-Emergency-42!",
        )
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        self.org = Institution.objects.create(
            name="Recovery Test College", code="RECOVERY-TEST-COLLEGE",
            created_by=self.admin,
        )
        InstitutionMembership.objects.create(
            institution=self.org, user=self.teacher,
            role=InstitutionMembership.Role.TEACHER,
        )
        self.classroom = Classroom.objects.create(
            name="Lab Class", organization=self.org,
            institution=self.org.name, created_by=self.admin,
        )
        ClassMembership.objects.create(
            classroom=self.classroom, user=self.teacher,
            role=ClassMembership.Role.TEACHER,
        )
        now = timezone.now()
        self.started_at = now - timedelta(minutes=15)
        self.shift = ClassShift.objects.create(
            classroom=self.classroom, local_date=now.date(),
            label="Science", opens_at=now-timedelta(hours=1),
            closes_at=now+timedelta(hours=1),
            status=ClassShift.Status.ACTIVE,
        )
        room = RoomDevice.objects.create(
            institution=self.org, name="Lab 1",
        )
        room.classrooms.add(self.classroom)
        self.room_session = RoomDeviceSession.objects.create(
            room=room, token_digest="a" * 64,
            device_generation=room.generation,
            expires_at=now+timedelta(hours=8),
        )
        self.state = ShiftTeachingState.objects.create(
            shift=self.shift, room_session=self.room_session,
            current_teacher=self.teacher, started_at=self.started_at,
        )
        self.session = TeachingSession.objects.create(
            classroom=self.classroom, started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
            revision=1,
            current_stage={
                "mode": "whiteboard",
                "board_turn": {
                    "shift_id": str(self.shift.pk),
                    "teacher_id": str(self.teacher.pk),
                    "started_at": self.started_at.isoformat(),
                    "room_session_id": str(self.room_session.pk),
                    "lobby_session_id": None,
                },
            },
        )
        board = WhiteboardSheet.objects.create(
            session=self.session, name="Problem solving", position=1,
            client_key="board-1",
        )
        TeachingMoment.objects.create(
            session=self.session, kind=TeachingMoment.Kind.WHITEBOARD,
            whiteboard=board, sequence=1, client_key="board-visit:0",
            strokes_snapshot=[{"id": "acknowledged-ink"}],
            background_style_snapshot="grid",
        )
        self.period = TeachingPeriod.objects.create(
            shift=self.shift, teacher=self.teacher, position=1,
            subject="Physics", scheduled_start_at=now-timedelta(hours=1),
            scheduled_end_at=now+timedelta(hours=1),
            effective_start_at=now-timedelta(hours=1),
            effective_end_at=now+timedelta(hours=1),
            status=TeachingPeriod.Status.ACTIVE, teaching_session=self.session,
        )
        self.pin = TeacherDailyPin.objects.create(
            institution=self.org, teacher=self.teacher,
            local_date=self.shift.local_date, pin_verifier="b" * 64,
            issued_by=self.admin,
        )
        self.list_url = f"/api/admin/users/{self.teacher.pk}/emergency-board-lessons/"
        self.recover_url = f"/api/admin/emergency-board-lessons/{self.session.pk}/recover/"
        self.client.force_login(self.admin)

    def suspend(self):
        response = self.client.patch(
            f"/api/admin/users/{self.teacher.pk}/",
            {"is_active": False}, format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.teacher.refresh_from_db()
        self.assertFalse(self.teacher.is_active)
        return response

    def recover(self, *, reason="account_compromised", ack=True):
        return self.client.post(self.recover_url, {
            "reason": reason, "acknowledge_last_checkpoint": ack,
        }, format="json")

    def test_emergency_suspension_revokes_pin_but_keeps_checkpoint(self):
        self.suspend()
        self.pin.refresh_from_db()
        self.session.refresh_from_db()
        self.assertIsNotNone(self.pin.revoked_at)
        self.assertEqual(self.pin.generation, 2)
        self.assertEqual(self.session.status, TeachingSession.Status.ACTIVE)
        self.assertFalse(ClassMemory.objects.filter(session=self.session).exists())
        from classroom_access.services import eligible_teacher
        self.assertFalse(eligible_teacher(self.teacher, self.classroom))

    def test_only_suspended_accounts_can_be_recovered(self):
        denied = self.recover()
        self.assertEqual(denied.status_code, status.HTTP_409_CONFLICT)
        self.session.refresh_from_db()
        self.assertEqual(self.session.status, TeachingSession.Status.ACTIVE)
        self.assertFalse(AdminAuditEvent.objects.filter(
            action="board_lesson.emergency_checkpoint_recovered",
        ).exists())

    def test_staff_must_acknowledge_checkpoint_and_supply_fixed_reason(self):
        self.suspend()
        for reason, ack in (
            ("account_compromised", False),
            ("freeform student information", True),
            ([], True),
            (None, True),
        ):
            with self.subTest(reason=reason, ack=ack):
                response = self.recover(reason=reason, ack=ack)
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(ClassMemory.objects.filter(session=self.session).exists())

    def test_suspended_checkpoint_can_be_committed_once_and_audited(self):
        self.suspend()
        listed = self.client.get(self.list_url)
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertFalse(listed.data["lessons"][0].get("snapshot"))
        self.assertTrue(listed.data["lessons"][0]["has_acknowledged_checkpoint"])
        self.assertTrue(listed.data["account_disabled"])
        self.assertEqual(listed["Cache-Control"], "private, no-store")

        response = self.recover()
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response["Cache-Control"], "private, no-store")
        self.assertTrue(response.data["checkpoint_only"])
        memory = ClassMemory.objects.get(session=self.session)
        self.assertEqual(memory.snapshot["trace"][0]["strokes_snapshot"], [
            {"id": "acknowledged-ink"},
        ])
        self.session.refresh_from_db()
        self.state.refresh_from_db()
        self.period.refresh_from_db()
        self.teacher.refresh_from_db()
        self.pin.refresh_from_db()
        self.assertEqual(self.session.status, TeachingSession.Status.ENDED)
        self.assertEqual(self.period.status, TeachingPeriod.Status.COMPLETED)
        self.assertIsNone(self.state.current_teacher_id)
        self.assertIsNone(self.state.started_at)
        self.assertFalse(self.teacher.is_active)
        self.assertIsNotNone(self.pin.revoked_at)
        logs = AdminAuditEvent.objects.filter(
            action="board_lesson.emergency_checkpoint_recovered",
        )
        self.assertEqual(logs.count(), 1)
        self.assertEqual(logs.first().actor_id, self.admin.pk)
        self.assertEqual(logs.first().metadata["reason_code"], "account_compromised")
        self.assertNotIn("acknowledged-ink", str(logs.first().metadata))
        repeated = self.recover()
        self.assertEqual(repeated.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(logs.count(), 1)

    def test_without_an_acknowledged_checkpoint_emergency_recovery_refuses(self):
        self.session.revision = 0
        self.session.save(update_fields=["revision"])
        self.suspend()
        response = self.recover()
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertFalse(ClassMemory.objects.filter(session=self.session).exists())

    def test_stale_board_owner_does_not_clear_another_turn(self):
        self.state.started_at = self.started_at - timedelta(minutes=1)
        self.state.save(update_fields=["started_at"])
        self.suspend()
        response = self.recover()
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.state.refresh_from_db()
        self.assertEqual(self.state.current_teacher_id, self.teacher.pk)

    def test_changed_board_identity_refuses_recovery(self):
        other_session = RoomDeviceSession.objects.create(
            room=self.room_session.room,
            token_digest="c" * 64,
            device_generation=self.room_session.device_generation,
            expires_at=timezone.now() + timedelta(hours=8),
        )
        self.state.room_session = other_session
        self.state.save(update_fields=["room_session"])
        self.suspend()
        response = self.recover()
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertFalse(ClassMemory.objects.filter(session=self.session).exists())

    def test_marker_without_original_room_binding_is_rejected(self):
        current = self.session.current_stage
        current["board_turn"].pop("room_session_id")
        self.session.current_stage = current
        self.session.save(update_fields=["current_stage"])
        self.suspend()
        response = self.recover()
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertFalse(ClassMemory.objects.filter(session=self.session).exists())

    def test_student_or_ordinary_teacher_cannot_list_or_rescue(self):
        normal = APIClient()
        normal.force_login(self.outsider)
        self.assertEqual(normal.get(self.list_url).status_code, status.HTTP_403_FORBIDDEN)
        self.suspend()
        attempt = normal.post(self.recover_url, {
            "reason": "account_compromised", "acknowledge_last_checkpoint": True,
        }, format="json")
        self.assertEqual(attempt.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(ClassMemory.objects.filter(session=self.session).exists())

    def test_multi_institution_pins_are_revoked_and_repeat_is_idempotent(self):
        second_org = Institution.objects.create(
            name="Second Pilot School", code="SECOND-RECOVERY-SCHOOL",
            created_by=self.admin,
        )
        InstitutionMembership.objects.create(
            institution=second_org, user=self.teacher,
            role=InstitutionMembership.Role.TEACHER,
        )
        second_pin = TeacherDailyPin.objects.create(
            institution=second_org, teacher=self.teacher,
            local_date=self.shift.local_date, pin_verifier="d" * 64,
            issued_by=self.admin,
        )
        self.suspend()
        self.pin.refresh_from_db()
        second_pin.refresh_from_db()
        self.assertIsNotNone(self.pin.revoked_at)
        self.assertIsNotNone(second_pin.revoked_at)
        self.assertEqual(self.pin.generation, 2)
        self.assertEqual(second_pin.generation, 2)
        again = self.client.patch(
            f"/api/admin/users/{self.teacher.pk}/",
            {"is_active": False}, format="json",
        )
        self.assertEqual(again.status_code, status.HTTP_200_OK)
        self.pin.refresh_from_db()
        second_pin.refresh_from_db()
        self.assertEqual(self.pin.generation, 2)
        self.assertEqual(second_pin.generation, 2)

    def test_teaching_entitlement_revocation_also_rotates_pin(self):
        response = self.client.patch(
            f"/api/admin/users/{self.teacher.pk}/",
            {"teaching_enabled": False}, format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.pin.refresh_from_db()
        self.assertIsNotNone(self.pin.revoked_at)
        # A teaching entitlement toggle is not a full account suspension.
        # Staff cannot use the emergency route until the account is disabled.
        self.assertEqual(self.recover().status_code, status.HTTP_409_CONFLICT)


    def test_class_suspension_preserves_acknowledged_board_turn_for_personal_recovery(self):
        response = self.client.patch(
            f"/api/admin/classes/{self.classroom.pk}/moderation/",
            {"operational_status": "suspended", "reason": "Safety review"}, format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.session.refresh_from_db()
        self.state.refresh_from_db()
        self.assertEqual(self.session.status, TeachingSession.Status.ACTIVE)
        self.assertEqual(self.state.current_teacher_id, self.teacher.pk)
        self.assertFalse(ClassMemory.objects.filter(session=self.session).exists())
        event = AdminAuditEvent.objects.get(action="classroom.moderated", target_id=str(self.classroom.pk))
        self.assertEqual(event.metadata["preserved_board_sessions"], 1)
        self.assertEqual(event.metadata["terminated_live_sessions"], 0)
        phone = APIClient()
        phone.force_login(self.teacher)
        target = f"/api/classroom-access/teaching/recovery/{self.session.pk}/finish/"
        finished = phone.post(target, {}, format="json")
        self.assertEqual(finished.status_code, 201, finished.data)
        self.assertEqual(ClassMemory.objects.get(session=self.session).snapshot["trace"][0]["strokes_snapshot"],
                         [{"id": "acknowledged-ink"}])
        self.state.refresh_from_db()
        self.assertIsNone(self.state.current_teacher_id)

    def test_class_archival_preserves_suspended_teachers_checkpoint_for_emergency_recovery(self):
        self.suspend()
        response = self.client.patch(
            f"/api/admin/classes/{self.classroom.pk}/moderation/",
            {"operational_status": "archived", "reason": "Retire class"}, format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.session.refresh_from_db()
        self.assertEqual(self.session.status, TeachingSession.Status.ACTIVE)
        finished = self.recover()
        self.assertEqual(finished.status_code, 201, finished.data)
        self.assertEqual(ClassMemory.objects.filter(session=self.session).count(), 1)
        self.state.refresh_from_db()
        self.assertIsNone(self.state.current_teacher_id)
        self.teacher.refresh_from_db()
        self.assertFalse(self.teacher.is_active)
