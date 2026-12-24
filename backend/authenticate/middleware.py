import time

from django.conf import settings
from django.contrib.auth import logout
from django.http import JsonResponse


# After expiry, these public endpoints must still work so a teacher can
# get a fresh CSRF token and sign in again without an extra failed attempt.
SESSION_RECOVERY_PATHS = {
    "/api/auth/csrf/",
    "/api/auth/login/",
    "/api/auth/logout/",
    "/api/auth/register/",
    "/api/auth/verification/resend/",
    "/api/auth/verification/confirm/",
    "/api/auth/password-reset/",
    "/api/auth/password-reset/confirm/",
}

EXEMPT_PATHS = {
    "/api/auth/csrf/",
    "/api/auth/login/",
    "/api/auth/logout/",
    "/api/auth/me/",
    "/api/auth/change-password/",
}


class AbsoluteAccountSessionMiddleware:
    """Enforce an account-session age limit even if other code modifies it.

    Ordinary Django cookie expiry can be renewed whenever the session is
    saved. This server-side login timestamp is not refreshed by API traffic.
    For pre-existing sessions without a timestamp, the first authenticated
    request starts the new bounded lifetime instead of forcibly logging out
    every teacher during a rollout.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = getattr(request, "user", None)
        if user is not None and user.is_authenticated:
            now = int(time.time())
            try:
                started_at = int(request.session.get("kakshya_session_started_at") or 0)
            except (ValueError, TypeError, OverflowError):
                started_at = 0

            if started_at and (started_at > now + 60 or now - started_at >= settings.SESSION_COOKIE_AGE):
                logout(request)
                if request.path.startswith("/api/") and request.path not in SESSION_RECOVERY_PATHS:
                    return JsonResponse(
                        {"detail": "Your session has expired. Please sign in again.",
                         "code": "session_expired"},
                        status=401,
                    )
            elif not started_at:
                request.session["kakshya_session_started_at"] = now

        return self.get_response(request)


class RequirePasswordChangeMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = getattr(request, "user", None)
        if (
            request.path.startswith("/api/")
            and request.path not in EXEMPT_PATHS
            and user
            and user.is_authenticated
            and getattr(user, "must_change_password", False)
        ):
            return JsonResponse(
                {
                    "detail": "Change your temporary password before continuing.",
                    "code": "password_change_required",
                },
                status=403,
            )

        return self.get_response(request)


class AuthNoStoreMiddleware:
    """Prevent cache storage of authentication responses, including errors."""
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if request.path.startswith("/api/auth/"):
            response["Cache-Control"] = "private, no-store"
            response["Pragma"] = "no-cache"
        return response
