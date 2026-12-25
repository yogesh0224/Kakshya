"""Room-scoped board pairing and coordinator management.

Board cookie cannot authenticate a Django user or access teacher materials.
Legacy class-account login remains a separate compatibility route.
"""
import hashlib

from django.conf import settings
from django.contrib.auth import SESSION_KEY, logout as logout_personal_account
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status

from .lobby_services import create_shift_activation_challenge, issue_manual_activation_code
from .room_launch import launch_room_shift, day_launch_preview, launch_institution_day, prepare_immediate_class
from .lobby_views import (
    ClassOnlyAPIView, _clear_cookie, _count_attempt, no_store_response,
)
from .models import ClassShift, RoomDevice, RoomDeviceSession
from .room_presence import note_board_heartbeat
from .room_services import (
    room_session_deadline, create_room, issue_pair_code, pair_room, renew_room_session,
    revoke_room, room_from_cookie, room_shifts_today,
    serialize_room, unpair_room_session, update_room_classes,
    rename_room, archive_room, restore_room,
)
from .views import CoordinatorAccessView, validation_response


ROOM_COOKIE = "kakshya_room_board"
ROOM_COOKIE_PATH = "/api/classroom-access/"


def _set_room_cookie(response, token, *, session):
    # A retried claim must not restart the device cookie lifetime.
    remaining = (room_session_deadline(session) - timezone.now()).total_seconds()
    response.set_cookie(
        ROOM_COOKIE, token, path=ROOM_COOKIE_PATH,
        max_age=max(0, int(remaining)),
        httponly=True, samesite="Lax",
        secure=bool(settings.SESSION_COOKIE_SECURE or not settings.DEBUG),
    )


def _clear_room_cookie(response):
    response.delete_cookie(ROOM_COOKIE, path=ROOM_COOKIE_PATH, samesite="Lax")


class RoomDeviceListView(CoordinatorAccessView):
    def get(self, request, org_id):
        org = self.org(request, org_id)
        rooms = list(RoomDevice.objects.filter(
            institution=org,
        ).prefetch_related("classrooms"))
        now = timezone.now()
        # One bounded database read for all active sessions, not one query per
        # room every coordinator refresh. The cookie/session remains the source
        # of authority; presence is just advisory.
        sessions = RoomDeviceSession.objects.filter(
            room__institution=org, revoked_at__isnull=True,
            expires_at__gt=now,
        ).select_related("room__institution").prefetch_related(
            "room__classrooms",
        ).order_by("room_id", "-created_at")
        current_by_room = {}
        for session in sessions:
            if (session.room_id not in current_by_room
                    and session.device_generation == session.room.generation):
                current_by_room[session.room_id] = session
        return no_store_response({"rooms": [
            serialize_room(room, current_session=current_by_room.get(room.pk))
            for room in rooms
        ]})

    @transaction.atomic
    def post(self, request, org_id):
        org = self.org(request, org_id)
        try:
            room = create_room(
                coordinator=request.user, institution=org,
                name=request.data.get("name"), class_ids=request.data.get("class_ids"),
            )
            code = {} if request.data.get("pairing_mode") == "board" else issue_pair_code(coordinator=request.user, room=room)
        except ValidationError as exc:
            return validation_response(exc)
        return no_store_response({
            "room": serialize_room(room), **code,
        }, status.HTTP_201_CREATED)


class RoomDeviceDetailView(CoordinatorAccessView):
    """Coordinator-only rename or reversible removal (never hard-delete history)."""

    def patch(self, request, org_id, room_id):
        org = self.org(request, org_id)
        room = get_object_or_404(RoomDevice, pk=room_id, institution=org)
        try:
            updated = rename_room(
                coordinator=request.user, room=room,
                name=request.data.get("name"),
                class_ids=request.data.get("class_ids"),
            )
        except ValidationError as exc:
            return validation_response(exc)
        return no_store_response({"room": serialize_room(updated)})

    def delete(self, request, org_id, room_id):
        org = self.org(request, org_id)
        room = get_object_or_404(RoomDevice, pk=room_id, institution=org)
        try:
            archived = archive_room(coordinator=request.user, room=room)
        except ValidationError as exc:
            return validation_response(exc)
        return no_store_response({"room": serialize_room(archived)})


class RoomDeviceRestoreView(CoordinatorAccessView):
    """An archived room may be restored, but the board must be paired again."""

    def post(self, request, org_id, room_id):
        org = self.org(request, org_id)
        room = get_object_or_404(RoomDevice, pk=room_id, institution=org)
        try:
            restored = restore_room(coordinator=request.user, room=room)
        except ValidationError as exc:
            return validation_response(exc)
        return no_store_response({"room": serialize_room(restored)})


