import time
import hmac
import ipaddress

from django.conf import settings
from django.contrib.auth import logout
from django.http import JsonResponse


# After expiry, these public endpoints must still work so a teacher can
# get a fresh CSRF token and sign in again without an extra failed attempt.
SESSION_RECOVERY_PATHS = {
    "/api/auth/google/status/",
    "/api/auth/google/start/",
    "/api/auth/google/callback/",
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
            key = "kakshya_session_started_at"
            if key not in request.session:
                request.session[key] = now
            elif (
                type(started_at := request.session[key]) is not int
                or started_at <= 0 or started_at > now + 60
                or now - started_at >= settings.SESSION_COOKIE_AGE
            ):
                logout(request)
                request.kakshya_account_expired = True
                if request.path.startswith("/api/") and request.path not in SESSION_RECOVERY_PATHS:
                    return JsonResponse(
                        {"detail": "Your session has expired. Please sign in again.",
                         "code": "session_expired"},
                        status=401,
                    )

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


class TrustedEdgeIdentityMiddleware:
    """Use only identity supplied by our authenticated Cloudflare Pages proxy.

    Direct requests remain supported but use the network peer's rate budget.
    This header is never a login or authorization credential.
    """
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        supplied = request.META.pop("HTTP_X_KAKSHYA_EDGE_SECRET", "")
        address = request.META.pop("HTTP_X_KAKSHYA_CLIENT_IP", "")
        secret = settings.KAKSHYA_EDGE_SECRET
        if secret and isinstance(supplied, str) and len(supplied) <= 256 and hmac.compare_digest(
            supplied.encode("utf-8"), secret.encode("utf-8")
        ):
            try:
                # No scoped IPv6 addresses or comma-separated proxy chains.
                if len(address) <= 45 and "%" not in address:
                    ip = ipaddress.ip_address(address)
                    request.META["REMOTE_ADDR"] = str(getattr(ip, "ipv4_mapped", None) or ip)
                    request.kakshya_verified_client_ip = request.META["REMOTE_ADDR"]
            except (ValueError, TypeError):
                pass
        return self.get_response(request)


class AuthNoStoreMiddleware:
    """Prevent cache storage of API responses, including errors."""
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if request.path_info == "/api" or request.path_info.startswith("/api/"):
            response["Cache-Control"] = "private, no-store"
            response["Pragma"] = "no-cache"
            response["X-Content-Type-Options"] = "nosniff"
            verified_pdf = (
                getattr(response, "kakshya_verified_inline_pdf", False) is True
                and response.status_code in (200, 206)
                and response.get("Content-Type") == "application/pdf"
                and response.get("Content-Disposition", "").startswith("inline;")
                and response.get("X-Frame-Options") == "SAMEORIGIN"
            )
            response["X-Frame-Options"] = "SAMEORIGIN" if verified_pdf else "DENY"
        return response
