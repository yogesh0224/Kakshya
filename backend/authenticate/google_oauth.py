"""Google authorization-code flow; all provider traffic stays server-side."""

import base64
import hashlib
import json
import logging
import secrets
import time
from datetime import timedelta
from types import SimpleNamespace
from urllib.parse import urlencode, urlsplit

import urllib3
from django.conf import settings
from django.contrib.auth import login
from django.db import transaction
from django.utils import timezone
from django.utils.crypto import constant_time_compare
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .google_identity import GoogleAccountDenied, VerifiedGoogleIdentity, resolve_google_account
from .models import GoogleOAuthChallenge

logger = logging.getLogger(__name__)
AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
CERT_URL = "https://www.googleapis.com/oauth2/v1/certs"
SESSION_KEY = "kakshya_google_challenge"
CHALLENGE_SECONDS = 300
MAX_RESPONSE = 256 * 1024
FAILURE = "Google sign-in could not be completed. Try again or use your Kakshya password."
POOL = urllib3.PoolManager(
    timeout=urllib3.Timeout(connect=3.0, read=5.0), retries=False,
    cert_reqs="CERT_REQUIRED",
)


class GoogleOAuthDenied(Exception):
    """Provider errors and malformed challenges never expose credentials."""


def _configuration():
    if not getattr(settings, "KAKSHYA_GOOGLE_AUTH_ENABLED", False):
        return None
    client = getattr(settings, "KAKSHYA_GOOGLE_CLIENT_ID", "")
    secret = getattr(settings, "KAKSHYA_GOOGLE_CLIENT_SECRET", "")
    redirect = getattr(settings, "KAKSHYA_GOOGLE_REDIRECT_URI", "")
    if not client or not secret or not redirect:
        return None
    if len(client) > 256 or len(secret) > 512 or not client.endswith(".apps.googleusercontent.com"):
        return None
    origin = settings.FRONTEND_ORIGIN.rstrip("/")
    try:
        parsed = urlsplit(origin)
    except ValueError:
        return None
    local = settings.DEBUG and origin in ("http://localhost:5173", "http://127.0.0.1:5173")
    if (
        (parsed.scheme != "https" and not local) or not parsed.hostname
        or parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment
        or redirect != origin + "/auth/google/callback"
    ):
        return None
    return client, secret, redirect


def _digest(value):
    return hashlib.sha256(value.encode("ascii")).hexdigest()


def _pkce(verifier):
    return base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii")).digest()).rstrip(b"=").decode("ascii")


def _https(url, *, method, body=None, headers=None):
    """Fixed Google HTTPS targets, no redirects, bounded response bodies."""
    if (url, method) not in ((TOKEN_URL, "POST"), (CERT_URL, "GET")):
        raise GoogleOAuthDenied()
    response = None
    try:
        response = POOL.request(
            method, url, body=body, headers=headers or {},
            redirect=False, retries=False, preload_content=False,
        )
        if response.status != 200:
            raise GoogleOAuthDenied()
        data = response.read(MAX_RESPONSE + 1, decode_content=True)
        if len(data) > MAX_RESPONSE:
            raise GoogleOAuthDenied()
        return SimpleNamespace(status=200, data=data, headers=response.headers)
    except (urllib3.exceptions.HTTPError, OSError, ValueError):
        raise GoogleOAuthDenied() from None
    finally:
        if response is not None:
            response.close()
            response.release_conn()


def _cert_request(url, method="GET", body=None, headers=None, timeout=None, **kwargs):
    # google-auth requests this exact X.509 endpoint to verify signatures.
    return _https(url, method=method, body=body, headers=headers)


def _verified_claims(claims, *, client, expected_nonce):
    """Additional binding checks after google-auth has verified the signature."""
    if not isinstance(claims, dict):
        raise GoogleOAuthDenied()
    nonce = claims.get("nonce")
    if (
        claims.get("iss") not in ("accounts.google.com", "https://accounts.google.com")
        or claims.get("aud") != client
        or claims.get("azp", client) != client
        or not isinstance(nonce, str)
        or not constant_time_compare(nonce, expected_nonce)
        or type(claims.get("exp")) is not int or claims["exp"] <= int(time.time())
        or type(claims.get("iat")) is not int or claims["iat"] > int(time.time()) + 30
    ):
        raise GoogleOAuthDenied()
    return VerifiedGoogleIdentity(
        subject=claims.get("sub"), email=claims.get("email"),
        email_verified=claims.get("email_verified"), hosted_domain=claims.get("hd", ""),
    )


