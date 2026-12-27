"""Untrusted classroom document boundaries: uploads and legacy previews."""
import base64
import io
import struct
import zipfile
import zlib
from types import SimpleNamespace
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, override_settings
from pypdf import PdfWriter

from .file_safety import ValidatedPptxReader, validate_pptx_archive, validate_uploaded_asset
from .previews import pdf_manifest, pptx_manifest, pptx_media_bytes
from .serializers import ResourceAssetSerializer


def small_pptx(*, extra=None):
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr(
            "ppt/presentation.xml",
            '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>',
        )
        for name, body in (extra or {}).items():
            archive.writestr(name, body)
    return output.getvalue()


# Real 3-by-2 images generated offline; no runtime image dependency.
JPEG_BASELINE = base64.b64decode(
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0a"
    "HBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIy"
    "MjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAMDASIA"
    "AhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQA"
    "AAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3"
    "ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWm"
    "p6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEA"
    "AwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSEx"
    "BhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElK"
    "U1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3"
    "uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDxWiii"
    "tzE//9k="
)

JPEG_PROGRESSIVE = base64.b64decode(
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0a"
    "HBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIy"
    "MjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wgARCAACAAMDASIA"
    "AhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUAQEAAAAAAAAAAAAAAAAAAAAC/9oADAMB"
    "AAIQAxAAAAGKDH//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAEFAn//xAAUEQEAAAAAAAAA"
    "AAAAAAAAAAAA/9oACAEDAQE/AX//xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/AX//xAAU"
    "EAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAY/An//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEB"
    "AAE/IX//2gAMAwEAAgADAAAAEAv/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/EH//xAAU"
    "EQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/EH//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEB"
    "AAE/EH//2Q=="
)

WEBP_LOSSY = base64.b64decode(
    "UklGRi4AAABXRUJQVlA4ICIAAABwAQCdASoDAAIAAUAmJZQCdAFAAAD++/8nWk0i8c3g4jAA"
)

WEBP_LOSSLESS = base64.b64decode(
    "UklGRh4AAABXRUJQVlA4TBEAAAAvAkAAAAdQjDKUpP+BiOh/AAA="
)

WEBP_ALPHA = base64.b64decode(
    "UklGRlAAAABXRUJQVlA4WAoAAAAQAAAAAgAAAQAAQUxQSAcAAAAAf39/f39/AFZQOCAiAAAAcAEA"
    "nQEqAwACAAFAJiWUAnQBQAAA/vv/J1pNIvHN4OIwAA=="
)


def png_chunk(kind, data):
    return (struct.pack(">I", len(data)) + kind + data
            + struct.pack(">I", zlib.crc32(kind + data)))


def png_header(width=1, height=1, depth=8, color=6, compression=0,
               filtering=0, interlace=0):
    return b"\x89PNG\r\n\x1a\n" + png_chunk(
        b"IHDR", struct.pack(">IIBBBBB", width, height, depth, color,
                             compression, filtering, interlace)
    )


def tiny_png():
    return (png_header() + png_chunk(b"IDAT", zlib.compress(b"\x00\x00\x00\x00\xff"))
            + png_chunk(b"IEND", b""))


def jpeg_header(width=3, height=2):
    frame = struct.pack(">BHHB", 8, height, width, 1) + b"\x01\x11\x00"
    scan = b"\x01\x01\x00\x00\x3f\x00"
    return (b"\xff\xd8\xff\xc0" + struct.pack(">H", len(frame) + 2) + frame
            + b"\xff\xda" + struct.pack(">H", len(scan) + 2) + scan)


def webp_chunk(kind, data):
    return kind + struct.pack("<I", len(data)) + data + b"\x00" * (len(data) % 2)


def webp_container(*chunks):
    data = b"WEBP" + b"".join(chunks)
    return b"RIFF" + struct.pack("<I", len(data)) + data


def webp_canvas(width, height, flags=0):
    return webp_chunk(b"VP8X", bytes([flags, 0, 0, 0])
                      + (width - 1).to_bytes(3, "little") + (height - 1).to_bytes(3, "little"))


