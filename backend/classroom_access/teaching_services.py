"""Restricted class-board teacher handoffs using teacher-specific daily PINs.

The coordinator launches a scheduled shift on a paired room; an assigned
teacher personally approves its one-time QR/manual opening code. Only then
may a selected teacher's daily PIN start their native Django TeachingSession.
The PIN is not personal Django authentication: only explicitly shared
class-attached materials and class-scoped teaching writes are authorized.
"""
import hashlib
import hmac
import re
import secrets
from datetime import timedelta
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.utils import timezone

from authenticate.presentation import teacher_label
from authenticate.models import User
from classrooms.models import ClassMembership, Classroom
from .models import (
    ClassShift, InstitutionDailyClassPin, TeacherDailyPin, TeachingPeriod,
    ShiftTeachingState, ShiftTeacherPinUse,
)
from .section_shifts import shift_teacher
from .services import eligible_teacher, require_coordinator, check_teacher_daily_pin


NEPAL_ZONE = ZoneInfo("Asia/Kathmandu")
ATTEMPT_WINDOW = timedelta(minutes=15)
ATTEMPT_LIMIT = 5
TEACHING_EARLY = timedelta(minutes=10)


def nepal_day(now=None):
    return (now or timezone.now()).astimezone(NEPAL_ZONE).date()


def _verifier(institution_id, on_date, pin):
    # A keyed digest is essential for a four-digit code; do not log the PIN.
    pepper = getattr(settings, "KAKSHYA_CLASS_PIN_PEPPER", "") or settings.SECRET_KEY
    raw = f"shared-classroom-v1:{institution_id}:{on_date.isoformat()}:{pin}"
    return hmac.new(
        str(pepper).encode("utf-8"), raw.encode("utf-8"), hashlib.sha256,
    ).hexdigest()


def pin_status(*, institution, now=None):
    today = nepal_day(now)
    record = InstitutionDailyClassPin.objects.filter(
        institution=institution, local_date=today, revoked_at__isnull=True,
    ).first()
    return {
        "local_date": today.isoformat(),
        "issued": record is not None,
        "issued_at": record.issued_at if record else None,
        "generation": record.generation if record else None,
    }


@transaction.atomic
def issue_shared_pin(*, coordinator, institution, now=None):
    now = now or timezone.now()
    # Lock BEFORE checking current issuer authority. The coordinator may
    # have been removed while waiting for another PIN operation.
    from operations.models import Institution
    institution = Institution.objects.select_for_update().get(pk=institution.pk)
    require_coordinator(coordinator, institution)
    record = InstitutionDailyClassPin.objects.select_for_update().filter(
        institution=institution, local_date=nepal_day(now),
    ).first()
    for _ in range(100):
        pin = f"{secrets.randbelow(10000):04d}"
        candidate = _verifier(institution.pk, nepal_day(now), pin)
        if record is None or not hmac.compare_digest(record.verifier, candidate):
            break
    else:
        raise ValidationError("Could not rotate the PIN.")
    if record is None:
        record = InstitutionDailyClassPin.objects.create(
            institution=institution, local_date=nepal_day(now),
            verifier=candidate,
            issued_by=coordinator,
        )
    else:
        record.verifier = candidate
        record.issued_by = coordinator
        record.issued_at = now
        record.revoked_at = None
        record.generation += 1
        record.save(update_fields=[
            "verifier", "issued_by", "issued_at", "revoked_at", "generation",
        ])
    return {"local_date": record.local_date.isoformat(), "pin": pin,
            "generation": record.generation}


@transaction.atomic
def revoke_shared_pin(*, coordinator, institution, now=None):
    now = now or timezone.now()
    from operations.models import Institution
    institution = Institution.objects.select_for_update().get(pk=institution.pk)
    require_coordinator(coordinator, institution)
    record = InstitutionDailyClassPin.objects.select_for_update().filter(
        institution=institution, local_date=nepal_day(now),
        revoked_at__isnull=True,
    ).first()
    if record is None:
        return False
    record.revoked_at = now
    record.generation += 1
    record.save(update_fields=["revoked_at", "generation"])
    return True


