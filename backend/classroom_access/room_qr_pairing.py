"""Board-first pairing: high-entropy QR on the board, coordinator approval on phone.

The QR token is *not* a room cookie. The board retains a separate unguessable
claim token that never leaves the board screen. A six-digit number verifies
physical proximity but is NOT a bearer credential or standalone setup PIN.

No migration: the short-lived pending challenge lives in Django's shared cache.
Production classroom lobby already requires a shared Redis cache. The database
room row is locked and all old room credentials are invalidated on final claim.
"""
import hashlib
import hmac
import secrets
from datetime import timedelta

from django.core.cache import cache
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.utils import timezone

from authenticate.models import User
from .models import (
    RoomDevice, RoomDeviceSession, RoomPairingCode, ShiftActivationChallenge,
    ShiftTeachingState,
)
from .room_services import ROOM_SESSION_AGE, _digest
from .services import audit, require_coordinator


PAIR_REQUEST_AGE = timedelta(minutes=10)
KEY_PREFIX = "classroom:room-qr-pair-v1:"


def _key(kind, digest):
    return f"{KEY_PREFIX}{kind}:{digest}"


def _valid_secret(value):
    return isinstance(value, str) and 40 <= len(value) <= 128 and all(
        ch in "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
        for ch in value
    )


def _request_by_board_token(board_token, now):
    if not _valid_secret(board_token):
        raise PermissionDenied("Pairing request is invalid or expired.")
    digest = _digest(board_token)
    data = cache.get(_key("board", digest))
    if not isinstance(data, dict) or now.timestamp() >= data.get("expires", 0):
        raise PermissionDenied("Pairing request is invalid or expired.")
    return digest, data


def start_board_pairing(*, now=None):
    now = now or timezone.now()
    board_token = secrets.token_urlsafe(32)
    approval_token = secrets.token_urlsafe(32)
    verification_code = f"{secrets.randbelow(1_000_000):06d}"
    expires = now + PAIR_REQUEST_AGE
    board_digest = _digest(board_token)
    approval_digest = _digest(approval_token)
    payload = {
        "approval_digest": approval_digest,
        "verification_code": verification_code,
        "expires": expires.timestamp(),
    }
    # Both writes must succeed. If the second one fails the board side cannot
    # be approved and both records expire automatically; no room is modified.
    cache.set(_key("board", board_digest), payload, timeout=600)
    cache.set(_key("approval", approval_digest), board_digest, timeout=600)
    return {
        "board_token": board_token,
        "approval_token": approval_token,
        "verification_code": verification_code,
        "expires_at": expires,
    }


def _require_room_turn_finished(room):
    # Re-pairing increments the device generation and revokes its old cookie.
    # Never do that while a native board lesson is still assigned to a
    # teacher, including after shift expiry or temporary disconnection.
    if ShiftTeachingState.objects.filter(
        room_session__room=room,
        current_teacher__isnull=False,
        started_at__isnull=False,
    ).exists():
        raise ValidationError(
            "This room has an unfinished board lesson. Save and hand over, "
            "or recover its acknowledged checkpoint before replacing the board."
        )


def approve_board_pairing(*, coordinator, room, approval_token,
                          verification_code, now=None):
    now = now or timezone.now()
    if not _valid_secret(approval_token):
        raise PermissionDenied("Pairing request is invalid or expired.")
    approval_digest = _digest(approval_token)
    board_digest = cache.get(_key("approval", approval_digest))
    pending = cache.get(_key("board", board_digest)) if board_digest else None
    if (not isinstance(pending, dict)
            or pending.get("approval_digest") != approval_digest
            or now.timestamp() >= pending.get("expires", 0)):
        raise PermissionDenied("Pairing request is invalid or expired.")
    if not isinstance(verification_code, str) or not hmac.compare_digest(
        verification_code, pending["verification_code"]
    ):
        raise PermissionDenied("The number does not match the board.")
    # Never accept the QR token alone: the approval must belong to an active
    # coordinator of the institution that owns this exact assigned room.
    require_coordinator(coordinator, room.institution)
    if not room.enabled or not room.institution.active or not room.classrooms.exists():
        raise ValidationError("This room is unavailable or has no assigned class.")
    _require_room_turn_finished(room)
    ttl = max(1, int(pending["expires"] - now.timestamp()))
    approval = {
        "institution_id": str(room.institution_id),
        "room_id": str(room.pk),
        "room_generation": room.generation,
        "coordinator_id": str(coordinator.pk),
        "room_name": room.name,
    }
    if not cache.add(_key("accepted", board_digest), approval, timeout=ttl):
        raise PermissionDenied("This pairing request has already been approved.")
    audit(
        institution=room.institution, actor=coordinator,
        action="room_qr_pairing_approved", target_id=room.pk,
    )
    return {"room_id": str(room.pk), "room_name": room.name}


def board_pairing_status(*, board_token, now=None):
    now = now or timezone.now()
    digest, pending = _request_by_board_token(board_token, now)
    approved = cache.get(_key("accepted", digest))
    if isinstance(approved, dict):
        return {"status": "approved", "room_name": approved["room_name"]}
    return {"status": "waiting"}


@transaction.atomic
def claim_board_pairing(*, board_token, now=None):
    now = now or timezone.now()
    digest, pending = _request_by_board_token(board_token, now)
    approved = cache.get(_key("accepted", digest))
    if not isinstance(approved, dict):
        raise PermissionDenied("The coordinator has not approved pairing.")
    # An atomic add is the one-shot claim fence even with many API workers.
    # Hold the fence until expiry even if the DB transaction fails: fail
    # closed and make the operator restart pairing instead of double-issuing.
    ttl = max(1, int(pending["expires"] - now.timestamp()))
    if not cache.add(_key("claimed", digest), True, timeout=ttl):
        raise PermissionDenied("This pairing request was already used.")

    from operations.models import Institution
    institution = Institution.objects.select_for_update().get(
        pk=approved["institution_id"],
    )
    room = RoomDevice.objects.select_for_update().select_related(
        "institution",
    ).get(pk=approved["room_id"], institution=institution)
    coordinator = User.objects.get(pk=approved["coordinator_id"])
    require_coordinator(coordinator, institution)
    if (not room.enabled or not institution.active
            or room.generation != approved["room_generation"]
            or not room.classrooms.exists()):
        raise PermissionDenied("Room setup has changed. Start pairing again.")
    _require_room_turn_finished(room)

    # Exactly the same board-generation and session invalidation contract as
    # long-code re-pairing. No teacher/PIN authority is granted.
    room.generation += 1
    room.save(update_fields=["generation"])
    RoomPairingCode.objects.filter(
        room=room, consumed_at__isnull=True,
    ).update(consumed_at=now)
    RoomDeviceSession.objects.filter(
        room=room, revoked_at__isnull=True,
    ).update(revoked_at=now)
    ShiftActivationChallenge.objects.filter(
        room_session__room=room, consumed_at__isnull=True,
    ).update(consumed_at=now)
    token = secrets.token_urlsafe(48)
    session = RoomDeviceSession.objects.create(
        room=room, token_digest=_digest(token),
        device_generation=room.generation,
        expires_at=now + ROOM_SESSION_AGE,
    )
    room.paired_at = now
    room.save(update_fields=["paired_at"])
    audit(institution=institution, actor=coordinator,
          action="room_qr_paired", target_id=room.pk)
    return session, token
