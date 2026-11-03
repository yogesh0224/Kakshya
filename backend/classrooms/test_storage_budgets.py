"""Real SQL quota regressions: account scope, reuse and no DB schema change."""
import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.test import override_settings
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APITestCase

from authenticate.models import User
from .models import Classroom, ClassMembership, Resource, ResourceAsset


class LibraryStorageBudgetTests(APITestCase):
    def setUp(self):
        media = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(media.cleanup)
        media_override = override_settings(MEDIA_ROOT=media.name)
        media_override.enable()
        self.addCleanup(media_override.disable)
        self.teacher = User.objects.create_user(
            username="budget-teacher", email="budget-teacher@example.test",
            password="Test-Only-71!",
        )
        self.other = User.objects.create_user(
            username="budget-other", email="budget-other@example.test",
            password="Test-Only-71!",
        )
        self.client.force_login(self.teacher)
        self.upload_url = "/api/library/assets/"
        self.usage_url = "/api/library/storage-usage/"

    def upload(self, content=b"%PDF-1.4 Quota test bytes"):
        return self.client.post(
            self.upload_url,
            {"file": SimpleUploadedFile("note.pdf", content, content_type="application/pdf")},
            format="multipart",
        )

    @override_settings(KAKSHYA_TEACHER_ASSET_QUOTA_BYTES=55)
    def test_budget_rejects_overflow_without_creating_asset_or_file(self):
        original = b"%PDF-1.4 Quota test bytes"
        self.assertEqual(len(original), 25)
        first = self.upload(original)
        second = self.upload(original)
        self.assertEqual([first.status_code, second.status_code], [201, 201])
        denied = self.upload(original)
        self.assertEqual(denied.status_code, 409)
        self.assertEqual(denied.data["code"], "original_upload_quota_exceeded")
        self.assertEqual(denied.data["original_upload_bytes"], 50)
        self.assertEqual(denied.data["original_upload_remaining_bytes"], 5)
        self.assertEqual(ResourceAsset.objects.filter(uploaded_by=self.teacher).count(), 2)
        self.assertNotIn("file", denied.data)
        used = self.client.get(self.usage_url)
        self.assertEqual(used.status_code, 200)
        self.assertEqual(used.data["original_upload_bytes"], 50)
        self.assertEqual(used.data["original_upload_quota_bytes"], 55)
        self.assertEqual(used["Cache-Control"], "private, no-store")

    @override_settings(KAKSHYA_TEACHER_ASSET_QUOTA_BYTES=50)
    def test_another_user_does_not_consume_my_budget_or_see_files(self):
        self.assertEqual(self.upload().status_code, 201)
        self.client.force_login(self.other)
        view = self.client.get(self.usage_url)
        self.assertEqual(view.status_code, 200)
        self.assertEqual(view.data["asset_count"], 0)
        self.assertEqual(view.data["original_upload_bytes"], 0)
        self.assertEqual(view.data["original_upload_remaining_bytes"], 50)
        self.assertNotIn("budget-teacher", str(view.data))
        self.assertEqual(self.upload().status_code, 201)
        self.client.logout()
        self.assertIn(self.client.get(self.usage_url).status_code, (401, 403))

    @override_settings(KAKSHYA_TEACHER_ASSET_QUOTA_BYTES=60)
    def test_sharing_one_library_asset_across_classes_does_not_add_upload_bytes(self):
        uploaded = self.upload()
        self.assertEqual(uploaded.status_code, 201)
        asset = ResourceAsset.objects.get(id=uploaded.data["id"])
        for name in ("First", "Second"):
            classroom = Classroom.objects.create(name=name, created_by=self.teacher)
            ClassMembership.objects.create(
                classroom=classroom, user=self.teacher,
                role=ClassMembership.Role.TEACHER,
            )
            Resource.objects.create(
                classroom=classroom, uploaded_by=self.teacher, asset=asset,
                name="Shared document", kind=Resource.Kind.PDF,
                visibility=Resource.Visibility.CLASS_VISIBLE,
            )
        self.assertEqual(Resource.objects.filter(asset=asset).count(), 2)
        used = self.client.get(self.usage_url).data
        self.assertEqual(used["asset_count"], 1)
        self.assertEqual(used["original_upload_bytes"], asset.size_bytes)

    @override_settings(KAKSHYA_TEACHER_ASSET_QUOTA_BYTES=1048576)
    def test_usage_aggregate_sql_does_not_grow_with_asset_count(self):
        with CaptureQueriesContext(connection) as initial:
            first = self.client.get(self.usage_url)
        self.assertEqual(first.status_code, 200)
        for index in range(24):
            ResourceAsset.objects.create(
                uploaded_by=self.teacher, original_name=f"{index}.pdf",
                kind=ResourceAsset.Kind.PDF, file=f"private/{index}.pdf",
                size_bytes=200,
            )
        with CaptureQueriesContext(connection) as larger:
            many = self.client.get(self.usage_url)
        self.assertEqual(many.data["original_upload_bytes"], 4800)
        self.assertEqual(many.data["asset_count"], 24)
        self.assertLessEqual(len(larger), len(initial) + 1)
