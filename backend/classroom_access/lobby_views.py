"""Opt-in restricted class lobby and first-teacher QR approval endpoints.

No teaching grant, PIN redemption, resource access or normal Django user
impersonation is reachable from these routes.
"""
import hashlib
import uuid

from django.conf import settings
from django.contrib.auth import SESSION_KEY, logout as logout_personal_account
from django.core.cache import cache
from django.core.exceptions import PermissionDenied, ValidationError
from django.middleware.csrf import get_token
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from rest_framework import status
from rest_framework.exceptions import NotFound, Throttled
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .lobby_services import (
    LOBBY_MAX_AGE, approve_shift_activation, class_lobby_from_cookie,
    close_class_lobby, create_shift_activation_challenge, open_class_lobby,
    preview_shift_activation, today_class_shifts,
    issue_manual_activation_code, resolve_manual_activation_code,
)
from .models import ClassShift

CLASS_COOKIE = "kakshya_class_lobby"
CLASS_COOKIE_PATH = "/api/classroom-access/"


def no_store_response(payload, status_code=status.HTTP_200_OK):
    response = Response(payload, status=status_code)
    response["Cache-Control"] = "private, no-store"
    response["Pragma"] = "no-cache"
    return response


def _cookie(response, token):
    response.set_cookie(
        CLASS_COOKIE, token, max_age=int(LOBBY_MAX_AGE.total_seconds()),
        path=CLASS_COOKIE_PATH, httponly=True,
        secure=bool(settings.SESSION_COOKIE_SECURE or not settings.DEBUG),
        samesite="Lax",
    )


def _clear_cookie(response):
    response.delete_cookie(
        CLASS_COOKIE, path=CLASS_COOKIE_PATH, samesite="Lax",
    )


def _count_attempt(key, maximum, seconds=900):
    # A shared, atomically incrementing cache is mandatory for production.
    # This layer is also useful in local dev, where LocMemCache is acceptable.
    if cache.add(key, 1, timeout=seconds):
        return
    try:
        count = cache.incr(key)
    except ValueError:
        cache.set(key, 1, timeout=seconds)
        return
    if count > maximum:
        raise Throttled(detail="Try again later.")


