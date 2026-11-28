import sys
import unittest
from pathlib import Path

# Match the standalone CLI's sibling import without changing application code.
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from keop_references import candidate_paths, parse_matches, reference_group


class ReferenceTests(unittest.TestCase):
    def test_classifies_and_deduplicates_matches(self):
        sha = "a" * 40
        candidate = "src/components/GlobalSearchDialog.jsx"
        paths = [candidate, "src/App.jsx", "src/App.jsx", "tests/a.test.mjs",
                 "docs/notes.md", "preserved-files/old.js", "scripts/a.py",
                 "backend/app/test_search.py", "src/a b.js"]
        raw = b"".join((sha + ":" + p).encode() + b"\0" for p in paths)
        groups = parse_matches(raw, sha, candidate)
        self.assertEqual(groups["application_candidates"], ["src/App.jsx", "src/a b.js"])
        self.assertEqual(groups["tests"], ["backend/app/test_search.py", "tests/a.test.mjs"])
        self.assertEqual(groups["documentation"], ["docs/notes.md"])
        self.assertEqual(groups["historical_copies"], ["preserved-files/old.js"])
        self.assertEqual(groups["other_tracked"], ["scripts/a.py"])

    def test_no_matches_and_unexpected_prefix(self):
        self.assertTrue(all(not value for value in parse_matches(b"", "a", "x").values()))
        with self.assertRaises(ValueError):
            parse_matches(b"wrong:src/App.jsx\0", "a", "x")

    def test_candidate_selection(self):
        paths = ["src/lib/localAuth.js", "src/lib/localization.js",
                 "src/components/GlobalSearchDialog.jsx", "src/lib/other.js",
                 "src/pages/RetiredAssignmentsPage.jsx"]
        self.assertEqual(candidate_paths([{"path": p} for p in paths]),
                         sorted(p for p in paths if not p.endswith("other.js")))
        self.assertEqual(reference_group("README.md"), "documentation")


if __name__ == "__main__":
    unittest.main()
