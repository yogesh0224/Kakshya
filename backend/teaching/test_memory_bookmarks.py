from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from authenticate.models import User
from classrooms.models import ClassMembership, Classroom
from .models import ClassMemory, ClassMemoryBookmark, TeachingSession


class ClassMemoryBookmarkTests(APITestCase):
    def setUp(self):
        self.teacher = User.objects.create_user(
            username="bookmark_teacher", email="bookmark_teacher@example.com",
            password="Secure-Pass-41!",
        )
        self.colleague = User.objects.create_user(
            username="bookmark_colleague", email="bookmark_colleague@example.com",
            password="Secure-Pass-41!",
        )
        self.student = User.objects.create_user(
            username="bookmark_student", email="bookmark_student@example.com",
            password="Secure-Pass-41!",
        )
        self.outsider = User.objects.create_user(
            username="bookmark_outsider", email="bookmark_outsider@example.com",
            password="Secure-Pass-41!",
        )
        self.classroom = Classroom.objects.create(
            name="Chemistry", created_by=self.teacher,
        )
        for user, role in (
            (self.teacher, ClassMembership.Role.TEACHER),
            (self.colleague, ClassMembership.Role.TEACHER),
            (self.student, ClassMembership.Role.STUDENT),
        ):
            ClassMembership.objects.create(
                classroom=self.classroom, user=user, role=role,
            )
        self.session = TeachingSession.objects.create(
            classroom=self.classroom, started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
            status=TeachingSession.Status.ENDED,
        )
        self.memory = ClassMemory.objects.create(
            session=self.session, classroom=self.classroom,
            committed_by=self.teacher, title="Acids and bases",
            snapshot={
                "trace": [
                    {"kind": "whiteboard", "whiteboard": {"id": "board-1"}},
                    {"kind": "resource", "resource": {"id": "resource-1"}},
                    {"kind": "whiteboard", "whiteboard": {"id": "board-1"}},
                ],
                "annotations": [{"strokes": [{"id": "teacher-ink"}]}],
            },
        )
        self.url = f"/api/memories/{self.memory.id}/bookmarks/"
        self.client.force_login(self.teacher)

    def test_teacher_can_add_remove_and_repeat_a_bookmark_without_modifying_memory(self):
        initially = self.client.get(self.url)
        self.assertEqual(initially.status_code, status.HTTP_200_OK)
        self.assertEqual(initially.data["moment_indexes"], [])

        created = self.client.put(
            self.url, {"moment_index": 2, "bookmarked": True}, format="json",
        )
        self.assertEqual(created.status_code, status.HTTP_200_OK)
        self.assertEqual(created.data["moment_indexes"], [2])
        again = self.client.put(
            self.url, {"moment_index": 2, "bookmarked": True}, format="json",
        )
        self.assertEqual(again.data["moment_indexes"], [2])
        self.assertEqual(ClassMemoryBookmark.objects.count(), 1)
        second = self.client.put(
            self.url, {"moment_index": 0, "bookmarked": True}, format="json",
        )
        self.assertEqual(second.data["moment_indexes"], [0, 2])
        removed = self.client.put(
            self.url, {"moment_index": 2, "bookmarked": False}, format="json",
        )
        self.assertEqual(removed.data["moment_indexes"], [0])
        self.assertEqual(
            ClassMemory.objects.get(id=self.memory.id).snapshot,
            self.memory.snapshot,
        )

    def test_teacher_bookmarks_are_private_even_from_another_teacher(self):
        self.client.put(
            self.url, {"moment_index": 1, "bookmarked": True}, format="json",
        )
        colleague = APIClient()
        colleague.force_login(self.colleague)
        self.assertEqual(
            colleague.get(self.url).data["moment_indexes"], [],
        )
        colleague.put(
            self.url, {"moment_index": 2, "bookmarked": True}, format="json",
        )
        self.assertEqual(
            self.client.get(self.url).data["moment_indexes"], [1],
        )
        self.assertEqual(
            colleague.get(self.url).data["moment_indexes"], [2],
        )

    def test_students_and_nonmembers_cannot_read_or_write_teacher_marks(self):
        self.client.put(
            self.url, {"moment_index": 0, "bookmarked": True}, format="json",
        )
        for user in (self.student, self.outsider):
            with self.subTest(user=user.username):
                client = APIClient()
                client.force_login(user)
                self.assertEqual(client.get(self.url).status_code, status.HTTP_403_FORBIDDEN)
                self.assertEqual(
                    client.put(
                        self.url, {"moment_index": 1, "bookmarked": True},
                        format="json",
                    ).status_code, status.HTTP_403_FORBIDDEN,
                )
        self.assertEqual(ClassMemoryBookmark.objects.count(), 1)

    def test_invalid_moments_and_payload_types_are_rejected(self):
        for index, starred in (
            (-1, True), (3, True), (5000, True), ("1", True),
            (True, True), (1.5, True), (1, "true"),
            (1, 1), (1, None), (None, True),
        ):
            with self.subTest(index=index, starred=starred):
                resp = self.client.put(
                    self.url, {"moment_index": index, "bookmarked": starred},
                    format="json",
                )
                self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(ClassMemoryBookmark.objects.exists())

    def test_bookmarks_require_active_teacher_membership(self):
        ClassMembership.objects.filter(
            classroom=self.classroom, user=self.teacher,
        ).update(status=ClassMembership.Status.PAUSED)
        self.assertEqual(
            self.client.get(self.url).status_code, status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.put(
                self.url, {"moment_index": 0, "bookmarked": True}, format="json",
            ).status_code, status.HTTP_403_FORBIDDEN,
        )