@method_decorator(csrf_protect, name="dispatch")
class ClassOnlyAPIView(APIView):
    """Class lobby cookie is NOT a Django user session; enforce CSRF explicitly."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if not getattr(settings, "KAKSHYA_CLASSROOM_LOBBY_ENABLED", False):
            raise NotFound("Classroom lobby access is not enabled.")

    def lobby(self, request):
        return class_lobby_from_cookie(
            token=request.COOKIES.get(CLASS_COOKIE, ""),
        )


class ClassCsrfView(ClassOnlyAPIView):
    def get(self, request):
        return no_store_response({"csrfToken": get_token(request._request)})


class ClassLoginView(ClassOnlyAPIView):
    def post(self, request):
        login_name = request.data.get("login_name")
        password = request.data.get("password")
        # REMOTE_ADDR is set by the serving gateway. Do not trust arbitrary
        # X-Forwarded-For headers supplied by unauthenticated clients.
        ip = str(request.META.get("REMOTE_ADDR") or "unknown")[:80]
        login_key = str(login_name or "").strip().lower()[:80]
        _count_attempt(
            "class-lobby-login-ip:" + hashlib.sha256(ip.encode()).hexdigest(),
            30,
        )
        _count_attempt(
            "class-lobby-login-name:" + hashlib.sha256(login_key.encode()).hexdigest(),
            8,
        )
        try:
            lobby, token = open_class_lobby(
                login_name=login_name, password=password,
            )
        except PermissionDenied:
            return no_store_response(
                {"detail": "Invalid class credentials."},
                status.HTTP_401_UNAUTHORIZED,
            )
        # Shared boards must not accidentally retain an earlier teacher's
        # full personal Django login alongside the restricted class cookie.
        # Only clear the personal session after the class credentials succeed.
        underlying_request = request._request
        # DRF's authentication_classes=[] deliberately marks this API request
        # anonymous and can replace underlying_request.user with AnonymousUser,
        # even while Django's personal-session _auth_user_id remains present.
        # Inspect the authenticated session key instead of request.user.
        if SESSION_KEY in underlying_request.session:
            logout_personal_account(underlying_request)
        response = no_store_response({
            "class_id": str(lobby.class_account.classroom_id),
            "class_name": lobby.class_account.classroom.name,
            "expires_at": lobby.expires_at,
        })
        _cookie(response, token)
        # Legacy class login explicitly replaces a paired room board session
        # in this browser, rather than accidentally sharing both identities.
        response.delete_cookie(
            "kakshya_room_board", path=CLASS_COOKIE_PATH, samesite="Lax",
        )
        return response


class ClassLobbyView(ClassOnlyAPIView):
    def get(self, request):
        lobby = self.lobby(request)
        return no_store_response({
            "class_id": str(lobby.class_account.classroom_id),
            "class_name": lobby.class_account.classroom.name,
            "shifts": today_class_shifts(session=lobby),
            "expires_at": lobby.expires_at,
        })


class ClassLogoutView(ClassOnlyAPIView):
    def post(self, request):
        try:
            lobby = self.lobby(request)
            close_class_lobby(session=lobby)
        except PermissionDenied:
            pass
        response = no_store_response({"signed_out": True})
        _clear_cookie(response)
        return response


class ShiftChallengeCreateView(ClassOnlyAPIView):
    def post(self, request, shift_id):
        lobby = self.lobby(request)
        # Throttle issuance even though the challenge is strong and one-use.
        _count_attempt(
            "class-shift-challenge:" + str(lobby.pk),
            6, seconds=300,
        )
        shift = get_object_or_404(
            ClassShift, pk=shift_id, classroom_id=lobby.class_account.classroom_id,
        )
        challenge, raw = create_shift_activation_challenge(
            session=lobby, shift_id=shift.pk,
        )
        return no_store_response({
            "challenge": raw,
            "manual_code": issue_manual_activation_code(raw),
            "expires_at": challenge.expires_at,
            "board_transfer": shift.status == ClassShift.Status.ACTIVE,
            "approval_requires_personal_account": True,
            "teacher_activation_api": "/api/classroom-access/activation/approve/",
        }, status.HTTP_201_CREATED)


@method_decorator(csrf_protect, name="dispatch")
class TeacherActivationAPIView(APIView):
    """Teacher approves QR through own personal session, not class cookie.

    Explicit CSRF protection is retained even if authentication backends
    change; a valid session cookie alone must never authorize an approval.
    """

    permission_classes = [IsAuthenticated]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if not getattr(settings, "KAKSHYA_CLASSROOM_LOBBY_ENABLED", False):
            raise NotFound("Classroom lobby access is not enabled.")

    @staticmethod
    def challenge(request):
        value = request.data.get("challenge")
        if not isinstance(value, str):
            raise PermissionDenied("Activation challenge is invalid or expired.")
        return value


class TeacherActivationPreviewView(TeacherActivationAPIView):
    def post(self, request):
        # Restrict repeated lookups of 90-second board challenges. The key
        # belongs to the authenticated teacher, not an untrusted token or
        # a shared school NAT IP address.
        _count_attempt(
            "teacher-activation-preview:" + str(request.user.pk),
            30, seconds=300,
        )
        result = preview_shift_activation(
            challenge_token=self.challenge(request),
            teacher=request.user,
        )
        return no_store_response(result)

class TeacherManualCodeResolveView(TeacherActivationAPIView):
    """QR-free opening: signed-in assigned teacher enters the board's code."""

    def post(self, request):
        _count_attempt(
            "teacher-manual-open:" + str(request.user.pk),
            8, seconds=300,
        )
        challenge = resolve_manual_activation_code(
            code=request.data.get("code"), teacher=request.user,
        )
        return no_store_response({"challenge": challenge})



class TeacherActivationApproveView(TeacherActivationAPIView):
    def post(self, request):
        # Even rejected/invalid confirmation attempts consume a budget.
        # A successful teacher approval is still separately one-use and
        # transactionally checked by approve_shift_activation().
        _count_attempt(
            "teacher-activation-approve:" + str(request.user.pk),
            12, seconds=300,
        )
        try:
            shift = approve_shift_activation(
                challenge_token=self.challenge(request),
                teacher=request.user,
                confirmed=request.data.get("confirm") is True,
            )
        except ValidationError as exc:
            # Service-layer Django ValidationError is not automatically
            # converted by DRF; a declined confirmation is an HTTP 400,
            # never an unhandled 500.
            return no_store_response(
                {"detail": " ".join(exc.messages)},
                status.HTTP_400_BAD_REQUEST,
            )
        return no_store_response({
            "activated": True, "shift_id": str(shift.pk),
            "class_id": str(shift.classroom_id),
            "status": shift.status,
            # This confirmation DOES NOT open the teaching desk.
            "teaching_unlocked": False,
        })
