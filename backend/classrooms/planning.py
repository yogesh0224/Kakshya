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
ACTIONS = ("timings", "roster", "allocate", "draft", "discard", "publish", "exceptions", "clear_absence")


def clock():
    return timezone.now().astimezone(ZONE)


DEFAULT_PERIODS = list(zip(TIMES, ('10:45', '11:30', '12:15', '13:30', '14:15', '15:00')))


def periods(org):
    return [row[:2] for row in org.class_timings] or DEFAULT_PERIODS


def interval(day, slot, org=None):
    pair = (periods(org) if org else DEFAULT_PERIODS)[slot]
    return tuple(datetime.combine(day, time.fromisoformat(value), ZONE) for value in pair)


def configure_times(org, rows, plans):
    if not isinstance(rows, list) or not 1 <= len(rows) <= 32:
        reject('Choose 1 to 32 periods.')
    previous = defaultdict(str)
    for row in rows:
        if not isinstance(row, list) or len(row) not in (2, 3):
            reject('Enter start and end times.')
        if len(row) == 2:
            row.append('Day')
        if not isinstance(row[2], str) or not 1 <= len(row[2].strip()) <= 32:
            reject('Enter a shift name of up to 32 characters.')
        row[2] = row[2].strip()
        for value in row[:2]:
            try:
                if time.fromisoformat(value).strftime('%H:%M') != value:
                    raise ValueError
            except (TypeError, ValueError):
                reject('Use 24-hour times in HH:MM format.')
        if row[0] < previous[row[2]] or row[1] <= row[0]:
            reject('Periods must be in order, without overlap.')
        previous[row[2]] = row[1]
    now = clock()
    today = now.date()
    for plan in plans.values():
        keys = set(plan.week) | set(plan.draft or {}) | {k for k in plan.changes if k[:10] >= str(today)}
        if any(int(k.split(':')[1]) >= len(rows) for k in keys):
            reject('Clear lessons, drafts and upcoming changes in the removed periods first.')
        for i, old in enumerate(periods(org)):
            if i >= len(rows) or list(old) == rows[i][:2]:
                continue
            if f'{today.weekday()}:{i}' in plan.week or f'{today}:{i}' in plan.changes:
                if min(old[0], rows[i][0]) <= now.strftime('%H:%M') < max(old[1], rows[i][1]):
                    reject('This would move a lesson across the current time. Change it after class.')
    org.class_timings = rows
    org.save(update_fields=['class_timings'])


def subject_id(value):
    return value['subject'] if isinstance(value, dict) else value


def weekly_entry(value, subjects):
    if value:
        sid = subject_id(value)
        teacher = value['teacher'] if isinstance(value, dict) else lead_id(subjects.get(sid))
        return dict(subject=sid, teachers=[teacher] if teacher else [], cancel=False)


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


def board_reservations(org, today):
    """Availability only. No board credentials, resource or session data."""
    busy = []
    rules = WeeklyRoutine.objects.filter(classroom__organization=org, enabled=True).filter(
        Q(effective_until__isnull=True) | Q(effective_until__gte=today)
    ).prefetch_related('skipped_dates', 'day_overrides', 'period_templates')
    for rule in rules:
        skip = [r.local_date for r in rule.skipped_dates.all() if r.local_date >= today]
        for change in rule.day_overrides.all():
            if change.local_date < today:
                continue
            skip.append(change.local_date)
            for item in change.periods:
                busy.append(dict(date=change.local_date, teacher=item['teacher_id'],
                                 start=item['start_time'], end=item['end_time']))
        for item in list(rule.period_templates.all()) or [rule]:
            if item.teacher_id:
                busy.append(dict(teacher=item.teacher_id, days=item.weekdays, skip=skip,
                                 first=rule.effective_from, last=rule.effective_until,
                                 start=item.start_time.strftime('%H:%M'), end=item.end_time.strftime('%H:%M')))
    for shift in ClassShift.objects.filter(classroom__organization=org, local_date__gte=today,
            weekly_routine__isnull=True).exclude(status='cancelled').exclude(
            pk__in=SectionOpening.objects.values('shift_id')).prefetch_related('periods'):
        for item in shift.periods.all():
            if item.status != TeachingPeriod.Status.CANCELLED:
                busy.append(dict(date=shift.local_date, teacher=item.teacher_id,
                                 start=item.effective_start_at.astimezone(ZONE).strftime('%H:%M'),
                                 end=item.effective_end_at.astimezone(ZONE).strftime('%H:%M')))
    return busy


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
    return dict(events=recent, absences=org.teacher_absences, plans=plans, enrolled=enrolled,
                reservations=board_reservations(org, today), times=[v[0] for v in periods(org)],
                ends=[v[1] for v in periods(org)], today=today,
                shifts=[v[2] for v in org.class_timings] or ['Day'] * len(DEFAULT_PERIODS))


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
    return weekly_entry(plan.week.get(f'{day.weekday()}:{slot}'), subjects)


