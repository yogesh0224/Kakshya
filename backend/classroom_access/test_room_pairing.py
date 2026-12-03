"""Integration tests for room-board pairing and authorized QR shift opening.

Django TestCase creates its own test database. Never run these against a
persistent database without confirming Django's isolated test DB settings.
"""
from datetime import date, datetime, timedelta, timezone as utc_timezone
from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from authenticate.models import TeachingEntitlement, User
from classrooms.models import Classroom, ClassMembership
from operations.models import Institution, InstitutionMembership

from .models import (
    ClassShift, RoomDevice, RoomDeviceSession, RoomPairingCode, ShiftActivationChallenge,
)
from .services import create_shift


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
)
class RoomBoardPairingTests(TestCase):
    def setUp(self):
        cache.clear()
        self.coordinator = User.objects.create_user(
            username="room-coordinator", email="room-coordinator@example.test", password="Test-Secret-91!",
        )
        self.teacher = User.objects.create_user(
            username="room-teacher", email="room-teacher@example.test", password="Test-Secret-92!",
        )
        self.outsider = User.objects.create_user(
            username="room-outsider", email="room-outsider@example.test", password="Test-Secret-93!",
        )
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        TeachingEntitlement.objects.create(user=self.outsider, enabled=True)
        self.org = Institution.objects.create(
            name="Room Test Academy", code="ROOM-TEST-ACADEMY",
            created_by=self.coordinator,
        )
        for u, role in ((self.coordinator, "coordinator"),
                        (self.teacher, "teacher"), (self.outsider, "teacher")):
            InstitutionMembership.objects.create(
                institution=self.org, user=u, role=role,
            )
        self.management = Classroom.objects.create(
            organization=self.org, name="Management", created_by=self.coordinator,
        )
        self.science = Classroom.objects.create(
            organization=self.org, name="Science", created_by=self.coordinator,
        )
        ClassMembership.objects.create(
            classroom=self.management, user=self.teacher, role="teacher",
        )
        self.now = datetime(2026, 11, 8, 0, 55, tzinfo=utc_timezone.utc)
        self.shift = create_shift(
            coordinator=self.coordinator, classroom=self.management,
            label="Morning", local_date=date(2026, 11, 8),
            opens_at=datetime(2026, 11, 8, 0, 45, tzinfo=utc_timezone.utc),
            closes_at=datetime(2026, 11, 8, 5, 25, tzinfo=utc_timezone.utc),
        )
        self.science_shift = create_shift(
            coordinator=self.coordinator, classroom=self.science,
            label="Morning", local_date=date(2026, 11, 8),
            opens_at=datetime(2026, 11, 8, 0, 45, tzinfo=utc_timezone.utc),
            closes_at=datetime(2026, 11, 8, 5, 25, tzinfo=utc_timezone.utc),
        )
        self.manager = APIClient()
        self.manager.force_login(self.coordinator)
        self.board = APIClient()
        self.phone = APIClient()
        self.phone.force_login(self.teacher)

    def create_room(self, classes=None):
        classes = classes or [self.management]
        response = self.manager.post(
            f"/api/institutions/{self.org.pk}/room-devices/",
            {"name": "Room 101", "class_ids": [str(c.pk) for c in classes]},
            format="json",
        )
        self.assertEqual(response.status_code, 201, getattr(response, "data", ""))
        self.assertNotIn("password", response.data)
        return response.data

    def pair(self, code):
        result = self.board.post(
            "/api/classroom-access/rooms/pair/",
            {"pairing_code": code}, format="json",
        )
        self.assertEqual(result.status_code, 200, getattr(result, "data", ""))
        self.assertIn("kakshya_room_board", self.board.cookies)
        self.assertTrue(self.board.cookies["kakshya_room_board"]["httponly"])
        return result

    def launch(self, shift=None, room_id=None, now=None):
        """Simulate coordinator launch, never silently grant board authority."""
        shift = shift or self.shift
        if room_id is None:
            session = RoomDeviceSession.objects.filter(
                room__classrooms=shift.classroom, revoked_at__isnull=True,
            ).order_by("-created_at").first()
            self.assertIsNotNone(session, "Pair a room before launching.")
            room_id = session.room_id
        with patch("classroom_access.room_launch.timezone.now",
                   return_value=now or self.now):
            response = self.manager.post(
                f"/api/institutions/{self.org.pk}/room-devices/"
                f"{room_id}/shifts/{shift.pk}/launch/",
                {}, format="json",
            )
        self.assertEqual(response.status_code, 202, getattr(response, "data", ""))
        return response

    def test_coordinator_sets_up_room_once_and_sees_no_code_on_get(self):
        entry = self.create_room()
        self.assertEqual(len(entry["pairing_code"]), 32)
        room = RoomDevice.objects.get(pk=entry["room"]["id"])
        self.assertEqual(room.classrooms.count(), 1)
        response = self.manager.get(f"/api/institutions/{self.org.pk}/room-devices/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["rooms"][0]["name"], "Room 101")
        self.assertNotIn("pairing_code", str(response.data))
        self.pair(entry["pairing_code"])
        session = RoomDeviceSession.objects.get(room=room)
        self.assertIsNotNone(session.token_digest)
        self.assertNotEqual(session.token_digest, self.board.cookies["kakshya_room_board"].value)
        replay = APIClient().post(
            "/api/classroom-access/rooms/pair/",
            {"pairing_code": entry["pairing_code"]}, format="json",
        )
        self.assertEqual(replay.status_code, 401)

    def test_room_without_its_own_shift_shows_assigned_classes_not_another_class_schedule(self):
        # The coordinator can have a shift for Science while Room 101 is
        # assigned Management. This is not a missing/failed Django schedule:
        # the board must explain the class/room mismatch without exposing
        # teacher credentials or another class's resources.
        entry = self.create_room([self.management])
        self.pair(entry["pairing_code"])
        self.science_shift.status = ClassShift.Status.ACTIVE
        self.science_shift.save(update_fields=["status"])
        self.shift.status = ClassShift.Status.CANCELLED
        self.shift.save(update_fields=["status"])
        with patch("classroom_access.room_services.timezone.now", return_value=self.now):
            board = self.board.get("/api/classroom-access/rooms/lobby/")
        self.assertEqual(board.status_code, 200, board.data)
        self.assertEqual(board.data["room_name"], "Room 101")
        self.assertEqual(board.data["assigned_classes"], [{
            "id": str(self.management.pk), "name": "Management",
        }])
        # Cancelled occurrences remain visible as today's cancelled opening;
        # another class's active schedule and teacher credentials must not leak.
        self.assertEqual([(row["id"], row["status"]) for row in board.data["shifts"]],
                         [(str(self.shift.pk), ClassShift.Status.CANCELLED)])
        self.assertNotIn("Science", str(board.data))
        self.assertNotIn("password", str(board.data))
        self.assertNotIn("pin", str(board.data).lower())

    def test_non_coordinator_cannot_create_rooms_or_read_room_directory(self):
        other = APIClient()
        other.force_login(self.teacher)
        root = f"/api/institutions/{self.org.pk}/room-devices/"
        self.assertEqual(other.get(root).status_code, 403)
        response = other.post(
            root, {"name": "Room 404", "class_ids": [str(self.management.pk)]},
            format="json",
        )
        self.assertEqual(response.status_code, 403)
        self.assertFalse(RoomDevice.objects.filter(name="Room 404").exists())

    def test_room_pair_code_expiry_and_unauthenticated_pairing_denial(self):
        entry = self.create_room()
        room = RoomDevice.objects.get(pk=entry["room"]["id"])
        code = RoomPairingCode.objects.get(room=room)
        code.expires_at = self.now - timedelta(seconds=1)
        code.save(update_fields=["expires_at"])
        with patch("classroom_access.room_services.timezone.now", return_value=self.now):
            expired = self.board.post(
                "/api/classroom-access/rooms/pair/",
                {"pairing_code": entry["pairing_code"]}, format="json",
            )
        self.assertEqual(expired.status_code, 401)
        self.assertFalse(RoomDeviceSession.objects.exists())

    def test_room_shift_qr_is_scoped_and_teacher_is_personally_authenticated(self):
        entry = self.create_room()
        self.pair(entry["pairing_code"])
        self.launch(room_id=entry["room"]["id"])
        with patch("classroom_access.room_services.timezone.now", return_value=self.now):
            lobby = self.board.get("/api/classroom-access/rooms/lobby/")
        self.assertEqual(lobby.status_code, 200, lobby.data)
        self.assertEqual(lobby.data["room_name"], "Room 101")
        self.assertEqual([s["class_name"] for s in lobby.data["shifts"]], ["Management"])
        forbidden = self.board.post(
            f"/api/classroom-access/rooms/shifts/{self.science_shift.pk}/activation-challenge/",
            {}, format="json",
        )
        self.assertEqual(forbidden.status_code, 404)
        with patch("classroom_access.room_services.timezone.now", return_value=self.now), patch(
            "classroom_access.lobby_services.timezone.now", return_value=self.now,
        ):
            qr = self.board.post(
                f"/api/classroom-access/rooms/shifts/{self.shift.pk}/activation-challenge/",
                {}, format="json",
            )
            self.assertEqual(qr.status_code, 201, qr.data)
            challenge = qr.data["challenge"]
            denied = self.board.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": challenge, "confirm": True}, format="json",
            )
            self.assertIn(denied.status_code, (401, 403))
            self.assertEqual(self.phone.post(
                "/api/classroom-access/activation/preview/",
                {"challenge": challenge}, format="json",
            ).status_code, 200)
            allowed = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": challenge, "confirm": True}, format="json",
            )
        self.assertEqual(allowed.status_code, 200, getattr(allowed, "data", ""))
        self.assertFalse(allowed.data["teaching_unlocked"])
        self.shift.refresh_from_db()
        self.assertEqual(self.shift.status, ClassShift.Status.ACTIVE)
        self.assertEqual(self.shift.activated_by_id, self.teacher.pk)
        self.assertIsNotNone(ShiftActivationChallenge.objects.get(
            token_digest__isnull=False, room_session__isnull=False,
        ).consumed_at)

    def test_room_can_host_two_different_classes(self):
        entry = self.create_room([self.management, self.science])
        self.pair(entry["pairing_code"])
        with patch("classroom_access.room_services.timezone.now", return_value=self.now):
            lobby = self.board.get("/api/classroom-access/rooms/lobby/")
        self.assertEqual(lobby.status_code, 200, lobby.data)
        self.assertEqual(
            {s["class_name"] for s in lobby.data["shifts"]}, {"Management", "Science"},
        )

    def test_coordinator_can_reassign_room_without_repairing(self):
        entry = self.create_room()
        self.pair(entry["pairing_code"])
        self.launch(room_id=entry["room"]["id"])
        with patch("classroom_access.room_services.timezone.now", return_value=self.now), patch(
            "classroom_access.lobby_services.timezone.now", return_value=self.now,
        ):
            qr = self.board.post(
                f"/api/classroom-access/rooms/shifts/{self.shift.pk}/activation-challenge/",
                {}, format="json",
            )
        self.assertEqual(qr.status_code, 201, qr.data)
        modified = self.manager.post(
            f"/api/institutions/{self.org.pk}/room-devices/{entry['room']['id']}/assignments/",
            {"class_ids": [str(self.science.pk)]}, format="json",
        )
        self.assertEqual(modified.status_code, 200, modified.data)
        with patch("classroom_access.room_services.timezone.now", return_value=self.now):
            lobby = self.board.get("/api/classroom-access/rooms/lobby/")
        self.assertEqual(lobby.status_code, 200, lobby.data)
        self.assertEqual([v["class_name"] for v in lobby.data["shifts"]], ["Science"])
        denied = self.board.post(
            f"/api/classroom-access/rooms/shifts/{self.shift.pk}/activation-challenge/",
            {}, format="json",
        )
        self.assertEqual(denied.status_code, 404)
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            stale = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": qr.data["challenge"], "confirm": True}, format="json",
            )
        self.assertEqual(stale.status_code, 403)

    def test_rotating_code_invalidates_old_board_and_unapproved_qr(self):
        entry = self.create_room()
        self.pair(entry["pairing_code"])
        self.launch(room_id=entry["room"]["id"])
        with patch("classroom_access.room_services.timezone.now", return_value=self.now), patch(
            "classroom_access.lobby_services.timezone.now", return_value=self.now,
        ):
            qr = self.board.post(
                f"/api/classroom-access/rooms/shifts/{self.shift.pk}/activation-challenge/",
                {}, format="json",
            )
        self.assertEqual(qr.status_code, 201)
        replacement = self.manager.post(
            f"/api/institutions/{self.org.pk}/room-devices/{entry['room']['id']}/pair-code/",
            {}, format="json",
        )
        self.assertEqual(replacement.status_code, 201)
        self.assertNotEqual(replacement.data["pairing_code"], entry["pairing_code"])
        self.assertEqual(
            self.board.get("/api/classroom-access/rooms/lobby/").status_code, 403,
        )
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            denied = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": qr.data["challenge"], "confirm": True}, format="json",
            )
        self.assertEqual(denied.status_code, 403)

    def test_unpaired_room_cannot_open_shifts_but_can_be_repaired(self):
        entry = self.create_room()
        self.pair(entry["pairing_code"])
        response = self.manager.post(
            f"/api/institutions/{self.org.pk}/room-devices/{entry['room']['id']}/revoke/",
            {}, format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            self.board.get("/api/classroom-access/rooms/lobby/").status_code, 403,
        )
        self.assertTrue(RoomDevice.objects.get(pk=entry["room"]["id"]).enabled)
        replacement = self.manager.post(
            f"/api/institutions/{self.org.pk}/room-devices/{entry['room']['id']}/pair-code/",
            {}, format="json",
        )
        self.assertEqual(replacement.status_code, 201)
        self.pair(replacement.data["pairing_code"])

    def test_unpair_only_revokes_this_board_session(self):
        entry = self.create_room()
        self.pair(entry["pairing_code"])
        response = self.board.post("/api/classroom-access/rooms/logout/", {}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            self.board.get("/api/classroom-access/rooms/lobby/").status_code, 403,
        )


    def test_legacy_pair_code_cannot_be_claimed_after_issuer_removed(self):
        entry = self.create_room()
        InstitutionMembership.objects.filter(institution=self.org, user=self.coordinator).update(active=False)
        result = self.board.post("/api/classroom-access/rooms/pair/",
                                 {"pairing_code": entry["pairing_code"]}, format="json")
        self.assertIn(result.status_code, (401, 403))
        self.assertFalse(RoomDeviceSession.objects.exists())
        self.assertNotIn("kakshya_room_board", result.cookies)
