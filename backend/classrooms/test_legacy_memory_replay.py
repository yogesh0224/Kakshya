"""End-to-end Django account/asset/lesson regressions for snapshot-only history.

Use real authenticated test teacher, learner, co-teacher, and outsider records
with a private temporary media directory. No owner accounts or databases.
"""

import io
import tempfile
from uuid import uuid4

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from pypdf import PdfWriter
from rest_framework.test import APIClient, APITestCase

from authenticate.models import TeachingEntitlement, User
from classrooms.memory_references import _snapshot_mentions_resource
from classrooms.models import Classroom, ClassMembership, Resource, ResourceAsset
from teaching.models import ClassMemory, TeachingSession


class SnapshotOnlyClassMemoryRetentionTests(APITestCase):
    def setUp(self):
        media = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(media.cleanup)
        override = override_settings(MEDIA_ROOT=media.name)
        override.enable()
        self.addCleanup(override.disable)

        self.teacher = self.create_user("teacher")
        self.student = self.create_user("student")
        self.co_teacher = self.create_user("co-teacher")
        self.outsider = self.create_user("outsider")
        for person in (self.teacher, self.co_teacher):
            TeachingEntitlement.objects.create(user=person, enabled=True)

        self.classroom = Classroom.objects.create(name="Old ink replay", created_by=self.teacher)
        for user, role in (
            (self.teacher, ClassMembership.Role.TEACHER),
            (self.student, ClassMembership.Role.STUDENT),
            (self.co_teacher, ClassMembership.Role.TEACHER),
        ):
            ClassMembership.objects.create(classroom=self.classroom, user=user, role=role)

        output = io.BytesIO()
        writer = PdfWriter()
        writer.add_blank_page(width=612, height=792)
        writer.write(output)
        self.pdf_bytes = output.getvalue()

        self.asset = ResourceAsset.objects.create(
            uploaded_by=self.teacher, original_name="lesson.pdf",
            kind=ResourceAsset.Kind.PDF, size_bytes=len(self.pdf_bytes),
            file=SimpleUploadedFile("lesson.pdf", self.pdf_bytes, content_type="application/pdf"),
        )
        self.resource = Resource.objects.create(
            classroom=self.classroom, uploaded_by=self.teacher, asset=self.asset,
            name="Fractions — annotated PDF", kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.CLASS_VISIBLE,
        )
        self.ink = [
            {"id": "saved-stylus-1", "points": [{"x": 0.15, "y": 0.35}, {"x": 0.4, "y": 0.8}]}
        ]

    def create_user(self, label):
        return User.objects.create_user(
            username="legacy-" + label,
            email="legacy-" + label + "@example.test",
            password="Test-only-strong-75!",
        )

    def client_as(self, user):
        client = APIClient()
        client.force_login(user)
        return client

    def save_snapshot_only(self, snapshot):
        session = TeachingSession.objects.create(
            classroom=self.classroom, started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM, status=TeachingSession.Status.ENDED,
        )
        return ClassMemory.objects.create(
            classroom=self.classroom, session=session, committed_by=self.teacher,
            title="Saved before relational moment import", snapshot=snapshot,
        )

    def nested_snapshot(self):
        return {
            "schema_version": 1,
            "trace": [{
                "kind": "resource",
                "resource": {
                    "id": str(self.resource.id), "name": self.resource.name,
                    "kind": self.resource.kind, "position": 1,
                },
                "strokes_snapshot": self.ink,
            }],
            "annotations": [{
                "target_kind": "resource", "resource_id": str(self.resource.id),
                "resource_position": 1, "strokes": self.ink,
            }],
            "whiteboards": [],
        }

    def test_teacher_student_replay_preserves_pdf_ink_and_blocks_detach_or_asset_delete(self):
        memory = self.save_snapshot_only(self.nested_snapshot())
        self.assertFalse(memory.session.moments.exists(), "Exercise the missing FK edge")
        teacher = self.client_as(self.teacher)
        student = self.client_as(self.student)
        co_teacher = self.client_as(self.co_teacher)
        outsider = self.client_as(self.outsider)

        path = f"/api/memories/{memory.pk}/"
        for name, client in (("teacher", teacher), ("student", student)):
            with self.subTest(user=name):
                detail = client.get(path)
                self.assertEqual(detail.status_code, 200)
                self.assertEqual(detail.data["snapshot"]["trace"][0]["strokes_snapshot"], self.ink)
                self.assertEqual(detail.data["snapshot"]["annotations"][0]["strokes"], self.ink)
                file_response = client.get(f"/api/resources/{self.resource.pk}/file/")
                self.assertEqual(file_response.status_code, 200)
                self.assertEqual(b"".join(file_response.streaming_content), self.pdf_bytes)
                # Close the streamed file handle, not Django's response:
                # response.close() emits request_finished and closes the
                # surrounding APITestCase's transactional DB connection.
                stream = getattr(file_response, "file_to_stream", None)
                if stream is not None and hasattr(stream, "close"):
                    stream.close()
                preview = client.get(f"/api/resources/{self.resource.pk}/preview/")
                self.assertEqual(preview.status_code, 200)
                self.assertEqual(preview.data["page_count"], 1)

        self.assertEqual(student.get("/api/library/assets/").data, [])
        self.assertEqual(co_teacher.get(path).status_code, 404)
        self.assertEqual(co_teacher.get(f"/api/resources/{self.resource.pk}/file/").status_code, 403)
        self.assertEqual(co_teacher.get(f"/api/resources/{self.resource.pk}/preview/").status_code, 403)
        self.assertEqual(outsider.get(path).status_code, 403)
        self.assertEqual(outsider.get(f"/api/resources/{self.resource.pk}/file/").status_code, 403)
        self.assertEqual(student.delete(f"/api/resources/{self.resource.pk}/").status_code, 403)

        denied = teacher.delete(f"/api/resources/{self.resource.pk}/")
        self.assertEqual(denied.status_code, 409)
        self.assertEqual(denied.data["code"], "resource_in_saved_memory")
        self.assertEqual(
            teacher.delete(f"/api/library/assets/{self.asset.pk}/").status_code, 409
        )
        self.assertTrue(Resource.objects.filter(pk=self.resource.pk).exists())
        self.assertTrue(ResourceAsset.objects.filter(pk=self.asset.pk).exists())
        self.assertTrue(self.asset.file.storage.exists(self.asset.file.name))
        memory.refresh_from_db()
        self.assertEqual(memory.snapshot, self.nested_snapshot())

    def test_snapshot_only_material_identity_cannot_be_rewritten_but_visibility_can(self):
        original_snapshot = self.nested_snapshot()
        memory = self.save_snapshot_only(original_snapshot)
        teacher = self.client_as(self.teacher)
        student = self.client_as(self.student)

        alternative = ResourceAsset.objects.create(
            uploaded_by=self.teacher, original_name="other.pdf",
            kind=ResourceAsset.Kind.PDF, size_bytes=len(self.pdf_bytes),
            file=SimpleUploadedFile("other.pdf", self.pdf_bytes, content_type="application/pdf"),
        )
        path = f"/api/resources/{self.resource.pk}/"
        for change, error in (
            ({"asset_id": str(alternative.pk)}, "asset_id"),
            ({"source_url": "https://example.test/replace"}, "source_url"),
            ({"kind": Resource.Kind.IMAGE}, "kind"),
        ):
            with self.subTest(change=change):
                response = teacher.patch(path, change, format="json")
                self.assertEqual(response.status_code, 400)
                self.assertIn(error, response.data)

        renamed = teacher.patch(path, {"name": "Renamed without changing bytes"}, format="json")
        self.assertEqual(renamed.status_code, 200)
        hidden = teacher.patch(
            path, {"visibility": Resource.Visibility.TEACHER_PRIVATE}, format="json"
        )
        self.assertEqual(hidden.status_code, 200)

        self.assertEqual(student.get(f"/api/memories/{memory.pk}/").status_code, 404)
        self.assertEqual(student.get(f"/api/resources/{self.resource.pk}/file/").status_code, 403)
        self.assertEqual(student.get(f"/api/resources/{self.resource.pk}/preview/").status_code, 403)
        teacher_memory = teacher.get(f"/api/memories/{memory.pk}/")
        self.assertEqual(teacher_memory.status_code, 200)
        self.assertEqual(teacher_memory.data["snapshot"]["trace"][0]["strokes_snapshot"], self.ink)

        restored = teacher.patch(
            path, {"visibility": Resource.Visibility.CLASS_VISIBLE}, format="json"
        )
        self.assertEqual(restored.status_code, 200)
        student_detail = student.get(f"/api/memories/{memory.pk}/")
        self.assertEqual(student_detail.status_code, 200)
        self.assertEqual(student_detail.data["snapshot"]["trace"][0]["strokes_snapshot"], self.ink)
        self.resource.refresh_from_db()
        memory.refresh_from_db()
        self.assertEqual(self.resource.asset_id, self.asset.pk)
        self.assertEqual(memory.snapshot, original_snapshot)

    def test_legacy_camel_snake_and_annotation_only_references_block_detach(self):
        for variant in (
            {"trace": [{"kind": "resource", "resourceId": str(self.resource.pk)}]},
            {"trace": [{"kind": "resource", "resource_id": str(self.resource.pk)}]},
            {"annotations": [{
                "target_kind": "resource", "resource_id": str(self.resource.pk),
                "strokes": self.ink,
            }]},
        ):
            with self.subTest(variant=variant):
                memory = self.save_snapshot_only(variant)
                teacher = self.client_as(self.teacher)
                denied = teacher.delete(f"/api/resources/{self.resource.pk}/")
                self.assertEqual(denied.status_code, 409)
                self.assertTrue(Resource.objects.filter(pk=self.resource.pk).exists())
                memory.delete()

        self.assertTrue(_snapshot_mentions_resource(self.nested_snapshot(), str(self.resource.pk)))
        self.assertFalse(_snapshot_mentions_resource(
            {"trace": [{"kind": "resource", "resource": {"id": str(uuid4())}}]},
            str(self.resource.pk),
        ))

    def test_unused_resource_can_still_be_detached_and_original_removed(self):
        teacher = self.client_as(self.teacher)
        unrelated_id = str(uuid4())
        self.save_snapshot_only({
            "trace": [{"kind": "resource", "resource": {"id": unrelated_id}}],
        })
        with self.captureOnCommitCallbacks(execute=True):
            detached = teacher.delete(f"/api/resources/{self.resource.pk}/")
            removed = teacher.delete(f"/api/library/assets/{self.asset.pk}/")
        self.assertEqual(detached.status_code, 204)
        self.assertEqual(removed.status_code, 204)
        self.assertFalse(self.asset.file.storage.exists(self.asset.file.name))
