"""Request-level regression tests for malicious Library/classroom links.

Run only with Django's isolated test database. This module does not access
the configured live application database.
"""
from rest_framework.test import APITestCase

from authenticate.models import TeachingEntitlement, User
from classrooms.models import Classroom, ClassMembership, Resource


class LibraryLinkSecurityTests(APITestCase):
    def setUp(self):
        self.teacher = User.objects.create_user(
            username="link-security-teacher", email="links@example.test",
            password="Test-Safe-93!",
        )
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        self.classroom = Classroom.objects.create(
            name="Link Safety", created_by=self.teacher,
        )
        ClassMembership.objects.create(
            classroom=self.classroom, user=self.teacher,
            role=ClassMembership.Role.TEACHER,
        )
        self.client.force_login(self.teacher)
        self.collection = f"/api/classes/{self.classroom.pk}/resources/"

    def payload(self, url):
        return {
            "name": "External reference", "kind": "link",
            "source_url": url, "visibility": "teacher-private",
        }

    def test_api_rejects_untrusted_schemes_and_credentialed_links(self):
        for url in (
            "ftp://example.com/notes",
            "javascript:alert(1)",
            "data:text/html,<script>alert(1)</script>",
            "https://teacher:secret@example.com/notes",
            "http://teacher@example.com/notes",
        ):
            with self.subTest(url=url):
                denied = self.client.post(self.collection, self.payload(url), format="json")
                self.assertEqual(denied.status_code, 400, denied.data)
                self.assertEqual(Resource.objects.count(), 0)

    def test_http_and_https_links_remain_usable_but_cannot_be_swapped_to_credentialed(self):
        for url in ("http://example.com/lesson", "https://example.com/lesson"):
            saved = self.client.post(self.collection, self.payload(url), format="json")
            self.assertEqual(saved.status_code, 201, saved.data)
            resource_id = saved.data["id"]
            self.assertEqual(saved.data["source_url"], url)
            denied = self.client.patch(
                f"/api/resources/{resource_id}/",
                {"source_url": "https://teacher:password@example.com/lesson"},
                format="json",
            )
            self.assertEqual(denied.status_code, 400, denied.data)
            self.assertEqual(Resource.objects.get(pk=resource_id).source_url, url)

    def test_legacy_unsafe_link_is_not_exposed_as_clickable_url(self):
        # Existing rows written before strict URL validation are not silently
        # migrated or deleted. Their destinations must nevertheless be
        # unavailable via list, detail, preview, and unrelated name edits.
        for url in (
            "javascript:alert(document.domain)",
            "data:text/html,<script>alert(1)</script>",
            "ftp://example.com/legacy",
            "https://teacher:secret@example.com/lesson",
            "http://teacher@example.com/lesson",
        ):
            with self.subTest(url=url):
                resource = Resource.objects.create(
                    classroom=self.classroom, uploaded_by=self.teacher,
                    name="Legacy external link", kind=Resource.Kind.LINK,
                    visibility=Resource.Visibility.TEACHER_PRIVATE,
                    source_url=url,
                )
                detail = self.client.get(f"/api/resources/{resource.pk}/")
                self.assertEqual(detail.status_code, 200, detail.data)
                self.assertEqual(detail.data["source_url"], "")
                preview = self.client.get(f"/api/resources/{resource.pk}/preview/")
                self.assertEqual(preview.status_code, 200, preview.data)
                self.assertEqual(preview.data["source_url"], "")
                listing = self.client.get(self.collection)
                self.assertEqual(listing.status_code, 200, listing.data)
                entry = next(item for item in listing.data if item["id"] == str(resource.pk))
                self.assertEqual(entry["source_url"], "")
                renamed = self.client.patch(
                    f"/api/resources/{resource.pk}/",
                    {"name": "Needs replacement"}, format="json",
                )
                self.assertEqual(renamed.status_code, 200, renamed.data)
                self.assertEqual(renamed.data["source_url"], "")
                resource.refresh_from_db()
                self.assertEqual(resource.source_url, url)
                # The authorized teacher can repair the resource without any
                # migration or a dangerous link being presented in between.
                repaired = self.client.patch(
                    f"/api/resources/{resource.pk}/",
                    {"source_url": "https://example.com/safe"}, format="json",
                )
                self.assertEqual(repaired.status_code, 200, repaired.data)
                self.assertEqual(repaired.data["source_url"], "https://example.com/safe")

    def test_invalid_ports_backslashes_and_controls_are_never_web_links(self):
        from classrooms.external_links import safe_external_http_url

        for unsafe in (
            "https://example.com:99999/path",
            "https://example.com\\@another.example/path",
            "https://example.com/lesson\nmalicious",
            "file:///etc/passwd",
            "//example.com/path",
            "https://teacher@example.com/private",
        ):
            with self.subTest(unsafe=unsafe):
                self.assertEqual(safe_external_http_url(unsafe), "")
        self.assertEqual(
            safe_external_http_url("https://example.com/safe"),
            "https://example.com/safe",
        )
