"""Recurring timetable rules: coordinator-owned configuration, dated lesson records.

Never creates a user session or authenticates a board. Scheduled occurrences are
created idempotently on the institution-local day by the paired board's existing
lobby poll or the coordinator's Today view. No scheduler/cron is required.
"""
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone

from classrooms.access import classroom_accepts_changes
from classrooms.models import Classroom

from .models import (
    ClassShift, RoomDevice, TeachingPeriod, WeeklyRoutine, WeeklyRoutineSkip,
)
from .services import audit, eligible_teacher, require_coordinator


LOCAL_ZONE = ZoneInfo("Asia/Kathmandu")
AUTO_EARLY = timedelta(minutes=5)


def _day(value):
    if type(value) is date:
        return value
    if not isinstance(value, str):
        raise ValidationError("Provide a valid timetable date.")
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise ValidationError("Provide a valid timetable date.")


def _time(value):
    if type(value) is time and value.tzinfo is None:
        return value
    if not isinstance(value, str):
        raise ValidationError("Provide a valid time.")
    try:
        parsed = time.fromisoformat(value)
    except ValueError:
        raise ValidationError("Provide a valid time.")
    if parsed.tzinfo is not None:
        raise ValidationError("Use local clock time without an offset.")
    return parsed


def _weekdays(value):
    if not isinstance(value, list) or not value or any(
        type(day) is not int or day < 0 or day > 6 for day in value
    ) or len(set(value)) != len(value):
        raise ValidationError("Select one or more weekdays (Monday=0 through Sunday=6).")
    return sorted(value)


def _on_date(rule, local_day):
    return (
        rule.enabled
        and local_day >= rule.effective_from
        and (rule.effective_until is None or local_day <= rule.effective_until)
        and local_day.weekday() in rule.weekdays
    )


def _times(rule, local_day):
    return (
        datetime.combine(local_day, rule.start_time, LOCAL_ZONE),
        datetime.combine(local_day, rule.end_time, LOCAL_ZONE),
    )


def _serialized(rule):
    return {
        "id": str(rule.pk),
        "class_id": str(rule.classroom_id),
        "class_name": rule.classroom.name,
        "room_id": str(rule.room_id),
        "room_name": rule.room.name,
        "teacher_id": str(rule.teacher_id) if rule.teacher_id else None,
        "teacher_name": (
            (rule.teacher.display_name or rule.teacher.username)
            if rule.teacher_id else None
        ),
        "subject": rule.subject,
        "label": rule.label,
        "weekdays": rule.weekdays,
        "start_time": rule.start_time.strftime("%H:%M"),
        "end_time": rule.end_time.strftime("%H:%M"),
        "effective_from": rule.effective_from.isoformat(),
        "effective_until": rule.effective_until.isoformat() if rule.effective_until else None,
        "auto_prepare": rule.auto_prepare,
        "enabled": rule.enabled,
        "revision": rule.revision,
    }


def list_weekly_routines(institution):
    return [
        _serialized(rule) for rule in WeeklyRoutine.objects.filter(
            classroom__organization=institution,
        ).select_related("classroom", "room", "teacher").order_by(
            "room__name", "start_time", "classroom__name",
        )
    ]


def _conflicts(candidate, *, exclude_id=None):
    """Reject overlapping room, class, or teacher weekly slots.

    Apply only when the date ranges actually intersect. Historical/disabled
    rules do not block a replacement timetable.
    """
    query = WeeklyRoutine.objects.filter(
        enabled=True,
        classroom__organization=candidate["classroom"].organization,
    ).filter(
        Q(room=candidate["room"]) |
        Q(classroom=candidate["classroom"]) |
        (Q(teacher=candidate["teacher"]) if candidate["teacher"] else Q(pk__isnull=True))
    )
    if exclude_id:
        query = query.exclude(pk=exclude_id)
    for other in query:
        if not set(other.weekdays).intersection(candidate["weekdays"]):
            continue
        if (other.effective_until is not None and
                other.effective_until < candidate["effective_from"]):
            continue
        if (candidate["effective_until"] is not None and
                candidate["effective_until"] < other.effective_from):
            continue
        if (other.classroom_id == candidate["classroom"].pk
                and other.label == candidate["label"]):
            raise ValidationError("Use a different name for another slot on this day.")
        if (other.start_time >= candidate["end_time"]
                or other.end_time <= candidate["start_time"]):
            continue
        raise ValidationError(
            "This time overlaps another routine for the room, class, or teacher."
        )


