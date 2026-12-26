"""No database access: reject cacheable API responses and public/private overlap."""
from pathlib import Path
from tempfile import TemporaryDirectory

from django.core.exceptions import ImproperlyConfigured
from django.http import HttpResponse, StreamingHttpResponse
from django.test import RequestFactory, SimpleTestCase, override_settings

from authenticate.middleware import AuthNoStoreMiddleware
from kakshya.storage_boundary import validate_private_media_path


class ResponseSecurityTests(SimpleTestCase):
    def assert_private(self, response):
        self.assertEqual(response["Cache-Control"], "private, no-store")
        self.assertEqual(response["Pragma"], "no-cache")
        self.assertEqual(response["X-Content-Type-Options"], "nosniff")
        self.assertEqual(response["X-Frame-Options"], "DENY")

    def test_all_api_responses_including_streams_stay_private(self):
        for url in ("/api", "/api/auth/me/", "/api/resources/example/"):
            for status in (200, 302, 403, 500):
                with self.subTest(url=url, status=status):
                    original = HttpResponse(status=status, headers={"Cache-Control": "public"})
                    response = AuthNoStoreMiddleware(lambda request: original)(RequestFactory().get(url))
                    self.assertIs(response, original)
                    self.assert_private(response)
        stream = StreamingHttpResponse(iter([b"synthetic"]))
        self.assert_private(AuthNoStoreMiddleware(lambda request: stream)(RequestFactory().get("/api/file/")))
        self.assertEqual(list(stream.streaming_content), [b"synthetic"])

    def test_only_verified_inline_pdf_keeps_same_origin_framing(self):
        import io
        from types import SimpleNamespace
        from classrooms.private_storage import open_file_response
        field = SimpleNamespace(open=lambda mode: io.BytesIO(b"%PDF-1.4 synthetic"))
        for verify, attachment, expected in (
            (lambda: None, False, "SAMEORIGIN"),
            (None, False, "DENY"),
            (lambda: None, True, "DENY"),
        ):
            response = open_file_response(field, content_type="application/pdf",
                filename="lesson.pdf", as_attachment=attachment, verify=verify)
            response["X-Frame-Options"] = "SAMEORIGIN"
            try:
                result = AuthNoStoreMiddleware(lambda request: response)(
                    RequestFactory().get("/api/resources/test/file/"))
                self.assertEqual(result["X-Frame-Options"], expected)
                self.assertEqual(result["Cache-Control"], "private, no-store")
            finally:
                response.close()

    @override_settings(SECURE_SSL_REDIRECT=True, SECURE_REDIRECT_EXEMPT=[], SECURE_PROXY_SSL_HEADER=None)
    def test_early_https_redirect_is_private(self):
        response = self.client.get("/api/auth/me/")
        self.assertIn(response.status_code, (301, 302))
        self.assert_private(response)

    def test_non_api_response_is_not_modified(self):
        original = HttpResponse(headers={"Cache-Control": "public, max-age=60"})
        response = AuthNoStoreMiddleware(lambda request: original)(RequestFactory().get("/static/code.css"))
        self.assertEqual(response["Cache-Control"], "public, max-age=60")
        self.assertNotIn("X-Frame-Options", response)

    def test_private_media_must_not_overlap_static(self):
        with TemporaryDirectory() as root:
            root = Path(root)
            static = root / "static"
            validate_private_media_path(root / "media", static)
            for media in (static, static / "secret", root):
                with self.subTest(media=media), self.assertRaises(ImproperlyConfigured):
                    validate_private_media_path(media, static)
