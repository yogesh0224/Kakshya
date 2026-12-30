"""Explicit Google account linking, reconnection and disconnection."""

import logging
import secrets
from datetime import timedelta
from urllib.parse import urlencode

from django.contrib.auth import update_session_auth_hash
from django.db import transaction
from django.utils import timezone
from django.utils.crypto import constant_time_compare
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .google_identity import (
    GoogleAccountDenied, VerifiedGoogleIdentity, _eligible, _email, _fence, link_google_identity,
)
from .google_oauth import (
    AUTH_URL, CHALLENGE_SECONDS, GoogleOAuthDenied, _configuration, _digest, _pkce, exchange_identity,
)
from .models import GoogleIdentity, GoogleOAuthChallenge, User

logger = logging.getLogger(__name__)
LINK_KEY = "kakshya_google_link_challenge"
CONFIRM_KEY = "kakshya_google_link_confirmation"
FAILURE = "Google account connection could not be changed. Verify your account and try again."


def _deny(status=400):
    return Response({"detail": FAILURE}, status=status)


def _locked_authority(request):
    user = User.objects.select_for_update().filter(pk=request.user.pk).first()
    if not user or not user.is_active or user.must_change_password or not constant_time_compare(
        request.user.get_session_auth_hash(), user.get_session_auth_hash(),
    ):
        raise GoogleAccountDenied()
    return user


def _can_link(user):
    if not user.has_usable_password():
        return False
    try:
        _eligible(user, (user.email or "").lower(), new_link=True)
        return bool(user.email)
    except GoogleAccountDenied:
        return False


def _erase(request, key):
    challenge = request.session.pop(key, None)
    if isinstance(challenge, dict) and isinstance(challenge.get("state"), str):
        GoogleOAuthChallenge.objects.filter(state_digest=_digest(challenge["state"])).delete()


def _new_state():
    state = secrets.token_urlsafe(32)
    now = timezone.now()
    GoogleOAuthChallenge.objects.filter(expires_at__lte=now).delete()
    GoogleOAuthChallenge.objects.create(
        state_digest=_digest(state), expires_at=now + timedelta(seconds=CHALLENGE_SECONDS),
    )
    return state


def _consume(request, key, state, user):
    challenge = request.session.get(key)
    if (
        not isinstance(state, str) or not 1 <= len(state) <= 128
        or not isinstance(challenge, dict)
        or not isinstance(challenge.get("state"), str)
        or not constant_time_compare(challenge["state"], state)
        or challenge.get("user_id") != str(user.pk)
        or not isinstance(challenge.get("fence"), str)
        or not constant_time_compare(challenge["fence"], _fence(user))
    ):
        raise GoogleAccountDenied()
    request.session.pop(key, None)
    count, _ = GoogleOAuthChallenge.objects.filter(
        state_digest=_digest(state), expires_at__gt=timezone.now(),
    ).delete()
    if count != 1:
        raise GoogleAccountDenied()
    return challenge


@method_decorator(csrf_protect, name="dispatch")
class GoogleConnectionStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        with transaction.atomic():
            try:
                user = _locked_authority(request)
            except GoogleAccountDenied:
                return _deny(403)
            binding = GoogleIdentity.objects.filter(user=user).first()
            active = bool(binding and constant_time_compare(binding.credential_fence, _fence(user)))
            configured = _configuration() is not None
            return Response({
                "enabled": configured,
                "linked": binding is not None,
                "can_connect": configured and _can_link(user) and not active,
                "can_disconnect": bool(binding and user.has_usable_password()),
                "needs_reconnect": bool(binding and not active),
                "has_password": user.has_usable_password(),
            })


@method_decorator(csrf_protect, name="dispatch")
class GoogleLinkStartView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth_google_start"

    def post(self, request):
        config = _configuration()
        if not config:
            return _deny(404)
        try:
            with transaction.atomic():
                user = _locked_authority(request)
                if not _can_link(user):
                    return _deny(403)
                binding = GoogleIdentity.objects.filter(user=user).first()
                if binding and constant_time_compare(binding.credential_fence, _fence(user)):
                    return _deny(409)
                _erase(request, LINK_KEY)
                _erase(request, CONFIRM_KEY)
                state = _new_state()
                nonce, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(48)
                request.session[LINK_KEY] = {
                    "state": state, "nonce": nonce, "verifier": verifier,
                    "user_id": str(user.pk), "fence": _fence(user),
                }
        except GoogleAccountDenied:
            return _deny(403)
        client, _, redirect = config
        return Response({"authorization_url": AUTH_URL + "?" + urlencode({
            "client_id": client, "redirect_uri": redirect, "response_type": "code",
            "scope": "openid email", "state": state, "nonce": nonce,
            "code_challenge": _pkce(verifier), "code_challenge_method": "S256",
            "prompt": "select_account",
        })})