def _validate_rule(*, institution, values, existing_start=None):
    classroom = Classroom.objects.select_related("organization").filter(
        pk=values.get("class_id"), organization=institution,
    ).first()
    if not classroom or not classroom_accepts_changes(classroom):
        raise ValidationError("Choose an active class in this institution.")
    room = RoomDevice.objects.filter(
        pk=values.get("room_id"), institution=institution, enabled=True,
    ).first()
    if not room or not room.classrooms.filter(pk=classroom.pk).exists():
        raise ValidationError("Assign this class to an active room first.")
    teacher = None
    if values.get("teacher_id"):
        from authenticate.models import User
        teacher = User.objects.filter(pk=values["teacher_id"]).first()
        if not teacher or not eligible_teacher(teacher, classroom):
            raise ValidationError("Choose an eligible teacher assigned to this class.")
    label = str(values.get("label") or "").strip()
    if not label or len(label) > 80:
        raise ValidationError("Enter a shift or lesson name (1–80 characters).")
    subject = str(values.get("subject") or "").strip()
    if len(subject) > 180:
        raise ValidationError("Subject must be 180 characters or fewer.")
    starts = _time(values.get("start_time"))
    ends = _time(values.get("end_time"))
    if starts >= ends:
        raise ValidationError("End time must follow start time on the same day.")
    begins = _day(values.get("effective_from"))
    until = _day(values["effective_until"]) if values.get("effective_until") else None
    if until is not None and until < begins:
        raise ValidationError("End date must be on or after the first date.")
    if (begins < timezone.now().astimezone(LOCAL_ZONE).date()
            and begins != existing_start):
        raise ValidationError("A new timetable must start today or later.")
    for flag in ("auto_prepare", "enabled"):
        if flag in values and type(values[flag]) is not bool:
            raise ValidationError("Timetable switches must be true or false.")
    return {
        "classroom": classroom, "room": room, "teacher": teacher,
        "label": label, "subject": subject,
        "weekdays": _weekdays(values.get("weekdays")),
        "start_time": starts, "end_time": ends,
        "effective_from": begins, "effective_until": until,
        "auto_prepare": values.get("auto_prepare", True),
        "enabled": values.get("enabled", True),
    }


@transaction.atomic
def create_weekly_routine(*, coordinator, institution, values):
    require_coordinator(coordinator, institution)
    # Serializes competing creations in one institution on PostgreSQL.
    from operations.models import Institution
    Institution.objects.select_for_update().get(pk=institution.pk)
    data = _validate_rule(institution=institution, values=values)
    _conflicts(data)
    rule = WeeklyRoutine.objects.create(**data, created_by=coordinator)
    audit(institution=institution, classroom=rule.classroom, actor=coordinator,
          action="weekly_routine_created", target_id=rule.pk)
    return _serialized(rule)


@transaction.atomic
def update_weekly_routine(*, coordinator, institution, rule, values, expected_revision):
    require_coordinator(coordinator, institution)
    from operations.models import Institution
    Institution.objects.select_for_update().get(pk=institution.pk)
    rule = WeeklyRoutine.objects.select_for_update().select_related(
        "classroom", "room", "teacher",
    ).get(pk=rule.pk, classroom__organization=institution)
    if type(expected_revision) is not int or rule.revision != expected_revision:
        raise ValidationError("Timetable changed elsewhere. Refresh and retry.")
    today = timezone.now().astimezone(LOCAL_ZONE).date()
    if ClassShift.objects.filter(
        weekly_routine=rule, local_date=today,
    ).exists():
        raise ValidationError(
            "Today's shift already exists. Change tomorrow's timetable instead."
        )
    data = _validate_rule(
        institution=institution, values=values, existing_start=rule.effective_from,
    )
    _conflicts(data, exclude_id=rule.pk)
    for key, value in data.items():
        setattr(rule, key, value)
    rule.revision += 1
    rule.save()
    audit(institution=institution, classroom=rule.classroom, actor=coordinator,
          action="weekly_routine_updated", target_id=rule.pk)
    return _serialized(rule)


