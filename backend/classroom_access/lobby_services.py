"""Portable, non-human class-lobby sessions and roster-based QR authorization.

Explicitly DOES NOT authorize teaching, resource reads, classroom uploads, or
ordinary Django account access. Teacher PIN redemption is a separate phase.
"""
import hashlib
import secrets
from django.core.cache import cache
from datetime import timedelta
from zoneinfo import ZoneInfo

from django.contrib.auth.hashers import check_password
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.utils import timezone

from authenticate.presentation import teacher_label
from classrooms.access import classroom_accepts_changes
from classrooms.models import Classroom
from operations.models import Institution

from .models import (
    ClassAccount, ClassLobbySession, ClassShift, ShiftActivationChallenge,
    RoomDevice, ShiftTeachingState,
)
from .room_services import valid_room_session
from .services import audit
from .section_shifts import shift_teacher


LOBBY_MAX_AGE = timedelta(hours=8)
CHALLENGE_MAX_AGE = timedelta(seconds=90)
ACTIVATION_EARLY = timedelta(minutes=15)


def _digest(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()

# Short-lived, high-entropy QR alternative. The teacher enters this on a
# personally authenticated device, NOT on the shared board. It never grants
# a teaching session, user identity, or private resource access.
MANUAL_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
MANUAL_CODE_SIZE = 12


def _manual_cache_key(compact):
    return "classroom:manual-shift-open:" + _digest(compact)


def issue_manual_activation_code(challenge_token):
    """Bind a readable code to the already restricted, 90-second QR challenge.

    Uses the existing shared Django cache, not a new table or migration.
    An unavailable cache disables manual opening but leaves QR available.
    """
    for _ in range(5):
        compact = "".join(
            secrets.choice(MANUAL_CODE_ALPHABET) for _ in range(MANUAL_CODE_SIZE)
        )
        try:
            if cache.add(_manual_cache_key(compact), challenge_token,
                         timeout=int(CHALLENGE_MAX_AGE.total_seconds())):
                return "-".join(compact[i:i + 4] for i in range(0, 12, 4))
        except Exception:
            return None
    return None


def resolve_manual_activation_code(*, code, teacher):
    """Revalidate class assignment/shift/device via the normal QR preview."""
    if not isinstance(code, str):
        raise PermissionDenied("Opening code is invalid or expired.")
    compact = code.upper().replace("-", "").replace(" ", "").strip()
    if (len(compact) != MANUAL_CODE_SIZE
            or any(character not in MANUAL_CODE_ALPHABET for character in compact)):
        raise PermissionDenied("Opening code is invalid or expired.")
    challenge = cache.get(_manual_cache_key(compact))
    if not challenge:
        raise PermissionDenied("Opening code is invalid or expired.")
    # A valid personal account must be entitled to this class. Never expose the
    # underlying challenge or class details until that check succeeds.
    preview_shift_activation(challenge_token=challenge, teacher=teacher)
    return challenge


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
    ).select_related("classroom").order_by("opens_at")
    for shift in shifts:
        try:
            local_today = now.astimezone(ZoneInfo(shift.timezone_name)).date()
        except (ValueError, KeyError):
            continue
        unfinished_turn = False
        if shift.status == ClassShift.Status.ACTIVE and (now >= shift.closes_at or shift.local_date != local_today):
            from .board_memory import board_lesson
            state = ShiftTeachingState.objects.filter(
                shift=shift, current_teacher__isnull=False, lobby_session=session,
            ).select_related("current_teacher").first()
            if state is not None:
                try:
                    board_lesson(shift=shift, teacher=state.current_teacher, state=state)
                except PermissionDenied:
                    pass
                else:
                    unfinished_turn = True
        if shift.local_date != local_today and not unfinished_turn:
            continue
        effective_status = (
            "expired" if shift.status in (ClassShift.Status.PLANNED, ClassShift.Status.ACTIVE)
            and now >= shift.closes_at and not unfinished_turn else shift.status
        )
        record = {
            "id": str(shift.pk),
            "class_id": str(shift.classroom_id),
            "class_name": shift.classroom.name,
            "class_subject": shift.classroom.subject,
            "label": shift.label,
            "opens_at": shift.opens_at,
            "closes_at": shift.closes_at,
            "status": effective_status,
            "revision": shift.revision,
        }
        if shift.status == ClassShift.Status.ACTIVE and (now < shift.closes_at or unfinished_turn):
            from .teaching_services import shift_teaching_summary
            record.update(shift_teaching_summary(
                shift, lobby_session=session, now=now,
            ))
        results.append(record)
    return results


