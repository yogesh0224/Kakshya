from rest_framework.test import APITestCase

from authenticate.models import User
from operations.models import AcademicGrade, AcademicSubject, Institution, InstitutionMembership
from .models import Classroom, ClassMembership


class AcademicWorkspaceTests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(username="owner", email="owner@example.org", display_name="Owner")
        self.org = Institution.objects.create(name="School", code="ONE")
        self.other = Institution.objects.create(name="Other", code="TWO")
        self.staff = InstitutionMembership.objects.create(institution=self.org, user=self.owner, role="owner")
        self.client.force_authenticate(self.owner)
        self.root = f"/api/institutions/{self.org.pk}/"
        self.revision = 0

    def change(self, action, expected=200, **fields):
        response = self.client.post(self.root + "academics/", {
            "action": action, "revision": self.revision, **fields,
        }, format="json")
        self.assertEqual(response.status_code, expected, response.data)
        if expected == 200:
            self.revision += 1
            self.assertEqual(response.data["revision"], self.revision)
        return response.json()

    def section(self):
        grade = self.change("add_grade", name="Grade 11")["id"]
        return self.change("add_section", grade=grade, name="A")["id"]

    def test_copy_unlink_and_student_roster(self):
        section = self.section()
        self.change("add_subject", section=section, name="Physics")
        self.change("add_subject", section=section, name=" physics ", expected=400)
        original = AcademicSubject.objects.get()
        student = User.objects.create_user(username="learner", email="learner@example.org", display_name="Student")
        member = InstitutionMembership.objects.create(user=student, institution=self.org, role="student")
        args = {"section": section, "class_ids": [str(original.pk)]}
        self.change("enroll", member=str(member.pk), **args)
        self.change("enroll", member=str(self.staff.pk), expected=404, **args)
        target = self.change("add_section", grade=str(original.section.grade_id), name="B")["id"]
        self.change("set_type", elective=True, **args)
        self.change("copy", targets=[target], **args)
        clone = AcademicSubject.objects.get(section_id=target)
        self.assertTrue(clone.elective)
        self.assertFalse(clone.classroom.memberships.exists())
        self.assertNotEqual(clone.pk, original.pk)
        response = self.client.get(self.root)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()["academics"]["grades"][0]["sections"]), 2)
        self.change("delete_section", section=section, expected=400)
        self.change("unlink", **args)
        self.assertTrue(ClassMembership.objects.filter(classroom_id=original.pk, user=student).exists())
        self.change("link", links=[{"id": str(original.pk), "name": "Physics"}], **args)
        self.assertEqual(AcademicSubject.objects.get(pk=original.pk).section_id, original.section_id)

    def test_cross_institution_and_stale_edits(self):
        section = self.section()
        foreign = AcademicGrade.objects.create(institution=self.other, name="Foreign")
        self.change("add_section", grade=str(foreign.pk), name="X", expected=404)
        classroom = Classroom.objects.create(name="Music", organization=self.other, created_by=self.owner)
        self.change("link", section=section, class_ids=[str(classroom.pk)], expected=400)
        self.change("edit_section", section=section, name="B", revision=0, expected=409)
        self.staff.role = "teacher"
        self.staff.save()
        self.change("delete_section", section=section, expected=403)
        self.assertEqual(self.org.academic_grades.get().sections.get().name, "A")

    def test_partial_write_rolls_back(self):
        section = self.section()
        ids = [str(Classroom.objects.create(
            name=name, organization=self.org, created_by=self.owner,
        ).pk) for name in ("Music", "Art")]
        self.change("link", section=section, class_ids=ids,
                    links=[{"id": i, "name": "Music"} for i in ids], expected=400)
        self.assertFalse(AcademicSubject.objects.exists())


    def test_section_roster_tracks_core_but_preserves_direct_grants(self):
        section = self.section()
        self.change('add_subject', section=section, name='English')
        original = AcademicSubject.objects.get()
        student = User.objects.create_user(username='reader', email='reader@example.org')
        self.org.memberships.create(user=student, role='student')
        direct = ClassMembership.objects.create(classroom=original.classroom, user=student, role='student')
        self.change('roster', section=section, members=[str(student.pk)], new=[
            {'name': 'Student One', 'login': 'student-one'},
            {'name': 'Student Two', 'login': 'student-two'},
        ])
        self.change('add_subject', section=section, name='Science')
        self.assertEqual(student.class_memberships.count(), 2)
        self.assertEqual(ClassMembership.objects.filter(role='student').count(), 6)
        self.change('roster', section=section, members=[str(student.pk)], remove=True)
        self.assertEqual(student.class_memberships.get(), direct)
        self.assertTrue(User.objects.get(username='student-one').must_change_password)

    def test_one_day_cover_is_not_a_class_grant(self):
        from datetime import timedelta
        from authenticate.models import TeachingEntitlement
        from operations.models import AcademicPlan
        from .planning import clock, slot_data, subjects_for
        from .notification_api import real_classroom_events

        section = self.section()
        self.change('add_subject', section=section, name='Math')
        sub = AcademicSubject.objects.get()
        teachers = []
        for name in ('regular', 'cover'):
            teacher = User.objects.create_user(username=name, email=name+'@example.org')
            TeachingEntitlement.objects.create(user=teacher, enabled=True)
            self.org.memberships.create(user=teacher, role='teacher')
            teachers.append(str(teacher.pk))
        day = clock().date() + timedelta(days=1)
        self.change('allocate', class_ids=[str(sub.pk)], teacher=teachers[0])
        week = {f'{day.weekday()}:0': str(sub.pk)}
        self.change('draft', section=section, week=week)
        self.assertFalse(AcademicPlan.objects.get().week)
        self.change('publish', section=section, week=week)
        self.change('exceptions', date=str(day), entries=[{
            'section': section, 'slot': 0, 'subject': str(sub.pk), 'teachers': teachers[1:],
        }])
        plan, subjects = AcademicPlan.objects.get(), subjects_for(self.org)
        self.assertEqual(slot_data(plan, subjects, day, 0)['teachers'], teachers[1:])
        self.assertEqual(slot_data(plan, subjects, day + timedelta(days=7), 0)['teachers'], teachers[:1])
        self.assertFalse(teacher.class_memberships.exists())
        self.assertEqual(real_classroom_events(teacher)[0]['title'], 'Routine changed')
        other = self.change('add_section', grade=str(sub.section.grade_id), name='B')['id']
        self.change('add_subject', section=other, name='English')
        english = str(AcademicSubject.objects.get(section_id=other).pk)
        self.change('allocate', class_ids=[english], teacher=teachers[0])
        self.change('publish', section=other, week={f'{day.weekday()}:0': english}, expected=400)
        self.assertFalse(AcademicPlan.objects.filter(section_id=other).exists())
