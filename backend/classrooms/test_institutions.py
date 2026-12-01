"""Institution onboarding, isolation and Class Memory oversight regression tests."""
import uuid
from datetime import timedelta

from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITransactionTestCase

from authenticate.models import EmailVerificationState, TeachingEntitlement, User
from classrooms.models import Classroom, ClassMembership, Resource
from operations.models import Institution, InstitutionMembership, InstitutionInvitation, Subscription
from teaching.models import ClassMemory, TeachingSession


# Closing a streamed FileResponse sends request_finished, which can close
# the connection inside APITestCase's open outer transaction on PostgreSQL.
# Use transactional API tests to exercise the real response lifecycle safely.
class InstitutionWorkspaceTests(APITransactionTestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            username="institute-owner", email="owner@everest.example",
            display_name="School Owner", password="Correct-Horse-71!",
        )
        TeachingEntitlement.objects.create(user=self.owner, enabled=True)
        self.outsider = User.objects.create_user(
            username="outsider", email="other@example.test",
            display_name="Unrelated Student", password="Correct-Horse-71!",
        )
        self.client.force_login(self.owner)

    def create_org(self):
        result = self.client.post("/api/institutions/", {"name": "Everest Academy"}, format="json")
        self.assertEqual(result.status_code, status.HTTP_201_CREATED, result.data)
        return result.data["id"]

    def create_managed(self, org_id, role, suffix):
        # Academic coordinators require an existing, verified account and
        # explicit invitation acceptance; this route is for managed teachers
        # and students only.
        self.assertIn(role, ("teacher", "student"))
        result = self.client.post(f"/api/institutions/{org_id}/members/", {
            "name": suffix.title() + " Person",
            "email": suffix + "@everest.example",
            "role": role,
        }, format="json")
        self.assertEqual(result.status_code, status.HTTP_201_CREATED, result.data)
        self.assertEqual(result["Cache-Control"], "private, no-store")
        self.assertEqual(result["X-Content-Type-Options"], "nosniff")
        self.assertTrue(result.data["temporary_password"])
        user = User.objects.get(id=result.data["id"])
        self.assertTrue(user.must_change_password)
        self.assertTrue(user.check_password(result.data["temporary_password"]))
        return result.data, user

    def invite_coordinator(self, org_id, suffix):
        """Use the production consent path, not retired instant coordinator grants."""
        coordinator = User.objects.create_user(
            username="existing-" + suffix,
            email=suffix + "@everest.example",
            display_name=suffix.title() + " Coordinator",
            password="Existing-Coordinator-Horse-91!",
        )
        EmailVerificationState.objects.create(
            user=coordinator, verified_email=coordinator.email,
            verified_at=timezone.now(),
        )
        invited = self.client.post(f"/api/institutions/{org_id}/invite/", {
            "email": coordinator.email, "role": "coordinator",
        }, format="json")
        self.assertEqual(invited.status_code, status.HTTP_201_CREATED, invited.data)
        self.assertFalse(InstitutionMembership.objects.filter(
            institution_id=org_id, user=coordinator, active=True,
        ).exists(), "Invitation must not grant the coordinator role yet")

        self.client.force_login(coordinator)
        accepted = self.client.post(
            f"/api/institutions/invitations/{invited.data['id']}/accept/",
            format="json",
        )
        self.assertEqual(accepted.status_code, status.HTTP_200_OK, accepted.data)
        member = InstitutionMembership.objects.get(
            institution_id=org_id, user=coordinator,
            role=InstitutionMembership.Role.COORDINATOR, active=True,
        )
        self.client.force_login(self.owner)
        return {"membership_id": str(member.id)}, coordinator

    def test_principal_replays_exact_taught_pdf_whiteboard_and_ink(self):
        """The owner sees exactly the student-visible teaching, never private files."""
        import io
        import tempfile
        import uuid
        from django.core.files.uploadedfile import SimpleUploadedFile
        from django.test import override_settings
        from pypdf import PdfWriter
        from classrooms.models import Resource, ResourceAsset

        with tempfile.TemporaryDirectory() as folder, override_settings(MEDIA_ROOT=folder):
            org_id = self.create_org()
            room = self.client.post(f"/api/institutions/{org_id}/classes/", {
                "name": "SM87", "subject": "Software Engineering",
            }, format="json")
            self.assertEqual(room.status_code, status.HTTP_201_CREATED)
            classroom = Classroom.objects.get(id=room.data["id"])

            buffer = io.BytesIO()
            writer = PdfWriter()
            writer.add_blank_page(width=612, height=792)
            writer.write(buffer)
            pdf_bytes = buffer.getvalue()
            asset = ResourceAsset.objects.create(
                uploaded_by=self.owner, original_name="binarysub.pdf",
                kind=ResourceAsset.Kind.PDF, size_bytes=len(pdf_bytes),
                file=SimpleUploadedFile("binarysub.pdf", pdf_bytes,
                                        content_type="application/pdf"),
            )
            shared = Resource.objects.create(
                classroom=classroom, uploaded_by=self.owner, asset=asset,
                kind=Resource.Kind.PDF, name="binarysub.pdf",
                visibility=Resource.Visibility.PRESENT_ONLY,
            )
            private = Resource.objects.create(
                classroom=classroom, uploaded_by=self.owner,
                kind=Resource.Kind.LINK, name="Private instructor outline",
                visibility=Resource.Visibility.TEACHER_PRIVATE,
                source_url="https://example.test/private",
            )
            unpresented_private = Resource.objects.create(
                classroom=classroom, uploaded_by=self.owner,
                kind=Resource.Kind.LINK, name="Private unrelated library note",
                visibility=Resource.Visibility.TEACHER_PRIVATE,
                source_url="https://example.test/not-presented",
            )
            board_id = str(uuid.uuid4())
            handwritten = [{
                "id": "ink-one", "tool": "pen",
                "points": [{"x": 20, "y": 30}, {"x": 60, "y": 70}],
            }]
            session = TeachingSession.objects.create(
                classroom=classroom, started_by=self.owner,
                mode=TeachingSession.Mode.CLASSROOM,
                status=TeachingSession.Status.ENDED, ended_at=timezone.now(),
            )
            memory = ClassMemory.objects.create(
                classroom=classroom, session=session, committed_by=self.owner,
                title="Binary subtraction",
                snapshot={
                    "started_at": timezone.now().isoformat(),
                    "ended_at": timezone.now().isoformat(),
                    "trace": [
                        {"kind": "resource", "resource": {
                            "id": str(shared.id), "name": "binarysub.pdf",
                            "kind": "pdf", "position": 1,
                        }, "strokes_snapshot": handwritten},
                        {"kind": "whiteboard", "whiteboard": {
                            "id": board_id, "name": "Example board",
                            "position": 1,
                        }, "strokes_snapshot": handwritten,
                           "background_style_snapshot": "grid"},
                        {"kind": "resource", "resource": {
                            "id": str(private.id), "name": private.name,
                            "kind": "link", "position": 1,
                        }, "strokes_snapshot": []},
                    ],
                    "annotations": [],
                    "whiteboards": [{"id": board_id, "name": "Example board",
                                     "position": 1, "background_style": "grid"}],
                },
            )
            base = f"/api/institutions/{org_id}/memories/{memory.id}/"
            replay = self.client.get(base + "replay/")
            self.assertEqual(replay.status_code, status.HTTP_200_OK)
            self.assertEqual(replay["Cache-Control"], "private, no-store")
            trace = replay.data["snapshot"]["trace"]
            self.assertEqual(len(trace), 3)
            self.assertEqual(trace[0]["resource"]["name"], "binarysub.pdf")
            self.assertEqual(trace[0]["strokes_snapshot"], handwritten)
            self.assertEqual(trace[1]["strokes_snapshot"], handwritten)
            self.assertEqual(trace[2]["resource"]["name"], private.name)
            self.assertEqual(replay.data["teacher_name"], self.owner.display_name)
            self.assertNotIn(unpresented_private.name, str(replay.data))
            # The student notebook's own material sharing gate is untouched.
            # The principal must still see *presented* class-only resources.
            from teaching.access import student_memory_snapshot
            self.assertEqual(len(student_memory_snapshot(memory)["trace"]), 1)
            self.assertEqual(
                student_memory_snapshot(memory)["trace"][0]["kind"], "whiteboard"
            )
            overview = self.client.get(f"/api/institutions/{org_id}/")
            self.assertEqual(overview.status_code, status.HTTP_200_OK)
            self.assertNotIn(unpresented_private.name, str(overview.data))
            summary = self.client.get(base)
            self.assertEqual(summary.status_code, status.HTTP_200_OK)
            self.assertNotIn(unpresented_private.name, str(summary.data))

            preview = self.client.get(base + f"resources/{shared.id}/preview/")
            self.assertEqual(preview.status_code, status.HTTP_200_OK, preview.data)
            self.assertEqual(preview["Cache-Control"], "private, no-store")
            self.assertEqual(preview.data["kind"], "pdf")
            self.assertEqual(preview.data["page_count"], 1)
            self.assertEqual(preview.data["file_url"],
                             base + f"resources/{shared.id}/file/")
            # Windows retains an open file handle until the *response* is
            # closed. Closing only file_to_stream bypasses Django's response
            # cleanup and can leave the uploaded PDF locked on teardown.
            # APITransactionTestCase allows the full response lifecycle.
            file_response = self.client.get(preview.data["file_url"])
            try:
                self.assertEqual(file_response.status_code, status.HTTP_200_OK)
                self.assertEqual(file_response["Cache-Control"], "private, no-store")
                self.assertEqual(
                    b"".join(file_response.streaming_content), pdf_bytes,
                )
            finally:
                file_response.close()

            presented_private = self.client.get(
                base + f"resources/{private.id}/preview/"
            )
            self.assertEqual(presented_private.status_code, 200)
            self.assertEqual(presented_private.data["kind"], "link")
            for denied_id in (unpresented_private.id, uuid.uuid4()):
                self.assertEqual(
                    self.client.get(base + f"resources/{denied_id}/preview/").status_code,
                    status.HTTP_404_NOT_FOUND,
                )
            self.assertEqual(
                self.client.get(f"/api/resources/{shared.id}/file/").status_code,
                status.HTTP_403_FORBIDDEN,
            )
            self.client.force_login(self.outsider)
            self.assertEqual(self.client.get(base + "replay/").status_code, 403)
            self.assertEqual(
                self.client.get(base + f"resources/{shared.id}/file/").status_code, 403
            )
            self.client.force_login(self.owner)
            InstitutionMembership.objects.filter(
                institution_id=org_id, user=self.owner,
            ).update(active=False)
            self.assertEqual(self.client.get(base + "replay/").status_code, 403)
            self.assertEqual(
                self.client.get(base + f"resources/{shared.id}/preview/").status_code, 403
            )

    def institution_material_fixture(self):
        from classrooms.models import ResourceAsset

        org_id = self.create_org()
        classroom = Classroom.objects.create(
            organization_id=org_id, name="Oversight test", created_by=self.owner,
        )
        asset = ResourceAsset.objects.create(
            uploaded_by=self.owner, original_name="synthetic.pptx", kind=ResourceAsset.Kind.PPTX,
            size_bytes=9, file="resource-assets/synthetic.pptx",
            rendered_pdf="private/pptx-rendered/synthetic.pdf",
            rendered_pdf_source_sha256="a" * 64,
        )
        resource = Resource.objects.create(
            classroom=classroom, uploaded_by=self.owner, asset=asset,
            kind=Resource.Kind.PPTX, name="Synthetic",
        )
        lesson = TeachingSession.objects.create(
            classroom=classroom, started_by=self.owner,
            mode=TeachingSession.Mode.CLASSROOM, status=TeachingSession.Status.ENDED,
            ended_at=timezone.now(),
        )
        memory = ClassMemory.objects.create(
            classroom=classroom, session=lesson, committed_by=self.owner,
            title="Recorded material", snapshot={"trace": [{
                "kind": "resource", "resource": {"id": str(resource.pk), "kind": "pptx",
                    "name": resource.name, "position": 1},
            }]},
        )
        return org_id, asset, memory, f"/api/institutions/{org_id}/memories/{memory.pk}/resources/{resource.pk}/"

    def test_oversight_revocation_during_preview_and_media_preparation(self):
        from unittest.mock import patch
        org_id, _, _, base = self.institution_material_fixture()

        def revoke():
            InstitutionMembership.objects.filter(
                institution_id=org_id, user=self.owner,
            ).update(active=False)

        def preview(_):
            revoke()
            return {"kind": "pptx", "name": "private-sentinel", "slides": []}

        def media(*args):
            revoke()
            return b"private-sentinel", "image/png"

        for suffix, target, effect in (
            ("preview/", "resource_preview_manifest", preview),
            ("pptx-media/?path=ppt/media/image1.png", "pptx_media_bytes", media),
        ):
            with self.subTest(suffix=suffix):
                InstitutionMembership.objects.filter(
                    institution_id=org_id, user=self.owner,
                ).update(active=True)
                with patch("classrooms.institution_views." + target, side_effect=effect):
                    denied = self.client.get(base + suffix)
                self.assertEqual(denied.status_code, 403)
                self.assertEqual(denied["Cache-Control"], "private, no-store")
                self.assertNotIn(b"private-sentinel", denied.content)

    def test_oversight_stream_rechecks_and_closes_on_revocation(self):
        from io import BytesIO
        from unittest.mock import patch
        from django.http import FileResponse
        org_id, _, _, base = self.institution_material_fixture()

        for suffix in ("file/", "rendered/"):
            with self.subTest(suffix=suffix):
                InstitutionMembership.objects.filter(
                    institution_id=org_id, user=self.owner,
                ).update(active=True)
                stream = BytesIO(b"private-sentinel")

                def revoke_during_headers(handle, **kwargs):
                    InstitutionMembership.objects.filter(
                        institution_id=org_id, user=self.owner,
                    ).update(active=False)
                    return FileResponse(handle, **kwargs)

                with patch("django.db.models.fields.files.FieldFile.open", return_value=stream), \
                        patch("classrooms.private_storage.FileResponse", side_effect=revoke_during_headers):
                    denied = self.client.get(base + suffix)
                self.assertEqual(denied.status_code, 403)
                self.assertFalse(denied.streaming)
                self.assertTrue(stream.closed)
                self.assertEqual(denied["Cache-Control"], "private, no-store")
                self.assertNotIn(b"private-sentinel", denied.content)

    def test_oversight_rechecks_registration_and_maps_storage_errors(self):
        from unittest.mock import patch
        from botocore.exceptions import ClientError
        from classrooms.models import ResourceAsset
        _, asset, _, base = self.institution_material_fixture()

        def replace(*args):
            ResourceAsset.objects.filter(pk=asset.pk).update(file="resource-assets/replaced.pptx")
            return b"private-sentinel", "image/png"

        with patch("classrooms.institution_views.pptx_media_bytes", side_effect=replace):
            denied = self.client.get(base + "pptx-media/?path=ppt/media/image1.png")
        self.assertEqual(denied.status_code, 404)
        self.assertNotIn(b"private-sentinel", denied.content)

        for code, expected in (("SlowDown", 503), ("AccessDenied", 503), ("NoSuchKey", 404)):
            failure = ClientError({"Error": {"Code": code, "Message": "private-sentinel"}}, "GetObject")
            for suffix, target in (
                ("preview/", "resource_preview_manifest"),
                ("file/", "open_file_response"),
                ("rendered/", "open_file_response"),
                ("pptx-media/?path=ppt/media/image1.png", "pptx_media_bytes"),
            ):
                with self.subTest(code=code, suffix=suffix):
                    with patch("classrooms.institution_views." + target, side_effect=failure):
                        response = self.client.get(base + suffix)
                    self.assertEqual(response.status_code, expected)
                    self.assertEqual(response["Cache-Control"], "private, no-store")
                    self.assertNotIn(b"private-sentinel", response.content)
                    if expected == 503:
                        self.assertEqual(response.data["code"], "private_storage_unavailable")

    def test_principal_cannot_replay_file_belonging_to_unrelated_library_owner(self):
        # An institution member may inspect presented teaching, but a
        # corrupted Resource/Asset owner mismatch is not a valid file grant.
        from classrooms.models import ResourceAsset

        org_id = self.create_org()
        classroom = Classroom.objects.create(
            name="Legacy resource access", organization_id=org_id,
            created_by=self.owner,
        )
        foreign_asset = ResourceAsset.objects.create(
            uploaded_by=self.outsider,
            original_name="unrelated.pdf",
            kind=ResourceAsset.Kind.PDF,
            file="private/unrelated.pdf", size_bytes=42,
        )
        forged = Resource.objects.create(
            classroom=classroom, uploaded_by=self.owner, asset=foreign_asset,
            name="Legacy mismatched material",
            kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.PRESENT_ONLY,
        )
        session = TeachingSession.objects.create(
            classroom=classroom, started_by=self.owner,
            status=TeachingSession.Status.ENDED, ended_at=timezone.now(),
        )
        memory = ClassMemory.objects.create(
            classroom=classroom, session=session, committed_by=self.owner,
            title="Legacy replay", snapshot={"trace": [{
                "kind": "resource",
                "resource": {"id": str(forged.pk), "name": forged.name,
                             "kind": "pdf", "position": 1},
            }]},
        )
        base = f"/api/institutions/{org_id}/memories/{memory.pk}/"
        replay = self.client.get(base + "replay/")
        self.assertEqual(replay.status_code, 200)
        self.assertEqual(replay.data["snapshot"]["trace"], [])
        for suffix in ("preview/", "file/", "rendered/", "pptx-media/"):
            with self.subTest(suffix=suffix):
                denied = self.client.get(base + f"resources/{forged.pk}/" + suffix)
                self.assertEqual(denied.status_code, 404)

    def test_principal_can_open_lesson_with_only_presented_pdf_even_if_library_private(self):
        """Reproduces the real 'no student-visible teaching moments' bug."""
        from classrooms.models import Resource
        from teaching.access import student_memory_snapshot

        org_id = self.create_org()
        classroom = Classroom.objects.create(
            name="SM87", subject="Software Engineering",
            institution="Everest Academy", organization_id=org_id,
            created_by=self.owner,
        )
        shown = Resource.objects.create(
            classroom=classroom, uploaded_by=self.owner,
            name="binarysub.pdf", kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.PRESENT_ONLY,
        )
        session = TeachingSession.objects.create(
            classroom=classroom, started_by=self.owner,
            status=TeachingSession.Status.ENDED, ended_at=timezone.now(),
        )
        memory = ClassMemory.objects.create(
            classroom=classroom, session=session, committed_by=self.owner,
            title="Binary subtraction", snapshot={"trace": [{
                "kind": "resource", "resource": {
                    "id": str(shown.id), "name": shown.name,
                    "kind": shown.kind, "position": 1,
                },
            }]},
        )
        self.assertEqual(student_memory_snapshot(memory)["trace"], [])
        url = f"/api/institutions/{org_id}/memories/{memory.id}/replay/"
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["snapshot"]["trace"]), 1)
        self.assertEqual(
            response.data["snapshot"]["trace"][0]["resource"]["name"],
            "binarysub.pdf",
        )
        preview = self.client.get(
            f"/api/institutions/{org_id}/memories/{memory.id}/"
            f"resources/{shown.id}/preview/"
        )
        self.assertEqual(preview.status_code, 404)
        # Missing source bytes should not conceal an otherwise real lesson.
        self.assertEqual(len(response.data["snapshot"]["trace"]), 1)

        # The Add material composer currently defaults to teacher-private.
        # That must not conceal material the teacher actually presented in an
        # institution-owned lesson. Student sharing permissions still do not change.
        shown.visibility = Resource.Visibility.TEACHER_PRIVATE
        shown.save(update_fields=["visibility"])
        self.assertEqual(student_memory_snapshot(memory)["trace"], [])
        replay_private = self.client.get(url)
        self.assertEqual(replay_private.status_code, status.HTTP_200_OK)
        self.assertEqual(len(replay_private.data["snapshot"]["trace"]), 1)
        self.assertEqual(
            replay_private.data["snapshot"]["trace"][0]["resource"]["name"],
            "binarysub.pdf",
        )

    def test_org_creation_requires_preapproved_teaching_access(self):
        self.client.force_login(self.outsider)
        denied = self.client.post("/api/institutions/", {"name": "Forged school"}, format="json")
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(Institution.objects.count(), 0)
        self.client.force_login(self.owner)
        org_id = self.create_org()
        self.assertTrue(InstitutionMembership.objects.filter(
            institution_id=org_id, user=self.owner,
            role=InstitutionMembership.Role.OWNER, active=True,
        ).exists())

    def test_school_account_creation_assignment_and_actual_lesson_history(self):
        org_id = self.create_org()
        teacher, teacher_user = self.create_managed(org_id, "teacher", "chemistry-teacher")
        student, student_user = self.create_managed(org_id, "student", "chemistry-student")
        coord, coordinator_user = self.invite_coordinator(org_id, "academic-coordinator")
        self.assertTrue(TeachingEntitlement.objects.filter(
            user=teacher_user, enabled=True,
        ).exists())
        self.assertFalse(TeachingEntitlement.objects.get(
            user=teacher_user,
        ).personal_class_creation_allowed)
        self.assertFalse(TeachingEntitlement.objects.filter(
            user=student_user, enabled=True,
        ).exists())

        created = self.client.post(f"/api/institutions/{org_id}/classes/", {
            "name": "Grade 10 A", "subject": "Science",
        }, format="json")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        class_id = created.data["id"]
        classroom = Classroom.objects.get(id=class_id)
        self.assertEqual(str(classroom.organization_id), org_id)
        self.assertFalse(ClassMembership.objects.filter(
            classroom=classroom, user=self.owner,
        ).exists(), "A principal must not silently get teaching privileges")

        for record in (teacher, student):
            assignment = self.client.post(
                f"/api/institutions/{org_id}/classes/{class_id}/assignments/",
                {"membership_id": record["membership_id"]}, format="json",
            )
            self.assertEqual(assignment.status_code, status.HTTP_201_CREATED)
        self.assertTrue(ClassMembership.objects.filter(
            classroom=classroom, user=teacher_user,
            role=ClassMembership.Role.TEACHER, status=ClassMembership.Status.ACTIVE,
        ).exists())
        self.assertTrue(ClassMembership.objects.filter(
            classroom=classroom, user=student_user,
            role=ClassMembership.Role.STUDENT, status=ClassMembership.Status.ACTIVE,
        ).exists())
        unassign = self.client.delete(
            f"/api/institutions/{org_id}/classes/{class_id}/assignments/{student['membership_id']}/"
        )
        self.assertEqual(unassign.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(ClassMembership.objects.filter(
            classroom=classroom, user=student_user,
        ).exists())
        reassign = self.client.post(
            f"/api/institutions/{org_id}/classes/{class_id}/assignments/",
            {"membership_id": student["membership_id"]}, format="json",
        )
        self.assertEqual(reassign.status_code, status.HTTP_201_CREATED)

        material = Resource.objects.create(
            classroom=classroom, uploaded_by=teacher_user,
            name="Chemistry Lecture.pdf", kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.CLASS_VISIBLE,
        )
        board_id = str(uuid.uuid4())
        ended = timezone.now()
        session = TeachingSession.objects.create(
            classroom=classroom, started_by=teacher_user,
            mode=TeachingSession.Mode.CLASSROOM,
            status=TeachingSession.Status.ENDED, ended_at=ended,
        )
        memory = ClassMemory.objects.create(
            classroom=classroom, session=session, committed_by=teacher_user,
            title="Chemical reactions",
            snapshot={"trace": [
                {"kind": "resource", "resource": {
                    "id": str(material.id), "name": "Chemistry Lecture.pdf", "kind": "pdf", "position": 3,
                }},
                {"kind": "whiteboard", "whiteboard": {
                    "id": board_id, "name": "Reaction diagram",
                }},
            ]},
        )
        overview = self.client.get(f"/api/institutions/{org_id}/")
        self.assertEqual(overview.status_code, status.HTTP_200_OK)
        self.assertEqual(overview.data["lessons"][0]["teacher"]["id"], str(teacher_user.id))
        self.assertEqual(overview.data["lessons"][0]["materials"][0]["name"], "Chemistry Lecture.pdf")
        self.assertEqual(overview.data["lessons"][0]["moment_count"], 2)

        self.client.force_login(coordinator_user)
        # This coordinator joined with their existing verified account and
        # personally accepted an invitation. No managed temporary password
        # or automatic teaching entitlement was issued.
        self.assertFalse(coordinator_user.must_change_password)
        self.assertFalse(TeachingEntitlement.objects.filter(
            user=coordinator_user,
        ).exists())
        detail = self.client.get(f"/api/institutions/{org_id}/memories/{memory.id}/")
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(detail.data["timeline"][1]["name"], "Reaction diagram")
        self.assertNotIn("snapshot", detail.data)
        # Coordinators see institution teaching records without receiving the
        # teacher role or original private file endpoints.
        self.assertEqual(self.client.get(
            f"/api/memories/{memory.id}/",
        ).status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(ClassMembership.objects.filter(
            classroom=classroom, user=coordinator_user,
        ).exists())

        self.client.force_login(student_user)
        student_changed = self.client.post("/api/auth/change-password/", {
            "current_password": student["temporary_password"],
            "new_password": "New-Student-Horse-94!",
        }, format="json")
        self.assertEqual(student_changed.status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get(
            f"/api/institutions/{org_id}/",
        ).status_code, status.HTTP_403_FORBIDDEN)
        self.client.force_login(self.outsider)
        self.assertEqual(self.client.get(
            f"/api/institutions/{org_id}/memories/{memory.id}/",
        ).status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_login(self.owner)
        deactivated = self.client.delete(
            f"/api/institutions/{org_id}/members/{teacher['membership_id']}/",
        )
        self.assertEqual(deactivated.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(ClassMembership.objects.get(
            classroom=classroom, user=teacher_user,
        ).status, ClassMembership.Status.PAUSED)
        saved_after_departure = self.client.get(
            f"/api/institutions/{org_id}/memories/{memory.id}/"
        )
        self.assertEqual(saved_after_departure.status_code, status.HTTP_200_OK)
        self.assertEqual(saved_after_departure.data["teacher"]["id"], str(teacher_user.id))
        self.client.force_login(teacher_user)
        self.assertEqual(self.client.get(
            f"/api/classes/{class_id}/",
        ).status_code, status.HTTP_403_FORBIDDEN)

    def test_org_teacher_cannot_add_outsiders_through_class_invite(self):
        org_id = self.create_org()
        teacher_record, teacher = self.create_managed(org_id, "teacher", "roster-teacher")
        classroom = self.client.post(f"/api/institutions/{org_id}/classes/", {
            "name": "Grade 8 C", "subject": "Physics",
        }, format="json")
        self.assertEqual(classroom.status_code, status.HTTP_201_CREATED)
        class_id = classroom.data["id"]
        assigned = self.client.post(
            f"/api/institutions/{org_id}/classes/{class_id}/assignments/",
            {"membership_id": teacher_record["membership_id"]},
            format="json",
        )
        self.assertEqual(assigned.status_code, status.HTTP_201_CREATED)

        self.client.force_login(teacher)
        changed = self.client.post("/api/auth/change-password/", {
            "current_password": teacher_record["temporary_password"],
            "new_password": "New-Teacher-Horse-97!",
        }, format="json")
        self.assertEqual(changed.status_code, status.HTTP_200_OK)
        self.assertFalse(self.client.get("/api/auth/me/").data["can_create_personal_class"])
        personal = self.client.post("/api/classes/", {
            "name": "Private tuition", "subject": "Chemistry",
        }, format="json")
        self.assertEqual(personal.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(self.client.get("/api/institutions/").data["can_create"])
        separate_org = self.client.post("/api/institutions/", {
            "name": "Unapproved separate institute",
        }, format="json")
        self.assertEqual(separate_org.status_code, status.HTTP_403_FORBIDDEN)
        attempted = self.client.post(f"/api/classes/{class_id}/memberships/", {
            "email": self.outsider.email, "role": "student",
        }, format="json")
        self.assertEqual(attempted.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(ClassMembership.objects.filter(
            classroom_id=class_id, user=self.outsider,
        ).exists())
        # Even another *active organization student* must be enrolled by
        # the coordinator, never through a teacher's normal invite endpoint.
        self.client.force_login(self.owner)
        student, student_user = self.create_managed(org_id, "student", "enrolled-pupil")
        self.client.force_login(teacher)
        blocked = self.client.post(f"/api/classes/{class_id}/memberships/", {
            "email": student_user.email, "role": "student",
        }, format="json")
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(ClassMembership.objects.filter(
            classroom_id=class_id, user=student_user,
        ).exists())

    def test_coordinator_requires_teacher_entitlement_and_class_assignment_to_teach(self):
        org_id = self.create_org()
        coord, coordinator = self.invite_coordinator(org_id, "academic-head")
        room = self.client.post(f"/api/institutions/{org_id}/classes/", {
            "name": "Grade 12 B", "subject": "Chemistry",
        }, format="json")
        self.assertEqual(room.status_code, status.HTTP_201_CREATED)
        class_id = room.data["id"]
        # A coordinator has read-only institution access but cannot teach
        # without an approved entitlement and explicit subject assignment.
        blocked = self.client.post(
            f"/api/institutions/{org_id}/classes/{class_id}/assignments/",
            {"membership_id": coord["membership_id"]}, format="json",
        )
        self.assertEqual(blocked.status_code, status.HTTP_409_CONFLICT)
        TeachingEntitlement.objects.create(
            user=coordinator, enabled=True, personal_class_creation_allowed=False,
        )
        assigned = self.client.post(
            f"/api/institutions/{org_id}/classes/{class_id}/assignments/",
            {"membership_id": coord["membership_id"]}, format="json",
        )
        self.assertEqual(assigned.status_code, status.HTTP_201_CREATED)

        self.client.force_login(coordinator)
        # No temporary-password step: coordinator accepted on their existing account.
        self.assertFalse(coordinator.must_change_password)
        self.assertEqual(self.client.get(
            f"/api/classes/{class_id}/"
        ).status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get("/api/classes/").data[0]["membership_role"], "teacher")
        TeachingEntitlement.objects.filter(user=coordinator).update(enabled=False)
        self.assertEqual(self.client.get(
            f"/api/classes/{class_id}/"
        ).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get("/api/classes/").data, [])
        # Disabling teaching must not remove unrelated read-only coordinator
        # access to institution-owned Class Memory.
        self.assertEqual(self.client.get(
            f"/api/institutions/{org_id}/"
        ).status_code, status.HTTP_200_OK)

    def test_student_can_have_institution_managed_username_without_email(self):
        org_id = self.create_org()
        created = self.client.post(f"/api/institutions/{org_id}/members/", {
            "name": "Student Without Email", "email": "", "role": "student",
        }, format="json")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        self.assertTrue(created.data["username"])
        self.assertEqual(created.data["login"], created.data["username"])
        pupil = User.objects.get(id=created.data["id"])
        self.assertFalse(pupil.email)
        self.assertTrue(pupil.must_change_password)
        self.assertTrue(pupil.check_password(created.data["temporary_password"]))

    def test_cross_institution_members_and_classes_cannot_be_claimed(self):
        first = self.create_org()
        member, user = self.create_managed(first, "teacher", "first-teacher")
        second = self.create_org()
        c = self.client.post(f"/api/institutions/{second}/classes/", {
            "name": "Other school", "subject": "English",
        }, format="json")
        self.assertEqual(c.status_code, status.HTTP_201_CREATED)
        self.client.force_login(self.outsider)
        outsider_join = self.client.post(
            f"/api/classes/{c.data['id']}/join-requests/",
            {"method": "Class code"}, format="json",
        )
        self.assertEqual(outsider_join.status_code, status.HTTP_403_FORBIDDEN)
        self.client.force_login(self.owner)
        claim = self.client.post(
            f"/api/institutions/{second}/classes/{c.data['id']}/assignments/",
            {"membership_id": member["membership_id"]}, format="json",
        )
        self.assertEqual(claim.status_code, status.HTTP_404_NOT_FOUND)
        self.assertFalse(ClassMembership.objects.filter(
            classroom_id=c.data["id"], user=user,
        ).exists())
        no_owner_removal = self.client.delete(
            f"/api/institutions/{first}/members/" + str(InstitutionMembership.objects.get(
                institution_id=first, user=self.owner,
            ).id) + "/",
        )
        self.assertEqual(no_owner_removal.status_code, status.HTTP_400_BAD_REQUEST)

    def test_existing_personal_teacher_accepts_institution_and_keeps_private_classes(self):
        # A teacher has an existing personal class, joins an institute using
        # the same identity, and still owns their private teaching records.
        personal = self.client.post("/api/classes/", {
            "name": "Personal OOP Tuition", "subject": "Computer Science",
        }, format="json")
        self.assertEqual(personal.status_code, status.HTTP_201_CREATED)
        personal_id = personal.data["id"]

        institute = self.create_org()
        existing_teacher = User.objects.create_user(
            username="existing-teacher", email="existing@example.test",
            display_name="Independent Teacher", password="Correct-Horse-71!",
        )
        TeachingEntitlement.objects.create(user=existing_teacher, enabled=True)

        invite = self.client.post(f"/api/institutions/{institute}/invite/", {
            "email": existing_teacher.email, "role": "teacher",
        }, format="json")
        self.assertEqual(invite.status_code, status.HTTP_201_CREATED, invite.data)
        self.assertFalse(InstitutionMembership.objects.filter(
            institution_id=institute, user=existing_teacher, active=True,
        ).exists())
        invitation_id = invite.data["id"]

        self.client.force_login(self.outsider)
        self.assertEqual(self.client.post(
            f"/api/institutions/invitations/{invitation_id}/accept/"
        ).status_code, status.HTTP_404_NOT_FOUND)
        self.client.force_login(existing_teacher)
        my_invitations = self.client.get("/api/institutions/")
        self.assertEqual(my_invitations.status_code, status.HTTP_200_OK)
        self.assertEqual(my_invitations.data["invitations"][0]["id"], invitation_id)
        accepted = self.client.post(
            f"/api/institutions/invitations/{invitation_id}/accept/"
        )
        self.assertEqual(accepted.status_code, status.HTTP_200_OK, accepted.data)
        self.assertTrue(InstitutionMembership.objects.filter(
            institution_id=institute, user=existing_teacher, active=True,
        ).exists())
        self.assertTrue(TeachingEntitlement.objects.get(
            user=existing_teacher,
        ).personal_class_creation_allowed)

        self.client.force_login(self.owner)
        institute_class = self.client.post(f"/api/institutions/{institute}/classes/", {
            "name": "Grade 10 B", "subject": "OOP",
        }, format="json")
        self.assertEqual(institute_class.status_code, status.HTTP_201_CREATED)
        school_room = Classroom.objects.get(id=institute_class.data["id"])
        member = InstitutionMembership.objects.get(
            institution_id=institute, user=existing_teacher,
        )
        linked = self.client.post(
            f"/api/institutions/{institute}/classes/{school_room.id}/assignments/",
            {"membership_id": str(member.id)}, format="json",
        )
        self.assertEqual(linked.status_code, status.HTTP_201_CREATED, linked.data)

        self.client.force_login(existing_teacher)
        classroom_ids = {x["id"] for x in self.client.get("/api/classes/").data}
        self.assertEqual(classroom_ids, {str(school_room.id)})
        # Personal class above belongs to *owner*, not this teacher.
        private = self.client.post("/api/classes/", {
            "name": "Private DBMS", "subject": "Database",
        }, format="json")
        self.assertEqual(private.status_code, status.HTTP_201_CREATED)
        personal_of_teacher = private.data["id"]
        listing = self.client.get("/api/classes/")
        rows = {x["id"]: x for x in listing.data}
        self.assertEqual(rows[personal_of_teacher]["organization_id"], None)
        self.assertEqual(rows[str(school_room.id)]["organization_name"], "Everest Academy")
        self.assertEqual(rows[str(school_room.id)]["teacher_name"], "Independent Teacher")

        # Legacy external administration removing the institution membership
        # must not leave the teacher authorized by a stale class role.
        InstitutionMembership.objects.filter(
            institution_id=institute, user=existing_teacher,
        ).update(active=False)
        listing = self.client.get("/api/classes/")
        self.assertEqual({x["id"] for x in listing.data}, {personal_of_teacher})
        self.assertEqual(self.client.get(
            f"/api/classes/{school_room.id}/"
        ).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get(
            f"/api/classes/{personal_of_teacher}/"
        ).status_code, status.HTTP_200_OK)
        # Institution admin may still read the org's verified records but not
        # independent classes, even where a person taught both.
        self.client.force_login(self.owner)
        self.assertEqual(self.client.get(
            f"/api/institutions/{institute}/"
        ).status_code, status.HTTP_200_OK)
        self.assertEqual(Classroom.objects.get(id=personal_id).organization_id, None)

    def test_institution_classes_are_not_discoverable_by_public_join_code(self):
        institution_id = self.create_org()
        response = self.client.post(
            f"/api/institutions/{institution_id}/classes/",
            {"name": "Institution only", "subject": "Math"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        managed_class = Classroom.objects.get(id=response.data["id"])
        self.client.logout()
        found = self.client.get(
            "/api/classes/lookup/", {"code": managed_class.class_code},
        )
        self.assertEqual(found.status_code, status.HTTP_404_NOT_FOUND)

    def test_inactive_institution_revokes_class_access(self):
        org_id = self.create_org()
        record, teacher = self.create_managed(org_id, "teacher", "temporary-lecturer")
        room = self.client.post(f"/api/institutions/{org_id}/classes/", {
            "name": "Grade 11", "subject": "Physics",
        }, format="json")
        self.assertEqual(room.status_code, status.HTTP_201_CREATED)
        self.client.post(
            f"/api/institutions/{org_id}/classes/{room.data['id']}/assignments/",
            {"membership_id": record["membership_id"]}, format="json",
        )
        self.client.force_login(teacher)
        changed = self.client.post("/api/auth/change-password/", {
            "current_password": record["temporary_password"],
            "new_password": "Teacher-Change-Horse-83!",
        }, format="json")
        self.assertEqual(changed.status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get(
            f"/api/classes/{room.data['id']}/"
        ).status_code, status.HTTP_200_OK)
        Institution.objects.filter(id=org_id).update(active=False)
        self.assertEqual(self.client.get(
            f"/api/classes/{room.data['id']}/"
        ).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get("/api/classes/").data, [])

    def test_teacher_seat_quota_and_coordinator_permissions(self):
        org_id = self.create_org()
        inst = Institution.objects.get(id=org_id)
        Subscription.objects.create(
            institution=inst, plan=Subscription.Plan.INSTITUTION,
            status=Subscription.Status.ACTIVE, teacher_seats=1,
            starts_at=timezone.now() - timedelta(days=1),
        )
        self.create_managed(org_id, "teacher", "seat-one")
        refused = self.client.post(f"/api/institutions/{org_id}/members/", {
            "name": "Seat Two", "email": "seat-two@everest.example", "role": "teacher",
        }, format="json")
        self.assertEqual(refused.status_code, status.HTTP_409_CONFLICT)
        self.assertFalse(User.objects.filter(email="seat-two@everest.example").exists())
        _, coordinator = self.invite_coordinator(org_id, "principal")
        self.client.force_login(coordinator)
        cannot_appoint = self.client.post(f"/api/institutions/{org_id}/members/", {
            "name": "Other Admin", "email": "other-admin@everest.example",
            "role": "coordinator",
        }, format="json")
        self.assertEqual(cannot_appoint.status_code, status.HTTP_403_FORBIDDEN)
        student = self.client.post(f"/api/institutions/{org_id}/members/", {
            "name": "Another Student", "email": "another-student@everest.example",
            "role": "student",
        }, format="json")
        self.assertEqual(student.status_code, status.HTTP_201_CREATED)

    def test_assignment_projection_and_write_share_current_eligibility(self):
        org_id = self.create_org()
        teacher_data, teacher = self.create_managed(org_id, "teacher", "eligible-teacher")
        student_data, student = self.create_managed(org_id, "student", "inactive-student")
        User.objects.filter(pk=student.pk).update(is_active=False)
        classroom = self.client.post(f"/api/institutions/{org_id}/classes/",
                                     {"name": "Assignment policy"}, format="json")
        self.assertEqual(classroom.status_code, 201)
        class_id = classroom.data["id"]
        url = f"/api/institutions/{org_id}/classes/{class_id}/assignments/"
        def overview():
            result = self.client.get(f"/api/institutions/{org_id}/")
            self.assertEqual(result.status_code, 200)
            return result.data
        people = {p["id"]: p for p in overview()["members"]}
        self.assertTrue(people[str(teacher.pk)]["assignment_eligibility"]["allowed"])
        self.assertEqual(people[str(student.pk)]["assignment_eligibility"]["reason"], "Account is inactive.")
        self.assertEqual(self.client.post(url, {"membership_id": student_data["membership_id"]},
                                         format="json").status_code, 409)
        self.assertFalse(ClassMembership.objects.filter(classroom_id=class_id, user=student).exists())
        self.assertEqual(self.client.post(url, {"membership_id": teacher_data["membership_id"]},
                                         format="json").status_code, 201)
        TeachingEntitlement.objects.filter(user=teacher).update(enabled=False)
        current = overview()
        person = next(p for p in current["members"] if p["id"] == str(teacher.pk))
        self.assertFalse(person["assignment_eligibility"]["allowed"])
        row = next(c for c in current["classes"] if c["id"] == class_id)
        self.assertEqual(row["teachers"], [])
        self.assertEqual(row["assignment_review"][0]["id"], str(teacher.pk))
        self.assertEqual(self.client.post(url, {"membership_id": teacher_data["membership_id"]},
                                         format="json").status_code, 409)
        other_org = self.create_org()
        foreign = InstitutionMembership.objects.get(institution_id=other_org, user=self.owner)
        self.assertEqual(self.client.post(url, {"membership_id": str(foreign.pk)},
                                         format="json").status_code, 404)
