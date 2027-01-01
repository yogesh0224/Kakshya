from itertools import islice
from uuid import UUID

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.conf import settings
from django.utils.crypto import constant_time_compare
from authenticate.models import User
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from authenticate.access import has_teaching_entitlement
from classrooms.access import active_membership, active_teacher_membership, classroom_accepts_changes
from classrooms.models import Classroom, ClassMembership, Resource
from classrooms.private_responses import PrivateClassroomResponseMixin
from .payload_limits import validate_personal_stage, validate_personal_strokes
from .access import (batched_saved_memory_resource_ids, projected_memory_snapshot_for_member, student_annotations, student_memory_index_fields, student_memory_snapshot, student_moments, student_stage, teacher_memory_snapshot)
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
from .viewport_history import apply_viewport_updates
from .reuse import reuse_class_memory_materials
from .compressed_responses import PrivateMemoryJsonResponseMixin
from .services import (
    AnnotationRevisionConflict,
    append_moment,
    create_whiteboard,
    end_teaching_session,
    start_teaching_session,
    upsert_annotation_document,
)


def student_follow_enabled(session):
    return (
        session.status == TeachingSession.Status.ACTIVE
        and isinstance(session.current_stage, dict)
        and session.current_stage.get("follow_enabled") is True
    )


def serialize_session_for_member(session, membership):
    payload = TeachingSessionSerializer(session).data
    if membership.role == ClassMembership.Role.TEACHER:
        if session.started_by_id != membership.user_id:
            # Other teachers can see that the classroom is busy, but not
            # inspect the presenting teacher's material, ink or stage data.
            payload["current_stage"] = {"mode": "hidden"}
    else:
        enabled = student_follow_enabled(session)
        payload["current_stage"] = student_stage(session) if enabled else {"mode": "hidden"}
        payload["follow_enabled"] = enabled and payload["current_stage"].get("mode") in ("resource", "whiteboard")
    return payload


def serialize_memory_for_member(memory, membership, *, authorized_resource_ids=None):
    if (membership.role == ClassMembership.Role.TEACHER
            and memory.session.started_by_id != membership.user_id):
        return None
    payload = ClassMemorySerializer(memory).data
    if authorized_resource_ids is not None:
        payload["snapshot"] = projected_memory_snapshot_for_member(
            memory, membership, authorized_resource_ids,
        )
    elif membership.role == ClassMembership.Role.TEACHER:
        payload["snapshot"] = teacher_memory_snapshot(memory, membership.user)
    else:
        payload["snapshot"] = student_memory_snapshot(memory)
    if (membership.role == ClassMembership.Role.STUDENT
            and not payload["snapshot"]["trace"]):
        return None
    return payload


def validation_error_response(exc):
    messages = getattr(exc, "messages", None) or [str(exc)]
    return Response({"detail": messages}, status=status.HTTP_400_BAD_REQUEST)


def valid_resource_position(value):
    ceiling = max(settings.KAKSHYA_PDF_MAX_PREVIEW_PAGES, settings.KAKSHYA_PPTX_MAX_SLIDES)
    return type(value) is int and 1 <= value <= min(ceiling, 2_147_483_647)


def whiteboard_identifier(value):
    try:
        return UUID(str(value))
    except (TypeError, ValueError, AttributeError):
        return None


def teacher_resource_or_404(session, user, resource_id):
    """Classroom access never authorizes presenting another teacher's file."""
    try:
        identifier = UUID(str(resource_id))
    except (TypeError, ValueError, AttributeError):
        return None
    resource = Resource.objects.filter(
        id=identifier,
        classroom=session.classroom,
        uploaded_by=user,
    ).select_related("asset").first()
    if resource and (not resource.asset_id or resource.asset.uploaded_by_id == user.id):
        return resource
    return None


def available_memories():
    return ClassMemory.objects.filter(Q(expires_at__isnull=True) | Q(expires_at__gt=timezone.now()))


def expired_session(session):
    return session.status == TeachingSession.Status.ENDED and ClassMemory.objects.filter(
        session=session, expires_at__lte=timezone.now(),
    ).exists()


