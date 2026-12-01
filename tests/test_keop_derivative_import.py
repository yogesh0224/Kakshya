"""Standalone import staging and lifecycle tests; no database or Django."""
import io
import unittest
from unittest.mock import Mock

from backend.classrooms.derivative_import import (
    bounded_identity, derivative_import_action, stage_import_bytes, stage_pdf_export,
    stored_identity_matches, validate_export_geometry,
)


class DerivativeImportTests(unittest.TestCase):
    def test_staged_bytes_are_detached_and_closed(self):
        original = io.BytesIO(b"%PDF-original")
        with stage_pdf_export(original) as staged:
            original.seek(0)
            original.write(b"%PDF-modified")
            self.assertEqual(staged.read(), b"%PDF-original")
            staged.seek(0)
            self.assertEqual(staged.read(), b"%PDF-original")
        self.assertTrue(staged.closed)
        self.assertFalse(original.closed)

    def test_actual_byte_limit_and_signature(self):
        with stage_pdf_export(io.BytesIO(b"%PDF-123"), limit=8) as staged:
            self.assertEqual(staged.read(), b"%PDF-123")
        for data in (b"", b"not pdf", b"%PDF-1234"):
            with self.subTest(data=data), self.assertRaises(ValueError):
                with stage_pdf_export(io.BytesIO(data), limit=8):
                    self.fail("Invalid export staged")

    def test_temporary_export_closed_on_parser_error(self):
        with self.assertRaises(RuntimeError):
            with stage_pdf_export(io.BytesIO(b"%PDF-export")) as staged:
                raise RuntimeError("parser failure")
        self.assertTrue(staged.closed)

    def test_geometry_validation_rejects_nonfinite_and_inconsistent_data(self):
        source = {"page_count": 1, "width": 960, "height": 540}
        page = {"width": 960, "height": 540, "aspect_ratio": 960 / 540}
        valid = {"page_count": 1, "pages": [page]}
        validate_export_geometry(source, valid)
        for converted in (
            {"page_count": 1, "pages": []},
            {"page_count": 2, "pages": [page, page]},
            {"page_count": True, "pages": [page]},
            {"page_count": 1, "pages": [{**page, "height": 0}]},
            {"page_count": 1, "pages": [{**page, "aspect_ratio": float("nan")}]},
            {"page_count": 1, "pages": [{**page, "width": float("inf")}]},
            {"page_count": 1, "pages": [{"width": 540, "height": 960, "aspect_ratio": 540 / 960}]},
        ):
            with self.subTest(converted=converted), self.assertRaises(ValueError):
                validate_export_geometry(source, converted)

    def test_first_publication_and_existing_reference_reuse(self):
        exists = Mock(return_value=True)
        self.assertEqual(derivative_import_action("", "", "digest", exists), "publish")
        exists.assert_not_called()
        self.assertEqual(derivative_import_action("file", "digest", "digest", exists), "reuse")
        exists.assert_called_once_with("file")

    def test_missing_mismatched_or_incomplete_registration_is_not_replaced(self):
        exists = Mock(return_value=False)
        for name, digest in (("file", "old"), ("", "digest"), ("file", "")):
            self.assertEqual(derivative_import_action(name, digest, "digest", exists), "review")
        exists.assert_not_called()
        self.assertEqual(derivative_import_action("file", "digest", "digest", exists), "review")
        exists.assert_called_once_with("file")

    def test_identity_checks_same_length_byte_mutation_and_closes_stored_stream(self):
        expected = bounded_identity(io.BytesIO(b"%PDF-good"))
        storage = Mock()
        original = io.BytesIO(b"%PDF-good")
        changed = io.BytesIO(b"%PDF-evil")
        storage.open.side_effect = [original, changed]
        self.assertTrue(stored_identity_matches(storage, "returned-key", expected))
        self.assertFalse(stored_identity_matches(storage, "returned-key", expected))
        self.assertTrue(original.closed and changed.closed)
        self.assertEqual(storage.open.call_count, 2)

    def test_readback_truncation_and_oversize_are_not_identity_matches(self):
        expected = bounded_identity(io.BytesIO(b"abcd"))
        storage = Mock()
        short = io.BytesIO(b"abc")
        long = io.BytesIO(b"abcde")
        storage.open.side_effect = [short, long]
        self.assertFalse(stored_identity_matches(storage, "key", expected))
        with self.assertRaises(ValueError):
            stored_identity_matches(storage, "key", expected)
        self.assertTrue(short.closed and long.closed)

    def test_unreadable_or_invalid_expected_identity_never_passes(self):
        storage = Mock()
        storage.open.side_effect = OSError("unavailable")
        with self.assertRaises(OSError):
            stored_identity_matches(storage, "key", bounded_identity(io.BytesIO(b"abc")))
        storage.reset_mock()
        with self.assertRaises(ValueError):
            stored_identity_matches(storage, "key", (1, "bad"))
        storage.open.assert_not_called()

    def test_source_copy_hashes_same_bytes_as_parser(self):
        source = io.BytesIO(b"pptx-data")
        expected = bounded_identity(io.BytesIO(b"pptx-data"))
        with stage_import_bytes(source, limit=9) as staged:
            source.seek(0)
            source.write(b"changed!!")
            self.assertEqual(bounded_identity(staged), expected)
            staged.seek(0)
            self.assertEqual(staged.read(), b"pptx-data")
        self.assertTrue(staged.closed)
        self.assertFalse(source.closed)

    def test_empty_nonbinary_and_overreading_streams_are_rejected(self):
        for stream in (io.BytesIO(b""), io.StringIO("text"), Mock(read=Mock(return_value=b"123"))):
            with self.assertRaises(ValueError):
                bounded_identity(stream, limit=1)
