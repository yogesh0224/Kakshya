"""Teacher-approved transfer of idle, already-open classroom shifts.

Django TestCase must run with a verified isolated disposable test database.
Never execute this suite against persistent classroom PostgreSQL records.
"""
from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from teaching.models import TeachingSession

from .models import ClassShift, RoomDeviceSession, ShiftTeachingState
from .test_room_pairing import RoomBoardPairingTests


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
)
class IdleBoardTransferTests(TestCase):
    create_room = RoomBoardPairingTests.create_room
    pair = RoomBoardPairingTests.pair
    launch = RoomBoardPairingTests.launch

    def setUp(self):
        RoomBoardPairingTests.setUp(self)
        self.original = self.create_room()
        self.pair(self.original["pairing_code"])
        self.new_board = APIClient()
        self.new_room = self.manager.post(
            f"/api/institutions/{self.org.pk}/room-devices/",
            {"name": "Room 202", "class_ids": [str(self.management.pk)]},
            format="json",
        )
        self.assertEqual(self.new_room.status_code, 201, self.new_room.data)
        self.assertEqual(self.new_board.post(
            "/api/classroom-access/rooms/pair/",
            {"pairing_code": self.new_room.data["pairing_code"]},
            format="json",
        ).status_code, 200)

    def clock(self):
        return patch("classroom_access.lobby_services.timezone.now",
                     return_value=self.now)

    def qr(self, client):
        return client.post(
            f"/api/classroom-access/rooms/shifts/{self.shift.pk}/activation-challenge/",
            {}, format="json",
        )

    def open_on_first(self):
        self.launch(room_id=self.original["room"]["id"])
        with self.clock():
            opening = self.qr(self.board)
            self.assertEqual(opening.status_code, 201, opening.data)
            approved = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": opening.data["challenge"], "confirm": True},
                format="json",
            )
        self.assertEqual(approved.status_code, 200, approved.data)
        self.assertFalse(opening.data["board_transfer"])
        self.assertEqual(ClassShift.objects.get(pk=self.shift.pk).status, ClassShift.Status.ACTIVE)
        return ShiftTeachingState.objects.get(shift=self.shift)

    def lobby(self, client):
        with self.clock():
            return client.get("/api/classroom-access/rooms/lobby/")

    def test_idle_shift_can_move_after_teacher_explicitly_approves_new_qr(self):
        state = self.open_on_first()
        self.shift.refresh_from_db()
        original_session_id = state.room_session_id
        previous_activation = self.shift.activated_at
        first_lobby = self.lobby(self.board)
        self.assertTrue(first_lobby.data["shifts"][0]["teaching_ready"])
        current = self.lobby(self.new_board)
        self.assertEqual(current.status_code, 200, current.data)
        self.assertFalse(current.data["shifts"][0]["teaching_ready"])
        self.assertTrue(current.data["shifts"][0]["transfer_available"])

        with self.clock():
            proposed = self.qr(self.new_board)
            self.assertEqual(proposed.status_code, 201, proposed.data)
            self.assertTrue(proposed.data["board_transfer"])
            preview = self.phone.post(
                "/api/classroom-access/activation/preview/",
                {"challenge": proposed.data["challenge"]}, format="json",
            )
            self.assertEqual(preview.status_code, 200, preview.data)
            self.assertTrue(preview.data["board_transfer"])
            self.assertEqual(preview.data["target_board"], "Room 202")
            approved = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": proposed.data["challenge"], "confirm": True},
                format="json",
            )
        self.assertEqual(approved.status_code, 200, approved.data)
        state.refresh_from_db()
        self.shift.refresh_from_db()
        self.assertNotEqual(state.room_session_id, original_session_id)
        self.assertEqual(
            state.room_session_id,
            RoomDeviceSession.objects.get(
                room_id=self.new_room.data["room"]["id"],
                revoked_at__isnull=True,
            ).pk,
        )
        self.assertEqual(self.shift.status, ClassShift.Status.ACTIVE)
        self.assertEqual(self.shift.activated_at, previous_activation)
        self.assertIsNone(state.current_teacher_id)
        self.assertEqual(self.lobby(self.new_board).data["shifts"][0]["teaching_ready"], True)
        self.assertEqual(self.lobby(self.board).data["shifts"][0]["teaching_ready"], False)
        self.assertEqual(self.phone.post(
            "/api/classroom-access/activation/approve/",
            {"challenge": proposed.data["challenge"], "confirm": True},
            format="json",
        ).status_code, 403)

    def test_repaired_same_physical_room_does_not_permanently_trap_open_shift(self):
        state = self.open_on_first()
        old_session_id = state.room_session_id
        pair_code_url = (
            f"/api/institutions/{self.org.pk}/room-devices/"
            f"{self.original['room']['id']}/pair-code/"
        )
        replacement = self.manager.post(pair_code_url, {}, format="json")
        self.assertEqual(replacement.status_code, 201, replacement.data)
        repaired = APIClient()
        with self.clock():
            paired = repaired.post(
                "/api/classroom-access/rooms/pair/",
                {"pairing_code": replacement.data["pairing_code"]},
                format="json",
            )
            self.assertEqual(paired.status_code, 200, paired.data)
            ready = repaired.get("/api/classroom-access/rooms/lobby/")
            self.assertEqual(ready.status_code, 200, ready.data)
            self.assertFalse(ready.data["shifts"][0]["teaching_ready"])
            self.assertTrue(ready.data["shifts"][0]["transfer_available"])
            qr = self.qr(repaired)
            self.assertEqual(qr.status_code, 201, qr.data)
            approved = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": qr.data["challenge"], "confirm": True},
                format="json",
            )
        self.assertEqual(approved.status_code, 200, approved.data)
        state.refresh_from_db()
        self.assertNotEqual(state.room_session_id, old_session_id)
        with self.clock():
            ready_again = repaired.get("/api/classroom-access/rooms/lobby/")
        self.assertTrue(ready_again.data["shifts"][0]["teaching_ready"])
        self.assertIn(
            self.board.get("/api/classroom-access/rooms/lobby/").status_code,
            (401, 403),
        )

    def test_no_silent_takeover_and_no_transfer_from_current_board(self):
        self.open_on_first()
        with self.clock():
            repeat = self.qr(self.board)
            self.assertEqual(repeat.status_code, 403)
            no_approval = self.lobby(self.new_board)
        self.assertTrue(no_approval.data["shifts"][0]["transfer_available"])
        self.assertFalse(no_approval.data["shifts"][0]["teaching_ready"])

    def test_current_teacher_blocks_transfer_even_with_pending_qr(self):
        state = self.open_on_first()
        with self.clock():
            proposed = self.qr(self.new_board)
        self.assertEqual(proposed.status_code, 201)
        state.current_teacher = self.teacher
        state.started_at = self.now
        state.save(update_fields=["current_teacher", "started_at"])
        with self.clock():
            blocked = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": proposed.data["challenge"], "confirm": True},
                format="json",
            )
            additional = self.qr(self.new_board)
        self.assertEqual(blocked.status_code, 403)
        self.assertEqual(additional.status_code, 403)
        state.refresh_from_db()
        # Django returns UUID objects for PKs; serialized room API returns strings.
        self.assertEqual(str(state.room_session.room_id), self.original["room"]["id"])
        self.assertEqual(state.current_teacher_id, self.teacher.pk)
        self.assertIsNotNone(state.started_at)
        self.assertFalse(self.lobby(self.new_board).data["shifts"][0]["transfer_available"])

    def test_interrupted_native_lesson_blocks_transfer_even_if_roster_is_idle(self):
        self.open_on_first()
        TeachingSession.objects.create(
            classroom=self.management, started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
            status=TeachingSession.Status.ACTIVE,
        )
        with self.clock():
            blocked = self.qr(self.new_board)
        self.assertEqual(blocked.status_code, 403)
        entry = self.lobby(self.new_board).data["shifts"][0]
        self.assertFalse(entry["transfer_available"])
        self.assertFalse(entry["teaching_ready"])

    def test_unassigned_teacher_cannot_approve_board_transfer(self):
        self.open_on_first()
        outsider = APIClient()
        outsider.force_login(self.outsider)
        with self.clock():
            proposed = self.qr(self.new_board)
            self.assertEqual(proposed.status_code, 201)
            rejected = outsider.post(
                "/api/classroom-access/activation/preview/",
                {"challenge": proposed.data["challenge"]}, format="json",
            )
        self.assertEqual(rejected.status_code, 403)
        self.assertTrue(self.lobby(self.new_board).data["shifts"][0]["transfer_available"])

    def test_camera_free_code_can_approve_idle_transfer(self):
        self.open_on_first()
        with self.clock():
            issued = self.qr(self.new_board)
            self.assertEqual(issued.status_code, 201)
            resolved = self.phone.post(
                "/api/classroom-access/activation/manual-code/",
                {"code": issued.data["manual_code"]}, format="json",
            )
            self.assertEqual(resolved.status_code, 200, resolved.data)
            self.assertEqual(resolved.data["challenge"], issued.data["challenge"])
            approved = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": resolved.data["challenge"], "confirm": True},
                format="json",
            )
        self.assertEqual(approved.status_code, 200, approved.data)
        self.assertTrue(self.lobby(self.new_board).data["shifts"][0]["teaching_ready"])
