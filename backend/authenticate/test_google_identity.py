from dataclasses import replace

from django.test import TestCase
from django.utils import timezone

from .google_identity import (
    GoogleAccountDenied, VerifiedGoogleIdentity, link_google_identity,
    resolve_google_account,
)
from .models import EmailVerificationState, GoogleIdentity, TeachingEntitlement, User


class GoogleIdentityPolicyTests(TestCase):
    identity = VerifiedGoogleIdentity("10000001", "new@gmail.com", True)

    def existing(self, *, self_registered=True, **kwargs):
        user = User.objects.create_user(
            username="existing", email=self.identity.email,
            password="test-only-password", self_service_account=self_registered, **kwargs,
        )
        EmailVerificationState.objects.create(
            user=user, verified_email=user.email, verified_at=timezone.now(),
            required_for_activation=self_registered,
        )
        return user

    def link(self, user, password="test-only-password", identity=None):
        return link_google_identity(
            user_id=user.pk, password=password, identity=identity or self.identity,
        )

    def test_new_account_has_no_password_or_privileges(self):
        user = resolve_google_account(self.identity)
        self.assertFalse(user.has_usable_password())
        self.assertTrue(user.is_active)
        self.assertFalse(user.is_staff or user.is_superuser)
        self.assertFalse(TeachingEntitlement.objects.filter(user=user).exists())
        self.assertEqual(user.google_identity.subject, self.identity.subject)
        self.assertEqual(resolve_google_account(self.identity).pk, user.pk)
        self.assertEqual(User.objects.count(), 1)

    def test_existing_email_never_auto_links(self):
        user = self.existing()
        with self.assertRaises(GoogleAccountDenied):
            resolve_google_account(self.identity)
        self.assertFalse(GoogleIdentity.objects.filter(user=user).exists())
        with self.assertRaises(GoogleAccountDenied):
            self.link(user, "incorrect")
        self.assertEqual(self.link(user).pk, user.pk)
        self.assertEqual(resolve_google_account(self.identity).pk, user.pk)

    def test_wrong_subject_cannot_replace_binding(self):
        user = self.existing()
        self.link(user)
        other = replace(self.identity, subject="another-subject")
        for operation in (lambda: self.link(user, identity=other), lambda: resolve_google_account(other)):
            with self.assertRaises(GoogleAccountDenied):
                operation()
        self.assertEqual(GoogleIdentity.objects.get(user=user).subject, self.identity.subject)

    def test_unverified_or_third_party_email_is_denied(self):
        for identity in (
            replace(self.identity, email_verified=False),
            replace(self.identity, email_verified="true"),
            replace(self.identity, email="owner@example.test"),
            replace(self.identity, email="owner@example.test", hosted_domain="other.test"),
            replace(self.identity, subject=""),
            replace(self.identity, subject="a\nb"),
        ):
            with self.subTest(identity=identity), self.assertRaises(GoogleAccountDenied):
                resolve_google_account(identity)
        self.assertEqual(User.objects.count(), 0)

    def test_workspace_identity_is_allowed(self):
        user = resolve_google_account(replace(
            self.identity, email="student@school.example", hosted_domain="school.example",
        ))
        self.assertEqual(user.email, "student@school.example")

    def test_ambiguous_managed_account_cannot_link(self):
        user = self.existing(self_registered=False)
        with self.assertRaises(GoogleAccountDenied):
            self.link(user)
        self.assertEqual(GoogleIdentity.objects.count(), 0)

    def test_existing_link_obeys_account_restrictions(self):
        user = self.existing()
        self.link(user)
        for field in ("is_active", "is_staff", "is_superuser", "must_change_password"):
            initial = getattr(user, field)
            setattr(user, field, not initial)
            user.save(update_fields=[field])
            with self.subTest(field=field), self.assertRaises(GoogleAccountDenied):
                resolve_google_account(self.identity)
            setattr(user, field, initial)
            user.save(update_fields=[field])

    def test_linked_account_cannot_follow_changed_email(self):
        user = resolve_google_account(self.identity)
        with self.assertRaises(GoogleAccountDenied):
            resolve_google_account(replace(self.identity, email="different@gmail.com"))
        user.email = "different@gmail.com"
        user.save(update_fields=["email"])
        with self.assertRaises(GoogleAccountDenied):
            resolve_google_account(self.identity)

    def test_case_insensitive_existing_email_blocks_signup(self):
        user = self.existing()
        user.email = user.email.upper()
        user.save(update_fields=["email"])
        with self.assertRaises(GoogleAccountDenied):
            resolve_google_account(self.identity)
        self.assertEqual(User.objects.count(), 1)

    def test_pending_email_blocks_signup(self):
        user = self.existing()
        old = user.email
        user.email = "old@gmail.com"
        user.save(update_fields=["email"])
        EmailVerificationState.objects.filter(user=user).update(pending_email=old)
        with self.assertRaises(GoogleAccountDenied):
            resolve_google_account(self.identity)

    def test_password_change_invalidates_link(self):
        user = self.existing()
        self.link(user)
        user.set_password("new-test-password")
        user.save(update_fields=["password"])
        with self.assertRaises(GoogleAccountDenied):
            resolve_google_account(self.identity)

    def test_account_epoch_revocation_invalidates_link(self):
        user = resolve_google_account(self.identity)
        user.rotate_account_credentials()
        user.save(update_fields=["account_credential_epoch"])
        with self.assertRaises(GoogleAccountDenied):
            resolve_google_account(self.identity)
