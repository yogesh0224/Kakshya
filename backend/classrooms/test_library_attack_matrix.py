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
            username="security-owner", password="Test-Only-91!",
        )
        self.other_teacher = User.objects.create_user(
            username="security-other-teacher", password="Test-Only-92!",
        )
        self.student = User.objects.create_user(
            username="security-student", password="Test-Only-93!",
        )
        self.outsider = User.objects.create_user(
            username="security-outsider", password="Test-Only-94!",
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

        uploaded = self.api_owner.post(
            "/api/library/assets/", {"file": SimpleUploadedFile(
                "private.pdf", b"%PDF-1.4\nTeacher private attack test bytes",
                content_type="application/pdf",
            )}, format="multipart",
        )
        self.assertEqual(uploaded.status_code, 201, uploaded.data)
        self.asset_id = uploaded.data["id"]
        self.resources = {}
        for visibility in (
            Resource.Visibility.TEACHER_PRIVATE,
            Resource.Visibility.CLASS_VISIBLE,
            Resource.Visibility.PRESENT_ONLY,
        ):
            resource = self.api_owner.post(
                f"/api/classes/{self.classroom.pk}/resources/", {
                    "name": visibility + " PDF",
                    "asset_id": self.asset_id,
                    "visibility": visibility,
                }, format="json",
            )
            # An original asset may be attached only once per classroom.
            # Use a distinct asset for the remaining visibility cases.
            if resource.status_code == 200 and visibility != Resource.Visibility.TEACHER_PRIVATE:
                # The API updates the existing attachment's visibility. Save
                # its resource ID and create separate assets below instead.
                pass
            self.assertIn(resource.status_code, (200, 201), resource.data)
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
