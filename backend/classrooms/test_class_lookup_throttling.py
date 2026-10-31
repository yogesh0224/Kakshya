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
