"""Separate board-only QR request/claim and authenticated coordinator approval."""
import hashlib

from django.contrib.auth import SESSION_KEY, logout as logout_personal_account
from django.core.exceptions import ObjectDoesNotExist, PermissionDenied, ValidationError
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import status

from .lobby_views import ClassOnlyAPIView, _clear_cookie, _count_attempt, no_store_response
from .models import RoomDevice
from .room_qr_pairing import (
    start_board_pairing, board_pairing_status,
    approve_board_pairing, claim_board_pairing,
)
from .room_views import _set_room_cookie
from .views import CoordinatorAccessView, validation_response


def _throttle_ip(request, purpose, maximum, seconds=900):
    # Never trust arbitrary X-Forwarded-For supplied by public devices.
    addr = str(request.META.get("REMOTE_ADDR") or "unknown")[:80]
    _count_attempt(
        f"room-qr:{purpose}:ip:" + hashlib.sha256(addr.encode()).hexdigest(),
        maximum, seconds=seconds,
    )


class BoardPairRequestView(ClassOnlyAPIView):
    """The QR token is for phone approval; the board secret stays on-board."""

    def post(self, request):
        _throttle_ip(request, "issue", 20, seconds=900)
        payload = start_board_pairing()
        return no_store_response(payload, status.HTTP_201_CREATED)


class BoardPairStatusView(ClassOnlyAPIView):
    """Poll with BOARD secret, never with the coordinator's QR token."""

    def post(self, request):
        token = request.data.get("board_token")
        try:
            payload = board_pairing_status(board_token=token)
        except PermissionDenied:
            return no_store_response(
                {"detail": "Pairing expired. Start again on this board."},
                status.HTTP_401_UNAUTHORIZED,
            )
        return no_store_response(payload)


class BoardPairClaimView(ClassOnlyAPIView):
    """Exchange a one-shot approved board secret for HttpOnly room cookie."""

    def post(self, request):
        token = request.data.get("board_token")
        try:
            session, cookie_token = claim_board_pairing(board_token=token)
        except (PermissionDenied, ObjectDoesNotExist):
            return no_store_response(
                {"detail": "This pairing was not approved or is no longer available. Start again."},
                status.HTTP_409_CONFLICT,
            )
        except ValidationError as exc:
            return no_store_response(
                {"detail": " ".join(exc.messages)}, status.HTTP_409_CONFLICT,
            )
        # Physical boards must never retain the previous personal teacher
        # Django session. No coordinator credentials are ever returned here.
        underlying = request._request
        if SESSION_KEY in underlying.session:
            logout_personal_account(underlying)
        response = no_store_response({
            "room_id": str(session.room_id),
            "room_name": session.room.name,
            "expires_at": session.expires_at,
        })
        _set_room_cookie(response, cookie_token)
        _clear_cookie(response)
        return response


class CoordinatorRoomPairApproveView(CoordinatorAccessView):
    """Approve only the chosen institution room after checking board number."""

    @transaction.atomic
    def post(self, request, org_id, room_id):
        org = self.org(request, org_id)
        room = get_object_or_404(
            RoomDevice.objects.select_related("institution"),
            pk=room_id, institution=org,
        )
        _throttle_ip(request, "approve", 45, seconds=900)
        token = request.data.get("approval_token")
        if isinstance(token, str) and len(token) <= 128:
            _count_attempt(
                "room-qr:approval:" + hashlib.sha256(token.encode()).hexdigest(),
                6, seconds=900,
            )
        if request.data.get("confirm") is not True:
            return no_store_response(
                {"detail": "Confirm this physical room board before pairing."},
                status.HTTP_400_BAD_REQUEST,
            )
        code = request.data.get("verification_code")
        if not isinstance(code, str) or not (
            len(code) == 6 and code.isascii() and code.isdecimal()
        ):
            return no_store_response(
                {"detail": "Enter the six digits displayed on the board."},
                status.HTTP_400_BAD_REQUEST,
            )
        try:
            payload = approve_board_pairing(
                coordinator=request.user, room=room,
                approval_token=token, verification_code=code,
            )
        except PermissionDenied:
            return no_store_response(
                {"detail": "Pairing code expired or does not match this board."},
                status.HTTP_403_FORBIDDEN,
            )
        except ValidationError as exc:
            return validation_response(exc)
        return no_store_response(payload)
