"""Recurring timetable rules: coordinator-owned configuration, dated lesson records.

Never creates a user session or authenticates a board. Scheduled occurrences are
created idempotently on the institution-local day by the paired board's existing
lobby poll or the coordinator's Today view. No scheduler/cron is required.
"""
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import IntegrityError, OperationalError, transaction
from django.db.models import Exists, OuterRef, Q
from django.utils import timezone

from authenticate.presentation import teacher_label
from classrooms.access import classroom_accepts_changes
from classrooms.models import Classroom

from .models import (
    ClassShift, RoomDevice, TeachingPeriod, WeeklyRoutine, WeeklyRoutinePeriod,
    WeeklyRoutineSkip, WeeklyRoutineDayOverride, ShiftActivationChallenge,
)
from .services import audit, eligible_teacher, require_coordinator


LOCAL_ZONE = ZoneInfo("Asia/Kathmandu")
AUTO_EARLY = timedelta(minutes=10)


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


def _date_overrides_enabled():
    return getattr(settings, "KAKSHYA_WEEKLY_DAY_OVERRIDES_ENABLED", False)


def _day_override(rule, local_day):
    if not _date_overrides_enabled():
        return None
    return rule.day_overrides.filter(local_date=local_day).first()


def _times(rule, local_day):
    special = _day_override(rule, local_day)
    return (
        datetime.combine(
            local_day, special.start_time if special else rule.start_time, LOCAL_ZONE,
        ),
        datetime.combine(
            local_day, special.end_time if special else rule.end_time, LOCAL_ZONE,
        ),
    )


def _override_summary(item):
    return {
        "local_date": item.local_date.isoformat(),
        "label": item.label,
        "start_time": item.start_time.strftime("%H:%M"),
        "end_time": item.end_time.strftime("%H:%M"),
        "periods": item.periods,
        "reason": item.reason,
        "revision": item.revision,
    }


def _serialize_period(item):
    return {
        "teacher_id": str(item.teacher_id),
        "teacher_name": teacher_label(item.teacher.display_name),
        "subject": item.subject,
        "weekdays": item.weekdays,
        "start_time": item.start_time.strftime("%H:%M"),
        "end_time": item.end_time.strftime("%H:%M"),
    }


def first_teaching_start(shift):
    """First actual teaching period, not an earlier administrative shift start."""
    first = shift.periods.order_by("scheduled_start_at", "position").first()
    return first.scheduled_start_at if first is not None else shift.opens_at


