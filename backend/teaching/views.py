from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from authenticate.access import has_teaching_entitlement
from classrooms.access import active_membership, active_teacher_membership, classroom_accepts_changes
from classrooms.models import Classroom, Resource
from .models import (
    AnnotationDocument,
    ClassMemory,
    TeachingMoment,
    TeachingSession,
    WhiteboardSheet,
)
from .serializers import (
    AnnotationDocumentSerializer,
    ClassMemorySerializer,
    TeachingMomentSerializer,
    TeachingSessionSerializer,
    WhiteboardSerializer,
)
from .services import (
    append_moment,
    create_whiteboard,
    end_teaching_session,
    start_teaching_session,
    upsert_annotation_document,
)


def validation_error_response(exc):
    messages = getattr(exc, "messages", None) or [str(exc)]
    return Response({"detail": messages}, status=status.HTTP_400_BAD_REQUEST)


def teacher_session_or_403(request, session_id):
    session = get_object_or_404(
        TeachingSession.objects.select_related("classroom"),
        id=session_id,
    )
    if not active_teacher_membership(request.user, session.classroom):
        return session, Response(status=status.HTTP_403_FORBIDDEN)
    if not classroom_accepts_changes(session.classroom):
        return session, Response(
            {"detail": f"This class is {session.classroom.operational_status}; live teaching changes are locked."},
            status=status.HTTP_409_CONFLICT,
        )
    return session, None


def member_session_or_403(request, session_id):
    session = get_object_or_404(
        TeachingSession.objects.select_related("classroom"),
        id=session_id,
    )
    if not active_membership(request.user, session.classroom):
        return session, Response(status=status.HTTP_403_FORBIDDEN)
    return session, None


