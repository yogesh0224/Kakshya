"""Section enrollment, recurring periods and date exceptions. Writes run under
the same institution lock and optimistic revision as academic structure edits.
"""
from collections import defaultdict
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from classroom_access.models import WeeklyRoutine, ClassShift, TeachingPeriod
from classroom_access.revocation import unfinished_board_turn_exists
from operations.models import (AcademicPlan, AcademicNotice, AcademicSection, AcademicSubject,
                               InstitutionMembership, SectionEnrollment, SectionOpening)
from .access import INSTITUTION_TEACHING_ROLES
from .academics import identifier, identifiers, reject
from .models import ClassMembership

ZONE = ZoneInfo("Asia/Kathmandu")
TIMES = ("10:00", "10:45", "11:30", "12:45", "13:30", "14:15")
ACTIONS = ("roster", "allocate", "draft", "discard", "publish", "exceptions", "clear_absence")


def clock():
    return timezone.now().astimezone(ZONE)


def interval(day, slot):
    start = datetime.combine(day, time.fromisoformat(TIMES[slot]), ZONE)
    return start, start + timedelta(minutes=45)


def staff(org):
    return InstitutionMembership.objects.filter(
        institution=org, active=True, user__is_active=True, role__in=INSTITUTION_TEACHING_ROLES,
        user__teaching_entitlement__enabled=True,
    ).select_related('user')


def notice(org, title, text, subject=None, teachers=(), students=()):
    users = set(teachers) | set(students)
    if subject:
        users.update(subject.classroom.memberships.filter(
            role='student', status='active').values_list('user_id', flat=True))
    recipients = list(org.memberships.filter(active=True, user__is_active=True,
                                              user_id__in=users).values_list('pk', flat=True))
    if recipients:
        event = AcademicNotice.objects.create(institution=org, subject=subject, title=title, detail=text)
        event.recipients.add(*recipients)


def summary(org):
    today = clock().date()
    plans = {str(p.pk): dict(week=p.week, draft=p.draft, starts=p.starts,
                            changes={k: v for k, v in p.changes.items() if k[:10] >= today.isoformat()})
             for p in AcademicPlan.objects.filter(section__grade__institution=org)}
    enrolled = defaultdict(list)
    for e in SectionEnrollment.objects.filter(
        section__grade__institution=org, member__institution=org, member__active=True,
        member__role='student', member__user__is_active=True,
    ).select_related('member').prefetch_related('electives'):
        enrolled[str(e.section_id)].append(dict(user=e.member.user_id, electives=[s.pk for s in e.electives.all()]))
    recent = list(AcademicNotice.objects.filter(institution=org).order_by('-created_at')
                  .values('id', 'title', 'detail', 'created_at')[:40])
    return dict(events=recent, absences=org.teacher_absences, plans=plans, enrolled=enrolled, times=TIMES, today=today)


def sync_core(sub):
    if sub.elective:
        return
    org = sub.section.grade.institution
    rows = list(sub.section.enrollments.filter(
        member__institution=org, member__role='student', member__active=True,
        member__user__is_active=True).select_related('member'))
    if not rows:
        return
    existing = {m.user_id: m for m in sub.classroom.memberships.filter(
        user_id__in=[r.member.user_id for r in rows])}
    if any(m.role != 'student' or m.status != 'active' for m in existing.values()):
        reject('Review inactive or conflicting class assignments before adding this core subject.')
    pending = [(e, ClassMembership(classroom=sub.classroom, user_id=e.member.user_id,
                                   role='student')) for e in rows if e.member.user_id not in existing]
    ClassMembership.objects.bulk_create([m for _, m in pending])
    SectionEnrollment.grants.through.objects.bulk_create([
        SectionEnrollment.grants.through(sectionenrollment_id=e.pk, classmembership_id=m.pk)
        for e, m in pending])
    notice(org, 'New core subject', sub.classroom.name, sub)


def withdraw(enrollment):
    ClassMembership.objects.filter(
        section_grants=enrollment, user_id=enrollment.member.user_id, role='student',
        classroom__organization_id=enrollment.member.institution_id,
        classroom__academic_subject__section_id=enrollment.section_id,
    ).delete()
    enrollment.delete()


