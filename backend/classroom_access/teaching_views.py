"""Coordinator shared-PIN control and restricted room-board handoff endpoints."""
import hashlib

from django.core.exceptions import PermissionDenied, ValidationError
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import Throttled

from .lobby_services import class_lobby_from_cookie
from .lobby_views import (
    CLASS_COOKIE, ClassOnlyAPIView, _count_attempt, no_store_response,
)
from .models import ClassShift
from .room_services import room_from_cookie
from .room_views import ROOM_COOKIE
from .services import require_coordinator
from .teaching_services import (
    claim_shift_teacher, end_shift_teacher, issue_shared_pin,
    pin_status, revoke_shared_pin,
)
from .views import CoordinatorAccessView, validation_response


class InstitutionDailyClassPinView(CoordinatorAccessView):
    """One shared code per institution-local day; never disclose it on GET."""

    def get(self, request, org_id):
        org = self.org(request, org_id)
        return no_store_response(pin_status(institution=org))

    def post(self, request, org_id):
        org = self.org(request, org_id)
        try:
            result = issue_shared_pin(coordinator=request.user, institution=org)
        except ValidationError as exc:
            return validation_response(exc)
        return no_store_response(result, status.HTTP_201_CREATED)

    def delete(self, request, org_id):
        org = self.org(request, org_id)
        revoked = revoke_shared_pin(coordinator=request.user, institution=org)
        return no_store_response({"revoked": revoked})


def _board_session(request):
    """Prefer paired room credentials; do not mix board identities."""
    room_token = request.COOKIES.get(ROOM_COOKIE, "")
    if room_token:
        return {"room_session": room_from_cookie(token=room_token)}
    return {
        "lobby_session": class_lobby_from_cookie(
            token=request.COOKIES.get(CLASS_COOKIE, ""),
        ),
    }


class BoardTeacherStartView(ClassOnlyAPIView):
    def post(self, request, shift_id):
        session = _board_session(request)
        # Shared 4-digit PIN: rate-limit per caller IP and board in addition to
        # persistent failed-attempt locking on ShiftTeachingState.
        ip = str(request.META.get("REMOTE_ADDR") or "unknown")[:80]
        _count_attempt(
            "board-pin-attempt-ip:" + hashlib.sha256(ip.encode()).hexdigest(),
            40, seconds=900,
        )
        board = session.get("room_session") or session.get("lobby_session")
        _count_attempt(
            "board-pin-attempt-session:" + str(board.pk),
            20, seconds=900,
        )
        shift = get_object_or_404(ClassShift, pk=shift_id)
        try:
            result = claim_shift_teacher(
                shift=shift, teacher_id=request.data.get("teacher_id"),
                pin=request.data.get("pin"), **session,
            )
        except ValidationError as exc:
            return validation_response(exc)
        if not result["ok"]:
            return no_store_response({
                "detail": "Daily PIN is incorrect or temporarily locked.",
            }, status.HTTP_429_TOO_MANY_REQUESTS if result["locked"] else
               status.HTTP_403_FORBIDDEN)
        return no_store_response({
            "started": True, "teacher_id": result["teacher_id"],
            "teacher_name": result["teacher_name"],
            "personal_identity_verified": False,
            "private_resources_unlocked": False,
        })


class BoardTeacherEndView(ClassOnlyAPIView):
    def post(self, request, shift_id):
        session = _board_session(request)
        shift = get_object_or_404(ClassShift, pk=shift_id)
        try:
            result = end_shift_teacher(shift=shift, **session)
        except ValidationError as exc:
            return validation_response(exc)
        return no_store_response(result)
