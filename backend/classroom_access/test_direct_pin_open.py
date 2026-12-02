"""Coordinator launch → opening QR/manual code → teacher PIN → Class Memory.

The superseded PIN-first workflow is intentionally denied. Use Django's
disposable isolated test database; never run against persistent PostgreSQL.
"""
from datetime import timedelta
from unittest.mock import patch

from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from teaching.models import TeachingSession

from .models import ClassShift, ShiftActivationChallenge, ShiftTeacherPinUse, ShiftTeachingState
from .test_room_pairing import RoomBoardPairingTests
from .test_teaching_handoff import TeacherPinHandoffTests


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
)
class CoordinatorRoomLaunchTests(TestCase):
    create_room = RoomBoardPairingTests.create_room
    pair = RoomBoardPairingTests.pair
    launch = RoomBoardPairingTests.launch
    _issue = TeacherPinHandoffTests._issue
    _claim = TeacherPinHandoffTests._claim
    _end = TeacherPinHandoffTests._end

    def setUp(self):
        RoomBoardPairingTests.setUp(self)

    def qr(self):
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            return self.board.post(
                f"/api/classroom-access/rooms/shifts/{self.shift.pk}/activation-challenge/",
                {}, format="json",
            )

    def approve(self, challenge):
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            return self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": challenge, "confirm": True}, format="json",
            )

    def test_coordinator_launch_is_required_before_qr_and_first_pin(self):
        entry = self.create_room()
        self.pair(entry["pairing_code"])
        code = self._issue()
        self.assertEqual(self.qr().status_code, 403)
        self.assertEqual(self._claim(self.shift, self.teacher, code).status_code, 403)
        self.assertFalse(ShiftTeachingState.objects.exists())
        launch = self.launch(room_id=entry["room"]["id"])
        self.assertTrue(launch.data["launch_ready"])
        # Launch does not yet authorize the PIN; a teacher's personal
        # approval of the board's one-time code is indispensable.
        self.assertEqual(self._claim(self.shift, self.teacher, code).status_code, 403)
        qr = self.qr()
        self.assertEqual(qr.status_code, 201, qr.data)
        self.assertEqual(len(qr.data["manual_code"]), 14)
        self.assertEqual(self._claim(self.shift, self.teacher, code).status_code, 403)
        self.assertEqual(self.approve(qr.data["challenge"]).status_code, 200)
        started = self._claim(self.shift, self.teacher, code)
        self.assertEqual(started.status_code, 200, started.data)
        self.assertFalse(started.data["shift_opened_by_pin"])
        self.assertTrue(started.data["class_materials_unlocked"])
        self.assertTrue(ShiftTeacherPinUse.objects.filter(shift=self.shift).exists())
        self.assertTrue(TeachingSession.objects.filter(
            classroom=self.management, started_by=self.teacher,
            status=TeachingSession.Status.ACTIVE,
        ).exists())
        done = self._end(self.shift)
        self.assertEqual(done.status_code, 201, done.data)
        self.assertTrue(done.data["saved"])
        self.assertTrue(done.data["memory_id"])

    def test_launch_does_not_allow_unassigned_person_to_approve(self):
        entry = self.create_room()
        self.pair(entry["pairing_code"])
        self.launch(room_id=entry["room"]["id"])
        qr = self.qr()
        self.assertEqual(qr.status_code, 201)
        outsider = APIClient()
        outsider.force_login(self.outsider)
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            denied = outsider.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": qr.data["challenge"], "confirm": True}, format="json",
            )
        self.assertEqual(denied.status_code, 403)
        self.assertEqual(ClassShift.objects.get(pk=self.shift.pk).status, ClassShift.Status.PLANNED)
        self.assertFalse(TeachingSession.objects.exists())

    def test_coordinator_must_choose_room_with_assigned_class(self):
        entry = self.create_room([self.science])
        self.pair(entry["pairing_code"])
        with patch("classroom_access.room_launch.timezone.now", return_value=self.now):
            denied = self.manager.post(
                f"/api/institutions/{self.org.pk}/room-devices/"
                f"{entry['room']['id']}/shifts/{self.shift.pk}/launch/",
                {}, format="json",
            )
        self.assertEqual(denied.status_code, 400)
        self.assertEqual(self.qr().status_code, 404)

    def test_teacher_and_anonymous_client_cannot_launch_room(self):
        entry = self.create_room()
        self.pair(entry["pairing_code"])
        url = (
            f"/api/institutions/{self.org.pk}/room-devices/"
            f"{entry['room']['id']}/shifts/{self.shift.pk}/launch/"
        )
        self.assertEqual(APIClient().post(url, {}, format="json").status_code, 403)
        with patch("classroom_access.room_launch.timezone.now", return_value=self.now):
            self.assertEqual(self.phone.post(url, {}, format="json").status_code, 403)
        self.assertEqual(self.qr().status_code, 403)

    def test_old_or_unpaired_room_cannot_reuse_coordinator_launch(self):
        entry = self.create_room()
        self.pair(entry["pairing_code"])
        self.launch(room_id=entry["room"]["id"])
        replacement = self.manager.post(
            f"/api/institutions/{self.org.pk}/room-devices/"
            f"{entry['room']['id']}/pair-code/",
            {}, format="json",
        )
        self.assertEqual(replacement.status_code, 201, replacement.data)
        self.assertEqual(self.qr().status_code, 403)
        new_board = APIClient()
        self.assertEqual(new_board.post(
            "/api/classroom-access/rooms/pair/",
            {"pairing_code": replacement.data["pairing_code"]}, format="json",
        ).status_code, 200)
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            denied = new_board.post(
                f"/api/classroom-access/rooms/shifts/{self.shift.pk}/activation-challenge/",
                {}, format="json",
            )
        self.assertEqual(denied.status_code, 403)

    def test_approval_code_can_be_replaced_without_opening_class_twice(self):
        entry = self.create_room()
        self.pair(entry["pairing_code"])
        self.launch(room_id=entry["room"]["id"])
        first = self.qr()
        second = self.qr()
        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(second.status_code, 201, second.data)
        self.assertEqual(self.approve(first.data["challenge"]).status_code, 403)
        self.assertEqual(self.approve(second.data["challenge"]).status_code, 200)
        self.assertEqual(ShiftActivationChallenge.objects.filter(
            shift=self.shift, approved_by=self.teacher,
        ).count(), 1)

    def test_early_launch_prepares_class_without_opening_qr_and_expired_launch_denied(self):
        entry = self.create_room()
        self.pair(entry["pairing_code"])
        url = (f"/api/institutions/{self.org.pk}/room-devices/"
               f"{entry['room']['id']}/shifts/{self.shift.pk}/launch/")
        early = self.shift.opens_at - timedelta(minutes=30)
        with patch("classroom_access.room_launch.timezone.now", return_value=early):
            prepared = self.manager.post(url, {}, format="json")
            self.assertEqual(prepared.status_code, 202, prepared.data)
            denied = self.board.post(
                f"/api/classroom-access/rooms/shifts/{self.shift.pk}/activation-challenge/",
                {}, format="json",
            )
            self.assertEqual(denied.status_code, 403, denied.data)
        with patch("classroom_access.room_launch.timezone.now",
                   return_value=self.shift.closes_at + timedelta(seconds=1)):
            expired = self.manager.post(url, {}, format="json")
        self.assertEqual(expired.status_code, 400, expired.data)
        self.shift.refresh_from_db()
        self.assertEqual(self.shift.status, ClassShift.Status.PLANNED)



    def test_issued_qr_cannot_approve_after_exact_room_launch_is_removed(self):
        from .models import RoomDeviceSession
        from .room_launch import finish_room_launch

        entry = self.create_room()
        self.pair(entry["pairing_code"])
        self.launch(room_id=entry["room"]["id"])
        qr = self.qr()
        self.assertEqual(qr.status_code, 201, qr.data)
        session = RoomDeviceSession.objects.get(room_id=entry["room"]["id"])
        finish_room_launch(shift=self.shift, room_session=session)
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            preview = self.phone.post(
                "/api/classroom-access/activation/preview/",
                {"challenge": qr.data["challenge"]}, format="json",
            )
        self.assertEqual(preview.status_code, 403, preview.data)
        self.assertEqual(self.approve(qr.data["challenge"]).status_code, 403)
        self.shift.refresh_from_db()
        self.assertEqual(self.shift.status, ClassShift.Status.PLANNED)
        self.assertFalse(ShiftTeachingState.objects.filter(shift=self.shift).exists())
        self.assertFalse(ShiftActivationChallenge.objects.filter(
            shift=self.shift, consumed_at__isnull=False,
        ).exists())

    def test_service_cannot_issue_planned_room_qr_without_launch(self):
        from django.core.exceptions import PermissionDenied
        from .lobby_services import create_shift_activation_challenge
        from .models import RoomDeviceSession

        entry = self.create_room()
        self.pair(entry["pairing_code"])
        session = RoomDeviceSession.objects.get(room_id=entry["room"]["id"])
        with self.assertRaises(PermissionDenied):
            create_shift_activation_challenge(
                shift_id=self.shift.pk, room_session=session, now=self.now,
            )
        self.assertFalse(ShiftActivationChallenge.objects.filter(shift=self.shift).exists())
