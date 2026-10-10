import re
import uuid

from django.conf import settings
from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.middleware.csrf import get_token
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import TeachingAccessRequest, TeachingEntitlement, User


def serialize_user(user):
    teaching_enabled = TeachingEntitlement.objects.filter(
        user=user,
        enabled=True,
    ).exists()
    return {
        "id": str(user.id),
        "email": user.email,
        "username": user.username,
        "name": user.display_name,
        "teaching_enabled": teaching_enabled,
        "is_staff": user.is_staff,
        "is_superuser": user.is_superuser,
        "is_active": user.is_active,
        "must_change_password": user.must_change_password,
    }


def serialize_teaching_access(user):
    request_record = TeachingAccessRequest.objects.filter(user=user).first()
    entitlement_enabled = TeachingEntitlement.objects.filter(user=user, enabled=True).exists()

    if entitlement_enabled:
        status_value = "approved"
    elif request_record and request_record.status == TeachingAccessRequest.Status.APPROVED:
        status_value = "suspended"
    elif request_record and request_record.status == TeachingAccessRequest.Status.PENDING:
        status_value = "requested"
    elif request_record and request_record.status == TeachingAccessRequest.Status.DECLINED:
        status_value = "declined"
    else:
        status_value = "none"

    return {
        "status": status_value,
        "teaching_enabled": entitlement_enabled,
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

    def post(self, request):
        name = str(request.data.get("name", "")).strip()
        email = str(request.data.get("email", "")).strip().lower()
        password = str(request.data.get("password", ""))

        if not name or not email or not password:
            return Response(
                {"detail": "Name, email, and password are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if User.objects.filter(email__iexact=email).exists():
            return Response(
                {"detail": "An account already exists for this email."},
                status=status.HTTP_409_CONFLICT,
            )

        try:
            validate_password(password)
        except DjangoValidationError as exc:
            return Response(
                {"detail": list(exc.messages)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = User.objects.create_user(
            username=create_username(email),
            email=email,
            display_name=name,
            password=password,
        )
        login(request, user)
        return Response(serialize_user(user), status=status.HTTP_201_CREATED)


@method_decorator(csrf_protect, name="dispatch")
class LoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        identifier = str(request.data.get("identifier", "")).strip()
        password = str(request.data.get("password", ""))

        user_record = (
            User.objects.filter(email__iexact=identifier).first()
            or User.objects.filter(username__iexact=identifier).first()
        )

        if not user_record:
            return Response(
                {"detail": "Invalid email, username, or password."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = authenticate(
            request,
            username=user_record.username,
            password=password,
        )
        if not user:
            return Response(
                {"detail": "Invalid email, username, or password."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        login(request, user)
        return Response(serialize_user(user))


class ChangePasswordView(APIView):
    def post(self, request):
        current_password = str(request.data.get("current_password", ""))
        new_password = str(request.data.get("new_password", ""))

        if not current_password or not new_password:
            return Response(
                {"detail": "Current password and new password are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not request.user.check_password(current_password):
            return Response(
                {"detail": "Current password is incorrect."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            validate_password(new_password, user=request.user)
        except DjangoValidationError as exc:
            return Response(
                {"detail": list(exc.messages)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        request.user.set_password(new_password)
        request.user.must_change_password = False
        request.user.save(update_fields=["password", "must_change_password"])
        update_session_auth_hash(request, request.user)
        return Response(serialize_user(request.user))


@method_decorator(csrf_protect, name="dispatch")
class PasswordResetRequestView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        email = str(request.data.get("email", "")).strip().lower()
        user = User.objects.filter(email__iexact=email, is_active=True).first()

        if user and user.email:
            uid = urlsafe_base64_encode(force_bytes(user.pk))
            token = default_token_generator.make_token(user)
            reset_url = (
                f"{settings.FRONTEND_ORIGIN.rstrip('/')}"
                f"/auth/reset-password?uid={uid}&token={token}"
            )
            send_mail(
                subject="Reset your Kakshya password",
                message=(
                    "A password reset was requested for your Kakshya account.\n\n"
                    f"Open this link to choose a new password:\n{reset_url}\n\n"
                    "If you did not request this, you can ignore this email."
                ),
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[user.email],
            )

        return Response(
            {"detail": "If the email matches a Kakshya account, a reset link has been sent."}
        )


@method_decorator(csrf_protect, name="dispatch")
class PasswordResetConfirmView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        uid = str(request.data.get("uid", "")).strip()
        token = str(request.data.get("token", "")).strip()
        password = str(request.data.get("password", ""))

        if not uid or not token or not password:
            return Response(
                {"detail": "Reset link and new password are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            user_id = urlsafe_base64_decode(uid).decode()
            user = User.objects.get(pk=user_id, is_active=True)
        except (TypeError, ValueError, OverflowError, User.DoesNotExist):
            user = None

        if not user or not default_token_generator.check_token(user, token):
            return Response(
                {"detail": "This password reset link is invalid or has expired."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            validate_password(password, user=user)
        except DjangoValidationError as exc:
            return Response(
                {"detail": list(exc.messages)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user.set_password(password)
        user.must_change_password = False
        user.save(update_fields=["password", "must_change_password"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class TeachingAccessView(APIView):
    def get(self, request):
        return Response(serialize_teaching_access(request.user))

    def post(self, request):
        if TeachingEntitlement.objects.filter(user=request.user, enabled=True).exists():
            return Response(serialize_teaching_access(request.user))

        current = TeachingAccessRequest.objects.filter(user=request.user).first()
        if current and current.status == TeachingAccessRequest.Status.APPROVED:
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
