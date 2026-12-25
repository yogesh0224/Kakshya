"""API privacy boundaries with disposable identities, never real user data."""
from django.core.cache import cache
from django.test import override_settings
from rest_framework.test import APITestCase, APIClient

from authenticate.models import User, TeachingEntitlement
from operations.models import Institution, InstitutionMembership
from .models import Classroom, ClassMembership, ClassAnnouncement


@override_settings(KAKSHYA_CLASSROOM_ACCESS_ENABLED=True, KAKSHYA_CLASSROOM_LOBBY_ENABLED=True)
class BrowserResponsePrivacyTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        def account(tag, name):
            return User.objects.create_user(username=f"private-login-{tag}",
                email=f"private-login-{tag}@example.test", phone=f"private-phone-{tag}",
                institution=f"private-employer-{tag}", display_name=name, password="Fixture-Only-42!" )
        cls.teacher = account("teacher", "")
        cls.student = account("student", "Learner")
        cls.owner = account("owner", "Owner")
        cls.other_owner = account("other", "Other owner")
        for u in (cls.teacher, cls.owner, cls.other_owner):
            TeachingEntitlement.objects.create(user=u, enabled=True)
        cls.org = Institution.objects.create(name="Privacy School", code="PRIVACY-A", created_by=cls.owner)
        other_org = Institution.objects.create(name="Other School", code="PRIVACY-B", created_by=cls.other_owner)
        for org, user, role in ((cls.org, cls.owner, "owner"), (cls.org, cls.teacher, "teacher"),
                                (cls.org, cls.student, "student"), (other_org, cls.other_owner, "owner")):
            InstitutionMembership.objects.create(institution=org, user=user, role=role)
        cls.managed = Classroom.objects.create(name="Managed", organization=cls.org, created_by=cls.owner)
        cls.personal = Classroom.objects.create(name="Personal", created_by=cls.teacher)
        for klass in (cls.managed, cls.personal):
            ClassMembership.objects.create(classroom=klass, user=cls.teacher, role="teacher")
            ClassMembership.objects.create(classroom=klass, user=cls.student, role="student")
            ClassAnnouncement.objects.create(classroom=klass, posted_by=cls.teacher, text="Bring notes")

    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)

    def as_user(self, user=None):
        client = APIClient()
        if user is not None:
            client.force_login(user)
        return client

    def assert_private(self, response, user, *, allowed_status=(200,)):
        self.assertIn(response.status_code, allowed_status)
        self.assertIn("no-store", response["Cache-Control"])
        body = response.content.decode()
        for secret in (user.username, user.email, user.phone, user.institution, user.password,
                       str(user.board_credential_epoch)):
            self.assertNotIn(secret, body)

    def test_own_profile_and_cross_account_boundary(self):
        for user in (self.student, self.teacher, self.owner, self.other_owner):
            client = self.as_user(user)
            own = client.get(f"/api/auth/me/?user_id={self.teacher.pk}")
            self.assertEqual(own.status_code, 200)
            self.assertEqual(own.data["id"], str(user.pk))
            self.assertEqual(own.data["email"], user.email)
            self.assertIn("no-store", own["Cache-Control"])
            self.assertNotIn(user.password, own.content.decode())
            self.assertNotIn(str(user.board_credential_epoch), own.content.decode())
            if user != self.teacher:
                self.assert_private(own, self.teacher)
            self.assert_private(client.get(f"/api/admin/users/{self.teacher.pk}/"), self.teacher, allowed_status=(403,))
        self.assert_private(self.as_user().get("/api/auth/me/"), self.teacher, allowed_status=(401,403))
        client = self.as_user(self.teacher)
        self.assertEqual(client.post("/api/auth/logout/").status_code, 204)
        self.assert_private(client.get("/api/auth/me/"), self.teacher, allowed_status=(401,403))

    def test_class_and_institution_scope(self):
        public = self.as_user().get(f"/api/classes/lookup/?code={self.personal.class_code}")
        self.assertEqual(set(public.data), {"id", "name", "subject", "class_code"})
        self.assert_private(public, self.teacher)
        learner = self.as_user(self.student)
        self.assert_private(learner.get("/api/classes/"), self.teacher)
        for klass in (self.managed, self.personal):
            root = f"/api/classes/{klass.pk}/"
            self.assert_private(learner.get(root), self.teacher)
            self.assert_private(learner.get(root + "announcements/"), self.teacher)
            self.assert_private(learner.get(root + "memberships/"), self.teacher, allowed_status=(403,))
            self.assert_private(self.as_user(self.other_owner).get(root), self.teacher, allowed_status=(403,))
            self.assert_private(self.as_user(self.teacher).get(root + "memberships/"), self.student)
        overview = f"/api/institutions/{self.org.pk}/"
        for user in (None, self.student, self.teacher, self.other_owner):
            self.assert_private(self.as_user(user).get(overview), self.teacher, allowed_status=(401,403))
        owner = self.as_user(self.owner).get(overview)
        self.assertEqual(owner.status_code, 200)
        self.assertIn(self.teacher.email, owner.content.decode())  # directory is an authorized operation
        self.assertNotIn(self.teacher.phone, owner.content.decode())
        self.assertNotIn(self.teacher.password, owner.content.decode())
        self.assertNotIn(self.other_owner.email, owner.content.decode())
        self.assert_private(self.as_user(self.teacher).get(overview + "teacher-workspace/"), self.student)