def webp_lossless_header(width, height):
    bits = (width - 1) | ((height - 1) << 14)
    return webp_chunk(b"VP8L", b"\x2f" + bits.to_bytes(4, "little"))


def upload(filename, content):
    return ResourceAssetSerializer(
        data={"file": SimpleUploadedFile(filename, content)}
    )


class ClassroomFileSafetyTests(SimpleTestCase):
    def test_rejects_masquerading_files_not_just_extension_or_mime(self):
        for filename, content in [
            ("fake.pdf", b"<html>spoofed PDF</html>"),
            ("fake.png", b"<svg>spoofed image</svg>"),
            ("fake.jpg", b"GIF89a not a JPEG"),
            ("fake.webp", b"RIFF____NOT_WEBP"),
            ("fake.pptx", b"PK-not-really-zip"),
        ]:
            with self.subTest(filename=filename):
                serializer = upload(filename, content)
                self.assertFalse(serializer.is_valid())
                self.assertIn("file", serializer.errors)

    def test_accepts_pdf_and_restore_uploaded_file_position(self):
        document = SimpleUploadedFile("lesson.pdf", b"%PDF-1.4 fixture")
        validate_uploaded_asset(document, ".pdf")
        self.assertEqual(document.tell(), 0)
        self.assertTrue(upload("lesson.pdf", b"%PDF-1.4 fixture").is_valid())

    def test_accepts_real_image_headers(self):
        for filename, content in (
            ("photo.png", tiny_png()),
            ("photo.jpg", JPEG_BASELINE),
            ("photo.jpeg", JPEG_PROGRESSIVE),
            ("photo.webp", WEBP_LOSSY),
            ("photo.webp", WEBP_LOSSLESS),
            ("photo.webp", WEBP_ALPHA),
        ):
            with self.subTest(filename=filename, size=len(content)):
                self.assertTrue(upload(filename, content).is_valid())
                document = SimpleUploadedFile(filename, content)
                validate_uploaded_asset(document, "." + filename.rsplit(".", 1)[1])
                self.assertEqual(document.read(), content)

    def test_jpeg_rejects_invalid_headers_and_excessive_dimensions(self):
        for content in (
            b"\xff\xd8\xff" + b"x" * 20,
            JPEG_BASELINE[:10],
            jpeg_header(width=0),
            jpeg_header(height=0),
            jpeg_header(width=16385),
            jpeg_header(width=8000, height=8000),
            jpeg_header()[:-1],
            b"\xff\xd8" + b"\xff\xe1\x00\x02" * 1024 + jpeg_header()[2:],
            b"\xff\xd8" + (b"\xff\xe1\xff\xff" + b"x" * 65533) * 33
            + jpeg_header()[2:],
        ):
            with self.subTest(size=len(content)):
                serializer = upload("unsafe.jpg", content)
                self.assertFalse(serializer.is_valid())
                self.assertIn("file", serializer.errors)
                document = SimpleUploadedFile("unsafe.jpeg", content)
                with self.assertRaises(ValueError):
                    validate_uploaded_asset(document, ".jpeg")
                self.assertEqual(document.tell(), 0)

    def test_webp_rejects_invalid_headers_excessive_dimensions_and_animation(self):
        for content in (
            b"RIFF" + b"x" * 4 + b"WEBP" + b"x" * 20,
            WEBP_LOSSY[:-1],
            WEBP_LOSSY + b"xx",
            webp_container(webp_lossless_header(8000, 8000)),
            webp_container(webp_canvas(16385, 1), webp_lossless_header(3, 2)),
            webp_container(webp_canvas(4, 2), webp_lossless_header(3, 2)),
            webp_container(webp_canvas(3, 2, flags=2), webp_lossless_header(3, 2)),
            webp_container(webp_canvas(3, 2), webp_chunk(b"ANMF", b"")),
            webp_container(webp_lossless_header(3, 2), webp_lossless_header(3, 2)),
            webp_container(webp_chunk(b"VP8L", b"\x2f\x00\x00\x00\x20")),
            webp_container(webp_chunk(b"VP8 ", b"\x00" * 10)),
            webp_container(webp_lossless_header(3, 2), *[webp_chunk(b"TEST", b"")] * 1024),
        ):
            with self.subTest(size=len(content)):
                serializer = upload("unsafe.webp", content)
                self.assertFalse(serializer.is_valid())
                self.assertIn("file", serializer.errors)
                document = SimpleUploadedFile("unsafe.webp", content)
                with self.assertRaises(ValueError):
                    validate_uploaded_asset(document, ".webp")
                self.assertEqual(document.tell(), 0)

    def test_png_rejects_invalid_or_excessive_headers(self):
        for content in (
            b"\x89PNG\r\n\x1a\n" + b"x" * 20,
            png_header()[:-1],
            png_header()[:-1] + bytes([png_header()[-1] ^ 1]),
            png_header(width=0),
            png_header(height=0),
            png_header(width=16385),
            png_header(width=8000, height=8000),
            png_header(depth=4, color=6),
            png_header(color=5),
            png_header(compression=1),
            png_header(filtering=1),
            png_header(interlace=2),
        ):
            with self.subTest(header=content):
                serializer = upload("unsafe.png", content)
                self.assertFalse(serializer.is_valid())
                self.assertIn("file", serializer.errors)
                document = SimpleUploadedFile("unsafe.png", content)
                with self.assertRaises(ValueError):
                    validate_uploaded_asset(document, ".png")
                self.assertEqual(document.tell(), 0)

    def test_png_header_limits_and_stream_position(self):
        # This is a header-only limit check, not proof of complete PNG validity.
        for width, height in ((16384, 1), (8000, 5000)):
            document = SimpleUploadedFile("header.png", png_header(width, height))
            validate_uploaded_asset(document, ".png")
            self.assertEqual(document.tell(), 0)
        document = SimpleUploadedFile("photo.png", tiny_png())
        validate_uploaded_asset(document, ".png")
        self.assertEqual(document.read(), tiny_png())

    def test_accepts_small_pptx(self):
        self.assertTrue(upload("lesson.pptx", small_pptx()).is_valid())

    @override_settings(KAKSHYA_PPTX_MAX_UNCOMPRESSED_BYTES=1024)
    def test_rejects_high_expansion_zip_at_upload(self):
        data = small_pptx(extra={"ppt/media/image1.png": b"Z" * 4096})
        serializer = upload("unsafe.pptx", data)
        self.assertFalse(serializer.is_valid())
        self.assertIn("file", serializer.errors)

    def test_rejects_archive_entry_path_traversal(self):
        data = small_pptx(extra={"../escape.txt": b"bad"})
        self.assertFalse(upload("unsafe.pptx", data).is_valid())

    def test_rejects_prefixed_zip_polyglot(self):
        self.assertFalse(upload("polyglot.pptx", b"<html/>" + small_pptx()).is_valid())

    def test_rejects_pptx_with_non_presentation_root(self):
        output = io.BytesIO()
        with zipfile.ZipFile(output, "w") as archive:
            archive.writestr("ppt/presentation.xml", "<html/>")
        self.assertFalse(upload("invalid.pptx", output.getvalue()).is_valid())

    @override_settings(KAKSHYA_PDF_MAX_PREVIEW_PAGES=2)
    def test_previews_refuse_overlarge_pdf_page_count(self):
        pdf = io.BytesIO()
        writer = PdfWriter()
        for _ in range(3):
            writer.add_blank_page(width=612, height=792)
        writer.write(pdf)
        with self.assertRaisesMessage(ValueError, "page limit"):
            pdf_manifest(io.BytesIO(pdf.getvalue()))

    def test_pdf_preview_bounds_page_boxes_and_user_unit(self):
        from pypdf.generic import FloatObject, NameObject, RectangleObject
        for width, height, unit, crop in (
            (15000, 800, 1, None),
            (800, 15000, 1, None),
            (1000, 1, 1, None),
            (800, 600, 100, None),
            (800, 600, 0, None),
            (800, 600, 0.00001, None),
            (800, 600, 1, (0, 0, 20000, 600)),
            (800, 600, 1, (0, 0, 800, 0)),
        ):
            with self.subTest(width=width, height=height, unit=unit, crop=crop):
                pdf = io.BytesIO()
                writer = PdfWriter()
                page = writer.add_blank_page(width=width, height=height)
                page[NameObject("/UserUnit")] = FloatObject(unit)
                if crop is not None:
                    page.cropbox = RectangleObject(crop)
                writer.write(pdf)
                with self.assertRaisesMessage(ValueError, "page size"):
                    pdf_manifest(pdf)

    def test_pdf_preview_preserves_normal_page_geometry(self):
        from pypdf.generic import NameObject, NumberObject, RectangleObject
        pdf = io.BytesIO()
        writer = PdfWriter()
        page = writer.add_blank_page(width=960, height=540)
        page[NameObject("/UserUnit")] = NumberObject(2)
        page.cropbox = RectangleObject((0, 0, 900, 500))
        writer.write(pdf)
        self.assertEqual(pdf_manifest(pdf)["pages"], [
            {"index": 1, "width": 960.0, "height": 540.0, "aspect_ratio": 960 / 540}
        ])

    def test_legacy_pptx_media_must_be_bounded_and_actual_image(self):
        data = small_pptx(extra={
            "ppt/media/preview.png": b"\x89PNG\r\n\x1a\n" + b"A" * 100,
            "ppt/media/attack.html": b"<script>alert(1)</script>",
        })
        resource = SimpleNamespace(
            asset_id="test",
            asset=SimpleNamespace(
                file=SimpleNamespace(open=lambda mode: io.BytesIO(data))
            ),
        )
        body, mime = pptx_media_bytes(resource, "ppt/media/preview.png")
        self.assertTrue(body.startswith(b"\x89PNG"))
        self.assertEqual(mime, "image/png")
        with self.assertRaises(FileNotFoundError):
            pptx_media_bytes(resource, "ppt/media/attack.html")

    @override_settings(KAKSHYA_PPTX_MAX_MEDIA_BYTES=50)
    def test_legacy_pptx_media_obeys_response_limit(self):
        data = small_pptx(extra={"ppt/media/large.png": b"A" * 100})
        resource = SimpleNamespace(
            asset_id="test",
            asset=SimpleNamespace(file=SimpleNamespace(open=lambda mode: io.BytesIO(data))),
        )
        with self.assertRaisesMessage(ValueError, "response limit"):
            pptx_media_bytes(resource, "ppt/media/large.png")


