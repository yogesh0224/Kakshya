from copy import deepcopy

from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from authenticate.models import User, TeachingEntitlement
from classrooms.models import Classroom, ClassMembership
from teaching.models import ClassMemory, ClassMemoryBookmark, TeachingSession


class TeacherTopicBookmarkTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.teacher = User.objects.create_user(
            username="bookmark-teacher", email="bookmark.teacher@example.test",
            display_name="Teacher", password="Correct-Horse-71!",
        )
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        self.learner = User.objects.create_user(
            username="bookmark-learner", email="bookmark.learner@example.test",
            display_name="Learner", password="Correct-Horse-71!",
        )
        self.outsider = User.objects.create_user(
            username="bookmark-outsider", email="bookmark.outsider@example.test",
            display_name="Outsider", password="Correct-Horse-71!",
        )
        room = Classroom.objects.create(
            name="Saved maths lesson", subject="Mathematics",
            created_by=self.teacher,
        )
        ClassMembership.objects.create(
            classroom=room, user=self.teacher, role=ClassMembership.Role.TEACHER,
        )
        ClassMembership.objects.create(
            classroom=room, user=self.learner, role=ClassMembership.Role.STUDENT,
        )
        session = TeachingSession.objects.create(
            classroom=room, started_by=self.teacher, mode=TeachingSession.Mode.CLASSROOM,
        )
        self.snapshot = {
            "trace": [
                {"kind": "whiteboard", "name": "Sketch"},
                {"kind": "resource", "name": "Proof", "page": 2},
            ],
            "annotations": [{"target_key": "board", "strokes": [{"id": "immutable"}]}],
        }
        self.memory = ClassMemory.objects.create(
            session=session, classroom=room, committed_by=self.teacher,
            title="Two moment maths", snapshot=deepcopy(self.snapshot),
        )
        self.list_url = f"/api/memories/{self.memory.id}/bookmarks/"

    def test_teacher_create_update_jump_and_delete_never_rewrites_class_memory(self):
        self.client.force_login(self.teacher)
        self.assertEqual(self.client.get(self.list_url).data, [])
        first = self.client.post(
            self.list_url, {"moment_index": 1, "label": "Important proof"}, format="json",
        )
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(first.data["moment_index"], 1)
        self.assertEqual(first.data["label"], "Important proof")
        another = self.client.post(
            self.list_url, {"moment_index": 0, "label": "Start drawing"}, format="json",
        )
        self.assertEqual(another.status_code, status.HTTP_201_CREATED)
        returned = self.client.get(self.list_url).data
        self.assertEqual([item["moment_index"] for item in returned], [0, 1])
        updated = self.client.post(
            self.list_url, {"moment_index": 1, "label": "Revisit proof"}, format="json",
        )
        self.assertEqual(updated.status_code, status.HTTP_200_OK)
        self.assertEqual(updated.data["id"], first.data["id"])
        self.assertEqual(ClassMemoryBookmark.objects.filter(memory=self.memory).count(), 2)
        self.memory.refresh_from_db()
        self.assertEqual(self.memory.snapshot, self.snapshot)
        deleted = self.client.delete(
            f"{self.list_url}{first.data['id']}/",
        )
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(len(self.client.get(self.list_url).data), 1)
        self.assertEqual(self.memory.snapshot, self.snapshot)

    def test_student_and_nonmembers_cannot_read_write_or_delete_private_markers(self):
        self.client.force_login(self.teacher)
        marker = self.client.post(
            self.list_url, {"moment_index": 0, "label": "Teacher planning"}, format="json",
        ).data
        delete_url = f"{self.list_url}{marker['id']}/"
        for user in (self.learner, self.outsider):
            self.client.force_login(user)
            self.assertEqual(self.client.get(self.list_url).status_code, 403)
            self.assertEqual(self.client.post(
                self.list_url, {"moment_index": 1, "label": "Forged"}, format="json",
            ).status_code, 403)
            self.assertEqual(self.client.delete(delete_url).status_code, 403)
        self.assertEqual(ClassMemoryBookmark.objects.count(), 1)

    def test_invalid_indices_blank_labels_and_extra_long_notes_rejected(self):
        self.client.force_login(self.teacher)
        bad_requests = [
            {"moment_index": -1, "label": "Bad"},
            {"moment_index": 2, "label": "Outside lesson"},
            {"moment_index": "1", "label": "Must be integer"},
            {"moment_index": True, "label": "Not a valid index"},
            {"moment_index": 0, "label": "  "},
            {"moment_index": 0, "label": "x" * 121},
        ]
        for value in bad_requests:
            with self.subTest(value=value):
                response = self.client.post(self.list_url, value, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(ClassMemoryBookmark.objects.exists())
