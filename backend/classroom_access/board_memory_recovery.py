"""Personal-teacher recovery of an interrupted shared-board TeachingSession.

Only the original authenticated teacher can finalize an abandoned board turn.
This commits its LAST ACKNOWLEDGED checkpoint; it cannot access fresh unsaved
pixels from an offline/unpaired device, and it never impersonates a board.
"""
from uuid import UUID

from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from classrooms.access import active_teacher_membership, classroom_accepts_changes
from classrooms.private_responses import PrivateClassroomResponseMixin
from teaching.models import ClassMemory, TeachingSession
from teaching.services import end_teaching_session

from .lobby_views import no_store_response
from .models import ClassShift, ShiftTeacherPinUse, ShiftTeachingState, TeacherDailyPin


def verified_turn(session):
    turn = session.current_stage.get("board_turn") if isinstance(session.current_stage, dict) else None
    if not isinstance(turn, dict) or not session.classroom.organization_id:
        return None
    if turn.get("teacher_id") != str(session.started_by_id) or not isinstance(turn.get("started_at"), str):
        return None
    try:
        UUID(turn.get("shift_id", ""))
    except (ValueError, TypeError, AttributeError):
        return None
    if bool(turn.get("room_session_id")) == bool(turn.get("lobby_session_id")):
        return None
    return turn


def assigned_turn(user, session):
    if active_teacher_membership(user, session.classroom):
        return True
    from .section_shifts import shift_teacher
    turn = verified_turn(session)
    shift = turn and ClassShift.objects.filter(pk=turn['shift_id'], classroom_id=session.classroom_id).first()
    return bool(shift and shift_teacher(user, shift))


def can_recover_board_lesson(session, shift, state, now=None):
    now = now or timezone.now()
    turn = verified_turn(session)
    if (turn is None or state is None or turn["shift_id"] != str(shift.pk)
            or session.classroom_id != shift.classroom_id
            or turn.get("room_session_id") != (str(state.room_session_id) if state.room_session_id else None)
            or turn.get("lobby_session_id") != (str(state.lobby_session_id) if state.lobby_session_id else None)):
        return False
    if state.current_teacher_id is not None and (
        turn.get("teacher_id") != str(state.current_teacher_id)
        or turn.get("started_at") != (state.started_at.isoformat() if state.started_at else "")
    ):
        return False
    if state.current_teacher_id is None:
        return state.started_at is None
    if (not classroom_accepts_changes(shift.classroom)
            or shift.status != ClassShift.Status.ACTIVE):
        return True
    room_session = state.room_session
    lobby_session = state.lobby_session
    if room_session is not None:
        from .room_services import valid_room_session
        if (not valid_room_session(room_session, now=now)
                or room_session.room.institution_id != shift.classroom.organization_id
                or not room_session.room.classrooms.filter(pk=shift.classroom_id).exists()):
            return True
    elif lobby_session is not None:
        from .lobby_services import _valid_lobby
        if (not _valid_lobby(lobby_session, now=now)
                or lobby_session.class_account.classroom_id != shift.classroom_id):
            return True
    else:
        return True
    issued = TeacherDailyPin.objects.filter(
        institution_id=shift.classroom.organization_id,
        teacher_id=state.current_teacher_id,
        local_date=shift.local_date, revoked_at__isnull=True,
    ).first()
    if issued is None:
        return True
    return not ShiftTeacherPinUse.objects.filter(
        shift=shift, classroom_id=shift.classroom_id,
        teacher_id=state.current_teacher_id, local_date=shift.local_date,
        pin_generation=issued.generation,
        **({"room_id": room_session.room_id} if room_session is not None else {"room__isnull": True}),
    ).exists()


