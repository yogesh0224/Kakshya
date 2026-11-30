"""Class Memory bulk-authorization regression: SQL count and current ACLs."""
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APITestCase

from authenticate.models import User
from classrooms.models import Classroom, ClassMembership, Resource
from .models import ClassMemory, TeachingSession


class ClassMemoryBatchAuthorizationTests(APITestCase):
    def setUp(self):
        self.teacher = User.objects.create_user(
            username="batch-owner", email="batch-owner@example.test",
            password="Test-Only-71!",
        )
        self.other_teacher = User.objects.create_user(
            username="batch-coteacher", email="batch-coteacher@example.test",
            password="Test-Only-71!",
        )
        self.learner = User.objects.create_user(
            username="batch-learner", email="batch-learner@example.test",
            password="Test-Only-71!",
        )
        self.room = Classroom.objects.create(
            name="Batch Permissions", created_by=self.teacher,
        )
        for user, role in (
            (self.teacher, ClassMembership.Role.TEACHER),
            (self.other_teacher, ClassMembership.Role.TEACHER),
            (self.learner, ClassMembership.Role.STUDENT),
        ):
            ClassMembership.objects.create(classroom=self.room, user=user, role=role)
        self.public = Resource.objects.create(
            classroom=self.room, uploaded_by=self.teacher, name="Public lesson",
            kind=Resource.Kind.PDF, visibility=Resource.Visibility.CLASS_VISIBLE,
        )
        self.private = Resource.objects.create(
            classroom=self.room, uploaded_by=self.teacher, name="Owner private",
            kind=Resource.Kind.PDF, visibility=Resource.Visibility.TEACHER_PRIVATE,
        )
        self.foreign = Resource.objects.create(
            classroom=self.room, uploaded_by=self.other_teacher, name="Foreign teacher",
            kind=Resource.Kind.PDF, visibility=Resource.Visibility.CLASS_VISIBLE,
        )
        self.route = f"/api/classes/{self.room.id}/memories/"
        self.client.force_login(self.teacher)

    def make_memory(self, index, include_public=True):
        session = TeachingSession.objects.create(
            classroom=self.room, started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
            status=TeachingSession.Status.ENDED,
        )
        sources = [self.private, self.foreign]
        if include_public:
            sources.insert(0, self.public)
        snapshot = {
            "schema_version": 1,
            "started_at": "2026-11-03T05:00:00+00:00",
            "ended_at": "2026-11-03T05:50:00+00:00",
            "trace": [
                {
                    "kind": "resource", "client_key": f"moment-{index}-{n}",
                    "resource": {"id": str(r.id), "name": r.name, "kind": "pdf", "position": 1},
                    "strokes_snapshot": [{"text": f"ink:{r.name}"}],
                }
                for n, r in enumerate(sources)
            ],
            "annotations": [
                {
                    "target_kind": "resource", "target_key": f"resource:{r.id}:1",
                    "resource_id": str(r.id), "strokes": [{"text": f"ink:{r.name}"}],
                }
                for r in sources
            ],
            "whiteboards": [],
        }
        return ClassMemory.objects.create(
            classroom=self.room, session=session, committed_by=self.teacher,
            title=f"Class note {index}", snapshot=snapshot,
        )

    def count_and_list(self):
        with CaptureQueriesContext(connection) as captured:
            response = self.client.get(self.route)
        self.assertEqual(response.status_code, 200)
        return response, len(captured)

    def test_teacher_batch_keeps_foreign_material_private_and_query_count_flat(self):
        self.make_memory(0)
        first, small_queries = self.count_and_list()
        self.assertEqual(len(first.data), 1)
        for index in range(1, 12):
            self.make_memory(index)
        many, large_queries = self.count_and_list()
        self.assertEqual(len(many.data), 12)
        self.assertLessEqual(large_queries, small_queries + 2)
        self.assertIn("Owner private", str(many.data))
        self.assertNotIn("Foreign teacher", str(many.data))
        self.assertNotIn("ink:Foreign teacher", str(many.data))
        individual = self.client.get("/api/memories/" + many.data[0]["id"] + "/")
        self.assertEqual(individual.status_code, 200)
        self.assertEqual(many.data[0]["snapshot"], individual.data["snapshot"])

        self.client.force_login(self.other_teacher)
        self.assertEqual(self.client.get(self.route).data, [])

    def test_student_batch_respects_revocation_and_hides_private_only_lessons(self):
        self.make_memory(0, include_public=False)
        self.make_memory(1)
        self.client.force_login(self.learner)
        response, before_queries = self.count_and_list()
        self.assertEqual(len(response.data), 2)
        self.assertNotIn("Owner private", str(response.data))
        self.assertNotIn("ink:Owner private", str(response.data))
        self.assertIn("Public lesson", str(response.data))
        self.assertIn("Foreign teacher", str(response.data))
        for index in range(2, 12):
            self.make_memory(index)
        many, after_queries = self.count_and_list()
        self.assertEqual(len(many.data), 12)
        self.assertLessEqual(after_queries, before_queries + 2)

        Resource.objects.filter(id=self.public.id).update(
            visibility=Resource.Visibility.TEACHER_PRIVATE,
        )
        Resource.objects.filter(id=self.foreign.id).update(
            visibility=Resource.Visibility.TEACHER_PRIVATE,
        )
        revoked, _ = self.count_and_list()
        self.assertEqual(revoked.data, [])
        self.assertNotIn("Public lesson", str(revoked.data))
        self.assertNotIn("Foreign teacher", str(revoked.data))


    def test_teacher_annotation_only_and_legacy_references_checked_on_list_and_detail(self):
        memory = self.make_memory(0)
        owned = {"target_kind": "resource", "resource_id": str(self.private.pk),
                 "strokes": [{"text": "owned annotation only"}]}
        foreign = {"resource_id": str(self.foreign.pk), "strokes": [{"text": "foreign annotation only"}]}
        legacy = {"kind": "resource", "resourceId": str(self.foreign.pk), "strokes_snapshot": [{"text": "foreign legacy"}]}
        memory.snapshot = {
            "schema_version": 1, "trace": [legacy, {"kind": "resource", "resourceId": "bad-id"}],
            "annotations": [owned, foreign], "whiteboards": [],
        }
        memory.save(update_fields=["snapshot"])
        listing = self.client.get(self.route)
        detail = self.client.get(f"/api/memories/{memory.pk}/")
        self.assertEqual(listing.status_code, 200)
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(listing.data[0]["snapshot"], detail.data["snapshot"])
        self.assertEqual(detail.data["snapshot"]["trace"], [])
        self.assertEqual(detail.data["snapshot"]["annotations"], [owned])
        self.assertNotIn("foreign annotation only", str(listing.data))
        self.assertNotIn("foreign legacy", str(detail.data))
