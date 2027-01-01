import logging
import re
import time
import uuid

from django.conf import settings
from django.contrib.auth import SESSION_KEY, authenticate, login, logout, update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from .tokens import password_reset_tokens
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.core.cache import cache
from django.core.validators import validate_email
from django.middleware.csrf import get_token
from django.utils import timezone
from django.utils.crypto import constant_time_compare
from django.db import IntegrityError, transaction
from django.utils.decorators import method_decorator
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .models import EmailVerificationState, TeachingAccessRequest, TeachingEntitlement, User
from .email_verification import (
    GENERIC_MESSAGE, confirm_verified_email, read_verification_token,
    send_verification_link, within_resend_cooldown, is_blocked_disposable_email,
    invalidate_email_challenge,
)
from .independent import activate_free, can_start_free, independent_status
from .access import can_create_personal_class
from .login_security import record_failed_login_attempt, reserve_reset_delivery

logger = logging.getLogger(__name__)
MAX_PASSWORD_LENGTH = 512
RESET_REQUEST_MESSAGE = "If the email matches a Kakshya account, a reset link has been sent."
INVALID_RESET_MESSAGE = "This password reset link is invalid or has expired."


def current_account_authority(authenticated_user, locked_user):
    return (locked_user.is_active and constant_time_compare(
        authenticated_user.get_session_auth_hash(), locked_user.get_session_auth_hash(),
    ))


def serialize_user(user):
    entitlement = TeachingEntitlement.objects.filter(user=user, enabled=True).first()
    verification = EmailVerificationState.objects.filter(user=user).first()
    return {
        "id": str(user.id),
        # Django may persist an email-less managed user as either NULL or an empty string.
        # Expose a single API representation without changing stored account data.
        "email": user.email or None,
        "username": user.username,
        "name": user.display_name,
        "phone": user.phone,
        "institution": user.institution,
        "teaching_enabled": entitlement is not None,
        "can_create_personal_class": bool(entitlement and entitlement.personal_class_creation_allowed),
        "is_staff": user.is_staff,
        "is_superuser": user.is_superuser,
        "is_active": user.is_active,
        "must_change_password": user.must_change_password,
        "email_verified": bool(verification and verification.verified_at and verification.verified_email.lower() == (user.email or "").lower()),
        "pending_email": verification.pending_email if verification else "",
    }


def serialize_teaching_access(user):
    request_record = TeachingAccessRequest.objects.filter(user=user).first()
    entitlement = TeachingEntitlement.objects.filter(user=user).first()
    entitlement_enabled = bool(entitlement and entitlement.enabled)

    if entitlement_enabled:
        status_value = "approved"
    elif entitlement or (request_record and request_record.status == TeachingAccessRequest.Status.APPROVED):
        status_value = "suspended"
    elif request_record and request_record.status == TeachingAccessRequest.Status.PENDING:
        status_value = "requested"
    elif request_record and request_record.status == TeachingAccessRequest.Status.DECLINED:
        status_value = "declined"
    else:
        status_value = "none"

    return {
        **independent_status(user, entitlement, request_record),
        "status": status_value,
        "teaching_enabled": entitlement_enabled,
        "can_create_personal_class": can_create_personal_class(user),
        "request_id": str(request_record.id) if request_record else None,
        "requested_at": request_record.requested_at if request_record else None,
        "resolved_at": request_record.resolved_at if request_record else None,
        "application": (
            {
                "teaching_context": request_record.teaching_context,
                "subjects": request_record.subjects,
                "student_count": request_record.student_count,
                "phone": request_record.phone,
                "note": request_record.note,
            }
            if request_record
            else None
        ),
    }


def notify_existing_account(user):
    # Only the verified mailbox learns that an account exists. Never send
    # credentials, a reset token, or any name supplied by the new applicant.
    if not user.is_active or not EmailVerificationState.objects.filter(
            user=user, verified_at__isnull=False, verified_email__iexact=user.email).exists():
        return
    try:
        if not cache.add(f"signup-notice:{user.pk}", True, timeout=3600):
            return
        origin = settings.FRONTEND_ORIGIN.rstrip("/")
        send_mail(
            subject="You already have a Kakshya account",
            message=(
                "Someone tried to sign up with this email address. Your account is already verified. "
                "Your password has not changed.\n\n"
                f"Sign in: {origin}/auth/login\n"
                f"Forgot your password? Request a reset link: {origin}/auth/forgot-password\n\n"
                "If this wasn’t you, you can ignore this email."
            ),
            from_email=settings.DEFAULT_FROM_EMAIL, recipient_list=[user.email],
        )
    except Exception:
        # A provider or cache outage must not expose membership to the caller.
        import logging
        logging.getLogger(__name__).warning("Existing account notice unavailable")


