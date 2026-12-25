"""Bounded vocabulary for API security telemetry. Never serialize request data."""
import json
import logging
from datetime import datetime, timezone

logger = logging.getLogger("kakshya.security")

# Only server-defined names from this table may enter the log.
ACTIONS = {
    "auth-login": "login",
    "auth-logout": "logout",
    "auth-register": "registration_request",
    "auth-change-password": "password_change",
    "auth-password-reset": "reset_request",
    "auth-password-reset-confirm": "reset_confirmation",
    "auth-verification-confirm": "email_confirmation",
    "classroom-access-login": "class_login",
    "classroom-access-logout": "class_logout",
    "room-pair": "room_pair",
    "room-logout": "room_logout",
    "room-session-renew": "room_renewal",
    "institution-room-revoke": "room_revocation",
    "board-connect-approve": "board_approval",
    "board-connect-claim": "board_claim",
    "classroom-activation-approve": "class_activation",
    "classroom-manual-code": "activation_code",
    "class-access-credential-issue": "class_credential_issue",
    "resource-assets": "library_upload",
    "resource-asset-detail": "library_asset_change",
    "institution-members": "institution_membership",
    "institution-member-detail": "institution_member_change",
    "institution-class-assignments": "class_assignment",
    "institution-class-unassignment": "class_unassignment",
    "class-memberships": "class_membership",
    "class-membership-detail": "class_member_change",
    "admin-managed-password-reset": "managed_password_reset",
}
METHODS = {"GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"}


def emit(action, outcome, method, status):
    record = {
        "schema": "kakshya.security.v1",
        "time": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "action": action,
        "outcome": outcome,
        "method": method,
        "status": status,
    }
    level = logging.INFO if outcome in {"accepted", "expired"} else logging.WARNING
    logger.log(level, json.dumps(record, separators=(",", ":")))


def record_response(request, status):
    method = request.method if request.method in METHODS else "OTHER"
    expired = getattr(request, "kakshya_account_expired", False)
    if expired:
        emit("account_session", "expired", method, status)
        if status == 401:
            return

    match = getattr(request, "resolver_match", None)
    route = getattr(match, "url_name", None)
    action = ACTIONS.get(route) if method in {"POST", "PUT", "PATCH", "DELETE"} else None
    if status == 429:
        outcome = "throttled"
    elif status in (401, 403):
        outcome = "denied"
    elif status == 413:
        outcome = "oversized"
    elif status >= 500:
        outcome = "server_error"
    elif action and 400 <= status < 500:
        outcome = "rejected"
    elif action and 200 <= status < 300:
        outcome = "accepted"
    else:
        return

    if action is None:
        # Early middleware and unmatched routes may have no resolver match.
        action = "api"
        for prefix, group in (
            ("/api/auth/", "authentication"),
            ("/api/classroom-access/", "board"),
            ("/api/institutions/", "institution"),
            ("/api/admin/", "administration"),
            ("/api/classes/", "classroom"),
            ("/api/resources/", "material"),
        ):
            if request.path_info.startswith(prefix):
                action = group
                break
    emit(action, outcome, method, status)


class SecurityEventMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if request.path_info.startswith("/api/"):
            try:
                record_response(request, response.status_code)
            except Exception:
                # An unavailable log sink must not alter access decisions or
                # replace a successful classroom save with an error response.
                pass
        return response
