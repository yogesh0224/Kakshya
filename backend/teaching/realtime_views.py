from datetime import timedelta

from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from classrooms.access import active_membership, active_teacher_membership
from classrooms.models import ClassMembership
from .models import LiveComment, LiveParticipantState, TeachingSession
from .realtime import (
    create_media_access_token,
    media_provider_configured,
    sync_livekit_student_permission,
)
from .serializers import LiveCommentSerializer, LiveParticipantStateSerializer


def live_session_member(request, session_id):
    session = get_object_or_404(
        TeachingSession.objects.select_related("classroom"),
        id=session_id,
    )
    membership = active_membership(request.user, session.classroom)
    if not membership:
        return session, None, Response(status=status.HTTP_403_FORBIDDEN)
    return session, membership, None


def live_session_teacher(request, session_id):
    session = get_object_or_404(
        TeachingSession.objects.select_related("classroom"),
        id=session_id,
    )
    membership = active_teacher_membership(request.user, session.classroom)
    if not membership:
        return session, None, Response(status=status.HTTP_403_FORBIDDEN)
    return session, membership, None


def participant_role(membership):
    return (
        LiveParticipantState.Role.TEACHER
        if membership.role == ClassMembership.Role.TEACHER
        else LiveParticipantState.Role.STUDENT
    )


def get_or_create_participant_state(session, user, membership):
    role = participant_role(membership)
    state, _ = LiveParticipantState.objects.get_or_create(
        session=session,
        user=user,
        defaults={
            "role": role,
            "speaking_allowed": role == LiveParticipantState.Role.TEACHER,
        },
    )
    changed = []
    if state.role != role:
        state.role = role
        changed.append("role")
    if role == LiveParticipantState.Role.TEACHER and not state.speaking_allowed:
        state.speaking_allowed = True
        changed.append("speaking_allowed")
    if state.left_at is not None:
        state.left_at = None
        changed.append("left_at")
    if changed:
        state.save(update_fields=[*changed, "last_seen_at"])
    else:
        state.save(update_fields=["last_seen_at"])
    return state


class MediaProviderStatusView(APIView):
    def get(self, request):
        return Response(
            {
                "provider": "livekit",
                "configured": media_provider_configured(),
                "camera_enabled": False,
            }
        )