def roster_for_shift(shift):
    """Only active, personally entitled and class-assigned teachers appear."""
    from operations.models import SectionOpening
    binding = SectionOpening.objects.filter(pk=shift.pk).first()
    if binding:
        return [m.user for m in binding.teachers.select_related('user') if shift_teacher(m.user, shift)]
    members = ClassMembership.objects.filter(
        classroom=shift.classroom, role=ClassMembership.Role.TEACHER,
        status=ClassMembership.Status.ACTIVE,
    ).select_related("user")
    # A named weekly period is reserved for its scheduled teacher.
    # Unassigned/all-day routines retain the usual eligible class roster.
    if shift.weekly_routine_id:
        scheduled = shift.weekly_routine
        from .weekly_routines import _day_override
        special = _day_override(scheduled, shift.local_date)
        if scheduled.period_templates.exists() or special is not None:
            members = members.filter(
                user_id__in=TeachingPeriod.objects.filter(
                    shift=shift,
                ).values_list("teacher_id", flat=True),
            )
        elif scheduled.teacher_id:
            members = members.filter(user_id=scheduled.teacher_id)
    return [member.user for member in members
            if eligible_teacher(member.user, shift.classroom)]


def _is_own_board(state, *, room_session=None, lobby_session=None):
    return (
        (room_session is not None and state.room_session_id == room_session.pk
         and state.lobby_session_id is None)
        or (lobby_session is not None and state.lobby_session_id == lobby_session.pk
            and state.room_session_id is None)
    )


def _require_board_binding(state, *, room_session=None, lobby_session=None, now=None):
    now = now or timezone.now()
    if not _is_own_board(state, room_session=room_session, lobby_session=lobby_session):
        raise PermissionDenied("The shift was opened on another board.")
    if room_session is not None:
        from .room_services import valid_room_session
        if not valid_room_session(room_session, now=now):
            raise PermissionDenied("This room board is no longer paired.")
        room = room_session.room
        if (state.shift.classroom.organization_id != room.institution_id
                or not room.classrooms.filter(pk=state.shift.classroom_id).exists()):
            raise PermissionDenied("This room is not assigned to that class.")
    if lobby_session is not None:
        from .lobby_services import _valid_lobby
        if not _valid_lobby(lobby_session, now=now):
            raise PermissionDenied("This class board session has expired.")


def shift_can_transfer_board(shift, state, *, now=None):
    """An approved opener may move an *idle* opened shift to another board.

    No automatic takeover is allowed. This merely advertises eligibility for
    the ordinary personally authenticated teacher QR/manual approval. A live
    or interrupted Django TeachingSession must be saved/recovered first.
    """
    from teaching.models import TeachingSession

    now = now or timezone.now()
    return bool(
        shift.status == ClassShift.Status.ACTIVE
        # A QR may open a shift shortly *before* its teaching start.
        # The stricter QR window is checked again on issue/preview/approve.
        and now < shift.closes_at
        and now.astimezone(ZoneInfo(shift.timezone_name)).date() == shift.local_date
        and state is not None
        and state.current_teacher_id is None
        and state.started_at is None
        and not TeachingSession.objects.filter(
            classroom=shift.classroom,
            status=TeachingSession.Status.ACTIVE,
        ).exists()
    )


def _day_override_for_roster(shift):
    from .weekly_routines import _day_override
    return _day_override(shift.weekly_routine, shift.local_date) is not None


def _period_for_teacher_now(*, shift, teacher, now):
    """Only a dated, scheduled period may be claimed by its assigned teacher."""
    if not shift.weekly_routine_id:
        return None
    periods = TeachingPeriod.objects.filter(shift=shift, teacher=teacher,
        scheduled_end_at__gt=now).order_by("scheduled_start_at", "position")
    # If this teacher is already in their own period, prefer that period
    # over a nearby upcoming one.
    return (periods.filter(scheduled_start_at__lte=now).first()
            or periods.filter(scheduled_start_at__lte=now + TEACHING_EARLY).first())


