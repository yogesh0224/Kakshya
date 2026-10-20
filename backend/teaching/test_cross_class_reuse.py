from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from authenticate.models import TeachingEntitlement, User
from classrooms.models import Classroom, ClassMembership, Resource, ResourceAsset
from teaching.models import ClassMemory, TeachingSession


class CrossClassLessonReuseTests(APITestCase):
    def setUp(self):
        self.teacher = User.objects.create_user(
            username="lesson_teacher", email="lesson.teacher@example.com",
            display_name="Lesson Teacher", password="Correct-Horse-71!",
        )
        self.other_teacher = User.objects.create_user(
            username="other_teacher", email="other.teacher@example.com",
            display_name="Other Teacher", password="Correct-Horse-71!",
        )
        self.student = User.objects.create_user(
            username="student_learner", email="student.learner@example.com",
            display_name="Student", password="Correct-Horse-71!",
        )
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        TeachingEntitlement.objects.create(user=self.other_teacher, enabled=True)
        self.source = self.create_class("Original class", self.teacher)
        self.target = self.create_class("New batch", self.teacher)
        self.outsider = self.create_class("Other teacher class", self.other_teacher)
        ClassMembership.objects.create(
            classroom=self.source, user=self.student, role=ClassMembership.Role.STUDENT,
        )
        ClassMembership.objects.create(
            classroom=self.target, user=self.student, role=ClassMembership.Role.STUDENT,
        )

        self.asset = ResourceAsset.objects.create(
            uploaded_by=self.teacher, original_name="Fractions.pdf",
            kind=ResourceAsset.Kind.PDF, file="resource-assets/example.pdf", size_bytes=25,
        )
        self.pdf = Resource.objects.create(
            classroom=self.source, uploaded_by=self.teacher, asset=self.asset,
            kind=Resource.Kind.PDF, name="Fractions.pdf",
            visibility=Resource.Visibility.CLASS_VISIBLE,
        )
        self.link = Resource.objects.create(
            classroom=self.source, uploaded_by=self.teacher,
            kind=Resource.Kind.LINK, name="Reference",
            source_url="https://example.org/teaching", visibility=Resource.Visibility.TEACHER_PRIVATE,
        )
        # This resource is present in the lesson but does not belong to the
        # teacher who is reusing it; copying would breach library ownership.
        foreign_asset = ResourceAsset.objects.create(
            uploaded_by=self.other_teacher, original_name="Restricted.pdf",
            kind=ResourceAsset.Kind.PDF, file="resource-assets/restricted.pdf", size_bytes=5,
        )
        self.foreign = Resource.objects.create(
            classroom=self.source, uploaded_by=self.other_teacher,
            asset=foreign_asset, kind=Resource.Kind.PDF, name="Restricted.pdf",
        )
        session = TeachingSession.objects.create(
            classroom=self.source, started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM, status=TeachingSession.Status.ENDED,
        )
        trace = [
            {"kind": "resource", "resource": {"id": str(self.pdf.id)}},
            {"kind": "whiteboard", "whiteboard": {"id": "board-one"}},
            {"kind": "resource", "resource": {"id": str(self.link.id)}},
            {"kind": "resource", "resource": {"id": str(self.pdf.id)}},
            {"kind": "resource", "resource": {"id": str(self.foreign.id)}},
        ]
        self.memory = ClassMemory.objects.create(
            session=session, classroom=self.source, committed_by=self.teacher,
            title="Fractions lesson",
            snapshot={"schema_version": 1, "trace": trace, "annotations": [
                {"target_kind": "whiteboard", "strokes": [{"id": "old-stroke"}]},
            ], "whiteboards": [{"id": "old-board"}]},
        )
        self.url = f"/api/classes/{self.target.id}/reuse-memory/{self.memory.id}/"
        self.client.force_login(self.teacher)

    def create_class(self, name, owner):
        item = Classroom.objects.create(name=name, created_by=owner)
        ClassMembership.objects.create(
            classroom=item, user=owner, role=ClassMembership.Role.TEACHER,
        )
        return item


    def test_preview_reveals_copy_existing_and_skipped_without_writing(self):
        url = self.url + "?visibility=class-visible"
        preview = self.client.get(url)
        self.assertEqual(preview.status_code, status.HTTP_200_OK)
        self.assertTrue(preview.data["preview"])
        self.assertEqual(preview.data["requested_count"], 3)
        self.assertEqual(preview.data["created_count"], 2)
        self.assertEqual(preview.data["existing_count"], 0)
        self.assertEqual(preview.data["skipped_count"], 1)
        self.assertEqual(len(preview.data["skipped_items"]), 1)
        self.assertEqual(
            {item["name"] for item in preview.data["resources"]},
            {"Fractions.pdf", "Reference"},
        )
        self.assertTrue(all(item["action"] == "will-copy" for item in preview.data["resources"]))
        self.assertTrue(all(item["visibility"] == "class-visible" for item in preview.data["resources"]))
        self.assertEqual(self.target.resources.count(), 0)
        self.assertEqual(ClassMemory.objects.count(), 1)
        self.assertEqual(TeachingSession.objects.count(), 1)

        copied = self.client.post(self.url, {}, format="json")
        self.assertEqual(copied.status_code, status.HTTP_200_OK)
        second = self.client.get(self.url + "?visibility=class-visible")
        self.assertEqual(second.data["created_count"], 0)
        self.assertEqual(second.data["existing_count"], 2)
        self.assertTrue(all(item["action"] == "already-present" for item in second.data["resources"]))
        self.assertTrue(all(item["visibility"] == "teacher-private" for item in second.data["resources"]))

    def test_preview_respects_teacher_permissions_and_class_status(self):
        self.client.force_login(self.student)
        self.assertEqual(self.client.get(self.url).status_code, status.HTTP_403_FORBIDDEN)
        self.client.force_login(self.other_teacher)
        self.assertEqual(self.client.get(self.url).status_code, status.HTTP_403_FORBIDDEN)
        self.client.force_login(self.teacher)
        self.assertEqual(
            self.client.get(self.url + "?visibility=present-only").status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.target.operational_status = Classroom.OperationalStatus.SUSPENDED
        self.target.save(update_fields=["operational_status"])
        self.assertEqual(self.client.get(self.url).status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(self.target.resources.count(), 0)

    def test_reuse_files_and_links_privately_with_original_memory_untouched(self):
        response = self.client.post(self.url, {}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["requested_count"], 3)
        self.assertEqual(response.data["created_count"], 2)
        self.assertEqual(response.data["skipped_count"], 1)
        self.assertEqual(response.data["existing_count"], 0)
        selected = list(Resource.objects.filter(id__in=response.data["resource_ids"]))
        self.assertEqual({resource.kind for resource in selected},
                         {Resource.Kind.PDF, Resource.Kind.LINK})
        self.assertTrue(all(resource.classroom_id == self.target.id for resource in selected))
        self.assertTrue(all(resource.visibility == Resource.Visibility.TEACHER_PRIVATE for resource in selected))
        self.assertEqual(
            next(resource for resource in selected if resource.kind == Resource.Kind.PDF).asset_id,
            self.asset.id,
        )
        self.assertEqual(ClassMemory.objects.count(), 1)
        self.assertEqual(self.memory.snapshot["annotations"][0]["strokes"][0]["id"], "old-stroke")
        self.assertEqual(TeachingSession.objects.count(), 1)
        self.assertEqual(TeachingSession.objects.filter(classroom=self.target).count(), 0)
        self.assertEqual(ClassMemory.objects.filter(classroom=self.target).count(), 0)
        student_client = APIClient()
        student_client.force_login(self.student)
        student_read = student_client.get(f"/api/classes/{self.target.id}/resources/")
        self.assertEqual(student_read.status_code, status.HTTP_200_OK)
        self.assertEqual(student_read.data, [])

        again = self.client.post(self.url, {}, format="json")
        self.assertEqual(again.status_code, status.HTTP_200_OK)
        self.assertEqual(again.data["resource_ids"], response.data["resource_ids"])
        self.assertEqual(again.data["created_count"], 0)
        self.assertEqual(again.data["existing_count"], 2)

    def test_teacher_can_explicitly_choose_class_visible_and_existing_visibility_stays_unchanged(self):
        private = self.client.post(self.url, {}, format="json")
        self.assertEqual(private.status_code, status.HTTP_200_OK)
        result = self.client.post(self.url, {"visibility": "class-visible"}, format="json")
        self.assertEqual(result.status_code, status.HTTP_200_OK)
        self.assertEqual(result.data["created_count"], 0)
        self.assertTrue(all(
            Resource.objects.get(pk=resource_id).visibility == Resource.Visibility.TEACHER_PRIVATE
            for resource_id in result.data["resource_ids"]
        ))

        self.target.resources.all().delete()
        visible = self.client.post(self.url, {"visibility": "class-visible"}, format="json")
        self.assertEqual(visible.status_code, status.HTTP_200_OK)
        self.assertEqual(visible.data["created_count"], 2)
        self.assertTrue(all(
            Resource.objects.get(pk=resource_id).visibility == Resource.Visibility.CLASS_VISIBLE
            for resource_id in visible.data["resource_ids"]
        ))

    def test_non_teacher_and_wrong_class_are_denied(self):
        outsider_client = APIClient()
        outsider_client.force_login(self.other_teacher)
        denied = outsider_client.post(self.url, {}, format="json")
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)
        student_client = APIClient()
        student_client.force_login(self.student)
        student_denied = student_client.post(self.url, {}, format="json")
        self.assertEqual(student_denied.status_code, status.HTTP_403_FORBIDDEN)

        self.assertEqual(
            self.client.post(
                f"/api/classes/{self.outsider.id}/reuse-memory/{self.memory.id}/",
                {}, format="json",
            ).status_code, status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(
                f"/api/classes/{self.source.id}/reuse-memory/{self.memory.id}/",
                {}, format="json",
            ).status_code, status.HTTP_400_BAD_REQUEST,
        )

    def test_source_teacher_permission_and_entitlement_remain_required(self):
        TeachingEntitlement.objects.filter(user=self.teacher).update(enabled=False)
        denied = self.client.post(self.url, {}, format="json")
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)
        TeachingEntitlement.objects.filter(user=self.teacher).update(enabled=True)

        ClassMembership.objects.filter(
            classroom=self.source, user=self.teacher,
        ).update(status=ClassMembership.Status.PAUSED)
        denied_source = self.client.post(self.url, {}, format="json")
        self.assertEqual(denied_source.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.target.resources.count(), 0)

    def test_invalid_visibility_and_locked_target_are_rejected_without_import(self):
        for value in ("present-only", "anything", True, None):
            with self.subTest(visibility=value):
                resp = self.client.post(self.url, {"visibility": value}, format="json")
                self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.target.resources.count(), 0)
        self.target.operational_status = Classroom.OperationalStatus.SUSPENDED
        self.target.save(update_fields=["operational_status"])
        refused = self.client.post(self.url, {}, format="json")
        self.assertEqual(refused.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(self.target.resources.count(), 0)