class PptxValidationWorkTests(SimpleTestCase):
    def test_dense_manifest_validates_archive_once_per_open(self):
        from .test_dense_previews import make_presentation

        data = make_presentation(48)
        with patch("classrooms.file_safety.validate_pptx_archive",
                   wraps=validate_pptx_archive) as validate:
            first = pptx_manifest(io.BytesIO(data), "resource-a")
            self.assertEqual(validate.call_count, 1)
            second = pptx_manifest(io.BytesIO(data), "resource-a")
            self.assertEqual(validate.call_count, 2)
        self.assertEqual(first, second)
        self.assertEqual(first["page_count"], 48)
        self.assertEqual(first["slides"][-1]["elements"][-1]["text"],
                         "Lesson slide 48 of 48")

    def test_unsafe_archive_rejected_before_reading_any_xml(self):
        data = small_pptx(extra={"../escape.txt": b"unsafe"})
        with patch.object(zipfile.ZipFile, "read",
                          side_effect=AssertionError("Read before validation")):
            with self.assertRaisesMessage(ValueError, "unsafe archive path"):
                pptx_manifest(io.BytesIO(data), "resource-a")

    @override_settings(KAKSHYA_PPTX_MAX_MEDIA_BYTES=50)
    def test_validated_reader_keeps_member_restrictions(self):
        data = small_pptx(extra={
            "ppt/media/large.png": b"A" * 100,
            "ppt/media/wrong.html": b"not an image",
        })
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            reader = ValidatedPptxReader(archive)
            with self.assertRaisesMessage(ValueError, "response limit"):
                reader.read("ppt/media/large.png", media_only=True)
            with self.assertRaises(FileNotFoundError):
                reader.read("ppt/media/wrong.html", media_only=True)
            with self.assertRaises(FileNotFoundError):
                reader.read("missing.xml")

    def test_upload_validates_archive_once_and_restores_position(self):
        document = SimpleUploadedFile("lesson.pptx", small_pptx())
        with patch("classrooms.file_safety.validate_pptx_archive",
                   wraps=validate_pptx_archive) as validate:
            validate_uploaded_asset(document, ".pptx")
            self.assertEqual(validate.call_count, 1)
        self.assertEqual(document.tell(), 0)


