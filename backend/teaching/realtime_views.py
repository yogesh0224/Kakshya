from datetime import timedelta
from uuid import UUID

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from classrooms.access import active_membership, active_teacher_membership, classroom_accepts_changes
from classrooms.models import ClassMembership
from .media_service import (
    change_participant_permission,
    issue_media_token,
    media_available,
    media_config,
)
from .models import TeachingSession
from .realtime_models import LiveComment, LiveParticipant


def session_member(request, session_id, *, active_required=True):
    session = get_object_or_404(
        TeachingSession.objects.select_related("classroom"), id=session_id
    )
    membership = active_membership(request.user, session.classroom)
    if not membership:
        return session, None, Response(status=status.HTTP_403_FORBIDDEN)
    if active_required and (
        session.status != TeachingSession.Status.ACTIVE
        or not classroom_accepts_changes(session.classroom)
    ):
        return session, membership, Response(
            {"detail": "This live class is no longer active."},
            status=status.HTTP_409_CONFLICT,
        )
    return session, membership, None


def serialize_participant(p, teacher_ids=None):
    return {
        "user_id": str(p.user_id),
        "name": p.user.display_name or p.user.username,
        "hand_raised": p.hand_raised,
        "can_speak": p.can_speak,
        "is_teacher": (
            p.user_id in teacher_ids if teacher_ids is not None
            else bool(active_teacher_membership(p.user, p.session.classroom))
        ),
        "online": p.last_seen_at >= timezone.now() - timedelta(seconds=25),
    }


def serialize_comment(c):
    return {
        "id": str(c.id),
        "author_id": str(c.author_id),
        "author_name": c.author.display_name or c.author.username,
        "kind": c.kind,
        "body": c.body,
        "created_at": c.created_at,
        "answered_at": c.answered_at,
    }


class MediaStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response({"available": media_available()})


class MediaTokenView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "media_join"

    def post(self, request, session_id):
        session, membership, denied = session_member(request, session_id)
        if denied:
            return denied
        if session.mode == TeachingSession.Mode.CLASSROOM:
            return Response({"detail": "In-person sessions do not use a media room."}, status=409)
        if not media_available():
            return Response(
                {"detail": "Real-time media is not configured. Set LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET on Django."},
                status=503,
            )
        is_teacher = bool(active_teacher_membership(request.user, session.classroom))
        presence, _ = LiveParticipant.objects.get_or_create(session=session, user=request.user)
        presence.save(update_fields=["last_seen_at"])
        token = issue_media_token(
            session, request.user, is_teacher=is_teacher, may_speak=presence.can_speak
        )
        return Response({"url": media_config()["url"], "token": token, "is_teacher": is_teacher, "can_speak": is_teacher or presence.can_speak})


class LiveCommunicationView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "live_communication"

    def get_throttles(self):
        self.throttle_scope = (
            "live_communication_write" if self.request.method == "POST"
            else "live_communication"
        )
        return super().get_throttles()

    def get(self, request, session_id):
        session, membership, denied = session_member(request, session_id)
        if denied:
            return denied
        presence, _ = LiveParticipant.objects.get_or_create(session=session, user=request.user)
        if presence.last_seen_at < timezone.now() - timedelta(seconds=12):
            LiveParticipant.objects.filter(pk=presence.pk).update(last_seen_at=timezone.now())
        people = list(LiveParticipant.objects.filter(session=session).select_related("user"))
        teacher_ids = set(
            ClassMembership.objects.filter(
                classroom=session.classroom,
                status=ClassMembership.Status.ACTIVE,
                role=ClassMembership.Role.TEACHER,
            ).values_list("user_id", flat=True)
        )
        comments = LiveComment.objects.filter(session=session).select_related("author").order_by("-created_at")[:100]
        return Response({
            "participants": [serialize_participant(p, teacher_ids) for p in people],
            "comments": [serialize_comment(c) for c in reversed(list(comments))],
            "self": serialize_participant(presence, teacher_ids),
        })

    def post(self, request, session_id):
        session, membership, denied = session_member(request, session_id)
        if denied:
            return denied

        action = str(request.data.get("action", "")).strip()
        if action == "comment":
            body = str(request.data.get("body", "")).strip()
            kind = str(request.data.get("kind", "comment"))
            if not body or len(body) > 1000 or kind not in LiveComment.Kind.values:
                return Response({"detail": "Enter a comment/question of up to 1000 characters."}, status=400)
            comment = LiveComment.objects.create(session=session, author=request.user, body=body, kind=kind)
            return Response(serialize_comment(comment), status=201)

        if action == "hand":
            p, _ = LiveParticipant.objects.get_or_create(session=session, user=request.user)
            p.hand_raised = bool(request.data.get("raised", False))
            p.save(update_fields=["hand_raised", "last_seen_at"])
            return Response(serialize_participant(p))

        if not active_teacher_membership(request.user, session.classroom):
            return Response(status=status.HTTP_403_FORBIDDEN)

        if action == "answer":
            try:
                comment_id = UUID(str(request.data.get("comment_id", "")))
            except (ValueError, TypeError, AttributeError):
                return Response({"detail": "Invalid comment ID."}, status=400)
            comment = get_object_or_404(LiveComment, id=comment_id, session=session)
            if comment.kind != LiveComment.Kind.QUESTION:
                return Response({"detail": "Only questions can be marked answered."}, status=400)
            comment.answered_at = timezone.now()
            comment.save(update_fields=["answered_at"])
            return Response(serialize_comment(comment))

        if action == "speak":
            try:
                user_id = UUID(str(request.data.get("user_id", "")))
            except (ValueError, TypeError, AttributeError):
                return Response({"detail": "Invalid user ID."}, status=400)
            presence = get_object_or_404(LiveParticipant.objects.select_related("user"), session=session, user_id=user_id)
            if active_teacher_membership(presence.user, session.classroom):
                return Response({"detail": "Teacher media permissions cannot be changed here."}, status=400)
            allowed = request.data.get("allowed") is True
            if not media_available():
                return Response({"detail": "LiveKit is not configured."}, status=503)
            if presence.last_seen_at < timezone.now() - timedelta(seconds=25):
                return Response({"detail": "Student must be in the live room to change microphone permission."}, status=409)
            try:
                change_participant_permission(session, presence.user, allowed)
            except Exception:
                return Response(
                    {"detail": "Could not apply the media permission. Make sure the student joined the media room."},
                    status=502,
                )
            presence.can_speak = allowed
            presence.hand_raised = False if allowed else presence.hand_raised
            presence.save(update_fields=["can_speak", "hand_raised", "last_seen_at"])
            return Response(serialize_participant(presence))

        return Response({"detail": "Unknown live communication action."}, status=400)
