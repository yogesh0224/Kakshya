"""No-Django, no-database tests for the classroom local doctor."""
import importlib.util
import pathlib
import unittest


SCRIPT = pathlib.Path(__file__).resolve().parents[1] / "scripts" / "classroom_local_doctor.py"
spec = importlib.util.spec_from_file_location("classroom_local_doctor", SCRIPT)
doctor = importlib.util.module_from_spec(spec)
spec.loader.exec_module(doctor)


class ClassroomLocalDoctorTests(unittest.TestCase):
    def test_flags_off_explains_both_controls(self):
        messages = doctor.readiness(False, False, True)
        self.assertIn("KAKSHYA_CLASSROOM_ACCESS_ENABLED=1", messages[0])
        self.assertIn("KAKSHYA_CLASSROOM_LOBBY_ENABLED=1", messages[1])

    def test_missing_route_is_not_silently_assumed_to_be_disabled(self):
        messages = doctor.readiness(True, True, False)
        self.assertEqual(len(messages), 1)
        self.assertIn("route is missing", messages[0])

    def test_absent_tables_are_reported_without_migration(self):
        messages = doctor.readiness(True, True, True, ["classroom_access_classshift"])
        self.assertEqual(len(messages), 1)
        self.assertIn("disposable database", messages[0])

    def test_ready_configuration_has_no_problem_messages(self):
        self.assertEqual(doctor.readiness(True, True, True, []), [])


if __name__ == "__main__":
    unittest.main()
