"""Application-to-operator institution onboarding acceptance tests.

All created data is isolated to the Django test database. These tests must
never target the live PostgreSQL database.
"""
from datetime import timedelta
from unittest.mock import patch

from django.test import override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from authenticate.models import EmailVerificationState, TeachingEntitlement, User
from operations.models import (
    AdminAuditEvent, Institution, InstitutionAccessRequest,
    InstitutionMembership, Subscription,
)


class InstitutionOnboardingApiTests(APITestCase):
    def setUp(self):
        self.applicant = User.objects.create_user(
            username="school-applicant",
            email="principal@example.test",
            display_name="Principal Applicant",
            password="Test-Only-71!",
        )
        self.outsider = User.objects.create_user(
            username="outsider",
            email="outsider@example.test",
            password="Test-Only-71!",
        )
        self.admin = User.objects.create_user(
            username="platform-operator",
            email="operator@example.test",
            is_staff=True,
            password="Test-Only-71!",
        )
        self.own_url = "/api/institution-access/requests/"
        self.queue_url = "/api/admin/institution-requests/"
        self.application = {
            "institution_name": "Hill School",
            "contact_email": "office@hill.example",
            "contact_phone": "+977 9812345678",
            "requested_teacher_seats": 12,
            "message": "We want to use Kakshya for our science teachers.",
        }
        self.verify(self.applicant)

    def verify(self, user):
        EmailVerificationState.objects.update_or_create(
            user=user, defaults={
                "required_for_activation": True,
                "verified_email": user.email,
                "verified_at": timezone.now(),
            },
        )

    def submit(self):
        self.client.force_authenticate(self.applicant)
        return self.client.post(self.own_url, self.application, format="json")

    def approval_url(self, id, action="approve"):
        return f"/api/admin/institution-requests/{id}/{action}/"

    def approve(self, request_id, **overrides):
        body = {
            "authority_verified": True,
            "review_note": "Confirmed the school representative by official contact.",
            "plan": "pilot", "teacher_seats": 12, "duration_days": 30,
        }
        body.update(overrides)
        self.client.force_authenticate(self.admin)
        return self.client.post(self.approval_url(request_id), body, format="json")

    def test_only_verified_account_can_submit_and_request_grants_nothing(self):
        self.client.force_authenticate(self.outsider)
        blocked = self.client.post(self.own_url, self.application, format="json")
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(InstitutionAccessRequest.objects.count(), 0)

        created = self.submit()
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertEqual(created.data["status"], "pending")
        self.assertEqual(created.data["contact_phone"], "+9779812345678")
        self.assertEqual(InstitutionAccessRequest.objects.get(pk=created.data["id"]).contact_phone,
                         "+9779812345678")
        self.assertIn("no-store", created["Cache-Control"])
        self.assertEqual(Institution.objects.count(), 0)
        self.assertEqual(Subscription.objects.count(), 0)
        self.assertFalse(InstitutionMembership.objects.filter(user=self.applicant).exists())
        self.assertFalse(TeachingEntitlement.objects.filter(user=self.applicant).exists())

    def test_contact_phone_is_required_even_when_the_email_is_verified(self):
        self.client.force_authenticate(self.applicant)
        missing = {key: value for key, value in self.application.items()
                   if key != "contact_phone"}
        response = self.client.post(self.own_url, missing, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("country code", response.data["detail"])
        self.assertFalse(InstitutionAccessRequest.objects.exists())

    def test_older_application_without_phone_remains_readable(self):
        InstitutionAccessRequest.objects.create(
            requester=self.applicant, institution_name="Legacy School",
            contact_email="legacy@school.example", requested_teacher_seats=3,
        )
        self.client.force_authenticate(self.applicant)
        response = self.client.get(self.own_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["results"][0]["contact_phone"], "")

    def test_application_status_route_exists_and_requires_authentication(self):
        # The browser surfaced a production 404 for this route. A missing
        # Django path should fail this regression test before release.
        self.client.force_authenticate(user=None)
        response = self.client.get(self.own_url)
        self.assertIn(response.status_code, (401, 403))
        self.assertNotEqual(response.status_code, 404)

    def test_staff_account_can_read_own_application_status_without_requests(self):
        # The applicant panel is also reachable from the staff workspace.
        # Staff must not receive a 500 merely because the account is an operator.
        self.client.force_authenticate(self.admin)
        response = self.client.get(self.own_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, {"results": []})
        self.assertIn("no-store", response["Cache-Control"])

    def test_requests_are_private_and_only_staff_may_read_queue(self):
        created = self.submit()
        self.client.force_authenticate(self.outsider)
        own = self.client.get(self.own_url)
        self.assertEqual(own.status_code, 200)
        self.assertEqual(own.data["results"], [])
        self.assertEqual(self.client.get(self.queue_url).status_code, 403)

        self.client.force_authenticate(self.admin)
        queue = self.client.get(self.queue_url)
        self.assertEqual(queue.status_code, 200)
        self.assertEqual(queue.data["count"], 1)
        self.assertEqual(queue.data["results"][0]["id"], created.data["id"])
        self.assertTrue(queue.data["results"][0]["requester"]["email_verified"])
        self.assertEqual(queue.data["results"][0]["contact_phone"], "+9779812345678")
        self.assertIn("no-store", queue["Cache-Control"])

    def test_duplicate_and_invalid_requests_are_rejected(self):
        self.assertEqual(self.submit().status_code, 201)
        second = self.submit()
        self.assertEqual(second.status_code, 409)
        self.assertEqual(InstitutionAccessRequest.objects.count(), 1)
        for changed in (
            {"requested_teacher_seats": 0},
            {"requested_teacher_seats": 501},
            {"requested_teacher_seats": True},
            {"contact_email": "not-an-email"},
            {"contact_phone": ""},
            {"contact_phone": "9812345678"},
            {"contact_phone": "+977"},
            {"contact_phone": "+977-ABC-1234"},
            {"contact_phone": "+" + "9" * 16},
            {"institution_name": " "},
            {"message": "x" * 1001},
        ):
            with self.subTest(changed=changed):
                self.client.force_authenticate(self.outsider)
                self.verify(self.outsider)
                response = self.client.post(self.own_url, {
                    **self.application, **changed,
                }, format="json")
                self.assertEqual(response.status_code, 400)
        self.assertEqual(InstitutionAccessRequest.objects.count(), 1)

    def test_approval_is_atomic_and_issues_owner_with_manual_trial_record(self):
        created = self.submit()
        id = created.data["id"]
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.post(
            self.approval_url(id), {
                "review_note": "Unverified self approval attempt", "authority_verified": True,
            }, format="json",
        ).status_code, 403)
        self.assertEqual(self.approve(id, authority_verified=False).status_code, 400)
        self.assertEqual(Institution.objects.count(), 0)

        granted = self.approve(id)
        self.assertEqual(granted.status_code, 201, granted.data)
        app = InstitutionAccessRequest.objects.get(id=id)
        self.assertEqual(app.status, InstitutionAccessRequest.Status.APPROVED)
        self.assertEqual(app.reviewed_by_id, self.admin.pk)
        org = Institution.objects.get(pk=app.institution_id)
        self.assertTrue(org.active)
        self.assertEqual(org.created_by_id, self.admin.pk)
        self.assertEqual(org.contact_phone, "+9779812345678")
        self.assertTrue(InstitutionMembership.objects.filter(
            institution=org, user=self.applicant, active=True,
            role=InstitutionMembership.Role.OWNER,
        ).exists())
        subscription = Subscription.objects.get(institution=org)
        self.assertEqual(subscription.plan, Subscription.Plan.PILOT)
        self.assertEqual(subscription.status, Subscription.Status.TRIALING)
        self.assertEqual(subscription.teacher_seats, 12)
        self.assertGreater(subscription.ends_at, subscription.starts_at + timedelta(days=29))
        self.assertFalse(TeachingEntitlement.objects.filter(user=self.applicant).exists())
        self.assertTrue(AdminAuditEvent.objects.filter(
            action="institution.application.approved", target_id=str(org.id),
        ).exists())

        self.client.force_authenticate(self.applicant)
        my_org = self.client.get("/api/institutions/")
        self.assertEqual(my_org.status_code, 200)
        self.assertTrue(any(row["id"] == str(org.id) and row["role"] == "owner"
                            for row in my_org.data["institutions"]))
        self.assertEqual(self.approve(id).status_code, 409)
        self.assertEqual(Subscription.objects.count(), 1)

    def test_reject_invalid_approval_inputs_and_existing_institution_name(self):
        created = self.submit()
        id = created.data["id"]
        for invalid in (
            {"plan": "teacher_monthly"},
            {"duration_days": 0},
            {"duration_days": 366},
            {"teacher_seats": 0},
            {"teacher_seats": 501},
            {"review_note": "short"},
        ):
            with self.subTest(invalid=invalid):
                response = self.approve(id, **invalid)
                self.assertEqual(response.status_code, 400)
                self.assertEqual(Institution.objects.count(), 0)
        Institution.objects.create(name="HILL SCHOOL", code="EXISTING", created_by=self.admin)
        duplicate = self.approve(id)
        self.assertEqual(duplicate.status_code, 409)
        self.assertEqual(Subscription.objects.count(), 0)
        self.assertEqual(InstitutionAccessRequest.objects.get(pk=id).status, "pending")

    def test_changed_or_unverified_applicant_cannot_be_approved(self):
        created = self.submit()
        id = created.data["id"]
        self.applicant.email = "new-principal@example.test"
        self.applicant.save(update_fields=["email"])
        blocked = self.approve(id)
        self.assertEqual(blocked.status_code, 409)
        self.assertEqual(Institution.objects.count(), 0)
        self.assertEqual(Subscription.objects.count(), 0)

    def test_decline_is_audited_and_applicant_can_submit_another_request(self):
        first = self.submit()
        self.client.force_authenticate(self.admin)
        declined = self.client.post(
            self.approval_url(first.data["id"], "decline"),
            {"review_note": "Official school contact could not verify the applicant."},
            format="json",
        )
        self.assertEqual(declined.status_code, 200)
        self.assertEqual(declined.data["status"], "declined")
        self.assertIn("review_note", declined.data)
        self.client.force_authenticate(self.applicant)
        my_status = self.client.get(self.own_url)
        self.assertEqual(my_status.status_code, 200)
        self.assertNotIn("review_note", my_status.data["results"][0])
        self.assertTrue(AdminAuditEvent.objects.filter(
            action="institution.application.declined",
        ).exists())
        self.assertEqual(Institution.objects.count(), 0)

        retry = self.submit()
        self.assertEqual(retry.status_code, 201)
        self.assertNotEqual(retry.data["id"], first.data["id"])

    def test_unrequested_admin_action_is_rejected(self):
        created = self.submit()
        self.client.force_authenticate(self.admin)
        response = self.client.post(
            self.approval_url(created.data["id"], "reopen"),
            {"review_note": "Review request is invalid."}, format="json",
        )
        self.assertEqual(response.status_code, 404)
        self.assertEqual(InstitutionAccessRequest.objects.get(
            pk=created.data["id"],
        ).status, "pending")

    @override_settings(KAKSHYA_INSTITUTION_REVIEW_ONLY=True)
    def test_review_only_flag_blocks_legacy_self_creation_but_not_application(self):
        TeachingEntitlement.objects.create(
            user=self.applicant, enabled=True,
            personal_class_creation_allowed=True,
        )
        self.client.force_authenticate(self.applicant)
        listing = self.client.get("/api/institutions/")
        self.assertEqual(listing.status_code, 200)
        self.assertFalse(listing.data["can_create"])
        legacy = self.client.post(
            "/api/institutions/", {"name": "Unreviewed School"}, format="json",
        )
        self.assertEqual(legacy.status_code, 403)
        self.assertEqual(Institution.objects.count(), 0)
        application = self.client.post(self.own_url, self.application, format="json")
        self.assertEqual(application.status_code, 201)
        self.assertEqual(InstitutionAccessRequest.objects.count(), 1)

    @override_settings(KAKSHYA_INSTITUTION_REVIEW_ONLY=False)
    def test_review_mode_defaults_to_legacy_compatibility_without_enabling_grants(self):
        TeachingEntitlement.objects.create(
            user=self.applicant, enabled=True,
            personal_class_creation_allowed=True,
        )
        self.client.force_authenticate(self.applicant)
        listing = self.client.get("/api/institutions/")
        self.assertEqual(listing.status_code, 200)
        self.assertTrue(listing.data["can_create"])

    def test_approval_rolls_back_all_grants_if_audit_fails(self):
        created = self.submit()
        with patch(
            "operations.institution_onboarding_views.record_admin_action",
            side_effect=RuntimeError("simulated audit outage"),
        ):
            with self.assertRaises(RuntimeError):
                self.approve(created.data["id"])
        self.assertEqual(Institution.objects.count(), 0)
        self.assertEqual(InstitutionMembership.objects.count(), 0)
        self.assertEqual(Subscription.objects.count(), 0)
        self.assertEqual(InstitutionAccessRequest.objects.get(
            pk=created.data["id"],
        ).status, InstitutionAccessRequest.Status.PENDING)

    def test_legacy_owner_recovery_requires_staff_and_independent_verification(self):
        orphan = Institution.objects.create(
            name="Old College", code="OLD_COLLEGE", created_by=self.admin,
        )
        route = f"/api/admin/institutions/{orphan.id}/owner/"
        request = {
            "owner_email": self.applicant.email,
            "authority_verified": True,
            "review_note": "Validated the principal through the school office.",
        }
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.post(route, request, format="json").status_code, 403)

        self.client.force_authenticate(self.admin)
        self.assertEqual(
            self.client.post(route, {**request, "authority_verified": False}, format="json").status_code,
            400,
        )
        self.assertFalse(InstitutionMembership.objects.filter(institution=orphan).exists())

        approved = self.client.post(route, request, format="json")
        self.assertEqual(approved.status_code, 200, approved.data)
        self.assertEqual(approved.data["owner"]["id"], str(self.applicant.id))
        self.assertTrue(InstitutionMembership.objects.filter(
            institution=orphan, user=self.applicant, role=InstitutionMembership.Role.OWNER,
            active=True,
        ).exists())
        self.assertEqual(Subscription.objects.filter(institution=orphan).count(), 0)
        self.assertEqual(self.client.post(route, request, format="json").status_code, 409)
        self.assertEqual(AdminAuditEvent.objects.filter(
            target_id=str(orphan.id), action="institution.owner_assigned",
        ).count(), 1)

    def test_legacy_owner_recovery_rejects_unverified_and_inactive_account(self):
        orphan = Institution.objects.create(
            name="Old School", code="OLD_SCHOOL", created_by=self.admin,
        )
        route = f"/api/admin/institutions/{orphan.id}/owner/"
        request = {
            "owner_email": self.outsider.email,
            "authority_verified": True,
            "review_note": "Validated the user through the school office.",
        }
        self.client.force_authenticate(self.admin)
        no_proof = self.client.post(route, request, format="json")
        self.assertEqual(no_proof.status_code, 409)
        self.verify(self.outsider)
        self.outsider.is_active = False
        self.outsider.save(update_fields=["is_active"])
        inactive = self.client.post(route, request, format="json")
        self.assertEqual(inactive.status_code, 409)
        self.assertEqual(InstitutionMembership.objects.filter(institution=orphan).count(), 0)

    def test_owner_recovery_audit_failure_rolls_back_membership(self):
        orphan = Institution.objects.create(
            name="Archive School", code="ARCHIVE_SCHOOL", created_by=self.admin,
        )
        route = f"/api/admin/institutions/{orphan.id}/owner/"
        self.client.force_authenticate(self.admin)
        with patch(
            "operations.institution_onboarding_views.record_admin_action",
            side_effect=RuntimeError("simulated audit failure"),
        ):
            with self.assertRaises(RuntimeError):
                self.client.post(route, {
                    "owner_email": self.applicant.email,
                    "authority_verified": True,
                    "review_note": "Validated the principal through the school office.",
                }, format="json")
        self.assertEqual(InstitutionMembership.objects.filter(
            institution=orphan,
        ).count(), 0)
