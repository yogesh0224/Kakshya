import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from authenticate.models import TeachingEntitlement, User
from .models import ClassJoinRequest, ClassMembership, Classroom, Resource, ResourceAsset


class ClassroomApiTests(APITestCase):
    def setUp(self):
        self.media_dir = tempfile.TemporaryDirectory()
        self.media_override = override_settings(MEDIA_ROOT=self.media_dir.name)
        self.media_override.enable()
        self.addCleanup(self.media_override.disable)
        self.addCleanup(self.media_dir.cleanup)

        self.teacher = User.objects.create_user(
            username="teacher",
            email="teacher@example.com",
            display_name="Teacher",
            password="Correct-Horse-71!",
        )
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        self.student = User.objects.create_user(
            username="student",
            email="student@example.com",
            display_name="Student",
            password="Correct-Horse-71!",
        )

    def create_classroom(self):
        classroom = Classroom.objects.create(
            name="DBMS",
            subject="Database Management Systems",
            institution="Kakshya College",
            schedule_days="Sun, Tue, Thu",
            schedule_time="6:00 PM – 7:00 PM",
            created_by=self.teacher,
        )
        ClassMembership.objects.create(
            classroom=classroom,
            user=self.teacher,
            role=ClassMembership.Role.TEACHER,
        )
        return classroom

    def test_create_class_creates_teacher_membership(self):
        self.client.force_login(self.teacher)
        response = self.client.post(
            "/api/classes/",
            {
                "name": "DBMS",
                "subject": "Database Management Systems",
                "institution": "Kakshya College",
                "schedule_days": "Sun, Tue, Thu",
                "schedule_time": "6:00 PM – 7:00 PM",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        classroom = Classroom.objects.get(id=response.data["id"])
        membership = ClassMembership.objects.get(
            classroom=classroom,
            user=self.teacher,
        )
        self.assertEqual(membership.role, ClassMembership.Role.TEACHER)
        self.assertEqual(membership.status, ClassMembership.Status.ACTIVE)
        self.assertEqual(response.data["membership_role"], "teacher")
        self.assertTrue(response.data["is_creator"])
        self.assertEqual(response.data["institution"], "Kakshya College")

    def test_account_without_teaching_access_cannot_create_class(self):
        self.client.force_login(self.student)
        response = self.client.post(
            "/api/classes/",
            {"name": "Should not exist"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(Classroom.objects.count(), 0)

    def test_students_only_receive_class_visible_resources(self):
        classroom = self.create_classroom()
        ClassMembership.objects.create(
            classroom=classroom,
            user=self.student,
            role=ClassMembership.Role.STUDENT,
        )
        Resource.objects.create(
            classroom=classroom,
            uploaded_by=self.teacher,
            name="Shared.pdf",
            kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.CLASS_VISIBLE,
        )
        Resource.objects.create(
            classroom=classroom,
            uploaded_by=self.teacher,
            name="Teacher notes.pdf",
            kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.TEACHER_PRIVATE,
        )

        self.client.force_login(self.student)
        response = self.client.get(f"/api/classes/{classroom.id}/resources/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item["name"] for item in response.data], ["Shared.pdf"])

    def test_class_list_returns_current_membership_role_and_student_count(self):
        classroom = self.create_classroom()
        ClassMembership.objects.create(
            classroom=classroom,
            user=self.student,
            role=ClassMembership.Role.STUDENT,
        )

        self.client.force_login(self.teacher)
        teacher_response = self.client.get("/api/classes/")
        self.assertEqual(teacher_response.status_code, status.HTTP_200_OK)
        self.assertEqual(teacher_response.data[0]["membership_role"], "teacher")
        self.assertTrue(teacher_response.data[0]["is_creator"])
        self.assertEqual(teacher_response.data[0]["student_count"], 1)

        self.client.force_login(self.student)
        student_response = self.client.get("/api/classes/")
        self.assertEqual(student_response.status_code, status.HTTP_200_OK)
        self.assertEqual(student_response.data[0]["membership_role"], "student")
        self.assertFalse(student_response.data[0]["is_creator"])
        self.assertEqual(student_response.data[0]["teacher_name"], "Teacher")

    def test_lookup_join_request_and_approval_flow(self):
        classroom = self.create_classroom()

        self.client.logout()
        lookup = self.client.get(
            "/api/classes/lookup/",
            {"code": classroom.class_code.lower()},
        )
        self.assertEqual(lookup.status_code, status.HTTP_200_OK)
        self.assertEqual(lookup.data["id"], str(classroom.id))
        self.assertIsNone(lookup.data["membership_role"])

        self.client.force_login(self.student)
        join_request = self.client.post(
            f"/api/classes/{classroom.id}/join-requests/",
            {"method": "Invite link"},
            format="json",
        )
        self.assertEqual(join_request.status_code, status.HTTP_201_CREATED)
        self.assertEqual(join_request.data["status"], ClassJoinRequest.Status.PENDING)

        self.client.force_login(self.teacher)
        queue = self.client.get(f"/api/classes/{classroom.id}/join-requests/")
        self.assertEqual(queue.status_code, status.HTTP_200_OK)
        self.assertEqual(len(queue.data), 1)
        self.assertEqual(queue.data[0]["email"], self.student.email)

        approval = self.client.post(
            f"/api/classes/{classroom.id}/join-requests/{join_request.data['id']}/approve/",
            {},
            format="json",
        )
        self.assertEqual(approval.status_code, status.HTTP_200_OK)
        self.assertEqual(approval.data["role"], ClassMembership.Role.STUDENT)

        self.client.force_login(self.student)
        classes = self.client.get("/api/classes/")
        self.assertEqual(classes.status_code, status.HTTP_200_OK)
        self.assertEqual(classes.data[0]["id"], str(classroom.id))
        self.assertEqual(classes.data[0]["membership_role"], ClassMembership.Role.STUDENT)

    def test_teacher_can_add_and_remove_existing_account_membership(self):
        classroom = self.create_classroom()
        self.client.force_login(self.teacher)

        added = self.client.post(
            f"/api/classes/{classroom.id}/memberships/",
            {"email": self.student.email, "role": "student"},
            format="json",
        )
        self.assertEqual(added.status_code, status.HTTP_201_CREATED)

        removed = self.client.delete(
            f"/api/classes/{classroom.id}/memberships/{added.data['id']}/"
        )
        self.assertEqual(removed.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(
            ClassMembership.objects.filter(
                classroom=classroom,
                user=self.student,
            ).exists()
        )


    def test_teacher_can_create_update_and_delete_link_resource(self):
        classroom = self.create_classroom()
        ClassMembership.objects.create(
            classroom=classroom,
            user=self.student,
            role=ClassMembership.Role.STUDENT,
        )
        self.client.force_login(self.teacher)

        created = self.client.post(
            f"/api/classes/{classroom.id}/resources/",
            {
                "name": "SQL reference",
                "kind": Resource.Kind.LINK,
                "visibility": Resource.Visibility.CLASS_VISIBLE,
                "source_url": "https://example.com/sql",
            },
            format="json",
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertEqual(created.data["classroom_id"], str(classroom.id))

        self.client.force_login(self.student)
        visible = self.client.get(f"/api/resources/{created.data['id']}/")
        self.assertEqual(visible.status_code, status.HTTP_200_OK)
        self.assertEqual(visible.data["source_url"], "https://example.com/sql")

        self.client.force_login(self.teacher)
        updated = self.client.patch(
            f"/api/resources/{created.data['id']}/",
            {"visibility": Resource.Visibility.TEACHER_PRIVATE},
            format="json",
        )
        self.assertEqual(updated.status_code, status.HTTP_200_OK)
        self.assertEqual(
            updated.data["visibility"],
            Resource.Visibility.TEACHER_PRIVATE,
        )

        self.client.force_login(self.student)
        hidden = self.client.get(f"/api/resources/{created.data['id']}/")
        self.assertEqual(hidden.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_login(self.teacher)
        deleted = self.client.delete(f"/api/resources/{created.data['id']}/")
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Resource.objects.filter(id=created.data["id"]).exists())

    def test_link_resource_requires_source_url(self):
        classroom = self.create_classroom()
        self.client.force_login(self.teacher)

        response = self.client.post(
            f"/api/classes/{classroom.id}/resources/",
            {
                "name": "Broken link",
                "kind": Resource.Kind.LINK,
                "visibility": Resource.Visibility.CLASS_VISIBLE,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("source_url", response.data)

    def test_file_resource_requires_persisted_storage(self):
        classroom = self.create_classroom()
        self.client.force_login(self.teacher)

        response = self.client.post(
            f"/api/classes/{classroom.id}/resources/",
            {
                "name": "Local only.pdf",
                "kind": Resource.Kind.PDF,
                "visibility": Resource.Visibility.CLASS_VISIBLE,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("asset_id", response.data)
    def test_teacher_uploads_asset_shares_it_and_student_downloads_file(self):
        classroom = self.create_classroom()
        ClassMembership.objects.create(
            classroom=classroom,
            user=self.student,
            role=ClassMembership.Role.STUDENT,
        )
        self.client.force_login(self.teacher)

        upload = self.client.post(
            "/api/library/assets/",
            {
                "file": SimpleUploadedFile(
                    "lesson.pdf",
                    b"%PDF-1.4 Kakshya lesson",
                    content_type="application/pdf",
                )
            },
            format="multipart",
        )
        self.assertEqual(upload.status_code, status.HTTP_201_CREATED)
        self.assertEqual(upload.data["original_name"], "lesson.pdf")
        self.assertEqual(upload.data["kind"], ResourceAsset.Kind.PDF)
        self.assertGreater(upload.data["size_bytes"], 0)

        shared = self.client.post(
            f"/api/classes/{classroom.id}/resources/",
            {
                "name": "Lesson.pdf",
                "kind": Resource.Kind.PDF,
                "visibility": Resource.Visibility.CLASS_VISIBLE,
                "asset_id": upload.data["id"],
            },
            format="json",
        )
        self.assertEqual(shared.status_code, status.HTTP_201_CREATED)
        self.assertEqual(shared.data["asset_id"], upload.data["id"])
        self.assertEqual(
            shared.data["download_url"],
            f"/api/resources/{shared.data['id']}/file/",
        )

        shared_again = self.client.post(
            f"/api/classes/{classroom.id}/resources/",
            {
                "name": "Lesson renamed.pdf",
                "kind": Resource.Kind.PDF,
                "visibility": Resource.Visibility.CLASS_VISIBLE,
                "asset_id": upload.data["id"],
            },
            format="json",
        )
        self.assertEqual(shared_again.status_code, status.HTTP_200_OK)
        self.assertEqual(shared_again.data["id"], shared.data["id"])
        self.assertEqual(
            Resource.objects.filter(
                classroom=classroom,
                asset_id=upload.data["id"],
            ).count(),
            1,
        )

        library = self.client.get("/api/library/assets/")
        self.assertEqual(library.status_code, status.HTTP_200_OK)
        self.assertEqual(library.data[0]["classes"], ["DBMS"])
        self.assertEqual(library.data[0]["class_ids"], [str(classroom.id)])

        self.client.force_login(self.student)
        file_response = self.client.get(shared.data["download_url"])
        self.assertEqual(file_response.status_code, status.HTTP_200_OK)
        body = b"".join(file_response.streaming_content)
        self.assertEqual(body, b"%PDF-1.4 Kakshya lesson")
        self.assertEqual(file_response["Cache-Control"], "private, no-store")

    def test_student_cannot_download_hidden_file_resource(self):
        classroom = self.create_classroom()
        ClassMembership.objects.create(
            classroom=classroom,
            user=self.student,
            role=ClassMembership.Role.STUDENT,
        )
        asset = ResourceAsset.objects.create(
            uploaded_by=self.teacher,
            original_name="private.pdf",
            kind=ResourceAsset.Kind.PDF,
            file=SimpleUploadedFile("private.pdf", b"private"),
            size_bytes=7,
        )
        resource = Resource.objects.create(
            classroom=classroom,
            uploaded_by=self.teacher,
            name="Private.pdf",
            kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.TEACHER_PRIVATE,
            asset=asset,
        )

        self.client.force_login(self.student)
        response = self.client.get(f"/api/resources/{resource.id}/file/")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_cannot_share_another_teachers_asset(self):
        classroom = self.create_classroom()
        other_teacher = User.objects.create_user(
            username="other-teacher",
            email="other@example.com",
            display_name="Other Teacher",
            password="Correct-Horse-71!",
        )
        asset = ResourceAsset.objects.create(
            uploaded_by=other_teacher,
            original_name="other.pdf",
            kind=ResourceAsset.Kind.PDF,
            file=SimpleUploadedFile("other.pdf", b"other"),
            size_bytes=5,
        )

        self.client.force_login(self.teacher)
        response = self.client.post(
            f"/api/classes/{classroom.id}/resources/",
            {
                "name": "Other.pdf",
                "kind": Resource.Kind.PDF,
                "visibility": Resource.Visibility.CLASS_VISIBLE,
                "asset_id": str(asset.id),
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("asset_id", response.data)

    def test_library_rejects_unsupported_upload_type(self):
        self.client.force_login(self.teacher)
        response = self.client.post(
            "/api/library/assets/",
            {
                "file": SimpleUploadedFile(
                    "malware.exe",
                    b"not allowed",
                    content_type="application/octet-stream",
                )
            },
            format="multipart",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("file", response.data)

