import tempfile
from pathlib import Path
from unittest.mock import patch
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import override_settings
from rest_framework.test import APITestCase
from pypdf import PdfWriter

from authenticate.models import User, TeachingEntitlement
from classrooms.models import Classroom, ClassMembership, Resource, ResourceAsset
from classrooms.test_dense_previews import make_presentation


class RenderedPptxAccessTests(APITestCase):
    def test_verified_pdf_export_preserves_classroom_permissions(self):
        with tempfile.TemporaryDirectory() as root, override_settings(MEDIA_ROOT=root):
            teacher = User.objects.create_user(username="preview-owner", email="preview.owner@example.test")
            student = User.objects.create_user(username="preview-learner", email="preview.learner@example.test")
            outsider = User.objects.create_user(username="preview-other", email="preview.other@example.test")
            TeachingEntitlement.objects.create(user=teacher, enabled=True)
            cls = Classroom.objects.create(name="Preview class", created_by=teacher)
            for user, role in [(teacher, "teacher"), (student, "student")]:
                ClassMembership.objects.create(classroom=cls, user=user, role=role)
            data = make_presentation(2)
            asset = ResourceAsset.objects.create(
                uploaded_by=teacher, original_name="slides.pptx",
                kind="pptx", size_bytes=len(data),
                file=SimpleUploadedFile("slides.pptx", data))
            resource = Resource.objects.create(
                classroom=cls, uploaded_by=teacher, asset=asset,
                name="Slides", kind="pptx", visibility="class-visible")
            path = Path(root) / "export.pdf"
            writer = PdfWriter()
            for _ in range(2):
                writer.add_blank_page(width=960, height=540)
            with path.open("wb") as file:
                writer.write(file)
            base = "/api/resources/" + str(resource.id) + "/"
            self.client.force_login(teacher)
            self.assertEqual(self.client.get(base + "preview/").data["kind"], "pptx")
            self.assertEqual(self.client.get(base + "rendered/").status_code, 404)
            call_command("import_pptx_pdf", asset_id=str(asset.id), pdf=str(path))
            asset.refresh_from_db()
            registered = asset.rendered_pdf.name
            self.assertTrue(registered)
            call_command("import_pptx_pdf", asset_id=str(asset.id), pdf=str(path))
            asset.refresh_from_db()
            self.assertEqual(asset.rendered_pdf.name, registered)
            # Same source/geometry does not establish byte equality. A new
            # export with different metadata must not replace the old object.
            changed_path = Path(root) / "different-export.pdf"
            writer.add_metadata({"/Title": "Different export"})
            with changed_path.open("wb") as file:
                writer.write(file)
            with self.assertRaises(CommandError):
                call_command("import_pptx_pdf", asset_id=str(asset.id), pdf=str(changed_path))
            asset.refresh_from_db()
            self.assertEqual(asset.rendered_pdf.name, registered)
            # A missing registered export must not silently become another
            # derivative, even when the source digest matches.
            with patch.object(
                asset.rendered_pdf.storage, "exists", return_value=False,
            ):
                with self.assertRaises(CommandError):
                    call_command("import_pptx_pdf", asset_id=str(asset.id), pdf=str(path))
            asset.refresh_from_db()
            self.assertEqual(asset.rendered_pdf.name, registered)
            self.assertEqual(self.client.get(base + "preview/").data["kind"], "pdf")
            self.assertEqual(self.client.get(base + "rendered/").status_code, 200)
            self.client.force_login(student)
            self.assertEqual(self.client.get(base + "rendered/").status_code, 200)
            self.client.force_login(outsider)
            self.assertEqual(self.client.get(base + "rendered/").status_code, 403)
            self.client.force_login(student)
            ClassMembership.objects.filter(classroom=cls, user=student).update(status="paused")
            self.assertEqual(self.client.get(base + "rendered/").status_code, 403)
            self.assertEqual(self.client.get(base + "preview/").status_code, 403)
