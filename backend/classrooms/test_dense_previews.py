"""High-density PDF/PPTX previews, visibility and endpoint shape for in-person lessons.

Generated source fixtures are realistic *files* (not mocked HTTP manifests).
Rendering alignment on actual Windows projector/pen hardware remains manual.
"""
import io
import tempfile
import zipfile
from xml.sax.saxutils import escape

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from pypdf import PdfWriter
from rest_framework.test import APITestCase
from rest_framework import status

from authenticate.models import User, TeachingEntitlement
from classrooms.models import Classroom, ClassMembership, Resource, ResourceAsset


def make_presentation(slide_count=48):
    """Construct a valid OOXML slide deck with individually numbered text slides."""
    presentation = ''.join(
        f'<p:sldId id="{256 + i}" r:id="rId{i + 1}"/>' for i in range(slide_count)
    )
    rels = ''.join(
        f'<Relationship Id="rId{i + 1}" Target="slides/slide{i + 1}.xml" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide"/>'
        for i in range(slide_count)
    )
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr(
            "ppt/presentation.xml",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
            'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">'
            f'<p:sldIdLst>{presentation}</p:sldIdLst>'
            '<p:sldSz cx="12192000" cy="6858000"/></p:presentation>',
        )
        archive.writestr(
            "ppt/_rels/presentation.xml.rels",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            f'{rels}</Relationships>',
        )
        for i in range(slide_count):
            title = escape(f"Lesson slide {i + 1} of {slide_count}")
            archive.writestr(
                f"ppt/slides/slide{i + 1}.xml",
                '<?xml version="1.0" encoding="UTF-8"?>'
                '<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
                'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">'
                '<p:cSld><p:spTree><p:sp><p:nvSpPr>'
                '<p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr/>'
                '</p:nvSpPr><p:spPr><a:xfrm><a:off x="914400" y="914400"/>'
                '<a:ext cx="7315200" cy="1371600"/></a:xfrm></p:spPr>'
                '<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r>'
                f'<a:rPr sz="2400"/><a:t>{title}</a:t>'
                '</a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>',
            )
    return buffer.getvalue()


class DenseClassroomDocumentPreviewTests(APITestCase):
    def setUp(self):
        self.media_dir = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.settings_override = override_settings(MEDIA_ROOT=self.media_dir.name)
        self.settings_override.enable()
        self.addCleanup(self.settings_override.disable)
        self.addCleanup(self.media_dir.cleanup)

        self.teacher = User.objects.create_user(
            username="dense-teacher", email="dense.teacher@example.test",
            display_name="Dense Teacher", password="Correct-Horse-71!",
        )
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        self.student = User.objects.create_user(
            username="dense-learner", email="dense.learner@example.test",
            display_name="Dense Learner", password="Correct-Horse-71!",
        )
        self.outsider = User.objects.create_user(
            username="dense-outsider", email="dense.outsider@example.test",
            display_name="Dense Outsider", password="Correct-Horse-71!",
        )
        self.classroom = Classroom.objects.create(
            name="Long PDF and slides", subject="In-person teaching",
            created_by=self.teacher,
        )
        ClassMembership.objects.create(
            classroom=self.classroom, user=self.teacher,
            role=ClassMembership.Role.TEACHER,
        )
        ClassMembership.objects.create(
            classroom=self.classroom, user=self.student,
            role=ClassMembership.Role.STUDENT,
        )

    def add_asset(self, filename, kind, data, visibility):
        asset = ResourceAsset.objects.create(
            uploaded_by=self.teacher, original_name=filename,
            kind=kind, file=SimpleUploadedFile(filename, data),
            size_bytes=len(data),
        )
        return Resource.objects.create(
            classroom=self.classroom, uploaded_by=self.teacher,
            name=filename, kind=kind, asset=asset,
            visibility=visibility,
        )

    def preview(self, resource, viewer, code=200):
        self.client.force_login(viewer)
        response = self.client.get(f"/api/resources/{resource.id}/preview/")
        self.assertEqual(response.status_code, code)
        return response.data if code == 200 else None

    def test_80_page_pdf_retains_last_page_and_denies_nonmembers(self):
        writer = PdfWriter()
        for page in range(80):
            writer.add_blank_page(
                width=612 + (page % 3) * 10,
                height=792 + (page % 5) * 12,
            )
        pdf = io.BytesIO()
        writer.write(pdf)
        resource = self.add_asset(
            "eighty-pages.pdf", ResourceAsset.Kind.PDF,
            pdf.getvalue(), Resource.Visibility.CLASS_VISIBLE,
        )
        teacher = self.preview(resource, self.teacher)
        self.assertEqual(teacher["kind"], "pdf")
        self.assertEqual(teacher["page_count"], 80)
        self.assertEqual(len(teacher["pages"]), 80)
        self.assertEqual(teacher["pages"][0]["width"], 612)
        self.assertEqual(teacher["pages"][-1]["height"], 792 + (79 % 5) * 12)
        student = self.preview(resource, self.student)
        self.assertEqual(student["pages"], teacher["pages"])
        self.preview(resource, self.outsider, 403)

    def test_48_slide_pptx_retains_each_moment_and_private_visibility(self):
        deck = make_presentation()
        resource = self.add_asset(
            "forty-eight-slides.pptx", ResourceAsset.Kind.PPTX,
            deck, Resource.Visibility.TEACHER_PRIVATE,
        )
        teacher = self.preview(resource, self.teacher)
        self.assertEqual(teacher["kind"], "pptx")
        self.assertEqual(teacher["page_count"], 48)
        self.assertEqual(len(teacher["slides"]), 48)
        for index in (0, 15, 31, 47):
            self.assertEqual(
                teacher["slides"][index]["elements"][-1]["text"],
                f"Lesson slide {index + 1} of 48",
            )
        self.preview(resource, self.student, 403)
        self.preview(resource, self.outsider, 403)
        resource.visibility = Resource.Visibility.CLASS_VISIBLE
        resource.save(update_fields=["visibility"])
        student = self.preview(resource, self.student)
        self.assertEqual(student["page_count"], 48)
        self.assertEqual(student["slides"][-1]["elements"][-1]["text"],
                         "Lesson slide 48 of 48")
