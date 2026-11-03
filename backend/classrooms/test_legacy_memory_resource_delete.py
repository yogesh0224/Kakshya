"""Legacy Class Memory references must protect original files on detach.

Ordinary TeachingMoment foreign keys are PROTECTed; imported/older snapshot
JSON may be the *only* reference. These tests exercise the actual DELETE API
against disposable Django test databases and temporary private storage.
"""

import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APITestCase

from authenticate.models import User
from classrooms.models import Classroom, ClassMembership, Resource, ResourceAsset
from classrooms.views import resource_in_saved_memory_snapshot
from teaching.models import ClassMemory, TeachingSession


class LegacyClassMemoryResourceProtectionTests(APITestCase):
    def setUp(self):
        media = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(media.cleanup)
        storage = override_settings(MEDIA_ROOT=media.name)
        storage.enable()
        self.addCleanup(storage.disable)

        self.owner = User.objects.create_user(
            username="archive-owner", email="archive-owner@example.test",
            password="Disposable-Test-71!",
        )
        self.other = User.objects.create_user(
            username="archive-outsider", email="archive-outsider@example.test",
            password="Disposable-Test-71!",
        )
        self.classroom = Classroom.objects.create(
            name="Old PDF Memory", created_by=self.owner,
        )
        ClassMembership.objects.create(
            classroom=self.classroom, user=self.owner,
            role=ClassMembership.Role.TEACHER,
        )
        self.asset = ResourceAsset.objects.create(
            uploaded_by=self.owner, original_name="old-class-notes.pdf",
            kind=ResourceAsset.Kind.PDF,
            file=SimpleUploadedFile(
                "old-class-notes.pdf", b"%PDF-1.4 legacy original",
                content_type="application/pdf",
            ),
            size_bytes=24,
        )
        self.resource = Resource.objects.create(
            classroom=self.classroom, uploaded_by=self.owner,
            name="Historical PDF", kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.CLASS_VISIBLE, asset=self.asset,
        )
        self.url = f"/api/resources/{self.resource.id}/"
        self.client.force_login(self.owner)

    def memory(self, *, snapshot, classroom=None):
        classroom = classroom or self.classroom
        session = TeachingSession.objects.create(
            classroom=classroom, started_by=self.owner,
            mode=TeachingSession.Mode.CLASSROOM,
            status=TeachingSession.Status.ENDED,
        )
        return ClassMemory.objects.create(
            classroom=classroom, session=session, committed_by=self.owner,
            title="Older preserved lesson", snapshot=snapshot,
        )

    def test_json_only_resource_trace_blocks_detach_and_original_deletion(self):
        memory = self.memory(snapshot={
            "trace": [{"kind": "resource", "resource": {
                "id": str(self.resource.id), "name": "Historical PDF",
                "kind": "pdf", "position": 1,
            }}],
            "annotations": [{
                "target_kind": "resource", "resource_id": str(self.resource.id),
                "strokes": [{
                    "id": "preexisting-ink", "tool": "pen",
                    "points": [{"x": 10, "y": 20}, {"x": 20, "y": 40}],
                }],
            }],
        })
        self.assertFalse(session_has_fk_moment(memory))
        self.assertTrue(resource_in_saved_memory_snapshot(self.resource))

        refused = self.client.delete(self.url)
        self.assertEqual(refused.status_code, 409)
        self.assertEqual(refused.data["code"], "resource_used_in_class_memory")
        self.assertEqual(self.client.delete(
            f"/api/library/assets/{self.asset.id}/",
        ).status_code, 409)
        self.assertTrue(self.asset.file.storage.exists(self.asset.file.name))

        saved = self.client.get(f"/api/memories/{memory.id}/")
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(
            saved.data["snapshot"]["annotations"][0]["strokes"][0]["id"],
            "preexisting-ink",
        )
        self.assertEqual(self.client.patch(
            self.url, {"visibility": "teacher-private"}, format="json",
        ).status_code, 200)
        memory.refresh_from_db()
        self.assertEqual(memory.snapshot["trace"][0]["resource"]["id"],
                         str(self.resource.id))
        self.assertTrue(Resource.objects.filter(pk=self.resource.pk).exists())

    def test_legacy_flattened_trace_and_annotation_only_reference(self):
        for snapshot in (
            {"trace": [{"kind": "resource", "resourceId": str(self.resource.id)}]},
            {"trace": [{"kind": "resource", "resource_id": str(self.resource.id)}]},
            {"trace": [], "annotations": [{"resource_id": str(self.resource.id),
                                           "strokes": [{"id": "old-marker"}]}]},
        ):
            item = self.memory(snapshot=snapshot)
            try:
                self.assertTrue(resource_in_saved_memory_snapshot(self.resource))
                self.assertEqual(self.client.delete(self.url).status_code, 409)
            finally:
                item.delete()
        self.assertTrue(Resource.objects.filter(pk=self.resource.pk).exists())

    def test_other_class_history_does_not_block_unreferenced_detach(self):
        other_class = Classroom.objects.create(name="Independent", created_by=self.owner)
        self.memory(
            classroom=other_class,
            snapshot={"trace": [{"kind": "resource",
                                 "resource": {"id": str(self.resource.id)}}]},
        )
        self.assertFalse(resource_in_saved_memory_snapshot(self.resource))
        deleted = self.client.delete(self.url)
        self.assertEqual(deleted.status_code, 204)
        self.assertFalse(Resource.objects.filter(pk=self.resource.pk).exists())
        # An unattached Library original is independent and remains available.
        self.assertTrue(ResourceAsset.objects.filter(pk=self.asset.pk).exists())
        self.assertTrue(self.asset.file.storage.exists(self.asset.file.name))

    def test_postgresql_history_guard_is_single_scoped_exists_query(self):
        if connection.vendor != "postgresql":
            self.skipTest("JSONB query-count contract is PostgreSQL-specific")
        for index in range(25):
            self.memory(snapshot={"trace": [{
                "kind": "whiteboard", "whiteboard": {"id": f"board-{index}"},
            }]})
        with CaptureQueriesContext(connection) as queries:
            self.assertFalse(resource_in_saved_memory_snapshot(self.resource))
        self.assertEqual(len(queries), 1)
        self.assertIn("classroom_id", queries[0]["sql"])


def session_has_fk_moment(memory):
    return memory.session.moments.filter(resource_id__isnull=False).exists()