class RoomDevicePairCodeView(CoordinatorAccessView):
    def post(self, request, org_id, room_id):
        org = self.org(request, org_id)
        room = get_object_or_404(
            RoomDevice.objects.select_related("institution"),
            pk=room_id, institution=org,
        )
        try:
            result = issue_pair_code(coordinator=request.user, room=room)
        except ValidationError as exc:
            return validation_response(exc)
        return no_store_response(result, status.HTTP_201_CREATED)


class RoomDeviceAssignmentsView(CoordinatorAccessView):
    def post(self, request, org_id, room_id):
        org = self.org(request, org_id)
        room = get_object_or_404(
            RoomDevice.objects.select_related("institution"),
            pk=room_id, institution=org,
        )
        try:
            room = update_room_classes(
                coordinator=request.user, room=room,
                class_ids=request.data.get("class_ids"),
            )
        except ValidationError as exc:
            return validation_response(exc)
        return no_store_response({"room": serialize_room(room)})


class RoomDeviceRevokeView(CoordinatorAccessView):
    def post(self, request, org_id, room_id):
        org = self.org(request, org_id)
        room = get_object_or_404(
            RoomDevice.objects.select_related("institution"),
            pk=room_id, institution=org,
        )
        revoke_room(coordinator=request.user, room=room)
        return no_store_response({"revoked": True})


class CoordinatorDayLaunchView(CoordinatorAccessView):
    """Staff-only preview / one-click launch for all eligible classes today."""

    def get(self, request, org_id):
        org = self.org(request, org_id)
        return no_store_response(day_launch_preview(
            coordinator=request.user, institution=org,
        ))

    def post(self, request, org_id):
        org = self.org(request, org_id)
        from .teaching_services import nepal_day
        now = timezone.now()
        expected = request.data.get("expected_date")
        if expected is not None and expected != nepal_day(now).isoformat():
            return no_store_response({"detail": "School date changed. Refresh today's plan."}, status.HTTP_409_CONFLICT)
        result = launch_institution_day(
            coordinator=request.user, institution=org, now=now,
            expected_date=nepal_day(now).isoformat(),
        )
        return no_store_response(result, status.HTTP_202_ACCEPTED)


class CoordinatorImmediateClassView(CoordinatorAccessView):
    def post(self, request, org_id, room_id, class_id):
        from uuid import UUID
        org = self.org(request, org_id)
        classroom = self.classroom(request, org_id, class_id)
        room = get_object_or_404(RoomDevice, pk=room_id, institution=org)
        try:
            teacher_id = UUID(str(request.data.get("teacher_id")))
        except (ValueError, TypeError):
            return no_store_response({"detail": "Choose an assigned teacher."}, status.HTTP_400_BAD_REQUEST)
        try:
            result = prepare_immediate_class(
                coordinator=request.user, institution=org, classroom=classroom, room=room,
                teacher_id=teacher_id, subject=request.data.get("subject"),
                duration=request.data.get("duration"), expected_date=request.data.get("expected_date"),
            )
        except ValidationError as exc:
            return validation_response(exc)
        return no_store_response(result, status.HTTP_201_CREATED)


class CoordinatorRoomShiftLaunchView(CoordinatorAccessView):
    """Coordinator chooses a scheduled class and paired physical room."""

    def post(self, request, org_id, room_id, shift_id):
        org = self.org(request, org_id)
        room = get_object_or_404(RoomDevice, pk=room_id, institution=org)
        shift = get_object_or_404(
            ClassShift.objects.select_related("classroom__organization"),
            pk=shift_id, classroom__organization=org,
        )
        keys = ("expected_date", "expected_revision", "expected_generation")
        expected = None
        if any(key in request.data for key in keys):
            expected = {key: request.data.get(key) for key in keys}
            if (not isinstance(expected["expected_date"], str)
                    or type(expected["expected_revision"]) is not int
                    or not 0 <= expected["expected_revision"] <= 9007199254740991
                    or type(expected["expected_generation"]) is not int
                    or not 1 <= expected["expected_generation"] <= 9007199254740991):
                return no_store_response({"detail": "Invalid opening preview. Refresh today's status."},
                                         status.HTTP_400_BAD_REQUEST)
        try:
            launched = launch_room_shift(
                coordinator=request.user, room=room, shift=shift, expected=expected,
            )
        except ValidationError as exc:
            return validation_response(exc)
        return no_store_response(launched, status.HTTP_202_ACCEPTED)



class RoomBoardMixin(ClassOnlyAPIView):
    def room_session(self, request):
        return room_from_cookie(token=request.COOKIES.get(ROOM_COOKIE, ""))