class PersonalInterruptedBoardLessonsView(PrivateClassroomResponseMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        sessions = TeachingSession.objects.select_related("classroom").filter(
            started_by=request.user, status=TeachingSession.Status.ACTIVE,
        ).order_by("-started_at")[:30]
        items = []
        for session in sessions:
            turn = verified_turn(session)
            if turn is None or not assigned_turn(request.user, session):
                continue
            shift = ClassShift.objects.filter(pk=turn["shift_id"], classroom_id=session.classroom_id).first()
            if shift is None:
                continue
            state = ShiftTeachingState.objects.select_related(
                "room_session__room", "lobby_session",
            ).filter(shift=shift).first()
            items.append({
                "session_id": str(session.pk),
                "shift_id": str(shift.pk),
                "class_name": session.classroom.name,
                "institution_id": str(session.classroom.organization_id),
                "started_at": session.started_at,
                "recoverable": can_recover_board_lesson(session, shift, state),
            })
        return no_store_response({"lessons": items})


class PersonalInterruptedBoardLessonFinishView(PrivateClassroomResponseMixin, APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, session_id):
        candidate = get_object_or_404(
            TeachingSession.objects.select_related("classroom"), pk=session_id,
        )
        if (candidate.started_by_id != request.user.pk
                or not assigned_turn(request.user, candidate)):
            raise PermissionDenied("Only the original assigned teacher can recover this lesson.")
        turn = verified_turn(candidate)
        if turn is None:
            raise PermissionDenied("This is not a shared-board lesson.")
        from classrooms.models import Classroom
        Classroom.objects.select_for_update().get(pk=candidate.classroom_id)
        shift = get_object_or_404(
            ClassShift.objects.select_for_update(), pk=turn["shift_id"],
            classroom=candidate.classroom,
        )
        # Do not lock the nullable outer joins on PostgreSQL.
        state = ShiftTeachingState.objects.select_for_update().filter(shift=shift).first()
        # Coordinate with checkpoint writes, revocation and fresh board claims.
        # Lock only the room row (not nullable relations) before the lesson.
        if state is not None and state.room_session_id:
            from .models import RoomDevice
            RoomDevice.objects.select_for_update().get(pk=state.room_session.room_id)
            state.room_session.refresh_from_db()
        elif state is not None and state.lobby_session_id:
            from .models import ClassLobbySession
            ClassLobbySession.objects.select_for_update().get(pk=state.lobby_session_id)
            state.lobby_session.refresh_from_db()
        from operations.models import Institution
        institution = Institution.objects.select_for_update().get(pk=candidate.classroom.organization_id)
        session = TeachingSession.objects.select_for_update().get(pk=candidate.pk)
        request.user.refresh_from_db(fields=["is_active"])
        if (not institution.active or not request.user.is_active
                or session.started_by_id != request.user.pk
                or not assigned_turn(request.user, session)):
            raise PermissionDenied("Only the original assigned teacher can recover this lesson.")
        turn = verified_turn(session)
        if (turn is None or turn["shift_id"] != str(shift.pk)
                or session.classroom_id != shift.classroom_id):
            return no_store_response({
                "detail": "The original board lesson binding cannot be verified.",
            }, status.HTTP_409_CONFLICT)
        # A lost HTTP response does not undo a committed Class Memory.
        # Read only the identity columns, not the historical snapshot. The
        # original teacher and current membership have already been checked
        # under the existing locks. Never touch a later board turn on replay.
        existing = ClassMemory.objects.filter(session_id=session.pk).values(
            "pk", "classroom_id", "committed_by_id",
        ).first()
        if session.status == TeachingSession.Status.ENDED:
            if (session.ended_at is not None and existing is not None
                    and existing["classroom_id"] == session.classroom_id
                    and existing["committed_by_id"] == request.user.pk):
                return no_store_response({
                    "saved": True, "session_id": str(session.pk),
                    "memory_id": str(existing["pk"]), "already_finalized": True,
                    "detail": "This lesson already has a committed Class Memory.",
                })
            return no_store_response({
                "detail": "The finalized lesson's Class Memory cannot be verified.",
            }, status.HTTP_409_CONFLICT)
        if session.status != TeachingSession.Status.ACTIVE or existing is not None:
            return no_store_response({
                "detail": "This lesson has inconsistent finalization state. Contact support.",
            }, status.HTTP_409_CONFLICT)
        if not can_recover_board_lesson(session, shift, state):
            return no_store_response({
                "detail": "The board lesson is still active or its original binding cannot be verified. Save on the board or contact support.",
            }, status.HTTP_409_CONFLICT)
        from .models import TeachingPeriod
        period = TeachingPeriod.objects.select_for_update().filter(
            shift=shift, teaching_session=session,
        ).first()
        if period is not None and period.teacher_id != request.user.pk:
            raise PermissionDenied("The scheduled period belongs to another teacher.")
        memory = end_teaching_session(
            session=session, user=request.user,
            title=f"{shift.classroom.name} · {period.subject if period else shift.label}",
        )
        if period is not None:
            # Personal recovery commits the last acknowledged checkpoint.
            # A returning teacher may claim only a *different* later slot.
            period.status = TeachingPeriod.Status.COMPLETED
            period.revision += 1
            period.save(update_fields=["status", "revision"])
        if (state is not None
                and str(state.current_teacher_id) == turn.get("teacher_id")
                and state.started_at is not None
                and state.started_at.isoformat() == turn.get("started_at")):
            state.current_teacher = None
            state.started_at = None
            state.save(update_fields=["current_teacher", "started_at"])
        return no_store_response({
            "saved": True, "session_id": str(session.pk),
            "memory_id": str(memory.pk), "already_finalized": False,
            "detail": "Last acknowledged checkpoint committed to Class Memory.",
        }, status.HTTP_201_CREATED)