def _serialized(rule):
    return {
        "id": str(rule.pk),
        "class_id": str(rule.classroom_id),
        "class_name": rule.classroom.name,
        "room_id": str(rule.room_id),
        "room_name": rule.room.name,
        "teacher_id": str(rule.teacher_id) if rule.teacher_id else None,
        "teacher_name": (
            (teacher_label(rule.teacher.display_name))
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
        "periods": [_serialize_period(item) for item in rule.period_templates.all()],
        "date_overrides": (
            [_override_summary(item) for item in rule.day_overrides.all()]
            if _date_overrides_enabled() else []
        ),
        "date_changes_available": _date_overrides_enabled(),
        "skipped_dates": [
            {"local_date": item.local_date.isoformat(), "reason": item.reason}
            for item in rule.skipped_dates.all()
        ],
    }


def list_weekly_routines(institution):
    query = WeeklyRoutine.objects.filter(
        classroom__organization=institution,
    ).select_related("classroom", "room", "teacher").prefetch_related(
        "period_templates__teacher", "skipped_dates",
    )
    if _date_overrides_enabled():
        query = query.prefetch_related("day_overrides")
    return [
        _serialized(rule) for rule in query.order_by(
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


def _validate_periods(*, data, raw):
    """Validate repeating periods as one shift-level atomic schedule update."""
    if not isinstance(raw, list) or len(raw) > 80:
        raise ValidationError("Provide a list of up to 80 teaching periods.")
    if raw and data["teacher"] is not None:
        raise ValidationError(
            "Assign teachers to individual periods, not to the whole multi-period shift."
        )
    from authenticate.models import User
    prepared = []
    for index, entry in enumerate(raw):
        if not isinstance(entry, dict):
            raise ValidationError("Each teaching period must be an object.")
        weekdays = _weekdays(entry.get("weekdays", data["weekdays"]))
        if not set(weekdays).issubset(data["weekdays"]):
            raise ValidationError("Period days must be within the shift's repeating days.")
        start, end = _time(entry.get("start_time")), _time(entry.get("end_time"))
        if not (data["start_time"] <= start < end <= data["end_time"]):
            raise ValidationError("Teaching periods must fit entirely inside shift hours.")
        subject = str(entry.get("subject") or "").strip()
        if not subject or len(subject) > 180:
            raise ValidationError("Each teaching period needs a subject (up to 180 characters).")
        teacher = User.objects.filter(pk=entry.get("teacher_id")).first()
        if teacher is None or not eligible_teacher(teacher, data["classroom"]):
            raise ValidationError("Choose an eligible assigned teacher for every teaching period.")
        prepared.append({
            "teacher": teacher, "subject": subject, "weekdays": weekdays,
            "start_time": start, "end_time": end, "position": index + 1,
        })
    if prepared:
        for weekday in data["weekdays"]:
            entries = sorted(
                (item for item in prepared if weekday in item["weekdays"]),
                key=lambda item: (item["start_time"], item["end_time"]),
            )
            if not entries:
                raise ValidationError("Every enabled shift day needs a teaching period.")
            for previous, current in zip(entries, entries[1:]):
                if previous["end_time"] > current["start_time"]:
                    raise ValidationError("Teaching periods cannot overlap on the same day.")
            # One teacher may return later in the same shift: each dated
            # TeachingPeriod is a distinct PIN-authorized, saved board turn.
            # The same-slot replay guard lives in claim_shift_teacher.
    return prepared


def _period_teacher_conflicts(data, periods, *, exclude_id=None):
    """Prevent the same teacher being booked in another class at the same time."""
    from .section_shifts import guard_section_periods
    if data.get("enabled", True):
        windows = [(p["weekdays"], p["start_time"], p["end_time"], p["teacher"].pk) for p in periods]
        if "start_time" in data:
            windows.append((data["weekdays"], data["start_time"], data["end_time"], None))
        guard_section_periods(data["classroom"], data["effective_from"], data["effective_until"], windows)
    if not periods:
        return
    candidates = WeeklyRoutine.objects.filter(
        enabled=True, classroom__organization=data["classroom"].organization,
    ).filter(
        Q(teacher__in=[p["teacher"] for p in periods]) |
        Q(period_templates__teacher__in=[p["teacher"] for p in periods]),
    ).distinct().prefetch_related("period_templates")
    if exclude_id:
        candidates = candidates.exclude(pk=exclude_id)
    for other in candidates:
        if (other.effective_until is not None and
                other.effective_until < data["effective_from"]):
            continue
        if (data["effective_until"] is not None and
                data["effective_until"] < other.effective_from):
            continue
        prior = list(other.period_templates.all())
        existing = [
            (p.teacher_id, p.weekdays, p.start_time, p.end_time) for p in prior
        ] if prior else (
            [(other.teacher_id, other.weekdays, other.start_time, other.end_time)]
            if other.teacher_id else []
        )
        for new in periods:
            for teacher_id, weekdays, start, end in existing:
                if (teacher_id == new["teacher"].pk
                        and set(weekdays).intersection(new["weekdays"])
                        and new["start_time"] < end and start < new["end_time"]):
                    raise ValidationError(
                        "The assigned teacher already has another weekly period at this time."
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


def _lock_weekly_class(institution, class_id):
    # Weekly mutations must serialize with claims/materialization on the class
    # before taking the institution lock. Never wait on a class under it.
    classroom = Classroom.objects.select_for_update().filter(
        pk=class_id, organization=institution,
    ).first()
    if classroom is None:
        raise ValidationError("Choose a class in this institution.")
    return classroom


def _lock_weekly_room(institution, room_id):
    # New rules and successors reference a room FK. Room mutations acquire
    # room before institution; use the same order for the referenced room.
    room = RoomDevice.objects.select_for_update().filter(
        pk=room_id, institution=institution,
    ).first()
    if room is None:
        raise ValidationError("Choose a room in this institution.")
    return room


@transaction.atomic
def create_weekly_routine(*, coordinator, institution, values):
    require_coordinator(coordinator, institution)
    _lock_weekly_class(institution, values.get("class_id"))
    _lock_weekly_room(institution, values.get("room_id"))
    # Serialize competing creations in the same institution.
    from operations.models import Institution
    institution = Institution.objects.select_for_update().get(pk=institution.pk)
    require_coordinator(coordinator, institution)
    data = _validate_rule(institution=institution, values=values)
    periods = _validate_periods(data=data, raw=values.get("periods", []))
    _conflicts(data)
    _period_teacher_conflicts(
        data, periods or ([{
            "teacher": data["teacher"], "weekdays": data["weekdays"],
            "start_time": data["start_time"], "end_time": data["end_time"],
        }] if data["teacher"] else []),
    )
    rule = WeeklyRoutine.objects.create(**data, created_by=coordinator)
    WeeklyRoutinePeriod.objects.bulk_create([
        WeeklyRoutinePeriod(routine=rule, **item) for item in periods
    ])
    audit(institution=institution, classroom=rule.classroom, actor=coordinator,
          action="weekly_routine_created", target_id=rule.pk)
    return _serialized(rule)


@transaction.atomic
def update_weekly_routine(*, coordinator, institution, rule, values, expected_revision):
    require_coordinator(coordinator, institution)
    _lock_weekly_class(institution, rule.classroom_id)
    _lock_weekly_room(institution, values.get("room_id"))
    from operations.models import Institution
    institution = Institution.objects.select_for_update().get(pk=institution.pk)
    require_coordinator(coordinator, institution)
    rule = WeeklyRoutine.objects.select_for_update(of=("self",)).select_related(
        "classroom", "room", "teacher",
    ).get(pk=rule.pk, classroom__organization=institution)
    if type(expected_revision) is not int or rule.revision != expected_revision:
        raise ValidationError("Timetable changed elsewhere. Refresh and retry.")
    today = timezone.now().astimezone(LOCAL_ZONE).date()
    effective_from = _day(values.get("effective_from"))
    if effective_from < today or (rule.effective_from < today and effective_from == today):
        raise ValidationError("Choose tomorrow or a later date for recurring changes. Use Change this date for today.")
    if rule.effective_until is not None and rule.effective_until < effective_from:
        raise ValidationError("This timetable ends before the chosen date. Select a current or future block.")
    split = rule.effective_from <= today and effective_from > today
    if not split and ClassShift.objects.filter(weekly_routine=rule).exists():
        raise ValidationError("Recorded shifts must be preserved. Choose tomorrow or a later date.")
    # An existing occurrence or exception in the affected range cannot be
    # silently reassigned, dropped, or regenerated by a weekly edit.
    affected_from = effective_from if split else min(rule.effective_from, effective_from)
    if ClassShift.objects.filter(weekly_routine=rule, local_date__gte=affected_from).exists():
        raise ValidationError("The selected range contains recorded shifts. Choose a later start date.")
    if WeeklyRoutineSkip.objects.filter(routine=rule, local_date__gte=affected_from).exists():
        raise ValidationError("The selected range contains skipped dates. Review those dates or choose a later start.")
    if _date_overrides_enabled() and WeeklyRoutineDayOverride.objects.filter(
        routine=rule, local_date__gte=affected_from,
    ).exists():
        raise ValidationError("The selected range contains one-date changes. Review those dates or choose a later start.")
    data = _validate_rule(institution=institution, values=values)
    if data["classroom"].pk != rule.classroom_id:
        raise ValidationError("A timetable cannot be moved to another class. Create a separate timetable.")
    existing_periods = [
        _serialize_period(item) for item in rule.period_templates.select_related("teacher")
    ]
    periods = _validate_periods(
        data=data, raw=values.get("periods", existing_periods),
    )
    _conflicts(data, exclude_id=rule.pk)
    _period_teacher_conflicts(
        data, periods or ([{
            "teacher": data["teacher"], "weekdays": data["weekdays"],
            "start_time": data["start_time"], "end_time": data["end_time"],
        }] if data["teacher"] else []),
        exclude_id=rule.pk,
    )
    if split:
        # Preserve the old rule identity, room, teacher roster, templates,
        # auto-prepare settings and dated history. Only its end date changes.
        if effective_from <= timezone.now().astimezone(LOCAL_ZONE).date():
            raise ValidationError("The school date changed. Choose a new future start date.")
        rule.effective_until = effective_from - timedelta(days=1)
        rule.revision += 1
        rule.save(update_fields=["effective_until", "revision"])
        successor = WeeklyRoutine.objects.create(**data, created_by=coordinator)
        WeeklyRoutinePeriod.objects.bulk_create([
            WeeklyRoutinePeriod(routine=successor, **item) for item in periods
        ])
        audit(institution=institution, classroom=rule.classroom, actor=coordinator,
              action="weekly_routine_superseded", target_id=rule.pk)
        audit(institution=institution, classroom=successor.classroom, actor=coordinator,
              action="weekly_routine_created", target_id=successor.pk)
        return {**_serialized(successor), "supersedes_id": str(rule.pk),
                "previous_effective_until": rule.effective_until.isoformat(),
                "previous_revision": rule.revision}
    for key, value in data.items():
        setattr(rule, key, value)
    rule.revision += 1
    rule.save()
    # Dated TeachingPeriod records have no FK to templates: never rewrite history.
    rule.period_templates.all().delete()
    WeeklyRoutinePeriod.objects.bulk_create([
        WeeklyRoutinePeriod(routine=rule, **item) for item in periods
    ])
    audit(institution=institution, classroom=rule.classroom, actor=coordinator,
          action="weekly_routine_updated", target_id=rule.pk)
    return _serialized(rule)


def _periods_for_day(rule, local_day, override=None):
    """Normalized dated rows. Future templates never mutate dated history."""
    if override is not None:
        return [
            {
                "teacher_id": item["teacher_id"], "subject": item["subject"],
                "start_time": _time(item["start_time"]),
                "end_time": _time(item["end_time"]),
            }
            for item in override.periods
        ]
    templates = sorted(
        (p for p in rule.period_templates.all() if local_day.weekday() in p.weekdays),
        key=lambda p: (p.start_time, p.position),
    )
    if templates:
        return [
            {"teacher_id": p.teacher_id, "subject": p.subject,
             "start_time": p.start_time, "end_time": p.end_time}
            for p in templates
        ]
    if rule.teacher_id:
        return [{
            "teacher_id": rule.teacher_id,
            "subject": rule.subject or rule.classroom.subject or rule.label,
            "start_time": rule.start_time, "end_time": rule.end_time,
        }]
    return []


def _room_occupying_shifts(room):
    """Use scheduled room identity, not all rooms allowed for a class.

    One-off shifts have no persisted scheduled-room FK, so conservatively
    retain their existing class-room scope. Also retain actual occupied
    rooms for opened/unfinished shifts, including approved board transfers.
    """
    return ClassShift.objects.filter(
        Q(weekly_routine__room_id=room.pk)
        | Q(weekly_routine__isnull=True,
            classroom_id__in=room.classrooms.values("pk"))
        | Q(status__in=(ClassShift.Status.ACTIVE, ClassShift.Status.CLOSING,
                       ClassShift.Status.RECOVERY),
            board_teaching__room_session__room_id=room.pk)
    )


def _other_room_conflicts(rule, day, start, end, *, exclude_shift_id=None):
    """An override cannot silently displace another class in its room."""
    other_rules = WeeklyRoutine.objects.filter(
        classroom__organization=rule.classroom.organization,
        room=rule.room, enabled=True,
        effective_from__lte=day,
    ).filter(
        Q(effective_until__isnull=True) | Q(effective_until__gte=day),
    ).exclude(pk=rule.pk)
    for other in other_rules:
        if not _on_date(other, day) or WeeklyRoutineSkip.objects.filter(
            routine=other, local_date=day,
        ).exists():
            continue
        other_start, other_end = _times(other, day)
        if start < other_end and other_start < end:
            raise ValidationError("Another class is scheduled in this room at that time.")
    other_shifts = _room_occupying_shifts(rule.room).filter(
        local_date=day,
        opens_at__lt=end, closes_at__gt=start,
        status__in=[
            ClassShift.Status.PLANNED, ClassShift.Status.ACTIVE,
            ClassShift.Status.CLOSING, ClassShift.Status.RECOVERY,
        ],
    ).exclude(weekly_routine=rule)
    if exclude_shift_id is not None:
        other_shifts = other_shifts.exclude(pk=exclude_shift_id)
    if other_shifts.exists():
        raise ValidationError("An existing shift uses this room at that time.")


def _write_dated_periods(shift, local_day, periods):
    TeachingPeriod.objects.bulk_create([
        TeachingPeriod(
            shift=shift, teacher_id=item["teacher_id"], position=index,
            subject=item["subject"],
            scheduled_start_at=datetime.combine(local_day, item["start_time"], LOCAL_ZONE),
            scheduled_end_at=datetime.combine(local_day, item["end_time"], LOCAL_ZONE),
            effective_start_at=datetime.combine(local_day, item["start_time"], LOCAL_ZONE),
            effective_end_at=datetime.combine(local_day, item["end_time"], LOCAL_ZONE),
        )
        for index, item in enumerate(periods, start=1)
    ])


@transaction.atomic
def save_weekly_day_override(*, coordinator, institution, rule, values):
    """Create/update a date-only change; never alter historical teaching."""
    require_coordinator(coordinator, institution)
    if not _date_overrides_enabled():
        raise ValidationError("One-date changes are not enabled on this development server.")
    _lock_weekly_class(institution, rule.classroom_id)
    from operations.models import Institution
    institution = Institution.objects.select_for_update().get(pk=institution.pk)
    require_coordinator(coordinator, institution)
    rule = WeeklyRoutine.objects.select_for_update(of=("self",)).select_related(
        "classroom", "room", "teacher",
    ).get(pk=rule.pk, classroom__organization=institution)
    day = _day(values.get("local_date"))
    now = timezone.now()
    if day < now.astimezone(LOCAL_ZONE).date() or not _on_date(rule, day):
        raise ValidationError("Choose a future occurrence of this enabled weekly shift.")
    if WeeklyRoutineSkip.objects.filter(routine=rule, local_date=day).exists():
        raise ValidationError("This date is skipped. Remove the skip before changing it.")
    start, end = _time(values.get("start_time")), _time(values.get("end_time"))
    if start >= end:
        raise ValidationError("A one-day shift must end after it starts.")
    label = str(values.get("label") or rule.label).strip()
    if not label or len(label) > 80:
        raise ValidationError("Enter a one-day shift name (1–80 characters).")
    reason = str(values.get("reason") or "").strip()
    if len(reason) > 180:
        raise ValidationError("Keep the one-day change reason under 180 characters.")
    if not rule.room.enabled or not rule.room.classrooms.filter(pk=rule.classroom_id).exists():
        raise ValidationError("The scheduled room is not assigned to this class.")
    source = values.get("periods")
    if not isinstance(source, list) or not source:
        raise ValidationError("Enter at least one teaching period for this date.")
    entries = _validate_periods(data={
        "classroom": rule.classroom, "teacher": None,
        "weekdays": [day.weekday()], "start_time": start, "end_time": end,
    }, raw=[{**item, "weekdays": [day.weekday()]} if isinstance(item, dict)
            else item for item in source])
    # Reject teacher collisions with other weekly classes on that weekday.
    _period_teacher_conflicts({
        "classroom": rule.classroom,
        "effective_from": day, "effective_until": day,
    }, entries, exclude_id=rule.pk)
    starts = datetime.combine(day, start, LOCAL_ZONE)
    ends = datetime.combine(day, end, LOCAL_ZONE)
    if now >= starts:
        raise ValidationError("One-day changes must be saved before the new shift starts.")
    canonical = [
        {"teacher_id": str(item["teacher"].pk), "subject": item["subject"],
         "start_time": item["start_time"].strftime("%H:%M"),
         "end_time": item["end_time"].strftime("%H:%M")}
        for item in entries
    ]
    current = WeeklyRoutineDayOverride.objects.select_for_update().filter(
        routine=rule, local_date=day,
    ).first()
    if current and (type(values.get("revision")) is not int
                    or values["revision"] != current.revision):
        raise ValidationError("This one-day schedule changed elsewhere. Refresh it.")
    existing = ClassShift.objects.select_for_update().filter(
        weekly_routine=rule, local_date=day,
    ).first()
    if existing:
        if existing.status != ClassShift.Status.PLANNED or now >= existing.opens_at:
            raise ValidationError("An already-started or closed shift cannot be changed.")
        if existing.periods.exclude(
            status=TeachingPeriod.Status.SCHEDULED,
        ).exists() or existing.periods.filter(teaching_session__isnull=False).exists():
            raise ValidationError("This shift contains teaching history and cannot change.")
    collision = ClassShift.objects.filter(
        classroom=rule.classroom, local_date=day,
    ).exclude(status=ClassShift.Status.CANCELLED)
    if existing:
        collision = collision.exclude(pk=existing.pk)
    if collision.filter(opens_at__lt=ends, closes_at__gt=starts).exists():
        raise ValidationError("A one-day shift overlaps another scheduled class shift.")
    _other_room_conflicts(
        rule, day, starts, ends,
        exclude_shift_id=existing.pk if existing else None,
    )
    if ClassShift.objects.filter(
        classroom=rule.classroom, local_date=day, label=label,
    ).exclude(pk=existing.pk if existing else None).exists():
        raise ValidationError("Another shift on this date already uses that name.")
    if current is None:
        current = WeeklyRoutineDayOverride(
            routine=rule, local_date=day, created_by=coordinator,
        )
    else:
        current.revision += 1
    current.label = label
    current.start_time, current.end_time = start, end
    current.periods, current.reason = canonical, reason
    current.save()
    if existing:
        ShiftActivationChallenge.objects.filter(
            shift=existing, consumed_at__isnull=True,
        ).update(consumed_at=now)
        existing.label, existing.opens_at, existing.closes_at = label, starts, ends
        existing.revision += 1
        existing.save(update_fields=["label", "opens_at", "closes_at", "revision"])
        existing.periods.all().delete()
        _write_dated_periods(existing, day, _periods_for_day(rule, day, current))
    audit(institution=institution, classroom=rule.classroom, actor=coordinator,
          action="weekly_day_override_saved", target_id=current.pk)
    return _override_summary(current)


@transaction.atomic
def remove_weekly_day_override(*, coordinator, institution, rule, on_date,
                               expected_revision):
    """Restore the standard timetable for one not-yet-started occurrence."""
    require_coordinator(coordinator, institution)
    if not _date_overrides_enabled():
        raise ValidationError("One-date changes are not enabled on this development server.")
    _lock_weekly_class(institution, rule.classroom_id)
    from operations.models import Institution
    institution = Institution.objects.select_for_update().get(pk=institution.pk)
    require_coordinator(coordinator, institution)
    rule = WeeklyRoutine.objects.select_for_update(of=("self",)).select_related(
        "classroom", "teacher",
    ).get(pk=rule.pk, classroom__organization=institution)
    day = _day(on_date)
    special = WeeklyRoutineDayOverride.objects.select_for_update().filter(
        routine=rule, local_date=day,
    ).first()
    if special is None:
        raise ValidationError("This date has no one-day change to remove.")
    if type(expected_revision) is not int or expected_revision != special.revision:
        raise ValidationError("This change was updated elsewhere. Refresh it.")
    now = timezone.now()
    start = datetime.combine(day, rule.start_time, LOCAL_ZONE)
    end = datetime.combine(day, rule.end_time, LOCAL_ZONE)
    shift = ClassShift.objects.select_for_update().filter(
        weekly_routine=rule, local_date=day,
    ).first()
    if (day < now.astimezone(LOCAL_ZONE).date() or now >= start
            or (shift is not None
                and (shift.status != ClassShift.Status.PLANNED
                     or now >= shift.opens_at
                     or shift.periods.exclude(
                         status=TeachingPeriod.Status.SCHEDULED,
                     ).exists()
                     or shift.periods.filter(teaching_session__isnull=False).exists()))):
        raise ValidationError("A started or historical date cannot be restored.")
    if shift:
        clash = ClassShift.objects.filter(
            classroom=rule.classroom, local_date=day, label=rule.label,
        ).exclude(pk=shift.pk)
        if clash.exists():
            raise ValidationError("The regular shift name conflicts with another date shift.")
        if ClassShift.objects.filter(
            classroom=rule.classroom, local_date=day,
            opens_at__lt=end, closes_at__gt=start,
        ).exclude(pk=shift.pk).exclude(status=ClassShift.Status.CANCELLED).exists():
            raise ValidationError("Restoring the weekly timetable would overlap another shift.")
        _other_room_conflicts(rule, day, start, end, exclude_shift_id=shift.pk)
        ShiftActivationChallenge.objects.filter(
            shift=shift, consumed_at__isnull=True,
        ).update(consumed_at=now)
        shift.label, shift.opens_at, shift.closes_at = rule.label, start, end
        shift.revision += 1
        shift.save(update_fields=["label", "opens_at", "closes_at", "revision"])
        shift.periods.all().delete()
        _write_dated_periods(shift, day, _periods_for_day(rule, day))
    special.delete()
    audit(institution=institution, classroom=rule.classroom, actor=coordinator,
          action="weekly_day_override_removed", target_id=special.pk)
    return {"local_date": day.isoformat(), "restored": True}


@transaction.atomic
def skip_weekly_date(*, coordinator, institution, rule, on_date, reason="No class"):
    require_coordinator(coordinator, institution)
    _lock_weekly_class(institution, rule.classroom_id)
    from operations.models import Institution
    institution = Institution.objects.select_for_update().get(pk=institution.pk)
    require_coordinator(coordinator, institution)
    rule = WeeklyRoutine.objects.select_for_update().get(
        pk=rule.pk, classroom__organization=institution,
    )
    local_day = _day(on_date)
    if (_date_overrides_enabled() and WeeklyRoutineDayOverride.objects.filter(
        routine=rule, local_date=local_day,
    ).exists()):
        raise ValidationError("Remove the one-day timetable change before skipping this date.")
    if local_day < timezone.now().astimezone(LOCAL_ZONE).date() or not _on_date(rule, local_day):
        raise ValidationError("Choose an upcoming scheduled date for this routine.")
    shift = ClassShift.objects.select_for_update().filter(
        weekly_routine=rule, local_date=local_day,
    ).first()
    if shift is not None:
        if shift.status != ClassShift.Status.PLANNED or timezone.now() >= shift.opens_at:
            raise ValidationError("Started or historical lessons cannot be skipped.")
        ShiftActivationChallenge.objects.filter(
            shift=shift, consumed_at__isnull=True,
        ).update(consumed_at=timezone.now())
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



@transaction.atomic
def restore_weekly_date(*, coordinator, institution, rule, on_date):
    """Undo an intentional future skip, retaining the dated shift and audit trail.

    Restore only a still-unopened occurrence. A cancelled dated shift is
    re-planned; an unmaterialized one is generated on its normal local day.
    """
    require_coordinator(coordinator, institution)
    _lock_weekly_class(institution, rule.classroom_id)
    from operations.models import Institution
    institution = Institution.objects.select_for_update().get(pk=institution.pk)
    require_coordinator(coordinator, institution)
    rule = WeeklyRoutine.objects.select_for_update(of=("self",)).select_related(
        "classroom", "room", "teacher",
    ).get(pk=rule.pk, classroom__organization=institution)
    day = _day(on_date)
    now = timezone.now()
    if day < now.astimezone(LOCAL_ZONE).date() or not _on_date(rule, day):
        raise ValidationError("Only upcoming dates in an enabled timetable can be restored.")
    skipped = WeeklyRoutineSkip.objects.select_for_update().filter(
        routine=rule, local_date=day,
    ).first()
    if skipped is None:
        raise ValidationError("This class date is not skipped.")
    if not classroom_accepts_changes(rule.classroom):
        raise ValidationError("This class is not active.")
    if not rule.room.enabled or not rule.room.classrooms.filter(pk=rule.classroom_id).exists():
        raise ValidationError("Assign an active teaching room before restoring this date.")
    start, end = _times(rule, day)
    if now >= start:
        raise ValidationError("A class cannot be restored after its scheduled start.")
    # The class is already locked before institution/rule acquisition.
    # An amended schedule could have occupied this cancelled slot. Restoration
    # must not create a silently overlapping class or room booking.
    existing = ClassShift.objects.select_for_update().filter(
        weekly_routine=rule, local_date=day,
    ).first()
    if existing is not None:
        if existing.status != ClassShift.Status.CANCELLED:
            raise ValidationError("The dated shift is no longer cancelled.")
        if (existing.periods.exclude(status=TeachingPeriod.Status.SCHEDULED).exists()
                or existing.periods.filter(teaching_session__isnull=False).exists()):
            raise ValidationError("A lesson already has teaching history and cannot be restored.")
    other_shifts = ClassShift.objects.filter(
        classroom=rule.classroom, local_date=day,
        opens_at__lt=end, closes_at__gt=start,
    ).exclude(status=ClassShift.Status.CANCELLED)
    if existing is not None:
        other_shifts = other_shifts.exclude(pk=existing.pk)
    if other_shifts.exists():
        raise ValidationError("Another scheduled class now occupies these teaching hours.")
    if ClassShift.objects.filter(
        classroom=rule.classroom, local_date=day, label=rule.label,
    ).exclude(pk=existing.pk if existing else None).exists():
        raise ValidationError("Another shift already uses this name on this date.")
    _other_room_conflicts(
        rule, day, start, end,
        exclude_shift_id=existing.pk if existing is not None else None,
    )
    if rule.teacher_id and not eligible_teacher(rule.teacher, rule.classroom):
        raise ValidationError("The original teacher no longer has access to this class.")
    from authenticate.models import User
    periods = _periods_for_day(rule, day)
    if not periods and rule.period_templates.exists():
        raise ValidationError("This weekday has no teaching periods.")
    assigned = {
        str(user.pk): user for user in User.objects.filter(
            pk__in=[period["teacher_id"] for period in periods],
        )
    }
    if any(
        str(period["teacher_id"]) not in assigned
        or not eligible_teacher(assigned[str(period["teacher_id"])], rule.classroom)
        for period in periods
    ):
        raise ValidationError("A scheduled teacher is no longer eligible for this class.")
    if existing is not None:
        # Never resurrect an old opening QR or typed challenge.
        ShiftActivationChallenge.objects.filter(
            shift=existing, consumed_at__isnull=True,
        ).update(consumed_at=now)
        # The weekly rule may have changed since this future occurrence was
        # skipped. Synchronize only untouched scheduled rows; never leave the
        # old dates/teachers behind in an apparently restored class.
        existing.label = rule.label
        existing.opens_at, existing.closes_at = start, end
        existing.status = ClassShift.Status.PLANNED
        existing.revision += 1
        existing.save(update_fields=[
            "label", "opens_at", "closes_at", "status", "revision",
        ])
        existing.periods.all().delete()
        _write_dated_periods(existing, day, periods)
    skipped_id = skipped.pk
    skipped.delete()
    audit(
        institution=institution, classroom=rule.classroom, actor=coordinator,
        action="weekly_routine_date_restored", target_id=skipped_id,
    )
    return {"local_date": day.isoformat(), "skipped": False, "restored": True}


def _unmaterialized_weekly_rules(query, local_day):
    """Exclude today's recorded shifts (including cancelled) and explicit skips.

    The correlated existence predicates use the existing routine/date keys.
    This is only a candidate filter, not an authorization or creation lock.
    """
    return query.filter(
        ~Exists(WeeklyRoutineSkip.objects.filter(
            routine_id=OuterRef("pk"), local_date=local_day,
        )),
        ~Exists(ClassShift.objects.filter(
            weekly_routine_id=OuterRef("pk"), local_date=local_day,
        )),
    )


def ensure_weekly_day(*, institution=None, room=None, classroom=None, now=None, routine_id=None):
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
    if routine_id is not None:
        query = query.filter(pk=routine_id)
    created = 0
    # Routine polls normally find already-materialized days. Avoid fetching
    # their templates and acquiring classroom locks on that read-only path.
    candidates = _unmaterialized_weekly_rules(query, local_day)
    for rule in candidates.select_related(
        "classroom__organization", "room", "teacher",
    ).prefetch_related("period_templates__teacher"):
        if not _on_date(rule, local_day):
            continue
        if WeeklyRoutineSkip.objects.filter(routine=rule, local_date=local_day).exists():
            continue
        try:
            with transaction.atomic():
                klass = Classroom.objects.select_for_update().get(pk=rule.classroom_id)
                # Different classes can target the same physical room. Lock
                # that room before authority/rule checks and occupancy reads.
                # Polls defer on busy room/institution/rule instead of waiting
                # while holding a class lock. The next poll can retry.
                from operations.models import Institution
                locked_room = RoomDevice.objects.select_for_update(nowait=True).get(pk=rule.room_id)
                if not klass.organization_id:
                    continue
                locked_institution = Institution.objects.select_for_update(nowait=True).get(pk=klass.organization_id)
                if not locked_institution.active:
                    continue
                # Re-read the rule under a non-blocking row lock. Never wait
                # for a busy rule while holding a classroom lock; retry later.
                rule = WeeklyRoutine.objects.select_for_update(of=("self",), nowait=True).select_related(
                    "classroom__organization", "room", "teacher",
                ).prefetch_related("period_templates__teacher").get(pk=rule.pk)
                if (rule.classroom_id != klass.pk or rule.room_id != locked_room.pk
                        or not _on_date(rule, local_day)
                        or (room is not None and rule.room_id != room.pk)
                        or (institution is not None and klass.organization_id != institution.pk)
                        or WeeklyRoutineSkip.objects.filter(routine=rule, local_date=local_day).exists()):
                    continue
                # The initial filter is a read snapshot; a concurrent poll
                # may have created the occurrence while we waited for the lock.
                if ClassShift.objects.filter(weekly_routine=rule, local_date=local_day).exists():
                    continue
                if not classroom_accepts_changes(klass):
                    continue
                if not locked_room.enabled or locked_room.institution_id != klass.organization_id:
                    continue
                if not locked_room.classrooms.filter(pk=klass.pk).exists():
                    continue
                override = _day_override(rule, local_day)
                if rule.teacher_id and override is None and not eligible_teacher(rule.teacher, klass):
                    continue
                dated_periods = _periods_for_day(rule, local_day, override)
                if (rule.period_templates.all() or override) and not dated_periods:
                    continue
                if dated_periods:
                    from authenticate.models import User
                    teachers = {
                        str(user.pk): user for user in User.objects.filter(
                            pk__in=[item["teacher_id"] for item in dated_periods],
                        )
                    }
                    if any(
                        str(item["teacher_id"]) not in teachers or not eligible_teacher(
                            teachers[str(item["teacher_id"])], klass,
                        ) for item in dated_periods
                    ):
                        continue
                start, end = _times(rule, local_day)
                # A name or time conflict is an exception for the coordinator.
                # Never replace a one-off cancellation or an active lesson.
                effective_label = override.label if override else rule.label
                if ClassShift.objects.filter(
                    classroom=klass, local_date=local_day, label=effective_label,
                ).exists():
                    continue
                if ClassShift.objects.filter(
                    classroom=klass, local_date=local_day,
                ).exclude(status=ClassShift.Status.CANCELLED).filter(
                    opens_at__lt=end, closes_at__gt=start,
                ).exists():
                    continue
                if _room_occupying_shifts(locked_room).filter(
                    local_date=local_day,
                    status__in=[
                        ClassShift.Status.PLANNED, ClassShift.Status.ACTIVE,
                        ClassShift.Status.CLOSING, ClassShift.Status.RECOVERY,
                    ],
                    opens_at__lt=end, closes_at__gt=start,
                ).exists():
                    continue
                shift = ClassShift.objects.create(
                    classroom=klass, weekly_routine=rule, label=effective_label,
                    local_date=local_day, timezone_name="Asia/Kathmandu",
                    opens_at=start, closes_at=end,
                )
                _write_dated_periods(shift, local_day, dated_periods)
                created += 1
        except OperationalError as exc:
            # PostgreSQL NOWAIT lock_not_available; never hide other DB errors.
            cause = exc.__cause__
            if getattr(cause, "sqlstate", None) == "55P03" or getattr(cause, "pgcode", None) == "55P03":
                continue
            raise
        except IntegrityError:
            # Another board poll may have created this same dated occurrence
            # while this transaction was waiting for its class lock. A
            # different integrity failure must still surface as a real error.
            if ClassShift.objects.filter(
                weekly_routine=rule, local_date=local_day,
            ).exists():
                continue
            raise
    if routine_id is None:
        from .section_shifts import ensure_section_day
        ensure_section_day(institution=institution, room=room, classroom=classroom, now=now)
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
    )
    rules = _unmaterialized_weekly_rules(rules, local_day).select_related(
        "classroom", "room", "teacher",
    )
    missing = []
    for rule in rules:
        if not _on_date(rule, local_day):
            continue
        repair_section = "schedule"
        if not classroom_accepts_changes(rule.classroom):
            reason = "This class is inactive or unavailable."
        elif not rule.room.enabled or not rule.room.classrooms.filter(
            pk=rule.classroom_id,
        ).exists():
            reason = "Assign the class to an active room."
            repair_section = "rooms"
        elif (rule.teacher_id and not _day_override(rule, local_day)
              and not eligible_teacher(rule.teacher, rule.classroom)):
            reason = "The scheduled teacher is no longer eligible for this class."
            repair_section = "teachers"
        elif any(
            not eligible_teacher(p.teacher, rule.classroom)
            for p in rule.period_templates.all()
            if local_day.weekday() in p.weekdays
        ) and not _day_override(rule, local_day):
            reason = "A scheduled period teacher is no longer eligible for this class."
            repair_section = "teachers"
        elif _day_override(rule, local_day):
            from authenticate.models import User
            special = _day_override(rule, local_day)
            assigned = {
                str(user.pk): user for user in User.objects.filter(
                    pk__in=[item["teacher_id"] for item in special.periods],
                )
            }
            if any(
                item["teacher_id"] not in assigned
                or not eligible_teacher(assigned[item["teacher_id"]], rule.classroom)
                for item in special.periods
            ):
                reason = "A one-date substitute teacher is no longer eligible for this class."
                repair_section = "teachers"
            else:
                reason = "One-date timetable conflict. Review the scheduled room and shift."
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
            "repair_section": repair_section,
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
    if rule.teacher_id and not _day_override(rule, shift.local_date) and not eligible_teacher(
        rule.teacher, shift.classroom,
    ):
        return False
    if (rule.period_templates.exists() or _day_override(rule, shift.local_date)) and any(
        not eligible_teacher(period.teacher, shift.classroom)
        for period in shift.periods.select_related("teacher")
    ):
        # A teacher removed after today's occurrence was materialized must
        # block automatic opening, not leave a QR for a different period.
        return False
    # Teachers can lose institutional entitlement after a coordinator saved
    # the routine. Never expose an opening QR with no authorized class teacher,
    # including an all-day/unnamed-teacher rule.
    from .teaching_services import roster_for_shift
    if not roster_for_shift(shift):
        return False
    if now.astimezone(LOCAL_ZONE).date() != shift.local_date:
        return False
    if not (first_teaching_start(shift) - AUTO_EARLY <= now < shift.closes_at):
        return False
    expected_start, expected_end = _times(rule, shift.local_date)
    if shift.opens_at != expected_start or shift.closes_at != expected_end:
        return False
    # No automatic choice between two classes requiring the same physical room.
    collision = _room_occupying_shifts(room_session.room).filter(
        local_date=shift.local_date,
        status__in=[
            ClassShift.Status.PLANNED, ClassShift.Status.ACTIVE,
            ClassShift.Status.CLOSING, ClassShift.Status.RECOVERY,
        ],
        opens_at__lt=shift.closes_at,
        closes_at__gt=shift.opens_at,
    ).exclude(pk=shift.pk)
    return not collision.exists()
