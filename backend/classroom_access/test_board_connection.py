"""Local-only Django integration tests for short-code board enrollment."""
from datetime import timedelta

from django.core.cache import cache
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from authenticate.models import User
from classrooms.models import Classroom
from operations.models import Institution, InstitutionMembership
from .models import BoardConnectionRequest, RoomDeviceSession, RoomPairingCode
from .board_connection import _code_digest
from .room_services import create_room

@override_settings(KAKSHYA_CLASSROOM_ACCESS_ENABLED=True, KAKSHYA_CLASSROOM_LOBBY_ENABLED=True)
class BoardConnectionTests(TestCase):
    def setUp(self):
        cache.clear()
        self.owner = User.objects.create_user(username="pair-owner", email="pair-owner@example.test", password="Test-only-Password-1!")
        self.teacher = User.objects.create_user(username="pair-teacher", email="pair-teacher@example.test", password="Test-only-Password-2!")
        self.org = Institution.objects.create(name="Pair school", code="PAIR-SCHOOL", created_by=self.owner)
        self.membership = InstitutionMembership.objects.create(institution=self.org, user=self.owner, role="owner")
        InstitutionMembership.objects.create(institution=self.org, user=self.teacher, role="teacher")
        self.klass = Classroom.objects.create(organization=self.org, name="Pair class", created_by=self.owner)
        self.room = create_room(coordinator=self.owner, institution=self.org, name="101", class_ids=[str(self.klass.pk)])
        self.other_room = create_room(coordinator=self.owner, institution=self.org, name="102", class_ids=[str(self.klass.pk)])
        self.board = APIClient()
        self.manager = APIClient()
        self.manager.force_login(self.owner)
        self.root = "/api/classroom-access/rooms/connect/"
        self.approve_url = f"/api/institutions/{self.org.pk}/room-devices/{self.room.pk}/connect/"

    def start(self, board=None):
        result = (board or self.board).post(self.root + "start/", {}, format="json")
        self.assertEqual(result.status_code, 201, result.data)
        self.assertRegex(result.data["code"], r"^[0-9]{6}$")
        self.assertIn("no-store", result["Cache-Control"])
        return result.data

    def approve(self, request, client=None):
        return (client or self.manager).post(self.approve_url, {"code": request["code"]}, format="json")

    def claim(self, request, room=None, client=None):
        return (client or self.board).post(self.root + "claim/",
            {"device_token": request["device_token"], "room_id": str((room or self.room).pk)}, format="json")

    def test_non_object_enrollment_payloads_are_rejected(self):
        for payload in ([], ["request_id"], "request_id", 42):
            with self.subTest(payload=payload):
                self.assertEqual(self.manager.post(self.approve_url, payload, format="json").status_code, 400)
                for endpoint in ("status/", "claim/", "cancel/"):
                    response = self.board.post(self.root + endpoint, payload, format="json")
                    self.assertEqual(response.status_code, 400)
        self.assertFalse(RoomDeviceSession.objects.exists())

    def test_expired_absolute_pairing_does_not_block_new_approval(self):
        from .room_services import ROOM_SESSION_ABSOLUTE_AGE
        first = self.start()
        self.assertEqual(self.approve(first).status_code, 200)
        self.assertEqual(self.claim(first).status_code, 200)
        now = timezone.now()
        RoomDeviceSession.objects.filter(room=self.room).update(
            created_at=now - ROOM_SESSION_ABSOLUTE_AGE - timedelta(seconds=1),
            expires_at=now + timedelta(days=5),
        )
        replacement = self.start()
        self.assertEqual(self.approve(replacement).status_code, 200)
        self.assertEqual(self.claim(replacement).status_code, 200)

    def test_happy_path_two_device_proof_cookie_and_replay(self):
        req = self.start()
        row = BoardConnectionRequest.objects.get()
        self.assertNotEqual(row.code_digest, req["code"])
        self.assertNotEqual(row.device_digest, req["device_token"])
        self.assertEqual(self.claim(req).status_code, 403)
        self.assertEqual(self.approve(req).status_code, 200)
        self.assertFalse(RoomDeviceSession.objects.exists())
        status = self.board.post(self.root + "status/", {"device_token": req["device_token"]}, format="json")
        self.assertEqual(status.data["request_id"], req["request_id"])
        self.assertEqual(status.data["institution_id"], str(self.org.pk))
        self.assertEqual(status.data["room_id"], str(self.room.pk))
        self.assertEqual(status.data["institution_name"], self.org.name)
        self.assertNotIn("device_token", status.data)
        self.assertEqual(self.claim(req, self.other_room).status_code, 403)
        forged = dict(req, device_token=req["code"])
        self.assertEqual(self.claim(forged).status_code, 403)
        success = self.claim(req)
        self.assertEqual(success.status_code, 200, success.data)
        self.assertTrue(success.cookies["kakshya_room_board"]["httponly"])
        self.assertEqual(success.cookies["kakshya_room_board"]["path"], "/api/classroom-access/")
        self.assertNotIn("device_token", success.data)
        retry = self.claim(req, client=APIClient())
        self.assertEqual(retry.status_code, 200, retry.data)
        self.assertEqual(retry.cookies["kakshya_room_board"].value,
                         success.cookies["kakshya_room_board"].value)
        self.assertEqual(RoomDeviceSession.objects.count(), 1)

    def test_teacher_anonymous_and_cross_tenant_denied(self):
        req = self.start()
        other = APIClient()
        other.force_login(self.teacher)
        self.assertIn(self.approve(req, APIClient()).status_code, (401, 403))
        self.assertEqual(self.approve(req, other).status_code, 403)
        foreign = Institution.objects.create(name="Foreign school", code="FOREIGN-PAIR", created_by=self.owner)
        foreign_class = Classroom.objects.create(organization=foreign, name="Foreign class", created_by=self.owner)
        InstitutionMembership.objects.create(institution=foreign, user=self.owner, role="owner")
        foreign_room = create_room(coordinator=self.owner, institution=foreign, name="F1", class_ids=[str(foreign_class.pk)])
        response = self.manager.post(f"/api/institutions/{self.org.pk}/room-devices/{foreign_room.pk}/connect/",
            {"code": req["code"]}, format="json")
        self.assertEqual(response.status_code, 403)
        self.assertFalse(RoomDeviceSession.objects.exists())

    def test_expiry_cancel_and_revoked_approval_fail_closed(self):
        req = self.start()
        self.assertEqual(self.approve(req).status_code, 200)
        BoardConnectionRequest.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.claim(req).status_code, 403)
        req = self.start()
        self.assertEqual(self.board.post(self.root + "cancel/", {"device_token": req["device_token"]}, format="json").status_code, 200)
        self.assertEqual(self.approve(req).status_code, 403)
        req = self.start()
        self.assertEqual(self.approve(req).status_code, 200)
        self.membership.active = False
        self.membership.save(update_fields=["active"])
        self.assertEqual(self.claim(req).status_code, 403)
        self.assertFalse(RoomDeviceSession.objects.exists())

    def test_competing_requests_cannot_replace_existing_board(self):
        first, second = self.start(), self.start()
        self.assertEqual(self.approve(first).status_code, 200)
        self.assertEqual(self.approve(first).status_code, 200)
        self.assertEqual(self.approve(second).status_code, 200)
        self.assertEqual(self.claim(first).status_code, 200)
        self.assertEqual(self.claim(second).status_code, 403)
        self.assertEqual(RoomDeviceSession.objects.count(), 1)
        third = self.start()
        self.assertEqual(self.approve(third).status_code, 400)

    def test_board_creation_does_not_issue_legacy_code_and_old_client_still_can(self):
        root = f"/api/institutions/{self.org.pk}/room-devices/"
        result = self.manager.post(root, {"name": "103", "class_ids": [str(self.klass.pk)], "pairing_mode": "board"}, format="json")
        self.assertEqual(result.status_code, 201, result.data)
        self.assertNotIn("pairing_code", result.data)
        self.assertFalse(RoomPairingCode.objects.exists())
        legacy = self.manager.post(root, {"name": "104", "class_ids": [str(self.klass.pk)]}, format="json")
        self.assertEqual(legacy.status_code, 201, legacy.data)
        self.assertEqual(len(legacy.data["pairing_code"]), 32)

    def test_qr_selector_must_match_displayed_code_and_explicit_confirmation(self):
        first, second = self.start(), self.start()
        self.assertEqual(first["request_id"], str(BoardConnectionRequest.objects.get(
            code_digest=_code_digest(first["code"])
        ).pk))
        payload = {"request_id": first["request_id"], "code": second["code"], "confirm": True}
        self.assertEqual(self.manager.post(self.approve_url, payload, format="json").status_code, 403)
        payload["code"] = first["code"]
        payload["confirm"] = False
        self.assertEqual(self.manager.post(self.approve_url, payload, format="json").status_code, 400)
        payload["confirm"] = True
        approved = self.manager.post(self.approve_url, payload, format="json")
        self.assertEqual(approved.status_code, 200)
        self.assertEqual(approved.data["request_id"], first["request_id"])
        self.assertEqual(approved.data["institution_id"], str(self.org.pk))
        self.assertEqual(approved.data["room_id"], str(self.room.pk))
        self.assertFalse(approved.data["paired"])
        self.assertEqual(approved.data["approved_by_id"], str(BoardConnectionRequest.objects.get(pk=first["request_id"]).approved_by_id))
        self.assertFalse(RoomDeviceSession.objects.exists())
        self.assertEqual(self.claim(dict(first, device_token=first["request_id"])).status_code, 403)
        self.assertEqual(self.claim(first).status_code, 200)

    def test_qr_approval_requires_coordinator_and_cannot_replace_board(self):
        request = self.start()
        payload = {"request_id": request["request_id"], "code": request["code"], "confirm": True}
        teacher = APIClient()
        teacher.force_login(self.teacher)
        self.assertEqual(teacher.post(self.approve_url, payload, format="json").status_code, 403)
        self.assertIn(APIClient().post(self.approve_url, payload, format="json").status_code, (401, 403))
        self.assertEqual(self.manager.post(self.approve_url, payload, format="json").status_code, 200)
        self.assertEqual(self.claim(request).status_code, 200)
        later = self.start()
        self.assertEqual(self.manager.post(self.approve_url, {
            "request_id": later["request_id"], "code": later["code"], "confirm": True,
        }, format="json").status_code, 400)
        self.assertEqual(RoomDeviceSession.objects.count(), 1)

    def test_qr_selector_is_invalid_after_cancel_or_expiry(self):
        for expire in (False, True):
            request = self.start()
            if expire:
                BoardConnectionRequest.objects.filter(pk=request["request_id"]).update(
                    expires_at=timezone.now() - timedelta(seconds=1))
            else:
                self.assertEqual(self.board.post(self.root + "cancel/", {
                    "device_token": request["device_token"],
                }, format="json").status_code, 200)
            self.assertEqual(self.manager.post(self.approve_url, {
                "request_id": request["request_id"], "code": request["code"], "confirm": True,
            }, format="json").status_code, 403)
        self.assertFalse(RoomDeviceSession.objects.exists())

    def test_board_csrf_and_rate_limit(self):
        self.assertEqual(APIClient(enforce_csrf_checks=True).post(self.root + "start/", {}, format="json").status_code, 403)
        req = self.start()
        for _ in range(10):
            result = self.manager.post(self.approve_url, {"code": "not-code"}, format="json")
            self.assertEqual(result.status_code, 400)
        self.assertEqual(self.approve(req).status_code, 429)
        self.assertFalse(RoomDeviceSession.objects.exists())


    def test_recovery_does_not_revive_cancelled_expired_or_revoked_session(self):
        req = self.start()
        self.assertEqual(self.approve(req).status_code, 200)
        self.assertEqual(self.board.post(self.root + "cancel/", {
            "device_token": req["device_token"],
        }, format="json").status_code, 200)
        self.assertEqual(self.claim(req).status_code, 403)
        self.assertFalse(RoomDeviceSession.objects.exists())

        req = self.start()
        self.assertEqual(self.approve(req).status_code, 200)
        first = self.claim(req)
        self.assertEqual(first.status_code, 200)
        session = RoomDeviceSession.objects.get()
        self.room.refresh_from_db()
        generation = self.room.generation
        consumed = BoardConnectionRequest.objects.get(pk=req["request_id"]).consumed_at
        retry = self.claim(req, client=APIClient())
        self.assertEqual(retry.status_code, 200)
        self.assertEqual(retry.cookies["kakshya_room_board"].value, first.cookies["kakshya_room_board"].value)
        self.room.refresh_from_db()
        self.assertEqual(self.room.generation, generation)
        self.assertEqual(BoardConnectionRequest.objects.get(pk=req["request_id"]).consumed_at, consumed)
        self.assertEqual(RoomDeviceSession.objects.get().expires_at, session.expires_at)
        self.assertEqual(self.claim(req, self.other_room).status_code, 403)
        self.membership.active = False
        self.membership.save(update_fields=["active"])
        self.assertEqual(self.claim(req).status_code, 403)
        self.membership.active = True
        self.membership.save(update_fields=["active"])
        RoomDeviceSession.objects.filter(pk=session.pk).update(revoked_at=timezone.now())
        self.assertEqual(self.claim(req).status_code, 403)
        RoomDeviceSession.objects.filter(pk=session.pk).update(revoked_at=None)
        BoardConnectionRequest.objects.filter(pk=req["request_id"]).update(
            expires_at=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.claim(req).status_code, 403)
        self.assertEqual(RoomDeviceSession.objects.count(), 1)

    def test_recovery_cannot_replace_new_generation(self):
        req = self.start()
        self.assertEqual(self.approve(req).status_code, 200)
        self.assertEqual(self.claim(req).status_code, 200)
        from .room_services import revoke_room
        revoke_room(coordinator=self.owner, room=self.room)
        replacement = self.start()
        self.assertEqual(self.approve(replacement).status_code, 200)
        self.assertEqual(self.claim(replacement).status_code, 200)
        self.assertEqual(self.claim(req, client=APIClient()).status_code, 403)
        self.assertEqual(RoomDeviceSession.objects.count(), 2)
