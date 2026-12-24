"""Daily coordinator launch plans and first-teacher room approval.

A launch prepares a specific scheduled class on an already-paired room; it
never authenticates the teacher or starts a native TeachingSession.
The FIRST class on each room/day requires a personally signed-in assigned
teacher to approve its session-bound QR (or manual code). Only after that
approval may subsequent, separately launched shifts on that SAME room session
open through their own class-assigned teacher's daily PIN.

Both approval and launch intents live in the shared cache, expire on the
Nepal-local day/shift deadline, and do not survive board re-pairing or an
environment without persistent shared cache. No schema migration is needed.
"""
from datetime import datetime, timedelta, time
from zoneinfo import ZoneInfo

from django.core.cache import cache
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.utils import timezone

from classrooms.models import Classroom
from operations.models import Institution

from classrooms.access import classroom_accepts_changes


from .models import ClassShift, RoomDevice, RoomDeviceSession
from .room_services import valid_room_session
from .services import audit, require_coordinator

DAY_ZONE = ZoneInfo("Asia/Kathmandu")
LAUNCH_MAX_SECONDS = 24 * 60 * 60


def _key(shift_id, board_session_id):
    return f"kakshya:room-shift-launch:{shift_id}:{board_session_id}"


def _room_day_key(session_id, day):
    return f"kakshya:room-day-approved:{session_id}:{day.isoformat()}"


def room_day_approved(*, room_session, day, now=None):
    now = now or timezone.now()
    if not room_session or not valid_room_session(room_session, now=now):
        return False
    return bool(
        now.astimezone(DAY_ZONE).date() == day
        and cache.get(_room_day_key(room_session.pk, day)) is True
    )


def approve_room_day(*, room_session, day, now=None):
    """Record the first real personally authenticated QR approval for this board.

    Session-scoped, Nepal-day-scoped and short-lived; re-pairing changes session
    ID and does not inherit authorization. Never called from a PIN-only claim.
    """
    now = now or timezone.now()
    if not room_session or not valid_room_session(room_session, now=now):
        return
    if now.astimezone(DAY_ZONE).date() != day:
        return
    midnight = datetime.combine(day + timedelta(days=1), time.min, DAY_ZONE)
    ttl = max(1, int((midnight - now).total_seconds()))
    cache.set(_room_day_key(room_session.pk, day), True, timeout=ttl)


def paired_room_launch_ready(*, shift, room_session, now=None):
    now = now or timezone.now()
    if not room_session or not valid_room_session(room_session, now=now):
        return False
    if shift.status != ClassShift.Status.PLANNED or now >= shift.closes_at:
        return False
    if not (shift.classroom.organization_id == room_session.room.institution_id
            and room_session.room.classrooms.filter(pk=shift.classroom_id).exists()):
        return False
    # Weekly occurrences belong to the physical room selected in their rule.
    # Reject even an old cached manual intent for a different board.
    if shift.weekly_routine_id and shift.weekly_routine.room_id != room_session.room_id:
        return False
    if cache.get(_key(shift.pk, room_session.pk)) == shift.revision:
        return True
    # An institution coordinator explicitly opted into automatic preparation
    # in the recurring rule. This is NOT a teacher login or QR approval.
    from .weekly_routines import routine_auto_ready
    return routine_auto_ready(shift=shift, room_session=room_session, now=now)


