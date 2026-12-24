"""Signed, short-lived, single-use email ownership proof.

Tokens are bound to the user, exact destination, purpose and a random
database nonce. They are put in the URL fragment, not in the HTTP request
path or query; the browser POSTS the token to the Django endpoint.
"""

import logging
import secrets
from urllib.parse import quote

from django.conf import settings
from django.core import signing
from django.core.exceptions import ValidationError
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone

from .models import EmailVerificationState, User

logger = logging.getLogger(__name__)

TOKEN_SALT = "kakshya.email-ownership.v1"
GENERIC_MESSAGE = "If this address needs verification, check its inbox for a link."

def is_blocked_disposable_email(email):
    """Optional denylist for confirmed disposable domains and their subdomains.

    This is a basic abuse filter, not proof of identity. Lists must be
    maintained carefully to avoid excluding genuine school or work accounts.
    """
    if not isinstance(email, str) or "@" not in email:
        return False
    domain = email.rsplit("@", 1)[-1].strip().lower().rstrip(".")
    return any(
        domain == blocked or domain.endswith("." + blocked)
        for blocked in getattr(settings, "KAKSHYA_EMAIL_BLOCKED_DOMAINS", ())
        if blocked
    )



def _make_nonce():
    return secrets.token_urlsafe(32)


def invalidate_email_challenge(user, *, address_replaced=False):
    """Caller holds the User row lock; cancel earlier pending proofs.

    A password reset must not remove the verified recovery address. An
    administrator replacing the address must retire its old ownership proof.
    """
    changes = {"pending_email": "", "token_nonce": "", "last_sent_at": None}
    if address_replaced:
        changes.update(verified_at=None, verified_email="")
    if user.is_active:
        changes["required_for_activation"] = False
    EmailVerificationState.objects.filter(user=user).update(**changes)


def _destination(user, state, purpose):
    return state.pending_email if purpose == "change" else (user.email or "")


def send_verification_link(user, state, purpose):
    """Send using the configured email backend. Caller owns an atomic transaction.

    Save the rotated nonce and throttle timestamp before calling send_mail.
    If SMTP fails, the outer atomic transaction can roll both changes back.
    """
    destination = _destination(user, state, purpose)
    if not destination:
        raise ValueError("Email destination is required.")

    state.token_nonce = _make_nonce()
    state.last_sent_at = timezone.now()
    state.save(update_fields=["token_nonce", "last_sent_at"])
    token = signing.dumps(
        {
            "uid": str(user.pk),
            "email": destination,
            "purpose": purpose,
            "nonce": state.token_nonce,
        },
        salt=TOKEN_SALT,
        compress=False,
    )
    link = (
        f"{settings.FRONTEND_ORIGIN.rstrip('/')}/auth/verify-email"
        f"#token={quote(token, safe='')}"
    )
    try:
        accepted = send_mail(
            subject="Verify your Kakshya email",
            message=(
                "Confirm that you control this email address to use it with Kakshya.\n\n"
                f"Open this verification link:\n{link}\n\n"
                "The link expires in 30 minutes by default and works only once. "
                "If you did not request it, ignore this message.\n"
            ),
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[destination],
            fail_silently=False,
        )
    except Exception as exc:
        # Do not log SMTP exception text, recipient, URL, token or credentials.
        logger.warning("Verification mail transport failed (%s)", type(exc).__name__)
        raise
    if accepted != 1:
        logger.warning("Verification mail transport did not accept one message")
        raise RuntimeError("Verification mail was not accepted by the configured backend.")


def within_resend_cooldown(state):
    seconds = max(0, int(getattr(settings, "KAKSHYA_EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS", 120)))
    return bool(
        state.last_sent_at
        and (timezone.now() - state.last_sent_at).total_seconds() < seconds
    )


def read_verification_token(raw):
    if not isinstance(raw, str) or not raw or len(raw) > 4096:
        return None
    try:
        value = signing.loads(
            raw,
            salt=TOKEN_SALT,
            max_age=max(1, int(getattr(settings, "KAKSHYA_EMAIL_VERIFICATION_TTL_SECONDS", 1800))),
        )
    except (signing.BadSignature, ValueError, TypeError):
        return None
    if not isinstance(value, dict) or any(
        not isinstance(value.get(key), str)
        for key in ("uid", "email", "purpose", "nonce")
    ):
        return None
    if value["purpose"] not in {"signup", "existing", "change"}:
        return None
    return value


@transaction.atomic
def confirm_verified_email(payload, *, account_hash=None):
    """Apply a proof under row locks; return False for expired/replayed state."""
    if not payload:
        return False

    try:
        user = User.objects.select_for_update().get(pk=payload["uid"])
    except (User.DoesNotExist, ValidationError, ValueError, TypeError):
        return False

    if payload["purpose"] != "signup" and (not account_hash or not secrets.compare_digest(
            account_hash, user.get_session_auth_hash())):
        return False

    state = EmailVerificationState.objects.select_for_update().filter(user=user).first()
    if not state or not state.token_nonce or not secrets.compare_digest(
        state.token_nonce, payload["nonce"]
    ):
        return False

    target = _destination(user, state, payload["purpose"])
    if not target or target != payload["email"]:
        return False

    purpose = payload["purpose"]
    now = timezone.now()
    if purpose == "signup":
        if not state.required_for_activation or state.verified_at or user.is_active:
            return False
        user.is_active = True
        user.save(update_fields=["is_active"])
    elif purpose == "existing":
        if not user.is_active or state.required_for_activation or (
            state.verified_at and state.verified_email.lower() == (user.email or "").lower()
        ):
            return False
    elif purpose == "change":
        if not user.is_active or not state.pending_email:
            return False
        if User.objects.filter(email__iexact=state.pending_email).exclude(pk=user.pk).exists():
            return False
        previous = user.email
        user.email = state.pending_email
        user.rotate_account_credentials()
        user.save(update_fields=["email", "account_credential_epoch"])
        state.pending_email = ""
        # Inform the old address, without treating notice delivery as proof
        # of ownership or leaking the new verification link.
        if previous and previous != user.email:
            transaction.on_commit(
                lambda old=previous: send_mail(
                    subject="Your Kakshya sign-in email changed",
                    message=(
                        "The sign-in email for your Kakshya account has changed. "
                        "If this was not you, contact your Kakshya administrator."
                    ),
                    from_email=settings.DEFAULT_FROM_EMAIL,
                    recipient_list=[old],
                    fail_silently=True,
                ),
                robust=True,
            )

    state.verified_at = now
    state.verified_email = user.email or ""
    state.token_nonce = _make_nonce()  # Makes every prior link unusable.
    state.save(update_fields=["verified_at", "verified_email", "pending_email", "token_nonce"])
    return True
