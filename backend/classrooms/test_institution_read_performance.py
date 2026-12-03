"""Database-backed regressions for institution read batching.

Use only the isolated Django integration test lane, never the owner's current
database. These tests create synthetic users, classes and saved lessons.
"""
from uuid import uuid4
from unittest.mock import patch

from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APITestCase

from authenticate.models import User, TeachingEntitlement
from classroom_access.models import RoomDevice
from classrooms.models import Classroom, ClassMembership, Resource, ResourceAsset
from operations.models import Institution, InstitutionMembership
from teaching.access import institution_memory_resource_ids, institution_memory_snapshot
from teaching.models import ClassMemory, TeachingSession


class InstitutionReadPerformanceTests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            username="read-perf-owner", email="read-perf-owner@example.test",
            password="Disposable-Test-71!",
        )
        self.outsider = User.objects.create_user(
            username="read-perf-outsider", email="read-perf-outsider@example.test",
            password="Disposable-Test-71!",
        )
        TeachingEntitlement.objects.create(user=self.owner, enabled=True)
        self.org = Institution.objects.create(
            name="Read performance", code="READ-PERF", created_by=self.owner,
        )
        self.other_org = Institution.objects.create(
            name="Other institution", code="READ-OTHER", created_by=self.outsider,
        )
        InstitutionMembership.objects.create(
            institution=self.org, user=self.owner,
            role=InstitutionMembership.Role.OWNER, active=True,
        )
        self.client.force_login(self.owner)
        self.overview_url = f"/api/institutions/{self.org.pk}/"
        self.workspace_url = self.overview_url + "teacher-workspace/"

    def make_class(self, number):
        classroom = Classroom.objects.create(
            organization=self.org, created_by=self.owner, name=f"Class {number}",
        )
        ClassMembership.objects.create(
            classroom=classroom, user=self.owner, role=ClassMembership.Role.TEACHER,
            status=ClassMembership.Status.ACTIVE,
        )
        return classroom

    def make_resource(self, classroom, name, **kwargs):
        return Resource.objects.create(
            classroom=classroom, uploaded_by=self.owner, name=name,
            kind=Resource.Kind.PDF, visibility=Resource.Visibility.TEACHER_PRIVATE,
            **kwargs,
        )

    def make_memory(self, classroom, resources, title="Recorded lesson", extra_trace=()):
        session = TeachingSession.objects.create(
            classroom=classroom, started_by=self.owner,
            mode=TeachingSession.Mode.CLASSROOM, status=TeachingSession.Status.ENDED,
        )
        trace = [{"kind": "resource", "resource": {
            "id": str(resource.pk), "name": resource.name, "kind": resource.kind, "position": 1,
        }} for resource in resources]
        trace.extend(extra_trace)
        return ClassMemory.objects.create(
            classroom=classroom, session=session, committed_by=self.owner, title=title,
            snapshot={"trace": trace, "annotations": [{"strokes": [{"text": "PRIVATE-INK"}]}]},
        )

    def get_with_queries(self, url):
        with CaptureQueriesContext(connection) as captured:
            response = self.client.get(url)
        self.assertEqual(response.status_code, 200, response.data)
        return response.data, [item["sql"] for item in captured.captured_queries]

    def test_workspace_rooms_are_batched_and_institution_scoped(self):
        first = self.make_class(0)
        room = RoomDevice.objects.create(institution=self.org, name="A enabled")
        room.classrooms.add(first)
        disabled = RoomDevice.objects.create(
            institution=self.org, name="B disabled", enabled=False,
        )
        disabled.classrooms.add(first)
        # An inconsistent cross-institution M2M link is not permission.
        foreign = RoomDevice.objects.create(institution=self.other_org, name="C foreign")
        foreign.classrooms.add(first)
        one, small = self.get_with_queries(self.workspace_url)
        self.assertEqual(one["classes"][0]["rooms"], [{"id": str(room.pk), "name": room.name}])
        second_room = RoomDevice.objects.create(institution=self.org, name="Z enabled")
        for number in range(1, 12):
            classroom = self.make_class(number)
            room.classrooms.add(classroom)
            second_room.classrooms.add(classroom)
        many, large = self.get_with_queries(self.workspace_url)
        self.assertEqual(len(many["classes"]), 12)
        for item in many["classes"]:
            names = [record["name"] for record in item["rooms"]]
            self.assertEqual(names, ["A enabled"] if item["id"] == str(first.pk)
                             else ["A enabled", "Z enabled"])
        self.assertLessEqual(len(large), len(small) + 1)
        self.client.force_login(self.outsider)
        self.assertEqual(self.client.get(self.workspace_url).status_code, 403)

    def test_overview_queries_do_not_grow_per_lesson(self):
        classroom = self.make_class(0)
        self.make_memory(classroom, [self.make_resource(classroom, "First material")])
        one, small = self.get_with_queries(self.overview_url)
        self.assertEqual(len(one["lessons"]), 1)
        for number in range(1, 12):
            self.make_memory(classroom, [self.make_resource(classroom, f"Material {number}")])
        many, large = self.get_with_queries(self.overview_url)
        self.assertEqual(len(many["lessons"]), 12)
        self.assertLessEqual(len(large), len(small) + 1)
        self.assertEqual(sum('FROM "classrooms_resource"' in sql for sql in large), 1)
        self.assertNotIn("PRIVATE-INK", str(many))
        self.client.force_login(self.outsider)
        self.assertEqual(self.client.get(self.overview_url).status_code, 403)

    def test_cross_class_and_bad_provenance_redaction_matches_detail(self):
        a, b = self.make_class(0), self.make_class(1)
        shown = self.make_resource(a, "Presented private")
        foreign = self.make_resource(b, "Other class only")
        never_shown = self.make_resource(a, "Never presented")
        wrong_owner_asset = ResourceAsset.objects.create(
            uploaded_by=self.outsider, original_name="foreign.pdf",
            kind=ResourceAsset.Kind.PDF, file="private/test-only.pdf",
        )
        bad = self.make_resource(a, "Bad provenance", asset=wrong_owner_asset)
        first = self.make_memory(a, [shown, foreign, bad], title="First",
            extra_trace=[
                {"kind": "resource", "resource": {"id": "invalid-uuid", "name": "Invalid ID"}},
                {"kind": "resource", "resource": {"id": str(uuid4()), "name": "Missing ID"}},
                {"kind": "whiteboard", "whiteboard": {"id": "board-1", "name": "Board"}},
            ])
        self.make_memory(b, [foreign], title="Second")
        self.make_memory(a, [never_shown], title="Third")
        data, _ = self.get_with_queries(self.overview_url)
        item = next(row for row in data["lessons"] if row["id"] == str(first.pk))
        self.assertEqual(item["materials"], [{"name": shown.name, "kind": "pdf"}])
        self.assertEqual(item["moment_count"], 2)
        replay = institution_memory_snapshot(first)
        self.assertEqual([moment["kind"] for moment in replay["trace"]], ["resource", "whiteboard"])
        self.assertEqual(replay["trace"][0]["resource"]["id"], str(shown.pk))
        # Re-evaluate provenance each time, no durable cached authorization.
        # Use a distinct asset: (classroom, asset) is unique and the first
        # foreign asset already belongs to the deliberately bad attachment.
        replacement_asset = ResourceAsset.objects.create(
            uploaded_by=self.outsider, original_name="foreign-replacement.pdf",
            kind=ResourceAsset.Kind.PDF, file="private/test-replacement-only.pdf",
        )
        Resource.objects.filter(pk=shown.pk).update(asset=replacement_asset)
        refreshed, _ = self.get_with_queries(self.overview_url)
        changed = next(row for row in refreshed["lessons"] if row["id"] == str(first.pk))
        self.assertEqual(changed["materials"], [])
        self.assertEqual(changed["moment_count"], 1)

    def test_resource_batch_boundary_never_truncates_or_crosses_class(self):
        a, b = self.make_class(0), self.make_class(1)
        resources = [self.make_resource(a, f"Resource {i}") for i in range(3)]
        other = self.make_resource(b, "Other class")
        first = self.make_memory(a, [*resources, other])
        second = self.make_memory(b, [other])
        with patch("teaching.access.INSTITUTION_RESOURCE_BATCH_SIZE", 2):
            with CaptureQueriesContext(connection) as captured:
                allowed = institution_memory_resource_ids([first, second])
        self.assertEqual(len(captured), 2)
        self.assertEqual(allowed[a.pk], {str(item.pk) for item in resources})
        self.assertEqual(allowed[b.pk], {str(other.pk)})