def enroll(org, section, members, electives, source=None, remove=False):
    subjects = list(section.subjects.filter(classroom__organization=org).select_related('classroom'))
    if source and source != section.pk and SectionEnrollment.objects.filter(section=section, member__in=members).exists():
        reject('This student already has a section enrollment at the destination.')
    if not electives <= {s.pk for s in subjects if s.elective}:
        reject('Select electives in this section.')
    wanted = {s.pk for s in subjects if not s.elective or s.pk in electives}
    if any(s.pk in wanted and s.classroom.operational_status != 'active' for s in subjects) and not remove:
        reject('A selected subject is not active.')
    if source and source != section.pk:
        rows = SectionEnrollment.objects.filter(section_id=source, section__grade__institution=org,
                                                member__in=members).select_related('member')
        if rows.count() != len(members):
            reject('Refresh the source roster before transferring.')
        for row in rows:
            withdraw(row)
    for member in members:
        if remove:
            withdraw(get_object_or_404(SectionEnrollment, member=member, section=section))
            continue
        row, _ = SectionEnrollment.objects.get_or_create(section=section, member=member)
        row.electives.set(electives)
        row.grants.filter(classroom__academic_subject__section=section,
                          user=member.user, role='student').exclude(classroom_id__in=wanted).delete()
        existing = list(ClassMembership.objects.filter(user=member.user, classroom_id__in=wanted))
        if any(m.role != 'student' or m.status != 'active' for m in existing):
            reject('Review inactive or conflicting assignments for ' + member.user.username)
        links = ClassMembership.objects.bulk_create([
            ClassMembership(user=member.user, classroom_id=key, role='student')
            for key in wanted - {m.classroom_id for m in existing}])
        if links:
            row.grants.add(*links)
    notice(org, 'Section enrollment updated', f'{org.name} · {section.grade.name} {section.name}',
           students=[m.user_id for m in members])


def subjects_for(org):
    return {str(s.pk): s for s in AcademicSubject.objects.filter(
        section__grade__institution=org, classroom__organization=org
    ).select_related('classroom', 'section__grade', 'lead__user')}


def lead_id(sub):
    return str(sub.lead.user_id) if sub and sub.lead_id else None


def slot_data(plan, subjects, day, slot):
    if not plan:
        return None
    key = f'{day}:{slot}'
    if key in plan.changes:
        return plan.changes[key]
    if plan.starts and day < plan.starts:
        return None
    subject = plan.week.get(f'{day.weekday()}:{slot}')
    if subject:
        teacher = lead_id(subjects.get(subject))
        return dict(subject=subject, teachers=[teacher] if teacher else [], cancel=False)


