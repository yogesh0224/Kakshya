"""Board-first QR pairing: coordinator phone approval, separate board secret.

Run with Django isolated test DB only. A 6-digit physical verification number
does not authorize a room without an authenticated coordinator and QR token.
"""
from datetime import timedelta
from unittest.mock import patch

from django.core.cache import cache
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase, APIClient

from authenticate.models import User, TeachingEntitlement
from classrooms.models import Classroom
from operations.models import Institution, InstitutionMembership

from .models import (
    ClassShift, RoomDevice, RoomDeviceSession, RoomPairingCode, ShiftTeachingState,
)


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
)
class RoomQrPairingTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.coordinator = User.objects.create_user(
            username="room-qr-owner", email="room-qr-owner@example.test",
            password="Test-Only-Room-Qr-123!",
        )
        self.teacher = User.objects.create_user(
            username="room-qr-teacher", email="room-qr-teacher@example.test",
            password="Test-Only-Room-Qr-123!",
        )
        self.org = Institution.objects.create(
            name="QR School", code="ROOM-QR-SCHOOL",
            created_by=self.coordinator,
        )
        InstitutionMembership.objects.create(
            institution=self.org, user=self.coordinator,
            role=InstitutionMembership.Role.COORDINATOR,
        )
        InstitutionMembership.objects.create(
            institution=self.org, user=self.teacher,
            role=InstitutionMembership.Role.TEACHER,
        )
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        self.classroom = Classroom.objects.create(
            name="Math", organization=self.org, created_by=self.coordinator,
        )
        self.room = RoomDevice.objects.create(
            institution=self.org, name="101",
        )
        self.room.classrooms.add(self.classroom)
        self.manager = APIClient()
        self.manager.force_login(self.coordinator)
        self.board = APIClient()
        self.approve_url = (
            f"/api/institutions/{self.org.pk}/room-devices/"
            f"{self.room.pk}/pair-approve/"
        )
        self.request_url = "/api/classroom-access/rooms/pairing/request/"
        self.status_url = "/api/classroom-access/rooms/pairing/status/"
        self.claim_url = "/api/classroom-access/rooms/pairing/claim/"

    def begin(self):
        reply = self.board.post(self.request_url, {}, format="json")
        self.assertEqual(reply.status_code, 201, reply.data)
        self.assertEqual(len(reply.data["verification_code"]), 6)
        self.assertNotEqual(reply.data["approval_token"], reply.data["board_token"])
        return reply.data

    def approve(self, challenge, *, code=None, client=None, room_url=None, confirm=True):
        return (client or self.manager).post(
            room_url or self.approve_url,
            {
                "approval_token": challenge["approval_token"],
                "verification_code": (
                    challenge["verification_code"] if code is None else code
                ),
                "confirm": confirm,
            }, format="json",
        )

    def test_board_starts_without_room_and_waits_without_authority(self):
        challenge = self.begin()
        self.assertFalse(RoomDeviceSession.objects.exists())
        self.assertEqual(RoomDevice.objects.get(pk=self.room.pk).generation, 1)
        poll = self.board.post(self.status_url, {
            "board_token": challenge["board_token"],
        }, format="json")
        self.assertEqual(poll.status_code, 200)
        self.assertEqual(poll.data["status"], "waiting")
        self.assertNotIn("approval_token", poll.data)
        self.assertNotIn("board_token", poll.data)
        self.assertEqual(self.board.post(
            self.claim_url, {"board_token": challenge["board_token"]},
            format="json",
        ).status_code, 409)

    def test_matching_board_number_and_coordinator_approval_are_required(self):
        challenge = self.begin()
        wrong = self.approve(challenge, code="000000" if challenge["verification_code"] != "000000" else "999999")
        self.assertEqual(wrong.status_code, 403)
        no_confirm = self.approve(challenge, confirm=False)
        self.assertEqual(no_confirm.status_code, 400)
        outsider = APIClient()
        outsider.force_login(self.teacher)
        self.assertEqual(self.approve(challenge, client=outsider).status_code, 403)
        self.assertFalse(RoomDeviceSession.objects.exists())
        self.assertEqual(self.approve(challenge).status_code, 200)
        self.assertEqual(self.approve(challenge).status_code, 403)

    def test_qr_token_alone_cannot_claim_device_cookie(self):
        challenge = self.begin()
        self.assertEqual(self.approve(challenge).status_code, 200)
        response = self.board.post(
            self.claim_url,
            {"board_token": challenge["approval_token"]},
            format="json",
        )
        self.assertEqual(response.status_code, 409)
        self.assertFalse(RoomDeviceSession.objects.exists())

    def test_approved_room_claims_cookie_once_and_old_code_is_invalid(self):
        challenge = self.begin()
        code = "z" * 43
        RoomPairingCode.objects.create(
            room=self.room, code_digest=__import__("hashlib").sha256(code.encode()).hexdigest(),
            generation=self.room.generation,
            issued_by=self.coordinator, expires_at=timezone.now()+timedelta(minutes=8),
        )
        self.assertEqual(self.approve(challenge).status_code, 200)
        poll = self.board.post(
            self.status_url, {"board_token": challenge["board_token"]},
            format="json",
        )
        self.assertEqual(poll.data["status"], "approved")
        self.assertNotIn("pairing_code", poll.data)
        paired = self.board.post(
            self.claim_url, {"board_token": challenge["board_token"]},
            format="json",
        )
        self.assertEqual(paired.status_code, 200, paired.data)
        self.assertTrue(self.board.cookies["kakshya_room_board"]["httponly"])
        self.assertNotIn("board_token", paired.data)
        self.room.refresh_from_db()
        self.assertEqual(self.room.generation, 2)
        self.assertEqual(RoomDeviceSession.objects.count(), 1)
        self.assertIsNotNone(RoomPairingCode.objects.get(room=self.room).consumed_at)
        self.assertEqual(self.board.get(
            "/api/classroom-access/rooms/lobby/",
        ).status_code, 200)
        self.assertEqual(self.board.post(
            self.claim_url, {"board_token": challenge["board_token"]},
            format="json",
        ).status_code, 409)

    def test_coordinator_revoked_after_approval_cannot_pair(self):
        challenge = self.begin()
        self.assertEqual(self.approve(challenge).status_code, 200)
        InstitutionMembership.objects.filter(
            institution=self.org, user=self.coordinator,
        ).update(active=False)
        rejected = self.board.post(
            self.claim_url, {"board_token": challenge["board_token"]},
            format="json",
        )
        self.assertEqual(rejected.status_code, 409)
        self.assertFalse(RoomDeviceSession.objects.exists())
        self.room.refresh_from_db()
        self.assertEqual(self.room.generation, 1)

    def test_room_changed_after_approval_cannot_pair(self):
        challenge = self.begin()
        self.assertEqual(self.approve(challenge).status_code, 200)
        self.room.generation += 1
        self.room.save(update_fields=["generation"])
        result = self.board.post(
            self.claim_url, {"board_token": challenge["board_token"]},
            format="json",
        )
        self.assertEqual(result.status_code, 409)
        self.assertFalse(RoomDeviceSession.objects.exists())

    def test_unfinished_teacher_turn_blocks_approval_and_later_claim(self):
        challenge = self.begin()
        now = timezone.now()
        shift = ClassShift.objects.create(
            classroom=self.classroom, local_date=now.date(),
            label="Unfinished", opens_at=now-timedelta(hours=1),
            closes_at=now+timedelta(hours=1),
            status=ClassShift.Status.ACTIVE,
        )
        previous_board = RoomDeviceSession.objects.create(
            room=self.room, token_digest="d" * 64,
            device_generation=self.room.generation,
            expires_at=now+timedelta(days=1),
        )
        state = ShiftTeachingState.objects.create(
            shift=shift, room_session=previous_board,
            current_teacher=self.teacher, started_at=now,
        )
        blocked = self.approve(challenge)
        self.assertEqual(blocked.status_code, 400)
        self.assertIn("unfinished", str(blocked.data).lower())
        manual = self.manager.post(
            f"/api/institutions/{self.org.pk}/room-devices/{self.room.pk}/pair-code/",
            {}, format="json",
        )
        self.assertEqual(manual.status_code, 400)
        self.assertIn("unfinished", str(manual.data).lower())
        state.current_teacher = None
        state.started_at = None
        state.save(update_fields=["current_teacher", "started_at"])
        self.assertEqual(self.approve(challenge).status_code, 200)
        state.current_teacher = self.teacher
        state.started_at = now
        state.save(update_fields=["current_teacher", "started_at"])
        claim = self.board.post(
            self.claim_url, {"board_token": challenge["board_token"]},
            format="json",
        )
        self.assertEqual(claim.status_code, 409)
        self.assertEqual(RoomDeviceSession.objects.count(), 1)
        self.room.refresh_from_db()
        self.assertEqual(self.room.generation, 1)

    def test_pairing_request_expires_and_cannot_be_reused(self):
        challenge = self.begin()
        future = timezone.now() + timedelta(minutes=11)
        with patch("classroom_access.room_qr_pairing.timezone.now", return_value=future):
            self.assertEqual(self.approve(challenge).status_code, 403)
            self.assertEqual(self.board.post(
                self.status_url, {"board_token": challenge["board_token"]},
                format="json",
            ).status_code, 401)
            self.assertEqual(self.board.post(
                self.claim_url, {"board_token": challenge["board_token"]},
                format="json",
            ).status_code, 409)

    def test_other_institution_coordinator_cannot_approve_this_room(self):
        new_org = Institution.objects.create(
            name="Other QR School", code="OTHER-QR-SCHOOL",
            created_by=self.coordinator,
        )
        InstitutionMembership.objects.create(
            institution=new_org, user=self.coordinator,
            role=InstitutionMembership.Role.COORDINATOR,
        )
        challenge = self.begin()
        outsider_url = (
            f"/api/institutions/{new_org.pk}/room-devices/"
            f"{self.room.pk}/pair-approve/"
        )
        self.assertEqual(
            self.approve(challenge, room_url=outsider_url).status_code, 404,
        )
        self.assertFalse(RoomDeviceSession.objects.exists())
