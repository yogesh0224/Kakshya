"""Bounded Class Memory history reads without weakening teacher privacy."""
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from authenticate.models import TeachingEntitlement, User
from classrooms.models import Classroom, ClassMembership
from .models import ClassMemory, TeachingSession


class MemoryHistoryPaginationTests(APITestCase):
    def setUp(self):
        self.teacher = User.objects.create_user(
            username="memory-page-teacher",
            email="memory-page-teacher@example.test",
            password="Test-Only-Memory-Page-42!",
        )
        self.co_teacher = User.objects.create_user(
            username="memory-page-second",
            email="memory-page-second@example.test",
            password="Test-Only-Memory-Page-42!",
        )
        self.student = User.objects.create_user(
            username="memory-page-student",
            email="memory-page-student@example.test",
            password="Test-Only-Memory-Page-42!",
        )
        for teacher in (self.teacher, self.co_teacher):
            TeachingEntitlement.objects.create(user=teacher, enabled=True)
        self.classroom = Classroom.objects.create(
            name="Class Memory Pages", created_by=self.teacher,
        )
        for user, role in (
            (self.teacher, ClassMembership.Role.TEACHER),
            (self.co_teacher, ClassMembership.Role.TEACHER),
            (self.student, ClassMembership.Role.STUDENT),
        ):
            ClassMembership.objects.create(
                classroom=self.classroom, user=user, role=role,
            )
        self.owned = [self.save_memory(self.teacher, str(i)) for i in range(3)]
        self.foreign = self.save_memory(self.co_teacher, "hidden-co-teacher")
        self.url = f"/api/classes/{self.classroom.id}/memories/"
        self.client.force_login(self.teacher)

    def save_memory(self, teacher, title):
        session = TeachingSession.objects.create(
            classroom=self.classroom, started_by=teacher,
            mode=TeachingSession.Mode.CLASSROOM,
            status=TeachingSession.Status.ENDED,
        )
        return ClassMemory.objects.create(
            session=session, classroom=self.classroom, committed_by=teacher,
            title=title,
            snapshot={
                "trace": [{
                    "kind": "whiteboard",
                    "whiteboard": {"id": "board-1", "name": "Teaching board"},
                }],
                "annotations": [],
                "whiteboards": [{"id": "board-1", "name": "Teaching board"}],
            },
        )

    def test_page_returns_bounded_full_snapshots_only_for_owner(self):
        first = self.client.get(self.url + "?view=page&page=1&limit=2")
        second = self.client.get(self.url + "?view=page&page=2&limit=2")
        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertEqual(len(first.data["results"]), 2)
        self.assertEqual(len(second.data["results"]), 1)
        self.assertTrue(first.data["has_more"])
        self.assertEqual(first.data["next_page"], 2)
        self.assertFalse(second.data["has_more"])
        self.assertIsNone(second.data["next_page"])
        all_rows = first.data["results"] + second.data["results"]
        self.assertEqual(
            {str(row["id"]) for row in all_rows},
            {str(memory.pk) for memory in self.owned},
        )
        self.assertTrue(all(row["snapshot"]["trace"] for row in all_rows))
        self.assertNotIn(str(self.foreign.pk), str(all_rows))
        self.assertEqual(first["Cache-Control"], "private, no-store")

    def test_legacy_array_and_snapshot_free_summary_still_work(self):
        legacy = self.client.get(self.url)
        self.assertEqual(legacy.status_code, status.HTTP_200_OK)
        self.assertIsInstance(legacy.data, list)
        self.assertEqual(len(legacy.data), 3)
        summary = self.client.get(self.url + "?view=summary&page=1&limit=2")
        self.assertEqual(summary.status_code, status.HTTP_200_OK)
        self.assertEqual(len(summary.data["results"]), 2)
        self.assertNotIn("snapshot", summary.data["results"][0])

    def test_invalid_page_inputs_are_rejected(self):
        for query in (
            "view=page&page=0", "view=page&page=NaN",
            "view=page&limit=0", "view=page&limit=51",
            "view=page&page=10001",
        ):
            with self.subTest(query=query):
                response = self.client.get(self.url + "?" + query)
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_student_cannot_use_teacher_history_page(self):
        student = APIClient()
        student.force_login(self.student)
        response = student.get(self.url + "?view=page&page=1&limit=2")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(response["Cache-Control"], "private, no-store")
