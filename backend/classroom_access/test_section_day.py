"""A real section assignment through room approval, PIN, materials and handoff."""
from datetime import timedelta
from unittest.mock import patch
from django.test import TestCase, override_settings
from classrooms.models import Resource, ResourceAsset
from classrooms.planning import ZONE
from operations.models import AcademicGrade, AcademicSection, AcademicSubject, SectionOpening
from .models import ClassShift
from .section_shifts import ensure_section_day, shift_teacher
from . import test_teaching_handoff as fixtures


@override_settings(KAKSHYA_CLASSROOM_ACCESS_ENABLED=True, KAKSHYA_CLASSROOM_LOBBY_ENABLED=True)
class SectionDayTests(TestCase):
    fixture = fixtures.TeacherPinHandoffTests
    create_room = fixture.create_room
    pair = fixture.pair
    launch = fixture.launch
    _open = fixture._open
    _claim = fixture._claim
    _end = fixture._end

    def setUp(self):
        self.fixture.setUp(self)
        ClassShift.objects.all().delete()
        grade = AcademicGrade.objects.create(institution=self.org, name='BIT')
        self.section = AcademicSection.objects.create(grade=grade, name='Phoenix', room='202')
        AcademicSubject.objects.create(classroom=self.management, section=self.section, name='English')
        self.day = self.now.astimezone(ZONE).date()
        self.rev = 0
        self.early = self.now.astimezone(ZONE) - timedelta(hours=1)
        self.change('timings', periods=[['06:30', '07:10'], ['07:20', '08:20'], ['08:20', '09:00']])
        self.sid = str(self.management.pk)
        self.week = {f'6:{i}': {'subject': self.sid, 'teacher': str(t.pk)}
                     for i, t in enumerate([self.teacher, self.outsider])}
        self.change('draft', week=self.week)
        self.change('publish', week=self.week)
        self.project()

    def change(self, action, expected=200, **data):
        with patch('classrooms.planning.clock', return_value=self.early):
            response = self.manager.post(f'/api/institutions/{self.org.pk}/academics/', {
                'action': action, 'revision': self.rev, 'section': str(self.section.pk), **data
            }, format='json')
        self.assertEqual(response.status_code, expected, response.data)
        if expected == 200:
            self.rev += 1

    def project(self):
        self.org.refresh_from_db()
        ensure_section_day(institution=self.org, classroom=None, room=None, now=self.early)
        self.shift = ClassShift.objects.exclude(status='cancelled').earliest('opens_at')

    def entry(self, i, teacher):
        return dict(section=str(self.section.pk), slot=i, subject=self.sid, teachers=[str(teacher.pk)])

    def test_swap_extra_and_retime(self):
        self.assertEqual(self.shift.closes_at - self.shift.opens_at, timedelta(minutes=40))
        self.change('timings', expected=400, periods=[['06:00','07:30'], ['07:00','08:00']])
        self.change('timings', expected=400, periods=[['06:00','07:30']])
        self.change('exceptions', date=str(self.day), entries=[
            self.entry(0, self.outsider), self.entry(1, self.teacher), self.entry(2, self.teacher)])
        self.change('timings', periods=[['06:30', '07:15'], ['07:20', '08:20'], ['08:20', '09:00']])
        self.project()
        self.assertEqual(ClassShift.objects.exclude(status='cancelled').count(), 3)
        self.assertEqual(self.shift.closes_at - self.shift.opens_at, timedelta(minutes=45))
        self.assertTrue(shift_teacher(self.outsider, self.shift))
        self.assertFalse(shift_teacher(self.teacher, self.shift))
        self.assertEqual(SectionOpening.objects.filter(teachers__user=self.teacher, slot=2).count(), 1)

    def test_cover_pin_resources_memory(self):
        self.change('exceptions', absent=str(self.teacher.pk), date=str(self.day),
                    entries=[self.entry(0, self.outsider)])
        self.project()
        self.assertFalse(shift_teacher(self.teacher, self.shift))
        self.teacher = self.outsider
        self.phone.force_login(self.teacher)
        self.assertFalse(self.teacher.class_memberships.exists())
        for person in [self.teacher, self.coordinator]:
            Resource.objects.create(classroom=self.management, uploaded_by=person, kind='link',
                                    visibility='present-only', name=person.username,
                                    source_url='https://example.org/lesson')
        with patch('django.utils.timezone.now', return_value=self.now), self.captureOnCommitCallbacks(execute=True):
            self._open()
        with patch('django.utils.timezone.now', return_value=self.now):
            issued = self.phone.post('/api/classroom-access/teacher-daily-pin/', {}, format='json')
            self.assertEqual(issued.status_code, 200, issued.data)
            result = self._claim(self.shift, self.teacher, issued.data['pin'])
            self.assertEqual(result.status_code, 200, result.data)
            url = f'/api/classroom-access/shifts/{self.shift.pk}/teaching/materials/'
            response = self.board.get(url)
            self.assertEqual(response.status_code, 200, response.data)
            self.assertEqual([m['name'] for m in response.data['materials']], [self.teacher.username])
            done = self._end(self.shift)
            self.assertEqual(done.status_code, 201, done.data)
            self.assertTrue(done.data['memory_id'])
            self.assertEqual(self.board.get(url).status_code, 403)
            self.assertFalse(self.teacher.class_memberships.exists())

        # The same personal PIN works for a new scheduled lesson in this room.
        self.shift = ClassShift.objects.exclude(status='cancelled').latest('opens_at')
        self.now = self.shift.opens_at + timedelta(minutes=1)
        with patch('django.utils.timezone.now', return_value=self.now), self.captureOnCommitCallbacks(execute=True):
            self.launch()
        again = self._claim(self.shift, self.teacher, issued.data['pin'])
        self.assertEqual(again.status_code, 200, again.data)
        second = self._end(self.shift)
        self.assertEqual(second.status_code, 201, second.data)
        self.assertNotEqual(done.data['memory_id'], second.data['memory_id'])

    def test_overlapping_shifts_and_agenda(self):
        self.change('timings', periods=[
            ['06:30', '07:10', 'Morning'], ['07:20', '08:20', 'Morning'],
            ['07:05', '08:00', 'Lab']])
        self.change('exceptions', date=str(self.day), entries=[self.entry(2, self.teacher)], expected=400)
        self.phone.force_login(self.outsider)
        with patch('classrooms.agenda.clock', return_value=self.early):
            result = self.phone.get('/api/institution-routine/')
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual([(v['start'], v['end'], v['room']) for v in result.data['lessons']],
                         [('07:20', '08:20', '202')])
        self.assertTrue(result.data['can_teach'])
        with patch('classroom_access.teaching_services.nepal_day', return_value=self.day):
            directory = self.phone.get('/api/institutions/')
            self.assertTrue(directory.data['institutions'][0]['is_assigned_teacher'])
            home = self.phone.get(f'/api/institutions/{self.org.pk}/teacher-workspace/')
            self.assertEqual(home.status_code, 200, home.data)
            self.assertTrue(home.data['classes'][0]['scheduled_only'])
            self.assertEqual(len(home.data['agenda']), 1)
            self.assertEqual(len(home.data['shifts']), 1)
        self.assertFalse(self.outsider.class_memberships.exists())

    def test_no_in_progress_reassignment_or_stale_timing(self):
        self.early = self.now.astimezone(ZONE)
        self.change('publish', week={}, expected=400)
        self.change('timings', periods=[['06:30', '07:15'], ['07:20', '08:20']], expected=400)
        self.assertTrue(shift_teacher(self.teacher, self.shift))

    def test_scheduled_material_is_owned_and_present_only(self):
        self.phone.force_login(self.outsider)
        asset = ResourceAsset.objects.create(uploaded_by=self.outsider, original_name='lecture.pdf',
                                             file='test/lecture.pdf', kind='pdf')
        foreign = ResourceAsset.objects.create(uploaded_by=self.teacher, original_name='other.pdf',
                                               file='test/other.pdf', kind='pdf')

        def attach(klass, file):
            with patch('classrooms.agenda.clock', return_value=self.early):
                return self.phone.post(f'/api/institution-routine/{klass.pk}/materials/{file.pk}/')

        self.assertEqual(attach(self.science, asset).status_code, 403)
        self.assertEqual(attach(self.management, foreign).status_code, 404)
        self.assertEqual(attach(self.management, asset).status_code, 201)
        self.assertEqual(attach(self.management, asset).status_code, 200)
        self.assertEqual(Resource.objects.get(asset=asset).visibility, 'present-only')
        self.assertFalse(self.outsider.class_memberships.exists())