def _activation_window_allowed(shift, *, now):
    """Allow QR activation for a planned class shift without a fixed timetable.

    Teacher identity is checked during authenticated challenge preview/approval.
    """
    if shift.status not in (ClassShift.Status.PLANNED, ClassShift.Status.ACTIVE):
        raise PermissionDenied("This shift is not available for activation.")
    if shift.status == ClassShift.Status.ACTIVE:
        from .models import ShiftTeachingState
        from .teaching_services import shift_can_transfer_board
        state = ShiftTeachingState.objects.filter(shift=shift).first()
        if not shift_can_transfer_board(shift, state, now=now):
            raise PermissionDenied(
                "This shift has a teaching turn or unfinished lesson. Finish or recover it before moving boards."
            )
    if now.astimezone(ZoneInfo(shift.timezone_name)).date() != shift.local_date:
        raise PermissionDenied("The shift is not scheduled for today.")
    if not shift.opens_at - ACTIVATION_EARLY <= now < shift.closes_at:
        raise PermissionDenied("The shift is outside its activation window.")

@transaction.atomic
def create_shift_activation_challenge(*, shift_id, session=None, room_session=None, now=None):
    """Issue a one-use QR only for this signed-in class or paired room board."""
    if (session is None) == (room_session is None):
        raise PermissionDenied("A valid board session is required.")
    # Match approval and claim ordering. Challenge insertion references the
    # board session; do not insert under a stale, concurrently revoked board.
    classroom_id = ClassShift.objects.values_list("classroom_id", flat=True).get(pk=shift_id)
    classroom = Classroom.objects.select_for_update().get(pk=classroom_id)
    shift = ClassShift.objects.select_for_update().get(pk=shift_id, classroom=classroom)
    if session is not None:
        ClassLobbySession.objects.select_for_update().get(pk=session.pk)
    else:
        RoomDevice.objects.select_for_update().get(pk=room_session.room_id)
    if not classroom.organization_id:
        raise PermissionDenied("Institution-owned classrooms only.")
    institution = Institution.objects.select_for_update().get(pk=classroom.organization_id)
    classroom.organization = institution
    now = now or timezone.now()
    if not classroom_accepts_changes(classroom):
        raise PermissionDenied("This class is unavailable.")
    if session is not None:
        session.refresh_from_db()
        if not _valid_lobby(session, now=now) or shift.classroom_id != session.class_account.classroom_id:
            raise PermissionDenied("Class board may only open its own shift.")
        match = {"lobby_session": session}
    else:
        room_session.refresh_from_db()
        if not valid_room_session(room_session, now=now):
            raise PermissionDenied("Room board is not paired.")
        room = room_session.room
        if (shift.classroom.organization_id != room.institution_id
                or not room.classrooms.filter(pk=shift.classroom_id).exists()):
            raise PermissionDenied("This class is not assigned to this room.")
        match = {"room_session": room_session}
        _require_planned_room_launch(shift, room_session=room_session, now=now)
    _activation_window_allowed(shift, now=now)
    if shift.status == ClassShift.Status.ACTIVE:
        from .models import ShiftTeachingState
        from .teaching_services import _is_own_board
        state = ShiftTeachingState.objects.get(shift=shift)
        if _is_own_board(
            state, room_session=room_session, lobby_session=session,
        ):
            raise PermissionDenied("This shift is already open on this board.")
    ShiftActivationChallenge.objects.filter(
        shift=shift, consumed_at__isnull=True, **match,
    ).update(consumed_at=now)
    raw = secrets.token_urlsafe(48)
    challenge = ShiftActivationChallenge.objects.create(
        shift=shift, token_digest=_digest(raw),
        expires_at=now + CHALLENGE_MAX_AGE, **match,
    )
    return challenge, raw


def _require_planned_room_launch(shift, *, room_session, now):
    # Planned room openings must retain the exact current launch authority.
    # An already-open idle shift uses the separate explicit transfer policy.
    if shift.status == ClassShift.Status.PLANNED:
        from .room_launch import paired_room_launch_ready
        if not paired_room_launch_ready(shift=shift, room_session=room_session, now=now):
            raise PermissionDenied("Waiting for the coordinator to launch this class in this room.")