def validate(org, plans, subjects):
    """Check the whole template and every outstanding dated exception as separate calendars."""
    now = clock()
    today = now.date()
    valid = {str(m.user_id) for m in staff(org)}
    occupied = {}
    dates = {date.fromisoformat(d) for d in org.teacher_absences if d >= str(today)}
    for plan in plans.values():
        for k in plan.changes:
            if k[:10] >= str(today):
                dates.add(date.fromisoformat(k[:10]))
    legacy = list(WeeklyRoutine.objects.filter(classroom__organization=org, enabled=True).filter(
        Q(effective_until__isnull=True) | Q(effective_until__gte=today)
    ).prefetch_related('period_templates', 'skipped_dates', 'day_overrides'))
    by_day = defaultdict(list)
    for rule in legacy:
        for change in rule.day_overrides.all():
            if change.local_date >= today:
                dates.add(change.local_date)
        for weekday in rule.weekdays:
            by_day[weekday].append(rule)
    def reserve(key, slot, sub, teachers):
        if key == today and interval(today, slot)[0] <= now:
            return
        if not sub or sub.classroom.operational_status != 'active':
            reject('Remove inactive subjects from the routine first.')
        for index, teacher in enumerate(teachers):
            if teacher in org.teacher_absences.get(str(key), []):
                reject(f'Absent teacher still scheduled at {TIMES[slot]} · {sub.classroom.name}.')
            if teacher not in valid:
                reject(f'Reassign the teacher for {sub.classroom.name}.')
            for field in [('teacher', teacher), ('room', sub.section.room.strip().casefold())]:
                if not field[1] or (index and field[0] == "room"):
                    continue
                token = (key, slot, field)
                if token in occupied:
                    reject(f'{field[0].title()} conflict at {TIMES[slot]} · {occupied[token]} and {sub.classroom.name}.')
                occupied[token] = sub.classroom.name
        for shift in manual.get(key, []):
            begins, finishes = interval(key, slot)
            if shift.opens_at < finishes and shift.closes_at > begins and (
                    shift.classroom_id == sub.pk or any(
                        p.status != TeachingPeriod.Status.CANCELLED and str(p.teacher_id) in teachers
                        and p.effective_start_at < finishes and p.effective_end_at > begins
                        for p in shift.periods.all())):
                reject(f'Board conflict on {key} at {TIMES[slot]}.')
        weekday = key if isinstance(key, int) else key.weekday()
        start, end = interval(today, slot)
        for rule in by_day[weekday]:
            if not isinstance(key, int):
                for change in rule.day_overrides.all():
                    if change.local_date == key and any(
                        p['teacher_id'] in teachers and p['start_time'] < end.strftime('%H:%M')
                        and p['end_time'] > start.strftime('%H:%M') for p in change.periods):
                        reject('Teacher already assigned in the board timetable.')
            if not isinstance(key, int) and (rule.effective_from > key or
                    (rule.effective_until and rule.effective_until < key) or
                    any(r.local_date == key for r in rule.skipped_dates.all())):
                continue
            if rule.classroom_id == sub.pk and rule.start_time < end.time() and start.time() < rule.end_time:
                reject(f'Existing board timetable conflicts with {sub.classroom.name} at {TIMES[slot]}.')
            for period in list(rule.period_templates.all()) or [rule]:
                if (weekday in period.weekdays and period.start_time < end.time() and
                        start.time() < period.end_time and
                        (str(period.teacher_id) in teachers or rule.classroom_id == sub.pk)):
                    reject(f'Existing board timetable conflicts with {sub.classroom.name} at {TIMES[slot]}.')
    # Inspect additional one-off board shifts without counting our own projections.
    manual = defaultdict(list)
    for shift in ClassShift.objects.filter(classroom__organization=org, local_date__gte=today,
            weekly_routine__isnull=True, closes_at__gt=now).exclude(
            status='cancelled').exclude(pk__in=SectionOpening.objects.values('shift_id')).prefetch_related('periods'):
        dates.add(shift.local_date)
        manual[shift.local_date].append(shift)
    for plan in plans.values():
        for k, sid in plan.week.items():
            day, slot = map(int, k.split(':'))
            sub = subjects.get(sid)
            reserve(day, slot, sub, [lead_id(sub)])
        for day in dates:
            for slot in range(len(TIMES)):
                entry = slot_data(plan, subjects, day, slot)
                if entry and not entry['cancel']:
                    reserve(day, slot, subjects.get(entry['subject']), entry['teachers'])


def allocate(org, actor, data, subjects):
    ids = identifiers(data.get('class_ids'))
    member = get_object_or_404(staff(org), user_id=identifier(data.get('teacher')))
    from classroom_access.services import revoke_teacher_pins_for_membership_change
    for sid in ids:
        sub = subjects.get(str(sid))
        if not sub or sub.classroom.operational_status != 'active':
            reject('Select active subjects in this institution.')
        old = sub.lead
        if old == member and sub.classroom.memberships.filter(
                user=member.user, role='teacher', status='active').exists():
            continue
        if old and sub.managed_link_id:
            if unfinished_board_turn_exists(organization=org, teacher=old.user, classroom=sub.classroom):
                reject('Finish the active lesson before replacing this teacher.')
            if old.user_id != sub.classroom.created_by_id:
                ClassMembership.objects.filter(pk=sub.managed_link_id, classroom_id=sid,
                                               user=old.user, role='teacher').delete()
                if not ClassMembership.objects.filter(classroom__organization=org, user=old.user,
                        classroom__operational_status='active', role='teacher', status='active').exists():
                    revoke_teacher_pins_for_membership_change(institution=org, teacher=old.user, actor=actor)
        link, created = ClassMembership.objects.get_or_create(
            classroom_id=sid, user=member.user, defaults={'role': 'teacher'})
        if link.role != 'teacher' or link.status != 'active':
            reject('Review this teacher’s existing class assignment first.')
        sub.lead, sub.managed_link = member, link if created else None
        sub.save(update_fields=['lead', 'managed_link'])
        notice(org, 'Teaching allocation updated',
               f'{sub.classroom.name} · {member.user.display_name or member.user.username}', sub,
               [member.user_id] + ([old.user_id] if old else []))


