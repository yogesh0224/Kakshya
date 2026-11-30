"""Regression coverage ported from the old legacy-memory-delete branch.

A saved lesson can refer to a file solely through JSON, without any
TeachingMoment foreign key. Even pre-target_kind annotation records must
protect the original from detach and Library cleanup.

Database tests are intended only for isolated disposable Django test DBs.
"""
import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.test import SimpleTestCase, override_settings
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APITestCase

from authenticate.models import User
from classrooms.memory_references import (
    _snapshot_mentions_resource, resource_in_committed_snapshot,
)
from classrooms.models import Classroom, ClassMembership, Resource, ResourceAsset
from teaching.models import ClassMemory, TeachingSession


class LegacyMemoryReferenceParsingTests(SimpleTestCase):
    def test_annotation_only_legacy_record_without_kind_is_protected(self):
        rid = "12121212-1212-4212-8212-121212121212"
        for annotation in (
            {"resource_id": rid, "strokes": [{"id": "ink"}]},
            {"target_kind": "resource", "resource_id": rid, "strokes": []},
        ):
            with self.subTest(annotation=annotation):
                self.assertTrue(_snapshot_mentions_resource(
                    {"trace": [], "annotations": [annotation]}, rid,
                ))

    def test_trace_shapes_match_only_resource_events_and_exact_ids(self):
        rid = "12121212-1212-4212-8212-121212121212"
        for trace in (
            [{"kind": "resource", "resource": {"id": rid}}],
            [{"kind": "resource", "resourceId": rid}],
            [{"kind": "resource", "resource_id": rid}],
        ):
            with self.subTest(trace=trace):
                self.assertTrue(_snapshot_mentions_resource(
                    {"trace": trace, "annotations": []}, rid,
                ))
        self.assertFalse(_snapshot_mentions_resource({
            "trace": [{"kind": "whiteboard", "resource_id": rid}],
            "annotations": [{"resource_id": "other-resource-id"}],
        }, rid))
        self.assertFalse(_snapshot_mentions_resource({
            "trace": [{"kind": "resource", "resource": {"id": "other-id"}}],
            "annotations": [],
        }, rid))
        self.assertFalse(_snapshot_mentions_resource(None, rid))


