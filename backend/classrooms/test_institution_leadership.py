"""Owner/coordinator boundaries for institution academic delegation.

All tests use the Django test database; never point at production.
"""
from datetime import timedelta

from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from authenticate.models import EmailVerificationState, TeachingEntitlement, User
from operations.models import (
    Institution, InstitutionInvitation, InstitutionMembership, Subscription,
)


class InstitutionLeadershipTests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            username="leadership-owner", email="owner@school.example",
            password="test-password-71!",
        )
        self.coordinator = User.objects.create_user(
            username="academic-coordinator", email="coordinator@school.example",
            password="test-password-71!",
        )
        self.other = User.objects.create_user(
            username="other-school", email="other@school.example",
            password="test-password-71!",
        )
        EmailVerificationState.objects.update_or_create(
            user=self.coordinator, defaults={
                "verified_email": self.coordinator.email,
                "verified_at": timezone.now(),
            },
        )
        self.school = Institution.objects.create(
            name="Leadership School", code="LEADERSHIP-SCHOOL",
            created_by=self.owner, active=True,
        )
        InstitutionMembership.objects.create(
            user=self.owner, institution=self.school,
            role=InstitutionMembership.Role.OWNER, active=True,
        )
        self.url = f"/api/institutions/{self.school.id}/"
        self.invite_url = self.url + "invite/"
        self.plan = Subscription.objects.create(
            institution=self.school,
            plan=Subscription.Plan.INSTITUTION,
            status=Subscription.Status.ACTIVE,
            teacher_seats=12,
            starts_at=timezone.now() - timedelta(days=1),
            ends_at=timezone.now() + timedelta(days=30),
            notes="Sensitive internal payment or verification details must remain private.",
            managed_by=self.owner,
        )

    def invite(self):
        self.client.force_authenticate(self.owner)
        return self.client.post(self.invite_url, {
            "email": self.coordinator.email, "role": "coordinator",
        }, format="json")

    def test_owner_can_delegate_but_only_invitee_can_accept(self):
        invited = self.invite()
        self.assertEqual(invited.status_code, status.HTTP_201_CREATED, invited.data)
        self.assertFalse(InstitutionMembership.objects.filter(
            institution=self.school, user=self.coordinator,
        ).exists())
        self.client.force_authenticate(self.owner)
        data = self.client.get(self.url).data
        self.assertEqual(data["role"], "owner")
        self.assertEqual(len(data["pending_coordinator_invitations"]), 1)
        self.assertEqual(data["pending_coordinator_invitations"][0]["email"], self.coordinator.email)
        self.assertEqual(data["owner_plan_record"]["teacher_seats"], 12)
        self.assertNotIn("notes", data["owner_plan_record"])
        self.assertNotIn("managed_by", data["owner_plan_record"])

        self.client.force_authenticate(self.other)
        rejected = self.client.post(
            f"/api/institutions/invitations/{invited.data['id']}/accept/",
            format="json",
        )
        self.assertEqual(rejected.status_code, 404)

        self.client.force_authenticate(self.coordinator)
        waiting = self.client.get("/api/institutions/").data["invitations"]
        self.assertEqual(len(waiting), 1)
        self.assertEqual(waiting[0]["role"], "coordinator")
        accepted = self.client.post(
            f"/api/institutions/invitations/{invited.data['id']}/accept/",
            format="json",
        )
        self.assertEqual(accepted.status_code, 200, accepted.data)
        self.assertTrue(InstitutionMembership.objects.filter(
            institution=self.school, user=self.coordinator,
            role=InstitutionMembership.Role.COORDINATOR, active=True,
        ).exists())
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.get(self.url).data["pending_coordinator_invitations"], [])

    def test_pending_invite_never_discloses_updated_account_identity(self):
        original = self.coordinator.email
        self.assertEqual(self.invite().status_code, 201)
        self.coordinator.email = "new-private-address@example.test"
        self.coordinator.display_name = "New private profile name"
        self.coordinator.save(update_fields=["email", "display_name"])
        response = self.client.get(self.url)
        pending = response.data["pending_coordinator_invitations"][0]
        self.assertEqual(pending["email"], original)
        self.assertNotIn("name", pending)
        self.assertNotIn(self.coordinator.email, response.content.decode())
        self.assertNotIn(self.coordinator.display_name, response.content.decode())
        # Legacy pending rows cannot prove what address the owner supplied.
        InstitutionInvitation.objects.filter(user=self.coordinator).update(invited_email="")
        legacy = self.client.get(self.url).data["pending_coordinator_invitations"][0]
        self.assertEqual(legacy["email"], "")
        self.assertNotIn("name", legacy)

    def test_answered_invite_discards_destination_snapshot(self):
        invited = self.invite()
        self.assertEqual(invited.status_code, 201)
        self.client.force_authenticate(self.coordinator)
        declined = self.client.post(f"/api/institutions/invitations/{invited.data['id']}/decline/")
        self.assertEqual(declined.status_code, 200)
        self.assertEqual(InstitutionInvitation.objects.get(pk=invited.data["id"]).invited_email, "")

    def test_unverified_coordinator_email_cannot_be_invited(self):
        EmailVerificationState.objects.filter(user=self.coordinator).update(
            verified_email="", verified_at=None,
        )
        denied = self.invite()
        self.assertEqual(denied.status_code, 409, denied.data)
        self.assertIn("verify", denied.data["detail"].lower())
        self.assertFalse(InstitutionInvitation.objects.filter(
            institution=self.school, user=self.coordinator,
        ).exists())
        self.assertFalse(InstitutionMembership.objects.filter(
            institution=self.school, user=self.coordinator,
        ).exists())

    def test_coordinator_invitation_cannot_be_accepted_after_email_change(self):
        invited = self.invite()
        self.assertEqual(invited.status_code, 201, invited.data)
        self.coordinator.email = "changed-coordinator@school.example"
        self.coordinator.save(update_fields=["email"])
        self.client.force_authenticate(self.coordinator)
        denied = self.client.post(
            f"/api/institutions/invitations/{invited.data['id']}/accept/",
            format="json",
        )
        self.assertEqual(denied.status_code, 409, denied.data)
        self.assertIn("Verify", denied.data["detail"])
        self.assertFalse(InstitutionMembership.objects.filter(
            institution=self.school, user=self.coordinator,
        ).exists())
        self.assertEqual(
            InstitutionInvitation.objects.get(id=invited.data["id"]).status,
            InstitutionInvitation.Status.PENDING,
        )

    def test_coordinator_manages_classes_but_not_leadership_or_subscription(self):
        invited = self.invite()
        self.client.force_authenticate(self.coordinator)
        self.client.post(
            f"/api/institutions/invitations/{invited.data['id']}/accept/",
            format="json",
        )
        overview = self.client.get(self.url)
        self.assertEqual(overview.status_code, 200)
        self.assertEqual(overview.data["role"], "coordinator")
        self.assertIsNone(overview.data["owner_plan_record"])
        self.assertEqual(overview.data["pending_coordinator_invitations"], [])

        room = self.client.post(
            self.url + "classes/",
            {"name": "Grade 9 A", "subject": "Science"}, format="json",
        )
        self.assertEqual(room.status_code, 201, room.data)
        cannot_appoint = self.client.post(self.invite_url, {
            "email": self.other.email, "role": "coordinator",
        }, format="json")
        self.assertEqual(cannot_appoint.status_code, 403)
        cannot_create_coordinator = self.client.post(self.url + "members/", {
            "name": "Second Coordinator", "email": "second@school.example",
            "role": "coordinator",
        }, format="json")
        self.assertEqual(cannot_create_coordinator.status_code, 403)
        cannot_remove_owner = self.client.delete(
            self.url + "members/" +
            str(InstitutionMembership.objects.get(institution=self.school, user=self.owner).pk) + "/"
        )
        self.assertEqual(cannot_remove_owner.status_code, 400)
        self.assertEqual(self.client.get("/api/admin/subscriptions/").status_code, 403)

    def test_owner_must_invite_coordinator_instead_of_creating_managed_account(self):
        self.client.force_authenticate(self.owner)
        before_users = User.objects.count()
        denied = self.client.post(self.url + "members/", {
            "name": "Deputy Principal",
            "email": "deputy@school.example",
            "role": "coordinator",
        }, format="json")
        self.assertEqual(denied.status_code, 400, denied.data)
        self.assertIn("Invite", denied.data["detail"])
        self.assertEqual(User.objects.count(), before_users)
        self.assertFalse(InstitutionMembership.objects.filter(
            institution=self.school, role=InstitutionMembership.Role.COORDINATOR,
        ).exists())
        self.assertFalse(InstitutionInvitation.objects.filter(
            institution=self.school,
        ).exists())

    def test_managed_teacher_creation_remains_available_to_owner(self):
        self.client.force_authenticate(self.owner)
        created = self.client.post(self.url + "members/", {
            "name": "New Science Teacher",
            "email": "science-teacher@school.example",
            "role": "teacher",
        }, format="json")
        self.assertEqual(created.status_code, 201, created.data)
        self.assertIn("temporary_password", created.data)
        teacher = User.objects.get(email="science-teacher@school.example")
        self.assertTrue(teacher.must_change_password)
        self.assertTrue(InstitutionMembership.objects.filter(
            institution=self.school, user=teacher,
            role=InstitutionMembership.Role.TEACHER, active=True,
        ).exists())
        self.assertTrue(TeachingEntitlement.objects.filter(
            user=teacher, enabled=True, personal_class_creation_allowed=False,
        ).exists())

    def test_pending_invitation_is_hidden_after_expiry_and_not_visible_to_unrelated_account(self):
        invited = self.invite()
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(self.url).status_code, 403)
        self.client.force_authenticate(self.owner)
        InstitutionInvitation.objects.filter(id=invited.data["id"]).update(
            expires_at=timezone.now() - timedelta(seconds=1),
        )
        self.assertEqual(self.client.get(self.url).data["pending_coordinator_invitations"], [])

    def test_coordinator_cannot_read_another_institution(self):
        invited = self.invite()
        self.client.force_authenticate(self.coordinator)
        self.client.post(
            f"/api/institutions/invitations/{invited.data['id']}/accept/",
            format="json",
        )
        another = Institution.objects.create(
            name="Other Campus", code="CAMPUS-TWO",
            created_by=self.other, active=True,
        )
        InstitutionMembership.objects.create(
            institution=another, user=self.other,
            role=InstitutionMembership.Role.OWNER, active=True,
        )
        self.assertEqual(self.client.get(f"/api/institutions/{another.id}/").status_code, 403)

    def test_coordinator_invitation_loses_authority_after_inviting_owner_revoked(self):
        invited = self.invite()
        InstitutionMembership.objects.filter(
            institution=self.school, user=self.owner,
        ).update(active=False)
        self.client.force_authenticate(self.coordinator)
        rejected = self.client.post(
            f"/api/institutions/invitations/{invited.data['id']}/accept/",
            format="json",
        )
        self.assertEqual(rejected.status_code, 409)
        self.assertFalse(InstitutionMembership.objects.filter(
            institution=self.school, user=self.coordinator, active=True,
        ).exists())
        self.assertEqual(
            InstitutionInvitation.objects.get(pk=invited.data["id"]).status,
            InstitutionInvitation.Status.PENDING,
        )

    def test_revoked_coordinator_cannot_grant_teacher_access_using_old_invitation(self):
        coordinator_membership = InstitutionMembership.objects.create(
            institution=self.school, user=self.coordinator,
            role=InstitutionMembership.Role.COORDINATOR, active=True,
        )
        self.client.force_authenticate(self.coordinator)
        invited = self.client.post(self.invite_url, {
            "email": self.other.email, "role": "teacher",
        }, format="json")
        self.assertEqual(invited.status_code, 201, invited.data)

        coordinator_membership.active = False
        coordinator_membership.save(update_fields=["active"])
        self.client.force_authenticate(self.other)
        denied = self.client.post(
            f"/api/institutions/invitations/{invited.data['id']}/accept/",
            format="json",
        )
        self.assertEqual(denied.status_code, 409)
        self.assertFalse(InstitutionMembership.objects.filter(
            institution=self.school, user=self.other,
        ).exists())
        self.assertFalse(TeachingEntitlement.objects.filter(user=self.other).exists())
        self.assertEqual(
            InstitutionInvitation.objects.get(pk=invited.data["id"]).status,
            InstitutionInvitation.Status.PENDING,
        )

    def test_inactive_owner_cannot_leave_usable_student_invitations(self):
        self.client.force_authenticate(self.owner)
        invited = self.client.post(self.invite_url, {
            "email": self.other.email, "role": "student",
        }, format="json")
        self.assertEqual(invited.status_code, 201, invited.data)

        self.owner.is_active = False
        self.owner.save(update_fields=["is_active"])
        self.client.force_authenticate(self.other)
        denied = self.client.post(
            f"/api/institutions/invitations/{invited.data['id']}/accept/",
            format="json",
        )
        self.assertEqual(denied.status_code, 409)
        self.assertFalse(InstitutionMembership.objects.filter(
            institution=self.school, user=self.other,
        ).exists())

    def test_old_teacher_invitation_cannot_overwrite_current_coordinator_role(self):
        self.client.force_authenticate(self.owner)
        invited = self.client.post(self.invite_url, {
            "email": self.other.email, "role": "teacher",
        }, format="json")
        self.assertEqual(invited.status_code, 201, invited.data)
        current = InstitutionMembership.objects.create(
            institution=self.school, user=self.other,
            role=InstitutionMembership.Role.COORDINATOR, active=True,
        )

        self.client.force_authenticate(self.other)
        denied = self.client.post(
            f"/api/institutions/invitations/{invited.data['id']}/accept/",
            format="json",
        )
        self.assertEqual(denied.status_code, 409)
        current.refresh_from_db()
        self.assertTrue(current.active)
        self.assertEqual(current.role, InstitutionMembership.Role.COORDINATOR)
        self.assertFalse(TeachingEntitlement.objects.filter(user=self.other).exists())

    def test_current_owner_teacher_invite_still_requires_self_acceptance(self):
        self.client.force_authenticate(self.owner)
        invited = self.client.post(self.invite_url, {
            "email": self.other.email, "role": "teacher",
        }, format="json")
        self.assertEqual(invited.status_code, 201, invited.data)
        self.assertFalse(InstitutionMembership.objects.filter(
            institution=self.school, user=self.other,
        ).exists())

        self.client.force_authenticate(self.other)
        accepted = self.client.post(
            f"/api/institutions/invitations/{invited.data['id']}/accept/",
            format="json",
        )
        self.assertEqual(accepted.status_code, 200, accepted.data)
        self.assertTrue(InstitutionMembership.objects.filter(
            institution=self.school, user=self.other, active=True,
            role=InstitutionMembership.Role.TEACHER,
        ).exists())
        self.assertTrue(TeachingEntitlement.objects.filter(
            user=self.other, enabled=True,
        ).exists())

    def test_ambiguous_case_insensitive_email_does_not_choose_a_coordinator(self):
        # Old imports can hold differently cased addresses even when email
        # has a case-sensitive unique database index. Never choose arbitrarily.
        User.objects.create_user(
            username="duplicate-coordinator",
            email=self.coordinator.email.upper(),
            password="test-password-71!",
        )
        self.client.force_authenticate(self.owner)
        response = self.client.post(self.invite_url, {
            "email": self.coordinator.email, "role": "coordinator",
        }, format="json")
        self.assertEqual(response.status_code, 409)
        self.assertEqual(InstitutionInvitation.objects.filter(
            institution=self.school,
        ).count(), 0)


    def test_imported_invitation_cannot_grant_owner_or_legacy_manager(self):
        self.client.force_authenticate(self.owner)
        invited = self.client.post(self.invite_url, {
            "email": self.other.email, "role": "student",
        }, format="json")
        self.assertEqual(invited.status_code, 201)
        target = f"/api/institutions/invitations/{invited.data['id']}/accept/"
        self.client.force_authenticate(self.other)
        for role in ("owner", "manager", "unknown"):
            with self.subTest(role=role):
                InstitutionInvitation.objects.filter(pk=invited.data["id"]).update(role=role)
                denied = self.client.post(target, format="json")
                self.assertEqual(denied.status_code, 409, denied.data)
                self.assertEqual(denied["Cache-Control"], "private, no-store")
                self.assertFalse(InstitutionMembership.objects.filter(
                    institution=self.school, user=self.other,
                ).exists())
                self.assertFalse(TeachingEntitlement.objects.filter(user=self.other).exists())
                self.assertEqual(InstitutionInvitation.objects.get(pk=invited.data["id"]).status,
                                 InstitutionInvitation.Status.PENDING)

    def test_acceptance_locks_institution_before_invitation_on_postgresql(self):
        from django.db import connection
        from django.test.utils import CaptureQueriesContext
        if connection.vendor != "postgresql":
            self.skipTest("PostgreSQL row locking required.")
        invited = self.invite()
        self.assertEqual(invited.status_code, 201, invited.data)
        self.client.force_authenticate(self.coordinator)
        with CaptureQueriesContext(connection) as captured:
            accepted = self.client.post(
                f"/api/institutions/invitations/{invited.data['id']}/accept/", format="json",
            )
        self.assertEqual(accepted.status_code, 200, accepted.data)
        locked = [q["sql"].lower() for q in captured.captured_queries if "FOR UPDATE" in q["sql"].upper()]
        institution_table = '"' + Institution._meta.db_table.lower() + '"'
        invite_table = '"' + InstitutionInvitation._meta.db_table.lower() + '"'
        org_index = next(i for i, sql in enumerate(locked) if institution_table in sql)
        invite_index = next(i for i, sql in enumerate(locked) if invite_table in sql)
        self.assertLess(org_index, invite_index)
        self.assertNotIn(invite_table, locked[org_index])
        self.assertNotIn(institution_table, locked[invite_index])

    def test_acceptance_rechecks_current_invitee_email_not_cached_identity(self):
        invited = self.invite()
        self.assertEqual(invited.status_code, 201, invited.data)
        # force_authenticate holds the old instance; simulate a changed DB
        # email without refreshing that request identity.
        User.objects.filter(pk=self.coordinator.pk).update(email="new-coordinator@school.example")
        self.client.force_authenticate(self.coordinator)
        denied = self.client.post(
            f"/api/institutions/invitations/{invited.data['id']}/accept/", format="json",
        )
        self.assertEqual(denied.status_code, 409, denied.data)
        self.assertFalse(InstitutionMembership.objects.filter(
            institution=self.school, user=self.coordinator,
        ).exists())


    def test_reissued_invitation_requires_fresh_acceptance_of_changed_role(self):
        self.client.force_authenticate(self.owner)
        first = self.client.post(self.invite_url, {
            "email": self.coordinator.email, "role": "student",
        }, format="json")
        self.assertEqual(first.status_code, 201, first.data)
        self.client.force_authenticate(self.coordinator)
        old = self.client.get("/api/institutions/").data["invitations"][0]
        self.assertEqual(old["role"], "student")
        self.client.force_authenticate(self.owner)
        second = self.invite()
        self.assertEqual(second.status_code, 201, second.data)
        self.assertNotEqual(first.data["id"], second.data["id"])
        self.assertEqual(InstitutionInvitation.objects.filter(
            institution=self.school, user=self.coordinator,
        ).count(), 1)
        self.client.force_authenticate(self.coordinator)
        for action in ("accept", "decline"):
            response = self.client.post(
                f"/api/institutions/invitations/{old['id']}/{action}/", format="json",
            )
            self.assertEqual(response.status_code, 404, response.data)
            self.assertEqual(response["Cache-Control"], "private, no-store")
            self.assertFalse(InstitutionMembership.objects.filter(
                institution=self.school, user=self.coordinator,
            ).exists())
            self.assertEqual(InstitutionInvitation.objects.get(pk=second.data["id"]).status,
                             InstitutionInvitation.Status.PENDING)
        fresh = self.client.get("/api/institutions/").data["invitations"][0]
        self.assertEqual(fresh["role"], "coordinator")
        self.assertEqual(fresh["id"], second.data["id"])
        accepted = self.client.post(
            f"/api/institutions/invitations/{fresh['id']}/accept/", format="json",
        )
        self.assertEqual(accepted.status_code, 200, accepted.data)
        self.assertTrue(InstitutionMembership.objects.filter(
            institution=self.school, user=self.coordinator,
            role=InstitutionMembership.Role.COORDINATOR, active=True,
        ).exists())

    def test_reissue_rotates_identity_even_for_same_role_or_declined_offer(self):
        first = self.invite()
        self.assertEqual(first.status_code, 201)
        self.client.force_authenticate(self.coordinator)
        declined = self.client.post(
            f"/api/institutions/invitations/{first.data['id']}/decline/", format="json",
        )
        self.assertEqual(declined.status_code, 200)
        second = self.invite()
        third = self.invite()
        self.assertEqual(second.status_code, 201)
        self.assertEqual(third.status_code, 201)
        self.assertEqual(len({first.data["id"], second.data["id"], third.data["id"]}), 3)
        self.assertEqual(InstitutionInvitation.objects.filter(
            institution=self.school, user=self.coordinator,
        ).count(), 1)
        current = InstitutionInvitation.objects.get(pk=third.data["id"])
        self.assertEqual(current.status, InstitutionInvitation.Status.PENDING)
        self.assertIsNone(current.responded_at)
        self.client.force_authenticate(self.coordinator)
        for stale in (first.data["id"], second.data["id"]):
            rejected = self.client.post(
                f"/api/institutions/invitations/{stale}/accept/", format="json",
            )
            self.assertEqual(rejected.status_code, 404)
        self.assertFalse(InstitutionMembership.objects.filter(
            institution=self.school, user=self.coordinator,
        ).exists())
