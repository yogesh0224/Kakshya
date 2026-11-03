"""Opt-in, low-cardinality API request timing without personal data.

Only matched Django URL *patterns* (never actual paths or query strings) are logged.
This middleware is deliberately outside authentication/CSRF middleware so that
early 4xx responses and unexpected 5xx responses are measured as well.
"""

import json
import logging
import time

from django.conf import settings
from django.urls import Resolver404, resolve


logger = logging.getLogger("kakshya.api_timing")
SAFE_METHODS = frozenset({"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"})


def route_template(request):
    """Return a stable route template, never a user-supplied URL or identifier."""
    match = getattr(request, "resolver_match", None)
    if match is None:
        try:
            match = resolve(request.path_info)
        except Resolver404:
            return "<unmatched>"

    route = getattr(match, "route", None)
    if not isinstance(route, str) or not route.startswith("api/"):
        return "<unmatched>"
    return "/" + route


class ApiTimingMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if (
            not getattr(settings, "KAKSHYA_API_TIMING_LOG_ENABLED", False)
            or not request.path_info.startswith("/api/")
        ):
            return self.get_response(request)

        started = time.perf_counter()
        status_code = 500
        try:
            response = self.get_response(request)
            status_code = response.status_code
            return response
        finally:
            method = request.method.upper()
            event = {
                "event": "api_request",
                "method": method if method in SAFE_METHODS else "OTHER",
                "route": route_template(request),
                "status": status_code,
                "duration_ms": round(max(0.0, (time.perf_counter() - started) * 1000), 2),
            }
            logger.info("kakshya_api_request %s", json.dumps(event, separators=(",", ":"), sort_keys=True))
