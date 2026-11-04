"""Class Memory transfer stays private and lossless under HTTP gzip."""
import gzip
import json
from uuid import uuid4

from rest_framework.test import APITestCase

from authenticate.models import User
from classrooms.models import Classroom, ClassMembership, Resource
from .models import ClassMemory, TeachingSession


class ClassMemoryCompressedTransferTests(APITestCase):
    def setUp(self):
        self.teacher = User.objects.create_user(
            username="gzip-teacher", email="gzip-teacher@example.test",
            password="Test-Only-71!",
        )
        self.student = User.objects.create_user(
            username="gzip-student", email="gzip-student@example.test",
            password="Test-Only-71!",
        )
        self.classroom = Classroom.objects.create(
            name="Transfer optimization", created_by=self.teacher,
        )
        for user, role in (
            (self.teacher, ClassMembership.Role.TEACHER),
            (self.student, ClassMembership.Role.STUDENT),
        ):
            ClassMembership.objects.create(
                classroom=self.classroom, user=user, role=role,
            )
        self.private = Resource.objects.create(
            classroom=self.classroom, uploaded_by=self.teacher,
            name="Private presenter file", kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.TEACHER_PRIVATE,
        )
        session = TeachingSession.objects.create(
            classroom=self.classroom, started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
            status=TeachingSession.Status.ENDED,
        )
        board_id = str(uuid4())
        repeated_ink = [{"id": f"stroke-{i}", "points": [
            {"x": j / 100, "y": j / 100, "pressure": 0.5} for j in range(40)
        ]} for i in range(40)]
        self.memory = ClassMemory.objects.create(
            classroom=self.classroom, session=session, committed_by=self.teacher,
            title="Real ink replay",
            snapshot={
                "schema_version": 1, "started_at": "2026-11-03T09:00:00Z",
                "ended_at": "2026-11-03T10:00:00Z",
                "teaching_mode": "classroom",
                "trace": [
                    {
                        "kind": "resource", "resource": {
                            "id": str(self.private.id), "name": "Private presenter file",
                            "kind": "pdf", "position": 1,
                        },
                        "strokes_snapshot": repeated_ink,
                    },
                    {
                        "kind": "whiteboard", "whiteboard": {
                            "id": board_id, "name": "Teaching board",
                        },
                        "strokes_snapshot": repeated_ink,
                    },
                ],
                "annotations": [{
                    "target_kind": "whiteboard", "whiteboard_id": board_id,
                    "strokes": repeated_ink,
                }],
                "whiteboards": [{"id": board_id, "name": "Teaching board"}],
            },
        )
        self.list_url = f"/api/classes/{self.classroom.id}/memories/"
        self.detail_url = f"/api/memories/{self.memory.id}/"

    def assert_compressed_round_trip(self, url):
        plain = self.client.get(url)
        compressed = self.client.get(url, HTTP_ACCEPT_ENCODING="gzip")
        self.assertEqual(plain.status_code, 200)
        self.assertEqual(compressed.status_code, 200)
        self.assertEqual(plain["Cache-Control"], "private, no-store")
        self.assertEqual(compressed["Cache-Control"], "private, no-store")
        self.assertIn("Accept-Encoding", compressed["Vary"])
        self.assertEqual(compressed["Content-Encoding"], "gzip")
        payload = gzip.decompress(compressed.content)
        self.assertEqual(json.loads(payload), json.loads(plain.rendered_content))
        self.assertLess(len(compressed.content), len(plain.rendered_content) // 2)
        return json.loads(payload)

    def test_teacher_list_and_individual_lesson_are_losslessly_compressed(self):
        self.client.force_login(self.teacher)
        listed = self.assert_compressed_round_trip(self.list_url)
        self.assertEqual(len(listed), 1)
        self.assertEqual(listed[0]["snapshot"]["trace"][1]["strokes_snapshot"],
                         self.memory.snapshot["trace"][1]["strokes_snapshot"])
        detail = self.assert_compressed_round_trip(self.detail_url)
        self.assertEqual(detail["snapshot"], self.memory.snapshot)

    def test_student_is_redacted_before_compression(self):
        self.client.force_login(self.student)
        listed = self.assert_compressed_round_trip(self.list_url)
        detail = self.assert_compressed_round_trip(self.detail_url)
        self.assertNotIn("Private presenter file", str(detail))
        self.assertNotIn(str(self.private.id), str(detail))
        self.assertEqual(len(detail["snapshot"]["trace"]), 1)
        self.assertEqual(len(listed[0]["snapshot"]["trace"]), 1)
        self.assertEqual(
            detail["snapshot"]["trace"][0]["strokes_snapshot"],
            self.memory.snapshot["trace"][1]["strokes_snapshot"],
        )

    def test_no_compression_without_browser_support_or_authorization(self):
        self.client.force_login(self.teacher)
        plain = self.client.get(self.detail_url, HTTP_ACCEPT_ENCODING="identity")
        self.assertEqual(plain.status_code, 200)
        self.assertNotIn("Content-Encoding", plain)
        self.assertIn("Accept-Encoding", plain["Vary"])
        self.client.logout()
        unauthorized = self.client.get(self.detail_url, HTTP_ACCEPT_ENCODING="gzip")
        self.assertIn(unauthorized.status_code, (401, 403))
        self.assertEqual(unauthorized["Cache-Control"], "private, no-store")
