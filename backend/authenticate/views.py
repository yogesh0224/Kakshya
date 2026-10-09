import re
import uuid

from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.middleware.csrf import get_token
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import TeachingEntitlement, User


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


class LogoutView(APIView):
    def post(self, request):
        logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(APIView):
    def get(self, request):
        return Response(serialize_user(request.user))
