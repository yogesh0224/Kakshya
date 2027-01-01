"""Read-only, personal timetable projection for an already authorized teacher.

A planned assignment is not a launch, board session, or permission to teach.
Dated periods take precedence over templates, including cancelled occurrences.
"""
from datetime import datetime

from django.db.models import Prefetch, Q

from .models import ClassShift, TeachingPeriod, WeeklyRoutine, WeeklyRoutineDayOverride
from .weekly_routines import (
    LOCAL_ZONE, _date_overrides_enabled, _on_date, _periods_for_day,
    _unmaterialized_weekly_rules,
)


def teacher_day_agenda(*, institution, teacher, classes, day):
    """Classes must be the caller's active, authorized institution classes."""
    classes_by_id = {klass.pk: klass for klass in classes
                     if klass.organization_id == institution.pk}
    if not classes_by_id:
        return []
    rooms_by_class = {
        klass.pk: {room.pk: room.name for room in klass._enabled_institution_rooms}
        for klass in classes_by_id.values()
    }

    def room_fields(class_id, room_id, source):
        name = rooms_by_class.get(class_id, {}).get(room_id)
        if not name:
            return {"room_id": None, "room_name": None, "room_source": "unknown"}
        return {"room_id": str(room_id), "room_name": name, "room_source": source}

    def row(*, class_id, key, source, shift_id, routine_id, label, subject,
            start, end, effective_start, effective_end, period_status, shift_status, room):
        return {
            "id": key, "classroom_id": str(class_id), "teacher_id": str(teacher.pk),
            "local_date": day.isoformat(), "source": source,
            "shift_id": str(shift_id) if shift_id else None,
            "routine_id": str(routine_id) if routine_id else None,
            "label": label, "subject": subject,
            "scheduled_start_at": start, "scheduled_end_at": end,
            "effective_start_at": effective_start, "effective_end_at": effective_end,
            "status": period_status, "shift_status": shift_status,
            **room,
        }

    # Use the materializer's date/skip/override rules, but never invoke its
    # write path. Templates are consulted only for an unrecorded day.
    candidates = WeeklyRoutine.objects.filter(
        classroom_id__in=classes_by_id, enabled=True, effective_from__lte=day,
    ).filter(Q(effective_until__isnull=True) | Q(effective_until__gte=day))
    candidates = _unmaterialized_weekly_rules(candidates, day).select_related(
        "classroom",
    ).prefetch_related("period_templates")
    use_overrides = _date_overrides_enabled()
    if use_overrides:
        candidates = candidates.prefetch_related(Prefetch(
            "day_overrides",
            queryset=WeeklyRoutineDayOverride.objects.filter(local_date=day),
            to_attr="_agenda_day_overrides",
        ))
    projected = []
    for rule in candidates:
        if not _on_date(rule, day):
            continue
        override = next(iter(rule._agenda_day_overrides), None) if use_overrides else None
        for position, period in enumerate(_periods_for_day(rule, day, override), start=1):
            if str(period["teacher_id"]) != str(teacher.pk):
                continue
            start = datetime.combine(day, period["start_time"], LOCAL_ZONE)
            end = datetime.combine(day, period["end_time"], LOCAL_ZONE)
            projected.append(row(
                class_id=rule.classroom_id, key=f"{rule.pk}:{position}",
                source="projected", shift_id=None, routine_id=rule.pk,
                label=override.label if override else rule.label, subject=period["subject"],
                start=start, end=end, effective_start=start, effective_end=end,
                period_status="scheduled", shift_status=None,
                room=room_fields(rule.classroom_id, rule.room_id, "scheduled"),
            ))

    # Re-read dated identities after projection to suppress a routine that
    # was materialized meanwhile, even if its recorded teacher differs.
    shifts = ClassShift.objects.filter(classroom_id__in=classes_by_id, local_date=day)
    recorded_routines = set(shifts.exclude(weekly_routine_id__isnull=True).values_list(
        "weekly_routine_id", flat=True,
    ))
    periods = TeachingPeriod.objects.filter(
        shift__in=shifts, teacher=teacher,
    ).select_related(
        "shift__weekly_routine", "shift__board_teaching__room_session",
    ).order_by("scheduled_start_at", "position", "pk")
    recorded = []
    for period in periods:
        shift = period.shift
        state = getattr(shift, "board_teaching", None)
        if state is not None and state.room_session_id:
            room = room_fields(shift.classroom_id, state.room_session.room_id, "bound")
        elif shift.status == ClassShift.Status.PLANNED and shift.weekly_routine_id:
            # This is the current scheduled room, not a historical room snapshot.
            room = room_fields(shift.classroom_id, shift.weekly_routine.room_id, "scheduled")
        else:
            room = room_fields(shift.classroom_id, None, "unknown")
        if shift.weekly_routine_id:
            recorded_routines.add(shift.weekly_routine_id)
        recorded.append(row(
            class_id=shift.classroom_id, key=str(period.pk), source="recorded",
            shift_id=shift.pk, routine_id=shift.weekly_routine_id,
            label=shift.label, subject=period.subject,
            start=period.scheduled_start_at, end=period.scheduled_end_at,
            effective_start=period.effective_start_at, effective_end=period.effective_end_at,
            period_status=("cancelled" if shift.status == ClassShift.Status.CANCELLED else period.status),
            shift_status=shift.status, room=room,
        ))
    # Section lessons exist before the coordinator launches a room. Project
    # only this teacher's effective assignments, including dated replacements.
    from classrooms.planning import periods as school_periods, interval, slot_data, subjects_for
    from operations.models import AcademicPlan, SectionOpening
    subjects = subjects_for(institution)
    bindings = {b.shift_id: (b.section_id, b.slot) for b in SectionOpening.objects.filter(
        day=day, teachers__user=teacher, classroom_id__in=classes_by_id)}
    openings = {bindings[s.pk]: s for s in shifts.filter(pk__in=bindings).exclude(
        status='cancelled').select_related('board_teaching__room_session')}
    for plan in AcademicPlan.objects.filter(section__grade__institution=institution).select_related('section'):
        for i in range(len(school_periods(institution))):
            item = slot_data(plan, subjects, day, i)
            if not item or item['cancel'] or str(teacher.pk) not in item['teachers']:
                continue
            sub = subjects.get(item['subject'])
            if not sub or sub.pk not in classes_by_id or sub.section_id != plan.pk:
                continue
            start, end = interval(day, i, institution)
            opening = openings.get((plan.pk, i))
            state = getattr(opening, 'board_teaching', None)
            rooms = rooms_by_class[sub.pk]
            room_id = next(iter(rooms)) if len(rooms) == 1 else None
            room = room_fields(sub.pk, room_id, 'scheduled')
            if state and state.room_session_id:
                room = room_fields(sub.pk, state.room_session.room_id, 'bound')
            recorded.append(row(
                class_id=sub.pk, key=f'section:{plan.pk}:{day}:{i}',
                source='recorded' if opening else 'projected',
                shift_id=opening.pk if opening else None, routine_id=plan.pk,
                label=plan.section.name, subject=sub.name, start=start, end=end,
                effective_start=start, effective_end=end, room=room,
                period_status='active' if state and state.current_teacher_id == teacher.pk else 'scheduled',
                shift_status=opening.status if opening else None,
            ))
    recorded_ids = {str(pk) for pk in recorded_routines}
    return sorted(
        recorded + [item for item in projected if item["routine_id"] not in recorded_ids],
        key=lambda item: (item["effective_start_at"], item["effective_end_at"], item["id"]),
    )
