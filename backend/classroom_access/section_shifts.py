"""Materialize today's academic periods on the existing board path.
A date exception authorizes only its own shift. Never add class memberships for cover.
"""
from uuid import uuid4

from django.db import transaction
from classrooms.access import classroom_accepts_changes, institution_member_allowed
from classrooms.models import Classroom
from classrooms.planning import ZONE, periods, interval, slot_data, subjects_for, staff
from operations.models import AcademicPlan, SectionOpening, Institution
from .models import ClassShift
from .services import eligible_teacher


def shift_teacher(user, shift):
    binding = SectionOpening.objects.filter(shift_id=shift.pk).first()
    if binding is None:
        return eligible_teacher(user, shift.classroom)
    if (not user or not user.is_active or shift.status == 'cancelled'
            or binding.classroom_id != shift.classroom_id or binding.day != shift.local_date
            or binding.slot >= len(periods(shift.classroom.organization))
            or interval(binding.day, binding.slot, shift.classroom.organization) != (shift.opens_at, shift.closes_at)
            or not classroom_accepts_changes(shift.classroom)
            or not binding.teachers.filter(user=user, active=True,
                institution_id=shift.classroom.organization_id).exists()):
        return False
    if eligible_teacher(user, shift.classroom):
        return True
    # Only an explicit scheduled assignment can stand in for a regular class link.
    plan = AcademicPlan.objects.filter(section_id=binding.section_id,
        section__grade__institution_id=shift.classroom.organization_id).first()
    change = plan.changes.get(f'{binding.day}:{binding.slot}') if plan else None
    if plan and not change:
        lesson = plan.week.get(f'{binding.day.weekday()}:{binding.slot}')
        if isinstance(lesson, dict):
            change = slot_data(plan, {}, binding.day, binding.slot)
    return bool(change and not change['cancel'] and change['subject'] == str(shift.classroom_id)
                and str(user.pk) in change['teachers']
                and institution_member_allowed(shift.classroom, user, 'teacher'))


def cover_classes(user, day, org=None):
    plans = AcademicPlan.objects.filter(section__grade__institution__active=True,
        section__grade__institution__memberships__user=user,
        section__grade__institution__memberships__active=True)
    if org:
        plans = plans.filter(section__grade__institution=org)
    ids = set()
    for plan in plans.select_related('section__grade__institution'):
        for slot in range(len(periods(plan.section.grade.institution))):
            entry = slot_data(plan, {}, day, slot)
            if entry and not entry['cancel'] and str(user.pk) in entry['teachers']:
                ids.add(entry['subject'])
    return Classroom.objects.filter(pk__in=ids, operational_status='active')


def ensure_section_day(*, institution, classroom, room, now):
    org = institution or (room.institution if room else classroom.organization if classroom else None)
    if not org or not org.active:
        return
    day = now.astimezone(ZONE).date()
    plans = AcademicPlan.objects.filter(section__grade__institution=org)
    if room:
        plans = plans.filter(section__subjects__classroom__room_devices=room).distinct()
    if classroom:
        plans = plans.filter(section__subjects__classroom=classroom)
    plans = list(plans)
    if not plans:
        return
    subjects = subjects_for(org)
    allowed = set(room.classrooms.values_list('pk', flat=True)) if room else None
    existing = set(SectionOpening.objects.filter(
        day=day, section__grade__institution=org, shift_id__in=ClassShift.objects.filter(
            local_date=day).exclude(status='cancelled').values('pk')).values_list('section_id','slot'))
    for plan in plans:
        for slot in range(len(periods(org))):
            start, end = interval(day, slot, org)
            if end <= now or (plan.pk, slot) in existing:
                continue
            entry = slot_data(plan, subjects, day, slot)
            if not entry or not entry['teachers'] or entry['cancel']:
                continue
            sub = subjects.get(entry['subject'])
            if (not sub or sub.section_id != plan.pk or (allowed is not None and sub.pk not in allowed)
                    or (classroom and classroom.pk != sub.pk)):
                continue
            with transaction.atomic():
                klass = Classroom.objects.select_for_update().get(pk=sub.pk)
                locked = Institution.objects.select_for_update().get(pk=org.pk)
                if locked.class_timings != org.class_timings or not locked.active or not classroom_accepts_changes(klass) or klass.organization_id != org.pk:
                    continue
                fresh = AcademicPlan.objects.filter(pk=plan.pk).first()
                if (not fresh or fresh.week != plan.week or fresh.changes != plan.changes
                        or not type(sub).objects.filter(pk=sub.pk, section_id=plan.pk, lead_id=sub.lead_id).exists()):
                    continue
                if ClassShift.objects.filter(classroom=klass, local_date=day, opens_at__lt=end,
                                              closes_at__gt=start).exclude(status='cancelled').exists():
                    continue
                teachers = list(staff(org).filter(user_id__in=entry['teachers']))
                if len(teachers) != len(entry['teachers']):
                    continue
                if (f'{day}:{slot}' not in plan.changes
                        and not isinstance(plan.week.get(f'{day.weekday()}:{slot}'), dict)
                        and not eligible_teacher(teachers[0].user, klass)):
                    continue
                shift = ClassShift.objects.create(classroom=klass, local_date=day, opens_at=start, closes_at=end,
                    label=f'{sub.name[:52]} · {periods(org)[slot][0]} · {uuid4().hex[:6]}')
                binding = SectionOpening.objects.create(shift_id=shift.pk, section_id=plan.pk,
                                                        day=day, slot=slot, classroom=klass)
                binding.teachers.set(teachers)


def guard_section_periods(klass, first, last, windows):
    """Apply section reservations when staff edit the room timetable instead."""
    from datetime import date, timedelta
    from django.core.exceptions import ValidationError
    from operations.models import AcademicSubject
    plans = list(AcademicPlan.objects.filter(section__grade__institution_id=klass.organization_id))
    if not plans:
        return
    org = klass.organization
    last = last or date.max
    subjects = {str(s.pk): s for s in AcademicSubject.objects.filter(
        section__grade__institution_id=klass.organization_id).select_related('lead')}
    for weekdays, start, end, teacher in windows:
        for slot in range(len(periods(org))):
            begins, finishes = interval(first, slot, org)
            if (end <= begins.time() or start >= finishes.time()):
                continue
            for plan in plans:
                days = {date.fromisoformat(k[:10]) for k in plan.changes if k.endswith(':'+str(slot))}
                if plan.starts:
                    base = max(first, plan.starts)
                    for weekday in weekdays:
                        day = base + timedelta(days=(weekday - base.weekday()) % 7)
                        while day <= last and day in days and day < date.max - timedelta(days=7):
                            day += timedelta(days=7)
                        days.add(day)
                for day in days:
                    if not first <= day <= last or day.weekday() not in weekdays:
                        continue
                    item = slot_data(plan, subjects, day, slot)
                    if item and not item['cancel'] and (
                            item['subject'] == str(klass.pk) or str(teacher) in item['teachers']):
                        raise ValidationError('This overlaps a published section routine.')


def guard_dated(klass, start, end, teacher=None):
    from datetime import time
    start, end = start.astimezone(ZONE), end.astimezone(ZONE)
    guard_section_periods(klass, start.date(), start.date(), [
        ([start.weekday()], start.time(), end.time() if start.date()==end.date() else time.max, teacher)])
    if start.date() != end.date():
        guard_section_periods(klass, end.date(), end.date(), [
            ([end.weekday()], time.min, end.time(), teacher)])
