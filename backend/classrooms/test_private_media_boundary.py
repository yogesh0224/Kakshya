"""No-database checks for the application-level private media boundary.

Django cannot enforce external S3 bucket policy or a reverse proxy's static
file aliases. Those must also be inspected in deployment configuration.
"""
import io
import os
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

from django.http import FileResponse
from django.test import SimpleTestCase
from django.urls import Resolver404, resolve
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.test import APIRequestFactory
from rest_framework.views import APIView

from .private_responses import PrivateClassroomResponseMixin
from .serializers import ResourceSerializer


class _ProtectedExampleView(PrivateClassroomResponseMixin, APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        return Response({"name": "Confidential lesson"})


class _ProtectedFileExampleView(PrivateClassroomResponseMixin, APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        return FileResponse(io.BytesIO(b"private teaching document"),
                            content_type="application/pdf")


class PrivateMediaBoundaryUnitTests(SimpleTestCase):
    def test_resource_metadata_never_emits_original_storage_keys(self):
        serializer = ResourceSerializer()
        for item in (
            SimpleNamespace(asset_id="asset-id",
                            asset=SimpleNamespace(file=SimpleNamespace(
                                name="resource-assets/teacher-id/secret.pdf")),
                            storage_key="legacy/secret.pdf"),
            SimpleNamespace(asset_id=None, asset=None,
                            storage_key="legacy/student-work.pdf"),
        ):
            with self.subTest(has_asset=bool(item.asset_id)):
                self.assertEqual(serializer.get_storage_key(item), "")

    def test_protected_json_responses_forbid_browser_and_shared_caches(self):
        request = APIRequestFactory().get("/api/resources/fake/preview/")
        response = _ProtectedExampleView.as_view()(request)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Cache-Control"], "private, no-store")
        self.assertEqual(response["Pragma"], "no-cache")
        self.assertEqual(response["X-Content-Type-Options"], "nosniff")

    def test_protected_streamed_files_forbid_browser_and_shared_caches(self):
        request = APIRequestFactory().get("/api/resources/fake/file/")
        response = _ProtectedFileExampleView.as_view()(request)
        try:
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response["Cache-Control"], "private, no-store")
            self.assertEqual(response["Pragma"], "no-cache")
            self.assertEqual(response["X-Content-Type-Options"], "nosniff")
        finally:
            response.close()

    def test_django_does_not_expose_a_direct_media_route(self):
        # An nginx/static-media alias or bucket public grant can still
        # bypass this URLconf entirely and needs separate external checks.
        for path in (
            "/media/resource-assets/user/secret.pdf",
            "/media/private/pptx-rendered/example.pdf",
        ):
            with self.subTest(path=path), self.assertRaises(Resolver404):
                resolve(path)

    def test_invalid_storage_configuration_fails_startup_without_db(self):
        # Importing Django settings is side-effect-free; this subprocess
        # checks startup validation without opening a DB or a storage bucket.
        for backend, bucket, expected in (
            ("public", "", "KAKSHYA_STORAGE_BACKEND must be"),
            ("s3", "", "AWS_STORAGE_BUCKET_NAME is required"),
        ):
            with self.subTest(storage_backend=backend):
                env = dict(os.environ)
                env.update({
                    "DJANGO_DEBUG": "1",
                    "KAKSHYA_STORAGE_BACKEND": backend,
                    "AWS_STORAGE_BUCKET_NAME": bucket,
                    "KAKSHYA_CLASSROOM_LOBBY_ENABLED": "0",
                    "KAKSHYA_CLASSROOM_ACCESS_ENABLED": "0",
                })
                result = subprocess.run(
                    [sys.executable, "-c", "import kakshya.settings"],
                    cwd=Path(__file__).resolve().parents[1],
                    env=env, text=True, capture_output=True, timeout=15,
                    check=False,
                )
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(expected, result.stderr)