@method_decorator(csrf_protect, name="dispatch")
class GoogleLinkCallbackView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth_google_callback"

    def post(self, request):
        config = _configuration()
        if not config:
            return _deny(404)
        if not isinstance(request.data, dict):
            return _deny()
        try:
            # Commit single-use consumption before network I/O.
            with transaction.atomic():
                user = _locked_authority(request)
                challenge = _consume(request, LINK_KEY, request.data.get("state"), user)
            code = request.data.get("code")
            if not isinstance(code, str) or not 1 <= len(code) <= 4096:
                return _deny()
            identity = exchange_identity(code, challenge, config)
            with transaction.atomic():
                user = _locked_authority(request)
                if not constant_time_compare(challenge["fence"], _fence(user)):
                    raise GoogleAccountDenied()
                email = _email(identity)
                _eligible(user, email, new_link=True)
                if not user.has_usable_password():
                    raise GoogleAccountDenied()
                _erase(request, CONFIRM_KEY)
                state = _new_state()
                # Only verified identity claims, never provider tokens.
                request.session[CONFIRM_KEY] = {
                    "state": state, "user_id": str(user.pk), "fence": _fence(user),
                    "subject": identity.subject, "email": email,
                    "email_verified": identity.email_verified, "hosted_domain": identity.hosted_domain,
                }
                return Response({
                    "status": "password_confirmation_required",
                    "confirmation_id": state, "email": email,
                })
        except (GoogleAccountDenied, GoogleOAuthDenied):
            return _deny()


@method_decorator(csrf_protect, name="dispatch")
class GoogleLinkConfirmView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth_change_password"

    def post(self, request):
        if not _configuration():
            return _deny(404)
        if not isinstance(request.data, dict):
            return _deny()
        password = request.data.get("password")
        if not isinstance(password, str) or not 1 <= len(password) <= 512:
            return _deny()
        try:
            # Consume before checking password: one confirmation attempt per proof.
            with transaction.atomic():
                user = _locked_authority(request)
                proof = _consume(request, CONFIRM_KEY, request.data.get("confirmation_id"), user)
            with transaction.atomic():
                user = _locked_authority(request)
                if not constant_time_compare(proof["fence"], _fence(user)):
                    raise GoogleAccountDenied()
                identity = VerifiedGoogleIdentity(
                    proof["subject"], proof["email"], proof["email_verified"], proof["hosted_domain"],
                )
                linked = link_google_identity(user_id=user.pk, password=password, identity=identity)
                if not constant_time_compare(user.get_session_auth_hash(), linked.get_session_auth_hash()):
                    update_session_auth_hash(request, linked)
        except GoogleAccountDenied:
            return _deny()
        logger.info("Google connection established")
        return Response({"linked": True})


@method_decorator(csrf_protect, name="dispatch")
class GoogleDisconnectView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth_change_password"

    def post(self, request):
        # Disconnection remains possible when Google sign-in is switched off.
        if not isinstance(request.data, dict):
            return _deny()
        password = request.data.get("password")
        if not isinstance(password, str) or not 1 <= len(password) <= 512:
            return _deny()
        try:
            with transaction.atomic():
                user = _locked_authority(request)
                if not user.has_usable_password() or not user.check_password(password):
                    raise GoogleAccountDenied()
                binding = GoogleIdentity.objects.filter(user=user).first()
                if not binding:
                    return _deny(409)
                binding.delete()
                _erase(request, LINK_KEY)
                _erase(request, CONFIRM_KEY)
                # Revoke all other account sessions, retaining the freshly
                # password-confirmed current session.
                user.rotate_account_credentials()
                user.save(update_fields=["account_credential_epoch"])
                update_session_auth_hash(request, user)
        except GoogleAccountDenied:
            return _deny()
        logger.info("Google connection removed")
        return Response({"linked": False})
