import re
import secrets
import string

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from authenticate.models import TeachingEntitlement, User
from authenticate.email_verification import invalidate_email_challenge

from .models import Institution, InstitutionMembership, Subscription
from .services import record_admin_action
from .views import admin_user_queryset, serialize_admin_user


def normalize_username(value):
    return re.sub(r"[^a-zA-Z0-9_.-]+", "-", str(value or "").strip()).strip("-_.")[:150]


def username_seed(*, name="", email=""):
    if email:
        return normalize_username(email.split("@", 1)[0]) or "user"
    seed = normalize_username(str(name or "").lower().replace(" ", "."))
    return seed or "user"


def unique_username(value, *, name="", email=""):
    base = normalize_username(value) or username_seed(name=name, email=email)
    candidate = base
    suffix = 2
    while User.objects.filter(username__iexact=candidate).exists():
        tail = f"-{suffix}"
        candidate = f"{base[:150 - len(tail)]}{tail}"
        suffix += 1
    return candidate


def generate_temporary_password(user=None):
    alphabet = string.ascii_letters + string.digits + "!@#$%*-_"
    while True:
        candidate = (
            secrets.choice(string.ascii_uppercase)
            + secrets.choice(string.ascii_lowercase)
            + secrets.choice(string.digits)
            + secrets.choice("!@#$%")
            + "".join(secrets.choice(alphabet) for _ in range(12))
        )
        try:
            validate_password(candidate, user=user)
        except DjangoValidationError:
            continue
        return candidate


def validated_password(value, *, user):
    password = str(value or "")
    if not password:
        return generate_temporary_password(user=user)
    try:
        validate_password(password, user=user)
    except DjangoValidationError as exc:
        raise ValueError(list(exc.messages))
    return password


class AdminManagedAccountCreateView(APIView):
    permission_classes = [IsAdminUser]

    @transaction.atomic
    def post(self, request):
        name = str(request.data.get("name", "")).strip()
        email = str(request.data.get("email", "")).strip().lower()
        requested_username = str(request.data.get("username", "")).strip()
        account_mode = str(request.data.get("account_mode", "student")).strip().lower()
        institution_id = str(request.data.get("institution_id", "")).strip()
        teaching_enabled = request.data.get("teaching_enabled")

        if not name:
            return Response({"detail": "Name is required."}, status=status.HTTP_400_BAD_REQUEST)
        if account_mode not in {"student", "teacher"}:
            return Response({"detail": "Choose student or teacher."}, status=status.HTTP_400_BAD_REQUEST)
        if not email and not requested_username:
            return Response(
                {"detail": "Provide an email address or username."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if email and User.objects.filter(email__iexact=email).exists():
            return Response(
                {"detail": "An account already exists for this email."},
                status=status.HTTP_409_CONFLICT,
            )

        institution = None
        if institution_id:
            if account_mode != "teacher":
                return Response(
                    {"detail": "Only teacher accounts can be attached to an institution."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            # The institution row is the shared lock for all teacher-seat grants.
            institution = Institution.objects.select_for_update().filter(
                id=institution_id, active=True,
            ).first()
            if not institution:
                return Response(
                    {"detail": "Choose an active institution."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            active_subscription = (
                institution.subscriptions.filter(
                    status__in=[Subscription.Status.ACTIVE, Subscription.Status.TRIALING],
                )
                .order_by("-updated_at")
                .first()
            )
            if active_subscription:
                active_teachers = institution.memberships.filter(
                    role=InstitutionMembership.Role.TEACHER,
                    active=True,
                ).count()
                if active_teachers >= active_subscription.teacher_seats:
                    return Response(
                        {"detail": "This institution has reached its active teacher seat limit."},
                        status=status.HTTP_409_CONFLICT,
                    )

        username = unique_username(requested_username, name=name, email=email)
        if requested_username and username.lower() != normalize_username(requested_username).lower():
            if User.objects.filter(username__iexact=normalize_username(requested_username)).exists():
                return Response(
                    {"detail": "This username is already in use."},
                    status=status.HTTP_409_CONFLICT,
                )

        user = User(
            username=username,
            email=email or None,
            display_name=name,
            is_active=True,
            must_change_password=True,
        )

        try:
            temporary_password = validated_password(
                request.data.get("temporary_password"),
                user=user,
            )
        except ValueError as exc:
            return Response({"detail": exc.args[0]}, status=status.HTTP_400_BAD_REQUEST)

        user.set_password(temporary_password)
        user.save()

        enable_teaching = (
            account_mode == "teacher"
            if not isinstance(teaching_enabled, bool)
            else teaching_enabled
        )
        if enable_teaching:
            TeachingEntitlement.objects.update_or_create(
                user=user,
                defaults={
                    "enabled": True,
                    "enabled_at": timezone.now(),
                    "granted_by": request.user,
                },
            )

        if institution:
            InstitutionMembership.objects.create(
                institution=institution,
                user=user,
                role=InstitutionMembership.Role.TEACHER,
                active=True,
            )

        record_admin_action(
            actor=request.user,
            action="user.created",
            target_type="user",
            target_id=user.id,
            summary=f"Created managed {account_mode} account for {user.display_name}.",
            metadata={
                "account_mode": account_mode,
                "teaching_enabled": enable_teaching,
                "institution_id": str(institution.id) if institution else None,
                "username": user.username,
            },
        )

        account = admin_user_queryset().get(id=user.id)
        return Response(
            {
                "account": serialize_admin_user(account),
                "temporary_password": temporary_password,
            },
            status=status.HTTP_201_CREATED,
        )


class AdminManagedPasswordResetView(APIView):
    permission_classes = [IsAdminUser]

    @transaction.atomic
    def post(self, request, user_id):
        if not isinstance(request.data, dict):
            return Response({"detail": "Invalid password reset."}, status=400)
        user = User.objects.select_for_update().filter(id=user_id).first()
        if not user:
            return Response({"detail": "Account not found."}, status=status.HTTP_404_NOT_FOUND)
        if user.is_staff:
            return Response(
                {"detail": "Staff passwords must be managed through the privileged Django administration workflow."},
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            temporary_password = validated_password(
                request.data.get("temporary_password"),
                user=user,
            )
        except ValueError as exc:
            return Response({"detail": exc.args[0]}, status=status.HTTP_400_BAD_REQUEST)

        user.set_password(temporary_password)
        user.must_change_password = True
        user.save(update_fields=["password", "must_change_password"])
        invalidate_email_challenge(user)

        record_admin_action(
            actor=request.user,
            action="user.password_reset",
            target_type="user",
            target_id=user.id,
            summary=f"Issued a temporary password for {user.display_name or user.username}.",
            metadata={"username": user.username},
        )

        return Response(
            {
                "user_id": str(user.id),
                "username": user.username,
                "temporary_password": temporary_password,
                "must_change_password": True,
            }
        )
