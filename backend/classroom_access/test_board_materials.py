"""PIN-scoped board material integration tests.

Run only in an isolated Django test DB. Test uploads use a temporary MEDIA_ROOT.
"""
import tempfile
from datetime import timedelta
from unittest.mock import patch

from django.core.files.base import ContentFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from authenticate.models import User, TeachingEntitlement
from classrooms.models import ClassMembership, Resource, ResourceAsset
from operations.models import InstitutionMembership

from .models import ShiftTeachingState, TeacherDailyPin
from .test_room_pairing import RoomBoardPairingTests
from .test_teaching_handoff import TeacherPinHandoffTests


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
)
class BoardTeacherMaterialTests(TestCase):
    """Reuse tested room fixture and helpers WITHOUT duplicating parent tests."""

    create_room = RoomBoardPairingTests.create_room
    pair = RoomBoardPairingTests.pair
    # _open now requires the coordinator's explicit launch step.
    launch = RoomBoardPairingTests.launch
    _open = TeacherPinHandoffTests._open
    _issue = TeacherPinHandoffTests._issue
    _claim = TeacherPinHandoffTests._claim
    _end = TeacherPinHandoffTests._end

    def setUp(self):
        RoomBoardPairingTests.setUp(self)
        self.temp_media = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp_media.cleanup)
        media_override = override_settings(MEDIA_ROOT=self.temp_media.name)
        media_override.enable()
        self.addCleanup(media_override.disable)

    def material(self, *, teacher=None, klass=None, kind="image",
                 visibility="class-visible", name="My uploaded file"):
        teacher = teacher or self.teacher
        klass = klass or self.management
        asset = ResourceAsset(
            uploaded_by=teacher,
            original_name="lesson.png",
            kind=kind,
            size_bytes=16,
        )
        asset.file.save("lesson.png", ContentFile(b"test class file\n"), save=False)
        asset.save()
        return Resource.objects.create(
            classroom=klass, uploaded_by=teacher, asset=asset,
            name=name, kind=kind, visibility=visibility,
        )

    def list_url(self):
        return f"/api/classroom-access/shifts/{self.shift.pk}/teaching/materials/"

    def url(self, item, action):
        return self.list_url() + str(item.pk) + "/" + action + "/"

    def board_get(self, url):
        with patch("classroom_access.board_materials.timezone.now", return_value=self.now):
            return self.board.get(url)

    def activate(self):
        self._open()
        pin = self._issue()
        result = self._claim(self.shift, self.teacher, pin)
        self.assertEqual(result.status_code, 200, result.data)
        self.assertTrue(result.data["class_materials_unlocked"])
        self.assertFalse(result.data["personal_identity_verified"])
        self.assertFalse(result.data["private_resources_unlocked"])

    def test_only_current_pin_teacher_class_attached_files_are_listed(self):
        mine = self.material()
        other_class = self.material(klass=self.science, name="Other class")
        private = self.material(
            visibility="teacher-private", name="Teacher's private prep",
        )
        other_teacher = User.objects.create_user(
            username="board-mat-second", email="board-mat-second@example.test", password="Test-Board-123!",
        )
        TeachingEntitlement.objects.create(user=other_teacher, enabled=True)
        InstitutionMembership.objects.create(
            institution=self.org, user=other_teacher, role="teacher",
        )
        ClassMembership.objects.create(
            classroom=self.management, user=other_teacher, role="teacher",
        )
        foreign = self.material(teacher=other_teacher, name="Other teacher")
        ghost = Resource.objects.create(
            classroom=self.management, uploaded_by=self.teacher, asset=None,
            kind="pdf", visibility="class-visible", name="Old orphan PDF",
        )
        mine_link = Resource.objects.create(
            classroom=self.management, uploaded_by=self.teacher,
            kind="link", visibility="present-only", name="Reference",
            source_url="https://example.org/lesson",
        )
        self._open()
        before = self.board_get(self.list_url())
        self.assertEqual(before.status_code, 403)
        pin = self._issue()
        self.assertEqual(self._claim(self.shift, self.teacher, pin).status_code, 200)
        allowed = self.board_get(self.list_url())
        self.assertEqual(allowed.status_code, 200, allowed.data)
        self.assertEqual(allowed.data["shift_id"], str(self.shift.pk))
        self.assertEqual(allowed.data["teacher_id"], str(self.teacher.pk))
        self.assertEqual(allowed.data["teaching_started_at"], ShiftTeachingState.objects.get(shift=self.shift).started_at)
        ids = {item["id"] for item in allowed.data["materials"]}
        self.assertEqual(ids, {str(mine.pk), str(mine_link.pk)})
        self.assertNotIn(str(private.pk), str(allowed.data))
        self.assertNotIn(str(foreign.pk), str(allowed.data))
        self.assertNotIn(str(other_class.pk), str(allowed.data))
        self.assertNotIn(str(ghost.pk), str(allowed.data))
        self.assertNotIn("storage_key", str(allowed.data))
        self.assertNotIn("asset_id", str(allowed.data))
        self.assertEqual(allowed["Cache-Control"], "private, no-store")
        self.assertEqual(self.board_get(self.url(private, "preview")).status_code, 403)
        self.assertEqual(self.board_get(self.url(private, "file")).status_code, 403)
        self.assertEqual(self.board_get(self.url(foreign, "preview")).status_code, 403)
        self.assertEqual(self.board_get(self.url(other_class, "preview")).status_code, 403)
        self.assertIn(
            APIClient().get(self.list_url()).status_code, (401, 403),
        )
        # The board cookie is NOT permission to use the old personal API.
        self.assertIn(
            self.board.get(f"/api/resources/{mine.pk}/preview/").status_code,
            (401, 403),
        )

    def test_class_teacher_can_preview_uploaded_image_and_read_file(self):
        mine = self.material()
        self.activate()
        with patch("classroom_access.board_materials.resource_preview_manifest",
                   return_value={
                       "resource_id": str(mine.pk), "name": mine.name,
                       "kind": "image", "page_count": 1,
                       "file_url": f"/api/resources/{mine.pk}/file/",
                   }):
            response = self.board_get(self.url(mine, "preview"))
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["resource_id"], str(mine.pk))
        self.assertEqual(response.data["shift_id"], str(self.shift.pk))
        self.assertEqual(response.data["teacher_id"], str(self.teacher.pk))
        self.assertEqual(response.data["teaching_started_at"], ShiftTeachingState.objects.get(shift=self.shift).started_at)
        self.assertEqual(
            response.data["file_url"], self.url(mine, "file"),
        )
        self.assertNotIn("/api/resources/", str(response.data))
        streamed = self.board_get(self.url(mine, "file"))
        try:
            self.assertEqual(streamed.status_code, 200)
            self.assertEqual(streamed["Cache-Control"], "private, no-store")
            self.assertEqual(
                b"".join(streamed.streaming_content), b"test class file\n",
            )
        finally:
            # FileResponse owns an OS file handle. Windows will not remove the
            # temporary MEDIA_ROOT until that handle is explicitly released.
            # The test client's exhausted iterator closes the response.
            # Avoid a second request_finished signal closing the enclosing
            # PostgreSQL TestCase transaction.
            if not streamed.closed:
                from django.db import connection
                with patch.object(connection, "close_if_unusable_or_obsolete"):
                    streamed.close()

    def test_pptx_media_urls_use_only_board_scoped_routes(self):
        mine = self.material(kind="pptx")
        self.activate()
        with patch("classroom_access.board_materials.resource_preview_manifest",
                   return_value={
                       "resource_id": str(mine.pk), "name": mine.name,
                       "kind": "pptx", "page_count": 1,
                       "file_url": f"/api/resources/{mine.pk}/file/",
                       "slides": [{
                           "index": 1,
                           "elements": [{
                               "type": "image",
                               "mediaPath": "ppt/media/image1.png",
                               "src": f"/api/resources/{mine.pk}/pptx-media/?path=ppt/media/image1.png",
                           }],
                       }],
                   }):
            response = self.board_get(self.url(mine, "preview"))
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["file_url"], "")
        src = response.data["slides"][0]["elements"][0]["src"]
        self.assertEqual(src, self.url(mine, "pptx-media") + "?path=ppt/media/image1.png")
        self.assertNotIn("/api/resources/", str(response.data))
        # A raw PPTX download is *not* available to board-only identity.
        self.assertEqual(self.board_get(self.url(mine, "file")).status_code, 404)

    def test_preview_revocation_during_manifest_preparation_denies_receipt(self):
        mine = self.material()
        self.activate()

        def revoke_during_parse(resource):
            TeacherDailyPin.objects.filter(
                institution=self.org, teacher=self.teacher,
                local_date=self.shift.local_date,
            ).update(revoked_at=self.now)
            return {"kind": "image", "page_count": 1, "resource_id": str(resource.pk)}

        with patch("classroom_access.board_materials.resource_preview_manifest",
                   side_effect=revoke_during_parse):
            response = self.board_get(self.url(mine, "preview"))
        self.assertEqual(response.status_code, 403)
        self.assertNotIn("file_url", response.data)

    def test_media_revocation_during_read_denies_buffered_bytes(self):
        mine = self.material(kind="pptx")
        self.activate()

        def revoke_during_read(*args):
            TeacherDailyPin.objects.filter(
                institution=self.org, teacher=self.teacher,
                local_date=self.shift.local_date,
            ).update(revoked_at=self.now)
            return b"private-media-sentinel", "image/png"

        with patch("classroom_access.board_materials.pptx_media_bytes", side_effect=revoke_during_read):
            response = self.board_get(self.url(mine, "pptx-media") + "?path=ppt/media/image1.png")
        self.assertEqual(response.status_code, 403)
        self.assertNotIn(b"private-media-sentinel", response.content)
        self.assertEqual(response["Cache-Control"], "private, no-store")

    def test_original_stream_revocation_during_header_preparation_closes_handle(self):
        from io import BytesIO
        from django.http import FileResponse

        mine = self.material()
        self.activate()
        stream = BytesIO(b"private-file-sentinel")

        def revoke_after_open(handle, **kwargs):
            TeacherDailyPin.objects.filter(
                institution=self.org, teacher=self.teacher,
                local_date=self.shift.local_date,
            ).update(revoked_at=self.now)
            return FileResponse(handle, **kwargs)

        with patch("django.db.models.fields.files.FieldFile.open", return_value=stream), \
                patch("classrooms.private_storage.FileResponse", side_effect=revoke_after_open):
            response = self.board_get(self.url(mine, "file"))
        self.assertEqual(response.status_code, 403)
        self.assertFalse(response.streaming)
        self.assertTrue(stream.closed)
        self.assertNotIn(b"private-file-sentinel", response.content)
        self.assertEqual(response["Cache-Control"], "private, no-store")

    def test_media_registration_changed_during_read_denies_old_bytes(self):
        mine = self.material(kind="pptx")
        self.activate()

        def replace_registration(*args):
            ResourceAsset.objects.filter(pk=mine.asset_id).update(file="resource-assets/replaced.pptx")
            return b"old-media-sentinel", "image/png"

        with patch("classroom_access.board_materials.pptx_media_bytes", side_effect=replace_registration):
            response = self.board_get(self.url(mine, "pptx-media") + "?path=ppt/media/image1.png")
        self.assertEqual(response.status_code, 403)
        self.assertNotIn(b"old-media-sentinel", response.content)

    def test_pin_revocation_immediately_revokes_material_read(self):
        mine = self.material()
        self.activate()
        self.assertEqual(self.board_get(self.list_url()).status_code, 200)
        TeacherDailyPin.objects.filter(
            institution=self.org, teacher=self.teacher,
            local_date=self.shift.local_date,
        ).update(revoked_at=self.now)
        self.assertEqual(self.board_get(self.list_url()).status_code, 403)
        self.assertEqual(self.board_get(self.url(mine, "file")).status_code, 403)

    def test_rotating_daily_pin_invalidates_existing_class_material_grant(self):
        mine = self.material()
        self.activate()
        self.assertEqual(self.board_get(self.url(mine, "preview")).status_code, 200)
        pin = TeacherDailyPin.objects.get(
            institution=self.org, teacher=self.teacher,
            local_date=self.shift.local_date,
        )
        pin.generation += 1
        pin.save(update_fields=["generation"])
        self.assertEqual(self.board_get(self.list_url()).status_code, 403)
        self.assertEqual(self.board_get(self.url(mine, "file")).status_code, 403)

    def test_handoff_removes_material_access(self):
        mine = self.material()
        self.activate()
        self.assertEqual(self.board_get(self.list_url()).status_code, 200)
        self.assertEqual(self._end(self.shift).status_code, 201)
        self.assertEqual(self.board_get(self.url(mine, "file")).status_code, 403)

    def test_room_unpair_removes_board_file_access(self):
        mine = self.material()
        self.activate()
        before_unpair = self.board_get(self.url(mine, "file"))
        try:
            self.assertEqual(before_unpair.status_code, 200)
        finally:
            # Exhaust the test client's wrapped iterator, which closes the
            # response without closing the enclosing test DB connection.
            b"".join(before_unpair.streaming_content)
        result = self.board.post("/api/classroom-access/rooms/logout/", {}, format="json")
        self.assertEqual(result.status_code, 200, getattr(result, "data", ""))
        self.assertIn(self.board_get(self.url(mine, "file")).status_code, (401, 403))

    def test_overtime_allows_active_lesson_but_explicit_closure_blocks_reads(self):
        mine = self.material()
        self.activate()
        with patch("classroom_access.board_materials.timezone.now",
                   return_value=self.shift.closes_at + timedelta(seconds=1)):
            expired = self.board.get(self.url(mine, "file"))
        self.assertEqual(expired.status_code, 200)
        b"".join(expired.streaming_content)
        self.shift.status = self.shift.Status.CLOSED
        self.shift.save(update_fields=["status"])
        self.assertEqual(self.board_get(self.list_url()).status_code, 403)

    def test_unrelated_teacher_cannot_open_other_class_even_with_board_cookie(self):
        self.material()
        self.activate()
        # No classroom resource routes were added for the teacher's personal
        # library, resource mutations or another assigned class.
        other_resource = self.material(klass=self.science)
        self.assertEqual(self.board_get(self.url(other_resource, "file")).status_code, 403)
        self.assertEqual(self.board.patch(self.url(other_resource, "preview"), {}, format="json").status_code, 405)
