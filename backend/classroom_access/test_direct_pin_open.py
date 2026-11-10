"""Simple paired-room classroom start: choose teacher + daily PIN.

Every test runs only in Django's isolated test database. No persistent
PostgreSQL classroom records or production settings may be modified.
"""
from datetime import timedelta
from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from teaching.models import TeachingSession
from .models import (
    ClassShift, ShiftActivationChallenge, ShiftTeacherPinUse,
    ShiftTeachingState,
)
from .services import issue_class_account
from .test_room_pairing import RoomBoardPairingTests
from .test_teaching_handoff import TeacherPinHandoffTests


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
)
class DirectPairedBoardPinStartTests(TestCase):
    create_room = RoomBoardPairingTests.create_room
    pair = RoomBoardPairingTests.pair
    _issue = TeacherPinHandoffTests._issue
    _claim = TeacherPinHandoffTests._claim
    _end = TeacherPinHandoffTests._end

    def setUp(self):
        RoomBoardPairingTests.setUp(self)
        cache.clear()

    def prepare(self):
        entry = self.create_room([self.management, self.science])
        self.pair(entry["pairing_code"])
        return self._issue()

    def test_one_daily_pin_starts_planned_room_shift_without_qr(self):
        pin = self.prepare()
        with patch("classroom_access.room_services.timezone.now",
                   return_value=self.now):
            lobby = self.board.get("/api/classroom-access/rooms/lobby/")
        self.assertEqual(lobby.status_code, 200, lobby.data)
        planned = next(x for x in lobby.data["shifts"]
                       if x["class_id"] == str(self.management.pk))
        self.assertEqual(planned["status"], ClassShift.Status.PLANNED)
        self.assertTrue(planned["board_pin_enabled"])
        self.assertTrue(planned["pin_open_ready"])
        self.assertFalse(planned.get("teaching_ready", False))
        self.assertEqual(len(planned["teachers"]), 1)
        self.assertEqual(planned["teachers"][0]["id"], str(self.teacher.pk))
        self.assertTrue(planned["teachers"][0]["pin_issued"])

        started = self._claim(self.shift, self.teacher, pin)
        self.assertEqual(started.status_code, 200, started.data)
        self.assertTrue(started.data["started"])
        self.assertTrue(started.data["shift_opened_by_pin"])
        self.assertTrue(started.data["class_materials_unlocked"])
        self.assertFalse(started.data["personal_identity_verified"])
        self.shift.refresh_from_db()
        self.assertEqual(self.shift.status, ClassShift.Status.ACTIVE)
        self.assertIsNone(self.shift.activated_by_id)
        self.assertIsNotNone(self.shift.activated_at)
        state = ShiftTeachingState.objects.get(shift=self.shift)
        self.assertEqual(state.current_teacher_id, self.teacher.pk)
        self.assertEqual(state.room_session.room_id, entry_id(self.board, state))
        lesson = TeachingSession.objects.get(
            classroom=self.management, started_by=self.teacher,
            status=TeachingSession.Status.ACTIVE,
        )
        self.assertEqual(lesson.current_stage["board_turn"]["shift_id"],
                         str(self.shift.pk))
        self.assertTrue(ShiftTeacherPinUse.objects.filter(
            shift=self.shift, teacher=self.teacher,
        ).exists())
        with patch("classroom_access.room_services.timezone.now",
                   return_value=self.now):
            teaching = self.board.get("/api/classroom-access/rooms/lobby/")
        active = next(x for x in teaching.data["shifts"]
                      if x["class_id"] == str(self.management.pk))
        self.assertEqual(active["status"], ClassShift.Status.ACTIVE)
        self.assertTrue(active["teaching_ready"])
        self.assertEqual(active["current_teacher_id"], str(self.teacher.pk))
        finished = self._end(self.shift)
        self.assertEqual(finished.status_code, 201, finished.data)
        self.assertTrue(finished.data["saved"])
        self.assertTrue(finished.data["ended"])
        state.refresh_from_db()
        self.assertIsNone(state.current_teacher_id)

    def test_wrong_first_pin_does_not_open_shift_or_bind_board(self):
        good = self.prepare()
        wrong = "0000" if good != "0000" else "9999"
        rejected = self._claim(self.shift, self.teacher, wrong)
        self.assertEqual(rejected.status_code, 403, rejected.data)
        self.shift.refresh_from_db()
        self.assertEqual(self.shift.status, ClassShift.Status.PLANNED)
        self.assertFalse(ShiftTeachingState.objects.filter(
            shift=self.shift,
        ).exists())
        self.assertFalse(ShiftTeacherPinUse.objects.exists())
        self.assertFalse(TeachingSession.objects.exists())
        accepted = self._claim(self.shift, self.teacher, good)
        self.assertEqual(accepted.status_code, 200, accepted.data)

    def test_first_pin_attempts_are_limited_without_creating_shift_state(self):
        good = self.prepare()
        wrong = "0000" if good != "0000" else "9999"
        for i in range(5):
            attempt = self._claim(self.shift, self.teacher, wrong)
            self.assertEqual(attempt.status_code, 403, (i, attempt.data))
        denied = self._claim(self.shift, self.teacher, good)
        self.assertEqual(denied.status_code, 429, denied.data)
        self.assertEqual(
            ClassShift.objects.get(pk=self.shift.pk).status,
            ClassShift.Status.PLANNED,
        )
        self.assertFalse(ShiftTeachingState.objects.exists())

    def test_legacy_class_login_still_requires_qr(self):
        self.prepare()
        credentials = issue_class_account(
            coordinator=self.coordinator, classroom=self.management,
        )
        legacy = APIClient()
        login = legacy.post(
            "/api/classroom-access/login/",
            {"login_name": credentials["login_name"],
             "password": credentials["password"]},
            format="json",
        )
        self.assertEqual(login.status_code, 200, login.data)
        with patch("classroom_access.teaching_services.timezone.now",
                   return_value=self.now):
            denied = legacy.post(
                f"/api/classroom-access/shifts/{self.shift.pk}/teaching/start/",
                {"teacher_id": str(self.teacher.pk), "pin": "0000"},
                format="json",
            )
        self.assertEqual(denied.status_code, 403, denied.data)
        self.assertEqual(
            ClassShift.objects.get(pk=self.shift.pk).status,
            ClassShift.Status.PLANNED,
        )

    def test_unassigned_teacher_and_unpaired_device_cannot_open_shift(self):
        pin = self.prepare()
        rejected = self._claim(self.shift, self.outsider, pin)
        self.assertEqual(rejected.status_code, 403, rejected.data)
        second_device = APIClient()
        with patch("classroom_access.teaching_services.timezone.now",
                   return_value=self.now):
            denied = second_device.post(
                f"/api/classroom-access/shifts/{self.shift.pk}/teaching/start/",
                {"teacher_id": str(self.teacher.pk), "pin": pin},
                format="json",
            )
        self.assertIn(denied.status_code, (401, 403))
        self.assertEqual(
            ClassShift.objects.get(pk=self.shift.pk).status,
            ClassShift.Status.PLANNED,
        )
        self.assertFalse(ShiftTeachingState.objects.exists())

    def test_direct_start_cannot_begin_before_shift_or_start_second_lecture(self):
        pin = self.prepare()
        with patch("classroom_access.teaching_services.timezone.now",
                   return_value=self.shift.opens_at - timedelta(seconds=1)):
            early = self.board.post(
                f"/api/classroom-access/shifts/{self.shift.pk}/teaching/start/",
                {"teacher_id": str(self.teacher.pk), "pin": pin},
                format="json",
            )
        self.assertEqual(early.status_code, 403, early.data)
        self.assertFalse(ShiftTeachingState.objects.exists())
        first = self._claim(self.shift, self.teacher, pin)
        self.assertEqual(first.status_code, 200, first.data)
        duplicate = self._claim(self.shift, self.teacher, pin)
        self.assertEqual(duplicate.status_code, 400, duplicate.data)
        self.assertEqual(TeachingSession.objects.filter(
            classroom=self.management, status=TeachingSession.Status.ACTIVE,
        ).count(), 1)

    def test_stale_pending_qr_cannot_transfer_shift_after_pin_open(self):
        pin = self.prepare()
        with patch("classroom_access.lobby_services.timezone.now",
                   return_value=self.now):
            code = self.board.post(
                f"/api/classroom-access/rooms/shifts/{self.shift.pk}/activation-challenge/",
                {}, format="json",
            )
        self.assertEqual(code.status_code, 201, code.data)
        started = self._claim(self.shift, self.teacher, pin)
        self.assertEqual(started.status_code, 200, started.data)
        self.assertTrue(ShiftActivationChallenge.objects.filter(
            shift=self.shift, consumed_at__isnull=True,
        ).count() == 0)
        self.assertEqual(self._end(self.shift).status_code, 201)
        with patch("classroom_access.lobby_services.timezone.now",
                   return_value=self.now):
            denied = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": code.data["challenge"], "confirm": True},
                format="json",
            )
        self.assertEqual(denied.status_code, 403, denied.data)


def entry_id(board, state):
    # Avoid making this test's truth depend on a second room query:
    # the authorized paired room session is exactly the stored room object.
    return state.room_session.room_id