def teacher_session_or_403(request, session_id, *, allow_finish=False):
    candidate = get_object_or_404(TeachingSession, id=session_id)
    if candidate.started_by_id != request.user.id:
        return candidate, Response(status=status.HTTP_403_FORBIDDEN)
    # All personal writes share classroom -> account -> session lock order.
    # A queued mutation must not survive a membership, moderation or account
    # change while it waits for the previous lesson write to finish.
    classroom = get_object_or_404(Classroom.objects.select_for_update(), pk=candidate.classroom_id)
    locked_user = get_object_or_404(User.objects.select_for_update(), pk=request.user.pk)
    session = get_object_or_404(TeachingSession.objects.select_for_update(), pk=session_id, classroom=classroom)
    session.classroom = classroom
    if (not locked_user.is_active
            or not constant_time_compare(locked_user.get_session_auth_hash(), request.user.get_session_auth_hash())
            or not active_teacher_membership(locked_user, classroom)
            or session.started_by_id != locked_user.pk):
        return session, Response(status=status.HTTP_403_FORBIDDEN)
    if not allow_finish and not has_teaching_entitlement(locked_user):
        return session, Response(
            {"detail": "Teaching access is paused. You may finish the existing lesson, but cannot change it."},
            status=status.HTTP_403_FORBIDDEN,
        )
    # A managed class always uses the board-authorized mutation path, even
    # when a historical session has no board_turn marker.
    if session.classroom.organization_id:
        return session, Response(
            {"detail": "Institution teaching must be saved on the paired room board or through authorized board recovery."},
            status=status.HTTP_409_CONFLICT,
        )
    if not classroom_accepts_changes(session.classroom):
        return session, Response(
            {"detail": f"This class is {session.classroom.operational_status}; live teaching changes are locked."},
            status=status.HTTP_409_CONFLICT,
        )
    if session.current_stage.get("board_turn"):
        return session, Response(
            {"detail": "This teaching session is controlled by the paired class board. Save and hand over there."},
            status=status.HTTP_409_CONFLICT,
        )
    if expired_session(session):
        return session, Response(status=404)
    return session, None


def member_session_or_403(request, session_id):
    session = get_object_or_404(
        TeachingSession.objects.select_related("classroom"),
        id=session_id,
    )
    membership = active_membership(request.user, session.classroom)
    if not membership:
        return session, Response(status=status.HTTP_403_FORBIDDEN)
    if (membership.role == ClassMembership.Role.TEACHER
            and session.started_by_id != request.user.id):
        return session, Response(status=status.HTTP_403_FORBIDDEN)
    if expired_session(session):
        return session, Response(status=404)
    return session, None


