from django.test import TestCase
from rest_framework.test import APIRequestFactory, force_authenticate

from authenticate.models import User
from classrooms.models import Classroom, ClassMembership
from teaching.models import TeachingSession
from .models import Institution, InstitutionMembership
from .views import AdminClassListView


class DirectoryTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = User.objects.create(username="staff", is_staff=True)
        cls.org = Institution.objects.create(name="Academy", code="AC")
        cls.tutors = User.objects.bulk_create([
            User(username=f"teacher{i}", display_name=f"Teacher {i}") for i in range(50)])
        InstitutionMembership.objects.bulk_create([
            InstitutionMembership(institution=cls.org, user=u, role="teacher") for u in cls.tutors])
        rooms = Classroom.objects.bulk_create([
            Classroom(organization=cls.org, created_by=cls.admin, name=f"Science {i}") for i in range(300)])
        ClassMembership.objects.bulk_create([
            ClassMembership(classroom=c, role="teacher", status="active", user=cls.tutors[i // 6])
            for i, c in enumerate(rooms)])
        TeachingSession.objects.create(classroom=rooms[0], started_by=cls.tutors[0], mode="classroom")
        cls.personal = Classroom.objects.create(created_by=cls.tutors[0], institution="Academy", name="Private")

    def get(self, user=None, **params):
        request = APIRequestFactory().get("/", params)
        force_authenticate(request, user=user or self.admin)
        return AdminClassListView.as_view()(request)

    def test_portfolios(self):
        with self.assertNumQueries(2):
            row = self.get(directory="institutions", focus="live").data["results"][0]
        self.assertEqual((row["classes"], row["teachers"], row["live"]), (300, 50, 1))
        self.assertEqual(self.get(directory="institutions", focus="attention").data["count"], 1)
        self.assertEqual(self.get(directory="institutions", q="Teacher 49").data["count"], 1)
        data = self.get(directory="tutors").data
        self.assertEqual(data["count"], 1)
        self.assertEqual(data["results"][0]["classes"], 1)
        self.assertEqual(self.get(tutor=self.tutors[0].pk).data["results"][0]["id"], str(self.personal.pk))

    def test_assignments_and_pages(self):
        data = self.get(org=self.org.pk, q="Teacher 49").data
        self.assertEqual(data["count"], 6)
        self.assertEqual(data["results"][0]["teachers"], ["Teacher 49"])
        last = self.get(org=self.org.pk, page=15, limit=20).data
        self.assertEqual((last["count"], len(last["results"])), (300, 20))
        self.assertEqual(last["counts"]["live"], 1)

    def test_search_beyond_first_two_hundred(self):
        Institution.objects.bulk_create([
            Institution(name=f"Center {i:03}", code=f"C{i}") for i in range(220)])
        data = self.get(directory="institutions", limit=20, page=12).data
        self.assertEqual((data["count"], len(data["results"])), (221, 1))
        match = self.get(directory="institutions", q="C219", focus="empty").data
        self.assertEqual(match["results"][0]["code"], "C219")

    def test_scope_validation_and_permissions(self):
        self.assertEqual(self.get(org="wrong").status_code, 400)
        self.assertEqual(self.get(tutor=self.admin.pk, org=self.org.pk).status_code, 400)
        self.assertEqual(self.get(user=self.tutors[0], directory="tutors").status_code, 403)

    def detail(self, user=None, **params):
        from .billing_views import AdminInstitutionDetailView
        request = APIRequestFactory().get("/", params)
        force_authenticate(request, user=user or self.admin)
        return AdminInstitutionDetailView.as_view()(request, institution_id=self.org.pk)

    def test_detail_and_scoped_rosters(self):
        student = User.objects.create(username="student")
        membership = InstitutionMembership.objects.create(user=student, institution=self.org, role="student")
        for room in [self.personal, *self.org.classrooms.all()[:2]]:
            ClassMembership.objects.create(user=student, classroom=room, role="student")
        data = self.detail().data
        self.assertEqual((data["classes"], data["student_count"], data["teacher_count"]), (300, 1, 50))
        self.assertEqual((data["unstaffed"], data["live"]), (0, 1))
        self.assertEqual(self.detail(role="student").data["results"][0]["classes"], 2)
        self.assertEqual(self.get(org=self.org.pk, member=membership.pk).data["count"], 2)
        other = Institution.objects.create(name="Other", code="OT")
        self.assertEqual(self.get(org=other.pk, member=membership.pk).status_code, 404)
        self.assertEqual(self.detail(user=student, role="teacher").status_code, 403)
        self.assertEqual(self.detail(role="owner").status_code, 400)

    def test_teacher_pagination_and_unstaffed(self):
        Classroom.objects.create(name="New class", created_by=self.admin, organization=self.org)
        self.assertEqual(self.detail().data["unstaffed"], 1)
        self.assertEqual(self.get(org=self.org.pk, unstaffed=1).data["count"], 1)
        self.assertEqual(self.detail(role="teacher", focus="unassigned").data["count"], 0)
        with self.assertNumQueries(3):
            teachers = self.detail(role="teacher", page=3).data
        self.assertEqual(len(teachers["results"]), 10)
        self.assertEqual(self.detail(role="teacher", q="teacher49").data["results"][0]["classes"], 6)