def _period_startable(period):
    return bool(period and (
        (period.status == TeachingPeriod.Status.SCHEDULED and period.teaching_session_id is None)
        or (period.status == TeachingPeriod.Status.COMPLETED
            and period.teaching_session_id
            and period.teaching_session.status == "ended"
            and hasattr(period.teaching_session, "class_memory"))
    ))


def _returning_teacher_allowed(*, shift, teacher, room, period):
    """Re-entry requires a fresh PIN and a previously saved teaching turn."""
    if period is not None:
        return _period_startable(period)
    from teaching.models import TeachingSession
    return TeachingSession.objects.filter(
        classroom=shift.classroom, started_by=teacher, status="ended",
        class_memory__isnull=False, current_stage__board_turn__shift_id=str(shift.pk),
    ).exists()


def _board_roster_payload(shift, *, room=None, now=None):
    """The minimal, class-scoped teacher chooser for a paired device.

    A room cookie can see the assigned teacher roster but not PIN values,
    private account details or any teacher materials before a valid claim.
    """
    now = now or timezone.now()
    roster = roster_for_shift(shift)
    from operations.models import SectionOpening
    opening = SectionOpening.objects.filter(pk=shift.pk).first()
    assigned_count = opening.teachers.count() if opening else ClassMembership.objects.filter(
        classroom=shift.classroom,
        role=ClassMembership.Role.TEACHER,
        status=ClassMembership.Status.ACTIVE,
    ).count()
    claimed = set(ShiftTeacherPinUse.objects.filter(
        shift=shift, classroom=shift.classroom, local_date=shift.local_date,
        room=room,
    ).values_list("teacher_id", flat=True))
    issued_ids = set(TeacherDailyPin.objects.filter(
        institution_id=shift.classroom.organization_id,
        local_date=shift.local_date, revoked_at__isnull=True,
        teacher_id__in=[teacher.pk for teacher in roster],
    ).values_list("teacher_id", flat=True))
    subjects_by_teacher = {}
    for teacher_id, subject in TeachingPeriod.objects.filter(
        shift=shift, teacher_id__in=[teacher.pk for teacher in roster],
    ).values_list("teacher_id", "subject"):
        value = (subject or "").strip()
        subjects = subjects_by_teacher.setdefault(teacher_id, [])
        if value and value not in subjects:
            subjects.append(value)
    valid_day = nepal_day(now) == shift.local_date
    has_period_plan = bool(
        shift.weekly_routine_id
        and (shift.weekly_routine.period_templates.exists()
             or _day_override_for_roster(shift))
    )
    current_periods = {}
    upcoming_teacher_ids = set()
    if has_period_plan:
        for period in TeachingPeriod.objects.filter(
            shift=shift, scheduled_start_at__lte=now + TEACHING_EARLY,
            scheduled_end_at__gt=now,
        ).order_by("scheduled_start_at", "position"):
            current_periods.setdefault(period.teacher_id, period)
        upcoming_teacher_ids = set(TeachingPeriod.objects.filter(
            shift=shift, status=TeachingPeriod.Status.SCHEDULED,
            scheduled_start_at__gt=now,
        ).values_list("teacher_id", flat=True))
    return {
        "pin_issued": bool(issued_ids) and valid_day,
        # Counts only: board must not expose inactive teachers' identities or
        # entitlement details. The signed-in coordinator gets diagnostics.
        "assigned_teacher_count": assigned_count,
        "unavailable_teacher_count": max(0, assigned_count - len(roster)),
        "teachers": [{
            "id": str(teacher.pk),
            "name": teacher_label(teacher.display_name, board_id=teacher.pk),
            # Keep the historical/audit meaning: this teacher has used a
            # PIN at least once on this shift and physical room.
            "used_today": teacher.pk in claimed,
            # Separate permission-to-start from history; a teacher may
            # return for a different scheduled, still-unused period.
            "can_start_now": (
                valid_day
                and (
                    not has_period_plan
                    or bool(current_periods.get(teacher.pk)
                            and _period_startable(current_periods[teacher.pk]))
                )
                and (
                    teacher.pk not in claimed or _returning_teacher_allowed(
                        shift=shift, teacher=teacher, room=room,
                        period=current_periods.get(teacher.pk),
                    )
                )
            ),
            "upcoming_today": teacher.pk in upcoming_teacher_ids,
            "available_now": (
                not has_period_plan
                or bool(current_periods.get(teacher.pk)
                        and _period_startable(current_periods[teacher.pk]))
            ),
            "pin_issued": valid_day and teacher.pk in issued_ids,
            "subjects": subjects_by_teacher.get(teacher.pk, []),
        } for teacher in roster],
    }