def _check_challenge(*, challenge_token, user, now):
    if not isinstance(challenge_token, str) or not 32 <= len(challenge_token) <= 256:
        raise PermissionDenied("Activation challenge is invalid or expired.")
    challenge = ShiftActivationChallenge.objects.select_related(
        "shift__classroom__organization",
        "lobby_session__class_account__classroom__organization",
        "room_session__room__institution",
    ).filter(token_digest=_digest(challenge_token)).first()
    if not challenge or challenge.consumed_at is not None or now >= challenge.expires_at:
        raise PermissionDenied("Activation challenge is invalid or expired.")
    shift = challenge.shift
    if challenge.room_session_id is not None and challenge.lobby_session_id is None:
        room_session = challenge.room_session
        if not valid_room_session(room_session, now=now):
            raise PermissionDenied("Activation challenge is invalid or expired.")
        room = room_session.room
        if (shift.classroom.organization_id != room.institution_id or
                not room.classrooms.filter(pk=shift.classroom_id).exists()):
            raise PermissionDenied("Activation challenge is invalid or expired.")
        _require_planned_room_launch(shift, room_session=room_session, now=now)
    elif challenge.lobby_session_id is not None and challenge.room_session_id is None:
        if (shift.classroom_id != challenge.lobby_session.class_account.classroom_id
                or not _valid_lobby(challenge.lobby_session, now=now)):
            raise PermissionDenied("Activation challenge is invalid or expired.")
    else:
        raise PermissionDenied("Activation challenge is invalid or expired.")
    _activation_window_allowed(shift, now=now)
    if shift.status == ClassShift.Status.ACTIVE:
        from .models import ShiftTeachingState
        from .teaching_services import _is_own_board
        state = ShiftTeachingState.objects.get(shift=shift)
        if _is_own_board(
            state, room_session=challenge.room_session,
            lobby_session=challenge.lobby_session,
        ):
            raise PermissionDenied("This shift is already open on this board.")
    if not getattr(user, "is_authenticated", False) or not shift_teacher(user, shift):
        raise PermissionDenied("Only an authorized class teacher may activate this shift.")
    if shift.weekly_routine_id:
        from .weekly_routines import _day_override
        special = _day_override(shift.weekly_routine, shift.local_date)
    else:
        special = None
    if (shift.weekly_routine_id and shift.weekly_routine.teacher_id
            and special is None and user.pk != shift.weekly_routine.teacher_id):
        raise PermissionDenied("This opening is assigned to another teacher.")
    if shift.weekly_routine_id and (
        shift.weekly_routine.period_templates.exists() or special is not None
    ):
        first = shift.periods.order_by("scheduled_start_at", "position").first()
        if first is None or first.teacher_id != user.pk:
            raise PermissionDenied("The first scheduled teacher must approve the opening.")
    return challenge


def preview_shift_activation(*, challenge_token, teacher, now=None):
    now = now or timezone.now()
    challenge = _check_challenge(
        challenge_token=challenge_token, user=teacher, now=now,
    )
    shift = challenge.shift
    return {
        "shift_id": str(shift.pk),
        "class_id": str(shift.classroom_id),
        "institution_id": str(shift.classroom.organization_id),
        "teacher_id": str(teacher.pk),
        "class_name": shift.classroom.name,
        "institution_name": shift.classroom.organization.name,
        "shift_label": shift.label,
        "shift_start": shift.opens_at,
        "shift_end": shift.closes_at,
        "teacher_name": teacher_label(teacher.display_name, board_id=teacher.pk),
        "expires_at": challenge.expires_at,
        "confirmation_required": True,
        "board_transfer": shift.status == ClassShift.Status.ACTIVE,
        "target_board": (
            challenge.room_session.room.name
            if challenge.room_session_id is not None
            else "Legacy class board"
        ),
    }