@transaction.atomic
def launch_room_shift(*, coordinator, shift, room, now=None, expected=None):
    """Authorize a specific scheduled class on a specific paired room board."""
    require_coordinator(coordinator, room.institution)
    requested_revision = shift.revision
    classroom = Classroom.objects.select_for_update().get(pk=shift.classroom_id)
    shift = ClassShift.objects.select_for_update().get(pk=shift.pk, classroom=classroom)
    room = RoomDevice.objects.select_for_update().get(pk=room.pk)
    institution = Institution.objects.select_for_update().get(pk=room.institution_id)
    room.institution = institution
    require_coordinator(coordinator, institution)
    now = now or timezone.now()
    if shift.revision != requested_revision:
        raise ValidationError("This shift changed. Refresh today's plan before launching.")
    if expected is not None:
        if (expected["expected_date"] != now.astimezone(DAY_ZONE).date().isoformat()
                or expected["expected_revision"] != shift.revision
                or expected["expected_generation"] != room.generation):
            raise ValidationError("Today's opening or board pairing changed. Refresh status before preparing.")
        if shift.weekly_routine_id and shift.weekly_routine.enabled and shift.weekly_routine.auto_prepare:
            raise ValidationError("This opening is automatic. Refresh today's status.")
    if not room.enabled or shift.classroom.organization_id != room.institution_id:
        raise PermissionDenied("This room belongs to a different institution.")
    if not room.classrooms.filter(pk=shift.classroom_id).exists():
        raise ValidationError(
            "This class is not assigned to this room. Edit the room's allowed classes first."
        )
    if shift.weekly_routine_id and shift.weekly_routine.room_id != room.pk:
        raise ValidationError("This weekly lesson belongs to its scheduled room. Review the timetable before launching.")
    if not classroom_accepts_changes(shift.classroom):
        raise PermissionDenied("This class is unavailable.")
    if shift.status != ClassShift.Status.PLANNED:
        raise ValidationError("Only a scheduled, unopened shift can be launched.")
    # A coordinator may prepare all today's lessons in the morning. Only
    # the first QR approval is restricted to its own 15-minute early window,
    # and teaching starts only within the shift's actual scheduled hours.
    if (now.astimezone(DAY_ZONE).date() != shift.local_date
            or now >= shift.closes_at):
        raise ValidationError("Only today's unfinished scheduled shifts can be launched.")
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

    if expected is not None:
        from .teaching_services import roster_for_shift
        if not roster_for_shift(shift):
            raise ValidationError("No eligible assigned teacher. Refresh today's status.")
        if paired_room_launch_ready(shift=shift, room_session=session, now=now):
            raise ValidationError("This opening is already prepared. Refresh today's status.")

    seconds_left = max(1, int((shift.closes_at - now).total_seconds()))
    ttl = min(LAUNCH_MAX_SECONDS, seconds_left)
    audit(
        institution=room.institution, classroom=shift.classroom,
        actor=coordinator, action="room_shift_launch_requested",
        target_id=shift.pk,
    )
    # Preserve synchronous cache receipt semantics for existing clients;
    # the cache entry remains scoped to this exact locked shift revision
    # and paired session, not an independent grant to teach.
    cache.set(_key(shift.pk, session.pk), shift.revision, timeout=ttl)
    return {"shift_id": str(shift.pk), "room_id": str(room.pk),
            "room_name": room.name, "launch_ready": True,
            "local_date": shift.local_date.isoformat(), "revision": shift.revision,
            "room_generation": room.generation,
            "expires_at": now + timedelta(seconds=ttl)}