class StartTeachingSessionView(PrivateClassroomResponseMixin, APIView):
    @transaction.atomic
    def post(self, request, class_id):
        classroom = get_object_or_404(Classroom.objects.select_for_update(), id=class_id)
        locked_user = get_object_or_404(User.objects.select_for_update(), pk=request.user.pk)
        if (not locked_user.is_active
                or not constant_time_compare(locked_user.get_session_auth_hash(), request.user.get_session_auth_hash())):
            return Response(status=status.HTTP_403_FORBIDDEN)
        if not has_teaching_entitlement(locked_user):
            return Response(
                {"detail": "Teaching access is required to start a teaching session."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if not active_teacher_membership(request.user, classroom):
            return Response({"detail": "You are not an active teacher of this class."}, status=status.HTTP_403_FORBIDDEN)
        # A personal account is not a substitute for scheduled board approval.
        if classroom.organization_id:
            return Response(
                {"detail": "This is an institution class. Open it on the paired room board."},
                status=status.HTTP_403_FORBIDDEN,
            )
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

        from classroom_access.independent import finish_expired_boards
        finish_expired_boards(classroom)
        existing = (
            TeachingSession.objects.filter(
                classroom=classroom,
                status=TeachingSession.Status.ACTIVE,
            )
            .order_by("-started_at")
            .first()
        )
        if existing:
            if existing.started_by_id != request.user.id:
                return Response(
                    {"detail": "Another teacher is currently conducting this class. "
                     "Wait until their lesson has ended."},
                    status=status.HTTP_409_CONFLICT,
                )
            # A PIN-verified shared board is not this personal browser.
            # Never route the teacher's private live editor into a board turn.
            if existing.current_stage.get("board_turn"):
                return Response(
                    {"detail": "The shared classroom board is teaching this class. Finish and hand over on that board."},
                    status=status.HTTP_409_CONFLICT,
                )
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


class ActiveTeachingSessionView(PrivateClassroomResponseMixin, APIView):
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


class TeachingSessionStateView(PrivateClassroomResponseMixin, APIView):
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
        # The board turn marker is server-owned, including null/false values.
        if "board_turn" in current_stage:
            return Response(
                {"detail": "board_turn is reserved for the paired classroom board."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            validate_personal_stage(current_stage)
        except DjangoValidationError as exc:
            return validation_error_response(exc)
        if current_stage.get("mode") == "whiteboard" and "board" in current_stage:
            board = current_stage["board"]
            board_id = whiteboard_identifier(board.get("id")) if isinstance(board, dict) else None
            if not board_id or not session.whiteboards.filter(pk=board_id).exists():
                return Response({"detail": "Select a whiteboard from this lesson."}, status=400)
        for key in ("page", "position"):
            if key in current_stage and not valid_resource_position(current_stage[key]):
                return Response({"detail": "Invalid teaching page or position."}, status=400)
        if current_stage.get("mode") == "resource":
            selected = current_stage.get("resource")
            resource_id = (
                selected.get("id") if isinstance(selected, dict)
                else current_stage.get("resource_id")
            )
            if not resource_id:
                return Response(
                    {"detail": "A teaching resource ID is required."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if teacher_resource_or_404(session, request.user, resource_id) is None:
                return Response(
                    {"detail": "Only your own class materials can be presented."},
                    status=status.HTTP_403_FORBIDDEN,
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

        try:
            # This is part of the same revision-checked stage transaction.
            # Keep history out of current_stage and its live projections.
            apply_viewport_updates(session, request.data.get("viewport_updates", []))
        except DjangoValidationError as exc:
            return validation_error_response(exc)

        session.current_stage = current_stage
        session.revision += 1
        session.save(update_fields=["current_stage", "revision"])
        return Response(TeachingSessionSerializer(session).data)


class WhiteboardListCreateView(PrivateClassroomResponseMixin, APIView):
    def get(self, request, session_id):
        session, denied = member_session_or_403(request, session_id)
        if denied:
            return denied
        membership = active_membership(request.user, session.classroom)
        if not membership or (membership.role != ClassMembership.Role.TEACHER and not student_follow_enabled(session)):
            return Response([])
        return Response(
            WhiteboardSerializer(session.whiteboards.all(), many=True).data
        )

    @transaction.atomic
    def post(self, request, session_id):
        session, denied = teacher_session_or_403(request, session_id)
        if denied:
            return denied

        try:
            board, created = create_whiteboard(
                session=session,
                name=str(request.data.get("name", "")).strip(),
                client_key=str(request.data.get("client_key", "")).strip(),
                background_style=request.data.get("background_style", "grid"),
            )
        except DjangoValidationError as exc:
            return validation_error_response(exc)

        return Response(
            WhiteboardSerializer(board).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class WhiteboardBackgroundView(PrivateClassroomResponseMixin, APIView):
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


class TeachingMomentCreateView(PrivateClassroomResponseMixin, APIView):
    def get(self, request, session_id):
        session, denied = member_session_or_403(request, session_id)
        if denied:
            return denied
        moments = session.moments.order_by("sequence")
        membership = active_membership(request.user, session.classroom)
        if membership.role != ClassMembership.Role.TEACHER:
            if not student_follow_enabled(session):
                return Response([])
            moments = student_moments(session, moments)
        return Response(TeachingMomentSerializer(moments, many=True).data)

    @transaction.atomic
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
            resource = teacher_resource_or_404(session, request.user, resource_id)
            if resource is None:
                return Response(
                    {"detail": "Only your own class materials can be used in teaching."},
                    status=status.HTTP_403_FORBIDDEN,
                )
            if not valid_resource_position(resource_position):
                return Response(
                    {"detail": "resource_position must be an integer within the preview limit."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        if kind == TeachingMoment.Kind.WHITEBOARD:
            whiteboard_id = whiteboard_identifier(request.data.get("whiteboard_id"))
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


class AnnotationDocumentView(PrivateClassroomResponseMixin, APIView):
    def get(self, request, session_id):
        session, denied = member_session_or_403(request, session_id)
        if denied:
            return denied
        documents = session.annotation_documents.order_by("updated_at")
        membership = active_membership(request.user, session.classroom)
        if membership.role != ClassMembership.Role.TEACHER:
            if not student_follow_enabled(session):
                return Response([])
            documents = student_annotations(session, documents)
        return Response(AnnotationDocumentSerializer(documents, many=True).data)

    @transaction.atomic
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
        try:
            validate_personal_strokes(strokes)
        except DjangoValidationError as exc:
            return validation_error_response(exc)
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
            resource_position = request.data.get("resource_position")
            if not valid_resource_position(resource_position):
                return Response(
                    {"detail": "resource_position must be an integer within the preview limit."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            resource = teacher_resource_or_404(session, request.user, resource_id)
            if resource is None:
                return Response(
                    {"detail": "Only your own class materials can be used in teaching."},
                    status=status.HTTP_403_FORBIDDEN,
                )
            target_key = f"resource:{resource.id}:{resource_position}"
        else:
            whiteboard_id = whiteboard_identifier(request.data.get("whiteboard_id"))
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


class EndTeachingSessionView(PrivateClassroomResponseMixin, APIView):
    @transaction.atomic
    def post(self, request, session_id):
        # Preserve committed work and release the room even after suspension.
        session, denied = teacher_session_or_403(request, session_id, allow_finish=True)
        if denied:
            return denied

        title = request.data.get("title", "")
        if title is None:
            title = ""
        if not isinstance(title, str) or len(title.strip()) > 255:
            return Response({"detail": "Lesson title must be text of at most 255 characters."},
                            status=status.HTTP_400_BAD_REQUEST)
        try:
            memory = end_teaching_session(
                session=session,
                user=request.user,
                title=title.strip(),
            )
        except DjangoValidationError as exc:
            return validation_error_response(exc)

        return Response(
            ClassMemorySerializer(memory).data,
            status=status.HTTP_201_CREATED,
        )



class ClassMemoryReuseView(PrivateClassroomResponseMixin, APIView):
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
            available_memories().select_related("classroom", "session"), id=memory_id,
        )
        if (not active_teacher_membership(request.user, memory.classroom)
                or memory.session.started_by_id != request.user.id):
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


def student_memory_index(memories, membership, *, latest=False, resume_id=None):
    """Current-visibility metadata only; do not serialize saved ink."""
    rows = memories.order_by("-created_at", "-id").only(
        "id", "classroom_id", "title", "created_at", "expires_at", "snapshot",
    )

    def collect(queryset, first_only=False):
        results = []
        iterator = queryset.iterator(chunk_size=20)
        try:
            while batch := list(islice(iterator, 20)):
                allowed = batched_saved_memory_resource_ids(batch, membership)
                for memory in batch:
                    metadata = student_memory_index_fields(memory, allowed)
                    if metadata is None:
                        continue
                    if memory.expires_at:
                        metadata["expires_at"] = memory.expires_at
                    results.append(metadata)
                    if first_only:
                        return results
        finally:
            iterator.close()
        return results

    results = collect(rows, first_only=latest)
    if latest and resume_id and not any(row["id"] == str(resume_id) for row in results):
        results.extend(collect(rows.filter(pk=resume_id), first_only=True))
    return results


class ClassMemoryListView(PrivateMemoryJsonResponseMixin, APIView):
    def get(self, request, class_id):
        classroom = get_object_or_404(Classroom, id=class_id)
        membership = active_membership(request.user, classroom)
        if not membership:
            return Response(status=status.HTTP_403_FORBIDDEN)

        memories = available_memories().filter(classroom=classroom)
        if membership.role == ClassMembership.Role.TEACHER:
            memories = memories.filter(session__started_by=request.user)

        # Opt-in, lightweight teacher history: do not retrieve, serialize or
        # cache full annotation/PDF/whiteboard snapshots just to list lessons.
        # Students still require snapshot filtering for visibility and must
        # continue through the established access-controlled response.
        if request.query_params.get("view") == "summary":
            if membership.role != ClassMembership.Role.TEACHER:
                return Response(status=status.HTTP_403_FORBIDDEN)
            try:
                page = int(request.query_params.get("page", "1"))
                limit = int(request.query_params.get("limit", "20"))
            except (TypeError, ValueError):
                return Response({"detail": "page and limit must be integers."},
                                status=status.HTTP_400_BAD_REQUEST)
            if page < 1 or not 1 <= limit <= 50 or page > 10000:
                return Response({"detail": "Invalid page or limit."},
                                status=status.HTTP_400_BAD_REQUEST)
            offset = (page - 1) * limit
            records = list(
                memories.order_by("-created_at", "-id")
                .values("id", "session_id", "classroom_id", "title", "created_at", "expires_at")
                [offset:offset + limit + 1]
            )
            has_more = len(records) > limit
            return Response({
                "results": [
                    {
                        "id": str(item["id"]),
                        "session_id": str(item["session_id"]),
                        "classroom_id": str(item["classroom_id"]),
                        "title": item["title"],
                        "created_at": item["created_at"],
                        **({"expires_at": item["expires_at"]} if item["expires_at"] else {}),
                    }
                    for item in records[:limit]
                ],
                "page": page,
                "has_more": has_more,
                "next_page": page + 1 if has_more else None,
            })

        if request.query_params.get("view") == "student-index":
            if membership.role != ClassMembership.Role.STUDENT:
                return Response(status=status.HTTP_403_FORBIDDEN)
            scope = request.query_params.get("scope", "all")
            resume_id = request.query_params.get("resume")
            if scope not in ("all", "latest") or (resume_id and scope != "latest"):
                return Response({"detail": "Invalid student history scope."},
                                status=status.HTTP_400_BAD_REQUEST)
            if resume_id:
                try:
                    resume_id = UUID(resume_id)
                except (TypeError, ValueError, AttributeError):
                    return Response({"detail": "Invalid resume lesson."},
                                    status=status.HTTP_400_BAD_REQUEST)
            return Response({
                "scope": scope,
                "results": student_memory_index(
                    memories, membership, latest=scope == "latest", resume_id=resume_id,
                ),
            })

        # Preserve the teacher-only snapshot-free summary above. For older
        # full-history clients batch permissions once, even for 100+ lessons.
        memories = list(memories.select_related("session").order_by("-created_at"))
        authorized_ids = batched_saved_memory_resource_ids(memories, membership)
        payloads = [
            serialize_memory_for_member(
                item, membership, authorized_resource_ids=authorized_ids,
            )
            for item in memories
        ]
        return Response([item for item in payloads if item is not None])


class ClassMemoryDetailView(PrivateMemoryJsonResponseMixin, APIView):
    def get(self, request, memory_id):
        memory = get_object_or_404(
            available_memories().select_related("classroom", "session"),
            id=memory_id,
        )
        membership = active_membership(request.user, memory.classroom)
        if not membership:
            return Response(status=status.HTTP_403_FORBIDDEN)
        payload = serialize_memory_for_member(memory, membership)
        if payload is None:
            return Response(status=status.HTTP_404_NOT_FOUND)
        return Response(payload)


def bookmark_memory_or_forbidden(request, memory_id):
    memory = get_object_or_404(
        available_memories().select_related("classroom", "session"), id=memory_id,
    )
    if (not active_teacher_membership(request.user, memory.classroom)
            or memory.session.started_by_id != request.user.id):
        return memory, Response(status=status.HTTP_403_FORBIDDEN)
    return memory, None


def serialize_bookmark(bookmark):
    return {
        "id": str(bookmark.id),
        "moment_index": bookmark.moment_index,
        "label": bookmark.label,
        "created_at": bookmark.created_at.isoformat(),
    }


class TeacherMemoryBookmarksView(PrivateClassroomResponseMixin, APIView):
    """Teacher private metadata only, never part of an immutable memory snapshot."""

    def get(self, request, memory_id):
        memory, denied = bookmark_memory_or_forbidden(request, memory_id)
        if denied:
            return denied
        return Response([
            serialize_bookmark(item) for item in memory.teacher_bookmarks.all()
        ])

    def post(self, request, memory_id):
        memory, denied = bookmark_memory_or_forbidden(request, memory_id)
        if denied:
            return denied
        position = request.data.get("moment_index")
        trace = (memory.snapshot or {}).get("trace") or []
        if type(position) is not int or not 0 <= position < len(trace):
            return Response(
                {"detail": "Select an existing teaching moment."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        label = request.data.get("label")
        if not isinstance(label, str) or not label.strip() or len(label.strip()) > 120:
            return Response(
                {"detail": "Use a topic label between 1 and 120 characters."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        bookmark, created = ClassMemoryBookmark.objects.update_or_create(
            memory=memory, moment_index=position,
            defaults={"created_by": request.user, "label": label.strip()},
        )
        return Response(
            serialize_bookmark(bookmark),
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class TeacherMemoryBookmarkDetailView(PrivateClassroomResponseMixin, APIView):
    def delete(self, request, memory_id, bookmark_id):
        memory, denied = bookmark_memory_or_forbidden(request, memory_id)
        if denied:
            return denied
        bookmark = get_object_or_404(
            ClassMemoryBookmark, id=bookmark_id, memory=memory,
        )
        bookmark.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
