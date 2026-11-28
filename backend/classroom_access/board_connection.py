"""Short-code device enrollment. A code never grants a room cookie."""
import hashlib
import hmac
import re
import secrets
from datetime import timedelta
from uuid import UUID

from django.conf import settings
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone
from operations.models import Institution

from .models import (BoardConnectionRequest, RoomDevice, RoomDeviceSession,
                     RoomPairingCode, ClassShift, ShiftTeachingState)
from .room_services import ROOM_SESSION_AGE, _digest
from .services import audit, require_coordinator

REQUEST_AGE = timedelta(minutes=5)


def _code_digest(code):
    return hmac.new(settings.SECRET_KEY.encode(), ("board-connection-v1:" + code).encode(),
                    hashlib.sha256).hexdigest()


def create_connection(*, now=None):
    now = now or timezone.now()
    # Bounded cleanup; retain consumed codes until expiry to avoid accidental reuse.
    expired = list(BoardConnectionRequest.objects.filter(expires_at__lte=now)
                   .values_list("pk", flat=True)[:500])
    BoardConnectionRequest.objects.filter(pk__in=expired, expires_at__lte=now).delete()
    for _ in range(10):
        code = f"{secrets.randbelow(1000000):06d}"
        token = secrets.token_urlsafe(32)
        try:
            with transaction.atomic():
                row = BoardConnectionRequest.objects.create(
                    code_digest=_code_digest(code), device_digest=_digest(token),
                    expires_at=now + REQUEST_AGE)
            return {"code": code, "request_id": str(row.pk), "device_token": token, "expires_at": row.expires_at}
        except IntegrityError:
            continue
    raise ValidationError("Could not allocate a connection code. Try again.")


def _valid(row, now):
    if row is None or row.consumed_at is not None or row.expires_at <= now:
        raise PermissionDenied("Connection request is invalid or expired.")


def _device_digest(token):
    if not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
        raise PermissionDenied("Connection request is invalid or expired.")
    return _digest(token)


def _assert_room_available(room, now):
    if not room.enabled or not room.institution.active or not room.classrooms.exists():
        raise ValidationError("This room is unavailable.")
    if RoomDeviceSession.objects.filter(room=room, revoked_at__isnull=True,
            expires_at__gt=now, device_generation=room.generation).exists():
        raise ValidationError("This room already has a paired board. Disconnect it explicitly first.")
    turns = ShiftTeachingState.objects.filter(room_session__room=room)
    if (turns.filter(shift__status=ClassShift.Status.ACTIVE, shift__closes_at__gt=now).exists()
            or turns.filter(current_teacher__isnull=False, started_at__isnull=False).exists()):
        raise ValidationError("A teaching session is still open. Pair after it ends.")


@transaction.atomic
def approve_connection(*, coordinator, institution, room_id, code, request_id=None, now=None):
    now = now or timezone.now()
    institution = Institution.objects.select_for_update().get(pk=institution.pk)
    require_coordinator(coordinator, institution)
    if not isinstance(code, str) or not re.fullmatch(r"[0-9]{6}", code):
        raise ValidationError("Enter the six-digit board connection code.")
    # Same lock order for approval and claim: institution, room, request.
    room = RoomDevice.objects.select_for_update().filter(pk=room_id, institution=institution).first()
    if room is None:
        raise PermissionDenied("Room is unavailable.")
    _assert_room_available(room, now)
    requests = BoardConnectionRequest.objects.select_for_update().filter(code_digest=_code_digest(code))
    # QR is an opaque request selector, not approval or claim authority.
    # Manual entry uses the same code, locks, expiry and approval transaction.
    if request_id is not None:
        try:
            identifier = UUID(request_id) if isinstance(request_id, str) else None
        except ValueError:
            identifier = None
        if identifier is None:
            raise PermissionDenied("Connection request is invalid or expired.")
        requests = requests.filter(pk=identifier)
    row = requests.first()
    _valid(row, now)
    if row.room_id is not None:
        raise ValidationError("This code was already approved. Generate a new code on the board.")
    row.room = room
    row.approved_by = coordinator
    row.room_generation = room.generation
    row.room_name = room.name
    row.save(update_fields=["room", "approved_by", "room_generation", "room_name"])
    audit(institution=institution, actor=coordinator, action="board_connection_approved", target_id=room.pk)
    return {"room_id": str(room.pk), "room_name": room.name, "status": "approved"}


def connection_status(*, token, now=None):
    now = now or timezone.now()
    row = BoardConnectionRequest.objects.select_related("room__institution").filter(
        device_digest=_device_digest(token)).first()
    _valid(row, now)
    if row.room_id is None:
        return {"status": "waiting", "expires_at": row.expires_at}
    return {"status": "approved", "room_id": str(row.room_id), "room_name": row.room_name,
            "institution_name": row.room.institution.name, "expires_at": row.expires_at}


@transaction.atomic
def claim_connection(*, token, room_id, now=None):
    now = now or timezone.now()
    digest = _device_digest(token)
    candidate = BoardConnectionRequest.objects.filter(device_digest=digest).values(
        "room_id", "room__institution_id").first()
    if not candidate or not candidate["room_id"] or str(candidate["room_id"]) != room_id:
        raise PermissionDenied("Connection request is invalid or expired.")
    institution = Institution.objects.select_for_update().get(pk=candidate["room__institution_id"])
    room = RoomDevice.objects.select_for_update().get(pk=candidate["room_id"], institution=institution)
    row = BoardConnectionRequest.objects.select_for_update().filter(device_digest=digest).first()
    _valid(row, now)
    if row.room_id != room.pk or row.room_generation != room.generation or row.room_name != room.name:
        raise PermissionDenied("Room changed. Generate a fresh board code.")
    require_coordinator(row.approved_by, institution)
    _assert_room_available(room, now)
    # Commit pairing only here, never on code approval. Existing legacy codes become invalid.
    room.generation += 1
    room.paired_at = now
    room.save(update_fields=["generation", "paired_at"])
    RoomPairingCode.objects.filter(room=room, consumed_at__isnull=True).update(consumed_at=now)
    session_token = secrets.token_urlsafe(48)
    session = RoomDeviceSession.objects.create(room=room, token_digest=_digest(session_token),
        device_generation=room.generation, expires_at=now + ROOM_SESSION_AGE)
    row.consumed_at = now
    row.save(update_fields=["consumed_at"])
    audit(institution=institution, actor=row.approved_by, action="board_connection_claimed", target_id=room.pk)
    return session, session_token


@transaction.atomic
def cancel_connection(*, token, now=None):
    now = now or timezone.now()
    row = BoardConnectionRequest.objects.select_for_update().filter(device_digest=_device_digest(token)).first()
    _valid(row, now)
    row.consumed_at = now
    row.save(update_fields=["consumed_at"])
    return {"status": "cancelled"}
