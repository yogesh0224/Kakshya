"""Internal account policy only: no request endpoints or Google token parsing.

Only a future server-side OAuth verifier may construct VerifiedGoogleIdentity
after validating Google's signature, issuer, audience, expiry and challenge.
Never construct it from unverified browser input.
"""
from dataclasses import dataclass
import re
import uuid

from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac

from .email_verification import is_blocked_disposable_email
from .models import EmailVerificationState, GoogleIdentity, User


class GoogleAccountDenied(Exception):
    """Return a generic public error; never expose account existence."""


@dataclass(frozen=True)
class VerifiedGoogleIdentity:
    subject: str
    email: str
    email_verified: bool
    hosted_domain: str = ""


def _email(identity):
    if not isinstance(identity, VerifiedGoogleIdentity):
        raise GoogleAccountDenied()
    subject = identity.subject
    if not isinstance(subject, str) or not re.fullmatch(r"[\x21-\x7e]{1,255}", subject):
        raise GoogleAccountDenied()
    if identity.email_verified is not True or not isinstance(identity.email, str):
        raise GoogleAccountDenied()
    email = identity.email.strip().lower()
    if not email or len(email) > 254:
        raise GoogleAccountDenied()
    try:
        validate_email(email)
    except ValidationError:
        raise GoogleAccountDenied() from None
    domain = email.rsplit("@", 1)[1]
    # Google is authoritative for Gmail and hosted Workspace accounts.
    # Third-party Google Account email addresses need independent proof.
    if domain != "gmail.com" and (
        not isinstance(identity.hosted_domain, str)
        or identity.hosted_domain.lower() != domain
    ):
        raise GoogleAccountDenied()
    if is_blocked_disposable_email(email):
        raise GoogleAccountDenied()
    return email


def _eligible(user, email, *, new_link=False):
    if (
        not user.is_active or user.is_staff or user.is_superuser
        or user.must_change_password or (user.email or "").lower() != email
    ):
        raise GoogleAccountDenied()
    proof = EmailVerificationState.objects.select_for_update().filter(user=user).first()
    if (
        not proof or not proof.verified_at or proof.verified_email.lower() != email
        or proof.pending_email
    ):
        raise GoogleAccountDenied()
    # Require explicit self-service provenance for new/re-established links.
    if new_link and not user.self_service_account:
        raise GoogleAccountDenied()


def _fence(user):
    # Distinct keyed proof from the session hash. Password changes, explicit
    # account revocation and secret rotation invalidate previous bindings.
    return salted_hmac(
        "kakshya.google-binding.v1",
        f"{user.password}:{user.account_credential_epoch}",
        algorithm="sha256",
    ).hexdigest()


@transaction.atomic
def link_google_identity(*, user_id, password, identity):
    """Bind a verified identity only after explicit current password proof.

    The caller must also own an authenticated, CSRF-protected session for
    user_id and bind the provider challenge to that same session.
    """
    email = _email(identity)
    user = User.objects.select_for_update().filter(pk=user_id).first()
    if (
        not user or not isinstance(password, str) or not 1 <= len(password) <= 512
        or not user.has_usable_password() or not user.check_password(password)
    ):
        raise GoogleAccountDenied()
    _eligible(user, email, new_link=True)
    own = GoogleIdentity.objects.filter(user=user).first()
    if own:
        if own.subject != identity.subject:
            raise GoogleAccountDenied()
        if not constant_time_compare(own.credential_fence, _fence(user)):
            # Re-establish the same subject only after fresh provider and password proof.
            own.credential_fence = _fence(user)
            own.save(update_fields=["credential_fence"])
        return user
    try:
        with transaction.atomic():
            GoogleIdentity.objects.create(user=user, subject=identity.subject, credential_fence=_fence(user))
    except IntegrityError:
        raise GoogleAccountDenied() from None
    return user


@transaction.atomic
def resolve_google_account(identity):
    """Resolve a linked account or create an ordinary self-service account.

    Existing email matches are never linked or signed in automatically.
    A future callback must keep the transaction open through Django login
    and must apply its own abuse limits, challenge validation and feature gate.
    """
    email = _email(identity)
    binding = GoogleIdentity.objects.filter(subject=identity.subject).first()
    if binding:
        user = User.objects.select_for_update().filter(pk=binding.user_id).first()
        if not user or not GoogleIdentity.objects.filter(pk=binding.pk, user=user, subject=identity.subject).exists():
            raise GoogleAccountDenied()
        _eligible(user, email)
        if not constant_time_compare(binding.credential_fence, _fence(user)):
            raise GoogleAccountDenied()
        return user

    if (
        User.objects.filter(email__iexact=email).exists()
        or EmailVerificationState.objects.filter(pending_email__iexact=email).exists()
    ):
        raise GoogleAccountDenied()
    try:
        with transaction.atomic():
            user = User.objects.create_user(
                username=f"google-{uuid.uuid4().hex}",
                email=email,
                display_name=email.split("@", 1)[0][:150],
                password=None,
                is_active=True,
                is_staff=False,
                is_superuser=False,
                self_service_account=True,
            )
            EmailVerificationState.objects.create(
                user=user, verified_at=timezone.now(), verified_email=email,
                required_for_activation=True,
            )
            GoogleIdentity.objects.create(user=user, subject=identity.subject, credential_fence=_fence(user))
    except IntegrityError:
        raise GoogleAccountDenied() from None
    return user
