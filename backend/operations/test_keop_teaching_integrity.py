"""Mock-only teaching recovery diagnostic checks."""
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import patch

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase

from .management.commands.keop_teaching_integrity import classify_binding


class TeachingIntegrityTests(SimpleTestCase):
    def setUp(self):
        self.started = datetime(2026, 11, 29, tzinfo=timezone.utc)
        self.session = SimpleNamespace(classroom_id="class", started_by_id="teacher")
        self.turn = {"shift_id": "shift", "teacher_id": "teacher",
                     "room_session_id": "room", "lobby_session_id": None,
                     "started_at": self.started.isoformat()}
        self.state = SimpleNamespace(
            shift_id="shift", shift=SimpleNamespace(classroom_id="class"),
            room_session_id="room", lobby_session_id=None,
            current_teacher_id="teacher", started_at=self.started,
        )

    def test_matching_and_released_claim_are_not_corruption(self):
        self.assertEqual(classify_binding(self.session, self.turn, self.state), "matching_claim")
        self.state.current_teacher_id = None
        self.state.started_at = None
        self.assertEqual(classify_binding(self.session, self.turn, self.state), "released_claim")

    def test_invalid_turn_and_missing_state(self):
        self.assertEqual(classify_binding(self.session, None, self.state), "invalid_turn")
        self.assertEqual(classify_binding(self.session, self.turn, None), "missing_shift_state")

    def test_mismatched_classroom_binding_teacher_and_time(self):
        for field, value in (("room_session_id", "other"), ("current_teacher_id", "other"),
                             ("started_at", None), ("current_teacher_id", None)):
            original = getattr(self.state, field)
            setattr(self.state, field, value)
            self.assertEqual(classify_binding(self.session, self.turn, self.state), "binding_mismatch")
            setattr(self.state, field, original)
        self.state.shift.classroom_id = "other"
        self.assertEqual(classify_binding(self.session, self.turn, self.state), "binding_mismatch")

    def test_confirmation_and_sample_bound_before_inspection(self):
        with patch("operations.management.commands.keop_teaching_integrity.inspect_teaching_integrity") as inspect:
            with self.assertRaises(CommandError):
                call_command("keop_teaching_integrity")
            with self.assertRaises(CommandError):
                call_command("keop_teaching_integrity", confirmed_local_postgres=True, max_active_turns=501)
            inspect.assert_not_called()