def validate(org, plans, subjects):
    """Check the whole template and every outstanding dated exception as separate calendars."""
    now = clock()
    today = now.date()
    valid = {str(m.user_id) for m in staff(org)}
    occupied = defaultdict(list)
    windows = periods(org)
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
        if key == today and interval(today, slot, org)[1] <= now:
            return
        if not sub or sub.classroom.operational_status != 'active':
            reject('Remove inactive subjects from the routine first.')
        for index, teacher in enumerate(teachers or [None]):
            if (teacher in org.teacher_absences.get(str(key), [])
                    and (key != today or interval(today, slot, org)[0] > now)):
                reject(f'Absent teacher still scheduled at {periods(org)[slot][0]} · {sub.classroom.name}.')
            if teacher and teacher not in valid:
                reject(f'Reassign the teacher for {sub.classroom.name}.')
            for field in [('teacher', teacher), ('room', sub.section.room.strip().casefold()),
                          ('section', sub.section_id)]:
                if not field[1] or (index and field[0] != "teacher"):
                    continue
                start_at, end_at = windows[slot]
                reserved = occupied[key, field]
                for begin, finish, name in reserved:
                    if begin < end_at and start_at < finish:
                        reject(f'{field[0].title()} conflict at {start_at} · {name} and {sub.classroom.name}.')
                reserved.append((start_at, end_at, sub.classroom.name))
        for shift in manual.get(key, []):
            begins, finishes = interval(key, slot, org)
            if shift.opens_at < finishes and shift.closes_at > begins and (
                    shift.classroom_id == sub.pk or any(
                        p.status != TeachingPeriod.Status.CANCELLED and str(p.teacher_id) in teachers
                        and p.effective_start_at < finishes and p.effective_end_at > begins
                        for p in shift.periods.all())):
                reject(f'Board conflict on {key} at {periods(org)[slot][0]}.')
        weekday = key if isinstance(key, int) else key.weekday()
        start, end = interval(today, slot, org)
        for rule in by_day[weekday]:
            if not isinstance(key, int):
                if any(r.local_date == key for r in rule.day_overrides.all()):
                    if rule.classroom_id == sub.pk and rule.start_time < end.time() and start.time() < rule.end_time:
                        reject('Existing board timetable conflicts with this lesson.')
                for change in rule.day_overrides.all():
                    if change.local_date == key and any(
                        p['teacher_id'] in teachers and p['start_time'] < end.strftime('%H:%M')
                        and p['end_time'] > start.strftime('%H:%M') for p in change.periods):
                        reject('Teacher already assigned in the board timetable.')
                if any(r.local_date == key for r in rule.day_overrides.all()):
                    continue
            if not isinstance(key, int) and (rule.effective_from > key or
                    (rule.effective_until and rule.effective_until < key) or
                    any(r.local_date == key for r in rule.skipped_dates.all())):
                continue
            if rule.classroom_id == sub.pk and rule.start_time < end.time() and start.time() < rule.end_time:
                reject(f'Existing board timetable conflicts with {sub.classroom.name} at {periods(org)[slot][0]}.')
            for period in list(rule.period_templates.all()) or [rule]:
                if (weekday in period.weekdays and period.start_time < end.time() and
                        start.time() < period.end_time and
                        (str(period.teacher_id) in teachers or rule.classroom_id == sub.pk)):
                    reject(f'Existing board timetable conflicts with {sub.classroom.name} at {periods(org)[slot][0]}.')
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
            item = weekly_entry(sid, subjects)
            if not item['teachers']:
                reject('Assign a teacher to every recurring lesson.')
            reserve(day, slot, subjects.get(item['subject']), item['teachers'])
        for day in dates:
            for slot in range(len(periods(org))):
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
    if op == 'timings':
        configure_times(org, data.get('periods'), plans)
        changed.update(plans)
        for sub in subjects.values():
            if sub.section_id in plans:
                recipients = {t for v in plans[sub.section_id].week.values() if subject_id(v) == str(sub.pk)
                              for t in weekly_entry(v, subjects)['teachers']}
                recipients.update(t for k, v in plans[sub.section_id].changes.items()
                                  if k[:10] >= str(clock().date()) and v['subject'] == str(sub.pk)
                                  for t in v['teachers'])
                if recipients:
                    notice(org, 'Class times changed', sub.classroom.name + ' · Check your routine.', sub, recipients)
    elif op == 'allocate':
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
            if type(slot) is not int or not 0 <= slot < len(periods(org)) or (section.pk, slot) in seen:
                reject('Choose each period once.')
            seen.add((section.pk, slot))
            if interval(day, slot, org)[0] <= clock():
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
            detail = f'{section.grade.name} {section.name} · {day} {periods(org)[slot][0]} · {describe(before)} → {describe(after)}'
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
        if not isinstance(raw, dict) or len(raw) > 7 * len(periods(org)):
            reject('Check the weekly timetable.')
        week = {}
        for key, value in raw.items():
            sid = str(identifier(value.get('subject') if isinstance(value, dict) else value))
            if key not in {f'{d}:{p}' for d in range(7) for p in range(len(periods(org)))} or (
                    sid not in subjects or subjects[sid].section_id != section.pk):
                reject('Select subjects and periods in this section.')
            week[key] = (dict(subject=sid, teacher=str(identifier(value.get('teacher'))))
                         if isinstance(value, dict) else sid)
        selected = {v['teacher'] for v in week.values() if isinstance(v, dict)}
        if selected and not selected <= {str(m.user_id) for m in staff(org)}:
            reject('Choose active teachers from this institution.')
        if op == 'draft':
            plan.draft = week
            plan.save()
            return {}
        now = clock()
        for i in range(len(periods(org))):
            start, end = interval(now.date(), i, org)
            key = f'{now.weekday()}:{i}'
            if (start <= now < end and week.get(key) != plan.week.get(key)
                    and f'{now.date()}:{i}' not in plan.changes):
                reject('This would change a period already in progress. Publish after it ends.')
        for sid in set(map(subject_id, week.values())) | set(map(subject_id, plan.week.values())):
            sub = subjects[sid]
            def assignments(w):
                return {k: weekly_entry(v, subjects)['teachers'] for k, v in w.items() if subject_id(v) == sid}
            new, old = assignments(week), assignments(plan.week)
            if new != old:
                slots = ', '.join(('Mon','Tue','Wed','Thu','Fri','Sat','Sun')[int(k[0])] + ' ' +
                                  periods(org)[int(k.split(':')[1])][0] for k in sorted(new))
                notice(org, 'Weekly routine published', sub.classroom.name+' · '+(slots or 'Removed'),
                       sub, {t for group in [*new.values(), *old.values()] for t in group})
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
    from classroom_access.models import ShiftActivationChallenge, ShiftTeachingState
    for binding in SectionOpening.objects.filter(section_id__in=changed, day__gte=clock().date()):
        shift = ClassShift.objects.select_for_update().get(pk=binding.pk)
        if shift.status == 'cancelled':
            continue
        entry = slot_data(plans.get(binding.section_id), subjects, binding.day, binding.slot)
        if (entry and not entry['cancel'] and entry['subject'] == str(binding.classroom_id)
                and binding.slot < len(periods(org))
                and (shift.opens_at, shift.closes_at) == interval(binding.day, binding.slot, org)
                and set(entry['teachers']) == set(map(str, binding.teachers.values_list('user_id', flat=True)))):
            continue
        if shift.opens_at <= clock():
            if shift.closes_at > clock() or ShiftTeachingState.objects.filter(shift=shift, current_teacher__isnull=False).exists():
                reject('Finish the active board lesson before changing this period.')
            continue
        if shift.status != 'planned':
            reject('A board has already opened this lesson.')
        ShiftActivationChallenge.objects.filter(shift=shift, consumed_at__isnull=True).update(expires_at=timezone.now())
        shift.status = 'cancelled'
        shift.revision += 1
        shift.save(update_fields=['status','revision'])
