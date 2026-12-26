"""Privacy-preserving, opt-in HTTP outcome telemetry, not an audit trail."""
from datetime import datetime, timezone
import json
import logging

from django.conf import settings

logger = logging.getLogger("kakshya.security")
SCHEMA = "kakshya.security.v1"
METHODS = frozenset({"GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"})
MUTATIONS = frozenset({"POST", "PATCH", "PUT", "DELETE"})
ROUTES = {
    "auth-login": "login",
    "auth-logout": "logout",
    "auth-register": "registration_request",
    "auth-change-password": "password_change",
    "auth-password-reset": "reset_request",
    "auth-password-reset-confirm": "reset_confirmation",
    "auth-verification-confirm": "email_confirmation",
    "auth-verification-resend": "email_resend",
    "classroom-access-login": "class_login",
    "classroom-access-logout": "class_logout",
    "room-pair": "room_pair",
    "room-logout": "room_logout",
    "room-session-renew": "room_renewal",
    "institution-room-revoke": "room_revocation",
    "board-connect-start": "board_connection",
    "board-connect-approve": "board_approval",
    "board-connect-claim": "board_claim",
    "classroom-activation-approve": "class_activation",
    "classroom-manual-code": "activation_code",
    "class-access-credential-issue": "class_credential_issue",
    "portable-teacher-pin": "teacher_pin",
    "resource-assets": "library_upload",
    "resource-asset-detail": "library_asset_change",
    "institution-members": "institution_membership",
    "institution-member-detail": "institution_member_change",
    "institution-class-assignments": "class_assignment",
    "institution-class-unassignment": "class_unassignment",
    "class-memberships": "class_membership",
    "class-membership-detail": "class_member_change",
    "admin-managed-password-reset": "managed_password_reset",
    "admin-class-moderation": "class_moderation",
}
# Fixed paths for early middleware rejections or unnamed endpoints. Never emit the path.
EXACT_MUTATIONS = {
    "/api/auth/login": "login",
    "/api/classroom-access/login": "class_login",
    "/api/classroom-access/rooms/pair": "room_pair",
    "/api/classroom-access/independent/claim": "independent_claim",
    "/api/library/assets": "library_upload",
}
GROUPS = (
    ("/api/auth/", "authentication"),
    ("/api/classroom-access/", "board"),
    ("/api/institutions/", "institution"),
    ("/api/admin/", "administration"),
    ("/api/classes/", "classroom"),
    ("/api/resources/", "material"),
    ("/api/library/", "material"),
)


def emit(action, outcome, method, status):
    # All inputs are selected from this module's fixed vocabulary or HTTP
    # response codes. Never serialize request data, exceptions, or objects.
    event = {
        "schema": SCHEMA,
        "time": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "action": action,
        "outcome": outcome,
        "method": method,
        "status": status,
    }
    logger.log(
        logging.INFO if outcome in {"response_ok", "expired"} else logging.WARNING,
        json.dumps(event, separators=(",", ":")),
    )


def record_response(request, status):
    method = request.method if request.method in METHODS else "OTHER"
    path = request.path_info
    if getattr(request, "kakshya_account_expired", False):
        emit("account_session", "expired", method, status)
        if status == 401:
            return
    action = None
    if method in MUTATIONS:
        route = getattr(getattr(request, "resolver_match", None), "url_name", None)
        action = ROUTES.get(route) or EXACT_MUTATIONS.get(path.rstrip("/"))
    if status == 429:
        outcome = "throttled"
    elif status in (401, 403):
        outcome = "denied"
    elif status == 413:
        outcome = "oversized"
    elif 500 <= status <= 599:
        outcome = "server_error"
    elif action and 400 <= status < 500:
        outcome = "rejected"
    elif action and 200 <= status < 300:
        # This only means an HTTP response was successful; e.g. a reset
        # request deliberately does not reveal whether the email exists.
        outcome = "response_ok"
    else:
        return
    if action is None:
        action = next((label for prefix, label in GROUPS if path.startswith(prefix)), "api")
    emit(action, outcome, method, status)


class SecurityEventMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if not getattr(settings, "KAKSHYA_SECURITY_LOG_ENABLED", False):
            return self.get_response(request)
        if not (request.path_info == "/api" or request.path_info.startswith("/api/")):
            return self.get_response(request)
        status = 500
        try:
            response = self.get_response(request)
            status = response.status_code
            return response
        finally:
            try:
                record_response(request, status)
            except Exception:
                # Never let telemetry failures break authorization or lesson saves.
                pass
