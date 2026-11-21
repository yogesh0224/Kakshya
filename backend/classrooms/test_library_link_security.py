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
