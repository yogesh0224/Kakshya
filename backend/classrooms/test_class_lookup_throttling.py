"""Security regression coverage for the anonymous class-code discovery API."""

from unittest.mock import patch

from django.core.cache import cache
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework.throttling import ScopedRateThrottle

from authenticate.models import User
from .models import Classroom


class PublicClassLookupThrottleTests(APITestCase):
    def test_anonymous_lookup_rate_limit(self):
        teacher = User.objects.create_user(
            username="lookup-teacher",
            email="lookup-teacher@example.com",
            display_name="Lookup Teacher",
            password="Unique-Password-583!",
        )
        classroom = Classroom.objects.create(
            name="Biology", created_by=teacher,
        )
        url = f"/api/classes/lookup/?code={classroom.class_code}"

        cache.clear()
        self.addCleanup(cache.clear)
        public = self.client.get(url)
        self.assertEqual(set(public.data), {"id", "name", "subject", "class_code"})
        cache.clear()
        try:
            with patch.dict(
                ScopedRateThrottle.THROTTLE_RATES,
                {"class_lookup": "2/min"},
            ):
                self.assertEqual(
                    self.client.get(url).status_code,
                    status.HTTP_200_OK,
                )
                self.assertEqual(
                    self.client.get(url).status_code,
                    status.HTTP_200_OK,
                )
                self.assertEqual(
                    self.client.get(url).status_code,
                    status.HTTP_429_TOO_MANY_REQUESTS,
                )
        finally:
            cache.clear()

    def test_forwarded_header_cannot_change_anonymous_rate_budget(self):
        cache.clear()
        self.addCleanup(cache.clear)
        with patch.dict(ScopedRateThrottle.THROTTLE_RATES, {"class_lookup": "2/min"}):
            for i, expected in enumerate([404, 404, 429]):
                response = self.client.get("/api/classes/lookup/?code=NONEXIST", REMOTE_ADDR="192.0.2.50",
                                           HTTP_X_FORWARDED_FOR=f"198.51.100.{i+1}")
                self.assertEqual(response.status_code, expected)
                self.assertEqual(response["Cache-Control"], "private, no-store")

    def test_authenticated_edge_separates_clients_but_forged_identity_does_not(self):
        from django.test import override_settings
        secret = "synthetic-edge-secret-0123456789-abcdef"
        cache.clear()
        self.addCleanup(cache.clear)
        url = "/api/classes/lookup/?code=NONEXIST"
        with override_settings(KAKSHYA_EDGE_SECRET=secret), patch.dict(
            ScopedRateThrottle.THROTTLE_RATES, {"class_lookup": "1/min"},
        ):
            def lookup(ip, token):
                return self.client.get(url, REMOTE_ADDR="192.0.2.50",
                                       HTTP_X_KAKSHYA_EDGE_SECRET=token,
                                       HTTP_X_KAKSHYA_CLIENT_IP=ip).status_code

            self.assertEqual(lookup("192.0.2.1", secret), 404)
            self.assertEqual(lookup("192.0.2.2", secret), 404)
            self.assertEqual(lookup("192.0.2.1", secret), 429)
            self.assertEqual(lookup("192.0.2.3", "forged"), 404)
            self.assertEqual(lookup("192.0.2.4", "forged"), 429)
            self.assertEqual(lookup("192.0.2.5, 192.0.2.6", secret), 429)
