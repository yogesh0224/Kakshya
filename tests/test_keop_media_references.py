import hashlib
import json
import os
import unittest
from unittest.mock import patch

from scripts.keop_media_references import reference_report, collect_local


class MediaReferenceTests(unittest.TestCase):
    def setUp(self):
        self.hash = hashlib.sha256(b"original").hexdigest()
        self.files = {
            "resource-assets/teacher/original.pptx": (8, self.hash),
            "private/pptx-rendered/slide.pdf": (4, "b" * 64),
            "old-uploads/legacy.pdf": (7, "c" * 64),
            "other/orphan.pdf": (4, "d" * 64),
        }
        self.asset = ("resource-assets/teacher/original.pptx",
                      "private/pptx-rendered/slide.pdf", 8, self.hash)

    def test_original_derivative_and_legacy_and_orphan(self):
        result = reference_report([self.asset], ["old-uploads/legacy.pdf"], self.files)
        self.assertEqual(result["status"], "PASS_REFERENCE_INTEGRITY_ONLY")
        self.assertEqual(result["release_status"], "HOLD")
        self.assertEqual(result["unreferenced_files_preserved"], 1)
        self.assertNotIn("teacher", json.dumps(result))

    def test_missing_original_derivative_and_legacy(self):
        result = reference_report([self.asset], ["old-uploads/legacy.pdf"], {})
        self.assertEqual(result["status"], "HOLD")
        self.assertEqual(result["missing"], 3)

    def test_size_and_derivative_provenance(self):
        original, derivative, _, _ = self.asset
        for source_digest, counter in (("", "derivative_source_unverified"),
                                       ("a" * 64, "derivative_source_mismatch")):
            result = reference_report([(original, derivative, 123, source_digest)], [], self.files)
            self.assertEqual(result["status"], "HOLD")
            self.assertEqual(result["size_mismatch"], 1)
            self.assertEqual(result[counter], 1)

    def test_invalid_reference_and_orphan_derivative_digest(self):
        result = reference_report([("../escape", "", 4, self.hash), ("", "", 3, "")],
                                  ["../secret", "./old-uploads/legacy.pdf"], self.files)
        self.assertEqual(result["status"], "HOLD")
        self.assertEqual(result["invalid"], 5)
        missing_legacy = reference_report([self.asset], [""], self.files)
        self.assertEqual(missing_legacy["status"], "HOLD")
        self.assertEqual(missing_legacy["invalid"], 1)

    def test_empty_reference_set_and_invalid_metadata_hold(self):
        self.assertEqual(reference_report([], [], self.files)["status"], "HOLD")
        original, derivative, _, digest = self.asset
        self.assertEqual(reference_report([(original, derivative, None, digest)], [], self.files)["status"], "HOLD")

    def test_refuse_remote_before_loading_django(self):
        with patch.dict(os.environ, {"DJANGO_DEBUG": "1", "KAKSHYA_DATABASE_BACKEND": "postgresql",
                                     "POSTGRES_HOST": "remote.example.test", "POSTGRES_DB": "kakshya"},
                        clear=True):
            with self.assertRaises(ValueError):
                collect_local()