def import_students(org, data):
    from secrets import token_urlsafe
    from authenticate.models import User
    from django.db import IntegrityError
    from django.contrib.auth.validators import ASCIIUsernameValidator
    from django.core.exceptions import ValidationError
    from .academics import label
    ids = data.get('members', [])
    ids = identifiers(ids) if ids else set()
    members = list(org.memberships.filter(user_id__in=ids, role='student', active=True,
                                         user__is_active=True).select_related('user'))
    rows = data.get('new', [])
    if len(members) != len(ids) or not isinstance(rows, list) or not 1 <= len(rows)+len(ids) <= 100:
        reject('Choose up to 100 students in this institution.')
    credentials = []
    for row in rows:
        if not isinstance(row, dict):
            reject('Check the roster format.')
        name = label(row.get('name'), 150)
        login = label(row.get('login'), 100).lower()
        try:
            ASCIIUsernameValidator()(login)
        except ValidationError:
            reject('Invalid student ID: ' + login)
        if '@' in login or len(name) < 2 or User.objects.filter(username__iexact=login).exists():
            reject('Choose a unique login without @ and a full name for ' + login)
        password = token_urlsafe(20)
        try:
            # UserManager normalizes missing addresses to a shared empty string.
            # Preserve SQL NULL so school logins can coexist without fake addresses.
            user = User(username=login, display_name=name, email=None, must_change_password=True)
            user.set_password(password)
            user.save(force_insert=True)
            members.append(org.memberships.create(user=user, role='student'))
        except IntegrityError:
            reject('This login is unavailable: ' + login)
        credentials.append({'login': login, 'password': password})
    return members, credentials