@transaction.atomic
def skip_weekly_date(*, coordinator, institution, rule, on_date, reason="No class"):
    require_coordinator(coordinator, institution)
    from operations.models import Institution
    Institution.objects.select_for_update().get(pk=institution.pk)
    rule = WeeklyRoutine.objects.select_for_update().get(
        pk=rule.pk, classroom__organization=institution,
    )
    local_day = _day(on_date)
    if local_day < timezone.now().astimezone(LOCAL_ZONE).date() or not _on_date(rule, local_day):
        raise ValidationError("Choose an upcoming scheduled date for this routine.")
    shift = ClassShift.objects.select_for_update().filter(
        weekly_routine=rule, local_date=local_day,
    ).first()
    if shift is not None:
        if shift.status != ClassShift.Status.PLANNED or timezone.now() >= shift.opens_at:
            raise ValidationError("Started or historical lessons cannot be skipped.")
        shift.status = ClassShift.Status.CANCELLED
        shift.revision += 1
        shift.save(update_fields=["status", "revision"])
    value = str(reason or "").strip()[:180] or "No class"
    item, created = WeeklyRoutineSkip.objects.get_or_create(
        routine=rule, local_date=local_day,
        defaults={"reason": value, "created_by": coordinator},
    )
    if created:
        audit(institution=institution, classroom=rule.classroom, actor=coordinator,
              action="weekly_routine_date_skipped", target_id=item.pk)
    return {"local_date": local_day.isoformat(), "skipped": True}


def ensure_weekly_day(*, institution=None, room=None, classroom=None, now=None):
    """Idempotently materialize today's occurrences, never retroactive history.

    Fail closed on conflicts, invalid teachers, removed room assignments or
    cancelled occurrences. Runs only on same-day lobby/Today requests.
    """
    now = now or timezone.now()
    local_day = now.astimezone(LOCAL_ZONE).date()
    query = WeeklyRoutine.objects.filter(
        enabled=True, effective_from__lte=local_day,
    ).filter(Q(effective_until__isnull=True) | Q(effective_until__gte=local_day))
    if institution is not None:
        query = query.filter(classroom__organization=institution)
    if room is not None:
        query = query.filter(room=room)
    if classroom is not None:
        query = query.filter(classroom=classroom)
    created = 0
    for rule in query.select_related("classroom__organization", "room", "teacher"):
        if not _on_date(rule, local_day):
            continue
        if WeeklyRoutineSkip.objects.filter(routine=rule, local_date=local_day).exists():
            continue
        try:
            with transaction.atomic():
                klass = Classroom.objects.select_for_update().get(pk=rule.classroom_id)
                if ClassShift.objects.filter(weekly_routine=rule, local_date=local_day).exists():
                    continue
                if not classroom_accepts_changes(klass):
                    continue
                if not rule.room.enabled or rule.room.institution_id != klass.organization_id:
                    continue
                if not rule.room.classrooms.filter(pk=klass.pk).exists():
                    continue
                if rule.teacher_id and not eligible_teacher(rule.teacher, klass):
                    continue
                start, end = _times(rule, local_day)
                # A name or time conflict is an exception for the coordinator.
                # Never replace a one-off cancellation or an active lesson.
                if ClassShift.objects.filter(classroom=klass, local_date=local_day, label=rule.label).exists():
                    continue
                if ClassShift.objects.filter(
                    classroom=klass, local_date=local_day,
                ).exclude(status=ClassShift.Status.CANCELLED).filter(
                    opens_at__lt=end, closes_at__gt=start,
                ).exists():
                    continue
                if ClassShift.objects.filter(
                    classroom__room_devices=rule.room,
                    local_date=local_day,
                    status__in=[
                        ClassShift.Status.PLANNED, ClassShift.Status.ACTIVE,
                        ClassShift.Status.CLOSING, ClassShift.Status.RECOVERY,
                    ],
                    opens_at__lt=end, closes_at__gt=start,
                ).exists():
                    continue
                shift = ClassShift.objects.create(
                    classroom=klass, weekly_routine=rule, label=rule.label,
                    local_date=local_day, timezone_name="Asia/Kathmandu",
                    opens_at=start, closes_at=end,
                )
                if rule.teacher_id:
                    TeachingPeriod.objects.create(
                        shift=shift, teacher=rule.teacher, position=1,
                        subject=rule.subject or klass.subject or rule.label,
                        scheduled_start_at=start, scheduled_end_at=end,
                        effective_start_at=start, effective_end_at=end,
                    )
                created += 1
        except IntegrityError:
            # Another board poll may have created this same dated occurrence
            # while this transaction was waiting for its class lock. A
            # different integrity failure must still surface as a real error.
            if ClassShift.objects.filter(
                weekly_routine=rule, local_date=local_day,
            ).exists():
                continue
            raise
    return created



