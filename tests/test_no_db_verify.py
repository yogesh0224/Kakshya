"""Pure stdlib regression tests for the read-only verifier (no Django/database)."""
import unittest

from scripts.no_db_verify import validate_content


class NoDatabaseVerifierTests(unittest.TestCase):
    def test_valid_sources(self):
        self.assertEqual(validate_content("x.py", "answer = 42\n"), [])
        self.assertEqual(validate_content("x.json", '{"ok": true}'), [])
        self.assertEqual(validate_content("x.yml", "name: Backend CI\n"), [])

    def test_unresolved_merge_marker_in_workflow(self):
        self.assertIn(
            "unresolved Git merge-conflict marker",
            validate_content("backend-ci.yml", "name: CI\n<<<<<<< HEAD\na\n=======\nb\n>>>>>>> main\n"),
        )

    def test_invalid_python(self):
        self.assertTrue(any("Python syntax error" in x for x in validate_content("test.py", "def broken(:\n")))

    def test_invalid_json(self):
        self.assertTrue(any("JSON syntax error" in x for x in validate_content("config.json", "{bad}")))

    def test_unrelated_equals_in_js_is_not_a_conflict(self):
        self.assertEqual(validate_content("source.js", "const compare = a === b\n"), [])


if __name__ == "__main__":
    unittest.main()
