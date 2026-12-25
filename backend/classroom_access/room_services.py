"""Coordinator-approved physical room pairing; no teacher or library authority."""
import hashlib
import re
import secrets
from datetime import timedelta
from zoneinfo import ZoneInfo

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone

from classrooms.access import classroom_accepts_changes
from classrooms.models import Classroom
from operations.models import Institution
from .models import (
    BoardConnectionRequest, ClassShift, RoomDevice, RoomDeviceSession, RoomPairingCode,
    ShiftActivationChallenge, ShiftTeachingState,
)
from .services import audit, require_coordinator


PAIR_CODE_AGE = timedelta(minutes=10)
ROOM_SESSION_AGE = timedelta(days=30)
# Require a physical coordinator re-pair at least once per academic year.
# Sliding renewals never extend a stolen board cookie forever.
ROOM_SESSION_ABSOLUTE_AGE = timedelta(days=180)


def _digest(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _visible_room_key(name):
    """The UI displays '101' and 'Room 101' as the same room label."""
    return re.sub(r"^room\s+", "", str(name).strip().casefold()).strip()


def _assert_available_room_name(*, institution, name, exclude_pk=None):
    key = _visible_room_key(name)
    # Preserve names of archived rooms so restoring cannot create two visually
    # indistinguishable classroom devices. The institution lock serializes edits.
    others = RoomDevice.objects.filter(institution=institution)
    if exclude_pk is not None:
        others = others.exclude(pk=exclude_pk)
    if any(_visible_room_key(other) == key
           for other in others.values_list("name", flat=True)):
        raise ValidationError("A room with this name or number already exists.")


_UNRESOLVED_ROOM_SESSION = object()


def serialize_room(room, *, current_session=_UNRESOLVED_ROOM_SESSION):
    from .room_presence import room_presence
    if current_session is _UNRESOLVED_ROOM_SESSION:
        current_session = room.device_sessions.filter(
            device_generation=room.generation, revoked_at__isnull=True,
            expires_at__gt=timezone.now(),
        ).order_by("-created_at").first()
    now = timezone.now()
    if current_session and not valid_room_session(current_session, now=now):
        current_session = None
    return {
        "id": str(room.pk),
        "name": room.name,
        "enabled": room.enabled,
        "paired_at": room.paired_at,
        "paired": current_session is not None,
        **room_presence(session=current_session),
        # Coordinator-only warning before the hard 180-day re-pair deadline.
        "re_pair_by": (
            current_session.created_at + ROOM_SESSION_ABSOLUTE_AGE
            if current_session else None
        ),
        "classes": [
            {"id": str(klass.pk), "name": klass.name}
            for klass in room.classrooms.all()
        ],
    }


def _check_class_ids(institution, class_ids):
    if not isinstance(class_ids, list) or not 1 <= len(class_ids) <= 30:
        raise ValidationError("Select at least one class for this room.")
    if not all(isinstance(value, str) for value in class_ids):
        raise ValidationError("Invalid classroom selection.")
    ids = list(dict.fromkeys(class_ids))
    if len(ids) != len(class_ids):
        raise ValidationError("Each class can be selected only once.")
    try:
        # Association inserts require classroom FK locks. Acquire selected
        # classes in stable order BEFORE room/institution locks.
        classes = list(Classroom.objects.select_for_update().filter(
            id__in=ids, organization=institution,
        ).order_by("pk"))
    except (ValueError, TypeError):
        raise ValidationError("Invalid classroom selection.") from None
    if len(classes) != len(ids) or not all(classroom_accepts_changes(c) for c in classes):
        raise ValidationError("Rooms can only be assigned to active classes in this institution.")
    return classes


@transaction.atomic
def create_room(*, coordinator, institution, name, class_ids):
    require_coordinator(coordinator, institution)
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 80:
        raise ValidationError("Provide a room name (up to 80 characters).")
    classes = _check_class_ids(institution, class_ids)
    institution = Institution.objects.select_for_update().get(pk=institution.pk)
    require_coordinator(coordinator, institution)
    name = name.strip()
    _assert_available_room_name(institution=institution, name=name)
    try:
        with transaction.atomic():
            room = RoomDevice.objects.create(institution=institution, name=name)
    except IntegrityError:
        raise ValidationError("A room with this name already exists.") from None
    room.classrooms.set(classes)
    audit(institution=institution, actor=coordinator, action="room_created", target_id=room.pk)
    return room


def lock_room_and_institution(room_id, institution_id=None):
    # All existing-room mutations use room -> institution, as do PIN claims
    # and checkpoint writes. Never take an institution lock then wait for a room.
    rooms = RoomDevice.objects.select_for_update()
    if institution_id is not None:
        rooms = rooms.filter(institution_id=institution_id)
    room = rooms.filter(pk=room_id).first()
    if room is None:
        raise PermissionDenied("Room is unavailable.")
    institution = Institution.objects.select_for_update().get(pk=room.institution_id)
    room.institution = institution
    return room, institution


@transaction.atomic
def update_room_classes(*, coordinator, room, class_ids, now=None):
    """Coordinator changes the permitted class list, preserving board pairing."""
    require_coordinator(coordinator, room.institution)
    classes = _check_class_ids(room.institution, class_ids)
    room, institution = lock_room_and_institution(room.pk, room.institution_id)
    require_coordinator(coordinator, institution)
    now = now or timezone.now()
    if not room.enabled:
        raise ValidationError("This room is disabled.")
    from .models import ShiftTeachingState
    active_class_ids = protected_room_class_ids(room, now)
    if not active_class_ids.issubset({klass.pk for klass in classes}):
        raise ValidationError(
            "This class has an open shift on the room board. Change assignments after that shift ends."
        )
    room.classrooms.set(classes)
    # Any QR created against a previous assignment must be reissued.
    ShiftActivationChallenge.objects.filter(
        room_session__room=room, consumed_at__isnull=True,
    ).update(consumed_at=now)
    audit(institution=room.institution, actor=coordinator,
          action="room_classes_updated", target_id=room.pk)
    return room


@transaction.atomic
def rename_room(*, coordinator, room, name, class_ids=None, now=None):
    """Edit room label and allowed classes atomically, preserving board pairing."""
    from .models import ShiftTeachingState
    require_coordinator(coordinator, room.institution)
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 80:
        raise ValidationError("Provide a room name (1–80 characters).")
    classes = (_check_class_ids(room.institution, class_ids)
               if class_ids is not None else None)
    room, institution = lock_room_and_institution(room.pk, room.institution_id)
    require_coordinator(coordinator, institution)
    now = now or timezone.now()
    if not room.enabled:
        raise ValidationError("Restore the room before editing it.")
    name = name.strip()
    _assert_available_room_name(
        institution=room.institution, name=name, exclude_pk=room.pk,
    )
    changing_name = room.name != name
    old_ids = set(room.classrooms.values_list("pk", flat=True))
    new_ids = {klass.pk for klass in classes} if classes is not None else old_ids
    changing_classes = new_ids != old_ids
    if not changing_name and not changing_classes:
        return room
    if changing_classes:
        active_class_ids = protected_room_class_ids(room, now)
        if not active_class_ids.issubset(new_ids):
            raise ValidationError(
                "This class has an open shift on the room board. Change assignments after that shift ends."
            )
    if changing_name:
        try:
            with transaction.atomic():
                room.name = name
                room.save(update_fields=["name"])
        except IntegrityError:
            raise ValidationError("A room with this name already exists.") from None
    if changing_classes:
        room.classrooms.set(classes)
        ShiftActivationChallenge.objects.filter(
            room_session__room=room, consumed_at__isnull=True,
        ).update(consumed_at=now)
    audit(institution=room.institution, actor=coordinator,
          action="room_updated", target_id=room.pk)
    return room


@transaction.atomic
def archive_room(*, coordinator, room, now=None):
    """Retire a room reversibly; never delete teaching/PIN/audit history."""
    from .models import ShiftTeachingState
    now = now or timezone.now()
    room, institution = lock_room_and_institution(room.pk, room.institution_id)
    require_coordinator(coordinator, institution)
    if not room.enabled:
        raise ValidationError("This room has already been removed.")
    require_finished_room_turn(room)
    if ShiftTeachingState.objects.filter(
        room_session__room=room, shift__status=ClassShift.Status.ACTIVE,
        shift__opens_at__lte=now, shift__closes_at__gt=now,
    ).exists():
        raise ValidationError(
            "A class shift is still open on this room board. Remove the room after that shift ends."
        )
    room.enabled = False
    room.generation += 1
    room.save(update_fields=["enabled", "generation"])
    RoomPairingCode.objects.filter(
        room=room, consumed_at__isnull=True,
    ).update(consumed_at=now)
    RoomDeviceSession.objects.filter(
        room=room, revoked_at__isnull=True,
    ).update(revoked_at=now)
    ShiftActivationChallenge.objects.filter(
        room_session__room=room, consumed_at__isnull=True,
    ).update(consumed_at=now)
    audit(institution=room.institution, actor=coordinator,
          action="room_archived", target_id=room.pk)
    return room


@transaction.atomic
def restore_room(*, coordinator, room):
    """Restore saved room/class associations but require new pairing."""
    room, institution = lock_room_and_institution(room.pk, room.institution_id)
    require_coordinator(coordinator, institution)
    if room.enabled:
        raise ValidationError("This room is already active.")
    room.enabled = True
    room.save(update_fields=["enabled"])
    audit(institution=room.institution, actor=coordinator,
          action="room_restored", target_id=room.pk)
    return room


def protected_room_class_ids(room, now):
    from django.db.models import Q
    return set(ShiftTeachingState.objects.filter(room_session__room=room).filter(
        Q(current_teacher__isnull=False) |
        Q(shift__status=ClassShift.Status.ACTIVE,
          shift__opens_at__lte=now, shift__closes_at__gt=now)
    ).values_list("shift__classroom_id", flat=True))


def require_finished_room_turn(room):
    # Preserve the old turn binding even if the shift expired or the device
    # was revoked. A different board must not take over an unfinished lesson.
    if ShiftTeachingState.objects.filter(
        room_session__room=room, current_teacher__isnull=False,
    ).exists():
        raise ValidationError(
            "This room has an unfinished lesson. The original teacher must save "
            "or recover its last checkpoint before pairing another board."
        )


@transaction.atomic
def issue_pair_code(*, coordinator, room, now=None):
    now = now or timezone.now()
    room, institution = lock_room_and_institution(room.pk, room.institution_id)
    require_coordinator(coordinator, institution)
    if not room.enabled or not room.classrooms.exists():
        raise ValidationError("This room must be enabled and assigned to a class.")
    require_finished_room_turn(room)
    # One new code replaces any older pairing or room session.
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
    code = secrets.token_urlsafe(24)
    entry = RoomPairingCode.objects.create(
        room=room, code_digest=_digest(code),
        generation=room.generation, issued_by=coordinator,
        expires_at=now + PAIR_CODE_AGE,
    )
    audit(institution=room.institution, actor=coordinator,
          action="room_pair_code_issued", target_id=room.pk)
    return {"room_id": str(room.pk), "room_name": room.name,
            "pairing_code": code, "expires_at": entry.expires_at}


@transaction.atomic
def pair_room(*, code, now=None):
    now = now or timezone.now()
    if not isinstance(code, str) or not 32 <= len(code.strip()) <= 128:
        raise PermissionDenied("Pairing code is invalid or expired.")
    digest = _digest(code.strip())
    # Maintain a consistent lock order with pairing-code rotation: room first,
    # pairing entry second. The preliminary lookup is not authorization.
    candidate = RoomPairingCode.objects.filter(
        code_digest=digest,
    ).values_list("room_id", flat=True).first()
    if candidate is None:
        raise PermissionDenied("Pairing code is invalid or expired.")
    room, institution = lock_room_and_institution(candidate)
    entry = RoomPairingCode.objects.select_for_update().filter(
        code_digest=digest, room=room,
    ).first()
    if entry is None or entry.consumed_at is not None or now >= entry.expires_at:
        raise PermissionDenied("Pairing code is invalid or expired.")
    if (not room.enabled or not room.institution.active or
            room.generation != entry.generation or not room.classrooms.exists()):
        raise PermissionDenied("Pairing code is invalid or expired.")
    require_coordinator(entry.issued_by, institution)
    require_finished_room_turn(room)
    token = secrets.token_urlsafe(48)
    session = RoomDeviceSession.objects.create(
        room=room, token_digest=_digest(token),
        device_generation=room.generation,
        expires_at=now + ROOM_SESSION_AGE,
    )
    entry.consumed_at = now
    entry.save(update_fields=["consumed_at"])
    room.paired_at = now
    room.save(update_fields=["paired_at"])
    return session, token


def room_session_deadline(session):
    """Use the earlier of the sliding expiry and original pairing deadline."""
    return min(session.expires_at, session.created_at + ROOM_SESSION_ABSOLUTE_AGE)


def valid_room_session(session, *, now):
    room = session.room
    return (
        room.enabled and room.institution.active
        and session.device_generation == room.generation
        and session.revoked_at is None and room_session_deadline(session) > now
        and room.classrooms.exists()
    )


def room_from_cookie(*, token, now=None):
    now = now or timezone.now()
    if not isinstance(token, str) or not 32 <= len(token) <= 256:
        raise PermissionDenied("Room board is not paired.")
    session = RoomDeviceSession.objects.select_related(
        "room__institution",
    ).filter(token_digest=_digest(token)).first()
    if not session or not valid_room_session(session, now=now):
        raise PermissionDenied("Room board is not paired.")
    return session


@transaction.atomic
def renew_room_session(*, token, now=None):
    """Extend only an already-valid, room-scoped bearer cookie.

    Keep the same token and RoomDeviceSession ID so active QR approvals, live
    teaching turns and Class Memory are never rebound to a different board.
    A renewal is NOT a new pairing or an extension of the 180-day trust limit.
    """
    # Obtain the room lock before the session lock, matching coordinator
    # revocation/re-pairing; recheck every permission condition under the lock.
    candidate = RoomDeviceSession.objects.filter(
        token_digest=_digest(token),
    ).values_list("room_id", flat=True).first()
    if candidate is None:
        raise PermissionDenied("Room board is not paired.")
    room = RoomDevice.objects.select_for_update().get(pk=candidate)
    session = RoomDeviceSession.objects.select_for_update().filter(
        room=room, token_digest=_digest(token),
    ).first()
    # Time spent waiting for the room/session locks counts toward expiry.
    now = now or timezone.now()
    if not session or not valid_room_session(session, now=now):
        raise PermissionDenied("Room board is no longer paired.")
    absolute_deadline = session.created_at + ROOM_SESSION_ABSOLUTE_AGE
    next_expiry = min(now + ROOM_SESSION_AGE, absolute_deadline)
    if next_expiry > session.expires_at or session.expires_at > absolute_deadline:
        session.expires_at = next_expiry
        session.save(update_fields=["expires_at"])
    return session


@transaction.atomic
def unpair_room_session(*, session, now=None):
    now = now or timezone.now()
    # Match checkpoint and coordinator revocation locking: room before session.
    RoomDevice.objects.select_for_update().get(pk=session.room_id)
    session = RoomDeviceSession.objects.select_for_update().get(pk=session.pk)
    if session.revoked_at is None:
        session.revoked_at = now
        session.save(update_fields=["revoked_at"])
    ShiftActivationChallenge.objects.filter(
        room_session=session, consumed_at__isnull=True,
    ).update(consumed_at=now)


@transaction.atomic
def revoke_room(*, coordinator, room, now=None):
    now = now or timezone.now()
    room, institution = lock_room_and_institution(room.pk, room.institution_id)
    require_coordinator(coordinator, institution)
    # Unpair, but retain the room configuration and class assignments so
    # coordinators can issue a new code without recreating this room.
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
    # An already-approved six-digit/QR request must not be resurrected.
    BoardConnectionRequest.objects.filter(
        room=room, consumed_at__isnull=True,
    ).update(consumed_at=now)
    # Do not clear ShiftTeachingState, TeachingSession or checkpoint records.
    # The original teacher can recover from a separate authenticated device.
    audit(institution=room.institution, actor=coordinator, action="room_unpaired", target_id=room.pk)


def room_shifts_today(*, session, now=None):
    """Room-scoped public schedule metadata; no teacher private data."""
    now = now or timezone.now()
    if not valid_room_session(session, now=now):
        raise PermissionDenied("Room board is not paired.")
    # Paired devices poll their lobby: create only today's eligible occurrences.
    from .weekly_routines import ensure_weekly_day
    ensure_weekly_day(room=session.room, now=now)
    classes = {
        klass.pk: klass for klass in session.room.classrooms.all()
        if classroom_accepts_changes(klass)
        and klass.organization_id == session.room.institution_id
    }
    if not classes:
        return []
    shifts = ClassShift.objects.filter(
        classroom_id__in=classes,
        opens_at__lt=now + timedelta(days=1),
        closes_at__gt=now - timedelta(days=1),
    ).filter(
        Q(weekly_routine__isnull=True)
        | Q(weekly_routine__room_id=session.room_id)
        # Opened shifts may need explicit teacher-approved idle transfer or
        # recovery on another allowed board. Do not hide an existing turn.
        | Q(status=ClassShift.Status.ACTIVE)
        | Q(status__in=(ClassShift.Status.CLOSING, ClassShift.Status.RECOVERY),
            board_teaching__room_session__room_id=session.room_id)
    ).select_related("weekly_routine").order_by("opens_at", "classroom__name", "pk")
    # Multiple classes can start at the same time on a shared room board.
    # Always present them in a stable order across polls and devices.
    result = []
    for shift in shifts:
        try:
            local_today = now.astimezone(ZoneInfo(shift.timezone_name)).date()
        except (KeyError, ValueError):
            continue
        # A native lesson remains owned by its teacher until Class Memory is
        # committed. A clock boundary alone must NEVER unmount the teaching
        # desk and discard local ink before they can press Finish & hand over.
        unfinished_turn = False
        if shift.status == ClassShift.Status.ACTIVE and (now >= shift.closes_at or shift.local_date != local_today):
            from .board_memory import board_lesson
            state = ShiftTeachingState.objects.filter(
                shift=shift, current_teacher__isnull=False,
            ).select_related("current_teacher").first()
            if state is not None:
                try:
                    board_lesson(
                        shift=shift, teacher=state.current_teacher, state=state,
                    )
                except PermissionDenied:
                    pass
                else:
                    unfinished_turn = True
        if shift.local_date != local_today and not unfinished_turn:
            continue
        record = {
            "id": str(shift.pk),
            "class_id": str(shift.classroom_id),
            "class_name": classes[shift.classroom_id].name,
            "class_subject": classes[shift.classroom_id].subject,
            "label": shift.label,
            "opens_at": shift.opens_at,
            "closes_at": shift.closes_at,
            "status": "expired" if shift.status in (ClassShift.Status.PLANNED, ClassShift.Status.ACTIVE)
            and now >= shift.closes_at and not unfinished_turn else shift.status,
            "revision": shift.revision,
            "auto_prepare": bool(
                shift.weekly_routine_id and shift.weekly_routine.enabled
                and shift.weekly_routine.auto_prepare
            ),
        }
        if record["auto_prepare"]:
            from .weekly_routines import first_teaching_start
            record["auto_ready_at"] = first_teaching_start(shift) - timedelta(minutes=10)
        if shift.status == ClassShift.Status.PLANNED and now < shift.closes_at:
            from .room_launch import paired_room_launch_ready
            record["coordinator_launch_ready"] = paired_room_launch_ready(
                shift=shift, room_session=session, now=now,
            )
            record["board_launch_required"] = True
            # Do not expose teacher PIN entry on unopened shifts: the
            # coordinator launch + assigned-teacher QR approval comes first.
            from .teaching_services import planned_room_day_summary
            record.update(planned_room_day_summary(
                shift, room_session=session, now=now,
            ))
        elif shift.status == ClassShift.Status.ACTIVE and (now < shift.closes_at or unfinished_turn):
            from .teaching_services import shift_teaching_summary
            record.update(shift_teaching_summary(
                shift, room_session=session, now=now,
            ))
        result.append(record)
    return result