class AdditionalUploadBoundaryTests(SimpleTestCase):
    @override_settings(KAKSHYA_PPTX_MAX_SLIDES=2)
    def test_logical_slide_order_cannot_exceed_limit_via_repeat_references(self):
        output = io.BytesIO()
        with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("ppt/presentation.xml",
                '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" '
                'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                '<p:sldIdLst><p:sldId r:id="r1"/><p:sldId r:id="r1"/><p:sldId r:id="r1"/>'
                '</p:sldIdLst></p:presentation>')
            archive.writestr("ppt/_rels/presentation.xml.rels",
                '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                '<Relationship Id="r1" Target="slides/slide1.xml"/></Relationships>')
            archive.writestr("ppt/slides/slide1.xml",
                '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>')
        data = output.getvalue()
        self.assertFalse(upload("repeat.pptx", data).is_valid())
        with self.assertRaises(ValueError):
            pptx_manifest(io.BytesIO(data), "resource-a")

    def test_pptx_xml_rejects_document_type_declarations_in_upload_and_preview(self):
        output = io.BytesIO()
        with zipfile.ZipFile(output, "w") as archive:
            archive.writestr("ppt/presentation.xml",
                '<!DOCTYPE p:presentation [<!ENTITY demo "sample">]>'
                '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">'
                '&demo;</p:presentation>')
        data = output.getvalue()
        self.assertFalse(upload("doctype.pptx", data).is_valid())
        with self.assertRaises(ValueError):
            pptx_manifest(io.BytesIO(data), "resource-a")

    def test_legacy_pptx_media_rejects_wrong_content_even_with_image_extension(self):
        data = small_pptx(extra={"ppt/media/notimage.png": b"not image bytes"})
        resource = SimpleNamespace(asset_id="test", asset=SimpleNamespace(
            file=SimpleNamespace(open=lambda mode: io.BytesIO(data))))
        with self.assertRaises(ValueError):
            pptx_media_bytes(resource, "ppt/media/notimage.png")

    def test_legacy_document_content_type_is_not_chosen_from_untrusted_filename(self):
        from .private_storage import safe_asset_delivery
        asset = SimpleNamespace(original_name="legacy.html", kind="pdf")
        self.assertEqual(safe_asset_delivery(asset, "pdf"), ("application/octet-stream", True))
        asset.original_name = "lesson.pdf"
        self.assertEqual(safe_asset_delivery(asset, "pdf"), ("application/pdf", False))
        self.assertEqual(safe_asset_delivery(asset, "image"), ("application/octet-stream", True))

    @override_settings(KAKSHYA_PDF_MAX_PREVIEW_PAGES=2)
    def test_pdf_tree_budget_is_applied_and_restored(self):
        from pypdf import PdfReader, get_configuration
        original = get_configuration()
        output = io.BytesIO()
        writer = PdfWriter()
        writer.add_blank_page(width=600, height=800)
        writer.write(output)
        def assert_budget(*args, **kwargs):
            config = get_configuration()
            self.assertLessEqual(config.page_tree_maximum_entries, 108)
            for field in ("maximum_declared_stream_length", "array_based_stream_maximum_output_length",
                          "zlib_maximum_output_length", "lzw_maximum_output_length",
                          "run_length_maximum_output_length", "brotli_maximum_output_length"):
                self.assertLessEqual(getattr(config, field), 32 * 1024 * 1024)
                self.assertLessEqual(getattr(config, field), getattr(original, field))
            self.assertLessEqual(config.stream_decoding_work_maximum_length, 96 * 1024 * 1024)
            return PdfReader(*args, **kwargs)
        with patch("classrooms.previews.PdfReader", side_effect=assert_budget):
            self.assertEqual(pdf_manifest(output)["page_count"], 1)
        self.assertEqual(get_configuration(), original)


class PassiveUploadPolicyTests(SimpleTestCase):
    def test_archive_aliases_control_names_and_special_files_are_rejected(self):
        import stat
        for extras in (
            {"ppt/media/x.png": b"one", "PPT/MEDIA/X.PNG": b"two"},
            {"ppt//media/x.png": b"x"},
            {"ppt/./media/x.png": b"x"},
            {"ppt/media/x\x7f.png": b"x"},
        ):
            with self.subTest(names=list(extras)):
                self.assertFalse(upload("unsafe.pptx", small_pptx(extra=extras)).is_valid())
        data = small_pptx(extra={"ppt/media/xX.png": b"x"})
        data = data.replace(b"ppt/media/xX.png", b"ppt/media/x\x00.png")
        self.assertFalse(upload("nul.pptx", data).is_valid())
        output = io.BytesIO()
        with zipfile.ZipFile(output, "w") as archive:
            archive.writestr("ppt/presentation.xml", '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>')
            entry = zipfile.ZipInfo("ppt/media/symlink.png")
            entry.create_system = 3
            entry.external_attr = (stat.S_IFLNK | 0o777) << 16
            archive.writestr(entry, "elsewhere")
        self.assertFalse(upload("symlink.pptx", output.getvalue()).is_valid())

    def test_new_upload_rejects_active_parts_and_renamed_declarations(self):
        for extra in (
            {"ppt/ActiveX/control.xml": b"<control/>"},
            {"ppt/embeddings/book.xlsx": b"embedded"},
            {"ppt/vbaProject.bin": b"macro"},
            {"[Content_Types].xml": b'<Types><Override PartName="/custom/renamed.bin" ContentType="application/vnd.ms-office.vbaProject"/></Types>'},
            {"ppt/slides/_rels/slide1.xml.rels": b'<Relationships><Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/oleObject" Target="../custom/renamed.bin"/></Relationships>'},
        ):
            with self.subTest(extra=list(extra)):
                serializer = upload("unsafe.pptx", small_pptx(extra=extra))
                self.assertFalse(serializer.is_valid())
                self.assertIn("Remove macros", str(serializer.errors))

    def test_legacy_passive_media_remains_readable_without_loading_embedded_objects(self):
        legacy = small_pptx(extra={
            "ppt/embeddings/book.xlsx": b"old embedded resource",
            "ppt/media/photo.png": b"\x89PNG\r\n\x1a\n" + b"x",
        })
        resource = SimpleNamespace(asset_id="test", asset=SimpleNamespace(
            file=SimpleNamespace(open=lambda mode: io.BytesIO(legacy))))
        self.assertEqual(pptx_media_bytes(resource, "ppt/media/photo.png")[1], "image/png")
        with self.assertRaises(FileNotFoundError):
            pptx_media_bytes(resource, "ppt/embeddings/book.xlsx")

    def test_passive_relationships_and_international_filenames_are_allowed(self):
        data = small_pptx(extra={"ppt/slides/_rels/slide1.xml.rels":
            b'<Relationships><Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.test" TargetMode="External"/></Relationships>'})
        self.assertTrue(upload("पाठ १.pptx", data).is_valid())
        for filename in ("bad\x7f.pdf", "bad\u202e.pdf", "bad\u2066.pdf", "bad:name.pdf"):
            with self.subTest(filename=filename):
                self.assertFalse(upload(filename, b"%PDF-1.4 test").is_valid())
