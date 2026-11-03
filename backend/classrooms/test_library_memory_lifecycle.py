"""Full teacher-to-learner PDF Class Memory lifecycle in disposable test storage.

This is a real Django API integration test using distinct authenticated users.
It does not read accounts, files, or PostgreSQL data from a running deployment.
"""

import io
import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from pypdf import PdfWriter
from rest_framework.test import APIClient, APITestCase

from authenticate.models import TeachingEntitlement, User
from classrooms.models import Classroom, ClassMembership, Resource, ResourceAsset
from teaching.models import ClassMemory


class LibraryMemoryAccessLifecycleTests(APITestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(temporary.cleanup)
        override = override_settings(MEDIA_ROOT=temporary.name)
        override.enable()
        self.addCleanup(override.disable)

        self.teacher = User.objects.create_user(
            username="lifecycle-teacher", email="lifecycle-teacher@example.test",
            password="Disposable-Account-7!",
        )
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        self.student = User.objects.create_user(
            username="lifecycle-student", email="lifecycle-student@example.test",
            password="Disposable-Account-7!",
        )
        self.outsider = User.objects.create_user(
            username="lifecycle-outsider", email="lifecycle-outsider@example.test",
            password="Disposable-Account-7!",
        )
        self.classroom = Classroom.objects.create(
            name="Saved PDF Classroom", created_by=self.teacher,
        )
        ClassMembership.objects.create(
            classroom=self.classroom, user=self.teacher,
            role=ClassMembership.Role.TEACHER,
        )
        self.membership = ClassMembership.objects.create(
            classroom=self.classroom, user=self.student,
            role=ClassMembership.Role.STUDENT,
        )
        self.teacher_api = APIClient()
        self.teacher_api.force_login(self.teacher)
        self.student_api = APIClient()
        self.student_api.force_login(self.student)
        self.outsider_api = APIClient()
        self.outsider_api.force_login(self.outsider)

    def assert_code(self, response, code):
        self.assertEqual(response.status_code, code, getattr(response, "data", None))
        return response

    def test_pdf_upload_persisted_ink_privacy_revocation_and_replay(self):
        writer = PdfWriter()
        writer.add_blank_page(width=612, height=792)
        buffer = io.BytesIO()
        writer.write(buffer)
        original_pdf = buffer.getvalue()

        uploaded = self.assert_code(self.teacher_api.post(
            "/api/library/assets/",
            {"file": SimpleUploadedFile(
                "classroom-proof.pdf", original_pdf, content_type="application/pdf",
            )},
            format="multipart",
        ), 201)
        asset = ResourceAsset.objects.get(pk=uploaded.data["id"])
        asset_url = f"/api/library/assets/{asset.id}/"
        self.assert_code(self.outsider_api.delete(asset_url), 404)
        self.assert_code(self.student_api.delete(asset_url), 404)
        self.assertEqual(self.student_api.get("/api/library/assets/").data, [])

        resource = self.assert_code(self.teacher_api.post(
            f"/api/classes/{self.classroom.id}/resources/",
            {
                "name": "Class PDF with saved pen strokes",
                "kind": "pdf", "asset_id": str(asset.id),
                "visibility": "class-visible",
            },
            format="json",
        ), 201)
        rid = resource.data["id"]
        file_url = f"/api/resources/{rid}/file/"
        preview_url = f"/api/resources/{rid}/preview/"
        self.assert_code(self.teacher_api.delete(asset_url), 409)

        # The student gets only the explicitly class-visible file; a stranger
        # does not get it even if they know the UUID.
        view = self.assert_code(self.student_api.get(file_url), 200)
        self.assertEqual(b"".join(view.streaming_content), original_pdf)
        self.assertEqual(view["Cache-Control"], "private, no-store")
        self.assert_code(self.student_api.get(preview_url), 200)
        self.assert_code(self.outsider_api.get(file_url), 403)
        self.assert_code(self.outsider_api.get(preview_url), 403)

        started = self.assert_code(self.teacher_api.post(
            f"/api/classes/{self.classroom.id}/teaching-sessions/",
            {"mode": "classroom"}, format="json",
        ), 201)
        sid = started.data["id"]
        moment_url = f"/api/teaching-sessions/{sid}/moments/"
        annotation_url = f"/api/teaching-sessions/{sid}/annotations/"
        ink = [{
            "id": "preserved-proof-ink",
            "tool": "pen",
            "color": "#D92D20",
            "width": 6,
            "opacity": 0.9,
            "points": [{"x": 120, "y": 210}, {"x": 410, "y": 320}],
        }]

        self.assert_code(self.teacher_api.post(
            moment_url, {
                "kind": "resource", "resource_id": str(rid),
                "resource_position": 1, "client_key": "saved-pdf-visit",
            }, format="json",
        ), 201)
        self.assert_code(self.teacher_api.put(
            annotation_url, {
                "target_kind": "resource", "resource_id": str(rid),
                "resource_position": 1, "expected_revision": 0,
                "strokes": ink,
            }, format="json",
        ), 200)
        self.assert_code(self.student_api.put(annotation_url, {
            "target_kind": "resource", "resource_id": str(rid),
            "resource_position": 1, "strokes": [],
        }, format="json"), 403)

        saved = self.assert_code(self.teacher_api.post(
            f"/api/teaching-sessions/{sid}/end/",
            {"title": "Persisted PDF pen lesson"}, format="json",
        ), 201)
        mid = saved.data["id"]
        memory_url = f"/api/memories/{mid}/"
        self.assertEqual(ClassMemory.objects.filter(pk=mid).count(), 1)

        teacher_memory = self.assert_code(self.teacher_api.get(memory_url), 200)
        learner_memory = self.assert_code(self.student_api.get(memory_url), 200)
        self.assertEqual(teacher_memory.data["snapshot"]["annotations"][0]["strokes"], ink)
        self.assertEqual(learner_memory.data["snapshot"]["annotations"][0]["strokes"], ink)
        self.assertEqual(
            learner_memory.data["snapshot"]["trace"][0]["resource"]["id"], str(rid),
        )
        self.assert_code(self.outsider_api.get(memory_url), 403)
        self.assert_code(self.teacher_api.delete(f"/api/resources/{rid}/"), 409)
        self.assert_code(self.teacher_api.delete(asset_url), 409)

        # Changing student visibility must fail closed for ALL replay surfaces,
        # without modifying immutable teacher ink or the private original.
        self.assert_code(self.teacher_api.patch(
            f"/api/resources/{rid}/",
            {"visibility": "teacher-private"}, format="json",
        ), 200)
        self.assert_code(self.student_api.get(file_url), 403)
        self.assert_code(self.student_api.get(preview_url), 403)
        self.assert_code(self.student_api.get(memory_url), 404)
        hidden_list = self.assert_code(self.student_api.get(
            f"/api/classes/{self.classroom.id}/memories/",
        ), 200)
        self.assertEqual(hidden_list.data, [])
        self.assertEqual(
            self.assert_code(self.teacher_api.get(memory_url), 200)
            .data["snapshot"]["annotations"][0]["strokes"], ink,
        )

        # Re-sharing can restore access to the same committed bytes/ink,
        # but a paused student must lose both replay and document access.
        self.assert_code(self.teacher_api.patch(
            f"/api/resources/{rid}/",
            {"visibility": "class-visible"}, format="json",
        ), 200)
        self.assertEqual(
            self.assert_code(self.student_api.get(memory_url), 200)
            .data["snapshot"]["annotations"][0]["strokes"], ink,
        )
        self.membership.status = ClassMembership.Status.PAUSED
        self.membership.save(update_fields=["status"])
        self.assert_code(self.student_api.get(memory_url), 403)
        self.assert_code(self.student_api.get(file_url), 403)
        self.assert_code(self.student_api.get(preview_url), 403)
        self.assert_code(self.student_api.get(
            f"/api/classes/{self.classroom.id}/memories/",
        ), 403)
        self.assert_code(self.teacher_api.get(memory_url), 200)
        self.assertTrue(asset.file.storage.exists(asset.file.name))
        self.assertEqual(
            Resource.objects.filter(pk=rid, asset_id=asset.id).count(), 1,
        )
