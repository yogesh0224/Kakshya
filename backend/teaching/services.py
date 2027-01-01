from django.core.exceptions import ValidationError
from .writing_view import validate_writing_views
from .ink_budget import stored_ink_bytes, enforce_ink_budget
from .payload_limits import (
    MAX_WHITEBOARDS_PER_SESSION, MAX_MOMENTS_PER_SESSION,
    MAX_ANNOTATION_TARGETS_PER_SESSION,
)
from django.db import transaction
from django.db.models import Max
from django.utils import timezone

from authenticate.access import has_teaching_entitlement
from classrooms.models import Classroom, Resource
from classrooms.access import active_teacher_membership, classroom_accepts_changes
from .models import (
    AnnotationDocument,
    ClassMemory,
    TeachingMoment,
    TeachingSession,
    WhiteboardSheet,
)


@transaction.atomic
def start_teaching_session(*, classroom, user, mode, board_shift=None):
    # Protect all server-side creation paths, not just the HTTP endpoint.
    # Historical Online/Hybrid records are unaffected by this new-session gate.
    if mode != TeachingSession.Mode.CLASSROOM:
        raise ValidationError("Online and Hybrid teaching are coming soon. Start an in-person class instead.")

    # Serialize starts on the classroom row. Checking for an active session
    # without a lock permits two requests to create competing live lessons.
    classroom = Classroom.objects.select_for_update().get(pk=classroom.pk)

    if not has_teaching_entitlement(user):
        raise ValidationError("Teaching access is required to start a teaching session.")

    if not active_teacher_membership(user, classroom):
        # The room claim has already verified the daily PIN and bound this turn.
        # Personal starts never receive this internal, locked shift.
        from classroom_access.models import ShiftTeachingState
        from classroom_access.section_shifts import shift_teacher
        if (board_shift is None or board_shift.classroom_id != classroom.pk
                or board_shift.status != 'active' or not shift_teacher(user, board_shift)
                or not ShiftTeachingState.objects.filter(
                    shift=board_shift, current_teacher=user, started_at__isnull=False).exists()):
            raise ValidationError("Only an active teacher can start a teaching session.")

    if not classroom_accepts_changes(classroom):
        raise ValidationError(
            f"This class is {classroom.operational_status}; teaching sessions are locked."
        )

    if TeachingSession.objects.filter(
        classroom=classroom,
        status=TeachingSession.Status.ACTIVE,
    ).exists():
        raise ValidationError("This class already has an active teaching session.")

    return TeachingSession.objects.create(
        classroom=classroom,
        started_by=user,
        mode=mode,
    )


def ensure_session_active(session):
    if session.status != TeachingSession.Status.ACTIVE:
        raise ValidationError("This teaching session has already ended.")


@transaction.atomic
def create_whiteboard(*, session, name, client_key="", background_style="grid"):
    session = TeachingSession.objects.select_for_update().get(id=session.id)
    ensure_session_active(session)
    if not isinstance(name, str) or len(name) > 120 or "\x00" in name:
        raise ValidationError("Whiteboard name must be text of at most 120 characters.")
    normalized_client_key = str(client_key or "").strip()[:120]
    if normalized_client_key:
        existing = session.whiteboards.filter(client_key=normalized_client_key).first()
        if existing:
            return existing, False

    if not isinstance(background_style, str) or background_style not in dict(WhiteboardSheet.BACKGROUND_STYLES):
        raise ValidationError("Invalid whiteboard background.")
    # Idempotent retry above is allowed even at the ceiling.
    if session.whiteboards.count() >= MAX_WHITEBOARDS_PER_SESSION:
        raise ValidationError("This lesson has reached its whiteboard limit. Finish it before adding more.")
    next_position = (
        session.whiteboards.aggregate(max_position=Max("position"))["max_position"] or 0
    ) + 1
    board = WhiteboardSheet.objects.create(
        session=session,
        name=name or f"Whiteboard {next_position}",
        client_key=normalized_client_key,
        position=next_position,
        background_style=background_style,
    )
    return board, True


@transaction.atomic
def append_moment(
    *,
    session,
    kind,
    resource=None,
    resource_position=None,
    whiteboard=None,
    client_key="",
):
    session = TeachingSession.objects.select_for_update().get(id=session.id)
    ensure_session_active(session)
    normalized_client_key = str(client_key or "").strip()[:160]
    if normalized_client_key:
        existing = session.moments.filter(client_key=normalized_client_key).first()
        if existing:
            return existing, False

    if session.moments.count() >= MAX_MOMENTS_PER_SESSION:
        raise ValidationError("This lesson has reached its teaching moment limit. Finish it before adding more.")
    next_sequence = (
        session.moments.aggregate(max_sequence=Max("sequence"))["max_sequence"] or 0
    ) + 1
    target_key = (
        f"resource:{resource.id}:{resource_position}" if resource is not None
        else f"whiteboard:{whiteboard.id}"
    )
    document = session.annotation_documents.filter(target_key=target_key).first()
    previous_ink = None if session.current_stage.get("board_turn") else stored_ink_bytes(session)
    moment = TeachingMoment.objects.create(
        session=session,
        sequence=next_sequence,
        client_key=normalized_client_key,
        kind=kind,
        resource=resource,
        resource_position=resource_position,
        whiteboard=whiteboard,
        strokes_snapshot=document.strokes if document is not None else [],
        background_style_snapshot=whiteboard.background_style if whiteboard else "",
    )
    if previous_ink is not None:
        enforce_ink_budget(session, previous_ink)
    return moment, True


