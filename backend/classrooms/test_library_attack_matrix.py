"""Request-level Library permission attack matrix.

All users, classes and bytes exist only in Django's isolated test database
and temporary media directory. Never run with production test DB overrides.
"""
import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework.test import APIClient, APITestCase

from authenticate.models import TeachingEntitlement, User
from classrooms.models import Classroom, ClassMembership, Resource


class LibraryAttackMatrixTests(APITestCase):
    def setUp(self):
        self.media = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(self.media.cleanup)
        media_override = override_settings(MEDIA_ROOT=self.media.name)
        media_override.enable()
        self.addCleanup(media_override.disable)

        self.owner = User.objects.create_user(
            username="security-owner", email="security-owner@example.test", password="Test-Only-91!",
        )
        self.other_teacher = User.objects.create_user(
            username="security-other-teacher", email="security-other-teacher@example.test", password="Test-Only-92!",
        )
        self.student = User.objects.create_user(
            username="security-student", email="security-student@example.test", password="Test-Only-93!",
        )
        self.outsider = User.objects.create_user(
            username="security-outsider", email="security-outsider@example.test", password="Test-Only-94!",
        )
        for teacher in (self.owner, self.other_teacher):
            TeachingEntitlement.objects.create(user=teacher, enabled=True)
        self.classroom = Classroom.objects.create(
            name="Grade 9 Private Files", created_by=self.owner,
        )
        for person, role in (
            (self.owner, ClassMembership.Role.TEACHER),
            (self.other_teacher, ClassMembership.Role.TEACHER),
            (self.student, ClassMembership.Role.STUDENT),
        ):
            ClassMembership.objects.create(
                classroom=self.classroom, user=person, role=role,
                status=ClassMembership.Status.ACTIVE,
            )
        self.api_owner = APIClient()
        self.api_owner.force_login(self.owner)
        self.api_other_teacher = APIClient()
        self.api_other_teacher.force_login(self.other_teacher)
        self.api_student = APIClient()
        self.api_student.force_login(self.student)
        self.api_outsider = APIClient()
        self.api_outsider.force_login(self.outsider)

        self.resources = {}
        for visibility in (
            Resource.Visibility.TEACHER_PRIVATE,
            Resource.Visibility.CLASS_VISIBLE,
            Resource.Visibility.PRESENT_ONLY,
        ):
            # A Library asset has only one association per classroom; use
            # separate files so each sharing policy is tested independently.
            uploaded = self.api_owner.post(
                "/api/library/assets/", {"file": SimpleUploadedFile(
                    visibility + ".pdf", b"%PDF-1.4\nTeacher attack test bytes",
                    content_type="application/pdf",
                )}, format="multipart",
            )
            self.assertEqual(uploaded.status_code, 201, uploaded.data)
            resource = self.api_owner.post(
                f"/api/classes/{self.classroom.pk}/resources/", {
                    "name": visibility + " PDF",
                    "kind": Resource.Kind.PDF,
                    "asset_id": uploaded.data["id"],
                    "visibility": visibility,
                }, format="json",
            )
            self.assertEqual(resource.status_code, 201, resource.data)
            self.resources[visibility] = resource.data["id"]

    def test_cross_account_resource_uuids_do_not_bypass_teacher_ownership(self):
        resource_id = self.resources[Resource.Visibility.PRESENT_ONLY]
        class_list = self.api_other_teacher.get(
            f"/api/classes/{self.classroom.pk}/resources/",
        )
        self.assertEqual(class_list.status_code, 200, class_list.data)
        self.assertEqual(class_list.data, [])
        for suffix in ("", "file/", "preview/", "rendered/", "pptx-media/"):
            with self.subTest(suffix=suffix):
                response = self.api_other_teacher.get(
                    f"/api/resources/{resource_id}/{suffix}",
                )
                self.assertEqual(response.status_code, 403)
                self.assertEqual(response["Cache-Control"], "private, no-store")
        self.assertEqual(self.api_other_teacher.patch(
            f"/api/resources/{resource_id}/",
            {"visibility": "class-visible"}, format="json",
        ).status_code, 403)
        self.assertEqual(self.api_other_teacher.delete(
            f"/api/resources/{resource_id}/",
        ).status_code, 403)
        self.assertEqual(self.api_other_teacher.get("/api/library/assets/").data, [])

    def test_student_cannot_view_private_or_present_only_even_knowing_resource_uuid(self):
        private_id = self.resources[Resource.Visibility.TEACHER_PRIVATE]
        present_id = self.resources[Resource.Visibility.PRESENT_ONLY]
        for resource_id in (private_id, present_id):
            for suffix in ("", "file/", "preview/", "rendered/", "pptx-media/"):
                with self.subTest(resource_id=resource_id, suffix=suffix):
                    self.assertEqual(self.api_student.get(
                        f"/api/resources/{resource_id}/{suffix}",
                    ).status_code, 403)
        self.assertEqual(self.api_student.get("/api/library/assets/").data, [])
        self.assertEqual(self.api_student.post(
            "/api/library/assets/", {"file": SimpleUploadedFile(
                "student.pdf", b"%PDF-1.4\nCannot upload",
            )}, format="multipart",
        ).status_code, 403)

    def test_paused_student_loses_class_visible_file_and_preview_access(self):
        public_id = self.resources[Resource.Visibility.CLASS_VISIBLE]
        listed = self.api_student.get(
            f"/api/classes/{self.classroom.pk}/resources/",
        )
        self.assertEqual(listed.status_code, 200, listed.data)
        self.assertEqual([item["id"] for item in listed.data], [public_id])
        visible = self.api_student.get(f"/api/resources/{public_id}/file/")
        self.assertEqual(visible.status_code, 200)
        self.assertEqual(visible["Cache-Control"], "private, no-store")
        self.assertIn(b"%PDF-1.4", b"".join(visible.streaming_content))
        ClassMembership.objects.filter(
            classroom=self.classroom, user=self.student,
        ).update(status=ClassMembership.Status.PAUSED)
        for suffix in ("", "file/", "preview/", "rendered/", "pptx-media/"):
            with self.subTest(suffix=suffix):
                self.assertEqual(self.api_student.get(
                    f"/api/resources/{public_id}/{suffix}",
                ).status_code, 403)

    def test_signed_out_and_unrelated_user_cannot_read_any_attached_file(self):
        resource_id = self.resources[Resource.Visibility.CLASS_VISIBLE]
        for person in (APIClient(), self.api_outsider):
            for suffix in ("", "file/", "preview/", "rendered/"):
                with self.subTest(client=type(person).__name__, suffix=suffix):
                    denied = person.get(f"/api/resources/{resource_id}/{suffix}")
                    self.assertIn(denied.status_code, (401, 403))


    def test_visibility_revoked_during_preview_denies_manifest(self):
        from unittest.mock import patch
        rid = self.resources[Resource.Visibility.CLASS_VISIBLE]

        def revoke(_):
            Resource.objects.filter(pk=rid).update(visibility=Resource.Visibility.TEACHER_PRIVATE)
            return {"kind": "pdf", "name": "private-sentinel"}

        with patch("classrooms.views.resource_preview_manifest", side_effect=revoke):
            denied = self.api_student.get(f"/api/resources/{rid}/preview/")
        self.assertEqual(denied.status_code, 403)
        self.assertEqual(denied["Cache-Control"], "private, no-store")
        self.assertNotIn(b"private-sentinel", denied.content)

    def test_membership_paused_during_stream_preparation_closes_handle(self):
        from io import BytesIO
        from unittest.mock import patch
        from django.http import FileResponse
        rid = self.resources[Resource.Visibility.CLASS_VISIBLE]
        stream = BytesIO(b"private-sentinel")

        def revoke(handle, **kwargs):
            ClassMembership.objects.filter(
                classroom=self.classroom, user=self.student,
            ).update(status=ClassMembership.Status.PAUSED)
            return FileResponse(handle, **kwargs)

        with patch("django.db.models.fields.files.FieldFile.open", return_value=stream), \
                patch("classrooms.private_storage.FileResponse", side_effect=revoke):
            denied = self.api_student.get(f"/api/resources/{rid}/file/")
        self.assertEqual(denied.status_code, 403)
        self.assertFalse(denied.streaming)
        self.assertTrue(stream.closed)
        self.assertNotIn(b"private-sentinel", denied.content)

    def test_live_only_preview_denied_when_presentation_ends(self):
        from unittest.mock import patch
        from teaching.models import TeachingSession
        rid = self.resources[Resource.Visibility.PRESENT_ONLY]
        lesson = TeachingSession.objects.create(
            classroom=self.classroom, started_by=self.owner,
            mode=TeachingSession.Mode.CLASSROOM,
            current_stage={"mode": "resource", "resource_id": rid, "follow_enabled": True},
        )

        def end(_):
            TeachingSession.objects.filter(pk=lesson.pk).update(status=TeachingSession.Status.ENDED)
            return {"kind": "pdf", "name": "private-sentinel"}

        with patch("classrooms.views.resource_preview_manifest", side_effect=end) as prepare:
            denied = self.api_student.get(f"/api/resources/{rid}/preview/")
        prepare.assert_called_once()
        self.assertEqual(denied.status_code, 403)
        self.assertNotIn(b"private-sentinel", denied.content)

    def test_preview_rejects_replaced_registration_and_disabled_account(self):
        from unittest.mock import patch
        from classrooms.models import ResourceAsset
        rid = self.resources[Resource.Visibility.CLASS_VISIBLE]
        resource = Resource.objects.get(pk=rid)

        def replace(_):
            ResourceAsset.objects.filter(pk=resource.asset_id).update(file="resource-assets/replaced.pdf")
            return {"kind": "pdf", "name": "private-sentinel"}

        with patch("classrooms.views.resource_preview_manifest", side_effect=replace):
            denied = self.api_student.get(f"/api/resources/{rid}/preview/")
        self.assertEqual(denied.status_code, 404)
        self.assertNotIn(b"private-sentinel", denied.content)

        def disable(_):
            User.objects.filter(pk=self.student.pk).update(is_active=False)
            return {"kind": "pdf", "name": "private-sentinel"}

        with patch("classrooms.views.resource_preview_manifest", side_effect=disable):
            denied = self.api_student.get(f"/api/resources/{rid}/preview/")
        self.assertEqual(denied.status_code, 403)
        self.assertNotIn(b"private-sentinel", denied.content)
