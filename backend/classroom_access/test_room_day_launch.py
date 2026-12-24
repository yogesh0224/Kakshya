"""Bulk institution-day launch and first QR -> PIN-only room continuity.

Django's test runner must use an isolated disposable test DB, never the
persistent classroom PostgreSQL. No production migrations are needed here.
"""
from datetime import timedelta
from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from authenticate.models import User, TeachingEntitlement
from classrooms.models import ClassMembership
from operations.models import InstitutionMembership
from teaching.models import TeachingSession

from .models import ClassShift, RoomDeviceSession, ShiftTeachingState, ShiftTeacherPinUse
from .room_launch import paired_room_launch_ready, room_day_approved
from .test_room_pairing import RoomBoardPairingTests
from .test_teaching_handoff import TeacherPinHandoffTests


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
)
class RoomDayLaunchTests(TestCase):
    create_room = RoomBoardPairingTests.create_room
    pair = RoomBoardPairingTests.pair
    _issue = TeacherPinHandoffTests._issue
    _end = TeacherPinHandoffTests._end

    def setUp(self):
        RoomBoardPairingTests.setUp(self)
        cache.clear()
        # Two different classes on one room with different teaching hours.
        ClassMembership.objects.create(
            classroom=self.science, user=self.teacher, role="teacher",
        )
        self.science_shift.opens_at = self.now + timedelta(minutes=30)
        self.science_shift.closes_at = self.now + timedelta(hours=3)
        self.science_shift.save(update_fields=["opens_at", "closes_at"])
        self.room = self.create_room([self.management, self.science])
        self.pair(self.room["pairing_code"])
        self.url = f"/api/institutions/{self.org.pk}/classroom-day/launch/"

    def _time(self):
        return patch("classroom_access.room_launch.timezone.now",
                     return_value=self.now)

    def _bulk(self):
        with self._time():
            response = self.manager.post(self.url, {}, format="json")
        self.assertEqual(response.status_code, 202, response.data)
        return response

    def _approve_first_qr(self):
        with patch("classroom_access.lobby_services.timezone.now",
                   return_value=self.now), patch(
            "classroom_access.room_services.timezone.now",
            return_value=self.now,
        ):
            qr = self.board.post(
                f"/api/classroom-access/rooms/shifts/{self.shift.pk}/activation-challenge/",
                {}, format="json",
            )
        self.assertEqual(qr.status_code, 201, qr.data)
        # TestCase delays on_commit callbacks. Run that callback just as a real
        # committed HTTP request would, with the same simulated local day.
        with self._time(), self.captureOnCommitCallbacks(execute=True):
            with patch("classroom_access.lobby_services.timezone.now",
                       return_value=self.now):
                approved = self.phone.post(
                    "/api/classroom-access/activation/approve/",
                    {"challenge": qr.data["challenge"], "confirm": True},
                    format="json",
                )
        self.assertEqual(approved.status_code, 200, approved.data)
        session = RoomDeviceSession.objects.get(
            room_id=self.room["room"]["id"], revoked_at__isnull=True,
        )
        self.assertTrue(room_day_approved(
            room_session=session, day=self.shift.local_date, now=self.now,
        ))
        self.assertTrue(ShiftTeachingState.objects.filter(shift=self.shift).exists())
        return session

    def _lobby(self, *, now=None, client=None):
        with patch("classroom_access.room_services.timezone.now",
                   return_value=now or self.now):
            response = (client or self.board).get(
                "/api/classroom-access/rooms/lobby/",
            )
        self.assertEqual(response.status_code, 200, response.data)
        return response.data

    def _pin_claim(self, shift, *, now=None, code=None, client=None):
        with patch("classroom_access.teaching_services.timezone.now",
                   return_value=now or self.now):
            return (client or self.board).post(
                f"/api/classroom-access/shifts/{shift.pk}/teaching/start/",
                {"teacher_id": str(self.teacher.pk), "pin": code},
                format="json",
            )

    def _immediate(self, room=None, teacher=None, client=None, **overrides):
        room = room or self.room["room"]["id"]
        url = f"/api/institutions/{self.org.pk}/room-devices/{room}/classes/{self.management.pk}/start-now/"
        body = {"teacher_id": str((teacher or self.teacher).pk), "subject": "Extra maths",
                "duration": 45, "expected_date": self.shift.local_date.isoformat(), **overrides}
        with self._time():
            return (client or self.manager).post(url, body, format="json")

    def test_immediate_class_prepares_today_only_for_assigned_teacher(self):
        from .models import WeeklyRoutine
        from .teaching_services import roster_for_shift
        ClassShift.objects.update(status=ClassShift.Status.CANCELLED)
        result = self._immediate()
        self.assertEqual(result.status_code, 201, result.data)
        self.assertTrue(result.data["requires_approval"])
        shift = ClassShift.objects.get(pk=result.data["shift_id"])
        rule = WeeklyRoutine.objects.get(pk=shift.weekly_routine_id)
        self.assertEqual(rule.effective_from, self.shift.local_date)
        self.assertEqual(rule.effective_until, self.shift.local_date)
        self.assertEqual(rule.teacher_id, self.teacher.pk)
        self.assertEqual(shift.opens_at, self.now)
        self.assertEqual(shift.closes_at, self.now + timedelta(minutes=45))
        self.assertEqual(roster_for_shift(shift), [self.teacher])
        self.assertFalse(ShiftTeachingState.objects.exists())
        self.assertFalse(TeachingSession.objects.exists())
        self.assertEqual(self._immediate().status_code, 400)
        self.assertEqual(WeeklyRoutine.objects.count(), 1)
        self.shift = shift
        # The coordinator has prepared the board, not authenticated the teacher.
        with self._time():
            pin = self.phone.post("/api/classroom-access/teacher-daily-pin/", {}, format="json")
        self.assertEqual(pin.status_code, 200, pin.data)
        self.assertEqual(len(pin.data["pin"]), 12)
        denied = self._pin_claim(shift, code=pin.data["pin"])
        self.assertEqual(denied.status_code, 403)
        self._approve_first_qr()
        claimed = self._pin_claim(shift, code=pin.data["pin"])
        self.assertEqual(claimed.status_code, 200, claimed.data)
        self.assertTrue(claimed.data["started"])

    def test_immediate_class_rejects_overlap_wrong_role_and_unpaired_board(self):
        from .models import WeeklyRoutine
        self.assertEqual(self._immediate().status_code, 400)
        ClassShift.objects.update(status=ClassShift.Status.CANCELLED)
        self.assertEqual(self._immediate(client=self.phone).status_code, 403)
        self.assertEqual(self._immediate(teacher=self.coordinator).status_code, 400)
        self.assertEqual(self._immediate(expected_date="2000-01-01").status_code, 400)
        RoomDeviceSession.objects.update(revoked_at=self.now)
        self.assertEqual(self._immediate().status_code, 400)
        self.assertFalse(WeeklyRoutine.objects.exists())

    def test_coordinator_launch_all_prepares_both_classes_without_starting_lecture(self):
        with self._time():
            preview = self.manager.get(self.url)
        self.assertEqual(preview.status_code, 200, preview.data)
        self.assertEqual(len(preview.data["ready"]), 2)
        self.assertEqual(preview.data["skipped"], [])
        self.assertFalse(any(item["already_launched"] for item in preview.data["ready"]))
        result = self._bulk()
        self.assertEqual(len(result.data["launched"]), 2)
        self.assertEqual(len(result.data["skipped"]), 0)
        self.assertEqual(ClassShift.objects.filter(status=ClassShift.Status.PLANNED).count(), 2)
        self.assertFalse(ShiftTeachingState.objects.exists())
        self.assertFalse(TeachingSession.objects.exists())
        session = RoomDeviceSession.objects.get(room_id=self.room["room"]["id"])
        self.assertTrue(paired_room_launch_ready(
            shift=self.science_shift, room_session=session, now=self.now,
        ))
        with self._time():
            repeat = self.manager.post(self.url, {}, format="json")
        self.assertEqual(repeat.status_code, 202, repeat.data)
        self.assertEqual(len(repeat.data["launched"]), 0)
        self.assertEqual(len(repeat.data["already_launched"]), 2)

    def test_preview_bound_manual_launch_refuses_stale_targets_and_prepares_only_one(self):
        with self._time():
            preview = self.manager.get(self.url)
        self.assertEqual(preview.status_code, 200)
        row = next(item for item in preview.data["ready"] if item["shift_id"] == str(self.shift.pk))
        url = f"/api/institutions/{self.org.pk}/room-devices/{row['room_id']}/shifts/{row['shift_id']}/launch/"
        expected = {"expected_date": preview.data["local_date"],
                    "expected_revision": row["revision"],
                    "expected_generation": row["room_generation"]}
        session = RoomDeviceSession.objects.get(room_id=row["room_id"])
        for change in ({"expected_revision": row["revision"] + 1},
                       {"expected_generation": row["room_generation"] + 1},
                       {"expected_date": "2000-01-01"},
                       {"expected_revision": True}):
            with self._time():
                denied = self.manager.post(url, {**expected, **change}, format="json")
            self.assertEqual(denied.status_code, 400, denied.data)
            self.assertFalse(paired_room_launch_ready(shift=self.shift, room_session=session, now=self.now))
        with self._time():
            result = self.manager.post(url, expected, format="json")
        self.assertEqual(result.status_code, 202, result.data)
        self.assertEqual(result.data["revision"], row["revision"])
        self.assertEqual(result.data["room_generation"], row["room_generation"])
        self.assertTrue(paired_room_launch_ready(shift=self.shift, room_session=session, now=self.now))
        self.assertFalse(paired_room_launch_ready(shift=self.science_shift, room_session=session, now=self.now))
        self.assertFalse(TeachingSession.objects.exists())

    def test_second_shift_stays_locked_until_first_personal_qr_approval(self):
        self._bulk()
        future = self.now + timedelta(minutes=32)
        before = self._lobby(now=future)
        science = next(item for item in before["shifts"]
                       if item["id"] == str(self.science_shift.pk))
        self.assertFalse(science["pin_open_ready"])
        pin = self._issue()
        denied = self._pin_claim(self.science_shift, now=future, code=pin)
        self.assertEqual(denied.status_code, 403, denied.data)
        self.assertFalse(ShiftTeachingState.objects.exists())
        self.assertEqual(self.science_shift.status, ClassShift.Status.PLANNED)

    def test_first_teacher_qr_then_class_memory_then_next_shift_uses_pin_only(self):
        self._bulk()
        session = self._approve_first_qr()
        pin = self._issue()
        current = self._pin_claim(self.shift, code=pin)
        self.assertEqual(current.status_code, 200, current.data)
        self.assertTrue(current.data["started"])
        self.assertFalse(current.data["shift_opened_by_pin"])
        finished = self._end(self.shift)
        self.assertEqual(finished.status_code, 201, finished.data)
        self.assertTrue(finished.data["saved"])
        self.assertTrue(finished.data["memory_id"])
        self.assertTrue(finished.data["ended"])

        # The first teacher finished; the class still has its saved memory and
        # the room no longer exposes their private presentation resources.
        state = ShiftTeachingState.objects.get(shift=self.shift)
        self.assertIsNone(state.current_teacher_id)
        self.assertTrue(room_day_approved(
            room_session=session, day=self.shift.local_date, now=self.now,
        ))
        future = self.now + timedelta(minutes=32)
        info = self._lobby(now=future)
        science = next(item for item in info["shifts"]
                       if item["id"] == str(self.science_shift.pk))
        self.assertTrue(science["pin_open_ready"])
        self.assertTrue(science["coordinator_launch_ready"])
        self.assertEqual(science["status"], ClassShift.Status.PLANNED)
        self.assertEqual(science["teachers"][0]["id"], str(self.teacher.pk))

        subsequent = self._pin_claim(self.science_shift, now=future, code=pin)
        self.assertEqual(subsequent.status_code, 200, subsequent.data)
        self.assertTrue(subsequent.data["shift_opened_by_pin"])
        self.science_shift.refresh_from_db()
        self.assertEqual(self.science_shift.status, ClassShift.Status.ACTIVE)
        self.assertIsNone(self.science_shift.activated_by_id)
        self.assertEqual(
            ShiftTeacherPinUse.objects.filter(teacher=self.teacher).count(), 2,
        )
        self.assertEqual(
            TeachingSession.objects.filter(
                classroom=self.science, started_by=self.teacher,
                status=TeachingSession.Status.ACTIVE,
            ).count(), 1,
        )
        duplicate = self._pin_claim(self.science_shift, now=future, code=pin)
        self.assertEqual(duplicate.status_code, 400)
        self.assertEqual(
            TeachingSession.objects.filter(
                classroom=self.science, status=TeachingSession.Status.ACTIVE,
            ).count(), 1,
        )

    def test_camera_free_first_opening_code_grants_same_room_day(self):
        self._bulk()
        with patch("classroom_access.room_services.timezone.now",
                   return_value=self.now), patch(
            "classroom_access.lobby_services.timezone.now",
            return_value=self.now,
        ):
            issued = self.board.post(
                f"/api/classroom-access/rooms/shifts/{self.shift.pk}/activation-challenge/",
                {}, format="json",
            )
        self.assertEqual(issued.status_code, 201, issued.data)
        with patch("classroom_access.lobby_services.timezone.now",
                   return_value=self.now):
            resolved = self.phone.post(
                "/api/classroom-access/activation/manual-code/",
                {"code": issued.data["manual_code"]},
                format="json",
            )
        self.assertEqual(resolved.status_code, 200, resolved.data)
        self.assertEqual(resolved.data["challenge"], issued.data["challenge"])
        with self._time(), self.captureOnCommitCallbacks(execute=True):
            with patch("classroom_access.lobby_services.timezone.now",
                       return_value=self.now):
                approved = self.phone.post(
                    "/api/classroom-access/activation/approve/",
                    {"challenge": resolved.data["challenge"], "confirm": True},
                    format="json",
                )
        self.assertEqual(approved.status_code, 200, approved.data)
        future = self.now + timedelta(minutes=32)
        lobby = self._lobby(now=future)
        second = next(item for item in lobby["shifts"]
                      if item["id"] == str(self.science_shift.pk))
        self.assertTrue(second["pin_open_ready"])
        self.assertTrue(second["teachers"])

    def test_teacher_can_read_checkpoint_and_finish_after_shift_closes(self):
        self._bulk()
        self._approve_first_qr()
        pin = self._issue()
        started = self._pin_claim(self.shift, code=pin)
        self.assertEqual(started.status_code, 200, started.data)
        with patch("classroom_access.board_materials.timezone.now", return_value=self.now):
            restored = self.board.get(f"/api/classroom-access/shifts/{self.shift.pk}/teaching/memory/")
        self.assertEqual(restored.status_code, 200, restored.data)
        self.shift.closes_at = self.now + timedelta(minutes=1)
        self.shift.save(update_fields=["closes_at"])
        overdue = self.now + timedelta(minutes=2)

        # Board should not unmount its ink just because the clock passed the
        # scheduled shift boundary; that would lose unsaved classroom memory.
        active_board = self._lobby(now=overdue)
        former = next(item for item in active_board["shifts"]
                      if item["id"] == str(self.shift.pk))
        self.assertEqual(former["status"], ClassShift.Status.ACTIVE)
        self.assertEqual(former["current_teacher_id"], str(self.teacher.pk))

        # The same board keeps its scoped materials and autosave during overtime.
        with patch("classroom_access.board_materials.timezone.now",
                   return_value=overdue):
            materials = self.board.get(
                f"/api/classroom-access/shifts/{self.shift.pk}/teaching/materials/",
            )
        self.assertEqual(materials.status_code, 200, materials.data)

        snapshot = {
            "boards": [{"id": "board-1", "name": "Whiteboard 1", "backgroundStyle": "grid", "strokes": []}],
            "pages": [], "visits": [{"kind": "whiteboard", "id": "board-1"}],
            "stage": {"mode": "whiteboard", "id": "board-1", "page": 1},
        }
        root = f"/api/classroom-access/shifts/{self.shift.pk}/teaching/memory/"
        with patch("classroom_access.board_materials.timezone.now", return_value=overdue):
            saved = self.board.post(root, {
                "expected_revision": restored.data["revision"],
                "expected_session_id": restored.data["session_id"],
                "snapshot": snapshot,
            }, format="json")
            self.assertEqual(saved.status_code, 200, saved.data)
            finished = self.board.post(root + "finish/", {
                "expected_revision": saved.data["revision"],
                "expected_session_id": restored.data["session_id"],
                "snapshot": snapshot,
            }, format="json")
        self.assertEqual(finished.status_code, 201, finished.data)
        self.assertTrue(finished.data["saved"])
        self.assertTrue(finished.data["memory_id"])
        self.assertTrue(finished.data["ended"])
        state = ShiftTeachingState.objects.get(shift=self.shift)
        self.assertIsNone(state.current_teacher_id)
        closed_board = self._lobby(now=overdue)
        old = next(item for item in closed_board["shifts"]
                   if item["id"] == str(self.shift.pk))
        self.assertEqual(old["status"], "expired")

    def test_expired_previous_shift_with_unsaved_native_lesson_blocks_next_class(self):
        from .board_memory import _turn_for

        self._bulk()
        session = self._approve_first_qr()
        previous = ShiftTeachingState.objects.get(shift=self.shift)
        previous.current_teacher = self.teacher
        previous.started_at = self.now
        previous.save(update_fields=["current_teacher", "started_at"])
        TeachingSession.objects.create(
            classroom=self.management, started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
            status=TeachingSession.Status.ACTIVE,
            current_stage={
                "mode": "whiteboard",
                "board_turn": _turn_for(self.shift, self.teacher, previous),
            },
        )
        self.shift.closes_at = self.now + timedelta(minutes=1)
        self.shift.save(update_fields=["closes_at"])
        pin = self._issue()
        future = self.now + timedelta(minutes=32)
        self.assertTrue(room_day_approved(
            room_session=session, day=self.shift.local_date, now=future,
        ))
        denied = self._pin_claim(self.science_shift, now=future, code=pin)
        self.assertEqual(denied.status_code, 400, denied.data)
        self.assertIn("unfinished earlier lesson", str(denied.data))
        self.assertFalse(ShiftTeachingState.objects.filter(
            shift=self.science_shift,
        ).exists())
        self.assertEqual(
            ClassShift.objects.get(pk=self.science_shift.pk).status,
            ClassShift.Status.PLANNED,
        )

    def test_next_teacher_same_shift_returns_to_remaining_roster_after_saved_memory(self):
        second = User.objects.create_user(
            username="room-day-next-teacher",
            email="room-day-next-teacher@example.test",
            password="Test-Secret-97!",
        )
        TeachingEntitlement.objects.create(user=second, enabled=True)
        InstitutionMembership.objects.create(
            institution=self.org, user=second, role="teacher",
        )
        ClassMembership.objects.create(
            classroom=self.management, user=second, role="teacher",
        )
        self._bulk()
        self._approve_first_qr()
        first_pin = self._issue()
        first = self._pin_claim(self.shift, code=first_pin)
        self.assertEqual(first.status_code, 200, first.data)
        saved = self._end(self.shift)
        self.assertEqual(saved.status_code, 201, saved.data)
        self.assertTrue(saved.data["memory_id"])
        next_pin = self.manager.post(
            f"/api/institutions/{self.org.pk}/classroom-pins/{second.pk}/",
            {"local_date": self.shift.local_date.isoformat()},
            format="json",
        )
        self.assertEqual(next_pin.status_code, 201, next_pin.data)
        lobby = self._lobby()
        opened = next(item for item in lobby["shifts"]
                      if item["id"] == str(self.shift.pk))
        self.assertTrue(opened["teaching_ready"])
        self.assertIsNone(opened["current_teacher_id"])
        users = {row["id"]: row for row in opened["teachers"]}
        self.assertTrue(users[str(self.teacher.pk)]["used_today"])
        self.assertFalse(users[str(second.pk)]["used_today"])
        self.assertTrue(users[str(second.pk)]["pin_issued"])
        with patch("classroom_access.teaching_services.timezone.now",
                   return_value=self.now):
            second_start = self.board.post(
                f"/api/classroom-access/shifts/{self.shift.pk}/teaching/start/",
                {"teacher_id": str(second.pk), "pin": next_pin.data["pin"]},
                format="json",
            )
        self.assertEqual(second_start.status_code, 200, second_start.data)
        self.assertFalse(second_start.data["shift_opened_by_pin"])
        self.assertEqual(
            ShiftTeacherPinUse.objects.filter(shift=self.shift).count(), 2,
        )
        self.assertEqual(
            TeachingSession.objects.filter(
                classroom=self.management, status=TeachingSession.Status.ACTIVE,
                started_by=second,
            ).count(), 1,
        )

    def test_bulk_launch_targets_each_room_without_sharing_first_room_qr(self):
        # Move Science to a separate board and verify both rooms are launched
        # without borrowing each other's personal QR-approved room-day state.
        changed = self.manager.patch(
            f"/api/institutions/{self.org.pk}/room-devices/{self.room['room']['id']}/",
            {"name": "Room 101", "class_ids": [str(self.management.pk)]},
            format="json",
        )
        self.assertEqual(changed.status_code, 200, changed.data)
        other = self.manager.post(
            f"/api/institutions/{self.org.pk}/room-devices/",
            {"name": "Room 202", "class_ids": [str(self.science.pk)]},
            format="json",
        )
        self.assertEqual(other.status_code, 201, other.data)
        second_board = APIClient()
        with patch("classroom_access.room_services.timezone.now",
                   return_value=self.now):
            paired = second_board.post(
                "/api/classroom-access/rooms/pair/",
                {"pairing_code": other.data["pairing_code"]},
                format="json",
            )
        self.assertEqual(paired.status_code, 200, paired.data)
        bulk = self._bulk()
        self.assertEqual(len(bulk.data["launched"]), 2)
        self.assertEqual({item["room_name"] for item in bulk.data["launched"]},
                         {"Room 101", "Room 202"})
        self._approve_first_qr()
        new_session = RoomDeviceSession.objects.get(
            room_id=other.data["room"]["id"], revoked_at__isnull=True,
        )
        self.assertFalse(room_day_approved(
            room_session=new_session, day=self.shift.local_date, now=self.now,
        ))
        future = self.now + timedelta(minutes=32)
        other_lobby = self._lobby(now=future, client=second_board)
        science = next(item for item in other_lobby["shifts"]
                       if item["id"] == str(self.science_shift.pk))
        self.assertFalse(science["pin_open_ready"])

    def test_repaired_room_never_inherits_first_board_room_day_approval(self):
        self._bulk()
        old_session = self._approve_first_qr()
        code_url = (f"/api/institutions/{self.org.pk}/room-devices/"
                    f"{self.room['room']['id']}/pair-code/")
        issued = self.manager.post(code_url, {}, format="json")
        self.assertEqual(issued.status_code, 201, issued.data)
        replacement = APIClient()
        with patch("classroom_access.room_services.timezone.now",
                   return_value=self.now):
            paired = replacement.post(
                "/api/classroom-access/rooms/pair/",
                {"pairing_code": issued.data["pairing_code"]},
                format="json",
            )
        self.assertEqual(paired.status_code, 200, paired.data)
        new_session = RoomDeviceSession.objects.get(
            room_id=self.room["room"]["id"], revoked_at__isnull=True,
        )
        self.assertNotEqual(new_session.pk, old_session.pk)
        self.assertFalse(room_day_approved(
            room_session=new_session, day=self.shift.local_date, now=self.now,
        ))
        # Even a fresh coordinator launch for the new session does not give
        # it today's personally approved first-QR privilege.
        with self._time():
            new_launch = self.manager.post(
                f"/api/institutions/{self.org.pk}/room-devices/"
                f"{self.room['room']['id']}/shifts/{self.science_shift.pk}/launch/",
                {}, format="json",
            )
        self.assertEqual(new_launch.status_code, 202, new_launch.data)
        future = self.now + timedelta(minutes=32)
        info = self._lobby(now=future, client=replacement)
        science = next(item for item in info["shifts"]
                       if item["id"] == str(self.science_shift.pk))
        self.assertFalse(science["pin_open_ready"])

    def test_ambiguous_or_unpaired_room_and_unassigned_class_are_skipped(self):
        self._bulk()
        second = self.manager.post(
            f"/api/institutions/{self.org.pk}/room-devices/",
            {"name": "Room 202",
             "class_ids": [str(self.management.pk)]},
            format="json",
        )
        self.assertEqual(second.status_code, 201, second.data)
        with self._time():
            preview = self.manager.get(self.url)
        self.assertEqual(preview.status_code, 200, preview.data)
        self.assertEqual(len(preview.data["skipped"]), 1)
        self.assertIn("multiple rooms", preview.data["skipped"][0]["reason"])
        self.assertEqual(preview.data["ready"][0]["class_id"], str(self.science.pk))

    def test_teacher_cannot_bulk_launch_or_read_coordinator_plan(self):
        client = APIClient()
        client.force_login(self.teacher)
        self.assertEqual(client.get(self.url).status_code, 403)
        self.assertEqual(client.post(self.url, {}, format="json").status_code, 403)
        self.assertFalse(ShiftTeachingState.objects.exists())


    def test_manual_launch_rejects_stale_shift_revision(self):
        from django.core.exceptions import ValidationError
        from .models import RoomDevice
        from .room_launch import launch_room_shift, _key
        stale = ClassShift.objects.get(pk=self.shift.pk)
        ClassShift.objects.filter(pk=stale.pk).update(revision=stale.revision + 1)
        room = RoomDevice.objects.get(pk=self.room["room"]["id"])
        session = RoomDeviceSession.objects.get(room=room, revoked_at__isnull=True)
        with self.assertRaises(ValidationError):
            launch_room_shift(coordinator=self.coordinator, shift=stale, room=room, now=self.now)
        self.assertIsNone(cache.get(_key(stale.pk, session.pk)))
        self.assertEqual(ClassShift.objects.get(pk=stale.pk).status, ClassShift.Status.PLANNED)
