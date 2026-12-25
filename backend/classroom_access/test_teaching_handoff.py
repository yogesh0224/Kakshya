"""Teacher-specific PIN and one-use class/room teaching handoff tests.

Only run through Django's isolated test-database mechanism, never a live DB.
"""
from datetime import timedelta
from unittest.mock import patch

from authenticate.models import TeachingEntitlement, User
from classrooms.models import ClassMembership
from operations.models import InstitutionMembership

from .models import ShiftTeacherPinUse, ShiftTeachingState, RoomDeviceSession
from .test_room_pairing import RoomBoardPairingTests


class TeacherPinHandoffTests(RoomBoardPairingTests):
    """Reuse room pairing fixture; inherited QR/room regression cases also run."""

    def _open(self, klass=None, shift=None):
        klass = klass or self.management
        shift = shift or self.shift
        entry = self.create_room([self.management, self.science])
        self.pair(entry["pairing_code"])
        self.launch(shift=shift, room_id=entry["room"]["id"])
        with patch("classroom_access.room_services.timezone.now", return_value=self.now), patch(
            "classroom_access.lobby_services.timezone.now", return_value=self.now,
        ):
            qr = self.board.post(
                f"/api/classroom-access/rooms/shifts/{shift.pk}/activation-challenge/",
                {}, format="json",
            )
            self.assertEqual(qr.status_code, 201, qr.data)
            approved = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": qr.data["challenge"], "confirm": True}, format="json",
            )
        self.assertEqual(approved.status_code, 200, approved.data)
        self.assertTrue(ShiftTeachingState.objects.filter(shift=shift).exists())
        return entry

    def _issue(self, teacher=None):
        teacher = teacher or self.teacher
        res = self.manager.post(
            f"/api/institutions/{self.org.pk}/classroom-pins/{teacher.pk}/",
            {"local_date": self.shift.local_date.isoformat()}, format="json",
        )
        self.assertEqual(res.status_code, 201, res.data)
        return res.data["pin"]

    def _claim(self, shift, teacher, code):
        with patch("classroom_access.teaching_services.timezone.now", return_value=self.now):
            return self.board.post(
                f"/api/classroom-access/shifts/{shift.pk}/teaching/start/",
                {"teacher_id": str(teacher.pk), "pin": code}, format="json",
            )

    def _end(self, shift):
        # The previous bare end endpoint is intentionally blocked: every
        # board handoff must commit a native ClassMemory first.
        with patch("classroom_access.board_materials.timezone.now", return_value=self.now):
            root = f"/api/classroom-access/shifts/{shift.pk}/teaching/memory/"
            restored = self.board.get(root)
            self.assertEqual(restored.status_code, 200, restored.data)
            return self.board.post(
                root + "finish/",
                {
                    "expected_revision": restored.data["revision"],
                    "expected_session_id": restored.data["session_id"],
                    "snapshot": {
                        "boards": [{
                            "id": "board-1", "name": "Whiteboard 1",
                            "backgroundStyle": "grid", "strokes": [],
                        }],
                        "pages": [],
                        "visits": [{"kind": "whiteboard", "id": "board-1"}],
                        "stage": {"mode": "whiteboard", "id": "board-1", "page": 1},
                    },
                }, format="json",
            )

    def test_board_does_not_reveal_login_identity_or_personal_profile(self):
        self.teacher.phone = "private-board-phone"
        self.teacher.institution = "private-board-employer"
        self.teacher.display_name = ""
        self.teacher.save(update_fields=["phone", "institution", "display_name"])
        # Pairing must remove even a real personal session already present on
        # a shared device, not merely hide the account interface.
        self.board.force_login(self.teacher)
        self.assertEqual(self.board.get("/api/auth/me/").status_code, 200)
        self._open()
        with patch("classroom_access.room_services.timezone.now", return_value=self.now):
            lobby = self.board.get("/api/classroom-access/rooms/lobby/")
        self.assertEqual(lobby.status_code, 200)
        roster = next(s for s in lobby.data["shifts"] if s["id"] == str(self.shift.pk))["teachers"]
        self.assertEqual(roster[0]["id"], str(self.teacher.pk))
        self.assertNotIn(self.teacher.username, roster[0]["name"])
        self.assertIn("no-store", lobby["Cache-Control"])
        for private in (self.teacher.username, self.teacher.email, self.teacher.phone,
                        self.teacher.institution, self.teacher.password):
            self.assertNotIn(private, lobby.content.decode())
        for path in ("/api/auth/me/", "/api/library/assets/", f"/api/institutions/{self.org.pk}/",
                     f"/api/classes/{self.management.pk}/memberships/"):
            self.assertIn(self.board.get(path).status_code, (401, 403))
        code = self._issue()
        started = self._claim(self.shift, self.teacher, code)
        self.assertEqual(started.status_code, 200)
        self.assertNotIn(self.teacher.username, started.content.decode())
        with patch("classroom_access.room_services.timezone.now", return_value=self.now):
            active_lobby = self.board.get("/api/classroom-access/rooms/lobby/")
        self.assertEqual(active_lobby.status_code, 200)
        self.assertNotIn(self.teacher.username, active_lobby.content.decode())
        self.assertNotIn(f'"{code}"', active_lobby.content.decode())
        self.assertIn(self.board.get("/api/auth/me/").status_code, (401,403))
        self.assertIn(self.board.get("/api/library/assets/").status_code, (401,403))

    def test_expired_previous_shift_claim_does_not_block_a_new_room_turn(self):
        entry = self._open()
        room_session = RoomDeviceSession.objects.get(
            room_id=entry["room"]["id"], revoked_at__isnull=True,
        )
        self.science_shift.status = self.science_shift.Status.ACTIVE
        self.science_shift.opens_at -= timedelta(days=1)
        self.science_shift.closes_at -= timedelta(days=1)
        self.science_shift.local_date -= timedelta(days=1)
        self.science_shift.save(update_fields=[
            "status", "opens_at", "closes_at", "local_date",
        ])
        ShiftTeachingState.objects.create(
            shift=self.science_shift, room_session=room_session,
            current_teacher=self.teacher, started_at=self.now - timedelta(days=1),
        )
        pin = self._issue()
        claim = self._claim(self.shift, self.teacher, pin)
        self.assertEqual(claim.status_code, 200, claim.data)
        self.assertTrue(claim.data["started"])

    def test_authenticated_teacher_gets_own_pin_only_once_or_explicitly_rotates(self):
        from classroom_access.models import TeacherDailyPin
        url = f"/api/institutions/{self.org.pk}/my-classroom-pin/"
        with patch("classroom_access.teaching_services.nepal_day", return_value=self.shift.local_date):
            issued = self.phone.post(url, {}, format="json")
            self.assertEqual(issued.status_code, 201, issued.data)
            first = issued.data["pin"]
            self.assertEqual(len(first), 4)
            status = self.phone.get(url)
            self.assertEqual(status.status_code, 200)
            self.assertTrue(status.data["issued"])
            self.assertNotIn(first, str(status.data))
            self.assertNotIn("pin_verifier", str(status.data))
            repeated = self.phone.post(url, {}, format="json")
            self.assertEqual(repeated.status_code, 409)
            rotated = self.phone.post(url, {"rotate": True}, format="json")
            self.assertEqual(rotated.status_code, 201, rotated.data)
            self.assertNotEqual(first, rotated.data["pin"])
        self.assertEqual(TeacherDailyPin.objects.filter(
            institution=self.org, teacher=self.teacher,
            local_date=self.shift.local_date,
        ).count(), 1)

    def test_unassigned_person_cannot_issue_own_code_and_shared_code_cannot_claim(self):
        url = f"/api/institutions/{self.org.pk}/my-classroom-pin/"
        with patch("classroom_access.teaching_services.nepal_day", return_value=self.shift.local_date):
            guest = type(self.phone)()
            guest.force_authenticate(user=self.outsider)
            denied = guest.post(url, {}, format="json")
            self.assertEqual(denied.status_code, 403)
        self._open()
        with patch("classroom_access.teaching_services.timezone.now", return_value=self.now):
            shared = self.manager.post(
                f"/api/institutions/{self.org.pk}/classroom-shared-pin/",
                {}, format="json",
            )
            self.assertEqual(shared.status_code, 201, shared.data)
        attempted = self._claim(self.shift, self.teacher, shared.data["pin"])
        self.assertEqual(attempted.status_code, 403)
        self.assertFalse(ShiftTeacherPinUse.objects.exists())

    def test_only_coordinator_sees_per_teacher_pin_readiness_not_codes(self):
        from classroom_access.teaching_services import nepal_day
        url = (
            f"/api/institutions/{self.org.pk}/classes/"
            f"{self.management.pk}/teacher-pin-status/"
        )
        with patch("classroom_access.teaching_services.nepal_day", return_value=self.shift.local_date):
            before = self.manager.get(url)
            self.assertEqual(before.status_code, 200, before.data)
            self.assertEqual(before.data["teachers"][0]["issued"], False)
            code = self._issue()
            after = self.manager.get(url)
            self.assertEqual(after.status_code, 200, after.data)
            self.assertTrue(after.data["teachers"][0]["issued"])
            self.assertNotIn(code, str(after.data))
            self.assertNotIn("verifier", str(after.data))
            denied = self.phone.get(url)
            self.assertEqual(denied.status_code, 403)

    def test_optional_subjects_are_only_from_explicit_teacher_periods(self):
        from datetime import timedelta
        from .models import TeachingPeriod

        self.management.subject = "Software Engineering"
        self.management.save(update_fields=["subject"])
        self._open()
        self._issue()
        with patch("classroom_access.room_services.timezone.now", return_value=self.now):
            before = self.board.get("/api/classroom-access/rooms/lobby/")
        self.assertEqual(before.status_code, 200, before.data)
        management_before = next(
            item for item in before.data["shifts"]
            if item["class_id"] == str(self.management.pk)
        )
        self.assertEqual(management_before["class_subject"], "Software Engineering")
        self.assertEqual(management_before["teachers"][0]["subjects"], [])

        TeachingPeriod.objects.create(
            shift=self.shift, teacher=self.teacher, position=1,
            subject="Chemistry",
            scheduled_start_at=self.shift.opens_at,
            scheduled_end_at=self.shift.opens_at + timedelta(minutes=30),
            effective_start_at=self.shift.opens_at,
            effective_end_at=self.shift.opens_at + timedelta(minutes=30),
        )
        with patch("classroom_access.room_services.timezone.now", return_value=self.now):
            after = self.board.get("/api/classroom-access/rooms/lobby/")
        self.assertEqual(after.status_code, 200, after.data)
        management_after = next(
            item for item in after.data["shifts"]
            if item["class_id"] == str(self.management.pk)
        )
        self.assertEqual(management_after["teachers"][0]["subjects"], ["Chemistry"])

    def test_teacher_roster_after_qr_and_pin_not_leaked_from_status(self):
        self._open()
        code = self._issue()
        with patch("classroom_access.room_services.timezone.now", return_value=self.now):
            lobby = self.board.get("/api/classroom-access/rooms/lobby/")
        self.assertEqual(lobby.status_code, 200, lobby.data)
        shift = lobby.data["shifts"][0]
        self.assertTrue(shift["teaching_ready"])
        self.assertTrue(shift["pin_issued"])
        self.assertEqual(len(shift["teachers"]), 1)
        self.assertEqual(shift["teachers"][0]["id"], str(self.teacher.pk))
        self.assertNotIn(code, str(lobby.data))
        with patch("classroom_access.teaching_services.timezone.now", return_value=self.now):
            status = self.phone.get(f"/api/institutions/{self.org.pk}/my-classroom-pin/")
        self.assertTrue(status.data["issued"])
        self.assertNotIn(code, str(status.data))
        self.assertNotIn("verifier", str(status.data))

    def test_one_private_code_per_teacher_class_room_and_reuse_in_another_class(self):
        self._open()
        code = self._issue()
        other = User.objects.create_user(
            username="second-room-teacher", email="second-room-teacher@example.test", password="Test-Secret-95!",
        )
        TeachingEntitlement.objects.create(user=other, enabled=True)
        InstitutionMembership.objects.create(
            institution=self.org, user=other, role="teacher",
        )
        ClassMembership.objects.create(
            classroom=self.management, user=other, role="teacher",
        )
        other_code = self._issue(other)
        self.assertNotEqual(code, other_code)
        self.assertEqual(self._claim(self.shift, other, code).status_code, 403)
        first = self._claim(self.shift, self.teacher, code)
        self.assertEqual(first.status_code, 200, first.data)
        self.assertFalse(first.data["private_resources_unlocked"])
        self.assertFalse(first.data["personal_identity_verified"])
        simultaneous = self._claim(self.shift, other, other_code)
        self.assertEqual(simultaneous.status_code, 400)
        self.assertEqual(self._end(self.shift).status_code, 201)
        repeated = self._claim(self.shift, self.teacher, code)
        self.assertEqual(repeated.status_code, 200, repeated.data)
        self.assertEqual(self._end(self.shift).status_code, 201)
        second = self._claim(self.shift, other, other_code)
        self.assertEqual(second.status_code, 200, second.data)
        self.assertEqual(ShiftTeacherPinUse.objects.filter(shift=self.shift).count(), 2)
        self.assertEqual(self._end(self.shift).status_code, 201)

        # Same teacher is eligible to use the same daily PIN in another class.
        ClassMembership.objects.create(
            classroom=self.science, user=self.teacher, role="teacher",
        )
        self.launch(shift=self.science_shift)
        with patch("classroom_access.room_services.timezone.now", return_value=self.now), patch(
            "classroom_access.lobby_services.timezone.now", return_value=self.now,
        ):
            qr = self.board.post(
                f"/api/classroom-access/rooms/shifts/{self.science_shift.pk}/activation-challenge/",
                {}, format="json",
            )
            self.assertEqual(qr.status_code, 201, qr.data)
            activated = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": qr.data["challenge"], "confirm": True}, format="json",
            )
            self.assertEqual(activated.status_code, 200, activated.data)
        other_class = self._claim(self.science_shift, self.teacher, code)
        self.assertEqual(other_class.status_code, 200, other_class.data)

    def test_same_daily_pin_is_reusable_for_another_shift_in_same_room(self):
        from datetime import datetime, timezone as utc_timezone
        from .services import create_shift
        self._open()
        code = self._issue()
        self.assertEqual(self._claim(self.shift, self.teacher, code).status_code, 200)
        self.assertEqual(self._end(self.shift).status_code, 201)
        later = datetime(2026, 11, 8, 6, 0, tzinfo=utc_timezone.utc)
        next_shift = create_shift(
            coordinator=self.coordinator, classroom=self.management,
            label="Later", local_date=self.shift.local_date,
            opens_at=datetime(2026, 11, 8, 5, 30, tzinfo=utc_timezone.utc),
            closes_at=datetime(2026, 11, 8, 8, 0, tzinfo=utc_timezone.utc),
        )
        self.launch(shift=next_shift, now=later)
        with patch("classroom_access.room_services.timezone.now", return_value=later), patch(
            "classroom_access.lobby_services.timezone.now", return_value=later,
        ):
            qr = self.board.post(
                f"/api/classroom-access/rooms/shifts/{next_shift.pk}/activation-challenge/",
                {}, format="json",
            )
            self.assertEqual(qr.status_code, 201, qr.data)
            opened = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": qr.data["challenge"], "confirm": True}, format="json",
            )
        self.assertEqual(opened.status_code, 200, opened.data)
        with patch("classroom_access.teaching_services.timezone.now", return_value=later):
            reused = self.board.post(
                f"/api/classroom-access/shifts/{next_shift.pk}/teaching/start/",
                {"teacher_id": str(self.teacher.pk), "pin": code}, format="json",
            )
        self.assertEqual(reused.status_code, 200, reused.data)
        self.assertEqual(
            ShiftTeacherPinUse.objects.filter(
                classroom=self.management, teacher=self.teacher,
            ).count(), 2,
        )

    def test_same_daily_pin_reused_on_different_room_after_authorized_transfer(self):
        from rest_framework.test import APIClient
        from teaching.models import TeachingSession

        self._open()
        code = self._issue()
        first = self._claim(self.shift, self.teacher, code)
        self.assertEqual(first.status_code, 200, first.data)
        self.assertEqual(self._end(self.shift).status_code, 201)

        made = self.manager.post(
            f"/api/institutions/{self.org.pk}/room-devices/",
            {"name": "Room 202", "class_ids": [str(self.management.pk)]},
            format="json",
        )
        self.assertEqual(made.status_code, 201, made.data)
        second_board = APIClient()
        self.assertEqual(second_board.post(
            "/api/classroom-access/rooms/pair/",
            {"pairing_code": made.data["pairing_code"]},
            format="json",
        ).status_code, 200)
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            qr = second_board.post(
                f"/api/classroom-access/rooms/shifts/{self.shift.pk}/activation-challenge/",
                {}, format="json",
            )
            self.assertEqual(qr.status_code, 201, qr.data)
            self.assertTrue(qr.data["board_transfer"])
            approved = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": qr.data["challenge"], "confirm": True},
                format="json",
            )
        self.assertEqual(approved.status_code, 200, approved.data)
        with patch("classroom_access.teaching_services.timezone.now", return_value=self.now):
            reuse = second_board.post(
                f"/api/classroom-access/shifts/{self.shift.pk}/teaching/start/",
                {"teacher_id": str(self.teacher.pk), "pin": code},
                format="json",
            )
        self.assertEqual(reuse.status_code, 200, reuse.data)
        self.assertEqual(ShiftTeacherPinUse.objects.filter(
            shift=self.shift, teacher=self.teacher,
        ).count(), 2)
        self.assertEqual(TeachingSession.objects.filter(
            classroom=self.management, started_by=self.teacher,
        ).count(), 2)
        self.assertEqual(self._claim(self.shift, self.teacher, code).status_code, 403)

    def test_five_failed_pins_lock_board_persistently_and_correct_pin_cannot_bypass(self):
        self._open()
        code = self._issue()
        invalid = "0000" if code != "0000" else "1111"
        for number in range(5):
            result = self._claim(self.shift, self.teacher, invalid)
            self.assertEqual(result.status_code, 429 if number == 4 else 403)
        state = ShiftTeachingState.objects.get(shift=self.shift)
        self.assertEqual(state.failed_attempts, 5)
        self.assertIsNotNone(state.locked_until)
        self.assertEqual(self._claim(self.shift, self.teacher, code).status_code, 429)
        self.assertFalse(ShiftTeacherPinUse.objects.exists())

    def test_rotation_revocation_and_claims_survive_rotation(self):
        self._open()
        original = self._issue()
        replacement = self._issue()
        self.assertNotEqual(original, replacement)
        self.assertEqual(self._claim(self.shift, self.teacher, original).status_code, 403)
        self.assertEqual(self._claim(self.shift, self.teacher, replacement).status_code, 200)
        self.assertEqual(self._end(self.shift).status_code, 201)
        # Restart still requires the current credential.
        latest = self._issue()
        self.assertEqual(self._claim(self.shift, self.teacher, replacement).status_code, 403)
        self.assertEqual(self._claim(self.shift, self.teacher, latest).status_code, 200)
        self.assertEqual(self._end(self.shift).status_code, 201)
        revoked = self.manager.delete(
            f"/api/institutions/{self.org.pk}/classroom-pins/{self.teacher.pk}/",
            {"local_date": self.shift.local_date.isoformat()}, format="json",
        )
        self.assertEqual(revoked.status_code, 200)
        self.assertTrue(revoked.data["revoked"])

    def test_planned_shift_rejects_pin_until_coordinator_launch_and_qr_approval(self):
        entry = self.create_room()
        self.pair(entry["pairing_code"])
        code = self._issue()
        blocked = self._claim(self.shift, self.teacher, code)
        self.assertEqual(blocked.status_code, 403)
        self.assertFalse(ShiftTeacherPinUse.objects.exists())
        self.assertFalse(ShiftTeachingState.objects.exists())
        self.launch(room_id=entry["room"]["id"])
        # Launch alone is not authentication; an assigned teacher must
        # personally approve the board QR before its PIN roster opens.
        still_blocked = self._claim(self.shift, self.teacher, code)
        self.assertEqual(still_blocked.status_code, 403)
        self.assertFalse(ShiftTeachingState.objects.exists())

    def test_unassigned_teacher_and_unpaired_device_cannot_claim(self):
        self._open()
        code = self._issue()
        self.assertEqual(self._claim(self.shift, self.outsider, code).status_code, 403)
        other_board = type(self.board)()
        with patch("classroom_access.teaching_services.timezone.now", return_value=self.now):
            denied = other_board.post(
                f"/api/classroom-access/shifts/{self.shift.pk}/teaching/start/",
                {"teacher_id": str(self.teacher.pk), "pin": code}, format="json",
            )
        self.assertEqual(denied.status_code, 403)