@transaction.atomic
def approve_shift_activation(*, challenge_token, teacher, confirmed, now=None):
    if not getattr(teacher, "is_authenticated", False):
        raise PermissionDenied("Only an authorized class teacher may activate this shift.")
    if confirmed is not True:
        raise ValidationError("Explicit teacher confirmation is required.")
    # Recheck under the shift row lock: repeated/concurrent approval must
    # never activate the same shift twice.
    if not isinstance(challenge_token, str) or not 32 <= len(challenge_token) <= 256:
        raise PermissionDenied("Activation challenge is invalid or expired.")
    found = ShiftActivationChallenge.objects.filter(
        token_digest=_digest(challenge_token),
    ).values_list(
        "shift_id", "shift__classroom_id", "lobby_session_id",
        "room_session_id", "room_session__room_id",
    ).first()
    if found is None:
        raise PermissionDenied("Activation challenge is invalid or expired.")
    shift_id, classroom_id, lobby_id, room_session_id, room_id = found
    # Same write order as PIN claim/checkpoint: classroom -> shift -> state
    # -> physical room (or legacy lobby) -> institution. The classroom lock
    # also fences legacy password generation rotation. Room revocation owns
    # the room lock before updating its sessions, never lock the session first.
    classroom = Classroom.objects.select_for_update().get(pk=classroom_id)
    shift = ClassShift.objects.select_for_update().get(
        pk=shift_id, classroom_id=classroom_id,
    )
    state = ShiftTeachingState.objects.select_for_update().filter(shift=shift).first()
    if lobby_id is not None and room_session_id is None:
        ClassLobbySession.objects.select_for_update().get(pk=lobby_id)
    elif room_session_id is not None and lobby_id is None and room_id is not None:
        RoomDevice.objects.select_for_update().get(pk=room_id)
    else:
        raise PermissionDenied("Activation challenge is invalid or expired.")
    if not classroom.organization_id:
        raise PermissionDenied("Institution-owned classrooms only.")
    institution = Institution.objects.select_for_update().get(pk=classroom.organization_id)
    teacher.refresh_from_db(fields=["is_active"])
    if not institution.active or not teacher.is_active:
        raise PermissionDenied("Only an authorized class teacher may activate this shift.")
    # Read the challenge and its related board, class, membership and
    # entitlement again after all locks. Time spent waiting must not extend
    # the lifetime of a challenge (explicit now remains usable by tests).
    now = now or timezone.now()
    challenge = _check_challenge(
        challenge_token=challenge_token, user=teacher, now=now,
    )
    # Never discard a live board turn. A teacher-approved transfer updates
    # only the *idle* shift's board binding. The original activation and all
    # committed Class Memory records remain intact.
    transferring = shift.status == ClassShift.Status.ACTIVE
    if transferring:
        from .teaching_services import shift_can_transfer_board
        if state is None or not shift_can_transfer_board(shift, state, now=now):
            raise PermissionDenied("The previous board started teaching. Finish or recover it first.")
        state.room_session = challenge.room_session
        state.lobby_session = challenge.lobby_session
        state.failed_attempts = 0
        state.failed_window_at = None
        state.locked_until = None
        state.save(update_fields=[
            "room_session", "lobby_session", "failed_attempts",
            "failed_window_at", "locked_until",
        ])
        shift.revision += 1
        shift.save(update_fields=["revision"])
    else:
        shift.status = ClassShift.Status.ACTIVE
        shift.activated_by = teacher
        shift.activated_at = now
        shift.revision += 1
        shift.save(update_fields=["status", "activated_by", "activated_at", "revision"])
        ShiftTeachingState.objects.create(
            shift=shift,
            room_session=challenge.room_session,
            lobby_session=challenge.lobby_session,
        )
    challenge.consumed_at = now
    challenge.approved_by = teacher
    challenge.save(update_fields=["consumed_at", "approved_by"])
    ShiftActivationChallenge.objects.filter(
        shift=shift, consumed_at__isnull=True,
    ).update(consumed_at=now)
    if not transferring and challenge.room_session_id:
        from .room_launch import finish_room_launch
        finish_room_launch(
            shift=shift, room_session=challenge.room_session,
        )
    if challenge.room_session_id:
        from .room_launch import approve_room_day
        # A personally signed-in teacher has explicitly approved this
        # physical room session, either to open its first shift or safely
        # transfer an idle class. Both count as the first QR for this room/day.
        # Cache only after commit: rollback must never grant day authorization.
        transaction.on_commit(lambda: approve_room_day(
            room_session=challenge.room_session, day=shift.local_date,
        ))
    audit(
        institution=shift.classroom.organization, classroom=shift.classroom,
        actor=teacher,
        action=("class_shift_board_transferred" if transferring
                else "class_shift_activated"),
        target_id=shift.pk,
    )
    return shift