def missing_weekly_occurrences(*, institution, now=None):
    """Coordinator-only explanation of routine slots not generated today.

    The room board never receives these diagnostics. A skipped holiday is
    intentional and is omitted; conflicts, missing teachers and removed room
    allocations need an explicit human correction instead of disappearing.
    """
    now = now or timezone.now()
    local_day = now.astimezone(LOCAL_ZONE).date()
    rules = WeeklyRoutine.objects.filter(
        enabled=True, classroom__organization=institution,
        effective_from__lte=local_day,
    ).filter(
        Q(effective_until__isnull=True) | Q(effective_until__gte=local_day),
    ).select_related("classroom", "room", "teacher")
    missing = []
    for rule in rules:
        if not _on_date(rule, local_day):
            continue
        if WeeklyRoutineSkip.objects.filter(routine=rule, local_date=local_day).exists():
            continue
        if ClassShift.objects.filter(weekly_routine=rule, local_date=local_day).exists():
            continue
        if not classroom_accepts_changes(rule.classroom):
            reason = "This class is inactive or unavailable."
        elif not rule.room.enabled or not rule.room.classrooms.filter(
            pk=rule.classroom_id,
        ).exists():
            reason = "Assign the class to an active room."
        elif rule.teacher_id and not eligible_teacher(rule.teacher, rule.classroom):
            reason = "The scheduled teacher is no longer eligible for this class."
        else:
            reason = "Timetable conflict. Review the room, class, and one-off shifts."
        opens_at, closes_at = _times(rule, local_day)
        missing.append({
            "routine_id": str(rule.pk),
            "class_id": str(rule.classroom_id),
            "class_name": rule.classroom.name,
            "room_id": str(rule.room_id),
            "room_name": rule.room.name,
            "label": rule.label,
            "opens_at": opens_at,
            "closes_at": closes_at,
            "auto_prepare": rule.auto_prepare,
            "reason": reason,
        })
    return missing


def routine_auto_ready(*, shift, room_session, now):
    """Automatic launch intent, not teacher authentication or QR approval."""
    if not shift.weekly_routine_id or not room_session:
        return False
    rule = shift.weekly_routine
    if not rule.auto_prepare or not _on_date(rule, shift.local_date):
        return False
    if rule.room_id != room_session.room_id or not room_session.room.enabled:
        return False
    if WeeklyRoutineSkip.objects.filter(routine=rule, local_date=shift.local_date).exists():
        return False
    if not classroom_accepts_changes(shift.classroom):
        return False
    if rule.teacher_id and not eligible_teacher(rule.teacher, shift.classroom):
        return False
    # Teachers can lose institutional entitlement after a coordinator saved
    # the routine. Never expose an opening QR with no authorized class teacher,
    # including an all-day/unnamed-teacher rule.
    from .teaching_services import roster_for_shift
    if not roster_for_shift(shift):
        return False
    if now.astimezone(LOCAL_ZONE).date() != shift.local_date:
        return False
    if not (shift.opens_at - AUTO_EARLY <= now < shift.closes_at):
        return False
    expected_start, expected_end = _times(rule, shift.local_date)
    if shift.opens_at != expected_start or shift.closes_at != expected_end:
        return False
    # No automatic choice between two classes requiring the same physical room.
    collision = ClassShift.objects.filter(
        classroom__room_devices=room_session.room,
        local_date=shift.local_date,
        status__in=[
            ClassShift.Status.PLANNED, ClassShift.Status.ACTIVE,
            ClassShift.Status.CLOSING, ClassShift.Status.RECOVERY,
        ],
        opens_at__lt=shift.closes_at,
        closes_at__gt=shift.opens_at,
    ).exclude(pk=shift.pk)
    return not collision.exists()
