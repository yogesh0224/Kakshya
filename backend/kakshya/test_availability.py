from unittest.mock import Mock

from django.db import OperationalError
from django.http import HttpResponse
from django.test import RequestFactory, SimpleTestCase, override_settings

from .availability import ActivePollLimit, api_server_error


PATH = "/api/classes/00000000-0000-0000-0000-000000000001/teaching-sessions/active/"


@override_settings(DEBUG=False, KAKSHYA_ACTIVE_POLL_SLOTS=1)
class AvailabilityTests(SimpleTestCase):
    def setUp(self):
        self.factory = RequestFactory()

    def render(self, request, error):
        try:
            raise error
        except Exception:
            return api_server_error(request)

    def test_outage_redacts_details_and_only_suggests_retry_for_reads(self):
        for method in ("GET", "POST"):
            response = self.render(self.factory.generic(method, PATH), OperationalError("private-host"))
            self.assertEqual(response.status_code, 503)
            self.assertNotIn(b"private-host", response.content)
            self.assertIn("no-store", response["Cache-Control"])
            self.assertEqual(response.get("Retry-After"), "5" if method == "GET" else None)

    def test_unrelated_errors_keep_normal_error_handling(self):
        conflict = OperationalError()
        conflict.__cause__ = Exception()
        conflict.__cause__.sqlstate = "40001"
        for path, error in [(PATH, conflict), (PATH, RuntimeError()), ("/other/", OperationalError())]:
            self.assertEqual(self.render(self.factory.get(path), error).status_code, 500)

    def test_full_slot_sheds_only_polls_and_releases_after_exception(self):
        next_handler = Mock(return_value=HttpResponse())
        limit = ActivePollLimit(next_handler)
        poll = self.factory.get(PATH)
        with limit.slots:
            refused = limit(poll)
            self.assertEqual(refused.status_code, 503)
            self.assertEqual(refused["Retry-After"], "5")
            next_handler.assert_not_called()
            self.assertEqual(limit(self.factory.post(PATH)).status_code, 200)
            self.assertEqual(limit(self.factory.get("/api/classes/")).status_code, 200)
        next_handler.side_effect = RuntimeError()
        with self.assertRaises(RuntimeError):
            limit(poll)
        next_handler.side_effect = None
        self.assertEqual(limit(poll).status_code, 200)
