"""Read-only Library orphan candidates and final deletion-reference fence."""
from datetime import timedelta
from io import StringIO
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings
from django.utils import timezone

from authenticate.models import User
from .models import Classroom, Resource, ResourceAsset
from .views import _delete_unreferenced_asset_files


class LocalOrphanStorageAuditTests(TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory(prefix="kakshya-storage-audit-test-")
        self.addCleanup(self.temp.cleanup)
        self.storage_override = override_settings(
            MEDIA_ROOT=self.temp.name,
            STORAGES={
                "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
                "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
            },
        )
        self.storage_override.enable()
        self.addCleanup(self.storage_override.disable)
        self.user = User.objects.create_user(
            username="storage-audit-user", email="storage-audit-user@example.test",
            password="Test-Only-Storage-Audit-42!",
        )

    def write_file(self, name, *, old=True, data=b"data"):
        path = Path(self.temp.name) / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        if old:
            timestamp = (timezone.now() - timedelta(days=7)).timestamp()
            os.utime(path, (timestamp, timestamp))
        return path

    def test_scan_only_known_directories_and_never_delete(self):
        known = f"resource-assets/{self.user.pk}/known.pdf"
        rendered = "private/pptx-rendered/known.pdf"
        orphan = f"resource-assets/{self.user.pk}/orphan.pdf"
        orphan_rendered = "private/pptx-rendered/orphan.pdf"
        known_file = self.write_file(known)
        rendered_file = self.write_file(rendered)
        candidate = self.write_file(orphan, data=b"ab")
        candidate_rendered = self.write_file(orphan_rendered, data=b"abc")
        recent = self.write_file(
            f"resource-assets/{self.user.pk}/recent.pdf", old=False,
        )
        outside = self.write_file("other-private/ignored.pdf")
        ResourceAsset.objects.create(
            uploaded_by=self.user, original_name="private.pdf",
            kind=ResourceAsset.Kind.PPTX, file=known,
            rendered_pdf=rendered, size_bytes=4,
        )

        output = StringIO()
        call_command("classroom_orphan_storage_audit",
                     max_files=100, min_age_hours=48, stdout=output)
        report = output.getvalue()
        self.assertIn("Inspected files: 5", report)
        self.assertIn("Recent files skipped: 1", report)
        self.assertIn("Old files with ResourceAsset references: 2", report)
        self.assertIn("Potential orphan candidates: 2", report)
        self.assertIn("Potential candidate bytes: 5", report)
        self.assertIn("Scan truncated at --max-files: no", report)
        for private_name in ("known.pdf", "orphan.pdf", "recent.pdf",
                             "storage-audit-user", "other-private"):
            self.assertNotIn(private_name, report)
        for path in (known_file, rendered_file, candidate,
                     candidate_rendered, recent, outside):
            self.assertTrue(path.exists())

    def test_invalid_caps_are_rejected(self):
        for options in (
            {"max_files": 0}, {"max_files": 10001},
            {"min_age_hours": 47}, {"min_age_hours": 8761},
            {"max_entries": 0}, {"max_entries": 100001},
        ):
            with self.subTest(options=options):
                with self.assertRaises(CommandError):
                    call_command("classroom_orphan_storage_audit", **options)

    def test_scan_is_bounded_and_reports_partial(self):
        for n in range(4):
            self.write_file(f"resource-assets/{self.user.pk}/orphan-{n}.pdf")
        output = StringIO()
        call_command("classroom_orphan_storage_audit",
                     max_files=2, stdout=output)
        self.assertIn("Inspected files: 2", output.getvalue())
        self.assertIn("Scan truncated at --max-files: yes", output.getvalue())
        self.assertIn("Potential orphan candidates: 2", output.getvalue())

    def test_non_file_system_storage_cannot_be_scanned(self):
        with override_settings(STORAGES={
            "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
            "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
        }):
            with self.assertRaises(CommandError):
                call_command("classroom_orphan_storage_audit")

    def test_on_commit_cleanup_rechecks_original_and_rendered_references(self):
        ResourceAsset.objects.create(
            uploaded_by=self.user, original_name="shared.pdf",
            kind=ResourceAsset.Kind.PDF,
            file="resource-assets/old-name.pdf",
            rendered_pdf="private/pptx-rendered/linked.pdf",
            size_bytes=5,
        )
        storage = Mock()
        _delete_unreferenced_asset_files([
            (storage, "resource-assets/old-name.pdf"),
            (storage, "private/pptx-rendered/linked.pdf"),
        ])
        storage.delete.assert_not_called()
        _delete_unreferenced_asset_files([
            (storage, "resource-assets/unreferenced-deleted-row.pdf"),
        ])
        storage.delete.assert_called_once_with(
            "resource-assets/unreferenced-deleted-row.pdf",
        )


    def test_legacy_resource_key_is_not_candidate_or_deleted(self):
        key = "resource-assets/legacy-document.pdf"
        path = self.write_file(key)
        classroom = Classroom.objects.create(name="Legacy fixture", created_by=self.user)
        Resource.objects.create(classroom=classroom, uploaded_by=self.user,
                                name="Legacy document", kind=Resource.Kind.PDF, storage_key=key)
        output = StringIO()
        call_command("classroom_orphan_storage_audit", stdout=output)
        self.assertIn("Old files with legacy Resource storage keys: 1", output.getvalue())
        self.assertIn("Potential orphan candidates: 0", output.getvalue())
        storage = Mock()
        _delete_unreferenced_asset_files([(storage, key)])
        storage.delete.assert_not_called()
        self.assertTrue(path.exists())

    def test_entry_limit_bounds_directory_only_scan(self):
        for n in range(4):
            (Path(self.temp.name) / "resource-assets" / str(n)).mkdir(parents=True)
        output = StringIO()
        call_command("classroom_orphan_storage_audit", max_entries=2, stdout=output)
        self.assertIn("Directory entries visited: 2", output.getvalue())
        self.assertIn("Scan truncated at --max-entries: yes", output.getvalue())

    def test_linked_ancestor_is_not_scanned(self):
        with TemporaryDirectory() as outside:
            target = Path(outside) / "pptx-rendered"
            target.mkdir()
            (target / "secret.pdf").write_bytes(b"secret")
            try:
                (Path(self.temp.name) / "private").symlink_to(outside, target_is_directory=True)
            except (OSError, NotImplementedError):
                self.skipTest("Directory symlink unavailable on this host.")
            output = StringIO()
            call_command("classroom_orphan_storage_audit", stdout=output)
            self.assertIn("Inspected files: 0", output.getvalue())
            self.assertIn("Links/reparse points skipped: 1", output.getvalue())
            self.assertTrue((target / "secret.pdf").exists())

    def test_cleanup_fails_closed_when_reference_check_errors(self):
        from unittest.mock import patch
        storage = Mock()
        with patch("classrooms.views.ResourceAsset.objects.filter", side_effect=RuntimeError("private key")):
            _delete_unreferenced_asset_files([(storage, "resource-assets/unknown.pdf")])
        storage.delete.assert_not_called()
