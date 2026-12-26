"""Renewal of a physical room board without teaching/session reauthorization.

Run only against a verified disposable Django test database.
"""
from datetime import timedelta
from unittest.mock import patch

from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from .models import RoomDeviceSession
from .room_services import ROOM_SESSION_ABSOLUTE_AGE, ROOM_SESSION_AGE
from .test_room_pairing import RoomBoardPairingTests


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
)
class RoomSessionRenewalTests(TestCase):
    setUp = RoomBoardPairingTests.setUp
    create_room = RoomBoardPairingTests.create_room
    pair = RoomBoardPairingTests.pair

    url = "/api/classroom-access/rooms/renew/"

    def paired(self):
        entry = self.create_room()
        self.pair(entry["pairing_code"])
        session = RoomDeviceSession.objects.get(room_id=entry["room"]["id"])
        return entry, session

    def test_renewal_extends_valid_session_without_rebinding_board_or_class(self):
        entry, session = self.paired()
        old_cookie = self.board.cookies["kakshya_room_board"].value
        old_digest = session.token_digest
        old_id = session.pk
        start = timezone.now()
        old_expiration = session.expires_at
        later = start + timedelta(days=10)
        with patch("classroom_access.room_services.timezone.now", return_value=later):
            response = self.board.post(self.url, {}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data["renewed"])
        self.assertEqual(response.data["room_id"], str(session.room_id))
        self.assertNotIn("token", str(response.data).lower())
        self.assertEqual(response["Cache-Control"], "private, no-store")
        session.refresh_from_db()
        self.assertEqual(session.pk, old_id)
        self.assertEqual(session.token_digest, old_digest)
        self.assertEqual(self.board.cookies["kakshya_room_board"].value, old_cookie)
        self.assertGreater(session.expires_at, old_expiration)
        self.assertEqual(session.expires_at, later + ROOM_SESSION_AGE)
        self.assertTrue(self.board.cookies["kakshya_room_board"]["httponly"])
        self.assertEqual(self.board.cookies["kakshya_room_board"]["samesite"], "Lax")
        self.assertEqual(self.board.get(
            "/api/classroom-access/rooms/lobby/"
        ).status_code, 200)

    def test_renewal_does_not_issue_qr_or_approve_first_teacher(self):
        from .models import ShiftActivationChallenge
        from .room_launch import room_day_approved
        _, session = self.paired()
        response = self.board.post(self.url, {}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertFalse(ShiftActivationChallenge.objects.exists())
        self.assertFalse(room_day_approved(
            room_session=session, day=self.shift.local_date,
        ))
        self.assertEqual(self.shift.status, "planned")

    def test_expired_revoked_and_missing_session_cannot_be_renewed(self):
        anonymous = APIClient()
        self.assertEqual(anonymous.post(self.url, {}, format="json").status_code, 401)
        _, session = self.paired()
        session.expires_at = timezone.now() - timedelta(seconds=1)
        session.save(update_fields=["expires_at"])
        denied = self.board.post(self.url, {}, format="json")
        self.assertEqual(denied.status_code, 401)
        session.refresh_from_db()
        self.assertLess(session.expires_at, timezone.now())

        # Fresh pairing, then an administrator revokes the room device.
        # Reuse the same room, but reset its session via a new pairing code.
        from .room_services import issue_pair_code
        from .models import RoomDevice
        room = RoomDevice.objects.get(pk=session.room_id)
        new_code = issue_pair_code(coordinator=self.coordinator, room=room)
        self.pair(new_code["pairing_code"])
        revoke = self.manager.post(
            f"/api/institutions/{self.org.pk}/room-devices/{room.pk}/revoke/",
            {}, format="json",
        )
        self.assertEqual(revoke.status_code, 200, revoke.data)
        denied = self.board.post(self.url, {}, format="json")
        self.assertEqual(denied.status_code, 401)

    def test_absolute_limit_caps_renewal_and_requires_repair(self):
        _, session = self.paired()
        now = timezone.now()
        session.created_at = now - ROOM_SESSION_ABSOLUTE_AGE + timedelta(days=1)
        session.expires_at = now + timedelta(hours=1)
        session.save(update_fields=["created_at", "expires_at"])
        with patch("classroom_access.room_services.timezone.now", return_value=now):
            renewed = self.board.post(self.url, {}, format="json")
        self.assertEqual(renewed.status_code, 200, renewed.data)
        session.refresh_from_db()
        self.assertEqual(session.expires_at, now + timedelta(days=1))
        with patch("classroom_access.room_services.timezone.now",
                   return_value=now + timedelta(days=1, seconds=1)):
            denied = self.board.post(self.url, {}, format="json")
        self.assertEqual(denied.status_code, 401, denied.data)

    def test_post_requires_csrf_and_does_not_accept_a_get(self):
        _, session = self.paired()
        protected = APIClient(enforce_csrf_checks=True)
        protected.cookies["kakshya_room_board"] = (
            self.board.cookies["kakshya_room_board"].value
        )
        denied = protected.post(self.url, {}, format="json")
        self.assertEqual(denied.status_code, 403)
        self.assertEqual(protected.get(self.url).status_code, 405)
        session.refresh_from_db()
        self.assertIsNone(session.revoked_at)

    def test_coordinator_can_plan_repair_before_hard_deadline(self):
        entry, session = self.paired()
        response = self.manager.get(
            f"/api/institutions/{self.org.pk}/room-devices/"
        )
        self.assertEqual(response.status_code, 200, response.data)
        room = next(item for item in response.data["rooms"]
                    if item["id"] == entry["room"]["id"])
        self.assertTrue(room["paired"])
        self.assertEqual(
            room["re_pair_by"],
            session.created_at + ROOM_SESSION_ABSOLUTE_AGE,
        )
        self.assertNotIn("token_digest", str(room))

    def test_repeat_renewal_does_not_shorten_existing_expiration(self):
        _, session = self.paired()
        previous = session.expires_at
        renewed = self.board.post(self.url, {}, format="json")
        self.assertEqual(renewed.status_code, 200)
        session.refresh_from_db()
        self.assertGreaterEqual(session.expires_at, previous)

    def test_overlong_stored_expiry_cannot_authorize_after_absolute_limit(self):
        entry, session = self.paired()
        now = timezone.now()
        session.created_at = now - ROOM_SESSION_ABSOLUTE_AGE - timedelta(seconds=1)
        session.expires_at = now + timedelta(days=10)
        session.save(update_fields=["created_at", "expires_at"])
        self.assertEqual(self.board.get("/api/classroom-access/rooms/lobby/").status_code, 403)
        rooms = self.manager.get(f"/api/institutions/{self.org.pk}/room-devices/").data["rooms"]
        self.assertFalse(next(room for room in rooms if room["id"] == entry["room"]["id"])["paired"])
        self.assertEqual(self.board.post(self.url, {}, format="json").status_code, 401)

    def test_overlong_stored_expiry_is_clamped_on_renewal(self):
        _, session = self.paired()
        now = timezone.now()
        deadline = now + timedelta(hours=1)
        session.created_at = deadline - ROOM_SESSION_ABSOLUTE_AGE
        session.expires_at = now + timedelta(days=10)
        session.save(update_fields=["created_at", "expires_at"])
        response = self.board.post(self.url, {}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        session.refresh_from_db()
        self.assertEqual(session.expires_at, deadline)
        self.assertEqual(response.data["expires_at"], deadline)
        self.assertLessEqual(int(response.cookies["kakshya_room_board"]["max-age"]), 3600)
