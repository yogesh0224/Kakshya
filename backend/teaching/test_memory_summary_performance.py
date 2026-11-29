"""Snapshot-free Class Memory list pagination and access regressions."""
from types import SimpleNamespace
from unittest.mock import patch

from django.db import connection
from django.test import SimpleTestCase, override_settings
from django.test.utils import CaptureQueriesContext
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from authenticate.models import User
from classrooms.models import Classroom, ClassMembership
from .models import ClassMemory, TeachingSession


class ClassMemorySummaryPaginationTests(APITestCase):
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
            name="Performance History", subject="Science", created_by=self.teacher,
        )
        for user, role in ((self.teacher, ClassMembership.Role.TEACHER),
                           (self.student, ClassMembership.Role.STUDENT)):
            ClassMembership.objects.create(
                classroom=self.classroom, user=user, role=role,
            )
        self.url = f"/api/classes/{self.classroom.id}/memories/"
        self.client.force_login(self.teacher)

    def make_memory(self, index, owner=None):
        owner = owner or self.teacher
        session = TeachingSession.objects.create(
            classroom=self.classroom, started_by=owner,
            mode=TeachingSession.Mode.CLASSROOM,
            status=TeachingSession.Status.ENDED,
        )
        return ClassMemory.objects.create(
            classroom=self.classroom, session=session, committed_by=owner,
            title=f"Lesson {index:03d}",
            snapshot={"trace": [], "annotations": [{"strokes": ["private-ink"]}],
                      "private": "do not send snapshot in history"},
        )

    def test_summary_pages_are_stable_bounded_and_snapshot_free(self):
        for index in range(7):
            self.make_memory(index)
        with CaptureQueriesContext(connection) as queries:
            first = self.client.get(self.url, {"view": "summary", "limit": 3})
        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertEqual(first.data["page"], 1)
        self.assertEqual(first.data["next_page"], 2)
        self.assertTrue(first.data["has_more"])
        self.assertEqual(len(first.data["results"]), 3)
        self.assertLessEqual(len(queries), 5)
        self.assertNotIn("snapshot", str(first.data))
        self.assertNotIn("private-ink", str(first.data))
        self.assertTrue(all(
            set(item) == {"id", "session_id", "classroom_id", "title", "created_at"}
            for item in first.data["results"]
        ))
        second = self.client.get(self.url, {"view": "summary", "limit": 3, "page": 2})
        third = self.client.get(self.url, {"view": "summary", "limit": 3, "page": 3})
        self.assertEqual(len(second.data["results"]), 3)
        self.assertEqual(len(third.data["results"]), 1)
        self.assertFalse(third.data["has_more"])
        self.assertIsNone(third.data["next_page"])
        ids = [item["id"] for page in (first, second, third)
               for item in page.data["results"]]
        self.assertEqual(len(ids), len(set(ids)))

    def test_summary_is_teacher_only_and_does_not_expose_other_teacher(self):
        self.make_memory(1)
        other = ClassMembership.objects.create(
            classroom=self.classroom, user=self.other,
            role=ClassMembership.Role.TEACHER,
        )
        self.make_memory(2, owner=self.other)
        response = self.client.get(self.url, {"view": "summary"})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["results"]), 1)
        self.client.force_login(self.other)
        response = self.client.get(self.url, {"view": "summary"})
        self.assertEqual(len(response.data["results"]), 1)
        self.client.force_login(self.student)
        self.assertEqual(
            self.client.get(self.url, {"view": "summary"}).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.client.logout()
        self.assertIn(
            self.client.get(self.url, {"view": "summary"}).status_code,
            (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN),
        )

    def test_invalid_pagination_cannot_generate_unbounded_queries(self):
        for params in (
            {"view": "summary", "page": "0"},
            {"view": "summary", "page": "10001"},
            {"view": "summary", "page": "-2"},
            {"view": "summary", "page": "oops"},
            {"view": "summary", "limit": "0"},
            {"view": "summary", "limit": "51"},
            {"view": "summary", "limit": "NaN"},
        ):
            with self.subTest(params=params):
                self.assertEqual(
                    self.client.get(self.url, params).status_code,
                    status.HTTP_400_BAD_REQUEST,
                )


    def test_student_index_redacts_ink_and_hidden_memories(self):
        from uuid import uuid4
        hidden = self.make_memory(1)
        earlier = self.make_memory(2)
        latest = self.make_memory(3)
        for memory in (earlier, latest):
            memory.snapshot = {
                "trace": [{"kind": "whiteboard", "whiteboard": {"id": str(uuid4())},
                           "strokes_snapshot": ["secret-strokes"]},
                          {"kind": "resource", "resource": {"id": str(uuid4()), "name": "hidden-resource"}}],
                "annotations": [{"strokes": ["secret-annotations"]}],
            }
            memory.save(update_fields=["snapshot"])
        self.assertEqual(self.client.get(self.url, {"view": "student-index"}).status_code, 403)
        self.client.force_login(self.student)
        # Index must not construct replay-only annotation/whiteboard lists.
        with patch("teaching.access._project_saved_memory",
                   side_effect=AssertionError("Index constructed full replay")):
            result = self.client.get(self.url, {"view": "student-index"})
        self.assertEqual(result.status_code, 200)
        self.assertEqual([row["id"] for row in result.data["results"]], [str(latest.pk), str(earlier.pk)])
        self.assertEqual([row["moment_count"] for row in result.data["results"]], [1, 1])
        self.assertEqual(set(result.data["results"][0]), {
            "id", "classroom_id", "title", "created_at", "started_at", "ended_at", "moment_count",
        })
        for secret in ("secret-strokes", "secret-annotations", "hidden-resource", str(hidden.pk)):
            self.assertNotIn(secret, str(result.data))
        recent = self.client.get(self.url, {"view": "student-index", "scope": "latest", "resume": earlier.pk})
        self.assertEqual([row["id"] for row in recent.data["results"]], [str(latest.pk), str(earlier.pk)])
        denied = self.client.get(self.url, {"view": "student-index", "scope": "latest", "resume": hidden.pk})
        self.assertEqual([row["id"] for row in denied.data["results"]], [str(latest.pk)])
        self.assertEqual(self.client.get(self.url, {"view": "student-index", "scope": "latest", "resume": "bad"}).status_code, 400)
        self.client.force_login(self.other)
        self.assertEqual(self.client.get(self.url, {"view": "student-index"}).status_code, 403)

    def test_student_index_skips_hidden_history_across_chunks_and_rechecks_visibility(self):
        from classrooms.models import Resource
        visible = Resource.objects.create(
            classroom=self.classroom, uploaded_by=self.teacher, name="Visible",
            kind=Resource.Kind.PDF, visibility=Resource.Visibility.CLASS_VISIBLE,
        )
        private = Resource.objects.create(
            classroom=self.classroom, uploaded_by=self.teacher, name="Hidden",
            kind=Resource.Kind.PDF, visibility=Resource.Visibility.TEACHER_PRIVATE,
        )

        def record(index, resource):
            memory = self.make_memory(index)
            memory.snapshot = {"trace": [{
                "kind": "resource", "resource": {"id": str(resource.pk)},
                "strokes_snapshot": ["secret-ink"],
            }]}
            memory.save(update_fields=["snapshot"])
            return memory

        old = record(0, visible)
        hidden = [record(index, private) for index in range(1, 36)]
        newest = record(36, visible)
        self.client.force_login(self.student)
        for scope, expected in (("all", [str(newest.pk), str(old.pk)]),
                                ("latest", [str(newest.pk)])):
            response = self.client.get(self.url, {"view": "student-index", "scope": scope})
            self.assertEqual(response.status_code, 200)
            self.assertEqual([row["id"] for row in response.data["results"]], expected)
            self.assertNotIn("secret-ink", str(response.data))
            self.assertNotIn(str(hidden[0].pk), str(response.data))
        visible.visibility = Resource.Visibility.TEACHER_PRIVATE
        visible.save(update_fields=["visibility"])
        response = self.client.get(self.url, {
            "view": "student-index", "scope": "latest", "resume": old.pk,
        })
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["results"], [])


    def test_postgres_projection_matches_legacy_student_index_and_current_visibility(self):
        if connection.vendor != "postgresql":
            self.skipTest("PostgreSQL JSON projection")
        from classrooms.models import Resource
        from .student_index_projection import compact_student_snapshot, student_index_rows

        resource = Resource.objects.create(
            classroom=self.classroom, uploaded_by=self.teacher, name="Visible",
            kind=Resource.Kind.LINK, visibility=Resource.Visibility.CLASS_VISIBLE,
            source_url="https://example.org/reading",
        )
        visible_id = str(resource.pk)
        trace = [
            None, [], {"kind": "resource", "resource": {"id": visible_id}},
            {"kind": "resource", "resource": {"id": visible_id.upper()}},
            {"kind": "resource", "resource": {"id": 123}},
            {"kind": "resource", "resource": {"id": {"private": "invalid"}}},
            {"kind": "resource", "resource": {"id": ""}},
            {"kind": "resource", "resource": {"id": "malformed"}},
            {"kind": "resource", "resource": {"id": visible_id}},
        ]
        trace += [{"kind": "whiteboard", "whiteboard": {"id": value}}
                  for value in (None, False, 0, 0.0, "", [], {}, True, 1, "board", ["x"], {"x": 1})]
        latest = self.make_memory(1)
        latest.snapshot = {"trace": trace, "started_at": "start", "ended_at": 42,
                           "annotations": [{"strokes": ["private-ink"]}]}
        latest.save(update_fields=["snapshot"])
        for index, value in enumerate((None, "bad", {}, {"trace": {}}, {"trace": [None]}), start=2):
            # JSONField is non-null at SQL level; exercise JSON null inside trace.
            memory = self.make_memory(index)
            memory.snapshot = {"trace": value}
            memory.save(update_fields=["snapshot"])
        for row in student_index_rows(ClassMemory.objects.filter(classroom=self.classroom), projected=True):
            self.assertNotIn("snapshot", row)
            source = ClassMemory.objects.get(pk=row["id"]).snapshot
            self.assertEqual(row["index_snapshot"], compact_student_snapshot(source))
        self.client.force_login(self.student)
        for visibility in (Resource.Visibility.CLASS_VISIBLE, Resource.Visibility.TEACHER_PRIVATE):
            Resource.objects.filter(pk=resource.pk).update(visibility=visibility)
            for params in ({"view": "student-index"}, {"view": "student-index", "scope": "latest", "resume": latest.pk}):
                with override_settings(KAKSHYA_STUDENT_INDEX_SQL_PROJECTION_ENABLED=False):
                    legacy = self.client.get(self.url, params)
                with override_settings(KAKSHYA_STUDENT_INDEX_SQL_PROJECTION_ENABLED=True):
                    projected = self.client.get(self.url, params)
                self.assertEqual(legacy.status_code, 200)
                self.assertEqual(projected.status_code, 200)
                self.assertEqual(projected.data, legacy.data)
                self.assertNotIn("private-ink", str(projected.data))


