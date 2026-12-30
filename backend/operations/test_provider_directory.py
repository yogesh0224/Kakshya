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

    def tutor_detail(self, tutor=None, actor=None, **params):
        from .tutor_views import AdminTutorDetailView
        request = APIRequestFactory().get("/", params)
        force_authenticate(request, user=actor or self.admin)
        return AdminTutorDetailView.as_view()(request, tutor_id=(tutor or self.tutors[0]).pk)

    def test_tutor_students_and_sessions_are_personal_only(self):
        tutor = self.tutors[0]
        learner = User.objects.create(username="learner")
        personal = Classroom.objects.create(name="Second", created_by=tutor)
        school = Classroom.objects.create(name="School", created_by=tutor, organization=self.org)
        for room in (personal, self.personal, school):
            ClassMembership.objects.create(user=learner, role="student", classroom=room)
            TeachingSession.objects.create(classroom=room, started_by=tutor, mode="classroom")
        ClassMembership.objects.create(user=self.tutors[1], role="student", classroom=personal, status="paused")
        info = self.tutor_detail().data
        self.assertEqual((info["classes"], info["students"], info["enrollments"], info["live"]), (2, 1, 2, 2))
        self.assertEqual(len(info["week"]), 7)
        self.assertEqual(sum(day["sessions"] for day in info["week"]), 2)
        data = self.tutor_detail(section="students", q="learner").data
        self.assertEqual((data["count"], data["results"][0]["classes"]), (1, 2))
        self.assertEqual(self.get(tutor=tutor.pk, student=learner.pk).data["count"], 2)
        self.assertEqual(self.get(tutor=tutor.pk, student=self.tutors[1].pk, enrollment="paused").data["count"], 1)
        self.assertEqual(self.get(student=learner.pk).status_code, 400)

    def test_tutor_plan_history_and_access(self):
        from datetime import timedelta
        from django.utils import timezone
        from .models import Subscription
        now = timezone.now()
        for user in self.tutors[:2]:
            Subscription.objects.create(user=user, plan="teacher_monthly", starts_at=now)
        Subscription.objects.create(user=self.tutors[0], plan="teacher_annual", starts_at=now + timedelta(days=1))
        self.assertEqual(self.tutor_detail().data["plan"]["plan"], "teacher_monthly")
        self.assertEqual(self.tutor_detail(section="plans").data["count"], 2)
        self.assertEqual(self.tutor_detail(tutor=self.tutors[1]).status_code, 404)
        self.assertEqual(self.tutor_detail(actor=self.tutors[0]).status_code, 403)
        self.assertEqual(self.tutor_detail(section="students", page=0).status_code, 400)

    def test_overview_separates_personal_and_institution_activity(self):
        from datetime import timedelta
        from django.utils import timezone
        from .models import Subscription
        from .views import AdminOverviewView
        tutor = self.tutors[0]
        student = User.objects.create(username="shared")
        room = Classroom.objects.create(name="Other", created_by=tutor)
        for item in (room, self.personal, self.org.classrooms.first()):
            ClassMembership.objects.create(classroom=item, user=student, role="student")
        TeachingSession.objects.create(classroom=room, started_by=tutor, mode="classroom")
        now = timezone.now()
        for delta in (3, 5, -1):
            Subscription.objects.create(user=tutor, starts_at=now - timedelta(days=10),
                                        ends_at=now + timedelta(days=delta), plan="teacher_monthly")
        Subscription.objects.create(institution=self.org, plan="institution", starts_at=now)
        request = APIRequestFactory().get("/")
        force_authenticate(request, user=self.admin)
        result = AdminOverviewView.as_view()(request).data
        self.assertEqual(result["totals"]["unique_students"], 1)
        self.assertEqual(result["totals"]["active_studentships"], 3)
        tutors, orgs = (result["portfolios"][key] for key in ("tutors", "institutions"))
        self.assertEqual((tutors["classes"], orgs["classes"]), (2, 300))
        self.assertEqual((tutors["students"], tutors["enrollments"], orgs["students"]), (1, 2, 1))
        self.assertEqual((tutors["live"], orgs["live"]), (1, 1))
        self.assertEqual((tutors["current"], tutors["expiring"], orgs["current"], orgs["expiring"]), (1, 1, 1, 0))
        self.assertEqual(self.get(directory="tutors", focus="expiring").data["count"], 1)
        self.assertEqual(self.get(directory="institutions", focus="expiring").data["count"], 0)
        for index, day in enumerate(result["activity"]):
            for metric in ("classes", "sessions"):
                self.assertEqual(day[metric], tutors["days"][index][metric] + orgs["days"][index][metric])

    def test_overview_compares_matching_nepal_days(self):
        from datetime import datetime, timedelta, timezone
        from .overview_analytics import overview_analytics
        now = datetime(2026, 1, 15, 18, 16, tzinfo=timezone.utc)
        session = TeachingSession.objects.first()
        TeachingSession.objects.filter(pk=session.pk).update(started_at=now - timedelta(days=7))
        with self.assertNumQueries(8):
            groups, days = overview_analytics(now)
        self.assertEqual(days[-1]["date"], "2026-01-16")
        self.assertEqual(groups["institutions"]["previous"]["sessions"], 1)
        TeachingSession.objects.filter(pk=session.pk).update(started_at=now - timedelta(days=7) + timedelta(seconds=1))
        self.assertEqual(overview_analytics(now)[0]["institutions"]["previous"]["sessions"], 0)

    def plans(self, target="user", **params):
        from .billing_views import AdminSubscriptionListCreateView
        request = APIRequestFactory().get("/", {"directory": "plans", "target_type": target, **params})
        force_authenticate(request, user=self.admin)
        return AdminSubscriptionListCreateView.as_view()(request)

    def test_plan_directory_bounds_and_scope(self):
        from datetime import timedelta
        from django.utils import timezone
        from .models import Subscription
        now = timezone.now()
        Subscription.objects.create(user=self.tutors[1], plan="teacher_annual", starts_at=now)
        Subscription.objects.bulk_create([
            Subscription(user=self.tutors[0], plan="teacher_monthly", starts_at=now, status="paused")
            for _ in range(301)])
        Subscription.objects.create(institution=self.org, plan="institution", starts_at=now,
                                    ends_at=now + timedelta(days=4), teacher_seats=60)
        self.assertEqual(self.plans(q="teacher1").data["count"], 1)
        self.assertEqual(len(self.plans(focus="paused", page=16).data["results"]), 1)
        with self.assertNumQueries(2):
            row = self.plans("institution", focus="expiring").data["results"][0]
        self.assertEqual(row["used"], 50)
        self.assertEqual(self.plans("bad").status_code, 400)
        self.assertEqual(self.plans(page=0).status_code, 400)

    def test_plan_terms_and_stale_edit(self):
        from datetime import timedelta
        from django.utils import timezone
        from .billing_views import AdminSubscriptionDetailView
        from .models import Subscription
        now = timezone.now()
        for start, end in [(-1, 3), (-3, 42), (-2, -1), (2, 9)]:
            plan = Subscription.objects.create(user=self.tutors[0], plan="pilot", status="trialing",
                starts_at=now + timedelta(days=start), ends_at=now + timedelta(days=end))
        data = self.plans(focus="expiring").data
        self.assertEqual(data["counts"], dict(all=4, current=2, expiring=1, trial=2,
                                              expired=1, scheduled=1, paused=0, canceled=0))
        self.assertTrue(data["results"][0]["overlap"])
        version = plan.updated_at.isoformat()
        for status, code in [("paused", 200), ("active", 409)]:
            request = APIRequestFactory().patch("/", {"status": status, "expected_updated_at": version}, format="json")
            force_authenticate(request, user=self.admin)
            self.assertEqual(AdminSubscriptionDetailView.as_view()(request, subscription_id=plan.pk).status_code, code)