class LegacyMemoryDeleteApiTests(APITestCase):
    def setUp(self):
        media_dir = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(media_dir.cleanup)
        media_override = override_settings(MEDIA_ROOT=media_dir.name)
        media_override.enable()
        self.addCleanup(media_override.disable)

        self.teacher = User.objects.create_user(
            username="legacy-annotation-owner",
            email="legacy-annotation-owner@example.test",
            password="Test-Only-71!",
        )
        self.classroom = Classroom.objects.create(
            name="Legacy recorded lesson", created_by=self.teacher,
        )
        ClassMembership.objects.create(
            classroom=self.classroom, user=self.teacher,
            role=ClassMembership.Role.TEACHER,
        )
        self.asset = ResourceAsset.objects.create(
            uploaded_by=self.teacher, original_name="saved-lesson.pdf",
            kind=ResourceAsset.Kind.PDF,
            file=SimpleUploadedFile(
                "saved-lesson.pdf", b"%PDF-1.4 legacy test content",
                content_type="application/pdf",
            ),
            size_bytes=28,
        )
        self.resource = Resource.objects.create(
            classroom=self.classroom, uploaded_by=self.teacher,
            name="Original saved lesson", kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.CLASS_VISIBLE, asset=self.asset,
        )
        self.url = f"/api/resources/{self.resource.id}/"
        self.client.force_login(self.teacher)

    def memory(self, snapshot, classroom=None):
        classroom = classroom or self.classroom
        session = TeachingSession.objects.create(
            classroom=classroom, started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
            status=TeachingSession.Status.ENDED,
        )
        return ClassMemory.objects.create(
            classroom=classroom, session=session,
            committed_by=self.teacher, title="Previously recorded",
            snapshot=snapshot,
        )

    def test_annotation_only_legacy_memory_blocks_detach_and_file_delete(self):
        memory = self.memory({
            "trace": [],
            "annotations": [{
                "resource_id": str(self.resource.id),
                "strokes": [{"id": "historical-ink"}],
            }],
        })
        self.assertFalse(memory.session.moments.filter(resource_id__isnull=False).exists())
        self.assertTrue(resource_in_committed_snapshot(self.resource))

        blocked = self.client.delete(self.url)
        self.assertEqual(blocked.status_code, 409)
        self.assertEqual(blocked.data["code"], "resource_in_saved_memory")
        asset_blocked = self.client.delete(f"/api/library/assets/{self.asset.id}/")
        self.assertEqual(asset_blocked.status_code, 409)
        self.assertTrue(Resource.objects.filter(pk=self.resource.pk).exists())
        self.assertTrue(self.asset.file.storage.exists(self.asset.file.name))

        changed = self.client.patch(
            self.url, {"visibility": Resource.Visibility.TEACHER_PRIVATE},
            format="json",
        )
        self.assertEqual(changed.status_code, 200)

    def test_legacy_flattened_trace_ids_protect_original(self):
        rid = str(self.resource.id)
        for trace in (
            [{"kind": "resource", "resourceId": rid}],
            [{"kind": "resource", "resource_id": rid}],
            [{"kind": "resource", "resource": {"id": rid}}],
        ):
            with self.subTest(trace=trace):
                lesson = self.memory({"trace": trace})
                try:
                    self.assertTrue(resource_in_committed_snapshot(self.resource))
                    self.assertEqual(self.client.delete(self.url).status_code, 409)
                finally:
                    lesson.delete()
        self.assertTrue(Resource.objects.filter(pk=self.resource.pk).exists())

    def test_other_class_snapshot_does_not_block_this_class_resource(self):
        other = Classroom.objects.create(
            name="Unrelated history", created_by=self.teacher,
        )
        self.memory({
            "trace": [], "annotations": [{
                "resource_id": str(self.resource.id), "strokes": [],
            }],
        }, classroom=other)
        self.assertFalse(resource_in_committed_snapshot(self.resource))
        response = self.client.delete(self.url)
        self.assertEqual(response.status_code, 204)
        self.assertFalse(Resource.objects.filter(pk=self.resource.pk).exists())
        self.assertTrue(ResourceAsset.objects.filter(pk=self.asset.pk).exists())
        self.assertTrue(self.asset.file.storage.exists(self.asset.file.name))

    def test_postgresql_guard_uses_one_scoped_exists_query(self):
        if connection.vendor != "postgresql":
            self.skipTest("PostgreSQL-only JSONB query budget")
        for index in range(25):
            self.memory({"trace": [{
                "kind": "whiteboard", "whiteboard": {"id": f"board-{index}"},
            }]})
        with CaptureQueriesContext(connection) as queries:
            self.assertFalse(resource_in_committed_snapshot(self.resource))
        self.assertEqual(len(queries), 1)
        self.assertIn("classroom_id", queries[0]["sql"])


    def test_active_lesson_blocks_material_replacement_but_allows_visibility(self):
        session = TeachingSession.objects.create(
            classroom=self.classroom, started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
            status=TeachingSession.Status.ACTIVE,
        )
        replacement = ResourceAsset.objects.create(
            uploaded_by=self.teacher, original_name="replacement.pdf",
            kind=ResourceAsset.Kind.PDF, size_bytes=12,
            file=SimpleUploadedFile("replacement.pdf", b"%PDF-1.4 new"),
        )
        result = self.client.patch(self.url, {"asset_id": str(replacement.id)}, format="json")
        self.assertEqual(result.status_code, 400)
        self.assertIn("asset_id", result.data)
        self.resource.refresh_from_db()
        self.assertEqual(self.resource.asset_id, self.asset.id)
        self.assertEqual(self.client.patch(
            self.url, {"visibility": Resource.Visibility.TEACHER_PRIVATE}, format="json",
        ).status_code, 200)
        session.status = TeachingSession.Status.ENDED
        session.save(update_fields=["status"])
        self.assertEqual(self.client.patch(
            self.url, {"asset_id": str(replacement.id)}, format="json",
        ).status_code, 200)

    def test_native_annotation_only_reference_blocks_replacement_after_session_end(self):
        from teaching.models import AnnotationDocument
        session = TeachingSession.objects.create(
            classroom=self.classroom, started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
            status=TeachingSession.Status.ENDED,
        )
        AnnotationDocument.objects.create(
            session=session, target_kind="resource",
            target_key=f"resource:{self.resource.id}:1", resource=self.resource,
            resource_position=1, strokes=[],
        )
        result = self.client.patch(self.url, {"asset_id": None}, format="json")
        self.assertEqual(result.status_code, 400)
        self.assertIn("asset_id", result.data)
        self.resource.refresh_from_db()
        self.assertEqual(self.resource.asset_id, self.asset.id)

    def test_legacy_annotation_only_reference_blocks_replacement(self):
        self.memory({"trace": [], "annotations": [{"resource_id": str(self.resource.id)}]})
        result = self.client.patch(self.url, {"asset_id": None}, format="json")
        self.assertEqual(result.status_code, 400)
        self.assertIn("asset_id", result.data)
        self.resource.refresh_from_db()
        self.assertEqual(self.resource.asset_id, self.asset.id)
