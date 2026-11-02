"""Bounded Class Memory summaries: access control, cursor safety and query budget."""
from datetime import timedelta
from uuid import uuid4

from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APITestCase

from authenticate.models import User
from classrooms.models import Classroom, ClassMembership, Resource
from .models import ClassMemory, TeachingSession


class ClassMemorySummariesTests(APITestCase):
    def setUp(self):
        self.teacher = User.objects.create_user(
            username="summary-teacher", email="summary-teacher@example.test",
            password="Correct-Horse-71!",
        )
        self.student = User.objects.create_user(
            username="summary-student", email="summary-student@example.test",
            password="Correct-Horse-71!",
        )
        self.other = User.objects.create_user(
            username="summary-other", email="summary-other@example.test",
            password="Correct-Horse-71!",
        )
        self.classroom = Classroom.objects.create(
            name="History sample", subject="History", created_by=self.teacher,
        )
        for user, role in (
            (self.teacher, ClassMembership.Role.TEACHER),
            (self.student, ClassMembership.Role.STUDENT),
        ):
            ClassMembership.objects.create(
                classroom=self.classroom, user=user, role=role,
            )
        self.visible = Resource.objects.create(
            classroom=self.classroom, uploaded_by=self.teacher, name="Visible lesson",
            kind=Resource.Kind.PDF, visibility=Resource.Visibility.CLASS_VISIBLE,
        )
        self.private = Resource.objects.create(
            classroom=self.classroom, uploaded_by=self.teacher, name="Secret material",
            kind=Resource.Kind.PDF, visibility=Resource.Visibility.TEACHER_PRIVATE,
        )
        self.url = f"/api/classes/{self.classroom.id}/memories/?view=summary"
        self.client.force_login(self.teacher)

    def record(self, index, resource=None):
        resource = resource or self.visible
        session = TeachingSession.objects.create(
            classroom=self.classroom, started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
            status=TeachingSession.Status.ENDED,
        )
        snapshot = {
            "started_at": "2026-11-02T10:00:00+00:00",
            "ended_at": "2026-11-02T11:00:00+00:00",
            "teaching_mode": "classroom",
            "trace": [{
                "id": str(uuid4()),
                "kind": "resource",
                "client_key": f"moment-{index}",
                "resource": {
                    "id": str(resource.id), "name": resource.name,
                    "kind": "pdf", "position": 1,
                },
                "created_at": "2026-11-02T10:20:00+00:00",
                "strokes_snapshot": [{"points": "private-ink" * 1000}],
            }],
            "annotations": [{"strokes": ["private-ink" * 1000]}],
            "whiteboards": [],
        }
        return ClassMemory.objects.create(
            classroom=self.classroom, session=session,
            committed_by=self.teacher, title=f"Lesson {index}",
            snapshot=snapshot,
        )

    def test_keyset_pages_are_bounded_ordered_and_never_contain_ink(self):
        for index in range(24):
            self.record(index)
        with CaptureQueriesContext(connection) as queries:
            first = self.client.get(self.url)
        self.assertEqual(first.status_code, 200)
        self.assertLessEqual(len(queries), 7, "Query count must not grow with lessons")
        self.assertEqual(len(first.data["results"]), 20)
        self.assertTrue(first.data["next_cursor"])
        self.assertNotIn("private-ink", str(first.data))
        self.assertNotIn("strokes_snapshot", str(first.data))
        self.assertEqual(first.data["results"][0]["title"], "Lesson 23")
        second = self.client.get(self.url + "&cursor=" + first.data["next_cursor"])
        self.assertEqual(second.status_code, 200)
        self.assertEqual(len(second.data["results"]), 4)
        self.assertIsNone(second.data["next_cursor"])
        ids = [item["id"] for item in first.data["results"] + second.data["results"]]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertEqual(len(ids), 24)
        self.assertLess(len(str(first.data).encode()), 20000)
        legacy = self.client.get(f"/api/classes/{self.classroom.id}/memories/")
        self.assertEqual(legacy.status_code, 200)
        self.assertIn("private-ink", str(legacy.data))
        detail = self.client.get("/api/memories/" + ids[0] + "/")
        self.assertEqual(detail.status_code, 200)
        self.assertIn("private-ink", str(detail.data))

    def test_summary_redacts_private_material_and_excludes_private_only_student_history(self):
        allowed = self.record(1)
        hidden = self.record(2, self.private)
        self.client.force_login(self.student)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual([item["id"] for item in response.data["results"]], [str(allowed.id)])
        self.assertNotIn("Secret material", str(response.data))
        self.assertNotIn(str(self.private.id), str(response.data))
        self.assertNotIn("private-ink", str(response.data))
        self.client.force_login(self.other)
        self.assertEqual(self.client.get(self.url).status_code, 403)
        self.client.logout()
        self.assertIn(self.client.get(self.url).status_code, (401, 403))

        # A second teacher may join but never list another teacher's lessons.
        ClassMembership.objects.create(
            classroom=self.classroom, user=self.other, role=ClassMembership.Role.TEACHER,
        )
        self.client.force_login(self.other)
        self.assertEqual(self.client.get(self.url).data["results"], [])
        self.assertEqual(
            self.client.get("/api/memories/" + str(hidden.id) + "/").status_code, 404,
        )

    def test_student_pagination_skips_many_hidden_memories_without_a_count_leak(self):
        oldest_visible = self.record(0)
        for index in range(35):
            self.record(index + 1, self.private)
        newest_visible = self.record(100)
        self.client.force_login(self.student)
        first = self.client.get(self.url + "&page_size=1")
        self.assertEqual(first.status_code, 200)
        self.assertEqual(
            [item["id"] for item in first.data["results"]],
            [str(newest_visible.id)],
        )
        self.assertTrue(first.data["next_cursor"])
        self.assertNotIn("Secret material", str(first.data))
        second = self.client.get(
            self.url + "&page_size=1&cursor=" + first.data["next_cursor"],
        )
        self.assertEqual(second.status_code, 200)
        self.assertEqual(
            [item["id"] for item in second.data["results"]],
            [str(oldest_visible.id)],
        )
        self.assertIsNone(second.data["next_cursor"])
        self.assertNotIn("Secret material", str(second.data))

    def test_cursor_and_page_size_are_rejected_without_server_error(self):
        self.record(1)
        for query in (
            "&page_size=0", "&page_size=31", "&page_size=nope",
            "&cursor=not-a-cursor", "&cursor=%21%21%21",
        ):
            with self.subTest(query=query):
                response = self.client.get(self.url + query)
                self.assertEqual(response.status_code, 400)
