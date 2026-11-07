"""Portable, non-human class-lobby sessions and first-period QR authorization.

Explicitly DOES NOT authorize teaching, resource reads, classroom uploads, or
ordinary Django account access. Teacher PIN redemption is a separate phase.
"""
import hashlib
import secrets
from datetime import timedelta
from zoneinfo import ZoneInfo

from django.contrib.auth.hashers import check_password
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.utils import timezone

from classrooms.access import classroom_accepts_changes

from .models import (
    ClassAccount, ClassLobbySession, ClassShift, ShiftActivationChallenge,
    TeachingPeriod,
)
from .services import audit, eligible_teacher


LOBBY_MAX_AGE = timedelta(hours=8)
CHALLENGE_MAX_AGE = timedelta(seconds=90)
ACTIVATION_EARLY = timedelta(minutes=15)
ACTIVATION_LATE = timedelta(minutes=15)


def _digest(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _valid_lobby(session, *, now):
    account = session.class_account
    return (
        bool(account.enabled)
        and bool(account.classroom.organization_id)
        and classroom_accepts_changes(account.classroom)
        and account.generation == session.account_generation
        and session.revoked_at is None
        and session.expires_at > now
    )


@transaction.atomic
def open_class_lobby(*, login_name, password, now=None):
    """Returns (lobby, opaque_cookie) only on correct strong class credentials."""
    now = now or timezone.now()
    if not isinstance(login_name, str) or not isinstance(password, str):
        raise PermissionDenied("Invalid class credentials.")
    normalized = login_name.strip().lower()
    if len(normalized) > 80 or len(password) > 512 or not normalized or not password:
        raise PermissionDenied("Invalid class credentials.")
    account = ClassAccount.objects.select_related(
        "classroom__organization",
    ).filter(login_name=normalized).first()
    if not account:
        # Do comparable hashing work for nonexistent identifiers.
        check_password(password, "pbkdf2_sha256$870000$aaaaaaaaaaaaaa$59+cRGCjXhc4YCTHMp+xaVOpMTm2AwbPrmB+mRdQfuk=")
        raise PermissionDenied("Invalid class credentials.")
    if not check_password(password, account.password_hash):
        raise PermissionDenied("Invalid class credentials.")
    if not account.enabled or not classroom_accepts_changes(account.classroom):
        raise PermissionDenied("Invalid class credentials.")
    cookie = secrets.token_urlsafe(48)
    lobby = ClassLobbySession.objects.create(
        class_account=account,
        token_digest=_digest(cookie),
        account_generation=account.generation,
        expires_at=now + LOBBY_MAX_AGE,
    )
    return lobby, cookie


def class_lobby_from_cookie(*, token, now=None):
    now = now or timezone.now()
    if not isinstance(token, str) or not 32 <= len(token) <= 256:
        raise PermissionDenied("Class lobby session is missing or expired.")
    session = ClassLobbySession.objects.select_related(
        "class_account__classroom__organization",
    ).filter(token_digest=_digest(token)).first()
    if not session or not _valid_lobby(session, now=now):
        raise PermissionDenied("Class lobby session is missing or expired.")
    return session


@transaction.atomic
def close_class_lobby(*, session, now=None):
    now = now or timezone.now()
    session = ClassLobbySession.objects.select_for_update().get(pk=session.pk)
    if session.revoked_at is None:
        session.revoked_at = now
        session.save(update_fields=["revoked_at"])
    ShiftActivationChallenge.objects.filter(
        lobby_session=session, consumed_at__isnull=True,
    ).update(consumed_at=now)


def today_class_shifts(*, session, now=None):
    """Institution-local today; no student roster, PIN, or private materials."""
    now = now or timezone.now()
    results = []
    shifts = ClassShift.objects.filter(
        classroom_id=session.class_account.classroom_id,
        opens_at__lt=now + timedelta(days=1),
        closes_at__gt=now - timedelta(days=1),
    ).prefetch_related("periods__teacher").order_by("opens_at")
    for shift in shifts:
        try:
            local_today = now.astimezone(ZoneInfo(shift.timezone_name)).date()
        except (ValueError, KeyError):
            continue
        if shift.local_date != local_today:
            continue
        if shift.status in (ClassShift.Status.CLOSED, ClassShift.Status.CANCELLED):
            continue
        effective_status = (
            "expired" if now >= shift.closes_at else shift.status
        )
        record = {
            "id": str(shift.pk),
            "label": shift.label,
            "opens_at": shift.opens_at,
            "closes_at": shift.closes_at,
            "status": effective_status,
            "remaining_periods": [],
        }
        if effective_status == ClassShift.Status.ACTIVE:
            for period in shift.periods.all():
                if period.status in (
                    TeachingPeriod.Status.COMPLETED,
                    TeachingPeriod.Status.CANCELLED,
                ):
                    continue
                record["remaining_periods"].append({
                    "id": str(period.pk),
                    "teacher_name": period.teacher.display_name or period.teacher.username,
                    "subject": period.subject,
                    "position": period.position,
                    "starts_at": period.effective_start_at,
                    "ends_at": period.effective_end_at,
                    "status": period.status,
                })
        results.append(record)
    return results


def _first_teacher_or_denied(shift, *, now):
    if shift.status != ClassShift.Status.PLANNED:
        raise PermissionDenied("This shift is not available for activation.")
    first = shift.periods.select_related("teacher").order_by("position").first()
    if first is None or not eligible_teacher(first.teacher, shift.classroom):
        raise PermissionDenied("The first scheduled teacher is not eligible.")
    if not (first.effective_start_at - ACTIVATION_EARLY <= now <=
            first.effective_start_at + ACTIVATION_LATE and now < shift.closes_at):
        raise PermissionDenied("The shift is outside its activation window.")
    if now.astimezone(ZoneInfo(shift.timezone_name)).date() != shift.local_date:
        raise PermissionDenied("The shift is not scheduled for today.")
    return first


@transaction.atomic
def create_shift_activation_challenge(*, session, shift_id, now=None):
    now = now or timezone.now()
    # Lock the shift so multiple simultaneous lobbies cannot create
    # mismatched shift states.
    shift = ClassShift.objects.select_for_update().select_related(
        "classroom__organization",
    ).get(pk=shift_id, classroom_id=session.class_account.classroom_id)
    if not _valid_lobby(session, now=now):
        raise PermissionDenied("Class lobby session is missing or expired.")
    _first_teacher_or_denied(shift, now=now)
    ShiftActivationChallenge.objects.filter(
        shift=shift, lobby_session=session, consumed_at__isnull=True,
    ).update(consumed_at=now)
    challenge_token = secrets.token_urlsafe(48)
    challenge = ShiftActivationChallenge.objects.create(
        shift=shift,
        lobby_session=session,
        token_digest=_digest(challenge_token),
        expires_at=now + CHALLENGE_MAX_AGE,
    )
    return challenge, challenge_token


def _check_challenge(*, challenge_token, user, now):
    if not isinstance(challenge_token, str) or not 32 <= len(challenge_token) <= 256:
        raise PermissionDenied("Activation challenge is invalid or expired.")
    challenge = ShiftActivationChallenge.objects.select_related(
        "shift__classroom__organization",
        "lobby_session__class_account__classroom__organization",
    ).filter(token_digest=_digest(challenge_token)).first()
    if not challenge or challenge.consumed_at is not None or now >= challenge.expires_at:
        raise PermissionDenied("Activation challenge is invalid or expired.")
    shift = challenge.shift
    if shift.classroom_id != challenge.lobby_session.class_account.classroom_id:
        raise PermissionDenied("Activation challenge is invalid or expired.")
    if not _valid_lobby(challenge.lobby_session, now=now):
        raise PermissionDenied("Activation challenge is invalid or expired.")
    first = _first_teacher_or_denied(shift, now=now)
    if not getattr(user, "is_authenticated", False) or first.teacher_id != user.id:
        raise PermissionDenied("Only the assigned first teacher may activate this shift.")
    if not eligible_teacher(user, shift.classroom):
        raise PermissionDenied("Only the assigned first teacher may activate this shift.")
    return challenge, first


def preview_shift_activation(*, challenge_token, teacher, now=None):
    now = now or timezone.now()
    challenge, first = _check_challenge(
        challenge_token=challenge_token, user=teacher, now=now,
    )
    shift = challenge.shift
    return {
        "class_name": shift.classroom.name,
        "institution_name": shift.classroom.organization.name,
        "shift_label": shift.label,
        "shift_start": shift.opens_at,
        "shift_end": shift.closes_at,
        "first_subject": first.subject,
        "teacher_name": teacher.display_name or teacher.username,
        "expires_at": challenge.expires_at,
        "confirmation_required": True,
    }


@transaction.atomic
def approve_shift_activation(*, challenge_token, teacher, confirmed, now=None):
    now = now or timezone.now()
    if confirmed is not True:
        raise ValidationError("Explicit teacher confirmation is required.")
    # Recheck under the shift row lock: repeated/concurrent approval must
    # never activate the same shift twice.
    if not isinstance(challenge_token, str) or not 32 <= len(challenge_token) <= 256:
        raise PermissionDenied("Activation challenge is invalid or expired.")
    found = ShiftActivationChallenge.objects.filter(
        token_digest=_digest(challenge_token),
    ).values_list("shift_id", "lobby_session_id").first()
    if found is None:
        raise PermissionDenied("Activation challenge is invalid or expired.")
    shift_id, lobby_id = found
    shift = ClassShift.objects.select_for_update().get(pk=shift_id)
    # Serialize approval with class-lobby logout/credential invalidation.
    # Otherwise a QR could activate a shift while its lobby is being revoked.
    ClassLobbySession.objects.select_for_update().get(pk=lobby_id)
    challenge, _ = _check_challenge(
        challenge_token=challenge_token, user=teacher, now=now,
    )
    # This is the only service that activates shift. Still no teaching access.
    shift.status = ClassShift.Status.ACTIVE
    shift.activated_by = teacher
    shift.activated_at = now
    shift.revision += 1
    shift.save(update_fields=["status", "activated_by", "activated_at", "revision"])
    challenge.consumed_at = now
    challenge.approved_by = teacher
    challenge.save(update_fields=["consumed_at", "approved_by"])
    ShiftActivationChallenge.objects.filter(
        shift=shift, consumed_at__isnull=True,
    ).update(consumed_at=now)
    audit(
        institution=shift.classroom.organization, classroom=shift.classroom,
        actor=teacher, action="class_shift_activated", target_id=shift.pk,
    )
    return shift