class AnnotationRevisionConflict(Exception):
    def __init__(self, current_revision):
        self.current_revision = current_revision
        super().__init__("This page or whiteboard was edited in another tab.")


@transaction.atomic
def upsert_annotation_document(
    *,
    session,
    target_kind,
    target_key,
    strokes,
    expected_revision,
    resource=None,
    resource_position=None,
    whiteboard=None,
):
    validate_writing_views(strokes, material=target_kind == AnnotationDocument.TargetKind.RESOURCE)
    # A session row lock serializes read/compare/write even when the target
    # document has not yet been created. No last-writer-wins fallback.
    session = TeachingSession.objects.select_for_update().get(id=session.id)
    ensure_session_active(session)
    document = AnnotationDocument.objects.filter(
        session=session, target_key=target_key,
    ).first()
    current_revision = document.revision if document else 0
    if expected_revision != current_revision:
        raise AnnotationRevisionConflict(current_revision)
    if document is None:
        if session.annotation_documents.count() >= MAX_ANNOTATION_TARGETS_PER_SESSION:
            raise ValidationError("This lesson has reached its annotation target limit. Existing targets can still be updated.")
        document = AnnotationDocument(
            session=session,
            target_kind=target_kind,
            target_key=target_key,
        )
    previous_ink = None if session.current_stage.get("board_turn") else stored_ink_bytes(session)
    document.target_kind = target_kind
    document.resource = resource
    document.resource_position = resource_position
    document.whiteboard = whiteboard
    document.strokes = strokes
    document.revision = current_revision + 1
    document.save()

    # Each teaching visit owns its last acknowledged state. A later revisit
    # to the same sheet updates only the NEW moment, not an earlier one.
    latest = session.moments.order_by("-sequence").first()
    if latest and (
        (target_kind == AnnotationDocument.TargetKind.RESOURCE and
         latest.kind == TeachingMoment.Kind.RESOURCE and
         latest.resource_id == resource.id and latest.resource_position == resource_position)
        or
        (target_kind == AnnotationDocument.TargetKind.WHITEBOARD and
         latest.kind == TeachingMoment.Kind.WHITEBOARD and latest.whiteboard_id == whiteboard.id)
    ):
        latest.strokes_snapshot = strokes
        latest.save(update_fields=["strokes_snapshot"])
    if previous_ink is not None:
        enforce_ink_budget(session, previous_ink)
    return document


def moment_snapshot(moment):
    resource = None
    if moment.resource_id:
        resource = {
            "id": str(moment.resource_id),
            "name": moment.resource.name,
            "kind": moment.resource.kind,
            "position": moment.resource_position,
        }

    whiteboard = None
    if moment.whiteboard_id:
        whiteboard = {
            "id": str(moment.whiteboard_id),
            "name": moment.whiteboard.name,
            "position": moment.whiteboard.position,
        }

    return {
        "id": str(moment.id),
        "sequence": moment.sequence,
        "client_key": moment.client_key,
        "kind": moment.kind,
        "resource": resource,
        "whiteboard": whiteboard,
        "strokes_snapshot": moment.strokes_snapshot,
        **({"viewport_snapshots": moment.viewport_snapshots} if moment.viewport_snapshots else {}),
        "background_style_snapshot": moment.background_style_snapshot,
        "created_at": moment.created_at.isoformat(),
    }


@transaction.atomic
def end_teaching_session(*, session, user, title=""):
    session = (
        TeachingSession.objects.select_for_update()
        .select_related("classroom")
        .get(id=session.id)
    )

    existing_memory = ClassMemory.objects.filter(session=session).first()
    if existing_memory:
        return existing_memory

    ensure_session_active(session)
    ended_at = timezone.now()

    # Keep the teacher-authoritative session history complete. The student
    # projection enforces current resource visibility at the read boundary.
    moments = list(
        session.moments.select_related("resource", "whiteboard").order_by("sequence")
    )
    annotations = list(
        session.annotation_documents.select_related("resource", "whiteboard").order_by("updated_at")
    )
    whiteboards = list(session.whiteboards.order_by("position"))

    snapshot = {
        "schema_version": 1,
        "session_id": str(session.id),
        "classroom_id": str(session.classroom_id),
        "teaching_mode": session.mode,
        "started_at": session.started_at.isoformat(),
        "ended_at": ended_at.isoformat(),
        "trace": [moment_snapshot(moment) for moment in moments],
        "annotations": [
            {
                "target_kind": item.target_kind,
                "target_key": item.target_key,
                "resource_id": str(item.resource_id) if item.resource_id else None,
                "resource_position": item.resource_position,
                "whiteboard_id": str(item.whiteboard_id) if item.whiteboard_id else None,
                "strokes": item.strokes,
            }
            for item in annotations
        ],
        "whiteboards": [
            {
                "id": str(board.id),
                "name": board.name,
                "client_key": board.client_key,
                "position": board.position,
                "background_style": board.background_style,
            }
            for board in whiteboards
        ],
    }

    memory = ClassMemory.objects.create(
        session=session,
        classroom=session.classroom,
        committed_by=user,
        title=(title or session.classroom.name).strip()[:255],
        snapshot=snapshot,
    )

    session.status = TeachingSession.Status.ENDED
    session.ended_at = ended_at
    session.save(update_fields=["status", "ended_at"])

    return memory