def exchange_identity(code, challenge, config):
    from google.oauth2 import id_token
    from google.auth.exceptions import GoogleAuthError

    client, secret, redirect = config
    fields = urlencode({
        "grant_type": "authorization_code", "code": code, "client_id": client,
        "client_secret": secret, "redirect_uri": redirect,
        "code_verifier": challenge["verifier"],
    }).encode("ascii")
    try:
        reply = _https(TOKEN_URL, method="POST", body=fields, headers={
            "Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json",
        })
        data = json.loads(reply.data)
        token = data.get("id_token") if isinstance(data, dict) else None
        if not isinstance(token, str) or not 1 <= len(token) <= 16384:
            raise GoogleOAuthDenied()
        claims = id_token.verify_oauth2_token(token, _cert_request, audience=client)
        return _verified_claims(claims, client=client, expected_nonce=challenge["nonce"])
    except (ValueError, TypeError, GoogleAuthError, UnicodeError):
        raise GoogleOAuthDenied() from None


class GoogleStatusView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({"enabled": _configuration() is not None})


@method_decorator(csrf_protect, name="dispatch")
class GoogleStartView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth_google_start"

    def post(self, request):
        config = _configuration()
        if not config:
            return Response({"detail": "Google sign-in is unavailable."}, status=404)
        if request.user.is_authenticated:
            return Response({"detail": FAILURE}, status=409)
        client, _, redirect = config
        # Only one outstanding challenge per browser session.
        old = request.session.pop(SESSION_KEY, None)
        if isinstance(old, dict) and isinstance(old.get("state"), str):
            GoogleOAuthChallenge.objects.filter(state_digest=_digest(old["state"])).delete()
        now = timezone.now()
        GoogleOAuthChallenge.objects.filter(expires_at__lte=now).delete()
        state, nonce, verifier = (
            secrets.token_urlsafe(32), secrets.token_urlsafe(32), secrets.token_urlsafe(48)
        )
        GoogleOAuthChallenge.objects.create(
            state_digest=_digest(state), expires_at=now + timedelta(seconds=CHALLENGE_SECONDS),
        )
        request.session[SESSION_KEY] = {"state": state, "nonce": nonce, "verifier": verifier}
        authorization_url = AUTH_URL + "?" + urlencode({
            "client_id": client, "redirect_uri": redirect, "response_type": "code",
            "scope": "openid email", "state": state, "nonce": nonce,
            "code_challenge": _pkce(verifier), "code_challenge_method": "S256",
            "prompt": "select_account",
        })
        return Response({"authorization_url": authorization_url})


@method_decorator(csrf_protect, name="dispatch")
class GoogleCallbackView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth_google_callback"

    def post(self, request):
        config = _configuration()
        if not config:
            return Response({"detail": "Google sign-in is unavailable."}, status=404)
        if request.user.is_authenticated:
            return Response({"detail": FAILURE}, status=409)
        if not isinstance(request.data, dict):
            return Response({"detail": FAILURE}, status=400)
        state, code = request.data.get("state"), request.data.get("code")
        challenge = request.session.get(SESSION_KEY)
        if (
            not isinstance(state, str) or not 1 <= len(state) <= 128
            or not isinstance(challenge, dict)
            or not isinstance(challenge.get("state"), str)
            or not constant_time_compare(state, challenge["state"])
        ):
            return Response({"detail": FAILURE}, status=400)
        request.session.pop(SESSION_KEY, None)
        # The database delete is atomic even if two workers receive the same
        # session snapshot simultaneously. Consume before contacting Google.
        count, _ = GoogleOAuthChallenge.objects.filter(
            state_digest=_digest(state), expires_at__gt=timezone.now(),
        ).delete()
        if count != 1 or not isinstance(code, str) or not 1 <= len(code) <= 4096:
            return Response({"detail": FAILURE}, status=400)
        try:
            identity = exchange_identity(code, challenge, config)
            with transaction.atomic():
                user = resolve_google_account(identity)
                login(request, user, backend="django.contrib.auth.backends.ModelBackend")
                request.session["kakshya_session_started_at"] = int(time.time())
                from .views import serialize_user
                result = serialize_user(user)
        except (GoogleOAuthDenied, GoogleAccountDenied):
            logger.info("Google sign-in denied")
            return Response({"detail": FAILURE}, status=400)
        logger.info("Google sign-in completed")
        return Response(result)
