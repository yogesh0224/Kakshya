"""Emergency recovery of a suspended teacher's ACKNOWLEDGED board checkpoint.

Platform staff can finalize a verified native board TeachingSession without
restoring the disabled user's access, PIN, classroom role, or room cookie.
This endpoint never accepts or reconstructs browser ink and never edits the
Class Memory snapshot. An unacknowledged board draft cannot be recovered here.
"""
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import IsAdminUser
from rest_framework.views import APIView

from authenticate.models import User
from classroom_access.models import ClassLobbySession, ClassShift, RoomDevice, ShiftTeachingState, TeachingPeriod
from classroom_access.board_memory_recovery import verified_turn
from classrooms.models import Classroom
from .models import Institution
from classrooms.private_responses import PrivateClassroomResponseMixin
from teaching.models import ClassMemory, TeachingSession
from teaching.services import end_teaching_session

from .services import record_admin_action
from rest_framework.response import Response


RECOVERY_REASONS = frozenset({
    "account_compromised", "security_incident", "teacher_unavailable", "other",
})


class EmergencyBoardLessonsForUserView(PrivateClassroomResponseMixin, APIView):
    """Minimal metadata for locating a suspended user's unfinished lessons."""
    permission_classes = [IsAdminUser]

    def get(self, request, user_id):
        teacher = get_object_or_404(User, pk=user_id)
        items = []
        sessions = TeachingSession.objects.filter(
            started_by=teacher,
            status=TeachingSession.Status.ACTIVE,
            classroom__organization__isnull=False,
            current_stage__has_key="board_turn",
        ).select_related("classroom").order_by("-started_at")[:50]
        for session in sessions:
            turn = verified_turn(session)
            if turn is None:
                continue
            items.append({
                "session_id": str(session.pk),
                "classroom_id": str(session.classroom_id),
                "class_name": session.classroom.name,
                "institution_id": str(session.classroom.organization_id),
                "shift_id": turn["shift_id"],
                "started_at": session.started_at,
                "has_acknowledged_checkpoint": session.revision > 0,
            })
        return Response({
            "user_id": str(teacher.pk),
            "account_disabled": not teacher.is_active,
            "lessons": items,
            "limit": 50,
        })