class MediaAccessView(APIView):
    def get(self, request, session_id):
        session, membership, denied = live_session_member(request, session_id)
        if denied:
            return denied
        if session.status != TeachingSession.Status.ACTIVE:
            return Response(
                {"detail": "This teaching session has ended."},
                status=status.HTTP_409_CONFLICT,
            )
        if session.mode == TeachingSession.Mode.CLASSROOM:
            return Response(
                {"detail": "Classroom-only sessions do not create an online media room."},
                status=status.HTTP_409_CONFLICT,
            )
        if not media_provider_configured():
            return Response(
                {
                    "detail": "Realtime classroom media is not configured.",
                    "code": "media_not_configured",
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        state = get_or_create_participant_state(session, request.user, membership)
        is_teacher = state.role == LiveParticipantState.Role.TEACHER
        media = create_media_access_token(
            session=session,
            user=request.user,
            is_teacher=is_teacher,
            speaking_allowed=state.speaking_allowed,
        )
        return Response(
            {
                **media,
                "role": state.role,
                "participant": LiveParticipantStateSerializer(state).data,
            }
        )


class LiveParticipantListView(APIView):
    def get(self, request, session_id):
        session, _membership, denied = live_session_member(request, session_id)
        if denied:
            return denied

        active_since = timezone.now() - timedelta(seconds=45)
        states = (
            session.live_participants.select_related("user")
            .filter(
                left_at__isnull=True,
                last_seen_at__gte=active_since,
            )
            .order_by("role", "joined_at")
        )
        return Response(LiveParticipantStateSerializer(states, many=True).data)


class LiveParticipantSelfView(APIView):
    def patch(self, request, session_id):
        session, membership, denied = live_session_member(request, session_id)
        if denied:
            return denied
        if session.status != TeachingSession.Status.ACTIVE:
            return Response(
                {"detail": "This teaching session has ended."},
                status=status.HTTP_409_CONFLICT,
            )

        state = get_or_create_participant_state(session, request.user, membership)
        updates = []

        if "hand_raised" in request.data:
            if state.role != LiveParticipantState.Role.STUDENT:
                return Response(
                    {"detail": "Only students can raise a hand."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            value = request.data.get("hand_raised")
            if not isinstance(value, bool):
                return Response(
                    {"detail": "hand_raised must be true or false."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            state.hand_raised = value
            updates.append("hand_raised")

        if "present" in request.data:
            present = request.data.get("present")
            if not isinstance(present, bool):
                return Response(
                    {"detail": "present must be true or false."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            state.left_at = None if present else timezone.now()
            if not present:
                state.hand_raised = False
                updates.append("hand_raised")
            updates.append("left_at")

        state.save(update_fields=list(dict.fromkeys([*updates, "last_seen_at"])))
        return Response(LiveParticipantStateSerializer(state).data)


class LiveParticipantSpeakingView(APIView):
    def patch(self, request, session_id, user_id):
        session, _membership, denied = live_session_teacher(request, session_id)
        if denied:
            return denied
        if session.status != TeachingSession.Status.ACTIVE:
            return Response(
                {"detail": "This teaching session has ended."},
                status=status.HTTP_409_CONFLICT,
            )

        allowed = request.data.get("allowed")
        if not isinstance(allowed, bool):
            return Response(
                {"detail": "allowed must be true or false."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        student_membership = (
            ClassMembership.objects.select_related("user")
            .filter(
                classroom=session.classroom,
                user_id=user_id,
                role=ClassMembership.Role.STUDENT,
                status=ClassMembership.Status.ACTIVE,
            )
            .first()
        )
        if not student_membership:
            return Response(
                {"detail": "Active student membership is required."},
                status=status.HTTP_404_NOT_FOUND,
            )

        state, _ = LiveParticipantState.objects.get_or_create(
            session=session,
            user=student_membership.user,
            defaults={"role": LiveParticipantState.Role.STUDENT},
        )
        state.role = LiveParticipantState.Role.STUDENT
        state.speaking_allowed = allowed
        state.hand_raised = False
        state.save(
            update_fields=[
                "role",
                "speaking_allowed",
                "hand_raised",
                "last_seen_at",
            ]
        )

        provider_synced = sync_livekit_student_permission(
            session=session,
            user=student_membership.user,
            allowed=allowed,
        )
        return Response(
            {
                "participant": LiveParticipantStateSerializer(state).data,
                "provider_synced": provider_synced,
            }
        )


class LiveCommentListCreateView(APIView):
    def get(self, request, session_id):
        session, _membership, denied = live_session_member(request, session_id)
        if denied:
            return denied

        latest = list(
            session.live_comments.select_related("author", "resolved_by")
            .order_by("-created_at")[:300]
        )
        latest.reverse()
        return Response(LiveCommentSerializer(latest, many=True).data)

    def post(self, request, session_id):
        session, _membership, denied = live_session_member(request, session_id)
        if denied:
            return denied
        if session.status != TeachingSession.Status.ACTIVE:
            return Response(
                {"detail": "This teaching session has ended."},
                status=status.HTTP_409_CONFLICT,
            )

        kind = str(request.data.get("kind", LiveComment.Kind.COMMENT)).strip().lower()
        if kind not in LiveComment.Kind.values:
            return Response(
                {"detail": "Choose comment or question."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        body = str(request.data.get("body", "")).strip()
        if not body:
            return Response(
                {"detail": "Comment text is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(body) > 1500:
            return Response(
                {"detail": "Comments are limited to 1500 characters."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        comment = LiveComment.objects.create(
            session=session,
            author=request.user,
            kind=kind,
            body=body,
        )
        return Response(
            LiveCommentSerializer(comment).data,
            status=status.HTTP_201_CREATED,
        )


class LiveCommentResolveView(APIView):
    def patch(self, request, session_id, comment_id):
        session, _membership, denied = live_session_teacher(request, session_id)
        if denied:
            return denied

        comment = get_object_or_404(
            LiveComment.objects.select_related("author", "resolved_by"),
            id=comment_id,
            session=session,
        )
        if comment.kind != LiveComment.Kind.QUESTION:
            return Response(
                {"detail": "Only questions can be marked answered."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        resolved = request.data.get("resolved", True)
        if not isinstance(resolved, bool):
            return Response(
                {"detail": "resolved must be true or false."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        comment.resolved_at = timezone.now() if resolved else None
        comment.resolved_by = request.user if resolved else None
        comment.save(update_fields=["resolved_at", "resolved_by"])
        return Response(LiveCommentSerializer(comment).data)
