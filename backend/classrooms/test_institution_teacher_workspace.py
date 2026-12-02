"""Institution-only teacher navigation is isolated from independent teaching.

Run with Django's *isolated test database* only. Never against live PostgreSQL.
"""
from rest_framework.test import APITestCase
from authenticate.models import TeachingEntitlement, User
from classrooms.models import Classroom, ClassMembership
from operations.models import Institution, InstitutionMembership


class InstitutionTeacherWorkspaceTests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(username="it-owner", email="it-owner@example.test", password="Safe-Test-01!")
        self.teacher = User.objects.create_user(username="it-teacher", email="it-teacher@example.test", password="Safe-Test-02!")
        self.outsider = User.objects.create_user(username="independent-teacher", email="independent-teacher@example.test", password="Safe-Test-03!")
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        TeachingEntitlement.objects.create(user=self.outsider, enabled=True)
        self.org = Institution.objects.create(
            name="Everest Academy", code="TEACHER-ORG-TEST", created_by=self.owner,
        )
        InstitutionMembership.objects.create(
            institution=self.org, user=self.owner, active=True, role="owner",
        )
        InstitutionMembership.objects.create(
            institution=self.org, user=self.teacher, active=True, role="teacher",
        )
        self.assigned = Classroom.objects.create(
            name="SM87", subject="Chemistry", institution=self.org.name,
            organization=self.org, created_by=self.owner,
        )
        self.unassigned = Classroom.objects.create(
            name="Private class", subject="Biology", institution=self.org.name,
            organization=self.org, created_by=self.owner,
        )
        ClassMembership.objects.create(
            classroom=self.assigned, user=self.teacher,
            role=ClassMembership.Role.TEACHER, status=ClassMembership.Status.ACTIVE,
        )

    def path(self):
        return f"/api/institutions/{self.org.pk}/teacher-workspace/"

    def test_only_assigned_teacher_sees_named_institution_and_their_classes(self):
        self.client.force_login(self.teacher)
        listed = self.client.get("/api/institutions/")
        self.assertEqual(listed.status_code, 200)
        self.assertEqual([x["name"] for x in listed.data["institutions"]], ["Everest Academy"])
        self.assertEqual(listed.data["institutions"][0]["role"], "teacher")
        response = self.client.get(self.path())
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["display_name"], "Everest Academy")
        self.assertEqual([x["name"] for x in response.data["classes"]], ["SM87"])
        self.assertEqual(response.data["pin_status"], "not_issued")
        self.assertEqual(response.data["teacher_id"], str(self.teacher.pk))
        self.assertEqual(response.data["agenda"], [])
        self.assertEqual(response["Cache-Control"], "private, no-store")
        self.assertEqual(response["X-Content-Type-Options"], "nosniff")
        self.assertEqual(listed["Cache-Control"], "private, no-store")
        self.assertFalse(response.data["pin_delivery_available"])
        self.assertFalse(response.data["uploads_on_classroom_board"])
        self.assertNotIn("Private class", str(response.data))
        self.assertNotIn("pin_verifier", str(response.data))
        self.assertNotIn("resource", str(response.data))

    def test_teacher_has_no_institution_admin_access(self):
        self.client.force_login(self.teacher)
        self.assertEqual(
            self.client.get(f"/api/institutions/{self.org.pk}/").status_code,
            403,
        )
        self.assertEqual(
            self.client.post(f"/api/institutions/{self.org.pk}/members/",
                             {"role": "teacher", "name": "Other"}, format="json").status_code,
            403,
        )

    def test_independent_teacher_is_unaffected(self):
        self.client.force_login(self.outsider)
        listed = self.client.get("/api/institutions/")
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(listed.data["institutions"], [])
        self.assertEqual(self.client.get(self.path()).status_code, 403)

    def test_assigned_owner_who_teaches_sees_both_admin_and_named_teacher_workspace(self):
        TeachingEntitlement.objects.create(user=self.owner, enabled=True)
        ClassMembership.objects.create(
            classroom=self.assigned, user=self.owner,
            role=ClassMembership.Role.TEACHER, status=ClassMembership.Status.ACTIVE,
        )
        self.client.force_login(self.owner)
        listing = self.client.get("/api/institutions/")
        self.assertEqual(listing.status_code, 200)
        self.assertEqual(listing.data["institutions"][0]["role"], "owner")
        self.assertTrue(listing.data["institutions"][0]["is_assigned_teacher"])
        self.assertEqual(self.client.get(self.path()).status_code, 200)
        self.assertEqual(
            self.client.get(f"/api/institutions/{self.org.pk}/").status_code, 200,
        )

    def test_inactive_or_unassigned_membership_loses_workspace(self):
        self.client.force_login(self.teacher)
        ClassMembership.objects.filter(
            classroom=self.assigned, user=self.teacher,
        ).update(status=ClassMembership.Status.PAUSED)
        self.assertEqual(self.client.get(self.path()).status_code, 403)
        self.assertEqual(self.client.get("/api/institutions/").data["institutions"], [])

    def test_inactive_institution_membership_loses_workspace(self):
        self.client.force_login(self.teacher)
        InstitutionMembership.objects.filter(
            institution=self.org, user=self.teacher,
        ).update(active=False)
        self.assertEqual(self.client.get(self.path()).status_code, 403)
        self.assertEqual(self.client.get("/api/institutions/").data["institutions"], [])

    def test_teacher_without_teaching_entitlement_has_no_workspace_navigation(self):
        self.client.force_login(self.teacher)
        TeachingEntitlement.objects.filter(user=self.teacher).update(enabled=False)
        response = self.client.get("/api/institutions/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["institutions"], [])
        self.assertEqual(self.client.get(self.path()).status_code, 403)

    def test_personal_auth_is_mandatory(self):
        self.assertIn(self.client.get(self.path()).status_code, (401, 403))