class StartTeachingSessionView(APIView):
    def post(self, request, class_id):
        classroom = get_object_or_404(Classroom, id=class_id)
        if not has_teaching_entitlement(request.user):
            return Response(
                {"detail": "Teaching access is required to start a teaching session."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if not active_teacher_membership(request.user, classroom):
            return Response(status=status.HTTP_403_FORBIDDEN)
        if not classroom_accepts_changes(classroom):
            return Response(
                {"detail": f"This class is {classroom.operational_status}; live teaching cannot start."},
                status=status.HTTP_409_CONFLICT,
            )

        mode = str(request.data.get("mode", "classroom"))
        if mode not in TeachingSession.Mode.values:
            return Response(
                {"detail": "Invalid teaching mode."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            session = start_teaching_session(
                classroom=classroom,
                user=request.user,
                mode=mode,
            )
        except DjangoValidationError as exc:
            return validation_error_response(exc)

        return Response(
            TeachingSessionSerializer(session).data,
            status=status.HTTP_201_CREATED,
        )


class ActiveTeachingSessionView(APIView):
    def get(self, request, class_id):
        classroom = get_object_or_404(Classroom, id=class_id)
        if not active_membership(request.user, classroom):
            return Response(status=status.HTTP_403_FORBIDDEN)

        since_id = request.query_params.get("since_session")
        since_revision = request.query_params.get("since_revision")
        conditional = bool(
            since_id and since_revision is not None
            and 0 < len(since_revision) <= 20 and since_revision.isdecimal()
        )
        sessions = TeachingSession.objects.filter(
            classroom=classroom,
            status=TeachingSession.Status.ACTIVE,
        ).order_by("-started_at")
        # The common unchanged poll reads only the primary key and revision;
        # Django need not even deserialize the large current_stage JSON field.
        session = (
            sessions.only("id", "revision").first() if conditional
            else sessions.first()
        )
        if not session:
            return Response(status=status.HTTP_404_NOT_FOUND)

        # Compare ID as well as revision: a restarted class can begin at 0.
        if conditional and since_id == str(session.id) and int(since_revision) == session.revision:
            return Response(status=status.HTTP_204_NO_CONTENT)

        if conditional:
            session = TeachingSession.objects.get(pk=session.pk)
        return Response(TeachingSessionSerializer(session).data)


class TeachingSessionStateView(APIView):
    def get(self, request, session_id):
        session, denied = member_session_or_403(request, session_id)
        if denied:
            return denied
        return Response(TeachingSessionSerializer(session).data)

    @transaction.atomic
    def patch(self, request, session_id):
        session, denied = teacher_session_or_403(request, session_id)
        if denied:
            return denied

        session = TeachingSession.objects.select_for_update().get(id=session.id)
        if session.status != TeachingSession.Status.ACTIVE:
            return Response(
                {"detail": "This teaching session has ended."},
                status=status.HTTP_409_CONFLICT,
            )

        current_stage = request.data.get("current_stage")
        if not isinstance(current_stage, dict):
            return Response(
                {"detail": "current_stage must be an object."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Duplicate saves must not force another full-stage broadcast to
        # every student or create an unnecessary database write.
        if session.current_stage == current_stage:
            return Response(TeachingSessionSerializer(session).data)

        session.current_stage = current_stage
        session.revision += 1
        session.save(update_fields=["current_stage", "revision"])
        return Response(TeachingSessionSerializer(session).data)


class WhiteboardListCreateView(APIView):
    def get(self, request, session_id):
        session, denied = member_session_or_403(request, session_id)
        if denied:
            return denied
        return Response(
            WhiteboardSerializer(session.whiteboards.all(), many=True).data
        )

    def post(self, request, session_id):
        session, denied = teacher_session_or_403(request, session_id)
        if denied:
            return denied

        try:
            board, created = create_whiteboard(
                session=session,
                name=str(request.data.get("name", "")).strip(),
                client_key=str(request.data.get("client_key", "")).strip(),
            )
        except DjangoValidationError as exc:
            return validation_error_response(exc)

        return Response(
            WhiteboardSerializer(board).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class TeachingMomentCreateView(APIView):
    def get(self, request, session_id):
        session, denied = member_session_or_403(request, session_id)
        if denied:
            return denied
        moments = session.moments.order_by("sequence")
        return Response(TeachingMomentSerializer(moments, many=True).data)

    def post(self, request, session_id):
        session, denied = teacher_session_or_403(request, session_id)
        if denied:
            return denied

        kind = str(request.data.get("kind", ""))
        if kind not in TeachingMoment.Kind.values:
            return Response(
                {"detail": "Invalid teaching moment kind."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        resource = None
        whiteboard = None
        resource_position = request.data.get("resource_position")

        if kind == TeachingMoment.Kind.RESOURCE:
            resource_id = request.data.get("resource_id")
            if not resource_id:
                return Response(
                    {"detail": "resource_id is required for a resource moment."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            resource = get_object_or_404(
                Resource,
                id=resource_id,
                classroom=session.classroom,
            )
            try:
                resource_position = int(resource_position)
            except (TypeError, ValueError):
                return Response(
                    {"detail": "resource_position must be a positive integer."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if resource_position < 1:
                return Response(
                    {"detail": "resource_position must be a positive integer."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        if kind == TeachingMoment.Kind.WHITEBOARD:
            whiteboard_id = request.data.get("whiteboard_id")
            if not whiteboard_id:
                return Response(
                    {"detail": "whiteboard_id is required for a whiteboard moment."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            whiteboard = get_object_or_404(
                WhiteboardSheet,
                id=whiteboard_id,
                session=session,
            )
            resource_position = None

        try:
            moment, created = append_moment(
                session=session,
                kind=kind,
                resource=resource,
                resource_position=resource_position,
                whiteboard=whiteboard,
                client_key=str(request.data.get("client_key", "")).strip(),
            )
        except DjangoValidationError as exc:
            return validation_error_response(exc)

        return Response(
            TeachingMomentSerializer(moment).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class AnnotationDocumentView(APIView):
    def get(self, request, session_id):
        session, denied = member_session_or_403(request, session_id)
        if denied:
            return denied
        documents = session.annotation_documents.order_by("updated_at")
        return Response(AnnotationDocumentSerializer(documents, many=True).data)

    def put(self, request, session_id):
        session, denied = teacher_session_or_403(request, session_id)
        if denied:
            return denied

        target_kind = str(request.data.get("target_kind", ""))
        strokes = request.data.get("strokes", [])
        if target_kind not in AnnotationDocument.TargetKind.values:
            return Response(
                {"detail": "Invalid annotation target kind."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not isinstance(strokes, list):
            return Response(
                {"detail": "strokes must be an array."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        resource = None
        whiteboard = None
        resource_position = None

        if target_kind == AnnotationDocument.TargetKind.RESOURCE:
            resource_id = request.data.get("resource_id")
            if not resource_id:
                return Response(
                    {"detail": "resource_id and resource_position are required."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            try:
                resource_position = int(request.data.get("resource_position"))
            except (TypeError, ValueError):
                return Response(
                    {"detail": "resource_id and resource_position are required."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if resource_position < 1:
                return Response(
                    {"detail": "resource_position must be a positive integer."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            resource = get_object_or_404(
                Resource,
                id=resource_id,
                classroom=session.classroom,
            )
            target_key = f"resource:{resource.id}:{resource_position}"
        else:
            whiteboard_id = request.data.get("whiteboard_id")
            if not whiteboard_id:
                return Response(
                    {"detail": "whiteboard_id is required."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            whiteboard = get_object_or_404(
                WhiteboardSheet,
                id=whiteboard_id,
                session=session,
            )
            target_key = f"whiteboard:{whiteboard.id}"

        try:
            document = upsert_annotation_document(
                session=session,
                target_kind=target_kind,
                target_key=target_key,
                strokes=strokes,
                resource=resource,
                resource_position=resource_position,
                whiteboard=whiteboard,
            )
        except DjangoValidationError as exc:
            return validation_error_response(exc)

        return Response(AnnotationDocumentSerializer(document).data)


class EndTeachingSessionView(APIView):
    def post(self, request, session_id):
        session, denied = teacher_session_or_403(request, session_id)
        if denied:
            return denied

        try:
            memory = end_teaching_session(
                session=session,
                user=request.user,
                title=str(request.data.get("title", "")).strip(),
            )
        except DjangoValidationError as exc:
            return validation_error_response(exc)

        from .media_service import close_media_room
        close_media_room(session)

        return Response(
            ClassMemorySerializer(memory).data,
            status=status.HTTP_201_CREATED,
        )


class ClassMemoryListView(APIView):
    def get(self, request, class_id):
        classroom = get_object_or_404(Classroom, id=class_id)
        if not active_membership(request.user, classroom):
            return Response(status=status.HTTP_403_FORBIDDEN)

        memories = ClassMemory.objects.filter(classroom=classroom).order_by("-created_at")
        if request.query_params.get("compact") == "1":
            # Notebook lists need the lesson sequence and metadata, not every
            # stroke point. Full immutable snapshots remain available by ID.
            listing = []
            for memory in memories:
                snapshot = memory.snapshot or {}
                listing.append({
                    "id": str(memory.id),
                    "session_id": str(memory.session_id),
                    "classroom_id": str(memory.classroom_id),
                    "title": memory.title,
                    "created_at": memory.created_at,
                    "summary_only": True,
                    "snapshot": {
                        "teaching_mode": snapshot.get("teaching_mode", "classroom"),
                        "started_at": snapshot.get("started_at", ""),
                        "ended_at": snapshot.get("ended_at", ""),
                        "trace": snapshot.get("trace", []),
                        "whiteboards": snapshot.get("whiteboards", []),
                    },
                })
            return Response(listing)
        return Response(ClassMemorySerializer(memories, many=True).data)


class ClassMemoryDetailView(APIView):
    def get(self, request, memory_id):
        memory = get_object_or_404(
            ClassMemory.objects.select_related("classroom"),
            id=memory_id,
        )
        if not active_membership(request.user, memory.classroom):
            return Response(status=status.HTTP_403_FORBIDDEN)
        return Response(ClassMemorySerializer(memory).data)
