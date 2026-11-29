"""Disposable PostgreSQL Class Memory API performance baseline.

Uses Django's automatically created test DB in GitHub Actions or an
explicitly opted-in KEOP disposable Docker PostgreSQL environment. Never
connect this benchmark to the owner's persistent Kakshya PostgreSQL DB.
The numbers are *in-process* test-client measurements, not network SLA p95s.
"""
import gzip
import json
import os
import re
from pathlib import Path
from statistics import median
from time import perf_counter
from unittest import skipUnless

from django.conf import settings
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APITestCase

from authenticate.models import User
from classrooms.models import Classroom, ClassMembership, Resource
from .models import ClassMemory, TeachingSession


def disposable_docker_metrics_enabled():
    database = settings.DATABASES["default"]
    return (
        os.environ.get("KAKSHYA_DISPOSABLE_METRICS") == "1"
        and database.get("ENGINE") == "django.db.backends.postgresql"
        and re.fullmatch(r"keop-\d+-\d+-pg", str(database.get("HOST", ""))) is not None
        and database.get("NAME") == "kakshya_test"
        and database.get("TEST", {}).get("NAME") in (None, "test_kakshya_test")
    )


LOCAL_DISPOSABLE_METRICS = disposable_docker_metrics_enabled()


@skipUnless(
    os.environ.get("GITHUB_ACTIONS") == "true" or LOCAL_DISPOSABLE_METRICS,
    "CI or explicitly opted-in disposable Docker test DB only",
)
class ClassMemoryPostgresMetricsTests(APITestCase):
    SAMPLES = 9
    FIXTURES = 26

    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("PostgreSQL-specific EXPLAIN measurements")
        if LOCAL_DISPOSABLE_METRICS:
            self.assertEqual(connection.settings_dict["NAME"], "test_kakshya_test")
            with connection.cursor() as cursor:
                cursor.execute("SELECT current_database()")
                self.assertEqual(cursor.fetchone()[0], "test_kakshya_test")
        self.teacher = User.objects.create_user(
            username="pg-memory-owner", email="pg-memory-owner@example.test",
            password="Disposable-CI-Only-71!",
        )
        self.student = User.objects.create_user(
            username="pg-memory-learner", email="pg-memory-learner@example.test",
            password="Disposable-CI-Only-71!",
        )
        self.room = Classroom.objects.create(
            name="CI only metrics classroom", subject="Query budgets",
            created_by=self.teacher,
        )
        for user, role in (
            (self.teacher, ClassMembership.Role.TEACHER),
            (self.student, ClassMembership.Role.STUDENT),
        ):
            ClassMembership.objects.create(classroom=self.room, user=user, role=role)
        self.resource = Resource.objects.create(
            classroom=self.room, uploaded_by=self.teacher, name="CI lesson material",
            kind=Resource.Kind.PDF, visibility=Resource.Visibility.CLASS_VISIBLE,
        )
        self.route = f"/api/classes/{self.room.id}/memories/"
        self.client.force_login(self.teacher)

    def memory(self, number):
        session = TeachingSession.objects.create(
            classroom=self.room, started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
            status=TeachingSession.Status.ENDED,
        )
        resource = {
            "id": str(self.resource.id), "kind": "pdf",
            "name": "CI lesson material", "position": 1,
        }
        strokes = [{
            "id": f"ink-{number}-{index}",
            "tool": "pen",
            "points": [{"x": n * 2, "y": n * 3} for n in range(36)],
        } for index in range(3)]
        snapshot = {
            "schema_version": 1, "classroom_id": str(self.room.id),
            "started_at": "2026-11-03T00:00:00+00:00",
            "ended_at": "2026-11-03T00:40:00+00:00",
            "teaching_mode": "classroom",
            "trace": [{
                "id": f"moment-{number}-{i}",
                "kind": "resource", "resource": resource,
                "created_at": "2026-11-03T00:10:00+00:00",
                "strokes_snapshot": strokes,
            } for i in range(6)],
            "annotations": [{
                "target_kind": "resource", "target_key": f"resource:{self.resource.id}:1",
                "resource_id": str(self.resource.id), "strokes": strokes,
            }],
            "whiteboards": [],
        }
        return ClassMemory.objects.create(
            session=session, classroom=self.room, committed_by=self.teacher,
            title=f"Measured lesson {number}", snapshot=snapshot,
        )

    def sample(self, route):
        self.assertEqual(self.client.get(route).status_code, 200)
        durations = []
        count = 0
        response = None
        for _ in range(self.SAMPLES):
            with CaptureQueriesContext(connection) as queries:
                started = perf_counter()
                response = self.client.get(route)
                elapsed = (perf_counter() - started) * 1000
            self.assertEqual(response.status_code, 200)
            durations.append(elapsed)
            count = max(count, len(queries))
        ordered = sorted(durations)
        p95_index = (len(ordered) - 1) * 0.95
        lower = int(p95_index)
        upper = min(lower + 1, len(ordered) - 1)
        p95 = ordered[lower] + (ordered[upper] - ordered[lower]) * (p95_index - lower)
        return {
            "response_bytes": len(response.rendered_content),
            "max_sql_queries": count,
            "median_inprocess_ms": round(median(ordered), 3),
            "p95_inprocess_ms": round(p95, 3),
            "samples": self.SAMPLES,
        }

    @staticmethod
    def postgresql_version():
        with connection.cursor() as cursor:
            cursor.execute("SELECT current_setting('server_version_num')::integer")
            return cursor.fetchone()[0]

    def test_postgresql_plan_bytes_and_latency(self):
        self.memory(0)
        one_teacher = self.sample(self.route)
        teacher_summary_one = self.sample(self.route + '?view=summary&limit=20&page=1')
        self.client.force_login(self.student)
        one_student = self.sample(self.route)
        self.client.force_login(self.teacher)
        for i in range(1, self.FIXTURES):
            self.memory(i)

        teacher = self.sample(self.route)
        teacher_summary_default = self.sample(self.route + "?view=summary&page=1&limit=20")
        teacher_summary_all = self.sample(self.route + "?view=summary&page=1&limit=50")
        summary_response = self.client.get(self.route + "?view=summary&page=1&limit=50")
        self.assertEqual(len(summary_response.data["results"]), self.FIXTURES)
        self.assertFalse(summary_response.data["has_more"])
        self.assertNotIn("snapshot", str(summary_response.data))
        self.assertLess(teacher_summary_all["response_bytes"], teacher["response_bytes"] // 3)
        self.assertLessEqual(teacher_summary_all["max_sql_queries"], 5)
        latest = ClassMemory.objects.filter(classroom=self.room).order_by("-created_at").first()
        detail = self.sample(f"/api/memories/{latest.id}/")
        teacher_gzip = self.client.get(self.route, HTTP_ACCEPT_ENCODING="gzip")
        summary_gzip = self.client.get(
            self.route + "?view=summary&page=1&limit=50",
            HTTP_ACCEPT_ENCODING="gzip",
        )
        self.assertEqual(teacher_gzip["Content-Encoding"], "gzip")
        self.assertEqual(summary_gzip["Content-Encoding"], "gzip")
        self.assertEqual(len(json.loads(gzip.decompress(teacher_gzip.content))), self.FIXTURES)
        self.client.force_login(self.student)
        student = self.sample(self.route)
        student_gzip = self.client.get(self.route, HTTP_ACCEPT_ENCODING="gzip")
        self.assertEqual(student_gzip["Content-Encoding"], "gzip")
        self.assertEqual(len(json.loads(gzip.decompress(student_gzip.content))), self.FIXTURES)
        self.assertGreater(teacher["response_bytes"], detail["response_bytes"])
        self.assertLessEqual(
            teacher["max_sql_queries"], one_teacher["max_sql_queries"] + 2,
            "Legacy teacher full-history list must keep bounded SQL growth",
        )
        self.assertLessEqual(
            student["max_sql_queries"], one_student["max_sql_queries"] + 2,
            "Legacy learner full-history list must keep bounded SQL growth",
        )

        query = (ClassMemory.objects.filter(classroom=self.room)
                 .select_related("session").order_by("-created_at"))
        plan = json.loads(query.explain(format="JSON", analyze=True, buffers=True))[0]
        root = plan["Plan"]
        summary_query = (ClassMemory.objects.filter(
            classroom=self.room, session__started_by=self.teacher,
        ).order_by("-created_at", "-id").values(
            "id", "session_id", "classroom_id", "title", "created_at",
        )[:27])
        summary_plan = json.loads(summary_query.explain(
            format="JSON", analyze=True, buffers=True,
        ))[0]
        summary_root = summary_plan["Plan"]
        metrics = {
            "experiment": "batched-list-versus-teacher-summary-comparison",
            "database_engine": connection.vendor,
            "postgresql_version": self.postgresql_version(),
            "memory_count": self.FIXTURES,
            "moments_per_memory": 6,
            "teacher_one_memory": one_teacher,
            "student_one_memory": one_student,
            "teacher_all_memories": teacher,
            "teacher_one_summary_page": teacher_summary_one,
            "teacher_first_twenty_summaries": teacher_summary_default,
            "teacher_all_twenty_six_summaries": teacher_summary_all,
            "student_all_memories": student,
            "single_memory_detail": detail,
            "gzip_wire_bytes": {
                "teacher_full": len(teacher_gzip.content),
                "teacher_summary_26": len(summary_gzip.content),
                "student_full": len(student_gzip.content),
                "note": "HTTP entity body after selective gzip, excludes TLS/HTTP framing and file media.",
            },
            "explain": {
                "top_node": root.get("Node Type"),
                "estimated_total_cost": root.get("Total Cost"),
                "actual_rows": root.get("Actual Rows"),
                "execution_ms": plan.get("Execution Time"),
                "planning_ms": plan.get("Planning Time"),
                "shared_hit_blocks": root.get("Shared Hit Blocks"),
                "shared_read_blocks": root.get("Shared Read Blocks"),
                "plan": root,
            },
            "summary_explain": {
                "top_node": summary_root.get("Node Type"),
                "estimated_total_cost": summary_root.get("Total Cost"),
                "actual_rows": summary_root.get("Actual Rows"),
                "execution_ms": summary_plan.get("Execution Time"),
                "planning_ms": summary_plan.get("Planning Time"),
                "shared_hit_blocks": summary_root.get("Shared Hit Blocks"),
                "shared_read_blocks": summary_root.get("Shared Read Blocks"),
                "plan": summary_root,
            },
            "method": "9 sequential Django test-client GETs per API with 26 synthetic lessons x 6 moments; no network/browser overhead, teacher-only summary",
        }
        report = json.dumps(metrics, sort_keys=True, indent=2)
        Path("artifacts/performance").mkdir(parents=True, exist_ok=True)
        Path("artifacts/performance/class-memory-postgres.json").write_text(report, encoding="utf8")
        print("KAKSHYA_PG_MEMORY_METRICS=" + json.dumps({
            key: value for key, value in metrics.items()
            if key not in ("explain", "summary_explain")
        }, sort_keys=True), flush=True)
        summary = os.environ.get("GITHUB_STEP_SUMMARY")
        if summary:
            with open(summary, "a", encoding="utf8") as stream:
                stream.write(
                    "\n### Class Memory PostgreSQL baseline (CI test database)\n"
                    f"26 saved lessons × 6 moments, 9 samples per API. "
                    f"Teacher 1 vs 26 SQL queries: {one_teacher['max_sql_queries']} → "
                    f"{teacher['max_sql_queries']}; response bytes: "
                    f"{one_teacher['response_bytes']} → {teacher['response_bytes']}; "
                    f"teacher-list in-process p95: {teacher['p95_inprocess_ms']} ms; "
                    f"student-list in-process p95: {student['p95_inprocess_ms']} ms. "
                    f"Full teacher gzip body: {len(teacher_gzip.content)} bytes, "
                    f"student gzip body: {len(student_gzip.content)} bytes. "
                    "Synthetic measurements only, not network p95.\n"
                )