class StudentMemoryIndexProjectionTests(SimpleTestCase):
    def test_metadata_matches_full_projection_for_legacy_and_visible_moments(self):
        from .access import _project_saved_memory, student_memory_index_fields

        base = {
            "id": "memory", "pk": "memory", "classroom_id": "class",
            "title": "Lesson", "created_at": "2026-11-28",
        }
        trace = [
            None, "invalid",
            {"kind": "resource", "resource": {"id": "visible"}, "strokes_snapshot": ["ink"]},
            {"kind": "resource", "resource": {"id": "hidden"}},
            {"kind": "resource", "resource": None},
            {"kind": "whiteboard", "whiteboard": {"id": "board"}},
            {"kind": "whiteboard", "whiteboard": {"id": ""}},
            {"kind": "unknown", "whiteboard": {"id": "board"}},
            {"kind": "resource", "resource": {"id": "visible"}},
        ]
        for snapshot in (None, [], {}, {"trace": "invalid"},
                         {"trace": trace, "started_at": "start", "ended_at": 123},
                         {"trace": trace[:5], "started_at": None, "ended_at": "end"}):
            for visible in (set(), {"visible"}, {"visible", "hidden"}):
                with self.subTest(snapshot=snapshot, visible=visible):
                    memory = SimpleNamespace(**base, snapshot=snapshot)
                    detail = _project_saved_memory(memory, visible)
                    result = student_memory_index_fields(memory, visible)
                    if not detail["trace"]:
                        self.assertIsNone(result)
                    else:
                        self.assertEqual(result, {
                            "id": "memory", "classroom_id": "class",
                            "title": "Lesson", "created_at": "2026-11-28",
                            "started_at": detail.get("started_at") if isinstance(detail.get("started_at"), str) else "",
                            "ended_at": detail.get("ended_at") if isinstance(detail.get("ended_at"), str) else "",
                            "moment_count": len(detail["trace"]),
                        })

    def test_index_never_reads_annotation_or_whiteboard_payloads(self):
        from .access import student_memory_index_fields

        class TraceOnly(dict):
            def get(self, key, default=None):
                if key in ("annotations", "whiteboards"):
                    raise AssertionError("Index accessed replay-only fields")
                return super().get(key, default)

        memory = SimpleNamespace(
            pk="memory", classroom_id="class", title="Lesson", created_at=None,
            snapshot=TraceOnly(trace=[
                {"kind": "whiteboard", "whiteboard": {"id": "board"}},
            ]),
        )
        self.assertEqual(student_memory_index_fields(memory, set())["moment_count"], 1)


    def test_compact_reference_preserves_exact_visibility_and_omits_private_ink(self):
        from uuid import UUID
        from .access import student_memory_index_fields
        from .student_index_projection import compact_student_snapshot, index_record

        identifier = str(UUID("b93b837a-962c-4181-a7d5-c63240481d63"))
        trace = [{"kind": "resource", "resource": {"id": value, "name": "secret"},
                  "strokes_snapshot": ["ink"]}
                 for value in (identifier, identifier.upper(), identifier, None, 3, "", {})]
        trace += [{"kind": "whiteboard", "whiteboard": {"id": value}, "strokes_snapshot": ["ink"]}
                  for value in (None, False, 0, "", [], {}, True, 2, ["board"], {"x": 1})]
        for original in (None, [], {"trace": "invalid"}, {"trace": trace, "started_at": "start", "ended_at": False}):
            projected = compact_student_snapshot(original)
            self.assertNotIn("ink", str(projected))
            self.assertNotIn("secret", str(projected))
            base = dict(pk="memory", classroom_id="class", title="Lesson", created_at=None)
            memory = SimpleNamespace(**base, snapshot=original)
            row = index_record(dict(id="memory", classroom_id="class", title="Lesson",
                                    created_at=None, index_snapshot=projected))
            for allowed in (set(), {identifier}):
                self.assertEqual(student_memory_index_fields(memory, allowed),
                                 student_memory_index_fields(row, allowed))

    def test_portable_query_path_avoids_postgres_expression(self):
        from unittest.mock import MagicMock
        from .student_index_projection import student_index_rows
        memories = MagicMock()
        student_index_rows(memories, projected=False)
        ordered = memories.order_by.return_value
        ordered.only.assert_called_once_with("id", "classroom_id", "title", "created_at", "snapshot")
        ordered.annotate.assert_not_called()
