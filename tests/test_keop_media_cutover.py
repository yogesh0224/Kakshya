import contextlib
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from scripts import keop_media_cutover as cutover


class MediaCutoverTests(unittest.TestCase):
    def setUp(self):
        # Use a disposable external-to-repository directory, even when a
        # caller sets TMPDIR to the repository itself.
        self.tmp = tempfile.TemporaryDirectory(dir=cutover.ROOT.parent)
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.source = self.root / "source"
        self.target = self.root / "destination"
        self.source.mkdir()
        for name, data in (
            ("resource-assets/teacher/document.pdf", b"%PDF-example"),
            ("private/pptx-rendered/slides.pdf", b"%PDF-rendered"),
            ("old-uploads/legacy.pptx", b"legacy"),
        ):
            path = self.source / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        (self.source / "empty-folder").mkdir()

    def perform(self, action="copy", confirm=True):
        return cutover.run(self.source, self.target, action=action, confirm_quiesced=confirm)

    def test_plan_never_creates_destination_and_reports_no_keys(self):
        result = self.perform("plan", False)
        self.assertEqual(result["status"], "PLAN_ONLY")
        self.assertEqual(result["file_count"], 3)
        self.assertFalse(self.target.exists())
        self.assertNotIn("teacher", json.dumps(result))

    def test_copy_and_verify_preserve_bytes_and_legacy_paths(self):
        before = cutover.inventory(self.source)
        result = self.perform()
        self.assertEqual(result["status"], "PASS_MEDIA_COPY_ONLY")
        self.assertEqual(result["release_status"], "HOLD")
        self.assertEqual(cutover.inventory(self.source), before)
        self.assertEqual(cutover.inventory(self.target), before)
        self.assertEqual(self.perform("verify")["status"], "PASS_MEDIA_COPY_ONLY")
        if os.name != "nt":
            self.assertEqual(self.target.stat().st_mode & 0o777, 0o700)
            self.assertEqual((self.target / "old-uploads/legacy.pptx").stat().st_mode & 0o777, 0o600)

    def test_existing_destination_never_overwritten(self):
        self.target.mkdir()
        sentinel = self.target / "keep"
        sentinel.write_bytes(b"existing")
        with self.assertRaises(ValueError):
            self.perform()
        self.assertEqual(sentinel.read_bytes(), b"existing")

    def test_no_copy_or_verify_without_quiescence_confirmation(self):
        for mode in ("copy", "verify"):
            with self.assertRaises(ValueError):
                self.perform(mode, False)
        self.assertFalse(self.target.exists())

    def test_tampering_missing_and_extra_files_detected(self):
        self.perform()
        legacy = self.target / "old-uploads/legacy.pptx"
        legacy.write_bytes(b"LEGACY")
        with self.assertRaises(ValueError):
            self.perform("verify")
        legacy.write_bytes(b"legacy")
        extra = self.target / "unexpected.pdf"
        extra.write_bytes(b"x")
        with self.assertRaises(ValueError):
            self.perform("verify")
        extra.unlink()
        legacy.unlink()
        with self.assertRaises(ValueError):
            self.perform("verify")

    def test_overlapping_and_repository_roots_refused(self):
        for destination in (self.source, self.source / "nested", self.root, cutover.ROOT / "new-media"):
            with self.subTest(destination=destination), self.assertRaises(ValueError):
                cutover.run(self.source, destination)

    def test_symbolic_link_and_hard_link_refused(self):
        original = self.source / "old-uploads/legacy.pptx"
        link = self.source / "link"
        try:
            link.symlink_to(original)
        except (OSError, NotImplementedError):
            self.skipTest("Symlink unavailable")
        with self.assertRaises(ValueError):
            self.perform()
        self.assertFalse(self.target.exists())
        link.unlink()
        try:
            os.link(original, link)
        except OSError:
            self.skipTest("Hard link unavailable")
        with self.assertRaises(ValueError):
            self.perform()

    def test_source_mutation_during_copy_is_hold(self):
        original_copy = cutover.copy_new
        def mutate(source, target, snapshot):
            original_copy(source, target, snapshot)
            (source / "old-uploads/legacy.pptx").write_bytes(b"altered")
        with patch.object(cutover, "copy_new", side_effect=mutate), self.assertRaises(ValueError):
            self.perform()
        self.assertEqual((self.target / "old-uploads/legacy.pptx").read_bytes(), b"legacy")

    @unittest.skipIf(os.name == "nt", "Case-sensitive filesystem required")
    def test_case_alias_and_unsafe_windows_names_refused(self):
        name = self.source / "OLD-UPLOADS"
        name.mkdir()
        try:
            with self.assertRaises(ValueError):
                self.perform()
        finally:
            name.rmdir()
        (self.source / "CON.pdf").write_bytes(b"x")
        with self.assertRaises(ValueError):
            self.perform()

    def test_empty_and_budget_exhaustion_hold_without_copy(self):
        (self.source / "empty.pdf").touch()
        with self.assertRaises(ValueError):
            self.perform()
        (self.source / "empty.pdf").unlink()
        with patch.object(cutover, "MAX_MEMBERS", 1), self.assertRaises(ValueError):
            self.perform()
        with patch.object(cutover, "MAX_EXPANDED_BYTES", 2), self.assertRaises(ValueError):
            self.perform()
        self.assertFalse(self.target.exists())

    def test_cli_sanitizes_failure(self):
        buf = io.StringIO()
        with contextlib.redirect_stderr(buf):
            code = cutover.main(["--source", str(self.source), "--destination", str(self.target), "--copy"])
        self.assertEqual(code, 2)
        self.assertEqual(json.loads(buf.getvalue())["status"], "HOLD")
        self.assertNotIn(str(self.source), buf.getvalue())
