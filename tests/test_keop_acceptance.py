"""Pure source acceptance contract checks; no subprocess or Django."""
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from scripts.keop_acceptance import (
    LOCAL_WRAPPER, RETIRED_RUNTIME_FILES, RETIRED_RUNTIME_REFERENCES,
    permitted_changes, experiments_retired,
)


class KeopAcceptanceTests(unittest.TestCase):
    def test_only_explicit_local_wrapper_exception(self):
        self.assertTrue(permitted_changes(set()))
        self.assertFalse(permitted_changes({LOCAL_WRAPPER}))
        self.assertTrue(permitted_changes({LOCAL_WRAPPER}, True))
        self.assertFalse(permitted_changes({LOCAL_WRAPPER, "src/App.jsx"}, True))

    def fixture(self, root):
        for path in RETIRED_RUNTIME_REFERENCES:
            target = root / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text("# retained code", encoding="utf-8")

    def test_known_runtime_reference_reintroduction_fails(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            self.fixture(root)
            self.assertTrue(experiments_retired(root))
            for path, tokens in RETIRED_RUNTIME_REFERENCES.items():
                target = root / path
                target.write_text(tokens[0], encoding="utf-8")
                self.assertFalse(experiments_retired(root))
                target.write_text("# retained code", encoding="utf-8")

    def test_retired_file_reintroduction_fails(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            self.fixture(root)
            for path in RETIRED_RUNTIME_FILES:
                target = root / path
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text("# retired code", encoding="utf-8")
                self.assertFalse(experiments_retired(root))
                target.unlink()
            self.assertTrue(experiments_retired(root))
