from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from authenticate.access import has_teaching_entitlement
from classrooms.access import active_membership, active_teacher_membership, classroom_accepts_changes
from classrooms.models import Classroom, ClassMembership, Resource
from .access import student_annotations, student_memory_snapshot, student_moments, student_stage
from .models import (
    AnnotationDocument,
    ClassMemory,
    ClassMemoryBookmark,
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
from .reuse import reuse_class_memory_materials
from .services import (
    AnnotationRevisionConflict,
    append_moment,
    create_whiteboard,
    end_teaching_session,
    start_teaching_session,
    upsert_annotation_document,
)


def serialize_session_for_member(session, membership):
    payload = TeachingSessionSerializer(session).data
    if membership.role != ClassMembership.Role.TEACHER:
        payload["current_stage"] = student_stage(session)
    return payload


def serialize_memory_for_member(memory, membership):
    payload = ClassMemorySerializer(memory).data
    if membership.role != ClassMembership.Role.TEACHER:
        payload["snapshot"] = student_memory_snapshot(memory)
        if not payload["snapshot"]["trace"]:
            return None
    return payload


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
        # In-person MVP release gate. Keep historic Online/Hybrid sessions
        # readable, but reject requests to start a new remote class.
        if mode != TeachingSession.Mode.CLASSROOM:
            return Response(
                {"detail": "Online and Hybrid teaching are coming soon. Start an in-person class instead."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        existing = (
            TeachingSession.objects.filter(
                classroom=classroom,
                status=TeachingSession.Status.ACTIVE,
            )
            .order_by("-started_at")
            .first()
        )
        if existing:
            # Do not silently resume an older remote room as an in-person
            # lesson. It must be explicitly ended before a new class starts.
            if existing.mode != TeachingSession.Mode.CLASSROOM:
                return Response(
                    {"detail": "An Online or Hybrid session is still active. End it before starting an in-person class."},
                    status=status.HTTP_409_CONFLICT,
                )
            return Response(
                TeachingSessionSerializer(existing).data,
                status=status.HTTP_200_OK,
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
        membership = active_membership(request.user, classroom)
        if not membership:
            return Response(status=status.HTTP_403_FORBIDDEN)

        session = (
            TeachingSession.objects.filter(
                classroom=classroom,
                status=TeachingSession.Status.ACTIVE,
            )
            .order_by("-started_at")
            .first()
        )
        if not session:
            return Response(None, status=status.HTTP_200_OK)

        return Response(serialize_session_for_member(session, membership))


class TeachingSessionStateView(APIView):
    def get(self, request, session_id):
        session, denied = member_session_or_403(request, session_id)
        if denied:
            return denied
        membership = active_membership(request.user, session.classroom)
        return Response(serialize_session_for_member(session, membership))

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

        expected_revision = request.data.get("expected_revision")
        if type(expected_revision) is not int or expected_revision < 0:
            return Response(
                {"detail": "expected_revision must be a non-negative integer."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        current_stage = request.data.get("current_stage")
        if not isinstance(current_stage, dict):
            return Response(
                {"detail": "current_stage must be an object."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # The row lock makes the revision check and stage update atomic.
        # A stale tab must never overwrite the active teacher's newer stage.
        if expected_revision != session.revision:
            return Response(
                {
                    "code": "stale_stage_revision",
                    "detail": (
                        "This lesson was updated in another tab or device. "
                        "Your changes were not saved; return to the active tab."
                    ),
                    "current_revision": session.revision,
                },
                status=status.HTTP_409_CONFLICT,
            )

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


class WhiteboardBackgroundView(APIView):
    @transaction.atomic
    def patch(self, request, session_id, board_id):
        session, denied = teacher_session_or_403(request, session_id)
        if denied:
            return denied

        # Lock the parent session to serialize concurrent updates and ending
        # the lesson, then compare this sheet's own background revision.
        session = TeachingSession.objects.select_for_update().get(id=session.id)
        if session.status != TeachingSession.Status.ACTIVE:
            return Response(
                {"detail": "This teaching session has ended."},
                status=status.HTTP_409_CONFLICT,
            )

        board = get_object_or_404(WhiteboardSheet, id=board_id, session=session)
        choice = request.data.get("background_style")
        if not isinstance(choice, str) or choice not in dict(WhiteboardSheet.BACKGROUND_STYLES):
            return Response(
                {"detail": "Invalid whiteboard background."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        expected = request.data.get("expected_revision")
        if type(expected) is not int or expected < 0:
            return Response(
                {"detail": "expected_revision must be a non-negative integer."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if expected != board.background_revision:
            return Response(
                {
                    "code": "stale_whiteboard_background",
                    "detail": "This sheet background changed in another tab.",
                    "current_revision": board.background_revision,
                },
                status=status.HTTP_409_CONFLICT,
            )
        board.background_style = choice
        board.background_revision += 1
        board.save(update_fields=["background_style", "background_revision"])
        # Record the board surface as it appeared during this visit, without
        # retroactively restyling earlier visits to the same board.
        latest = session.moments.order_by("-sequence").first()
        if latest and latest.kind == TeachingMoment.Kind.WHITEBOARD and latest.whiteboard_id == board.id:
            latest.background_style_snapshot = choice
            latest.save(update_fields=["background_style_snapshot"])
        return Response(WhiteboardSerializer(board).data)


class TeachingMomentCreateView(APIView):
    def get(self, request, session_id):
        session, denied = member_session_or_403(request, session_id)
        if denied:
            return denied
        moments = session.moments.order_by("sequence")
        membership = active_membership(request.user, session.classroom)
        if membership.role != ClassMembership.Role.TEACHER:
            moments = student_moments(session, moments)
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
        membership = active_membership(request.user, session.classroom)
        if membership.role != ClassMembership.Role.TEACHER:
            documents = student_annotations(session, documents)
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
        expected_revision = request.data.get("expected_revision")
        if type(expected_revision) is not int or expected_revision < 0:
            return Response(
                {"detail": "expected_revision must be a non-negative integer."},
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
                expected_revision=expected_revision,
                resource=resource,
                resource_position=resource_position,
                whiteboard=whiteboard,
            )
        except AnnotationRevisionConflict as exc:
            return Response(
                {
                    "code": "stale_annotation_revision",
                    "detail": "This page or whiteboard changed in another tab. Your strokes were not overwritten.",
                    "current_revision": exc.current_revision,
                },
                status=status.HTTP_409_CONFLICT,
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

        return Response(
            ClassMemorySerializer(memory).data,
            status=status.HTTP_201_CREATED,
        )



class ClassMemoryReuseView(APIView):
    """Copy teacher-owned file and link references, never the past teaching state."""

    def post(self, request, class_id, memory_id):
        if not has_teaching_entitlement(request.user):
            return Response(
                {"detail": "Teaching access is required to reuse a lesson."},
                status=status.HTTP_403_FORBIDDEN,
            )
        destination = get_object_or_404(Classroom, id=class_id)
        if not active_teacher_membership(request.user, destination):
            return Response(status=status.HTTP_403_FORBIDDEN)
        if not classroom_accepts_changes(destination):
            return Response(
                {"detail": "The destination class is not active."},
                status=status.HTTP_409_CONFLICT,
            )
        memory = get_object_or_404(
            ClassMemory.objects.select_related("classroom"), id=memory_id,
        )
        if not active_teacher_membership(request.user, memory.classroom):
            return Response(status=status.HTTP_403_FORBIDDEN)
        if memory.classroom_id == destination.id:
            return Response(
                {"detail": "Choose a different class. Use Teach again for the same class."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        visibility = request.data.get("visibility", Resource.Visibility.TEACHER_PRIVATE)
        if not isinstance(visibility, str) or visibility not in (
            Resource.Visibility.TEACHER_PRIVATE, Resource.Visibility.CLASS_VISIBLE,
        ):
            return Response(
                {"detail": "Choose private or class-visible resource access."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        result = reuse_class_memory_materials(
            memory=memory, destination=destination,
            teacher=request.user, visibility=visibility,
        )
        return Response(result, status=status.HTTP_200_OK)


class ClassMemoryListView(APIView):
    def get(self, request, class_id):
        classroom = get_object_or_404(Classroom, id=class_id)
        membership = active_membership(request.user, classroom)
        if not membership:
            return Response(status=status.HTTP_403_FORBIDDEN)

        memories = ClassMemory.objects.filter(classroom=classroom).select_related("session").order_by("-created_at")
        payloads = [serialize_memory_for_member(item, membership) for item in memories]
        return Response([item for item in payloads if item is not None])


class ClassMemoryBookmarksView(APIView):
    """Private per-teacher bookmarks, keyed to immutable trace array positions."""

    def _authorized_memory(self, request, memory_id):
        memory = get_object_or_404(
            ClassMemory.objects.select_related("classroom"), id=memory_id,
        )
        membership = active_teacher_membership(request.user, memory.classroom)
        return memory, membership

    def get(self, request, memory_id):
        memory, membership = self._authorized_memory(request, memory_id)
        if not membership:
            return Response(status=status.HTTP_403_FORBIDDEN)
        indexes = list(
            ClassMemoryBookmark.objects.filter(memory=memory, teacher=request.user)
            .values_list("moment_index", flat=True)
        )
        return Response({"moment_indexes": indexes})

    @transaction.atomic
    def put(self, request, memory_id):
        memory, membership = self._authorized_memory(request, memory_id)
        if not membership:
            return Response(status=status.HTTP_403_FORBIDDEN)

        index = request.data.get("moment_index")
        bookmarked = request.data.get("bookmarked")
        if type(index) is not int or index < 0 or type(bookmarked) is not bool:
            return Response(
                {"detail": "A non-negative moment_index and boolean bookmarked are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        trace = memory.snapshot.get("trace", []) if isinstance(memory.snapshot, dict) else []
        if not isinstance(trace, list) or index >= len(trace) or not isinstance(trace[index], dict):
            return Response(
                {"detail": "This teaching moment does not exist in the saved lesson."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        query = ClassMemoryBookmark.objects.filter(
            memory=memory, teacher=request.user, moment_index=index,
        )
        if bookmarked:
            ClassMemoryBookmark.objects.get_or_create(
                memory=memory, teacher=request.user, moment_index=index,
            )
        else:
            query.delete()

        indexes = list(
            ClassMemoryBookmark.objects.filter(memory=memory, teacher=request.user)
            .values_list("moment_index", flat=True)
        )
        return Response({"moment_indexes": indexes})


class ClassMemoryDetailView(APIView):
    def get(self, request, memory_id):
        memory = get_object_or_404(
            ClassMemory.objects.select_related("classroom", "session"),
            id=memory_id,
        )
        membership = active_membership(request.user, memory.classroom)
        if not membership:
            return Response(status=status.HTTP_403_FORBIDDEN)
        payload = serialize_memory_for_member(memory, membership)
        if payload is None:
            return Response(status=status.HTTP_404_NOT_FOUND)
        return Response(payload)
