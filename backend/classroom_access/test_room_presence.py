"""Room presence is a freshness signal, never a source of teaching authority.

These tests run on Django's isolated test database and local test cache only.
"""
from datetime import timedelta
from unittest.mock import patch

from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from .models import RoomDeviceSession
from .test_room_pairing import RoomBoardPairingTests


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
    CACHES={"default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "room-presence-isolated-tests",
    }},
)
class RoomPresenceTests(TestCase):
    create_room = RoomBoardPairingTests.create_room
    pair = RoomBoardPairingTests.pair

    def setUp(self):
        RoomBoardPairingTests.setUp(self)

    def directory(self):
        return self.manager.get(f"/api/institutions/{self.org.pk}/room-devices/")

    def test_online_requires_valid_room_cookie_and_recent_heartbeat(self):
        room = self.create_room()
        self.pair(room["pairing_code"])
        response = self.directory()
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["rooms"][0]["connection_status"], "unknown")
        self.assertIsNone(response.data["rooms"][0]["last_seen_at"])

        heartbeat = self.board.post("/api/classroom-access/rooms/heartbeat/", {}, format="json")
        self.assertEqual(heartbeat.status_code, 200, heartbeat.data)
        self.assertTrue(heartbeat.data["received"])
        current = self.directory().data["rooms"][0]
        self.assertTrue(current["paired"])
        self.assertEqual(current["connection_status"], "online")
        self.assertIsNotNone(current["last_seen_at"])
        self.assertNotIn("token", str(current).lower())

        from . import room_presence
        now = timezone.now() + timedelta(seconds=80)
        with patch.object(room_presence.timezone, "now", return_value=now):
            stale = self.directory().data["rooms"][0]
        self.assertEqual(stale["connection_status"], "offline")

    def test_old_presence_cannot_survive_new_pairing_generation(self):
        room = self.create_room()
        self.pair(room["pairing_code"])
        self.assertEqual(self.board.post(
            "/api/classroom-access/rooms/heartbeat/", {}, format="json",
        ).status_code, 200)
        rotated = self.manager.post(
            f"/api/institutions/{self.org.pk}/room-devices/{room['room']['id']}/pair-code/",
            {}, format="json",
        )
        self.assertEqual(rotated.status_code, 201, rotated.data)
        self.assertEqual(self.directory().data["rooms"][0]["connection_status"], "unpaired")
        self.assertEqual(self.board.post(
            "/api/classroom-access/rooms/heartbeat/", {}, format="json",
        ).status_code, 403)
        self.pair(rotated.data["pairing_code"])
        self.assertEqual(self.directory().data["rooms"][0]["connection_status"], "unknown")

    def test_unpaired_and_personal_browser_cannot_claim_presence(self):
        self.create_room()
        self.assertEqual(APIClient().post(
            "/api/classroom-access/rooms/heartbeat/", {}, format="json",
        ).status_code, 403)
        self.assertEqual(self.manager.post(
            "/api/classroom-access/rooms/heartbeat/", {}, format="json",
        ).status_code, 403)
        self.assertEqual(self.directory().data["rooms"][0]["connection_status"], "unpaired")

    def test_client_supplied_room_id_cannot_spoof_another_board(self):
        first = self.create_room()
        second = self.manager.post(
            f"/api/institutions/{self.org.pk}/room-devices/",
            {"name": "Room 102", "class_ids": [str(self.science.pk)]},
            format="json",
        )
        self.assertEqual(second.status_code, 201, second.data)
        self.pair(first["pairing_code"])
        response = self.board.post(
            "/api/classroom-access/rooms/heartbeat/",
            {"room_id": second.data["room"]["id"]},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        rooms = {r["id"]: r for r in self.directory().data["rooms"]}
        self.assertEqual(rooms[first["room"]["id"]]["connection_status"], "online")
        self.assertEqual(rooms[second.data["room"]["id"]]["connection_status"], "unpaired")

    def test_csrf_is_required_even_with_a_valid_board_cookie(self):
        room = self.create_room()
        self.pair(room["pairing_code"])
        strict = APIClient(enforce_csrf_checks=True)
        strict.cookies["kakshya_room_board"] = self.board.cookies["kakshya_room_board"].value
        token_response = strict.get("/api/classroom-access/csrf/")
        self.assertEqual(token_response.status_code, 200, token_response.data)
        denied = strict.post("/api/classroom-access/rooms/heartbeat/", {}, format="json")
        self.assertEqual(denied.status_code, 403)
        allowed = strict.post(
            "/api/classroom-access/rooms/heartbeat/", {}, format="json",
            HTTP_X_CSRFTOKEN=token_response.data["csrfToken"],
        )
        self.assertEqual(allowed.status_code, 200, allowed.data)

    def test_cache_failure_is_unknown_not_online_or_board_authentication(self):
        room = self.create_room()
        self.pair(room["pairing_code"])
        with patch("classroom_access.room_presence.cache.set", side_effect=ConnectionError("redis")):
            response = self.board.post("/api/classroom-access/rooms/heartbeat/", {}, format="json")
        self.assertEqual(response.status_code, 503, response.data)
        with patch("classroom_access.room_presence.cache.get", side_effect=ConnectionError("redis")):
            status = self.directory().data["rooms"][0]["connection_status"]
        self.assertEqual(status, "unknown")
