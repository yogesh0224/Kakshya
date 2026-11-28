"""Coordinator room edit, archive and restore. Use an isolated Django test DB.

No hard-delete or schema changes: room history, teacher PIN uses and audits
are retained when a board is removed from the active coordinator interface.
"""
from unittest.mock import patch

from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from .models import (
    ClassShift, RoomDevice, RoomDeviceSession,
    ShiftTeachingState,
)
from .test_room_pairing import RoomBoardPairingTests


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
)
class RoomManagementTests(TestCase):
    create_room = RoomBoardPairingTests.create_room
    pair = RoomBoardPairingTests.pair

    def setUp(self):
        RoomBoardPairingTests.setUp(self)

    def detail(self, room_id):
        return f"/api/institutions/{self.org.pk}/room-devices/{room_id}/"

    def test_rename_and_reassign_classes_in_one_request_without_unpairing(self):
        entry = self.create_room()
        self.pair(entry["pairing_code"])
        room_id = entry["room"]["id"]
        result = self.manager.patch(self.detail(room_id), {
            "name": "  202 - Science Lab  ",
            "class_ids": [str(self.science.pk)],
        }, format="json")
        self.assertEqual(result.status_code, 200, result.data)
        room = RoomDevice.objects.get(pk=room_id)
        self.assertEqual(room.name, "202 - Science Lab")
        self.assertEqual(list(room.classrooms.values_list("pk", flat=True)), [self.science.pk])
        self.assertEqual(room.generation, 2)  # initial creation issues first pairing code
        self.assertTrue(result.data["room"]["paired"])
        with patch("classroom_access.room_services.timezone.now", return_value=self.now):
            lobby = self.board.get("/api/classroom-access/rooms/lobby/")
        self.assertEqual(lobby.status_code, 200, lobby.data)
        self.assertEqual(lobby.data["room_name"], "202 - Science Lab")
        self.assertEqual([shift["class_name"] for shift in lobby.data["shifts"]], ["Science"])

    def test_invalid_or_duplicate_room_name_keeps_old_configuration(self):
        first = self.create_room()
        second = self.manager.post(
            f"/api/institutions/{self.org.pk}/room-devices/",
            {"name": "Room 102", "class_ids": [str(self.science.pk)]},
            format="json",
        )
        self.assertEqual(second.status_code, 201, second.data)
        for name in ("", " ", "Room 102", "102", "rOoM 102", "x" * 81):
            attempt = self.manager.patch(self.detail(first["room"]["id"]), {
                "name": name, "class_ids": [str(self.science.pk)],
            }, format="json")
            self.assertEqual(attempt.status_code, 400, getattr(attempt, "data", ""))
        room = RoomDevice.objects.get(pk=first["room"]["id"])
        self.assertEqual(room.name, "Room 101")
        self.assertEqual(list(room.classrooms.values_list("pk", flat=True)), [self.management.pk])

    def test_alias_of_existing_room_number_cannot_be_created(self):
        self.create_room()
        response = self.manager.post(
            f"/api/institutions/{self.org.pk}/room-devices/",
            {"name": "101", "class_ids": [str(self.science.pk)]},
            format="json",
        )
        self.assertEqual(response.status_code, 400, response.data)
        self.assertEqual(RoomDevice.objects.count(), 1)

    def test_archiving_unpairs_board_but_preserves_room_and_class_history(self):
        entry = self.create_room()
        self.pair(entry["pairing_code"])
        room_id = entry["room"]["id"]
        result = self.manager.delete(self.detail(room_id))
        self.assertEqual(result.status_code, 200, result.data)
        room = RoomDevice.objects.get(pk=room_id)
        self.assertFalse(room.enabled)
        self.assertEqual(room.classrooms.count(), 1)
        self.assertTrue(RoomDeviceSession.objects.filter(room=room).exists())
        self.assertFalse(result.data["room"]["paired"])
        self.assertEqual(self.board.get("/api/classroom-access/rooms/lobby/").status_code, 403)
        self.assertEqual(self.manager.delete(self.detail(room_id)).status_code, 400)
        self.assertEqual(self.manager.patch(self.detail(room_id), {
            "name": "Changed archived room", "class_ids": [str(self.science.pk)],
        }, format="json").status_code, 400)
        directory = self.manager.get(f"/api/institutions/{self.org.pk}/room-devices/")
        self.assertEqual(directory.status_code, 200, directory.data)
        self.assertFalse(directory.data["rooms"][0]["enabled"])

        restored = self.manager.post(self.detail(room_id) + "restore/", {}, format="json")
        self.assertEqual(restored.status_code, 200, restored.data)
        self.assertTrue(RoomDevice.objects.get(pk=room_id).enabled)
        # Old pairing cannot regain access; a new setup code must be issued.
        self.assertEqual(self.board.get("/api/classroom-access/rooms/lobby/").status_code, 403)
        code = self.manager.post(self.detail(room_id) + "pair-code/", {}, format="json")
        self.assertEqual(code.status_code, 201, code.data)
        self.pair(code.data["pairing_code"])
        self.assertEqual(self.board.get("/api/classroom-access/rooms/lobby/").status_code, 200)

    def test_archive_and_reassign_reject_active_teacher_without_disruption(self):
        entry = self.create_room()
        self.pair(entry["pairing_code"])
        room = RoomDevice.objects.get(pk=entry["room"]["id"])
        session = RoomDeviceSession.objects.get(room=room, revoked_at__isnull=True)
        self.shift.status = ClassShift.Status.ACTIVE
        self.shift.save(update_fields=["status"])
        ShiftTeachingState.objects.create(
            shift=self.shift, room_session=session,
            current_teacher=self.teacher, started_at=self.now,
        )
        with patch("classroom_access.room_services.timezone.now", return_value=self.now):
            remove = self.manager.delete(self.detail(room.pk))
            reassign = self.manager.patch(self.detail(room.pk), {
                "name": "Room 101", "class_ids": [str(self.science.pk)],
            }, format="json")
            # Rename without changing class allocations is still safe.
            rename = self.manager.patch(self.detail(room.pk), {
                "name": "New Room 101", "class_ids": [str(self.management.pk)],
            }, format="json")
        self.assertEqual(remove.status_code, 400)
        self.assertEqual(reassign.status_code, 400)
        self.assertEqual(rename.status_code, 200, rename.data)
        room.refresh_from_db()
        self.assertTrue(room.enabled)
        self.assertEqual(room.classrooms.count(), 1)
        self.assertEqual(room.name, "New Room 101")

    def test_non_coordinator_may_not_rename_archive_or_restore_room(self):
        entry = self.create_room()
        url = self.detail(entry["room"]["id"])
        teacher = APIClient()
        teacher.force_login(self.teacher)
        self.assertEqual(teacher.patch(url, {
            "name": "Forbidden", "class_ids": [str(self.science.pk)],
        }, format="json").status_code, 403)
        self.assertEqual(teacher.delete(url).status_code, 403)
        self.assertEqual(teacher.post(url + "restore/", {}, format="json").status_code, 403)
        self.assertEqual(RoomDevice.objects.get(pk=entry["room"]["id"]).name, "Room 101")


    def test_expired_unfinished_turn_still_protects_room_class_binding(self):
        from datetime import timedelta
        entry = self.create_room()
        self.pair(entry["pairing_code"])
        room = RoomDevice.objects.get(pk=entry["room"]["id"])
        session = RoomDeviceSession.objects.get(room=room, revoked_at__isnull=True)
        self.shift.status = ClassShift.Status.ACTIVE
        self.shift.save(update_fields=["status"])
        ShiftTeachingState.objects.create(shift=self.shift, room_session=session,
                                          current_teacher=self.teacher, started_at=self.now)
        with patch("classroom_access.room_services.timezone.now",
                   return_value=self.shift.closes_at + timedelta(seconds=1)):
            response = self.manager.patch(self.detail(room.pk), {
                "name": "New name", "class_ids": [str(self.science.pk)],
            }, format="json")
        self.assertEqual(response.status_code, 400, response.data)
        room.refresh_from_db()
        self.assertEqual(room.name, "Room 101")
        self.assertEqual(list(room.classrooms.values_list("pk", flat=True)), [self.management.pk])
