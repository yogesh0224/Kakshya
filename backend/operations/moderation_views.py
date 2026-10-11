from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from classrooms.models import Classroom
from teaching.models import TeachingSession
from teaching.media_service import close_media_room

from .services import record_admin_action
from .views import admin_class_queryset, serialize_admin_class


class AdminClassModerationView(APIView):
    permission_classes = [IsAdminUser]

    @transaction.atomic
    def patch(self, request, class_id):
        classroom = Classroom.objects.select_for_update().filter(id=class_id).first()
        if not classroom:
            return Response({"detail": "Classroom not found."}, status=status.HTTP_404_NOT_FOUND)

        next_status = str(request.data.get("operational_status", "")).strip().lower()
        reason = str(request.data.get("reason", "")).strip()

        if next_status not in Classroom.OperationalStatus.values:
            return Response(
                {"detail": "Choose active, suspended, or archived."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if next_status != classroom.operational_status and not reason:
            return Response(
                {"detail": "A moderation reason is required when changing class status."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(reason) > 5000:
            return Response(
                {"detail": "Moderation reason must be 5000 characters or fewer."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        previous = classroom.operational_status
        terminated_sessions = 0

        if next_status != Classroom.OperationalStatus.ACTIVE:
            now = timezone.now()
            live_sessions = list(
                TeachingSession.objects.filter(
                    classroom=classroom,
                    status=TeachingSession.Status.ACTIVE,
                )
            )
            terminated_sessions = TeachingSession.objects.filter(
                classroom=classroom,
                status=TeachingSession.Status.ACTIVE,
            ).update(
                status=TeachingSession.Status.ENDED,
                ended_at=now,
            )
            for live_session in live_sessions:
                transaction.on_commit(lambda session=live_session: close_media_room(session))

        classroom.operational_status = next_status
        classroom.moderation_reason = reason or classroom.moderation_reason
        classroom.moderated_by = request.user
        classroom.moderated_at = timezone.now()
        classroom.save(
            update_fields=[
                "operational_status",
                "moderation_reason",
                "moderated_by",
                "moderated_at",
            ]
        )

        if previous != next_status:
            record_admin_action(
                actor=request.user,
                action="classroom.moderated",
                target_type="classroom",
                target_id=classroom.id,
                summary=f"Changed {classroom.name} from {previous} to {next_status}.",
                metadata={
                    "from": previous,
                    "to": next_status,
                    "reason": reason,
                    "terminated_live_sessions": terminated_sessions,
                },
            )

        refreshed = admin_class_queryset().get(id=classroom.id)
        return Response(serialize_admin_class(refreshed))