def planned_room_day_summary(shift, *, room_session=None, now=None):
    """After first-person QR approval for this physical room/day, show roster.

    This is not teacher authentication: each later session requires a fresh
    class/shift-scoped PIN claim. Transfers and unpaired boards cannot inherit
    this authorization.
    """
    from .room_launch import room_day_approved, paired_room_launch_ready
    now = now or timezone.now()
    if (shift.status != ClassShift.Status.PLANNED or room_session is None
            or now.astimezone(NEPAL_ZONE).date() != shift.local_date
            or not shift.opens_at - TEACHING_EARLY <= now < shift.closes_at
            or not paired_room_launch_ready(
                shift=shift, room_session=room_session, now=now,
            ) or not room_day_approved(
                room_session=room_session, day=shift.local_date, now=now,
            )):
        return {"pin_open_ready": False}
    return {
        "pin_open_ready": True,
        "current_teacher_id": None,
        "current_teacher_name": None,
        "teaching_started_at": None,
        "pin_locked": False,
        **_board_roster_payload(shift, room=room_session.room, now=now),
    }


def shift_teaching_summary(shift, *, room_session=None, lobby_session=None, now=None):
    """Safe board-only roster; never disclose PIN, assets or verifier."""
    now = now or timezone.now()
    if shift.status != ClassShift.Status.ACTIVE:
        return {"teaching_ready": False}
    state = ShiftTeachingState.objects.filter(shift=shift).first()
    if state is None:
        return {"teaching_ready": False, "transfer_available": False}
    if not _is_own_board(
        state, room_session=room_session, lobby_session=lobby_session,
    ):
        return {
            "teaching_ready": False,
            "transfer_available": shift_can_transfer_board(shift, state, now=now),
        }
    if room_session is not None:
        from .room_services import valid_room_session
        if not valid_room_session(room_session, now=now):
            return {"teaching_ready": False}
    if lobby_session is not None:
        from .lobby_services import _valid_lobby
        if not _valid_lobby(lobby_session, now=now):
            return {"teaching_ready": False}
    return {
        "teaching_ready": True,
        **_board_roster_payload(
            shift,
            room=state.room_session.room if state.room_session_id else None,
            now=now,
        ),
        "current_teacher_id": str(state.current_teacher_id) if state.current_teacher_id else None,
        "current_teacher_name": (
            (teacher_label(state.current_teacher.display_name, board_id=state.current_teacher_id))
            if state.current_teacher_id else None
        ),
        "teaching_started_at": state.started_at,
        "pin_locked": bool(state.locked_until and now < state.locked_until),
    }


