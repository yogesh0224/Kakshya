"""Integrated classroom lifecycle, using the real QR/short-code enrollment API.

Run only via Django's isolated test database runner. The fixture uses three
personal accounts and a separate restricted board client, never live records.
"""
from datetime import datetime, timedelta, timezone as utc_timezone
from unittest.mock import patch

from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from authenticate.models import User
from classrooms.models import ClassMembership
from operations.models import InstitutionMembership
from teaching.models import ClassMemory, TeachingSession
from .models import ClassShift, RoomDeviceSession, ShiftTeachingState, TeachingPeriod
from . import test_room_pairing, test_board_memory
from .weekly_routines import ensure_weekly_day


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
    KAKSHYA_WEEKLY_DAY_OVERRIDES_ENABLED=True,
    # The reused fixture clears its cache. Never let this test clear Redis.
    CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache",
                        "LOCATION": "integrated-release-acceptance"}},
)
class IntegratedClassroomLifecycleTests(TestCase):
    snapshot = test_board_memory.BoardMemoryTests.snapshot
    ink = test_board_memory.BoardMemoryTests.ink

    def setUp(self):
        test_room_pairing.RoomBoardPairingTests.setUp(self)
        for shift in (self.shift, self.science_shift):
            shift.status = ClassShift.Status.CANCELLED
            shift.save(update_fields=["status"])
        ClassMembership.objects.create(
            classroom=self.management, user=self.outsider, role="teacher",
        )
        self.second_phone = APIClient()
        self.second_phone.force_login(self.outsider)
        student = User.objects.create_user(
            username="release-student", email="release-student@example.test",
            password="Fixture-Student-92!",
        )
        InstitutionMembership.objects.create(institution=self.org, user=student, role="student")
        ClassMembership.objects.create(classroom=self.management, user=student, role="student")
        self.student = APIClient()
        self.student.force_login(student)
        self.root = f"/api/institutions/{self.org.pk}/"
        self.start = datetime(2026, 11, 8, 1, 15, tzinfo=utc_timezone.utc)
        self.day = self.shift.local_date

    def test_short_pair_weekly_open_personal_pin_memory_and_handoff(self):
        early = self.start - timedelta(minutes=11)
        with patch("django.utils.timezone.now", return_value=early):
            created = self.manager.post(self.root + "room-devices/", {
                "name": "Room lifecycle", "class_ids": [str(self.management.pk)],
                "pairing_mode": "board",
            }, format="json")
            self.assertEqual(created.status_code, 201)
            room_id = created.data["room"]["id"]
            self.assertFalse(created.data["room"]["paired"])
            self.assertNotIn("pairing_code", created.data)
            base = "/api/classroom-access/rooms/connect/"
            request = self.board.post(base + "start/", {}, format="json")
            self.assertEqual(request.status_code, 201)
            token = request.data["device_token"]
            # QR selector alone must not pair a device: the same short code,
            # manager authority and explicit approval are still required.
            qr_payload = {"code": request.data["code"], "request_id": request.data["request_id"]}
            denied = self.manager.post(self.root + f"room-devices/{room_id}/connect/",
                qr_payload, format="json")
            self.assertEqual(denied.status_code, 400, denied.data)
            approved = self.manager.post(self.root + f"room-devices/{room_id}/connect/",
                {**qr_payload, "confirm": True}, format="json")
            self.assertEqual(approved.status_code, 200)
            self.assertFalse(RoomDeviceSession.objects.filter(room_id=room_id).exists())
            waiting = self.board.post(base + "status/", {"device_token": token}, format="json")
            self.assertEqual(waiting.status_code, 200)
            self.assertEqual(waiting.data["room_id"], room_id)
            self.assertEqual(waiting.data["institution_name"], self.org.name)
            paired = self.board.post(base + "claim/",
                {"device_token": token, "room_id": room_id}, format="json")
            self.assertEqual(paired.status_code, 200)
            self.assertTrue(paired.cookies["kakshya_room_board"]["httponly"])
            # An exact retry after a lost claim response reissues only the
            # original cookie, without rotating or creating another session.
            original = RoomDeviceSession.objects.get(room_id=room_id)
            retry = APIClient().post(base + "claim/",
                {"device_token": token, "room_id": room_id}, format="json")
            self.assertEqual(retry.status_code, 200, retry.data)
            self.assertEqual(retry.cookies["kakshya_room_board"].value,
                             paired.cookies["kakshya_room_board"].value)
            self.assertEqual(RoomDeviceSession.objects.filter(room_id=room_id).count(), 1)
            self.assertEqual(RoomDeviceSession.objects.get(room_id=room_id).pk, original.pk)
            self.assertEqual(RoomDeviceSession.objects.get(room_id=room_id).expires_at, original.expires_at)
            self.assertEqual(APIClient().post(base + "claim/",
                {"device_token": request.data["code"], "room_id": room_id},
                format="json").status_code, 403)
            directory = self.manager.get(self.root + "room-devices/")
            room = next(row for row in directory.data["rooms"] if row["id"] == room_id)
            self.assertTrue(room["paired"])
            self.assertEqual(room["connection_status"], "unknown")
            heartbeat = self.board.post("/api/classroom-access/rooms/heartbeat/", {}, format="json")
            self.assertEqual(heartbeat.status_code, 200, heartbeat.data)
            directory = self.manager.get(self.root + "room-devices/")
            self.assertEqual(next(row for row in directory.data["rooms"] if row["id"] == room_id)["connection_status"], "online")

            readiness_url = self.root + f"classes/{self.management.pk}/teacher-pin-status/"
            before = self.manager.get(readiness_url)
            self.assertEqual(before.status_code, 200)
            self.assertEqual(before.data["assigned_count"], 2)
            self.assertTrue(all(not row["issued"] for row in before.data["teachers"]))
            pins = []
            for phone in (self.phone, self.second_phone):
                issued = phone.post(self.root + "my-classroom-pin/", {}, format="json")
                self.assertEqual(issued.status_code, 201)
                pins.append(issued.data["pin"])
            after = self.manager.get(readiness_url)
            self.assertEqual(after.status_code, 200)
            self.assertEqual(after.data["local_date"], self.day.isoformat())
            self.assertTrue(all(row["issued"] and set(row) == {"teacher_id", "issued"}
                                for row in after.data["teachers"]))
            self.assertEqual(self.phone.get(readiness_url).status_code, 403)
            self.assertIn(self.board.get(readiness_url).status_code, (401, 403))

            routine = self.manager.post(self.root + "weekly-routines/", {
                "class_id": str(self.management.pk), "room_id": room_id,
                "label": "Lifecycle morning", "weekdays": [6],
                "start_time": "07:00", "end_time": "08:00",
                "effective_from": self.day.isoformat(), "auto_prepare": True,
                "enabled": True,
                "periods": [
                    {"teacher_id": str(self.teacher.pk), "subject": "Mathematics",
                     "weekdays": [6], "start_time": "07:00", "end_time": "07:30"},
                    {"teacher_id": str(self.outsider.pk), "subject": "English",
                     "weekdays": [6], "start_time": "07:30", "end_time": "08:00"},
                ],
            }, format="json")
            self.assertEqual(routine.status_code, 201)
            ensure_weekly_day(institution=self.org, now=early)
            shift = ClassShift.objects.get(weekly_routine_id=routine.data["id"])
            challenge_url = f"/api/classroom-access/rooms/shifts/{shift.pk}/activation-challenge/"
            claim_url = f"/api/classroom-access/shifts/{shift.pk}/teaching/start/"
            memory_url = f"/api/classroom-access/shifts/{shift.pk}/teaching/memory/"
            self.assertEqual(self.board.post(challenge_url, {}, format="json").status_code, 403)
            self.assertFalse(TeachingSession.objects.filter(classroom=self.management).exists())

        with patch("django.utils.timezone.now", return_value=self.start - timedelta(minutes=10)):
            qr = self.board.post(challenge_url, {}, format="json")
            self.assertEqual(qr.status_code, 201)
            body = {"challenge": qr.data["challenge"], "confirm": True}
            self.assertIn(self.board.post("/api/classroom-access/activation/approve/",
                body, format="json").status_code, (401, 403))
            with self.captureOnCommitCallbacks(execute=True):
                approval = self.phone.post("/api/classroom-access/activation/approve/",
                    body, format="json")
            self.assertEqual(approval.status_code, 200)
            self.assertFalse(approval.data["teaching_unlocked"])
            self.assertFalse(TeachingSession.objects.filter(classroom=self.management).exists())

        with patch("django.utils.timezone.now", return_value=self.start + timedelta(minutes=5)):
            claimed = self.board.post(claim_url,
                {"teacher_id": str(self.teacher.pk), "pin": pins[0]}, format="json")
            self.assertEqual(claimed.status_code, 200)
            self.assertEqual(shift.periods.get(position=1).status, TeachingPeriod.Status.ACTIVE)
            restored = self.board.get(memory_url)
            self.assertEqual(restored.status_code, 200, restored.data)
            self.assertEqual(restored.data["shift_id"], str(shift.pk))
            self.assertEqual(restored.data["teacher_id"], str(self.teacher.pk))
            self.assertEqual(restored.data["teaching_started_at"], ShiftTeachingState.objects.get(shift=shift).started_at)
            saved = self.board.post(memory_url,
                {"snapshot": self.snapshot(self.ink()), "expected_revision": 0,
                 "expected_session_id": restored.data["session_id"]}, format="json")
            self.assertEqual(saved.status_code, 200)
            done = self.board.post(memory_url + "finish/",
                {"snapshot": self.snapshot(self.ink()), "expected_revision": saved.data["revision"],
                 "expected_session_id": saved.data["session_id"]},
                format="json")
            self.assertEqual(done.status_code, 201)
            first = ClassMemory.objects.get(pk=done.data["memory_id"])
            self.assertEqual(first.committed_by_id, self.teacher.pk)
            self.assertEqual(first.classroom_id, self.management.pk)
            self.assertEqual(first.snapshot["annotations"][0]["strokes"], self.ink())
            self.assertIsNone(ShiftTeachingState.objects.get(shift=shift).current_teacher_id)
            self.assertEqual(self.board.get(memory_url).status_code, 403)

        with patch("django.utils.timezone.now", return_value=self.start + timedelta(minutes=35)):
            claimed = self.board.post(claim_url,
                {"teacher_id": str(self.outsider.pk), "pin": pins[1]}, format="json")
            self.assertEqual(claimed.status_code, 200)
            self.assertEqual(shift.periods.get(position=2).status, TeachingPeriod.Status.ACTIVE)
            fresh = self.board.get(memory_url)
            self.assertEqual(fresh.status_code, 200)
            self.assertEqual(fresh.data["revision"], 0)
            self.assertEqual(fresh.data["boards"][0]["strokes"], [])
            self.assertEqual(fresh.data["shift_id"], str(shift.pk))
            self.assertEqual(fresh.data["teacher_id"], str(self.outsider.pk))
            self.assertEqual(fresh.data["teaching_started_at"], ShiftTeachingState.objects.get(shift=shift).started_at)
            self.assertNotEqual(fresh.data["teaching_started_at"], restored.data["teaching_started_at"])
            # Both teaching turns began at revision zero. A delayed request
            # carrying the previous teacher's lesson must not affect this turn.
            self.assertNotEqual(restored.data["session_id"], fresh.data["session_id"])
            for path in (memory_url, memory_url + "finish/"):
                stale = self.board.post(path, {
                    "snapshot": self.snapshot(self.ink()),
                    "expected_revision": restored.data["revision"],
                    "expected_session_id": restored.data["session_id"],
                }, format="json")
                self.assertEqual(stale.status_code, 409, stale.data)
                self.assertEqual(stale.data["code"], "stale_board_memory_session")
                self.assertEqual(self.board.get(memory_url).data, fresh.data)
                self.assertEqual(shift.periods.get(position=2).status, TeachingPeriod.Status.ACTIVE)
                self.assertEqual(ShiftTeachingState.objects.get(shift=shift).current_teacher_id, self.outsider.pk)
                self.assertEqual(ClassMemory.objects.filter(classroom=self.management).count(), 1)
            done = self.board.post(memory_url + "finish/",
                {"snapshot": self.snapshot([]), "expected_revision": 0,
                 "expected_session_id": fresh.data["session_id"]}, format="json")
            self.assertEqual(done.status_code, 201)
            second = ClassMemory.objects.get(pk=done.data["memory_id"])
            self.assertEqual(second.committed_by_id, self.outsider.pk)
            self.assertNotEqual(first.pk, second.pk)
            first.refresh_from_db()
            self.assertEqual(first.snapshot["annotations"][0]["strokes"], self.ink())
            self.assertEqual(shift.periods.get(position=2).status, TeachingPeriod.Status.COMPLETED)
            self.assertEqual(ClassMemory.objects.filter(classroom=self.management).count(), 2)

            # Both lesson readers and compact histories use the same saved
            # records. No co-teacher access to another teacher's replay.
            list_url = f"/api/classes/{self.management.pk}/memories/"
            first_url = f"/api/memories/{first.pk}/"
            second_url = f"/api/memories/{second.pk}/"
            for client, own, other in ((self.phone, first, second), (self.second_phone, second, first)):
                history = client.get(list_url, {"view": "summary"})
                self.assertEqual(history.status_code, 200, history.data)
                self.assertEqual([row["id"] for row in history.data["results"]], [str(own.pk)])
                self.assertEqual(client.get(f"/api/memories/{own.pk}/").status_code, 200)
                self.assertEqual(client.get(f"/api/memories/{other.pk}/").status_code, 404)
            history = self.student.get(list_url, {"view": "student-index"})
            self.assertEqual(history.status_code, 200, history.data)
            self.assertEqual({row["id"] for row in history.data["results"]}, {str(first.pk), str(second.pk)})
            for row in history.data["results"]:
                self.assertNotIn("snapshot", row)
                self.assertGreater(row["moment_count"], 0)
                detail = self.student.get(f"/api/memories/{row['id']}/")
                self.assertEqual(detail.status_code, 200, detail.data)
                self.assertEqual(row["moment_count"], len(detail.data["snapshot"]["trace"]))
            latest = self.student.get(list_url, {"view": "student-index", "scope": "latest", "resume": str(first.pk)})
            self.assertEqual(latest.status_code, 200, latest.data)
            self.assertEqual([row["id"] for row in latest.data["results"]], [str(second.pk), str(first.pk)])
            replay = self.student.get(first_url)
            self.assertEqual(replay.data["snapshot"]["annotations"][0]["strokes"], self.ink())
            self.assertIn(self.board.get(second_url).status_code, (401, 403))

            # Revocation after completion must not remove either committed lesson.
            revoked = self.manager.post(self.root + f"room-devices/{room_id}/revoke/", {}, format="json")
            self.assertEqual(revoked.status_code, 200, revoked.data)
            self.assertEqual(self.board.post("/api/classroom-access/rooms/heartbeat/", {}, format="json").status_code, 403)
            self.assertEqual(self.student.get(first_url).status_code, 200)
            self.assertEqual(ClassMemory.objects.filter(classroom=self.management).count(), 2)