@transaction.atomic
def prepare_immediate_class(*, coordinator, institution, classroom, room,
                            teacher_id, subject, duration, expected_date, now=None):
    """A room-bound, single-date lesson using the normal teacher/QR/PIN gates."""
    from .weekly_routines import create_weekly_routine, ensure_weekly_day, _room_occupying_shifts
    require_coordinator(coordinator, institution)
    classroom = Classroom.objects.select_for_update().get(pk=classroom.pk, organization=institution)
    room = RoomDevice.objects.select_for_update().get(pk=room.pk, institution=institution)
    institution = Institution.objects.select_for_update().get(pk=institution.pk)
    require_coordinator(coordinator, institution)
    now = now or timezone.now()
    local = now.astimezone(DAY_ZONE)
    day = local.date()
    if expected_date != day.isoformat():
        raise ValidationError("The date changed. Refresh today's classes.")
    if type(duration) is not int or not 15 <= duration <= 120:
        raise ValidationError("Choose a duration between 15 and 120 minutes.")
    if not isinstance(subject, str) or not subject.strip() or len(subject.strip()) > 80:
        raise ValidationError("Enter a lesson name (1–80 characters).")
    if not teacher_id:
        raise ValidationError("Choose an assigned teacher.")
    if not room.enabled or not room.classrooms.filter(pk=classroom.pk).exists():
        raise ValidationError("Assign this class to the room first.")
    session = RoomDeviceSession.objects.filter(
        room=room, device_generation=room.generation, revoked_at__isnull=True,
        expires_at__gt=now,
    ).order_by("-created_at").first()
    if not session or not valid_room_session(session, now=now):
        raise ValidationError("Connect this board first.")
    from django.db.models import Q
    from .models import ShiftTeachingState
    # An over-running lesson must never be replaced by an immediate opening.
    if ShiftTeachingState.objects.filter(
        Q(room_session__room=room) | Q(shift__classroom=classroom),
        current_teacher__isnull=False,
    ).exists():
        raise ValidationError("A teacher is still using this board or class. End that lesson first.")
    start = local.replace(second=0, microsecond=0)
    end = start + timedelta(minutes=duration)
    if end.date() != day:
        raise ValidationError("Choose a duration that ends before midnight.")
    occupying = _room_occupying_shifts(room).filter(
        opens_at__lt=end, closes_at__gt=start,
    ).exclude(status__in=[ClassShift.Status.CANCELLED, ClassShift.Status.CLOSED])
    if occupying.exists() or ClassShift.objects.filter(
        classroom=classroom, opens_at__lt=end, closes_at__gt=start,
    ).exclude(status=ClassShift.Status.CANCELLED).exists():
        raise ValidationError("A lesson already occupies this time. Use today's existing opening or choose a shorter duration.")
    rule = create_weekly_routine(
        coordinator=coordinator, institution=institution,
        values={
            "class_id": str(classroom.pk), "room_id": str(room.pk),
            "teacher_id": teacher_id, "subject": subject.strip(),
            "label": subject.strip()[:72] + " · " + start.strftime("%H:%M"),
            "weekdays": [day.weekday()], "start_time": start.time(), "end_time": end.time(),
            "effective_from": day.isoformat(), "effective_until": day.isoformat(),
            "auto_prepare": True, "enabled": True,
        },
    )
    # Only the new rule is materialized here; do not acquire other classroom locks.
    ensure_weekly_day(classroom=classroom, room=room, now=now, routine_id=rule["id"])
    shift = ClassShift.objects.filter(weekly_routine_id=rule["id"], local_date=day).first()
    if shift is None or not paired_room_launch_ready(shift=shift, room_session=session, now=now):
        raise ValidationError("Could not prepare this opening. Check the existing timetable and board.")
    return {"shift_id": str(shift.pk), "room_id": str(room.pk), "room_name": room.name,
            "class_id": str(classroom.pk), "local_date": day.isoformat(), "launch_ready": True,
            "requires_approval": not room_day_approved(room_session=session, day=day, now=now)}



def finish_room_launch(*, shift, room_session):
    if room_session:
        cache.delete(_key(shift.pk, room_session.pk))