@transaction.atomic
def claim_shift_teacher(*, shift, teacher_id, pin,
                        room_session=None, lobby_session=None, now=None):
    if (room_session is None) == (lobby_session is None):
        raise PermissionDenied("Exactly one valid board session is required.")
    # A planned shift can be edited by the coordinator until it begins.
    # Align with update_shift's lock order (class -> shift), and serialize
    # native TeachingSession starts on the classroom row.
    Classroom.objects.select_for_update().get(pk=shift.classroom_id)
    shift = ClassShift.objects.select_for_update().get(pk=shift.pk)
    followup_open = (
        shift.status == ClassShift.Status.PLANNED
        and room_session is not None and lobby_session is None
    )
    if shift.status != ClassShift.Status.ACTIVE and not followup_open:
        raise PermissionDenied(
            "The coordinator must launch this class and an assigned teacher must approve its opening code."
        )
    # Do not SELECT FOR UPDATE across the nullable current_teacher FK:
    # PostgreSQL rejects a lock on the nullable side of an outer join.
    state = ShiftTeachingState.objects.select_for_update().filter(
        shift=shift,
    ).first()
    if state is None and not followup_open:
        raise PermissionDenied("This shift must be opened on a supported board.")
    if state is not None and followup_open:
        raise PermissionDenied("The shift must be opened through the existing board state.")
    # An unrelated board must not learn whether the bound board has a
    # current teacher. Reject the wrong binding before returning busy state.
    # The full fresh session and authorization checks below still apply.
    if state is not None and not _is_own_board(
            state, room_session=room_session, lobby_session=lobby_session):
        raise PermissionDenied("The shift was opened on another board.")
    if state is not None and state.current_teacher_id:
        raise ValidationError("End the current teacher's session before handing over.")
    try:
        teacher = User.objects.filter(pk=teacher_id).first()
    except (ValidationError, ValueError, TypeError):
        teacher = None
    if teacher is None or not shift_teacher(teacher, shift):
        raise PermissionDenied("Only assigned class teachers can teach.")
    room = room_session.room if room_session else None
    if room is not None:
        from .models import RoomDevice
        RoomDevice.objects.select_for_update().get(pk=room.pk)
    if lobby_session is not None:
        from .models import ClassLobbySession
        ClassLobbySession.objects.select_for_update().get(pk=lobby_session.pk)

    # The first teacher check is only a fast rejection. It happened before
    # acquiring the institution lock, so an owner/staff revocation could have
    # committed while this request waited for that lock. Never start a board
    # lesson on that stale authorization decision.
    from operations.models import Institution
    locked_institution = Institution.objects.select_for_update().get(
        pk=shift.classroom.organization_id,
    )
    teacher.refresh_from_db(fields=["is_active"])
    if not locked_institution.active or not shift_teacher(teacher, shift):
        raise PermissionDenied("Only currently assigned class teachers can teach.")
    # Time spent waiting for classroom, shift, state, board or institution
    # locks must not extend the permission window. A supplied clock is for
    # deterministic internal tests; HTTP callers never supply one.
    now = now or timezone.now()
    if (now.astimezone(ZoneInfo(shift.timezone_name)).date() != shift.local_date
            or not shift.opens_at - TEACHING_EARLY <= now < shift.closes_at):
        raise PermissionDenied("Teaching is outside the class shift.")
    if lobby_session is not None:
        lobby_session.refresh_from_db()
        _require_board_binding(state, lobby_session=lobby_session, now=now)
    if shift.weekly_routine_id:
        from .weekly_routines import _day_override
        special = _day_override(shift.weekly_routine, shift.local_date)
    else:
        special = None
    if (shift.weekly_routine_id and shift.weekly_routine.teacher_id
            and special is None and teacher.pk != shift.weekly_routine.teacher_id):
        raise PermissionDenied("This teaching slot is assigned to another teacher.")
    has_period_plan = bool(shift.weekly_routine_id and
                           (shift.weekly_routine.period_templates.exists()
                            or special is not None))
    current_period = (_period_for_teacher_now(
        shift=shift, teacher=teacher, now=now,
    ) if has_period_plan else None)
    if has_period_plan and current_period is None:
        raise PermissionDenied("This teacher is not scheduled for the current period.")
    if (current_period is not None
            and not _period_startable(current_period)):
        raise PermissionDenied("This scheduled lesson has already been started.")
    if room is not None:
        # Refresh the session after all authority locks, not before waiting.
        room_session.refresh_from_db()
        room = room_session.room
        if followup_open:
            from .room_launch import room_day_approved, paired_room_launch_ready
            from .room_services import valid_room_session
            if (not valid_room_session(room_session, now=now)
                    or not room.classrooms.filter(pk=shift.classroom_id).exists()
                    or shift.classroom.organization_id != room.institution_id
                    or not paired_room_launch_ready(
                        shift=shift, room_session=room_session, now=now,
                    ) or not room_day_approved(
                        room_session=room_session, day=shift.local_date, now=now,
                    )):
                raise PermissionDenied("The class needs coordinator launch and today's room approval.")
        else:
            _require_board_binding(state, room_session=room_session, now=now)
        # A shift may have expired while its native Class Memory lesson is
        # still ACTIVE. The old time-window-only room lock would let the next
        # class start and overwrite the physical board before saving it.
        # Ignore genuinely obsolete stale states (no matching active native
        # lesson), preserving previous-day stale-lock recovery behavior.
        from .board_memory import board_lesson
        for prior in ShiftTeachingState.objects.filter(
            room_session__room=room, current_teacher__isnull=False,
        ).exclude(shift=shift).select_related(
            "shift", "current_teacher",
        ):
            try:
                board_lesson(
                    shift=prior.shift, teacher=prior.current_teacher,
                    state=prior,
                )
            except PermissionDenied:
                continue
            raise ValidationError(
                "This room has an unfinished earlier lesson. The previous teacher must save or recover Class Memory before the next class starts."
            )
        if ShiftTeachingState.objects.filter(
            room_session__room=room, current_teacher__isnull=False,
            shift__status=ClassShift.Status.ACTIVE,
            shift__opens_at__lte=now, shift__closes_at__gt=now,
        ).exclude(shift=shift).exists():
            raise ValidationError("Another class is already using this room board.")
    elif ShiftTeachingState.objects.filter(
        lobby_session=lobby_session, current_teacher__isnull=False,
        shift__status=ClassShift.Status.ACTIVE,
        shift__opens_at__lte=now, shift__closes_at__gt=now,
    ).exclude(shift=shift).exists():
        raise ValidationError("Another shift is already using this class board.")
    used = ShiftTeacherPinUse.objects.filter(
        shift=shift, classroom=shift.classroom,
        local_date=shift.local_date, teacher=teacher, room=room,
    ).exists()
    returning = used and _returning_teacher_allowed(
        shift=shift, teacher=teacher, room=room, period=current_period,
    )
    if used and not returning:
        raise ValidationError("This teacher has already used their PIN for this shift on this board.")
    if state is not None and state.locked_until and now < state.locked_until:
        return {"ok": False, "locked": True}
    # A selected roster name is not authentication. Verify only that teacher's
    # institution-specific daily code after the same lock as PIN revocation.
    matches = check_teacher_daily_pin(
        institution=locked_institution, teacher=teacher,
        on_date=shift.local_date, pin=pin,
    )
    if not matches:
        if state is None:
            # A wrong first PIN cannot create/claim an unopened shift.
            # The board-start endpoint enforces shared-cache limits first.
            return {"ok": False, "locked": False}
        if not state.failed_window_at or now >= state.failed_window_at + ATTEMPT_WINDOW:
            state.failed_window_at = now
            state.failed_attempts = 0
        state.failed_attempts += 1
        if state.failed_attempts >= ATTEMPT_LIMIT:
            state.locked_until = now + ATTEMPT_WINDOW
        state.save(update_fields=["failed_window_at", "failed_attempts", "locked_until"])
        # Return, not raise: a raised exception would roll back the attempt count.
        return {"ok": False, "locked": bool(state.locked_until and now < state.locked_until)}
    daily = TeacherDailyPin.objects.get(
        institution=shift.classroom.organization, teacher=teacher,
        local_date=shift.local_date, revoked_at__isnull=True,
    )
    if followup_open:
        # This second (or later) class was prepared by the coordinator.
        # A prior class's teacher QR verified this very room session today.
        # The assigned teacher's own PIN opens ONLY this new class/shift.
        # No personal Django login or library token is granted.
        shift.status = ClassShift.Status.ACTIVE
        shift.activated_at = now
        shift.revision += 1
        shift.save(update_fields=["status", "activated_at", "revision"])
        state = ShiftTeachingState.objects.create(
            shift=shift, room_session=room_session,
        )
        from .models import ShiftActivationChallenge
        ShiftActivationChallenge.objects.filter(
            shift=shift, consumed_at__isnull=True,
        ).update(consumed_at=now)
        from .room_launch import finish_room_launch
        finish_room_launch(shift=shift, room_session=room_session)
        from .services import audit
        audit(
            institution=shift.classroom.organization, classroom=shift.classroom,
            actor=teacher, action="class_shift_opened_after_room_day_approval",
            target_id=shift.pk,
        )
    if not used:
        ShiftTeacherPinUse.objects.create(
            shift=shift, classroom=shift.classroom, room=room,
            local_date=shift.local_date, teacher=teacher,
            pin_generation=daily.generation,
        )
    elif returning:
        # A teacher may have rotated their daily PIN between periods.
        # Keep the original unique PIN-use row, but bind the new board turn
        # to the *current* verified generation (materials check this value).
        ShiftTeacherPinUse.objects.filter(
            shift=shift, classroom=shift.classroom, room=room,
            local_date=shift.local_date, teacher=teacher,
        ).update(pin_generation=daily.generation)
    state.current_teacher = teacher
    state.started_at = now
    state.failed_attempts = 0
    state.failed_window_at = None
    state.locked_until = None
    state.save(update_fields=[
        "current_teacher", "started_at", "failed_attempts",
        "failed_window_at", "locked_until",
    ])
    # Create the SAME Django TeachingSession used by personal teaching.
    # The board's credential remains a room-only cookie; it never becomes
    # the teacher's authenticated session. Bind this turn to its board and
    # immutable started_at, so the next teacher cannot reuse its lesson.
    from teaching.services import start_teaching_session
    from teaching.models import TeachingSession
    lesson = start_teaching_session(
        classroom=shift.classroom, user=teacher,
        mode=TeachingSession.Mode.CLASSROOM, board_shift=shift,
    )
    lesson.current_stage = {
        "mode": "whiteboard",
        "board_turn": {
            "shift_id": str(shift.pk),
            "teacher_id": str(teacher.pk),
            "started_at": now.isoformat(),
            "room_session_id": str(room_session.pk) if room_session else None,
            "lobby_session_id": str(lobby_session.pk) if lobby_session else None,
        },
    }
    lesson.save(update_fields=["current_stage"])
    if current_period is not None:
        current_period.teaching_session = lesson
        current_period.status = TeachingPeriod.Status.ACTIVE
        current_period.revision += 1
        current_period.save(update_fields=[
            "teaching_session", "status", "revision",
        ])
    if returning:
        from .services import audit
        audit(
            institution=shift.classroom.organization, classroom=shift.classroom,
            actor=teacher, action="class_teacher_restarted_or_returned",
            target_id=current_period.pk if current_period else shift.pk,
        )
    return {"ok": True, "session_id": str(lesson.pk),
            "shift_opened_by_pin": followup_open,
            "teacher_id": str(teacher.pk),
            "teacher_name": teacher_label(teacher.display_name, board_id=teacher.pk)}


@transaction.atomic
def end_shift_teacher(*, shift, room_session=None, lobby_session=None, now=None):
    now = now or timezone.now()
    shift = ClassShift.objects.select_for_update().get(pk=shift.pk)
    state = ShiftTeachingState.objects.select_for_update().filter(
        shift=shift,
    ).first()
    if state is None:
        raise PermissionDenied("This shift has no board teaching session.")
    _require_board_binding(
        state, room_session=room_session, lobby_session=lobby_session, now=now,
    )
    if state.current_teacher_id is None:
        raise ValidationError("No teacher is currently using this board.")
    state.current_teacher = None
    state.started_at = None
    state.save(update_fields=["current_teacher", "started_at"])
    return {"ended": True}
