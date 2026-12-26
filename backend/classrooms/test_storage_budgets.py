"""Real SQL quota regressions: account scope, reuse and no DB schema change."""
import tempfile
from unittest.mock import patch

from rest_framework.throttling import ScopedRateThrottle
from django.core.files.base import ContentFile
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.test import override_settings
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APITestCase

from authenticate.models import TeachingEntitlement, User
from operations.models import Institution, InstitutionMembership
from .models import Classroom, ClassMembership, Resource, ResourceAsset
from teaching.models import TeachingMoment, TeachingSession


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
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        TeachingEntitlement.objects.create(user=self.other, enabled=True)
        self.client.force_login(self.teacher)
        self.upload_url = "/api/library/assets/"
        self.usage_url = "/api/library/storage-usage/"

    def upload(self, content=b"%PDF-1.4 Quota test bytes"):
        return self.client.post(
            self.upload_url,
            {"file": SimpleUploadedFile("note.pdf", content, content_type="application/pdf")},
            format="multipart",
        )

    def test_ordinary_student_cannot_turn_library_upload_into_file_storage(self):
        student = User.objects.create_user(
            username="no-upload-student", password="Student-Test-77!",
        )
        self.client.force_login(student)
        blocked = self.upload()
        self.assertEqual(blocked.status_code, 403, blocked.data)
        self.assertEqual(ResourceAsset.objects.filter(uploaded_by=student).count(), 0)
        self.assertEqual(self.client.get(self.upload_url).status_code, 200)
        self.assertEqual(self.client.get(self.upload_url).data, [])
        self.assertEqual(self.client.get(self.usage_url).status_code, 200)

    def test_removed_teaching_access_blocks_new_uploads_but_keeps_owned_files(self):
        uploaded = self.upload()
        self.assertEqual(uploaded.status_code, 201, uploaded.data)
        asset_id = uploaded.data["id"]
        TeachingEntitlement.objects.filter(user=self.teacher).update(enabled=False)
        blocked = self.upload()
        self.assertEqual(blocked.status_code, 403, blocked.data)
        listed = self.client.get(self.upload_url)
        self.assertEqual(listed.status_code, 200, listed.data)
        self.assertEqual([item["id"] for item in listed.data], [asset_id])
        with self.captureOnCommitCallbacks(execute=True):
            removed = self.client.delete(f"/api/library/assets/{asset_id}/")
        self.assertEqual(removed.status_code, 204)
        self.assertFalse(ResourceAsset.objects.filter(pk=asset_id).exists())

    def test_uploads_are_throttled_per_account_before_file_validation(self):
        with patch.dict(ScopedRateThrottle.THROTTLE_RATES, {"library_upload": "1/min"}):
            first = self.upload()
            self.assertEqual(first.status_code, 201, first.data)
            # The second upload is intentionally malformed: a 429 confirms
            # throttling happens before serializer/file-format parsing.
            second = self.upload(content=b"not a PDF")
            self.assertEqual(second.status_code, 429, second.data)
            self.assertEqual(ResourceAsset.objects.filter(
                uploaded_by=self.teacher,
            ).count(), 1)
            # A teacher must still be able to view their files and quota.
            self.assertEqual(self.client.get(self.upload_url).status_code, 200)
            self.assertEqual(self.client.get(self.usage_url).status_code, 200)

            # An unrelated logged-in teacher has their own upload budget.
            self.client.force_login(self.other)
            allowed = self.upload()
            self.assertEqual(allowed.status_code, 201, allowed.data)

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

    def test_delete_unlinked_asset_removes_file_and_releases_upload_budget(self):
        uploaded = self.upload()
        self.assertEqual(uploaded.status_code, 201)
        asset = ResourceAsset.objects.get(id=uploaded.data["id"])
        filename = asset.file.name
        storage = asset.file.storage
        self.assertTrue(storage.exists(filename))
        url = f"/api/library/assets/{asset.id}/"
        # Django TestCase holds a wrapping transaction, so explicitly run
        # on_commit callbacks after the successful deletion in this test.
        with self.captureOnCommitCallbacks(execute=True):
            deleted = self.client.delete(url)
        self.assertEqual(deleted.status_code, 204)
        self.assertFalse(ResourceAsset.objects.filter(pk=asset.pk).exists())
        self.assertFalse(storage.exists(filename))
        self.assertEqual(self.client.get(self.usage_url).data["original_upload_bytes"], 0)
        self.assertEqual(self.client.delete(url).status_code, 404)

    def test_delete_unlinked_asset_also_removes_its_rendered_pdf_derivative(self):
        uploaded = self.upload()
        self.assertEqual(uploaded.status_code, 201)
        asset = ResourceAsset.objects.get(id=uploaded.data["id"])
        asset.rendered_pdf.save("teacher-slides.pdf", ContentFile(b"%PDF-1.4 derivative"), save=True)
        original_name = asset.file.name
        derived_name = asset.rendered_pdf.name
        self.assertTrue(asset.file.storage.exists(original_name))
        self.assertTrue(asset.rendered_pdf.storage.exists(derived_name))
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.delete(f"/api/library/assets/{asset.id}/")
        self.assertEqual(response.status_code, 204)
        self.assertFalse(asset.file.storage.exists(original_name))
        self.assertFalse(asset.rendered_pdf.storage.exists(derived_name))

    def test_delete_is_private_and_used_class_attachment_blocks_removal(self):
        uploaded = self.upload()
        self.assertEqual(uploaded.status_code, 201)
        asset = ResourceAsset.objects.get(id=uploaded.data["id"])
        url = f"/api/library/assets/{asset.id}/"
        classroom = Classroom.objects.create(name="Used class", created_by=self.teacher)
        ClassMembership.objects.create(
            classroom=classroom, user=self.teacher, role=ClassMembership.Role.TEACHER,
        )
        attachment = Resource.objects.create(
            classroom=classroom, uploaded_by=self.teacher, asset=asset,
            name="Lesson note", kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.CLASS_VISIBLE,
        )
        self.client.force_login(self.other)
        self.assertEqual(self.client.delete(url).status_code, 404)
        self.client.force_login(self.teacher)
        denied = self.client.delete(url)
        self.assertEqual(denied.status_code, 409)
        self.assertEqual(denied.data["code"], "library_asset_in_use")
        self.assertTrue(asset.file.storage.exists(asset.file.name))
        self.assertEqual(self.client.delete(f"/api/resources/{attachment.id}/").status_code, 204)
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(self.client.delete(url).status_code, 204)
        self.assertFalse(ResourceAsset.objects.filter(pk=asset.pk).exists())

    def test_saved_teaching_prevents_detach_and_retains_original_bytes(self):
        uploaded = self.upload()
        asset = ResourceAsset.objects.get(id=uploaded.data["id"])
        classroom = Classroom.objects.create(name="Archive", created_by=self.teacher)
        ClassMembership.objects.create(
            classroom=classroom, user=self.teacher, role=ClassMembership.Role.TEACHER,
        )
        attachment = Resource.objects.create(
            classroom=classroom, uploaded_by=self.teacher, asset=asset,
            name="Historical note", kind=Resource.Kind.PDF,
        )
        session = TeachingSession.objects.create(
            classroom=classroom, started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
            status=TeachingSession.Status.ENDED,
        )
        TeachingMoment.objects.create(
            session=session, sequence=1, kind=TeachingMoment.Kind.RESOURCE,
            resource=attachment, resource_position=1, strokes_snapshot=[],
        )
        removal = self.client.delete(f"/api/resources/{attachment.id}/")
        self.assertEqual(removal.status_code, 409)
        deletion = self.client.delete(f"/api/library/assets/{asset.id}/")
        self.assertEqual(deletion.status_code, 409)
        self.assertTrue(ResourceAsset.objects.filter(pk=asset.pk).exists())
        self.assertTrue(asset.file.storage.exists(asset.file.name))

    def test_deletion_preserves_shared_legacy_file_storage_key(self):
        uploaded = self.upload()
        asset = ResourceAsset.objects.get(id=uploaded.data["id"])
        original = asset.file.name
        second = ResourceAsset.objects.create(
            uploaded_by=self.other, kind=ResourceAsset.Kind.PDF,
            original_name="shared-legacy.pdf", file=original, size_bytes=asset.size_bytes,
        )
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(
                self.client.delete(f"/api/library/assets/{asset.id}/").status_code, 204,
            )
        self.assertTrue(second.file.storage.exists(original))
        self.assertTrue(ResourceAsset.objects.filter(pk=second.pk).exists())

    def test_revoked_school_class_names_and_ids_are_not_exposed_by_owned_assets(self):
        institution = Institution.objects.create(
            name="Former School Private Name", code="FORMER-SCHOOL-TEST",
            created_by=self.teacher,
        )
        institution_member = InstitutionMembership.objects.create(
            institution=institution, user=self.teacher,
            role=InstitutionMembership.Role.TEACHER, active=True,
        )
        institution_class = Classroom.objects.create(
            name="Former School Secret Roster", created_by=self.teacher,
            organization=institution, institution=institution.name,
        )
        personal_class = Classroom.objects.create(
            name="Personal Tutoring", created_by=self.teacher,
        )
        for classroom in (institution_class, personal_class):
            ClassMembership.objects.create(
                classroom=classroom, user=self.teacher,
                role=ClassMembership.Role.TEACHER,
                status=ClassMembership.Status.ACTIVE,
            )
        asset = ResourceAsset.objects.create(
            uploaded_by=self.teacher, original_name="personal-notes.pdf",
            kind=ResourceAsset.Kind.PDF, file="private/unreadable-test-file.pdf",
            size_bytes=25,
        )
        private_org_link = Resource.objects.create(
            classroom=institution_class, uploaded_by=self.teacher,
            asset=asset, name="School attachment", kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.TEACHER_PRIVATE,
        )
        personal_link = Resource.objects.create(
            classroom=personal_class, uploaded_by=self.teacher,
            asset=asset, name="Personal attachment", kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.TEACHER_PRIVATE,
        )
        owned = self.client.get(self.upload_url)
        self.assertEqual(owned.status_code, 200, owned.data)
        self.assertEqual({row["resource_id"] for row in owned.data[0]["class_links"]}, {
            str(private_org_link.pk), str(personal_link.pk),
        })

        # Attack path: a former teacher knows their asset UUID and lists
        # the Library directly after institution access is withdrawn.
        institution_member.active = False
        institution_member.save(update_fields=["active"])
        listing = self.client.get(self.upload_url)
        self.assertEqual(listing.status_code, 200, listing.data)
        self.assertEqual([row["class_name"] for row in listing.data[0]["class_links"]],
                         ["Personal Tutoring"])
        self.assertEqual(listing.data[0]["class_ids"], [str(personal_class.pk)])
        self.assertNotIn("Former School Secret Roster", str(listing.data))
        self.assertNotIn(str(institution_class.pk), str(listing.data))
        self.assertNotIn(str(private_org_link.pk), str(listing.data))
        self.assertEqual(listing.data[0]["id"], str(asset.pk))

        # UUID guessing must fail across every metadata/byte route.
        self.assertEqual(self.client.get(
            f"/api/classes/{institution_class.pk}/resources/",
        ).status_code, 403)
        for url in (
            f"/api/resources/{private_org_link.pk}/",
            f"/api/resources/{private_org_link.pk}/file/",
            f"/api/resources/{private_org_link.pk}/preview/",
            f"/api/resources/{private_org_link.pk}/rendered/",
            f"/api/resources/{private_org_link.pk}/pptx-media/?path=ppt/media/secret.png",
        ):
            with self.subTest(url=url):
                self.assertEqual(self.client.get(url).status_code, 403)
        # Not an opportunity to cascade-delete school teaching resources.
        self.assertEqual(self.client.delete(
            f"/api/library/assets/{asset.pk}/",
        ).status_code, 409)

        # A later, explicitly restored institution role reopens only the
        # school metadata this teacher still has a class assignment for.
        institution_member.active = True
        institution_member.save(update_fields=["active"])
        restored = self.client.get(self.upload_url)
        self.assertEqual(len(restored.data[0]["class_links"]), 2)

    def test_pausing_class_assignment_hides_class_links_even_with_school_role(self):
        institution = Institution.objects.create(
            name="Pause Test School", code="PAUSE-LINK-TEST",
            created_by=self.teacher,
        )
        InstitutionMembership.objects.create(
            institution=institution, user=self.teacher,
            role=InstitutionMembership.Role.TEACHER, active=True,
        )
        room = Classroom.objects.create(
            name="No Longer Assigned", created_by=self.teacher,
            organization=institution, institution=institution.name,
        )
        class_member = ClassMembership.objects.create(
            classroom=room, user=self.teacher,
            role=ClassMembership.Role.TEACHER,
            status=ClassMembership.Status.ACTIVE,
        )
        asset = ResourceAsset.objects.create(
            uploaded_by=self.teacher, original_name="lesson.pdf",
            kind=ResourceAsset.Kind.PDF, file="private/lesson.pdf", size_bytes=21,
        )
        Resource.objects.create(
            classroom=room, uploaded_by=self.teacher, asset=asset,
            name="Lesson", kind=Resource.Kind.PDF,
        )
        self.assertEqual(len(self.client.get(self.upload_url).data[0]["class_links"]), 1)
        class_member.status = ClassMembership.Status.PAUSED
        class_member.save(update_fields=["status"])
        removed = self.client.get(self.upload_url)
        self.assertEqual(removed.status_code, 200, removed.data)
        self.assertEqual(removed.data[0]["classes"], [])
        self.assertEqual(removed.data[0]["class_ids"], [])
        self.assertEqual(removed.data[0]["class_links"], [])

    def test_library_class_links_are_owner_scoped_and_query_count_is_bounded(self):
        classroom = Classroom.objects.create(name="Attached once", created_by=self.teacher)
        ClassMembership.objects.create(
            classroom=classroom, user=self.teacher, role=ClassMembership.Role.TEACHER,
        )
        first = self.upload()
        asset = ResourceAsset.objects.get(id=first.data["id"])
        link = Resource.objects.create(
            classroom=classroom, uploaded_by=self.teacher, asset=asset,
            name="Linked file", kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.CLASS_VISIBLE,
        )
        listing = self.client.get(self.upload_url)
        self.assertEqual(listing.status_code, 200)
        self.assertEqual(listing.data[0]["class_links"], [{
            "class_id": str(classroom.pk),
            "resource_id": str(link.pk),
            "class_name": classroom.name,
            "visibility": link.visibility,
        }])
        # Two extra assets must not add one association lookup apiece.
        with CaptureQueriesContext(connection) as single:
            self.assertEqual(self.client.get(self.upload_url).status_code, 200)
        for n in range(8):
            ResourceAsset.objects.create(
                uploaded_by=self.teacher, original_name=f"file-{n}.pdf",
                kind=ResourceAsset.Kind.PDF, file=f"private/{n}.pdf", size_bytes=5,
            )
        with CaptureQueriesContext(connection) as many:
            listed = self.client.get(self.upload_url)
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(len(listed.data), 9)
        self.assertLessEqual(len(many), len(single) + 1)


    def test_upload_rechecks_entitlement_under_account_lock_after_validation(self):
        from .serializers import ResourceAssetSerializer
        original = ResourceAssetSerializer.is_valid

        def revoke_after_validation(serializer, *args, **kwargs):
            result = original(serializer, *args, **kwargs)
            TeachingEntitlement.objects.filter(user=self.teacher).update(enabled=False)
            return result

        with patch.object(ResourceAssetSerializer, "is_valid", revoke_after_validation):
            denied = self.upload()
        self.assertEqual(denied.status_code, 403, denied.data)
        self.assertFalse(ResourceAsset.objects.filter(uploaded_by=self.teacher).exists())

    def test_multiple_file_parts_are_not_silently_accepted(self):
        result = self.client.post(self.upload_url, {"file": [
            SimpleUploadedFile("first.pdf", b"%PDF-1.4 first"),
            SimpleUploadedFile("second.pdf", b"%PDF-1.4 second"),
        ]}, format="multipart")
        self.assertIn(result.status_code, (400, 413))
        self.assertFalse(ResourceAsset.objects.filter(uploaded_by=self.teacher).exists())

    @override_settings(KAKSHYA_MAX_UPLOAD_BYTES=50)
    def test_upload_stream_rejects_oversized_file(self):
        result = self.upload(b"%PDF-1.4 " + b"x" * 60)
        self.assertEqual(result.status_code, 413, result.data)
        self.assertFalse(ResourceAsset.objects.filter(uploaded_by=self.teacher).exists())

    def test_legacy_original_file_is_delivered_as_attachment(self):
        room = Classroom.objects.create(name="Legacy materials", created_by=self.teacher)
        ClassMembership.objects.create(classroom=room, user=self.teacher, role=ClassMembership.Role.TEACHER)
        uploaded = self.upload()
        self.assertEqual(uploaded.status_code, 201)
        asset = ResourceAsset.objects.get(pk=uploaded.data["id"])
        asset.original_name = "legacy.html"
        asset.save(update_fields=["original_name"])
        resource = Resource.objects.create(classroom=room, uploaded_by=self.teacher,
            asset=asset, name="Legacy", kind=Resource.Kind.PDF)
        response = self.client.get(f"/api/resources/{resource.pk}/file/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "application/octet-stream")
        self.assertTrue(response["Content-Disposition"].startswith("attachment"))
        self.assertNotEqual(response.get("X-Frame-Options"), "SAMEORIGIN")
        self.assertTrue(b"".join(response.streaming_content).startswith(b"%PDF-"))


    def test_missing_or_unexpected_file_part_rejected_without_storage(self):
        from pathlib import Path
        from django.conf import settings
        for payload in ({}, {"unexpected": SimpleUploadedFile("note.pdf", b"%PDF-1.4 test")}):
            response = self.client.post(self.upload_url, payload, format="multipart")
            self.assertEqual(response.status_code, 400)
        self.assertFalse(ResourceAsset.objects.filter(uploaded_by=self.teacher).exists())
        self.assertFalse(any(path.is_file() for path in Path(settings.MEDIA_ROOT).rglob("*")))
