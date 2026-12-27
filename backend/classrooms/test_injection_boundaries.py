"""Non-destructive query input regressions, using Django's disposable test DB."""
from urllib.parse import quote

from django.contrib.auth import SESSION_KEY
from django.core.cache import cache
from django.test import override_settings
from rest_framework.test import APIClient, APITestCase

from authenticate.models import TeachingEntitlement, User
from classrooms.models import Classroom, ClassMembership

PASSWORD = "Synthetic-Injection-QA-71!"
# Non-destructive metacharacter and predicate-shaped probes. Never run SQL
# commands or write anything outside Django's test database.
PROBES = ("'", '"', "QA' OR '1'='1", "QA--", "QA/*marker*/", "QA;SELECT 1", "%_")
LITERAL = "QA O'Connor 100%_literal"


@override_settings(CACHES={
    "default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache",
                "LOCATION": "kakshya-injection-unit-regression"},
})
class InjectionBoundaryTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.teacher = User.objects.create_user(
            username="qa-teacher", email="qa-teacher@example.test",
            display_name=LITERAL, password=PASSWORD,
        )
        TeachingEntitlement.objects.create(
            user=cls.teacher, enabled=True, personal_class_creation_allowed=True,
        )
        cls.student = User.objects.create_user(
            username="qa-student", email="qa-student@example.test",
            display_name="QA OConnor 100XXliteral", password=PASSWORD,
        )
        cls.admin = User.objects.create_user(
            username="qa-admin", email="qa-admin@example.test",
            is_staff=True, password=PASSWORD,
        )
        cls.classroom = Classroom.objects.create(
            name=LITERAL, subject="Synthetic query tests", created_by=cls.teacher,
        )
        cls.other_class = Classroom.objects.create(
            name="QA OConnor 100XXliteral", created_by=cls.admin,
        )
        ClassMembership.objects.create(
            classroom=cls.classroom, user=cls.teacher, role=ClassMembership.Role.TEACHER,
        )
        ClassMembership.objects.create(
            classroom=cls.classroom, user=cls.student, role=ClassMembership.Role.STUDENT,
        )

    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)

    def assert_no_db_error(self, response):
        self.assertLess(response.status_code, 500)
        if "application/json" in response.get("Content-Type", ""):
            body = response.content.decode("utf-8", errors="replace").lower()
            for marker in ("syntax error at or near", "psycopg.errors", "django.db.utils",
                           "traceback (most recent call last)", "sqlstate"):
                self.assertNotIn(marker, body)

    def test_login_treats_predicate_shaped_identifiers_as_data(self):
        client = APIClient()
        baseline = client.post("/api/auth/login/", {
            "identifier": "qa-unknown@example.test", "password": PASSWORD,
        }, format="json")
        self.assertEqual(baseline.status_code, 400)
        for value in PROBES:
            with self.subTest(value=value):
                response = client.post("/api/auth/login/", {
                    "identifier": value, "password": PASSWORD,
                }, format="json")
                self.assert_no_db_error(response)
                self.assertEqual((response.status_code, response.data),
                                 (baseline.status_code, baseline.data))
                self.assertNotIn(SESSION_KEY, client.session)
        # Positive control: same code path logs in an actual known account.
        response = client.post("/api/auth/login/", {
            "identifier": self.teacher.email, "password": PASSWORD,
        }, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(str(client.session[SESSION_KEY]), str(self.teacher.pk))

    def test_password_metacharacters_do_not_authenticate(self):
        for value in PROBES:
            with self.subTest(value=value):
                client = APIClient()
                response = client.post("/api/auth/login/", {
                    "identifier": self.teacher.email, "password": value,
                }, format="json")
                self.assert_no_db_error(response)
                self.assertEqual(response.status_code, 400)
                self.assertNotIn(SESSION_KEY, client.session)
        self.teacher.refresh_from_db()
        self.assertTrue(self.teacher.check_password(PASSWORD))

    def test_class_lookup_never_expands_to_other_classes(self):
        client = APIClient()
        for value in PROBES:
            with self.subTest(value=value):
                response = client.get("/api/classes/lookup/", {"code": value})
                self.assert_no_db_error(response)
                self.assertIn(response.status_code, (400, 404))
        response = client.get("/api/classes/lookup/", {"code": self.classroom.class_code})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["id"], str(self.classroom.pk))
        self.assertEqual(set(response.data), {"id", "name", "subject", "class_code"})

    def test_staff_search_is_literal_and_does_not_expand_wildcards(self):
        self.client.force_login(self.admin)
        for endpoint, expected in (
            ("/api/admin/users/", self.teacher.pk),
            ("/api/admin/classes/", self.classroom.pk),
        ):
            with self.subTest(endpoint=endpoint):
                for value in ("100%_literal", LITERAL):
                    response = self.client.get(endpoint, {"q":value})
                    self.assert_no_db_error(response)
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(response.data["count"], 1)
                    self.assertEqual(str(response.data["results"][0]["id"]), str(expected))
                response = self.client.get(endpoint, {"q":"QA' OR '1'='1"})
                self.assert_no_db_error(response)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.data["count"], 0)
                self.assertEqual(response.data["results"], [])

    def test_unprivileged_search_and_class_identifiers_are_denied(self):
        self.client.force_login(self.student)
        for endpoint in ("/api/admin/users/", "/api/admin/classes/"):
            response = self.client.get(endpoint, {"q": "100%_literal"})
            self.assert_no_db_error(response)
            self.assertEqual(response.status_code, 403)
        for path in (
            f"/api/classes/{self.other_class.pk}/",
            f"/api/classes/{self.other_class.pk}/memories/",
        ):
            response = self.client.get(path)
            self.assert_no_db_error(response)
            self.assertIn(response.status_code, (403, 404))
        for value in PROBES:
            response = self.client.get(f"/api/classes/{quote(value,safe='')}/")
            self.assert_no_db_error(response)
            self.assertIn(response.status_code, (400, 404))

    def test_history_pagination_rejects_non_numeric_input(self):
        self.client.force_login(self.teacher)
        path = f"/api/classes/{self.classroom.pk}/memories/"
        for field in ("page", "limit"):
            for value in PROBES:
                with self.subTest(field=field,value=value):
                    response = self.client.get(path, {"view":"summary",field:value})
                    self.assert_no_db_error(response)
                    self.assertEqual(response.status_code, 400)
        response = self.client.get(path, {"view":"summary","page":1,"limit":10})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["results"], [])

    def test_class_name_metacharacters_round_trip_as_data(self):
        self.client.force_login(self.teacher)
        original_count = Classroom.objects.count()
        name = "QA lesson 'quoted'; SELECT 1 -- literal title"
        response = self.client.post("/api/classes/", {"name":name}, format="json")
        self.assert_no_db_error(response)
        self.assertEqual(response.status_code, 201)
        self.assertEqual(Classroom.objects.count(), original_count+1)
        created = Classroom.objects.get(pk=response.data["id"])
        self.assertEqual(created.name, name)
        self.assertEqual(created.created_by_id, self.teacher.pk)
        self.assertTrue(Classroom.objects.filter(pk=self.other_class.pk).exists())
