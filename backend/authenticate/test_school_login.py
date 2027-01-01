from types import SimpleNamespace
from unittest.mock import Mock, patch

from django.core.exceptions import ImproperlyConfigured
from django.test import SimpleTestCase, override_settings
from rest_framework.test import APITestCase
from rest_framework.throttling import ScopedRateThrottle

from kakshya.school_policy import addresses
from .models import User
from .school_login import finish_success


class PolicyTests(SimpleTestCase):
    def test_default_disabled(self):
        self.assertEqual(addresses(" "), frozenset())

    def test_exact_public_addresses(self):
        self.assertEqual(addresses("::ffff:8.8.8.8, 8.8.8.8"), {"8.8.8.8"})
        for item in ("10.0.0.1", "192.0.2.0/24", "*", "127.0.0.1", "ff02::1", "8.8.8.8,"):
            with self.assertRaises(ImproperlyConfigured):
                addresses(item)

    def test_cleanup_failure_preserves_login(self):
        client = Mock()
        client.zrem.side_effect = TimeoutError
        finish_success(SimpleNamespace(school_reservation=(client, "pending", "token")))
        client.zrem.assert_called_once_with("pending", "token")


SCHOOL = "192.0.2.10"
SECRET = "s" * 48
HEADERS = dict(HTTP_X_KAKSHYA_EDGE_SECRET=SECRET, HTTP_X_KAKSHYA_CLIENT_IP=SCHOOL)


@override_settings(KAKSHYA_SCHOOL_LOGIN_IPS={SCHOOL}, KAKSHYA_EDGE_SECRET=SECRET)
class SchoolLoginTests(APITestCase):
    def setUp(self):
        reservation = patch("authenticate.school_login.reserve")
        self.reserve = reservation.start()
        self.addCleanup(reservation.stop)
        self.redis = Mock()
        self.reserve.return_value = (self.redis, "pending", "receipt")

    def submit(self, body, **headers):
        return self.client.post("/api/auth/login/", body, format="json", **headers)

    def test_only_verified_school_uses_new_policy(self):
        with patch.object(ScopedRateThrottle, "allow_request", return_value=True) as original:
            for headers in (dict(REMOTE_ADDR=SCHOOL),
                            dict(HTTP_X_KAKSHYA_CLIENT_IP=SCHOOL),
                            {**HEADERS, "HTTP_X_KAKSHYA_CLIENT_IP": "192.0.2.11"}):
                self.assertEqual(self.submit({}, **headers).status_code, 400)
            self.assertEqual(original.call_count, 3)
            self.reserve.assert_not_called()

    def test_invalid_submission_keeps_slot(self):
        with patch.dict(ScopedRateThrottle.THROTTLE_RATES, {"auth_login": "60/min"}):
            self.assertEqual(self.submit({}, **HEADERS).status_code, 400)
        self.reserve.assert_called_once_with(SCHOOL, 60)
        self.redis.zrem.assert_not_called()

    def test_success_releases_only_own_pending_slot(self):
        User.objects.create_user(username="student", email="student@example.test",
                                 password="Fixture-only-21!")
        with patch.dict(ScopedRateThrottle.THROTTLE_RATES, {"auth_login": "60/min"}):
            result = self.submit({"identifier":"student", "password":"Fixture-only-21!"}, **HEADERS)
        self.assertEqual(result.status_code, 200)
        self.redis.zrem.assert_called_once_with("pending", "receipt")

    def test_cache_failure_is_private(self):
        self.reserve.side_effect = TimeoutError("private cache details")
        with patch.dict(ScopedRateThrottle.THROTTLE_RATES, {"auth_login": "60/min"}):
            result = self.submit({}, **HEADERS)
        self.assertEqual(result.status_code, 503)
        self.assertNotIn(b"private cache details", result.content)
        self.assertIn("no-store", result["Cache-Control"])

    def test_retry_after(self):
        from rest_framework.exceptions import Throttled
        self.reserve.side_effect = Throttled(wait=17)
        with patch.dict(ScopedRateThrottle.THROTTLE_RATES, {"auth_login": "60/min"}):
            result = self.submit({}, **HEADERS)
        self.assertEqual(result.status_code, 429)
        self.assertEqual(result["Retry-After"], "17")