def create_username(email):
    base = re.sub(r"[^a-zA-Z0-9_.-]+", "-", email.split("@", 1)[0]).strip("-_.")
    base = (base or "user")[:120]
    candidate = base

    while User.objects.filter(username__iexact=candidate).exists():
        candidate = f"{base[:110]}-{uuid.uuid4().hex[:8]}"

    return candidate


@method_decorator(ensure_csrf_cookie, name="dispatch")
class CsrfView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        return Response({"csrfToken": get_token(request)})


@method_decorator(csrf_protect, name="dispatch")
class RegisterView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth_registration"

    def post(self, request):
        if not isinstance(request.data, dict):
            return Response({"detail": "Enter a name, email and password."}, status=400)
        name = request.data.get("name", "")
        email = request.data.get("email", "")
        password = request.data.get("password", "")
        if not all(isinstance(value, str) for value in (name, email, password)):
            return Response({"detail": "Invalid signup details."}, status=400)
        name, email = name.strip(), email.strip().lower()
        if not name or len(name) > 150 or not 1 <= len(password) <= MAX_PASSWORD_LENGTH or len(email) > 254:
            return Response({"detail": "Enter a valid name, email and password."}, status=400)
        try:
            validate_email(email)
        except DjangoValidationError:
            return Response({"detail": "Enter a valid email address."}, status=400)
        if is_blocked_disposable_email(email):
            return Response(
                {"detail": "Use a permanent email address to register."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        username = create_username(email)
        try:
            validate_password(password, user=User(username=username, email=email, display_name=name))
        except DjangoValidationError as exc:
            return Response({"detail": list(exc.messages)}, status=400)

        # Never reveal whether an email belongs to an existing account.
        existing = User.objects.filter(email__iexact=email).first()
        if existing:
            notify_existing_account(existing)
            return Response({"detail": GENERIC_MESSAGE}, status=status.HTTP_202_ACCEPTED)

        try:
            with transaction.atomic():
                user = User.objects.create_user(
                    username=username, email=email, display_name=name,
                    password=password, is_active=False, self_service_account=True,
                )
                proof = EmailVerificationState.objects.create(
                    user=user, required_for_activation=True,
                )
                send_verification_link(user, proof, "signup")
        except IntegrityError:
            return Response({"detail": GENERIC_MESSAGE}, status=status.HTTP_202_ACCEPTED)
        except Exception:
            return Response(
                {"detail": "Could not send a verification email. Please try again later."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        # No session is created. Django's inactive-user gate blocks login and API.
        return Response({"detail": GENERIC_MESSAGE}, status=status.HTTP_202_ACCEPTED)


@method_decorator(csrf_protect, name="dispatch")
class EmailVerificationResendView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth_email_verification_resend"

    def post(self, request):
        if not isinstance(request.data, dict):
            return Response({"detail": GENERIC_MESSAGE})

        email = request.data.get("email", "")
        if not isinstance(email, str):
            return Response({"detail": GENERIC_MESSAGE})
        email = email.strip().lower()
        if len(email) > 254:
            return Response({"detail": GENERIC_MESSAGE})

        current = request.user if request.user.is_authenticated else None
        # Logged-in legacy users can prove their own current address.
        # Anonymous callers can resend only to inactive self-signups.
        current_state = EmailVerificationState.objects.filter(user=current).first() if current else None
        if (
            current and current.is_active and current_state
            and current_state.pending_email and email == current_state.pending_email.lower()
        ):
            user_id, purpose = current.pk, "change"
        elif current and current.is_active and current.email and (
            not email or email == current.email.lower()
        ):
            user_id, purpose = current.pk, "existing"
        else:
            candidate = User.objects.filter(email__iexact=email, is_active=False).first() if email else None
            state = EmailVerificationState.objects.filter(user=candidate).first() if candidate else None
            if not state or not state.required_for_activation or state.verified_at:
                return Response({"detail": GENERIC_MESSAGE})
            user_id, purpose = candidate.pk, "signup"

        try:
            with transaction.atomic():
                user = User.objects.select_for_update().get(pk=user_id)
                if purpose != "signup" and not current_account_authority(current, user):
                    return Response({"detail": GENERIC_MESSAGE})
                proof, _ = EmailVerificationState.objects.select_for_update().get_or_create(user=user)
                if within_resend_cooldown(proof):
                    return Response({"detail": GENERIC_MESSAGE})
                if purpose == "signup" and (user.is_active or not proof.required_for_activation or proof.verified_at):
                    return Response({"detail": GENERIC_MESSAGE})
                if purpose == "existing" and (not user.is_active or proof.required_for_activation or (proof.verified_at and proof.verified_email.lower() == (user.email or "").lower())):
                    return Response({"detail": GENERIC_MESSAGE})
                if purpose == "change" and (not user.is_active or proof.pending_email.lower() != email):
                    return Response({"detail": GENERIC_MESSAGE})
                send_verification_link(user, proof, purpose)
        except Exception:
            return Response(
                {"detail": "Verification email is temporarily unavailable."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response({"detail": GENERIC_MESSAGE})


@method_decorator(csrf_protect, name="dispatch")
class EmailVerificationConfirmView(APIView):
    permission_classes = [AllowAny]
    # SessionAuthentication is intentional: existing-account and address-change
    # confirmations must be bound to the currently signed-in account.
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth_email_verification_confirm"

    @transaction.atomic
    def post(self, request):
        token = request.data.get("token", "") if isinstance(request.data, dict) else ""
        proof = read_verification_token(token)
        if proof and proof["purpose"] in {"existing", "change"}:
            if not request.user.is_authenticated or str(request.user.pk) != proof["uid"]:
                return Response(
                    {"detail": "Sign in to the original Kakshya account and reopen this link."},
                    status=status.HTTP_403_FORBIDDEN,
                )
        try:
            confirmed = confirm_verified_email(
                proof, account_hash=(request.user.get_session_auth_hash()
                                     if proof and proof["purpose"] != "signup" else None),
            )
        except IntegrityError:
            confirmed = False
        if not confirmed:
            return Response(
                {"detail": "The verification link is invalid, expired or already used."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if proof["purpose"] == "change":
            # Retain the confirming account session only; other devices must
            # sign in again. The User lock from confirmation is still held.
            request.user.refresh_from_db()
            update_session_auth_hash(request, request.user)
        # A valid, single-use proof can safely return its verified address
        # so the next sign-in screen can prefill it. Signup creates no session.
        return Response({
            "detail": "Email verified. You can now sign in.",
            "email": proof["email"],
        })


@method_decorator(csrf_protect, name="dispatch")
class LoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth_login"

    def post(self, request):
        if not isinstance(request.data, dict):
            return Response({"detail": "Invalid email, username, or password."}, status=400)
        identifier = request.data.get("identifier", "")
        password = request.data.get("password", "")
        # Bound input size and reject nested JSON before a database lookup or
        # expensive password hash. Use the same generic error for all invalid
        # identifiers; login should not disclose account existence.
        if (not isinstance(identifier, str) or not isinstance(password, str)
                or not 1 <= len(identifier.strip()) <= 254
                or not 1 <= len(password) <= MAX_PASSWORD_LENGTH):
            return Response(
                {"detail": "Invalid email, username, or password."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        identifier = identifier.strip()
        user_record = (
            User.objects.filter(email__iexact=identifier).first()
            or User.objects.filter(username__iexact=identifier).first()
        )

        if not user_record:
            # Match Django's missing-user password hashing work; avoid a
            # fast exit that makes identifier enumeration substantially easier.
            User().set_password(password)
            record_failed_login_attempt(
                identifier=identifier,
                remote_addr=request.META.get("REMOTE_ADDR"),
            )
            return Response(
                {"detail": "Invalid email, username, or password."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Inactive users cannot authenticate. Check their password once, not
        # twice, and only disclose pending verification with valid credentials.
        if user_record.is_active:
            user = authenticate(request, username=user_record.username, password=password)
            pending_password_valid = False
        else:
            user = None
            pending_password_valid = user_record.check_password(password)
        if not user:
            if (
                pending_password_valid
                and EmailVerificationState.objects.filter(
                    user=user_record, required_for_activation=True, verified_at__isnull=True,
                ).exists()
            ):
                return Response(
                    {"detail": "Verify your email before signing in. Check your inbox or resend the link.",
                     "code": "email_verification_required"},
                    status=status.HTTP_403_FORBIDDEN,
                )
            record_failed_login_attempt(
                identifier=identifier,
                remote_addr=request.META.get("REMOTE_ADDR"),
            )
            return Response(
                {"detail": "Invalid email, username, or password."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Explicit reauthentication must invalidate the previous cookie.
        if str(request.session.get(SESSION_KEY)) == str(user.pk):
            request.session.cycle_key()
        login(request, user)
        request.session["kakshya_session_started_at"] = int(time.time())
        return Response(serialize_user(user))


class ChangePasswordView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth_change_password"

    @transaction.atomic
    def post(self, request):
        if not isinstance(request.data, dict):
            return Response({"detail": "Invalid password details."}, status=400)
        current_password = request.data.get("current_password", "")
        new_password = request.data.get("new_password", "")

        if not all(isinstance(value, str) and 1 <= len(value) <= MAX_PASSWORD_LENGTH
                   for value in (current_password, new_password)):
            return Response(
                {"detail": "Current password and new password are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Re-read under the same row lock as recovery so stale requests
        # cannot overwrite a password changed by another request.
        user = User.objects.select_for_update().get(pk=request.user.pk)
        if not current_account_authority(request.user, user) or not user.check_password(current_password):
            return Response(
                {"detail": "Current password is incorrect."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if user.check_password(new_password):
            return Response(
                {"detail": "Choose a password different from the current password."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            validate_password(new_password, user=user)
        except DjangoValidationError as exc:
            return Response(
                {"detail": list(exc.messages)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user.set_password(new_password)
        user.must_change_password = False
        user.save(update_fields=["password", "must_change_password"])
        invalidate_email_challenge(user)
        update_session_auth_hash(request, user)
        return Response(serialize_user(user))


@method_decorator(csrf_protect, name="dispatch")
class PasswordResetRequestView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth_password_reset"

    def post(self, request):
        reply = {"detail": RESET_REQUEST_MESSAGE}
        if not isinstance(request.data, dict):
            return Response(reply)
        email = request.data.get("email", "")
        if not isinstance(email, str) or len(email) > 254:
            return Response(reply)
        email = email.strip().lower()
        try:
            validate_email(email)
        except DjangoValidationError:
            return Response(reply)
        user = User.objects.filter(email__iexact=email, is_active=True).first()
        # Never send recovery credentials to an unverified address.
        verified = bool(user and EmailVerificationState.objects.filter(
            user=user, verified_at__isnull=False, verified_email__iexact=user.email,
        ).exists())
        if verified and user.email and reserve_reset_delivery(email):
            uid = urlsafe_base64_encode(force_bytes(user.pk))
            token = password_reset_tokens.make_token(user)
            reset_url = (
                f"{settings.FRONTEND_ORIGIN.rstrip('/')}"
                f"/auth/reset-password#uid={uid}&token={token}"
            )
            try:
                accepted = send_mail(
                    subject="Reset your Kakshya password",
                    message=(
                        "A password reset was requested for your Kakshya account.\n\n"
                        f"Open this link to choose a new password:\n{reset_url}\n\n"
                        "If you did not request this, you can ignore this email."
                    ),
                    from_email=settings.DEFAULT_FROM_EMAIL,
                    recipient_list=[user.email],
                )
                if accepted != 1:
                    logger.warning("Password reset mail not accepted")
            except Exception:
                # Never disclose delivery failure only for existing accounts.
                # Do not log tokens, destinations or transport exception text.
                logger.warning("Password reset mail unavailable")
        return Response(reply)


@method_decorator(csrf_protect, name="dispatch")
class PasswordResetConfirmView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth_password_reset_confirm"

    @transaction.atomic
    def post(self, request):
        if not isinstance(request.data, dict):
            return Response({"detail": INVALID_RESET_MESSAGE}, status=400)
        uid = request.data.get("uid", "")
        token = request.data.get("token", "")
        password = request.data.get("password", "")
        if not all(isinstance(value, str) and 1 <= len(value) <= limit
                   for value, limit in ((uid, 128), (token, 128), (password, MAX_PASSWORD_LENGTH))):
            return Response({"detail": INVALID_RESET_MESSAGE}, status=400)
        try:
            user_id = uuid.UUID(urlsafe_base64_decode(uid).decode())
            user = User.objects.select_for_update().get(pk=user_id, is_active=True)
        except (TypeError, ValueError, OverflowError, User.DoesNotExist, DjangoValidationError):
            return Response({"detail": INVALID_RESET_MESSAGE}, status=400)

        # Check the token only after obtaining the account lock. PostgreSQL
        # serializes simultaneous uses, so the second sees the changed hash.
        verified = EmailVerificationState.objects.filter(
            user=user, verified_at__isnull=False, verified_email__iexact=user.email,
        ).exists()
        if not verified or not password_reset_tokens.check_token(user, token):
            return Response({"detail": INVALID_RESET_MESSAGE}, status=400)
        try:
            validate_password(password, user=user)
        except DjangoValidationError as exc:
            return Response({"detail": list(exc.messages)}, status=400)

        user.set_password(password)
        user.must_change_password = False
        user.save(update_fields=["password", "must_change_password"])
        invalidate_email_challenge(user)
        return Response(status=status.HTTP_204_NO_CONTENT)


class TeachingAccessView(APIView):
    def get(self, request):
        return Response(serialize_teaching_access(request.user))

    @transaction.atomic
    def post(self, request):
        user = User.objects.select_for_update().get(pk=request.user.pk)
        if not user.is_active or not constant_time_compare(user.get_session_auth_hash(), request.user.get_session_auth_hash()):
            return Response(status=403)
        existing_entitlement = TeachingEntitlement.objects.filter(user=user).first()
        current = TeachingAccessRequest.objects.filter(user=user).first()
        action = request.data.get("action")
        if action == "start_free":
            if not can_start_free(user, existing_entitlement, current):
                return Response({"detail": "Free teaching requires an eligible verified account."}, status=403)
            activate_free(user)
            return Response(serialize_teaching_access(user), status=201)
        if action == "extend":
            if not (existing_entitlement and existing_entitlement.enabled
                    and existing_entitlement.independent_plan == "free"):
                return Response({"detail": "Only active free teachers can request an extension."}, status=403)
            if not current or current.status != TeachingAccessRequest.Status.PENDING:
                TeachingAccessRequest.objects.update_or_create(user=user, defaults={
                    "teaching_context": "Independent teacher · Extend access",
                    "subjects": "90 days of Class Memory and up to 100 Library uploads",
                    "note": str(request.data.get("note", "")).strip()[:1000],
                    "status": TeachingAccessRequest.Status.PENDING,
                    "requested_at": timezone.now(), "resolved_at": None, "resolved_by": None,
                })
            return Response(serialize_teaching_access(user))

        if existing_entitlement and existing_entitlement.enabled:
            return Response(serialize_teaching_access(request.user))

        if existing_entitlement or (current and current.status == TeachingAccessRequest.Status.APPROVED):
            return Response(
                {"detail": "Teaching access is currently paused. Contact Kakshya support to reactivate it."},
                status=status.HTTP_409_CONFLICT,
            )

        teaching_context = str(request.data.get("teaching_context", "")).strip()
        subjects = str(request.data.get("subjects", "")).strip()
        student_count = str(request.data.get("student_count", "")).strip()
        phone = str(request.data.get("phone", "")).strip()
        note = str(request.data.get("note", "")).strip()

        if not teaching_context or not subjects:
            return Response(
                {"detail": "Teaching context and subjects are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        limits = {
            "teaching_context": (teaching_context, 120),
            "subjects": (subjects, 500),
            "student_count": (student_count, 120),
            "phone": (phone, 80),
        }
        for field_name, (value, max_length) in limits.items():
            if len(value) > max_length:
                return Response(
                    {"detail": f"{field_name.replace('_', ' ').title()} is too long."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        record, _ = TeachingAccessRequest.objects.update_or_create(
            user=request.user,
            defaults={
                "teaching_context": teaching_context,
                "subjects": subjects,
                "student_count": student_count,
                "phone": phone,
                "note": note,
                "status": TeachingAccessRequest.Status.PENDING,
                "requested_at": timezone.now(),
                "resolved_at": None,
                "resolved_by": None,
            },
        )
        return Response(serialize_teaching_access(request.user), status=status.HTTP_201_CREATED)


class LogoutView(APIView):
    def post(self, request):
        logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(APIView):
    def get(self, request):
        return Response(serialize_user(request.user))

    @transaction.atomic
    def patch(self, request):
        # Only explicit account-owned fields may be changed. Staff flags,
        # username, teaching access and managed password state stay protected.
        permitted = {"name", "email", "phone", "institution", "current_password"}
        if not isinstance(request.data, dict) or set(request.data) - permitted:
            return Response(
                {"detail": "Only profile fields can be updated."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user = User.objects.select_for_update().get(pk=request.user.pk)
        if not current_account_authority(request.user, user):
            return Response({"detail": "Sign in again to update your account."}, status=403)
        name = request.data.get("name", user.display_name)
        email = request.data.get("email", user.email or "")
        phone = request.data.get("phone", user.phone)
        institution = request.data.get("institution", user.institution)
        fields = {"name": (name, 150), "email": (email, 254),
                  "phone": (phone, 80), "institution": (institution, 180)}
        for field, (value, limit) in fields.items():
            if not isinstance(value, str) or len(value.strip()) > limit:
                return Response(
                    {"detail": f"{field.replace('_', ' ').title()} is invalid or too long.", "field": field},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        name, email, phone, institution = (
            name.strip(), email.strip().lower(), phone.strip(), institution.strip(),
        )
        if not name:
            return Response({"detail": "Name is required.", "field": "name"}, status=400)
        if email:
            try:
                validate_email(email)
            except DjangoValidationError:
                return Response({"detail": "Enter a valid email address.", "field": "email"}, status=400)
        if "current_password" in request.data and (
            not isinstance(request.data["current_password"], str)
            or len(request.data["current_password"]) > MAX_PASSWORD_LENGTH
        ):
            return Response({"detail": "Current password is invalid.", "field": "current_password"}, status=400)
        changed_email = (user.email or "").lower() != email
        if changed_email and is_blocked_disposable_email(email):
            return Response(
                {"detail": "Use a permanent email address for your account.", "field": "email"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if changed_email:
            # Password confirmation is necessary but cannot prove ownership
            # of a new address. Keep old login/recovery email until verified.
            if not email:
                return Response(
                    {"detail": "Contact an administrator to remove the sign-in email.",
                     "field": "email"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if not user.check_password(str(request.data.get("current_password", ""))):
                return Response(
                    {"detail": "Enter your current password to change the sign-in email.",
                     "field": "current_password"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if User.objects.filter(email__iexact=email).exclude(pk=user.pk).exists():
                return Response(
                    {"detail": "That email is already used by another account.", "field": "email"},
                    status=status.HTTP_409_CONFLICT,
                )

        user.display_name = name
        user.phone = phone
        user.institution = institution
        try:
            # A sending failure rolls back both profile and pending email
            # updates. Do not mutate the login email until link confirmation.
            with transaction.atomic():
                if changed_email:
                    proof, _ = EmailVerificationState.objects.select_for_update().get_or_create(user=user)
                    # Prevent an authenticated attacker from repeatedly changing
                    # the destination to spam unrelated email addresses.
                    if proof.pending_email != email and within_resend_cooldown(proof):
                        return Response(
                            {"detail": "Wait before requesting verification for another email.",
                             "field": "email"},
                            status=status.HTTP_429_TOO_MANY_REQUESTS,
                        )
                user.save(update_fields=["display_name", "phone", "institution"])
                if changed_email and (proof.pending_email != email or not within_resend_cooldown(proof)):
                    proof.pending_email = email
                    proof.save(update_fields=["pending_email"])
                    send_verification_link(user, proof, "change")
        except IntegrityError:
            return Response(
                {"detail": "That email is already used by another account.", "field": "email"},
                status=status.HTTP_409_CONFLICT,
            )
        except Exception:
            return Response(
                {"detail": "Could not send the verification link. Your changes were not saved.",
                 "field": "email"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response(serialize_user(user))
