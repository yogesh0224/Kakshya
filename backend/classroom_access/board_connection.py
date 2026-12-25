"""Short-code device enrollment. A code never grants a room cookie."""
import base64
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
from .room_services import (ROOM_SESSION_ABSOLUTE_AGE, ROOM_SESSION_AGE, _digest, require_finished_room_turn,
                            lock_room_and_institution, valid_room_session)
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


def _valid(row, now, *, allow_consumed=False):
    if row is None or row.expires_at <= now or (row.consumed_at is not None and not allow_consumed):
        raise PermissionDenied("Connection request is invalid or expired.")


def _device_digest(token):
    if not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
        raise PermissionDenied("Connection request is invalid or expired.")
    return _digest(token)


def _claim_token(row, token):
    # The original 256-bit device proof is never stored in plaintext. A
    # domain-separated keyed derivation makes this exact claim recoverable
    # without storing a room-cookie secret or granting a new room session.
    message = f"board-claim-v1:{row.pk}:{row.room_id}:{row.room_generation}:{token}"
    digest = hmac.new(settings.SECRET_KEY.encode(), message.encode(), hashlib.sha384).digest()
    return base64.urlsafe_b64encode(digest).decode("ascii")


def _assert_room_available(room, now):
    if not room.enabled or not room.institution.active or not room.classrooms.exists():
        raise ValidationError("This room is unavailable.")
    if RoomDeviceSession.objects.filter(room=room, revoked_at__isnull=True,
            expires_at__gt=now, created_at__gt=now - ROOM_SESSION_ABSOLUTE_AGE,
            device_generation=room.generation).exists():
        raise ValidationError("This room already has a paired board. Disconnect it explicitly first.")
    require_finished_room_turn(room)
    if ShiftTeachingState.objects.filter(room_session__room=room,
            shift__status=ClassShift.Status.ACTIVE, shift__closes_at__gt=now).exists():
        raise ValidationError("A teaching session is still open. Pair after it ends.")


@transaction.atomic
def approve_connection(*, coordinator, institution, room_id, code, request_id=None, now=None):
    if not isinstance(code, str) or not re.fullmatch(r"[0-9]{6}", code):
        raise ValidationError("Enter the six-digit board connection code.")
    # Same lock order as checkpoint and revocation: room, institution, request.
    room, institution = lock_room_and_institution(room_id, institution.pk)
    require_coordinator(coordinator, institution)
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
    now = now or timezone.now()
    _valid(row, now)
    _assert_room_available(room, now)
    if row.room_id is not None:
        # An exact repeat after a lost approval response is not a new grant.
        if (row.room_id == room.pk and row.approved_by_id == coordinator.pk
                and row.room_generation == room.generation and row.room_name == room.name):
            return _approval_receipt(row, room, institution)
        raise ValidationError("This code was already approved. Generate a new code on the board.")
    row.room = room
    row.approved_by = coordinator
    row.room_generation = room.generation
    row.room_name = room.name
    row.save(update_fields=["room", "approved_by", "room_generation", "room_name"])
    audit(institution=institution, actor=coordinator, action="board_connection_approved", target_id=room.pk)
    return _approval_receipt(row, room, institution)


def _approval_receipt(row, room, institution):
    return {"request_id": str(row.pk), "institution_id": str(institution.pk),
            "room_id": str(room.pk), "room_name": room.name,
            "approved_by_id": str(row.approved_by_id), "expires_at": row.expires_at,
            "status": "approved", "paired": False}


def connection_status(*, token, now=None):
    now = now or timezone.now()
    row = BoardConnectionRequest.objects.select_related("room__institution").filter(
        device_digest=_device_digest(token)).first()
    _valid(row, now)
    if row.room_id is None:
        return {"status": "waiting", "request_id": str(row.pk), "expires_at": row.expires_at}
    if (row.room_generation != row.room.generation or row.room_name != row.room.name
            or not row.room.enabled or not row.room.institution.active):
        raise PermissionDenied("Connection request is invalid or expired.")
    require_coordinator(row.approved_by, row.room.institution)
    return {"status": "approved", "request_id": str(row.pk),
            "institution_id": str(row.room.institution_id), "room_id": str(row.room_id),
            "room_name": row.room_name, "institution_name": row.room.institution.name,
            "expires_at": row.expires_at}


@transaction.atomic
def claim_connection(*, token, room_id, now=None):
    digest = _device_digest(token)
    candidate = BoardConnectionRequest.objects.filter(device_digest=digest).values(
        "room_id", "room__institution_id").first()
    if not candidate or not candidate["room_id"] or str(candidate["room_id"]) != room_id:
        raise PermissionDenied("Connection request is invalid or expired.")
    room, institution = lock_room_and_institution(candidate["room_id"], candidate["room__institution_id"])
    row = BoardConnectionRequest.objects.select_for_update().filter(device_digest=digest).first()
    # A lock wait must not extend the original request lifetime.
    now = now or timezone.now()
    _valid(row, now, allow_consumed=True)
    if row.room_id != room.pk or row.room_generation is None or row.room_name != room.name:
        raise PermissionDenied("Room changed. Generate a fresh board code.")
    require_coordinator(row.approved_by, institution)
    session_token = _claim_token(row, token)
    if row.consumed_at is not None:
        # Cancelled or pre-upgrade requests have no matching derived session.
        # Never create/rotate/revive a cookie on this branch. Exact original
        # generation and token digest must match an existing valid session.
        if room.generation != row.room_generation + 1:
            raise PermissionDenied("Connection request is invalid or expired.")
        session = RoomDeviceSession.objects.filter(
            room=room, device_generation=room.generation,
            token_digest=_digest(session_token),
        ).first()
        if session is None or not valid_room_session(session, now=now):
            raise PermissionDenied("Connection request is invalid or expired.")
        return session, session_token
    if row.room_generation != room.generation:
        raise PermissionDenied("Room changed. Generate a fresh board code.")
    _assert_room_available(room, now)
    # Commit pairing only here, never on code approval. Existing legacy codes become invalid.
    room.generation += 1
    room.paired_at = now
    room.save(update_fields=["generation", "paired_at"])
    RoomPairingCode.objects.filter(room=room, consumed_at__isnull=True).update(consumed_at=now)
    session = RoomDeviceSession.objects.create(room=room, token_digest=_digest(session_token),
        device_generation=room.generation, expires_at=now + ROOM_SESSION_AGE)
    row.consumed_at = now
    row.save(update_fields=["consumed_at"])
    audit(institution=institution, actor=row.approved_by, action="board_connection_claimed", target_id=room.pk)
    return session, session_token


@transaction.atomic
def cancel_connection(*, token, now=None):
    row = BoardConnectionRequest.objects.select_for_update().filter(device_digest=_device_digest(token)).first()
    now = now or timezone.now()
    _valid(row, now)
    row.consumed_at = now
    row.save(update_fields=["consumed_at"])
    return {"status": "cancelled"}
