import io
import tempfile
import zipfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.test import override_settings
from django.test.utils import CaptureQueriesContext
from rest_framework import status
from rest_framework.test import APIClient, APIRequestFactory, APITestCase, force_authenticate
from pypdf import PdfWriter

from teaching.models import ClassMemory, TeachingMoment, TeachingSession

from authenticate.models import TeachingEntitlement, User
from .models import ClassJoinRequest, ClassMembership, Classroom, Resource, ResourceAsset


def make_minimal_pptx_bytes():
    buffer = io.BytesIO()
    presentation = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
 xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
 xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldIdLst>
    <p:sldId id="256" r:id="rId1"/>
    <p:sldId id="257" r:id="rId2"/>
  </p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000"/>
</p:presentation>"""
    rels = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Target="slides/slide1.xml" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide"/>
  <Relationship Id="rId2" Target="slides/slide2.xml" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide"/>
</Relationships>"""

    def slide_xml(text):
        return f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
 xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
 xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="914400" y="914400"/><a:ext cx="7315200" cy="1371600"/></a:xfrm>
        </p:spPr>
        <p:txBody>
          <a:bodyPr/><a:lstStyle/>
          <a:p><a:r><a:rPr sz="3200" b="1"/><a:t>{text}</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>"""

    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("ppt/presentation.xml", presentation)
        archive.writestr("ppt/_rels/presentation.xml.rels", rels)
        archive.writestr("ppt/slides/slide1.xml", slide_xml("First slide"))
        archive.writestr("ppt/slides/slide2.xml", slide_xml("Second slide"))
    return buffer.getvalue()


def close_file_response(response):
    file_to_stream = getattr(response, "file_to_stream", None)
    if file_to_stream and hasattr(file_to_stream, "close"):
        file_to_stream.close()


class ClassroomApiTests(APITestCase):
    def setUp(self):
        self.media_dir = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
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

    def test_class_list_queries_do_not_grow_with_number_of_classes(self):
        # A full Django test-client GET also measures session/auth/password
        # middleware DB reads. Those are fixed per HTTP request, not an N+1
        # caused by classroom list serialization. Measure the view itself
        # before/after adding 11 classes and still exercise its real route.
        from .views import ClassListCreateView

        factory = APIRequestFactory()

        def view_with_query_count():
            request = factory.get("/api/classes/")
            force_authenticate(request, user=self.teacher)
            with CaptureQueriesContext(connection) as queries:
                response = ClassListCreateView.as_view()(request)
                payload = list(response.data)
            return payload, len(queries)

        for index in range(12):
            classroom = Classroom.objects.create(
                name=f"Course {index}", created_by=self.teacher,
            )
            ClassMembership.objects.create(
                classroom=classroom, user=self.teacher,
                role=ClassMembership.Role.TEACHER,
            )
            ClassMembership.objects.create(
                classroom=classroom, user=self.student,
                role=ClassMembership.Role.STUDENT,
            )
            if index == 0:
                one_class, single_count = view_with_query_count()

        all_classes, many_count = view_with_query_count()
        self.assertEqual(len(one_class), 1)
        self.assertEqual(len(all_classes), 12)
        self.assertTrue(all(
            classroom["membership_role"] == "teacher"
            and classroom["student_count"] == 1
            for classroom in all_classes
        ))
        # Stronger than lifting the old five-query threshold: catches growth
        # as classrooms are added while retaining the same view budget.
        self.assertLessEqual(
            many_count, 5,
            f"Class list view should batch role/count lookups: {many_count} queries",
        )
        self.assertLessEqual(
            many_count, single_count + 1,
            f"Class list query count grew from {single_count} to {many_count}",
        )

        self.client.force_login(self.teacher)
        actual_response = self.client.get("/api/classes/")
        self.assertEqual(actual_response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(actual_response.data), 12)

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

    def test_join_status_is_private_and_refusal_requires_explicit_retry(self):
        classroom = self.create_classroom()
        base = f"/api/classes/{classroom.id}/join-requests/"
        mine = base + "mine/"

        self.client.force_login(self.student)
        self.assertEqual(self.client.get(mine).data["status"], "none")
        posted = self.client.post(base, {"method": "Class code"}, format="json")
        self.assertEqual(posted.status_code, status.HTTP_201_CREATED)
        self.assertEqual(self.client.get(mine).data["status"], "pending")
        again = self.client.post(base, {"method": "Invite link"}, format="json")
        self.assertEqual(again.status_code, status.HTTP_200_OK)
        self.assertTrue(again.data["already_requested"])

        self.client.force_login(self.teacher)
        self.assertEqual(self.client.get(mine).data["status"], "approved")
        rejected = self.client.post(
            base + str(posted.data["id"]) + "/decline/", {}, format="json",
        )
        self.assertEqual(rejected.status_code, status.HTTP_200_OK)
        self.client.force_login(self.student)
        self.assertEqual(self.client.get(mine).data["status"], "declined")
        refused = self.client.post(base, {"method": "Class code"}, format="json")
        self.assertEqual(refused.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(refused.data["request_status"], "declined")
        self.assertEqual(self.client.get(mine).data["status"], "declined")
        retry = self.client.post(
            base, {"method": "Class code", "retry_declined": True}, format="json",
        )
        self.assertEqual(retry.status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get(mine).data["status"], "pending")

        self.client.force_login(self.teacher)
        approved = self.client.post(
            base + str(posted.data["id"]) + "/approve/", {}, format="json",
        )
        self.assertEqual(approved.status_code, status.HTTP_200_OK)
        self.client.force_login(self.student)
        self.assertEqual(self.client.get(mine).data["status"], "approved")
        self.assertEqual(self.client.get(mine).data["membership_role"], "student")
        # The applicant's own endpoint exposes no other student identity.
        self.assertNotIn("email", self.client.get(mine).data)
        self.client.logout()
        self.assertIn(self.client.get(mine).status_code, (401, 403))

    def test_my_join_request_list_is_account_scoped_and_not_a_membership(self):
        classroom = self.create_classroom()
        second = self.create_classroom()
        stranger = User.objects.create_user(
            username="other-applicant", email="other-applicant@example.test",
            password="Correct-Horse-71!",
        )
        ClassJoinRequest.objects.create(classroom=second, user=stranger)

        self.client.force_login(self.student)
        joined = self.client.post(
            f"/api/classes/{classroom.id}/join-requests/",
            {"method": "Class code"}, format="json",
        )
        self.assertEqual(joined.status_code, status.HTTP_201_CREATED)
        with CaptureQueriesContext(connection) as queries:
            response = self.client.get("/api/classes/join-requests/mine/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertLessEqual(len(queries), 5, "List must not run one lookup per request")
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["status"], "pending")
        self.assertEqual(response.data[0]["class_id"], str(classroom.id))
        self.assertEqual(response.data[0]["class_code"], classroom.class_code)
        self.assertEqual(response.data[0]["class_name"], classroom.name)
        self.assertNotIn("email", str(response.data))
        self.assertNotIn("resolved_by", str(response.data))
        self.assertEqual(self.client.get("/api/classes/").data, [])

        # The list stays bounded in query count as the student's request
        # history grows; neither user nor class details are loaded per row.
        for _ in range(8):
            other_class = self.create_classroom()
            ClassJoinRequest.objects.create(classroom=other_class, user=self.student)
        with CaptureQueriesContext(connection) as larger_queries:
            larger = self.client.get("/api/classes/join-requests/mine/")
        self.assertEqual(len(larger.data), 9)
        self.assertLessEqual(len(larger_queries), len(queries) + 1)

        self.client.force_login(stranger)
        listing = self.client.get("/api/classes/join-requests/mine/")
        self.assertEqual(listing.status_code, status.HTTP_200_OK)
        self.assertEqual([item["class_id"] for item in listing.data], [str(second.id)])
        self.client.logout()
        self.assertIn(
            self.client.get("/api/classes/join-requests/mine/").status_code,
            (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN),
        )

    def test_my_join_request_list_tracks_decline_approval_and_pause(self):
        classroom = self.create_classroom()
        base = f"/api/classes/{classroom.id}/join-requests/"
        listing = "/api/classes/join-requests/mine/"
        self.client.force_login(self.student)
        request = self.client.post(base, {"method": "Class code"}, format="json")
        self.assertEqual(request.status_code, status.HTTP_201_CREATED)

        self.client.force_login(self.teacher)
        denied = self.client.post(
            base + str(request.data["id"]) + "/decline/", {}, format="json",
        )
        self.assertEqual(denied.status_code, status.HTTP_200_OK)
        self.client.force_login(self.student)
        self.assertEqual(self.client.get(listing).data[0]["status"], "declined")
        self.assertEqual(self.client.post(
            base, {"method": "Class code"}, format="json",
        ).status_code, status.HTTP_409_CONFLICT)
        retry = self.client.post(
            base, {"method": "Class code", "retry_declined": True}, format="json",
        )
        self.assertEqual(retry.status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get(listing).data[0]["status"], "pending")

        self.client.force_login(self.teacher)
        approved = self.client.post(
            base + str(request.data["id"]) + "/approve/", {}, format="json",
        )
        self.assertEqual(approved.status_code, status.HTTP_200_OK)
        self.client.force_login(self.student)
        self.assertEqual(self.client.get(listing).data[0]["status"], "approved")
        ClassMembership.objects.filter(
            classroom=classroom, user=self.student,
        ).update(status=ClassMembership.Status.PAUSED)
        self.assertEqual(self.client.get(listing).data[0]["status"], "paused")
        ClassMembership.objects.filter(
            classroom=classroom, user=self.student,
        ).update(status=ClassMembership.Status.ACTIVE)
        self.assertEqual(self.client.get(listing).data[0]["status"], "approved")

    def test_join_status_reports_paused_membership_not_active(self):
        classroom = self.create_classroom()
        membership = ClassMembership.objects.create(
            classroom=classroom, user=self.student,
            role=ClassMembership.Role.STUDENT, status=ClassMembership.Status.PAUSED,
        )
        self.client.force_login(self.student)
        path = f"/api/classes/{classroom.id}/join-requests/mine/"
        self.assertEqual(self.client.get(path).data["status"], "paused")
        denied = self.client.post(
            f"/api/classes/{classroom.id}/join-requests/",
            {"method": "Class code"}, format="json",
        )
        self.assertEqual(denied.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(denied.data["request_status"], "paused")
        self.assertFalse(ClassJoinRequest.objects.filter(
            classroom=classroom, user=self.student,
        ).exists())
        membership.status = ClassMembership.Status.ACTIVE
        membership.save(update_fields=["status"])
        self.assertEqual(self.client.get(path).data["status"], "approved")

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
        self.assertEqual(shared.data["storage_key"], "")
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

    def test_students_cannot_read_legacy_class_visible_foreign_library_asset(self):
        # Simulate a broken import: the Resource says Teacher A shared
        # a file, but its actual library bytes belong to a different user.
        classroom = self.create_classroom()
        ClassMembership.objects.create(
            classroom=classroom, user=self.student, role=ClassMembership.Role.STUDENT,
        )
        foreign = User.objects.create_user(
            username="legacy-foreign-file-owner",
            email="legacy-foreign@example.test",
            password="Correct-Horse-71!",
        )
        foreign_asset = ResourceAsset.objects.create(
            uploaded_by=foreign, original_name="foreign.pdf",
            kind=ResourceAsset.Kind.PDF, size_bytes=15,
            file=SimpleUploadedFile("foreign.pdf", b"%PDF-1.4 secret"),
        )
        leaked = Resource.objects.create(
            classroom=classroom, uploaded_by=self.teacher, asset=foreign_asset,
            name="Forged shared document", kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.CLASS_VISIBLE,
        )
        # Links cannot smuggle an attached asset even if the owner matches.
        own_asset = ResourceAsset.objects.create(
            uploaded_by=self.teacher, original_name="shared.pdf",
            kind=ResourceAsset.Kind.PDF, size_bytes=14,
            file=SimpleUploadedFile("shared.pdf", b"%PDF-1.4 owned"),
        )
        link_asset = ResourceAsset.objects.create(
            uploaded_by=self.teacher, original_name="badlink.pdf",
            kind=ResourceAsset.Kind.PDF, size_bytes=15,
            file=SimpleUploadedFile("badlink.pdf", b"%PDF-1.4 linked"),
        )
        attached_link = Resource.objects.create(
            classroom=classroom, uploaded_by=self.teacher, asset=link_asset,
            name="Forged link", kind=Resource.Kind.LINK,
            source_url="https://example.test/legitimate",
            visibility=Resource.Visibility.CLASS_VISIBLE,
        )
        own = Resource.objects.create(
            classroom=classroom, uploaded_by=self.teacher, asset=own_asset,
            name="Correctly shared file", kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.CLASS_VISIBLE,
        )
        self.client.force_login(self.student)
        visible = self.client.get(f"/api/classes/{classroom.pk}/resources/")
        self.assertEqual(visible.status_code, 200)
        self.assertEqual([str(item["id"]) for item in visible.data], [str(own.pk)])
        for resource in (leaked, attached_link):
            root = f"/api/resources/{resource.pk}/"
            for suffix in ("", "file/", "preview/", "rendered/", "pptx-media/"):
                with self.subTest(resource=resource.name, route=suffix):
                    denied = self.client.get(root + suffix)
                    self.assertEqual(denied.status_code, 403)
        original = self.client.get(f"/api/resources/{own.pk}/file/")
        try:
            self.assertEqual(original.status_code, 200)
            self.assertEqual(b"".join(original.streaming_content), b"%PDF-1.4 owned")
        finally:
            close_file_response(original)

    def test_two_teachers_have_separate_class_materials_and_management_permissions(self):
        classroom = self.create_classroom()
        second = User.objects.create_user(
            username="second-teacher-class-materials",
            email="second-teacher-materials@example.com",
            display_name="Second Teacher",
            password="Correct-Horse-71!",
        )
        TeachingEntitlement.objects.create(user=second, enabled=True)
        ClassMembership.objects.create(
            classroom=classroom, user=second, role=ClassMembership.Role.TEACHER,
        )
        ClassMembership.objects.create(
            classroom=classroom, user=self.student, role=ClassMembership.Role.STUDENT,
        )
        first_private = Resource.objects.create(
            classroom=classroom, uploaded_by=self.teacher,
            name="Teacher A private", kind=Resource.Kind.LINK,
            source_url="https://example.test/private",
            visibility=Resource.Visibility.TEACHER_PRIVATE,
        )
        first_shared = Resource.objects.create(
            classroom=classroom, uploaded_by=self.teacher,
            name="Teacher A shared", kind=Resource.Kind.LINK,
            source_url="https://example.test/shared",
            visibility=Resource.Visibility.CLASS_VISIBLE,
        )
        second_shared = Resource.objects.create(
            classroom=classroom, uploaded_by=second,
            name="Teacher B shared", kind=Resource.Kind.LINK,
            source_url="https://example.test/second",
            visibility=Resource.Visibility.CLASS_VISIBLE,
        )
        endpoint = f"/api/classes/{classroom.id}/resources/"

        self.client.force_login(self.teacher)
        names_a = [entry["name"] for entry in self.client.get(endpoint).data]
        self.assertCountEqual(names_a, ["Teacher A private", "Teacher A shared"])
        self.assertEqual(
            self.client.get(f"/api/resources/{first_shared.id}/").data["uploaded_by_id"],
            str(self.teacher.id),
        )

        self.client.force_login(second)
        names_b = [entry["name"] for entry in self.client.get(endpoint).data]
        self.assertEqual(names_b, ["Teacher B shared"])
        self.assertEqual(
            self.client.get(f"/api/resources/{second_shared.id}/").data["uploaded_by_id"],
            str(second.id),
        )
        self.assertEqual(self.client.get(f"/api/resources/{first_private.id}/").status_code, 403)
        self.assertEqual(self.client.get(f"/api/resources/{first_shared.id}/").status_code, 403)
        self.assertEqual(self.client.patch(
            f"/api/resources/{first_shared.id}/",
            {"name": "Stolen rename"}, format="json",
        ).status_code, 403)
        self.assertEqual(self.client.delete(f"/api/resources/{first_shared.id}/").status_code, 403)
        first_shared.refresh_from_db()
        self.assertEqual(first_shared.name, "Teacher A shared")

        self.client.force_login(self.student)
        student_names = [entry["name"] for entry in self.client.get(endpoint).data]
        self.assertCountEqual(student_names, ["Teacher A shared", "Teacher B shared"])

    def test_class_files_must_exist_in_this_teachers_library(self):
        classroom = self.create_classroom()
        other = User.objects.create_user(
            username="original-upload-owner",
            email="original-upload-owner@example.test",
            display_name="Original Upload Owner",
            password="Correct-Horse-71!",
        )
        foreign_asset = ResourceAsset.objects.create(
            uploaded_by=other, original_name="other.pdf",
            kind=ResourceAsset.Kind.PDF, size_bytes=4,
            file=SimpleUploadedFile("other.pdf", b"%PDF", content_type="application/pdf"),
        )
        own_asset = ResourceAsset.objects.create(
            uploaded_by=self.teacher, original_name="mine.pdf",
            kind=ResourceAsset.Kind.PDF, size_bytes=4,
            file=SimpleUploadedFile("mine.pdf", b"%PDF", content_type="application/pdf"),
        )
        own_file = Resource.objects.create(
            classroom=classroom, uploaded_by=self.teacher, name="My Library file",
            kind=Resource.Kind.PDF, asset=own_asset,
        )
        # These rows can remain from earlier versions or broken imports.
        # Even if their Resource.uploaded_by points at the current teacher,
        # their file does not belong to this teacher's Library.
        foreign_file = Resource.objects.create(
            classroom=classroom, uploaded_by=self.teacher, name="Other teacher's file",
            kind=Resource.Kind.PDF, asset=foreign_asset,
        )
        orphan_file = Resource.objects.create(
            classroom=classroom, uploaded_by=self.teacher, name="Old file without asset",
            kind=Resource.Kind.PDF, storage_key="old-uploads/orphan.pdf",
        )
        own_link = Resource.objects.create(
            classroom=classroom, uploaded_by=self.teacher, name="My link",
            kind=Resource.Kind.LINK, source_url="https://example.test/teaching",
        )
        self.client.force_login(self.teacher)
        endpoint = f"/api/classes/{classroom.id}/resources/"
        listed = self.client.get(endpoint)
        self.assertEqual(listed.status_code, 200)
        self.assertCountEqual(
            [str(row["id"]) for row in listed.data],
            [str(own_file.id), str(own_link.id)],
        )
        for hidden in (foreign_file, orphan_file):
            with self.subTest(resource=hidden.name):
                self.assertEqual(self.client.get(f"/api/resources/{hidden.id}/").status_code, 403)
                self.assertEqual(self.client.get(f"/api/resources/{hidden.id}/file/").status_code, 403)
                self.assertEqual(self.client.get(f"/api/resources/{hidden.id}/preview/").status_code, 403)
        self.assertEqual(self.client.get(f"/api/resources/{own_file.id}/").status_code, 200)
        library = self.client.get("/api/library/assets/")
        self.assertEqual(library.status_code, 200)
        self.assertEqual([str(row["id"]) for row in library.data], [str(own_asset.id)])

    def test_other_teacher_cannot_fetch_file_or_preview_even_if_shared_with_students(self):
        classroom = self.create_classroom()
        second = User.objects.create_user(
            username="resource-reader-b",
            email="reader-b@example.com",
            display_name="Resource Reader B",
            password="Correct-Horse-71!",
        )
        TeachingEntitlement.objects.create(user=second, enabled=True)
        ClassMembership.objects.create(
            classroom=classroom, user=second, role=ClassMembership.Role.TEACHER,
        )
        ClassMembership.objects.create(
            classroom=classroom, user=self.student, role=ClassMembership.Role.STUDENT,
        )
        pdf = io.BytesIO()
        writer = PdfWriter()
        writer.add_blank_page(width=612, height=792)
        writer.write(pdf)
        data = pdf.getvalue()
        asset = ResourceAsset.objects.create(
            uploaded_by=self.teacher, original_name="shared.pdf",
            kind=ResourceAsset.Kind.PDF, size_bytes=len(data),
            file=SimpleUploadedFile("shared.pdf", data, content_type="application/pdf"),
        )
        resource = Resource.objects.create(
            classroom=classroom, uploaded_by=self.teacher,
            name="Shared for students only", kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.CLASS_VISIBLE, asset=asset,
        )
        urls = [
            f"/api/resources/{resource.id}/",
            f"/api/resources/{resource.id}/file/",
            f"/api/resources/{resource.id}/file/?download=1",
            f"/api/resources/{resource.id}/preview/",
            f"/api/resources/{resource.id}/pptx-media/?path=ppt/media/example.png",
        ]
        self.client.force_login(second)
        for url in urls:
            with self.subTest(url=url):
                self.assertEqual(self.client.get(url).status_code, 403)

        # Student sharing is independent from teacher ownership.
        self.client.force_login(self.student)
        self.assertEqual(self.client.get(f"/api/resources/{resource.id}/").status_code, 200)
        self.assertEqual(self.client.get(f"/api/resources/{resource.id}/preview/").status_code, 200)
        download = self.client.get(f"/api/resources/{resource.id}/file/")
        self.assertEqual(download.status_code, 200)
        self.assertEqual(b"".join(download.streaming_content), data)
        close_file_response(download)

        self.client.force_login(self.teacher)
        self.assertEqual(self.client.get(f"/api/resources/{resource.id}/").status_code, 200)
        self.assertEqual(self.client.get(f"/api/resources/{resource.id}/preview/").status_code, 200)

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

    def test_pdf_preview_reports_real_page_count(self):
        classroom = self.create_classroom()
        ClassMembership.objects.create(
            classroom=classroom,
            user=self.student,
            role=ClassMembership.Role.STUDENT,
        )

        pdf_buffer = io.BytesIO()
        writer = PdfWriter()
        writer.add_blank_page(width=612, height=792)
        writer.add_blank_page(width=612, height=792)
        writer.write(pdf_buffer)

        asset = ResourceAsset.objects.create(
            uploaded_by=self.teacher,
            original_name="two-pages.pdf",
            kind=ResourceAsset.Kind.PDF,
            file=SimpleUploadedFile(
                "two-pages.pdf",
                pdf_buffer.getvalue(),
                content_type="application/pdf",
            ),
            size_bytes=len(pdf_buffer.getvalue()),
        )
        resource = Resource.objects.create(
            classroom=classroom,
            uploaded_by=self.teacher,
            name="Two pages",
            kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.CLASS_VISIBLE,
            asset=asset,
        )

        self.client.force_login(self.student)
        response = self.client.get(f"/api/resources/{resource.id}/preview/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["kind"], "pdf")
        self.assertEqual(response.data["page_count"], 2)
        self.assertEqual(response["Cache-Control"], "private, no-store")
        self.assertEqual(response["Pragma"], "no-cache")
        self.assertEqual(len(response.data["pages"]), 2)
        self.assertEqual(
            response.data["file_url"],
            f"/api/resources/{resource.id}/file/",
        )

        # Firefox must be allowed to embed a teacher/student-authorized
        # PDF under the same Vite origin. Django defaults to DENY otherwise.
        inline = self.client.get(response.data["file_url"])
        self.assertEqual(inline.status_code, status.HTTP_200_OK)
        self.assertEqual(inline["X-Frame-Options"], "SAMEORIGIN")
        self.assertEqual(inline["Content-Type"], "application/pdf")
        self.assertTrue(inline["Content-Disposition"].startswith("inline"))
        self.assertEqual(inline["Cache-Control"], "private, no-store")
        close_file_response(inline)

        # Explicit downloads must not become embeddable documents.
        download = self.client.get(response.data["file_url"] + "?download=1")
        self.assertEqual(download.status_code, status.HTTP_200_OK)
        self.assertEqual(download["X-Frame-Options"], "DENY")
        self.assertTrue(download["Content-Disposition"].startswith("attachment"))
        close_file_response(download)

    def test_pptx_preview_reports_real_slide_count_and_content(self):
        classroom = self.create_classroom()
        ClassMembership.objects.create(
            classroom=classroom,
            user=self.student,
            role=ClassMembership.Role.STUDENT,
        )
        pptx_bytes = make_minimal_pptx_bytes()
        asset = ResourceAsset.objects.create(
            uploaded_by=self.teacher,
            original_name="lesson.pptx",
            kind=ResourceAsset.Kind.PPTX,
            file=SimpleUploadedFile(
                "lesson.pptx",
                pptx_bytes,
                content_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
            ),
            size_bytes=len(pptx_bytes),
        )
        resource = Resource.objects.create(
            classroom=classroom,
            uploaded_by=self.teacher,
            name="Lesson deck",
            kind=Resource.Kind.PPTX,
            visibility=Resource.Visibility.CLASS_VISIBLE,
            asset=asset,
        )

        self.client.force_login(self.student)
        response = self.client.get(f"/api/resources/{resource.id}/preview/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["kind"], "pptx")
        self.assertEqual(response.data["page_count"], 2)
        self.assertEqual(response.data["slides"][0]["elements"][-1]["text"], "First slide")
        self.assertEqual(response.data["slides"][1]["elements"][-1]["text"], "Second slide")

    def test_private_resource_preview_remains_teacher_only(self):
        classroom = self.create_classroom()
        ClassMembership.objects.create(
            classroom=classroom,
            user=self.student,
            role=ClassMembership.Role.STUDENT,
        )

        pdf_buffer = io.BytesIO()
        writer = PdfWriter()
        writer.add_blank_page(width=612, height=792)
        writer.write(pdf_buffer)

        asset = ResourceAsset.objects.create(
            uploaded_by=self.teacher,
            original_name="private.pdf",
            kind=ResourceAsset.Kind.PDF,
            file=SimpleUploadedFile(
                "private.pdf",
                pdf_buffer.getvalue(),
                content_type="application/pdf",
            ),
            size_bytes=len(pdf_buffer.getvalue()),
        )
        resource = Resource.objects.create(
            classroom=classroom,
            uploaded_by=self.teacher,
            name="Private document",
            kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.TEACHER_PRIVATE,
            asset=asset,
        )

        self.client.force_login(self.student)
        response = self.client.get(f"/api/resources/{resource.id}/preview/")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        # Same-origin embedding is not an authorization bypass.
        forbidden_file = self.client.get(f"/api/resources/{resource.id}/file/")
        self.assertEqual(forbidden_file.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(forbidden_file["X-Frame-Options"], "DENY")

    def test_present_only_preview_is_available_only_while_presented_live(self):
        classroom = self.create_classroom()
        ClassMembership.objects.create(
            classroom=classroom,
            user=self.student,
            role=ClassMembership.Role.STUDENT,
        )

        pdf_buffer = io.BytesIO()
        writer = PdfWriter()
        writer.add_blank_page(width=612, height=792)
        writer.write(pdf_buffer)

        asset = ResourceAsset.objects.create(
            uploaded_by=self.teacher,
            original_name="present-only.pdf",
            kind=ResourceAsset.Kind.PDF,
            file=SimpleUploadedFile(
                "present-only.pdf",
                pdf_buffer.getvalue(),
                content_type="application/pdf",
            ),
            size_bytes=len(pdf_buffer.getvalue()),
        )
        resource = Resource.objects.create(
            classroom=classroom,
            uploaded_by=self.teacher,
            name="Presented document",
            kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.PRESENT_ONLY,
            asset=asset,
        )

        self.client.force_login(self.student)
        before_live = self.client.get(f"/api/resources/{resource.id}/preview/")
        self.assertEqual(before_live.status_code, status.HTTP_403_FORBIDDEN)

        TeachingSession.objects.create(
            classroom=classroom,
            started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
            current_stage={
                "mode": "resource",
                "resource": {
                    "id": str(resource.id),
                    "name": resource.name,
                    "kind": "pdf",
                    "total": 1,
                },
                "page": 1,
            },
        )

        during_live = self.client.get(f"/api/resources/{resource.id}/preview/")
        self.assertEqual(during_live.status_code, status.HTTP_200_OK)
        self.assertEqual(during_live.data["page_count"], 1)

        file_response = self.client.get(f"/api/resources/{resource.id}/file/")
        self.assertEqual(file_response.status_code, status.HTTP_200_OK)
        close_file_response(file_response)

    def test_resource_used_in_teaching_history_cannot_be_deleted(self):
        classroom = self.create_classroom()
        resource = Resource.objects.create(
            classroom=classroom,
            uploaded_by=self.teacher,
            name="Preserved reference",
            kind=Resource.Kind.LINK,
            visibility=Resource.Visibility.CLASS_VISIBLE,
            source_url="https://example.com/preserved",
        )
        session = TeachingSession.objects.create(
            classroom=classroom,
            started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
        )
        session.moments.create(
            sequence=1,
            kind="resource",
            resource=resource,
            resource_position=1,
        )

        self.client.force_login(self.teacher)
        response = self.client.delete(f"/api/resources/{resource.id}/")

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(Resource.objects.filter(id=resource.id).exists())
        self.assertIn("Class Memory", response.data["detail"])

    def test_renamed_class_resource_preserves_saved_memory_and_member_permissions(self):
        classroom = self.create_classroom()
        ClassMembership.objects.create(
            classroom=classroom, user=self.student,
            role=ClassMembership.Role.STUDENT,
        )
        resource = Resource.objects.create(
            classroom=classroom, uploaded_by=self.teacher,
            name="Original geometry reference", kind=Resource.Kind.LINK,
            visibility=Resource.Visibility.CLASS_VISIBLE,
            source_url="https://example.com/geometry",
        )
        session = TeachingSession.objects.create(
            classroom=classroom, started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
        )
        snapshot = {"trace": [{"kind": "resource", "resourceId": str(resource.id),
                              "resourceName": resource.name}]}
        memory = ClassMemory.objects.create(
            classroom=classroom, session=session,
            committed_by=self.teacher, title="Original lesson",
            snapshot=snapshot,
        )
        url = f"/api/resources/{resource.id}/"
        self.client.force_login(self.student)
        denied = self.client.patch(url, {"name": "Student overwrite"}, format="json")
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_login(self.teacher)
        renamed = self.client.patch(url, {"name": "Coordinate proof"}, format="json")
        self.assertEqual(renamed.status_code, status.HTTP_200_OK)
        self.assertEqual(renamed.data["name"], "Coordinate proof")
        resource.refresh_from_db()
        memory.refresh_from_db()
        self.assertEqual(resource.name, "Coordinate proof")
        self.assertEqual(resource.source_url, "https://example.com/geometry")
        self.assertEqual(memory.snapshot, snapshot)

        self.client.force_login(self.student)
        visible = self.client.get(url)
        self.assertEqual(visible.status_code, status.HTTP_200_OK)
        self.assertEqual(visible.data["name"], "Coordinate proof")

    def test_library_rejects_legacy_ppt_upload(self):
        self.client.force_login(self.teacher)
        response = self.client.post(
            "/api/library/assets/",
            {
                "file": SimpleUploadedFile(
                    "legacy.ppt",
                    b"legacy-binary-presentation",
                    content_type="application/vnd.ms-powerpoint",
                )
            },
            format="multipart",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("file", response.data)
        self.assertIn(".pptx", str(response.data["file"]))

    def test_revoked_memory_resource_is_not_student_downloadable(self):
        classroom = self.create_classroom()
        ClassMembership.objects.create(
            classroom=classroom,
            user=self.student,
            role=ClassMembership.Role.STUDENT,
        )

        pdf_buffer = io.BytesIO()
        writer = PdfWriter()
        writer.add_blank_page(width=612, height=792)
        writer.write(pdf_buffer)
        payload = pdf_buffer.getvalue()

        asset = ResourceAsset.objects.create(
            uploaded_by=self.teacher,
            original_name="memory.pdf",
            kind=ResourceAsset.Kind.PDF,
            file=SimpleUploadedFile(
                "memory.pdf",
                payload,
                content_type="application/pdf",
            ),
            size_bytes=len(payload),
        )
        resource = Resource.objects.create(
            classroom=classroom,
            uploaded_by=self.teacher,
            name="Memory material",
            kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.CLASS_VISIBLE,
            asset=asset,
        )
        session = TeachingSession.objects.create(
            classroom=classroom,
            started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
            status=TeachingSession.Status.ENDED,
        )
        TeachingMoment.objects.create(
            session=session,
            sequence=1,
            kind=TeachingMoment.Kind.RESOURCE,
            resource=resource,
            resource_position=1,
        )
        ClassMemory.objects.create(
            session=session,
            classroom=classroom,
            committed_by=self.teacher,
            title="Saved lesson",
            snapshot={
                "trace": [
                    {
                        "kind": "resource",
                        "resource": {
                            "id": str(resource.id),
                            "name": resource.name,
                            "kind": resource.kind,
                            "position": 1,
                        },
                    }
                ]
            },
        )

        resource.visibility = Resource.Visibility.TEACHER_PRIVATE
        resource.save(update_fields=["visibility"])

        self.client.force_login(self.student)
        preview = self.client.get(f"/api/resources/{resource.id}/preview/")
        file_response = self.client.get(f"/api/resources/{resource.id}/file/")

        self.assertEqual(preview.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(file_response.status_code, status.HTTP_403_FORBIDDEN)
        memory_list = self.client.get(f"/api/classes/{classroom.id}/memories/")
        self.assertEqual(memory_list.status_code, status.HTTP_200_OK)
        self.assertEqual(memory_list.data, [])
        teacher = APIClient()
        teacher.force_login(self.teacher)
        teacher_preview = teacher.get(f"/api/resources/{resource.id}/preview/")
        self.assertEqual(teacher_preview.status_code, status.HTTP_200_OK)

    def test_committed_resource_file_cannot_be_replaced(self):
        classroom = self.create_classroom()

        first_asset = ResourceAsset.objects.create(
            uploaded_by=self.teacher,
            original_name="first.pdf",
            kind=ResourceAsset.Kind.PDF,
            file=SimpleUploadedFile("first.pdf", b"%PDF-first"),
            size_bytes=10,
        )
        second_asset = ResourceAsset.objects.create(
            uploaded_by=self.teacher,
            original_name="second.pdf",
            kind=ResourceAsset.Kind.PDF,
            file=SimpleUploadedFile("second.pdf", b"%PDF-second"),
            size_bytes=11,
        )
        resource = Resource.objects.create(
            classroom=classroom,
            uploaded_by=self.teacher,
            name="Committed material",
            kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.CLASS_VISIBLE,
            asset=first_asset,
        )
        session = TeachingSession.objects.create(
            classroom=classroom,
            started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
            status=TeachingSession.Status.ENDED,
        )
        TeachingMoment.objects.create(
            session=session,
            sequence=1,
            kind=TeachingMoment.Kind.RESOURCE,
            resource=resource,
            resource_position=1,
        )
        ClassMemory.objects.create(
            session=session,
            classroom=classroom,
            committed_by=self.teacher,
            title="Committed lesson",
            snapshot={
                "trace": [
                    {
                        "kind": "resource",
                        "resource": {
                            "id": str(resource.id),
                            "name": resource.name,
                            "kind": resource.kind,
                            "position": 1,
                        },
                    }
                ]
            },
        )

        self.client.force_login(self.teacher)
        response = self.client.patch(
            f"/api/resources/{resource.id}/",
            {"asset_id": str(second_asset.id)},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        resource.refresh_from_db()
        self.assertEqual(resource.asset_id, first_asset.id)

