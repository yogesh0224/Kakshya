"""Institution curriculum. A subject links one real, independently secured class."""
from uuid import UUID

from django.shortcuts import get_object_or_404
from rest_framework.exceptions import ValidationError

from operations.models import AcademicSection, AcademicSubject, InstitutionMembership
from .models import Classroom, ClassMembership


def curriculum(org):
    grades = org.academic_grades.prefetch_related('sections__subjects__classroom')
    return {
        'revision': org.academic_revision,
        'grades': [{
            'id': grade.pk, 'name': grade.name,
            'sections': [{
                'id': section.pk, 'name': section.name, 'room': section.room,
                'subjects': [
                    {'id': sub.pk, 'name': sub.name, 'elective': sub.elective}
                    for sub in section.subjects.all() if sub.classroom.organization_id == org.pk
                ],
            } for section in grade.sections.all()],
        } for grade in grades],
    }


def reject(message):
    raise ValidationError({'detail': message})


def identifier(value):
    try:
        return UUID(str(value))
    except ValueError:
        reject('Choose a valid record.')


def identifiers(values):
    if not isinstance(values, list) or not 1 <= len(values) <= 100:
        reject('Select between 1 and 100 records.')
    return {identifier(value) for value in values}


def label(value, limit, optional=False):
    if not isinstance(value, str) or '\x00' in value:
        reject('Enter valid text.')
    value = ' '.join(value.split())
    if len(value) > limit or (not optional and not value):
        reject(f'Enter a name up to {limit} characters.')
    return value


def unique_name(rows, data, limit, exclude=None):
    name = label(data.get('name'), limit)
    if rows.exclude(pk=exclude).filter(name__iexact=name).exists():
        reject('That name is already in use here.')
    return name


def new_subject(org, section, name, elective, actor, classroom=None):
    if not classroom:
        classroom = Classroom.objects.create(
            name=f'{section.grade.name} · {section.name} · {name}', subject=name,
            institution=org.name, organization=org, created_by=actor,
        )
    return section.subjects.create(classroom=classroom, name=name, elective=elective)


def copy_subjects(org, sources, targets, actor):
    if len(sources) * len(targets) > 200:
        reject('Copy up to 200 subjects at once.')
    created = 0
    for section in targets:
        existing = {s.name.casefold() for s in section.subjects.all()}
        for sub in sources:
            if sub.name.casefold() not in existing:
                new_subject(org, section, sub.name, sub.elective, actor)
                created += 1
    if sources and not created:
        reject('All selected subjects already exist there.')
    return created


def lock_classes(org, data):
    # Same lock order as assignment and revocation. Never lock foreign classes.
    if data.get('action') not in ('link', 'enroll', 'rename_subject', 'set_type', 'unlink', 'copy'):
        return {}
    ids = identifiers(data.get('class_ids'))
    rows = Classroom.objects.select_for_update().filter(
        organization=org, pk__in=ids,
    ).order_by('pk')
    locked = {row.pk: row for row in rows}
    if set(locked) != ids:
        reject('Select classes from this institution.')
    if data['action'] != 'unlink' and any(
        row.operational_status != Classroom.OperationalStatus.ACTIVE for row in locked.values()
    ):
        reject('Only active classes can be changed.')
    return locked


def apply_change(org, actor, data, classes):
    """Called after staff verification inside an institution-locked transaction."""
    op = data.get('action')
    grades = org.academic_grades
    sections = AcademicSection.objects.filter(grade__institution=org).select_related('grade')
    if op == 'add_grade':
        return {'id': grades.create(name=unique_name(grades, data, 50)).pk}
    if op in ('edit_grade', 'delete_grade', 'add_section'):
        grade = get_object_or_404(grades, pk=identifier(data.get('grade')))
        if op == 'delete_grade':
            if grade.sections.exists():
                reject('Remove the sections first.')
            grade.delete()
            return {}
        if op == 'edit_grade':
            grade.name = unique_name(grades, data, 50, grade.pk)
            grade.save(update_fields=['name'])
            return {}
        section = grade.sections.create(
            name=unique_name(grade.sections, data, 50), room=label(data.get('room', ''), 60, True),
        )
        if data.get('source'):
            source = get_object_or_404(sections, pk=identifier(data['source']))
            copy_subjects(org, list(source.subjects.filter(
                classroom__organization=org, classroom__operational_status='active',
            )), [section], actor)
        return {'id': section.pk}

    section = get_object_or_404(sections, pk=identifier(data.get('section')))
    if op == 'delete_section':
        if section.subjects.exists():
            reject('Unlink the subjects first.')
        section.delete()
        return {'id': section.grade_id}
    if op == 'edit_section':
        section.name = unique_name(section.grade.sections, data, 50, section.pk)
        section.room = label(data.get('room', ''), 60, True)
        section.save(update_fields=['name', 'room'])
        return {}
    if op == 'add_subject':
        name = unique_name(section.subjects, data, 70)
        new_subject(org, section, name, False, actor)
        return {}
    if op == 'link':
        if AcademicSubject.objects.filter(pk__in=classes).exists():
            reject('A selected class already belongs to a section.')
        links = data.get('links')
        if not isinstance(links, list) or len(links) != len(classes):
            reject('Check the selected classes.')
        pending = classes.copy()
        for item in links:
            if not isinstance(item, dict):
                reject('Invalid class link.')
            classroom = pending.pop(identifier(item.get('id')), None)
            if not classroom:
                reject('Select each class once.')
            name = unique_name(section.subjects, item, 70)
            new_subject(org, section, name, item.get('elective') is True, actor, classroom)
        return {}

    rows = section.subjects.filter(pk__in=classes)
    if not classes or rows.count() != len(classes):
        reject('Choose subjects in this section.')
    if op == 'unlink':
        rows.delete()
        return {}
    if op == 'copy':
        ids = identifiers(data.get('targets'))
        targets = list(sections.filter(pk__in=ids).exclude(pk=section.pk).prefetch_related('subjects'))
        if len(targets) != len(ids):
            reject('Choose other sections in this institution.')
        return {'created': copy_subjects(org, list(rows), targets, actor)}
    if op == 'enroll':
        member = get_object_or_404(
            InstitutionMembership, pk=identifier(data.get('member')), institution=org,
            active=True, user__is_active=True, role=InstitutionMembership.Role.STUDENT,
        )
        for classroom in classes.values():
            link, _ = ClassMembership.objects.get_or_create(
                classroom=classroom, user=member.user, defaults={'role': ClassMembership.Role.STUDENT},
            )
            if link.role != 'student' or link.status != 'active':
                reject('Review the existing class assignment first.')
        return {}
    if len(classes) != 1:
        reject('Choose one subject.')
    sub = rows.get()
    if op == 'rename_subject':
        sub.name = unique_name(section.subjects, data, 70, sub.pk)
        sub.save(update_fields=['name'])
    elif op == 'set_type' and isinstance(data.get('elective'), bool):
        sub.elective = data['elective']
        sub.save(update_fields=['elective'])
    else:
        reject('Unknown academic change.')
    return {}