class RoomPairView(ClassOnlyAPIView):
    def post(self, request):
        raw = request.data.get("pairing_code") if isinstance(request.data, dict) else None
        ip = str(request.META.get("REMOTE_ADDR") or "unknown")[:80]
        # Do not log the secret or trust client-supplied forwarded-for headers.
        _count_attempt(
            "room-pair-ip:" + hashlib.sha256(ip.encode()).hexdigest(),
            12, seconds=900,
        )
        try:
            session, token = pair_room(code=raw)
        except PermissionDenied:
            return no_store_response(
                {"detail": "Invalid or expired room pairing code."},
                status.HTTP_401_UNAUTHORIZED,
            )
        except ValidationError as exc:
            return no_store_response({"detail": " ".join(exc.messages)}, status.HTTP_409_CONFLICT)
        # A shared board must never retain a prior personal teacher session.
        underlying = request._request
        if SESSION_KEY in underlying.session:
            logout_personal_account(underlying)
        response = no_store_response({
            "room_id": str(session.room_id),
            "room_name": session.room.name,
            "expires_at": room_session_deadline(session),
        })
        _set_room_cookie(response, token, session=session)
        # Avoid preferring an old class-account cookie over the room pairing.
        _clear_cookie(response)
        return response


class RoomLobbyView(RoomBoardMixin):
    def get(self, request):
        session = self.room_session(request)
        return no_store_response({
            "board_mode": "room",
            "room_id": str(session.room_id),
            "room_name": session.room.name,
            # Safe board-only directory: helpful when a coordinator scheduled
            # another class but this room has no class shift today.
            "assigned_classes": [
                {"id": str(klass.pk), "name": klass.name}
                for klass in session.room.classrooms.all().order_by("name", "pk")
            ],
            "shifts": room_shifts_today(session=session),
            "expires_at": room_session_deadline(session),
        })


class RoomHeartbeatView(RoomBoardMixin):
    """Freshness signal only. Requires valid room-only cookie and CSRF.

    It cannot pair a device, open a class, issue a PIN, or make a teaching grant.
    """
    def post(self, request):
        session = self.room_session(request)
        recorded = note_board_heartbeat(session=session)
        return no_store_response(
            {"received": recorded},
            status.HTTP_200_OK if recorded else status.HTTP_503_SERVICE_UNAVAILABLE,
        )


class RoomSessionRenewView(RoomBoardMixin):
    """Renew a trusted board, never a teacher session or first-day QR approval."""

    def post(self, request):
        token = request.COOKIES.get(ROOM_COOKIE, "")
        try:
            session = renew_room_session(token=token)
        except PermissionDenied:
            response = no_store_response(
                {"detail": "Board pairing expired or was revoked. Ask your coordinator to pair it again."},
                status.HTTP_401_UNAUTHORIZED,
            )
            _clear_room_cookie(response)
            return response
        # The same room-only token and session ID remain bound to active lessons.
        # Match cookie expiry to the database's hard 180-day expiry cap.
        response = no_store_response({
            "room_id": str(session.room_id),
            "expires_at": room_session_deadline(session),
            "renewed": True,
        })
        _set_room_cookie(response, token, session=session)
        return response


class RoomBoardLogoutView(RoomBoardMixin):
    def post(self, request):
        try:
            session = self.room_session(request)
            unpair_room_session(session=session)
        except PermissionDenied:
            pass
        response = no_store_response({"signed_out": True})
        _clear_room_cookie(response)
        return response


class RoomShiftChallengeView(RoomBoardMixin):
    def post(self, request, shift_id):
        session = self.room_session(request)
        shift = get_object_or_404(
            ClassShift,
            pk=shift_id,
            classroom__organization_id=session.room.institution_id,
            classroom__room_devices=session.room,
        )
        if shift.status == ClassShift.Status.PLANNED:
            from .room_launch import paired_room_launch_ready
            if not paired_room_launch_ready(
                shift=shift, room_session=session,
            ):
                raise PermissionDenied(
                    "Waiting for the coordinator to launch this class in this room."
                )
        # An unauthorized QR request must not exhaust the rate limit before
        # the coordinator has launched the class.
        _count_attempt(
            "room-shift-qr:" + str(session.pk),
            6, seconds=300,
        )
        challenge, raw = create_shift_activation_challenge(
            room_session=session, shift_id=shift.pk,
        )
        return no_store_response({
            "challenge": raw, "expires_at": challenge.expires_at,
            "manual_code": issue_manual_activation_code(raw),
            "board_transfer": shift.status == ClassShift.Status.ACTIVE,
            "approval_requires_personal_account": True,
            "teacher_activation_api": "/api/classroom-access/activation/approve/",
        }, status.HTTP_201_CREATED)
