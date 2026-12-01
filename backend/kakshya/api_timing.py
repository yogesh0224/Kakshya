"""Opt-in, low-cardinality API request timing without personal data.

Only matched Django URL *patterns* (never actual paths or query strings) are logged.
This middleware is deliberately outside authentication/CSRF middleware so that
early 4xx responses and unexpected 5xx responses are measured as well.
"""

from contextlib import nullcontext
import json
import logging
import time

from django.conf import settings
from django.core.exceptions import SuspiciousOperation
from django.db import connection
from django.urls import Resolver404, resolve


from .api_benchmark import MEMORY_ROUTE, SQLCounter, workload_label, declared_stream_length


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

        counter = SQLCounter() if getattr(settings, "KAKSHYA_API_BENCHMARK_SQL_ENABLED", False) else None
        started = time.perf_counter()
        status_code = 500
        response = None
        try:
            with connection.execute_wrapper(counter) if counter is not None else nullcontext():
                response = self.get_response(request)
            status_code = response.status_code
            return response
        finally:
            # Optional telemetry must never replace a valid response or mask
            # the original application exception. Do not echo logger errors,
            # which can contain request or sink configuration details.
            try:
                record_event(request, response, status_code, counter, started)
            except Exception:
                pass


def record_event(request, response, status_code, counter, started):
    method = request.method.upper()
    route = route_template(request)
    params = None
    if method == "GET" and route == MEMORY_ROUTE:
        try:
            params = request.GET
        except SuspiciousOperation:
            pass  # Malformed query strings are not telemetry labels.
    body_bytes = None
    if (response is not None and not response.streaming
            and getattr(response, "is_rendered", True)):
        body_bytes = len(response.content)
    event = {
        "event": "api_request",
        "method": method if method in SAFE_METHODS else "OTHER",
        "route": route,
        "workload": workload_label(method, route, params),
        "response_body_bytes": body_bytes,
        "declared_stream_bytes": declared_stream_length(
            method, route, status_code, response is not None and response.streaming,
            response.get("Content-Length") if response is not None else None,
        ),
        "sql_execute_calls": counter.calls if counter is not None else None,
        "sql_execute_ms": round(counter.elapsed_ms, 3) if counter is not None else None,
        "status": status_code,
        "duration_ms": round(max(0.0, (time.perf_counter() - started) * 1000), 2),
    }
    logger.info("kakshya_api_request %s", json.dumps(event, separators=(",", ":"), sort_keys=True))
