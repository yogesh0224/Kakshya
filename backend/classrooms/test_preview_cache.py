"""Database-free checks of bounded, content-verified preview memoization."""
import io
from types import SimpleNamespace
from unittest.mock import Mock, patch

from django.test import SimpleTestCase, override_settings
from pypdf import PdfWriter

from .models import Resource
from . import preview_cache, previews


@override_settings(KAKSHYA_ORIGINAL_PREVIEW_MEMO_ENABLED=True)
class PreviewMemoTests(SimpleTestCase):
    def setUp(self):
        self.memo = preview_cache.PreviewMemo()
        patcher = patch.object(preview_cache, "_memo", self.memo)
        patcher.start()
        self.addCleanup(patcher.stop)

    def resource(self, data, kind=Resource.Kind.PDF):
        stored = Mock()
        stored.open.side_effect = lambda mode: io.BytesIO(data)
        asset = SimpleNamespace(file=stored, size_bytes=len(data), rendered_pdf=None,
                                rendered_pdf_source_sha256="")
        return SimpleNamespace(pk="resource-a", id="resource-a", asset_id="asset-a",
                               asset=asset, kind=kind, Kind=Resource.Kind, name="Original")

    def pdf(self, pages):
        buffer = io.BytesIO()
        writer = PdfWriter()
        for _ in range(pages):
            writer.add_blank_page(width=600, height=800)
        writer.write(buffer)
        return buffer.getvalue()

    def test_real_pdf_hits_and_uses_current_name(self):
        resource = self.resource(self.pdf(2))
        with patch.object(previews, "pdf_manifest", wraps=previews.pdf_manifest) as parser:
            first = previews.resource_preview_manifest(resource)
            first["pages"][0]["width"] = -1
            resource.name = "Renamed"
            second = previews.resource_preview_manifest(resource)
            self.assertEqual(parser.call_count, 1)
        self.assertEqual(resource.asset.file.open.call_count, 2)
        self.assertEqual(second["page_count"], 2)
        self.assertEqual(second["pages"][0]["width"], 600)
        self.assertEqual(second["name"], "Renamed")

    def test_changed_bytes_and_scope_do_not_reuse_cached_manifest(self):
        resource = self.resource(b"first", Resource.Kind.PPTX)
        def parser(handle):
            return {"kind": "pptx", "text": handle.read().decode()}
        parse = Mock(side_effect=parser)
        for data in (b"first", b"other", b"other"):
            preview_cache.original_preview(resource, io.BytesIO(data), parse)
        self.assertEqual(parse.call_count, 2)
        resource.pk = "resource-b"
        self.assertEqual(preview_cache.original_preview(resource, io.BytesIO(b"other"), parse)["text"], "other")
        self.assertEqual(parse.call_count, 3)
        resource.asset_id = "asset-b"
        preview_cache.original_preview(resource, io.BytesIO(b"other"), parse)
        self.assertEqual(parse.call_count, 4)

    def test_safety_limit_change_and_missing_file_cannot_hit(self):
        resource = self.resource(self.pdf(2))
        previews.resource_preview_manifest(resource)
        with override_settings(KAKSHYA_PDF_MAX_PREVIEW_PAGES=1):
            with self.assertRaisesMessage(ValueError, "page limit"):
                previews.resource_preview_manifest(resource)
        resource.asset.file.open.side_effect = FileNotFoundError
        with self.assertRaises(FileNotFoundError):
            previews.resource_preview_manifest(resource)

    def test_pptx_media_url_mutation_does_not_leak_into_next_response(self):
        resource = self.resource(b"pptx-fixture", Resource.Kind.PPTX)
        manifest = {"kind": "pptx", "slides": [{"elements": [
            {"type": "image", "src": "/api/resources/resource-a/pptx-media/?path=ppt/media/a.png"},
        ]}]}
        with patch.object(previews, "pptx_manifest", return_value=manifest) as parser:
            board = previews.resource_preview_manifest(resource)
            board["slides"][0]["elements"][0]["src"] = "/board-only/media"
            personal = previews.resource_preview_manifest(resource)
        self.assertEqual(parser.call_count, 1)
        self.assertIn("/api/resources/resource-a/", personal["slides"][0]["elements"][0]["src"])

    def test_disabled_and_oversized_inputs_bypass_cache(self):
        resource = self.resource(b"data")
        parse = Mock(return_value={"kind": "pdf"})
        with override_settings(KAKSHYA_ORIGINAL_PREVIEW_MEMO_ENABLED=False):
            for _ in range(2):
                preview_cache.original_preview(resource, io.BytesIO(b"data"), parse)
        resource.asset.size_bytes = preview_cache.MAX_SOURCE_BYTES + 1
        for _ in range(2):
            preview_cache.original_preview(resource, io.BytesIO(b"data"), parse)
        self.assertEqual(parse.call_count, 4)

    def test_expiry_and_eviction_and_entry_cap(self):
        with patch.object(preview_cache, "monotonic", return_value=10) as now, \
                patch.object(preview_cache, "MAX_ENTRIES", 2), \
                patch.object(preview_cache, "MAX_CACHE_BYTES", 40), \
                patch.object(preview_cache, "MAX_ENTRY_BYTES", 25):
            self.memo.put("a", {"x": "a"})
            self.memo.put("b", {"x": "b"})
            self.assertIsNotNone(self.memo.get("a"))
            self.memo.put("c", {"x": "c"})
            self.assertIsNone(self.memo.get("b"))
            self.memo.put("large", {"x": "x" * 40})
            self.assertIsNone(self.memo.get("large"))
            now.return_value = 70
            self.assertIsNone(self.memo.get("a"))
            self.assertIsNone(self.memo.get("c"))
            self.assertEqual(self.memo._bytes, 0)

    def test_parser_failure_is_never_cached(self):
        resource = self.resource(b"data")
        parse = Mock(side_effect=ValueError("Invalid document"))
        for _ in range(2):
            with self.assertRaises(ValueError):
                preview_cache.original_preview(resource, io.BytesIO(b"data"), parse)
        self.assertEqual(parse.call_count, 2)