def day_launch_preview(*, coordinator, institution, now=None):
    """Prepare an institution-wide launch plan without modifying shift states.

    Only planned, unfinished shifts on the Nepal-local day are candidates.
    Ambiguous room assignments or unpaired rooms must be fixed explicitly;
    silently choosing a room could expose a class on the wrong smartboard.
    """
    from classrooms.access import classroom_accepts_changes
    from .models import RoomDevice
    from .teaching_services import roster_for_shift
    from .services import eligible_teacher

    now = now or timezone.now()
    require_coordinator(coordinator, institution)
    from .weekly_routines import ensure_weekly_day
    ensure_weekly_day(institution=institution, now=now)
    day = now.astimezone(DAY_ZONE).date()
    rooms = list(RoomDevice.objects.filter(
        institution=institution, enabled=True,
    ).prefetch_related("classrooms"))
    sessions = {
        session.room_id: session
        for session in RoomDeviceSession.objects.filter(
            room__institution=institution, room__enabled=True,
            revoked_at__isnull=True, expires_at__gt=now,
        ).select_related("room").order_by("created_at")
        if valid_room_session(session, now=now)
    }
    shifts = ClassShift.objects.filter(
        classroom__organization=institution,
        local_date=day, status=ClassShift.Status.PLANNED,
        closes_at__gt=now,
    ).select_related("classroom", "weekly_routine").order_by("opens_at", "classroom__name", "pk")
    ready, skipped = [], []
    for shift in shifts:
        name = shift.classroom.name
        automatic = bool(shift.weekly_routine_id and shift.weekly_routine.enabled
                         and shift.weekly_routine.auto_prepare)
        if automatic:
            from .weekly_routines import first_teaching_start
            auto_ready_at = first_teaching_start(shift) - timedelta(minutes=10)
        else:
            auto_ready_at = None
        entry = {
            "shift_id": str(shift.pk),
            "routine_id": str(shift.weekly_routine_id) if shift.weekly_routine_id else None,
            "class_id": str(shift.classroom_id),
            "class_name": name,
            "label": shift.label,
            "opens_at": shift.opens_at,
            "closes_at": shift.closes_at,
            "auto_prepare": automatic,
            "auto_ready_at": auto_ready_at,
        }
        assigned = [room for room in rooms
                    if any(klass.pk == shift.classroom_id for klass in room.classrooms.all())
                    and (not shift.weekly_routine_id
                         or room.pk == shift.weekly_routine.room_id)]
        paired = [room for room in assigned if room.pk in sessions]
        reason = None
        repair_section = "schedule"
        if not classroom_accepts_changes(shift.classroom):
            reason = "Class is unavailable."
        elif (automatic and shift.weekly_routine.period_templates.exists()
              and any(
                  not eligible_teacher(period.teacher, shift.classroom)
                  for period in shift.periods.select_related("teacher")
              )):
            reason = "One or more scheduled period teachers lost class access."
            repair_section = "teachers"
        elif not roster_for_shift(shift):
            reason = "No eligible assigned teacher for this class."
            repair_section = "teachers"
        elif not assigned:
            reason = "Assign the class to a room."
            repair_section = "rooms"
        elif not paired:
            reason = "Pair the assigned room board."
            repair_section = "rooms"
        elif len(assigned) != 1 or len(paired) != 1:
            reason = "Class belongs to multiple rooms. Select its room individually."
        if reason:
            skipped.append({**entry, "reason": reason, "repair_section": repair_section})
            continue
        room = paired[0]
        entry.update({"room_id": str(room.pk), "room_name": room.name,
                      "revision": shift.revision, "room_generation": room.generation})
        entry["already_launched"] = paired_room_launch_ready(
            shift=shift, room_session=sessions[room.pk], now=now,
        )
        ready.append(entry)
    # A room/teacher conflict may prevent a recurring occurrence from being
    # materialized at all. Surface it to coordinators rather than reporting an
    # empty day, which would hide a missing scheduled lesson.
    from .weekly_routines import missing_weekly_occurrences
    skipped.extend(missing_weekly_occurrences(institution=institution, now=now))
    return {"local_date": day.isoformat(), "ready": ready, "skipped": skipped}


def launch_institution_day(*, coordinator, institution, now=None, expected_date=None):
    """Coordinator issues intents for all unambiguous paired shifts in one action.

    Does not activate shifts, mint a teacher PIN, create a TeachingSession,
    or mark any room-day as QR-approved. Each shift still requires normal
    timing/teacher checks when teaching actually begins.
    """
    now = now or timezone.now()
    plan = day_launch_preview(coordinator=coordinator, institution=institution, now=now)
    launched, skipped, automatic = [], list(plan["skipped"]), []
    from .models import RoomDevice
    for item in plan["ready"]:
        if expected_date is not None and expected_date != timezone.now().astimezone(DAY_ZONE).date().isoformat():
            skipped.append({**item, "reason": "School date changed. Refresh today's plan."})
            continue
        if item.get("auto_prepare"):
            automatic.append(item)
            continue
        if item["already_launched"]:
            continue
        shift = ClassShift.objects.select_related("classroom__organization").get(
            pk=item["shift_id"],
        )
        room = RoomDevice.objects.get(pk=item["room_id"])
        try:
            launch_room_shift(
                coordinator=coordinator, room=room, shift=shift, now=now,
            )
        except (ValidationError, PermissionDenied) as exc:
            skipped.append({
                **item, "reason": str(exc),
            })
        else:
            launched.append(item)
    return {
        "local_date": plan["local_date"], "launched": launched,
        "already_launched": [item for item in plan["ready"] if
                             item["already_launched"] and not item.get("auto_prepare")],
        "automatic": automatic,
        "skipped": skipped,
    }
