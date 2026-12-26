"""Restricted board enrollment endpoints; coordinator approval is personal-auth only."""
import hashlib
from django.conf import settings
from django.contrib.auth import SESSION_KEY, logout as logout_personal_account
from django.core.exceptions import PermissionDenied, ValidationError
from rest_framework import status
from rest_framework.exceptions import NotFound

from .lobby_views import ClassOnlyAPIView, _count_attempt, _clear_cookie, no_store_response
from .room_views import _set_room_cookie
from .room_services import room_session_deadline
from .views import CoordinatorAccessView
from .board_connection import create_connection, approve_connection, connection_status, claim_connection, cancel_connection


def _enabled():
    if not (getattr(settings, "KAKSHYA_CLASSROOM_ACCESS_ENABLED", False)
            and getattr(settings, "KAKSHYA_CLASSROOM_LOBBY_ENABLED", False)):
        raise NotFound("Board connection is unavailable.")


def _ip(request):
    return hashlib.sha256(str(request.META.get("REMOTE_ADDR") or "unknown")[:80].encode()).hexdigest()


def _rejected(exc):
    if isinstance(exc, PermissionDenied):
        return no_store_response({"detail": "Connection request is invalid, expired or unavailable."}, status.HTTP_403_FORBIDDEN)
    return no_store_response({"detail": " ".join(exc.messages)}, status.HTTP_400_BAD_REQUEST)


def _invalid_body():
    return no_store_response({"detail": "Expected a JSON object."}, status.HTTP_400_BAD_REQUEST)


class BoardConnectionStartView(ClassOnlyAPIView):
    def post(self, request):
        _enabled()
        _count_attempt("board-connect-start-ip:" + _ip(request), 12, seconds=300)
        _count_attempt("board-connect-start-global", 600, seconds=300)
        try:
            return no_store_response(create_connection(), status.HTTP_201_CREATED)
        except ValidationError as exc:
            return _rejected(exc)


class BoardConnectionApproveView(CoordinatorAccessView):
    def post(self, request, org_id, room_id):
        _enabled()
        org = self.org(request, org_id)
        _count_attempt("board-connect-approve-user:" + str(request.user.pk), 10, seconds=300)
        _count_attempt("board-connect-approve-org:" + str(org.pk), 50, seconds=300)
        _count_attempt("board-connect-approve-global", 600, seconds=300)
        if not isinstance(request.data, dict):
            return _invalid_body()
        if "request_id" in request.data and (not isinstance(request.data["request_id"], str)
                or request.data.get("confirm") is not True):
            return no_store_response({"detail": "Confirm the physical room and enter its board code."},
                                     status.HTTP_400_BAD_REQUEST)
        try:
            return no_store_response(approve_connection(coordinator=request.user, institution=org,
                room_id=room_id, code=request.data.get("code"), request_id=request.data.get("request_id")))
        except (PermissionDenied, ValidationError) as exc:
            return _rejected(exc)


class BoardConnectionStatusView(ClassOnlyAPIView):
    def post(self, request):
        _enabled()
        if not isinstance(request.data, dict):
            return _invalid_body()
        token = request.data.get("device_token")
        try:
            return no_store_response(connection_status(token=token))
        except PermissionDenied as exc:
            return _rejected(exc)


class BoardConnectionClaimView(ClassOnlyAPIView):
    def post(self, request):
        _enabled()
        _count_attempt("board-connect-claim-ip:" + _ip(request), 30, seconds=300)
        if not isinstance(request.data, dict):
            return _invalid_body()
        try:
            session, token = claim_connection(token=request.data.get("device_token"),
                room_id=request.data.get("room_id"))
        except (PermissionDenied, ValidationError) as exc:
            return _rejected(exc)
        underlying = request._request
        if SESSION_KEY in underlying.session:
            logout_personal_account(underlying)
        response = no_store_response({"room_id": str(session.room_id), "room_name": session.room.name,
                                     "expires_at": room_session_deadline(session)})
        _set_room_cookie(response, token, session=session)
        _clear_cookie(response)
        return response


class BoardConnectionCancelView(ClassOnlyAPIView):
    def post(self, request):
        _enabled()
        if not isinstance(request.data, dict):
            return _invalid_body()
        try:
            return no_store_response(cancel_connection(token=request.data.get("device_token")))
        except PermissionDenied as exc:
            return _rejected(exc)
