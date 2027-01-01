"""Bound live polling before session I/O and report database unavailability."""
import re
import sys
from threading import BoundedSemaphore

from django.conf import settings
from django.db import OperationalError
from django.http import JsonResponse
from django.views.defaults import server_error


ACTIVE = re.compile(r"/api/classes/[0-9a-f-]{36}/teaching-sessions/active/")


def unavailable(request, code):
    response = JsonResponse({
        "code": code, "detail": "Service temporarily unavailable.",
    }, status=503)
    response["Cache-Control"] = "private, no-store"
    # An interrupted write may already have committed.
    if request.method in ("GET", "HEAD"):
        response["Retry-After"] = "5"
    return response


def api_server_error(request):
    # Django's production error handler also covers exceptions raised during
    # session authentication, before DRF dispatch or view exception handlers.
    error = sys.exc_info()[1]
    if request.path_info.startswith("/api/") and isinstance(error, OperationalError):
        state = getattr(error.__cause__, "sqlstate", None)
        # Failed connections can have no SQLSTATE. Do not label statement
        # cancellations, deadlocks or transaction conflicts as outages.
        if not state or state.startswith("08") or state in {"53300", "57P01", "57P02", "57P03"}:
            return unavailable(request, "database_unavailable")
    return server_error(request)


class ActivePollLimit:
    """Per-process, nonblocking admission for active-lesson GETs only."""

    def __init__(self, get_response):
        self.get_response = get_response
        limit = settings.KAKSHYA_ACTIVE_POLL_SLOTS
        self.slots = BoundedSemaphore(limit) if limit else None

    def __call__(self, request):
        if self.slots is None or request.method != "GET" or not ACTIVE.fullmatch(request.path_info):
            return self.get_response(request)
        if not self.slots.acquire(blocking=False):
            return unavailable(request, "poll_busy")
        try:
            return self.get_response(request)
        finally:
            self.slots.release()
