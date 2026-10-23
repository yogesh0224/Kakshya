"""Institution onboarding, isolation and Class Memory oversight regression tests."""
from datetime import timedelta

from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from authenticate.models import TeachingEntitlement, User
from classrooms.models import Classroom, ClassMembership
from operations.models import Institution, InstitutionMembership, Subscription
from teaching.models import ClassMemory, TeachingSession


class InstitutionWorkspaceTests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            username="institute-owner", email="owner@everest.example",
            display_name="School Owner", password="Correct-Horse-71!",
        )
        TeachingEntitlement.objects.create(user=self.owner, enabled=True)
        self.outsider = User.objects.create_user(
            username="outsider", email="other@example.test",
            display_name="Unrelated Student", password="Correct-Horse-71!",
        )
        self.client.force_login(self.owner)

    def create_org(self):
        result = self.client.post("/api/institutions/", {"name": "Everest Academy"}, format="json")
        self.assertEqual(result.status_code, status.HTTP_201_CREATED, result.data)
        return result.data["id"]

    def create_managed(self, org_id, role, suffix):
        result = self.client.post(f"/api/institutions/{org_id}/members/", {
            "name": suffix.title() + " Person",
            "email": suffix + "@everest.example",
            "role": role,
        }, format="json")
        self.assertEqual(result.status_code, status.HTTP_201_CREATED, result.data)
        self.assertTrue(result.data["temporary_password"])
        user = User.objects.get(id=result.data["id"])
        self.assertTrue(user.must_change_password)
        self.assertTrue(user.check_password(result.data["temporary_password"]))
        return result.data, user

    def test_org_creation_requires_preapproved_teaching_access(self):
        self.client.force_login(self.outsider)
        denied = self.client.post("/api/institutions/", {"name": "Forged school"}, format="json")
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(Institution.objects.count(), 0)
        self.client.force_login(self.owner)
        org_id = self.create_org()
        self.assertTrue(InstitutionMembership.objects.filter(
            institution_id=org_id, user=self.owner,
            role=InstitutionMembership.Role.OWNER, active=True,
        ).exists())

    def test_school_account_creation_assignment_and_actual_lesson_history(self):
        org_id = self.create_org()
        teacher, teacher_user = self.create_managed(org_id, "teacher", "chemistry-teacher")
        student, student_user = self.create_managed(org_id, "student", "chemistry-student")
        coord, coordinator_user = self.create_managed(org_id, "coordinator", "academic-coordinator")
        self.assertTrue(TeachingEntitlement.objects.filter(
            user=teacher_user, enabled=True,
        ).exists())
        self.assertFalse(TeachingEntitlement.objects.get(
            user=teacher_user,
        ).personal_class_creation_allowed)
        self.assertFalse(TeachingEntitlement.objects.filter(
            user=student_user, enabled=True,
        ).exists())

        created = self.client.post(f"/api/institutions/{org_id}/classes/", {
            "name": "Grade 10 A", "subject": "Science",
        }, format="json")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        class_id = created.data["id"]
        classroom = Classroom.objects.get(id=class_id)
        self.assertEqual(str(classroom.organization_id), org_id)
        self.assertFalse(ClassMembership.objects.filter(
            classroom=classroom, user=self.owner,
        ).exists(), "A principal must not silently get teaching privileges")

        for record in (teacher, student):
            assignment = self.client.post(
                f"/api/institutions/{org_id}/classes/{class_id}/assignments/",
                {"membership_id": record["membership_id"]}, format="json",
            )
            self.assertEqual(assignment.status_code, status.HTTP_201_CREATED)
        self.assertTrue(ClassMembership.objects.filter(
            classroom=classroom, user=teacher_user,
            role=ClassMembership.Role.TEACHER, status=ClassMembership.Status.ACTIVE,
        ).exists())
        self.assertTrue(ClassMembership.objects.filter(
            classroom=classroom, user=student_user,
            role=ClassMembership.Role.STUDENT, status=ClassMembership.Status.ACTIVE,
        ).exists())
        unassign = self.client.delete(
            f"/api/institutions/{org_id}/classes/{class_id}/assignments/{student['membership_id']}/"
        )
        self.assertEqual(unassign.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(ClassMembership.objects.filter(
            classroom=classroom, user=student_user,
        ).exists())
        reassign = self.client.post(
            f"/api/institutions/{org_id}/classes/{class_id}/assignments/",
            {"membership_id": student["membership_id"]}, format="json",
        )
        self.assertEqual(reassign.status_code, status.HTTP_201_CREATED)

        ended = timezone.now()
        session = TeachingSession.objects.create(
            classroom=classroom, started_by=teacher_user,
            mode=TeachingSession.Mode.CLASSROOM,
            status=TeachingSession.Status.ENDED, ended_at=ended,
        )
        memory = ClassMemory.objects.create(
            classroom=classroom, session=session, committed_by=teacher_user,
            title="Chemical reactions",
            snapshot={"trace": [
                {"kind": "resource", "resource": {
                    "id": "doc1", "name": "Chemistry Lecture.pdf", "kind": "pdf", "position": 3,
                }},
                {"kind": "whiteboard", "whiteboard": {"name": "Reaction diagram"}},
            ]},
        )
        overview = self.client.get(f"/api/institutions/{org_id}/")
        self.assertEqual(overview.status_code, status.HTTP_200_OK)
        self.assertEqual(overview.data["lessons"][0]["teacher"]["id"], str(teacher_user.id))
        self.assertEqual(overview.data["lessons"][0]["materials"][0]["name"], "Chemistry Lecture.pdf")
        self.assertEqual(overview.data["lessons"][0]["moment_count"], 2)

        self.client.force_login(coordinator_user)
        # Institution-created accounts cannot use regular APIs until changing
        # their one-time password. Exercise the real forced-change endpoint.
        blocked = self.client.get(f"/api/institutions/{org_id}/")
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(blocked.json().get("code"), "password_change_required")
        changed = self.client.post("/api/auth/change-password/", {
            "current_password": coord["temporary_password"],
            "new_password": "New-Coordinator-Horse-92!",
        }, format="json")
        self.assertEqual(changed.status_code, status.HTTP_200_OK)
        detail = self.client.get(f"/api/institutions/{org_id}/memories/{memory.id}/")
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(detail.data["timeline"][1]["name"], "Reaction diagram")
        self.assertNotIn("snapshot", detail.data)
        # Coordinators see institution teaching records without receiving the
        # teacher role or original private file endpoints.
        self.assertEqual(self.client.get(
            f"/api/memories/{memory.id}/",
        ).status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(ClassMembership.objects.filter(
            classroom=classroom, user=coordinator_user,
        ).exists())

        self.client.force_login(student_user)
        student_changed = self.client.post("/api/auth/change-password/", {
            "current_password": student["temporary_password"],
            "new_password": "New-Student-Horse-94!",
        }, format="json")
        self.assertEqual(student_changed.status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get(
            f"/api/institutions/{org_id}/",
        ).status_code, status.HTTP_403_FORBIDDEN)
        self.client.force_login(self.outsider)
        self.assertEqual(self.client.get(
            f"/api/institutions/{org_id}/memories/{memory.id}/",
        ).status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_login(self.owner)
        deactivated = self.client.delete(
            f"/api/institutions/{org_id}/members/{teacher['membership_id']}/",
        )
        self.assertEqual(deactivated.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(ClassMembership.objects.get(
            classroom=classroom, user=teacher_user,
        ).status, ClassMembership.Status.PAUSED)
        self.client.force_login(teacher_user)
        self.assertEqual(self.client.get(
            f"/api/classes/{class_id}/",
        ).status_code, status.HTTP_403_FORBIDDEN)

    def test_org_teacher_cannot_add_outsiders_through_class_invite(self):
        org_id = self.create_org()
        teacher_record, teacher = self.create_managed(org_id, "teacher", "roster-teacher")
        classroom = self.client.post(f"/api/institutions/{org_id}/classes/", {
            "name": "Grade 8 C", "subject": "Physics",
        }, format="json")
        self.assertEqual(classroom.status_code, status.HTTP_201_CREATED)
        class_id = classroom.data["id"]
        assigned = self.client.post(
            f"/api/institutions/{org_id}/classes/{class_id}/assignments/",
            {"membership_id": teacher_record["membership_id"]},
            format="json",
        )
        self.assertEqual(assigned.status_code, status.HTTP_201_CREATED)

        self.client.force_login(teacher)
        changed = self.client.post("/api/auth/change-password/", {
            "current_password": teacher_record["temporary_password"],
            "new_password": "New-Teacher-Horse-97!",
        }, format="json")
        self.assertEqual(changed.status_code, status.HTTP_200_OK)
        self.assertFalse(self.client.get("/api/auth/me/").data["can_create_personal_class"])
        personal = self.client.post("/api/classes/", {
            "name": "Private tuition", "subject": "Chemistry",
        }, format="json")
        self.assertEqual(personal.status_code, status.HTTP_403_FORBIDDEN)
        attempted = self.client.post(f"/api/classes/{class_id}/memberships/", {
            "email": self.outsider.email, "role": "student",
        }, format="json")
        self.assertEqual(attempted.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(ClassMembership.objects.filter(
            classroom_id=class_id, user=self.outsider,
        ).exists())

    def test_student_can_have_institution_managed_username_without_email(self):
        org_id = self.create_org()
        created = self.client.post(f"/api/institutions/{org_id}/members/", {
            "name": "Student Without Email", "email": "", "role": "student",
        }, format="json")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        self.assertTrue(created.data["username"])
        self.assertEqual(created.data["login"], created.data["username"])
        pupil = User.objects.get(id=created.data["id"])
        self.assertFalse(pupil.email)
        self.assertTrue(pupil.must_change_password)
        self.assertTrue(pupil.check_password(created.data["temporary_password"]))

    def test_cross_institution_members_and_classes_cannot_be_claimed(self):
        first = self.create_org()
        member, user = self.create_managed(first, "teacher", "first-teacher")
        second = self.create_org()
        c = self.client.post(f"/api/institutions/{second}/classes/", {
            "name": "Other school", "subject": "English",
        }, format="json")
        self.assertEqual(c.status_code, status.HTTP_201_CREATED)
        self.client.force_login(self.outsider)
        outsider_join = self.client.post(
            f"/api/classes/{c.data['id']}/join-requests/",
            {"method": "Class code"}, format="json",
        )
        self.assertEqual(outsider_join.status_code, status.HTTP_403_FORBIDDEN)
        self.client.force_login(self.owner)
        claim = self.client.post(
            f"/api/institutions/{second}/classes/{c.data['id']}/assignments/",
            {"membership_id": member["membership_id"]}, format="json",
        )
        self.assertEqual(claim.status_code, status.HTTP_404_NOT_FOUND)
        self.assertFalse(ClassMembership.objects.filter(
            classroom_id=c.data["id"], user=user,
        ).exists())
        no_owner_removal = self.client.delete(
            f"/api/institutions/{first}/members/" + str(InstitutionMembership.objects.get(
                institution_id=first, user=self.owner,
            ).id) + "/",
        )
        self.assertEqual(no_owner_removal.status_code, status.HTTP_400_BAD_REQUEST)

    def test_teacher_seat_quota_and_coordinator_permissions(self):
        org_id = self.create_org()
        inst = Institution.objects.get(id=org_id)
        Subscription.objects.create(
            institution=inst, plan=Subscription.Plan.INSTITUTION,
            status=Subscription.Status.ACTIVE, teacher_seats=1,
            starts_at=timezone.now() - timedelta(days=1),
        )
        self.create_managed(org_id, "teacher", "seat-one")
        refused = self.client.post(f"/api/institutions/{org_id}/members/", {
            "name": "Seat Two", "email": "seat-two@everest.example", "role": "teacher",
        }, format="json")
        self.assertEqual(refused.status_code, status.HTTP_409_CONFLICT)
        self.assertFalse(User.objects.filter(email="seat-two@everest.example").exists())
        coord_credentials, coordinator = self.create_managed(org_id, "coordinator", "principal")
        self.client.force_login(coordinator)
        changed = self.client.post("/api/auth/change-password/", {
            "current_password": coord_credentials["temporary_password"],
            "new_password": "New-Principal-Horse-93!",
        }, format="json")
        self.assertEqual(changed.status_code, status.HTTP_200_OK)
        cannot_appoint = self.client.post(f"/api/institutions/{org_id}/members/", {
            "name": "Other Admin", "email": "other-admin@everest.example",
            "role": "coordinator",
        }, format="json")
        self.assertEqual(cannot_appoint.status_code, status.HTTP_403_FORBIDDEN)
        student = self.client.post(f"/api/institutions/{org_id}/members/", {
            "name": "Another Student", "email": "another-student@everest.example",
            "role": "student",
        }, format="json")
        self.assertEqual(student.status_code, status.HTTP_201_CREATED)