class EmergencyBoardLessonFinishView(PrivateClassroomResponseMixin, APIView):
    """Explicit, audited staff commit of a disabled account's last checkpoint."""
    permission_classes = [IsAdminUser]

    @transaction.atomic
    def post(self, request, session_id):
        reason = request.data.get("reason")
        if (request.data.get("acknowledge_last_checkpoint") is not True
                or not isinstance(reason, str)
                or reason not in RECOVERY_REASONS):
            return Response({
                "detail": "Confirm the last acknowledged checkpoint and choose a recovery reason.",
            }, status=status.HTTP_400_BAD_REQUEST)

        candidate = get_object_or_404(
            TeachingSession.objects.select_related("classroom"), pk=session_id,
        )
        turn = verified_turn(candidate)
        if turn is None:
            return Response({
                "detail": "This is not a verified institution board teaching turn.",
            }, status=status.HTTP_409_CONFLICT)
        # Match classroom -> shift -> state -> room -> institution -> lesson
        # lock order used by PIN claims. Do not lock nullable relation joins.
        Classroom.objects.select_for_update().get(pk=candidate.classroom_id)
        shift = get_object_or_404(
            ClassShift.objects.select_for_update(),
            pk=turn["shift_id"], classroom_id=candidate.classroom_id,
        )
        state = ShiftTeachingState.objects.select_for_update().filter(
            shift=shift,
        ).first()
        if state is not None and state.room_session_id:
            RoomDevice.objects.select_for_update().get(pk=state.room_session.room_id)
        elif state is not None and state.lobby_session_id:
            ClassLobbySession.objects.select_for_update().get(pk=state.lobby_session_id)
        Institution.objects.select_for_update().get(pk=candidate.classroom.organization_id)
        session = TeachingSession.objects.select_for_update().get(pk=candidate.pk)
        request.user.refresh_from_db(fields=["is_active", "is_staff"])
        if not request.user.is_active or not request.user.is_staff:
            return Response({"detail": "Staff access required."}, status=status.HTTP_403_FORBIDDEN)
        turn = verified_turn(session)
        if (
            session.status != TeachingSession.Status.ACTIVE
            or turn is None
            or turn.get("shift_id") != str(shift.pk)
            or session.classroom_id != shift.classroom_id
            or ClassMemory.objects.filter(session_id=session.pk).exists()
        ):
            return Response({
                "detail": "The board lesson is no longer eligible for recovery.",
            }, status=status.HTTP_409_CONFLICT)

        # This is NOT an alternate way to finish an active teacher's lesson.
        # Only a platform-suspended account qualifies. A teaching-entitlement
        # toggle alone does not suspend the user's personal login.
        teacher = User.objects.select_for_update().get(pk=session.started_by_id)
        if teacher.is_active:
            return Response({
                "detail": "Disable the affected account before emergency recovery.",
            }, status=status.HTTP_409_CONFLICT)
        if session.revision < 1:
            return Response({
                "detail": "No acknowledged board checkpoint exists to recover.",
            }, status=status.HTTP_409_CONFLICT)

        # A board-created turn must retain its original room/lobby binding
        # even after the device disconnects or is unpaired. Do not accept
        # forged/imported markers lacking a matching persisted shift state.
        if (
            state is None
            or turn.get("room_session_id") != (
                str(state.room_session_id) if state.room_session_id else None
            )
            or turn.get("lobby_session_id") != (
                str(state.lobby_session_id) if state.lobby_session_id else None
            )
        ):
            return Response({
                "detail": "The persisted board identity does not match this lesson.",
            }, status=status.HTTP_409_CONFLICT)

        # Never finish another teacher's active handoff or clear unrelated
        # board state. On stale/disconnected records without an active owner,
        # the server-side native checkpoint remains the authoritative source.
        if state.current_teacher_id is None and state.started_at is not None:
            return Response({"detail": "The persisted turn state is inconsistent."},
                            status=status.HTTP_409_CONFLICT)
        if state.current_teacher_id is not None:
            if (state.current_teacher_id != session.started_by_id
                    or not state.started_at
                    or state.started_at.isoformat() != turn["started_at"]):
                return Response({
                    "detail": "This board shift belongs to a different teaching turn.",
                }, status=status.HTTP_409_CONFLICT)

        period = TeachingPeriod.objects.select_for_update().filter(
            shift=shift, teaching_session=session,
        ).first()
        if period is not None and period.teacher_id != teacher.pk:
            return Response({
                "detail": "The scheduled teaching period has a different owner.",
            }, status=status.HTTP_409_CONFLICT)

        memory = end_teaching_session(
            session=session, user=teacher,
            title=f"{shift.classroom.name} · {period.subject if period else shift.label}",
        )
        if period is not None:
            period.status = TeachingPeriod.Status.COMPLETED
            period.revision += 1
            period.save(update_fields=["status", "revision"])
        if state is not None and state.current_teacher_id == teacher.pk:
            state.current_teacher = None
            state.started_at = None
            state.save(update_fields=["current_teacher", "started_at"])

        # No snapshot bytes, student names, PIN, raw reason text or token in
        # this audit. Committed-by keeps historical lesson attribution, while
        # this event identifies the actual staff actor who did the rescue.
        record_admin_action(
            actor=request.user, action="board_lesson.emergency_checkpoint_recovered",
            target_type="teaching_session", target_id=session.pk,
            summary="Platform staff finalized a suspended teacher's last acknowledged board checkpoint.",
            metadata={
                "reason_code": reason,
                "institution_id": str(session.classroom.organization_id),
                "classroom_id": str(session.classroom_id),
                "teacher_id": str(teacher.pk),
                "memory_id": str(memory.pk),
                "checkpoint_revision": session.revision,
            },
        )
        return Response({
            "saved": True,
            "memory_id": str(memory.pk),
            "checkpoint_only": True,
            "detail": "Last acknowledged checkpoint committed. Unsent board edits cannot be recovered.",
        }, status=status.HTTP_201_CREATED)
