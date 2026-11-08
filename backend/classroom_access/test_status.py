"""Read-only capability route tests; no database tables or migrations used."""
from types import SimpleNamespace

from django.test import SimpleTestCase, override_settings
from rest_framework.test import APIRequestFactory, force_authenticate

from .views import ClassroomAccessStatusView


class ClassroomAccessStatusTests(SimpleTestCase):
    def setUp(self):
        self.factory = APIRequestFactory()
        self.url = "/api/classroom-access/status/"

    def get_authenticated(self):
        request = self.factory.get(self.url)
        force_authenticate(request, user=SimpleNamespace(is_authenticated=True))
        return ClassroomAccessStatusView.as_view()(request)

    @override_settings(KAKSHYA_CLASSROOM_ACCESS_ENABLED=False)
    def test_disabled_status_is_200_and_contains_no_credentials(self):
        response = self.get_authenticated()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, {"coordinator_setup_enabled": False})
        self.assertEqual(response["Cache-Control"], "private, no-store")

    @override_settings(KAKSHYA_CLASSROOM_ACCESS_ENABLED=True)
    def test_enabled_status_reports_flag_without_querying_classroom_tables(self):
        response = self.get_authenticated()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, {"coordinator_setup_enabled": True})

    def test_unauthenticated_status_cannot_be_read(self):
        response = ClassroomAccessStatusView.as_view()(self.factory.get(self.url))
        self.assertIn(response.status_code, (401, 403))
