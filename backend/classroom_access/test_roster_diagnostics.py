"""Class assignment versus board teaching eligibility regression tests."""
from unittest.mock import patch

from django.test import TestCase, override_settings

from authenticate.models import TeachingEntitlement, User
from classrooms.models import ClassMembership
from operations.models import InstitutionMembership

from .test_room_pairing import RoomBoardPairingTests
from .test_teaching_handoff import TeacherPinHandoffTests


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
)
class RosterExplanationTests(TestCase):
    setUp = RoomBoardPairingTests.setUp
    create_room = RoomBoardPairingTests.create_room
    pair = RoomBoardPairingTests.pair
    launch = RoomBoardPairingTests.launch
    _open = TeacherPinHandoffTests._open
    _issue = TeacherPinHandoffTests._issue
    _claim = TeacherPinHandoffTests._claim
    _end = TeacherPinHandoffTests._end

    def test_three_assigned_only_one_authorized_after_memory_handoff(self):
        first = User.objects.create_user(
            username="missing-entitlement",
            email="missing-entitlement@example.test",
        )
        InstitutionMembership.objects.create(
            institution=self.org, user=first, role="teacher",
        )
        ClassMembership.objects.create(
            classroom=self.management, user=first, role="teacher",
        )
        second = User.objects.create_user(
            username="missing-institution-role",
            email="missing-institution-role@example.test",
        )
        TeachingEntitlement.objects.create(user=second, enabled=True)
        ClassMembership.objects.create(
            classroom=self.management, user=second, role="teacher",
        )
        url = (
            f"/api/institutions/{self.org.pk}/classes/"
            f"{self.management.pk}/teacher-pin-status/"
        )
        with patch("classroom_access.teaching_services.nepal_day",
                   return_value=self.shift.local_date):
            readiness = self.manager.get(url)
        self.assertEqual(readiness.status_code, 200, readiness.data)
        self.assertEqual(readiness.data["assigned_count"], 3)
        self.assertEqual(len(readiness.data["teachers"]), 1)
        self.assertEqual(len(readiness.data["ineligible"]), 2)
        reasons = {row["teacher_id"]: row["reason"]
                   for row in readiness.data["ineligible"]}
        self.assertIn("Teaching access", reasons[str(first.pk)])
        self.assertIn("Institution teaching membership",
                      reasons[str(second.pk)])

        self._open()
        code = self._issue()
        self.assertEqual(self._claim(self.shift, self.teacher, code).status_code, 200)
        self.assertEqual(self._end(self.shift).status_code, 201)
        with patch("classroom_access.room_services.timezone.now",
                   return_value=self.now):
            result = self.board.get("/api/classroom-access/rooms/lobby/")
        self.assertEqual(result.status_code, 200, result.data)
        shift = next(item for item in result.data["shifts"]
                     if item["id"] == str(self.shift.pk))
        self.assertEqual(shift["assigned_teacher_count"], 3)
        self.assertEqual(shift["unavailable_teacher_count"], 2)
        self.assertEqual(len(shift["teachers"]), 1)
        self.assertTrue(shift["teachers"][0]["used_today"])
        self.assertNotIn("missing-entitlement", str(result.data))
        self.assertNotIn("missing-institution-role", str(result.data))