def plan_change(org, actor, data):
    op = data['action']
    if op == 'roster':
        section = get_object_or_404(AcademicSection, grade__institution=org, pk=identifier(data.get('section')))
        if data.get('new') and (data.get('source') or data.get('remove')):
            reject('New accounts cannot be removed or transferred.')
        members, credentials = import_students(org, data)
        options = identifiers(data['electives']) if data.get('electives') else set()
        enroll(org, section, members, options, identifier(data['source']) if data.get('source') else None,
               data.get('remove') is True)
        return {'credentials': credentials}
    if not org.memberships.filter(user=actor, active=True, role__in=['owner','coordinator']).exists():
        raise PermissionDenied()
    subjects = subjects_for(org)
    plans = {p.pk: p for p in AcademicPlan.objects.filter(section__grade__institution=org)}
    changed = set()
    if op == 'clear_absence':
        day = str(data.get('date'))
        user_id = str(identifier(data.get('teacher')))
        if day < str(clock().date()) or user_id not in org.teacher_absences.get(day, []):
            reject('Refresh and select an upcoming absence.')
        org.teacher_absences[day].remove(user_id)
        org.save(update_fields=['teacher_absences'])
        notice(org, 'Absence cleared', f'{day} · Existing cover is unchanged.', teachers=[user_id])
        return {}
    if op == 'allocate':
        allocate(org, actor, data, subjects)
        changed.update(subjects[str(i)].section_id for i in identifiers(data['class_ids']))
    elif op == 'exceptions':
        entries = data.get('entries')
        if not isinstance(entries, list) or not 1 <= len(entries) <= 100:
            reject('Choose between 1 and 100 lessons.')
        try:
            day = date.fromisoformat(str(data.get('date')))
        except ValueError:
            reject('Choose a valid date.')
        teachers = {str(m.user_id): m.user.display_name or m.user.username for m in staff(org)}
        if data.get('absent'):
            absent = str(identifier(data['absent']))
            if absent not in teachers:
                reject('Select an active teacher.')
            org.teacher_absences[str(day)] = sorted(set(org.teacher_absences.get(str(day), [])) | {absent})
            org.save(update_fields=['teacher_absences'])
        seen = set()
        for entry in entries:
            if not isinstance(entry, dict):
                reject('Invalid change.')
            section = get_object_or_404(AcademicSection, grade__institution=org, pk=identifier(entry.get('section')))
            plan = plans.setdefault(section.pk, AcademicPlan(section=section))
            slot = entry.get('slot')
            if type(slot) is not int or not 0 <= slot < len(TIMES) or (section.pk, slot) in seen:
                reject('Choose each period once.')
            seen.add((section.pk, slot))
            if interval(day, slot)[0] <= clock():
                reject('Only upcoming lessons can be changed.')
            key = f'{day}:{slot}'
            before = slot_data(plan, subjects, day, slot)
            if data.get('absent') and (not before or absent not in before['teachers']):
                reject('Only periods assigned to the absent teacher may be changed.')
            if entry.get('restore') is True:
                plan.changes.pop(key, None)
            else:
                sid = str(identifier(entry.get('subject')))
                sub = subjects.get(sid)
                if not sub or sub.section_id != section.pk:
                    reject('Select a subject in this section.')
                ids = sorted(map(str, identifiers(entry['teachers']))) if entry.get('teachers') else []
                if len(ids) > 8 or not set(ids) <= teachers.keys():
                    reject('Select eligible teachers in this institution.')
                cancel = entry.get('cancel') is True
                plan.changes[key] = dict(subject=sid, teachers=[] if cancel else ids, cancel=cancel)
            after = slot_data(plan, subjects, day, slot)
            changed.add(section.pk)
            def describe(value):
                if not value:
                    return 'Free'
                who = ', '.join(teachers.get(t, 'Unavailable') for t in value['teachers'])
                return subjects[value['subject']].name + ' · ' + ('Cancelled' if value['cancel'] else who or 'Uncovered')
            detail = f'{section.grade.name} {section.name} · {day} {TIMES[slot]} · {describe(before)} → {describe(after)}'
            affected = [v for v in (before, after) if v]
            for sid in {v['subject'] for v in affected}:
                notice(org, 'Routine changed', detail, subjects[sid],
                       [t for v in affected if v['subject'] == sid for t in v['teachers']])
    else:
        section = get_object_or_404(AcademicSection, grade__institution=org, pk=identifier(data.get('section')))
        plan = plans.setdefault(section.pk, AcademicPlan(section=section))
        if op == 'discard':
            plan.draft = None
            plan.save()
            return {}
        raw = data.get('week')
        if not isinstance(raw, dict) or len(raw) > 42:
            reject('Check the weekly timetable.')
        week = {}
        for key, value in raw.items():
            sid = str(identifier(value))
            if key not in {f'{d}:{p}' for d in range(7) for p in range(len(TIMES))} or (
                    sid not in subjects or subjects[sid].section_id != section.pk):
                reject('Select subjects and periods in this section.')
            week[key] = sid
        if op == 'draft':
            plan.draft = week
            plan.save()
            return {}
        for sid in set(week.values()) | set(plan.week.values()):
            sub = subjects[sid]
            def slots(w):
                return ', '.join(('Mon','Tue','Wed','Thu','Fri','Sat','Sun')[int(k[0])]+' '+TIMES[int(k[-1])]
                                 for k, v in sorted(w.items()) if v == sid)
            if slots(week) != slots(plan.week):
                notice(org, 'Weekly routine published', sub.classroom.name+' · '+(slots(week) or 'Removed'),
                       sub, [lead_id(sub)] if sub.lead_id else [])
        plan.week, plan.draft = week, None
        plan.starts = plan.starts or clock().date()
        changed.add(section.pk)
    validate(org, plans, subjects)
    for pk in changed:
        if pk in plans:
            plans[pk].save()
    refresh_openings(org, plans, subjects, changed)
    return {}


def refresh_openings(org, plans, subjects, changed):
    from classroom_access.models import ShiftActivationChallenge
    for binding in SectionOpening.objects.filter(section_id__in=changed, day__gte=clock().date()):
        shift = ClassShift.objects.select_for_update().get(pk=binding.pk)
        if shift.opens_at <= clock() or shift.status == 'cancelled':
            continue
        entry = slot_data(plans.get(binding.section_id), subjects, binding.day, binding.slot)
        if entry and entry['subject'] == str(binding.classroom_id) and not entry['cancel'] and (
            set(entry['teachers']) == set(map(str, binding.teachers.values_list('user_id', flat=True)))):
            continue
        if shift.status != 'planned':
            reject('A board has already opened this lesson.')
        ShiftActivationChallenge.objects.filter(shift=shift, consumed_at__isnull=True).update(expires_at=timezone.now())
        shift.status = 'cancelled'
        shift.revision += 1
        shift.save(update_fields=['status','revision'])
