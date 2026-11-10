"""Coordinator-authorized, short-lived launch intent for an already paired room.

A launch is NOT a shift activation and does not mint teacher credentials.
The device still issues its own session-bound one-time QR; an assigned teacher
must approve that challenge through a personal Django session before a
teacher-specific daily PIN may start a native teaching session.

The intent lives in Django's configured shared cache, not in a production
schema migration. It expires, and pairing a new device invalidates the intent.
"""
from datetime import timedelta

from django.core.cache import cache
from django.core.exceptions import PermissionDenied, ValidationError
from django.utils import timezone
from zoneinfo import ZoneInfo

from classrooms.access import classroom_accepts_changes

from .lobby_services import _activation_window_allowed
from .models import ClassShift, RoomDeviceSession
from .room_services import valid_room_session
from .services import audit, require_coordinator

LAUNCH_MAX_SECONDS = 30 * 60


def _key(shift_id, board_session_id):
    return f"kakshya:room-shift-launch:{shift_id}:{board_session_id}"


def paired_room_launch_ready(*, shift, room_session, now=None):
    now = now or timezone.now()
    if not room_session or not valid_room_session(room_session, now=now):
        return False
    if shift.status != ClassShift.Status.PLANNED or now >= shift.closes_at:
        return False
    if not (shift.classroom.organization_id == room_session.room.institution_id
            and room_session.room.classrooms.filter(pk=shift.classroom_id).exists()):
        return False
    return cache.get(_key(shift.pk, room_session.pk)) == shift.revision


def launch_room_shift(*, coordinator, shift, room, now=None):
    """Authorize a specific scheduled class on a specific paired room board."""
    now = now or timezone.now()
    require_coordinator(coordinator, room.institution)
    if not room.enabled or shift.classroom.organization_id != room.institution_id:
        raise PermissionDenied("This room belongs to a different institution.")
    if not room.classrooms.filter(pk=shift.classroom_id).exists():
        raise ValidationError(
            "This class is not assigned to this room. Edit the room's allowed classes first."
        )
    if not classroom_accepts_changes(shift.classroom):
        raise PermissionDenied("This class is unavailable.")
    if shift.status != ClassShift.Status.PLANNED:
        raise ValidationError("Only a scheduled, unopened shift can be launched.")
    # Same early/expiry window as the one-use QR. The teacher may arrive
    # shortly before the official start but cannot teach before shift.opens_at.
    _activation_window_allowed(shift, now=now)
    session = RoomDeviceSession.objects.filter(
        room=room,
        device_generation=room.generation,
        revoked_at__isnull=True,
        expires_at__gt=now,
    ).order_by("-created_at").first()
    if not session or not valid_room_session(session, now=now):
        raise ValidationError(
            "Pair this room board first. Launching a class cannot pair a device."
        )

    seconds_left = max(1, int((shift.closes_at - now).total_seconds()))
    ttl = min(LAUNCH_MAX_SECONDS, seconds_left)
    cache.set(_key(shift.pk, session.pk), shift.revision, timeout=ttl)
    audit(
        institution=room.institution, classroom=shift.classroom,
        actor=coordinator, action="room_shift_launch_requested",
        target_id=shift.pk,
    )
    return {"shift_id": str(shift.pk), "room_id": str(room.pk),
            "room_name": room.name, "launch_ready": True,
            "expires_at": now + timedelta(seconds=ttl)}


def finish_room_launch(*, shift, room_session):
    if room_session:
        cache.delete(_key(shift.pk, room_session.pk))
