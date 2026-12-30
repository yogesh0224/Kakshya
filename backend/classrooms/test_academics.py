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
