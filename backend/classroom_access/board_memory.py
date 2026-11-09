"""A PIN-authorized board turn uses the *existing* Django teaching/Memory models.

No personal Django login is created on the appliance. Every read/write is
bound to the current shift, teacher, board-cookie session and daily PIN.
Writes use one optimistic TeachingSession.revision and one atomic transaction.
No new database table, migration, or alternate Class Memory format.
"""
import json
from uuid import UUID

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response

from classrooms.models import Resource
from teaching.models import TeachingSession, WhiteboardSheet, AnnotationDocument, TeachingMoment
from teaching.serializers import ClassMemorySerializer
from teaching.services import (
    append_moment, create_whiteboard, upsert_annotation_document,
)

from .board_materials import BoardMaterialAPIView, board_owned_resources
from .models import ClassShift, ShiftTeachingState
from .lobby_views import no_store_response


MAX_CHECKPOINT_BYTES = 2 * 1024 * 1024
MAX_SHEETS = 20
MAX_TARGETS = 150
MAX_VISITS = 250
MAX_STROKES_PER_TARGET = 2500
MAX_POINTS_PER_STROKE = 3000


def teaching_session_for_board(*, shift, teacher, state,
                               room_session=None, lobby_session=None):
    """Reject a stale cookie, teacher switch, or different room/shift/turn."""
    if state.current_teacher_id != teacher.pk or not state.started_at:
        raise PermissionDenied("This teacher's board turn has ended.")
    board = room_session or lobby_session
    if board is None:
        raise PermissionDenied("This board is not connected.")
    lesson = TeachingSession.objects.filter(
        classroom=shift.classroom, started_by=teacher,
        status=TeachingSession.Status.ACTIVE,
    ).first()
    if lesson is None:
        raise PermissionDenied("This board turn has no active lesson.")
    marker = (lesson.current_stage or {}).get("_board_turn")
    expected = {
        "shift_id": str(shift.pk), "teacher_id": str(teacher.pk),
        "board_session_id": str(board.pk),
        "turn_started_at": state.started_at.isoformat(),
    }
    if marker != expected:
        raise PermissionDenied("This lesson belongs to another board turn.")
    return lesson


def _validate_strokes(strokes):
    if not isinstance(strokes, list) or len(strokes) > MAX_STROKES_PER_TARGET:
        raise ValidationError("The annotation stroke list is too large.")
    for stroke in strokes:
        if not isinstance(stroke, dict):
            raise ValidationError("A stroke must be an object.")
        points = stroke.get("points", [])
        if not isinstance(points, list) or len(points) > MAX_POINTS_PER_STROKE:
            raise ValidationError("Invalid or oversized ink points.")
    return strokes


def _uuid(value, label):
    try:
        return UUID(str(value))
    except (ValueError, TypeError, AttributeError):
        raise ValidationError(f"Invalid {label}.") from None


def _validate_checkpoint(payload, allowed_resources):
    if not isinstance(payload, dict):
        raise ValidationError("A checkpoint must be an object.")
    try:
        size = len(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    except (TypeError, ValueError):
        raise ValidationError("Invalid checkpoint JSON.") from None
    if size > MAX_CHECKPOINT_BYTES:
        raise ValidationError("Lesson checkpoint exceeds 2 MB; save fewer ink samples.")
    revision = payload.get("expected_revision")
    if type(revision) is not int or revision < 0:
        raise ValidationError("A valid expected_revision is required.")

    sheets = payload.get("whiteboards", [])
    if not isinstance(sheets, list) or not 1 <= len(sheets) <= MAX_SHEETS:
        raise ValidationError("Provide between 1 and 20 whiteboard sheets.")
    sheet_keys = set()
    for sheet in sheets:
        if not isinstance(sheet, dict):
            raise ValidationError("Invalid whiteboard.")
        key = sheet.get("client_key")
        name = sheet.get("name")
        style = sheet.get("background_style")
        if (not isinstance(key, str) or not key.startswith("board-") or
                len(key) > 120 or key in sheet_keys):
            raise ValidationError("Whiteboard keys must be unique.")
        if not isinstance(name, str) or not 1 <= len(name.strip()) <= 120:
            raise ValidationError("Invalid whiteboard name.")
        if style not in dict(WhiteboardSheet.BACKGROUND_STYLES):
            raise ValidationError("Invalid whiteboard background.")
        _validate_strokes(sheet.get("strokes"))
        sheet_keys.add(key)

    resources = set(allowed_resources)
    annotations = payload.get("annotations", [])
    if not isinstance(annotations, list) or len(annotations) > MAX_TARGETS:
        raise ValidationError("Too many annotated presentation pages.")
    annotation_keys = set()
    for item in annotations:
        if not isinstance(item, dict):
            raise ValidationError("Invalid annotation.")
        resource_id = str(_uuid(item.get("resource_id"), "resource ID"))
        page = item.get("page")
        if resource_id not in resources or type(page) is not int or not 1 <= page <= 400:
            raise PermissionDenied("This page does not belong to the current teacher's class materials.")
        key = (resource_id, page)
        if key in annotation_keys:
            raise ValidationError("Duplicated annotation page.")
        annotation_keys.add(key)
        _validate_strokes(item.get("strokes"))

    visits = payload.get("visits", [])
    if not isinstance(visits, list) or len(visits) > MAX_VISITS:
        raise ValidationError("Too many teaching visits.")
    visit_keys = set()
    for visit in visits:
        if not isinstance(visit, dict):
            raise ValidationError("Invalid teaching visit.")
        key, kind = visit.get("client_key"), visit.get("kind")
        if (not isinstance(key, str) or not key.startswith("visit-")
                or len(key) > 150 or key in visit_keys):
            raise ValidationError("Teaching visit IDs must be unique.")
        visit_keys.add(key)
        _validate_strokes(visit.get("strokes_snapshot", []))
        if kind == "whiteboard":
            if visit.get("board_key") not in sheet_keys:
                raise ValidationError("Teaching visit references an unknown sheet.")
        elif kind == "resource":
            resource_id = str(_uuid(visit.get("resource_id"), "visit resource"))
            page = visit.get("page")
            if resource_id not in resources or type(page) is not int or not 1 <= page <= 400:
                raise PermissionDenied("The visited material is not assigned to this teacher.")
        else:
            raise ValidationError("Invalid teaching visit kind.")

    stage = payload.get("stage")
    if not isinstance(stage, dict) or stage.get("mode") not in ("whiteboard", "resource"):
        raise ValidationError("Invalid active teaching stage.")
    if stage["mode"] == "whiteboard":
        if stage.get("board_key") not in sheet_keys:
            raise ValidationError("The active whiteboard is missing.")
    else:
        rid = str(_uuid(stage.get("resource_id"), "active material"))
        pg = stage.get("page")
        if rid not in resources or type(pg) is not int or not 1 <= pg <= 400:
            raise PermissionDenied("This teacher cannot present the requested material.")
    return revision, sheets, annotations, visits, stage


def serialize_board_lesson(session):
    boards = list(session.whiteboards.order_by("position"))
    by_id = {board.pk: board.client_key for board in boards}
    return {
        "session_id": str(session.pk),
        "revision": session.revision,
        "whiteboards": [{
            "client_key": item.client_key, "name": item.name,
            "background_style": item.background_style,
            "strokes": (session.annotation_documents.filter(
                target_key=f"whiteboard:{item.pk}",
            ).values_list("strokes", flat=True).first() or []),
        } for item in boards],
        "annotations": [{
            "resource_id": str(doc.resource_id),
            "page": doc.resource_position, "strokes": doc.strokes,
        } for doc in session.annotation_documents.filter(target_kind="resource")],
        "visits": [{
            "client_key": moment.client_key.removeprefix("board:"),
            "kind": moment.kind,
            "strokes_snapshot": moment.strokes_snapshot or [],
            "background_style_snapshot": moment.background_style_snapshot,
            **({"board_key": by_id.get(moment.whiteboard_id)}
               if moment.kind == "whiteboard" else
               {"resource_id": str(moment.resource_id),
                "page": moment.resource_position}),
        } for moment in session.moments.order_by("sequence")
          if moment.client_key.startswith("board:")],
        "stage": {
            "mode": (session.current_stage or {}).get("mode", "whiteboard"),
            "board_key": (session.current_stage or {}).get("whiteboard_client_key", "board-1"),
            "resource_id": (session.current_stage or {}).get("resource_id"),
            "page": (session.current_stage or {}).get("page"),
        },
    }


class BoardClassMemoryView(BoardMaterialAPIView):
    """GET previously saved board ink, PUT an atomic revisioned checkpoint."""

    def _session(self, request, shift_id):
        from .teaching_views import _board_session
        board = _board_session(request)
        shift, teacher = self.authorized(request, shift_id)
        state = get_object_or_404(ShiftTeachingState, shift=shift)
        lesson = teaching_session_for_board(
            shift=shift, teacher=teacher, state=state, **board,
        )
        return shift, teacher, state, lesson, board

    def get(self, request, shift_id):
        _, _, _, lesson, _ = self._session(request, shift_id)
        return no_store_response(serialize_board_lesson(lesson))

    @transaction.atomic
    def post(self, request, shift_id):
        """Idempotent bootstrap for old PIN turns predating durable lessons.

        Unlike GET, POST may create the initial TeachingSession, but only for
        a still-authorized, current class-board turn. Never adopt another live
        teacher's personal TeachingSession or overwrite its stage.
        """
        from .teaching_views import _board_session
        from teaching.services import start_teaching_session
        board = _board_session(request)
        shift = get_object_or_404(ClassShift.objects.select_for_update(), pk=shift_id)
        state = get_object_or_404(
            ShiftTeachingState.objects.select_for_update(), shift=shift,
        )
        _, teacher = self.authorized(request, shift_id)
        existing = TeachingSession.objects.filter(
            classroom=shift.classroom, status=TeachingSession.Status.ACTIVE,
        ).first()
        if existing:
            lesson = teaching_session_for_board(
                shift=shift, teacher=teacher, state=state, **board,
            )
        else:
            lesson = start_teaching_session(
                classroom=shift.classroom, user=teacher,
                mode=TeachingSession.Mode.CLASSROOM,
            )
            session = board.get("room_session") or board.get("lobby_session")
            lesson.current_stage = {
                "mode": "whiteboard", "whiteboard_client_key": "board-1",
                "_board_turn": {
                    "shift_id": str(shift.pk),
                    "teacher_id": str(teacher.pk),
                    "board_session_id": str(session.pk),
                    "turn_started_at": state.started_at.isoformat(),
                },
            }
            lesson.save(update_fields=["current_stage"])
        return no_store_response(serialize_board_lesson(lesson))

    @transaction.atomic
    def put(self, request, shift_id):
        # Same lock ordering as daily PIN claim and handoff.
        shift = get_object_or_404(ClassShift.objects.select_for_update(), pk=shift_id)
        ShiftTeachingState.objects.select_for_update().filter(shift=shift).first()
        _, teacher, state, lesson, _ = self._session(request, shift_id)
        lesson = TeachingSession.objects.select_for_update().get(pk=lesson.pk)
        allowed = {
            str(item.pk): item for item in board_owned_resources(shift, teacher)
        }
        try:
            revision, sheets, annotations, visits, stage = _validate_checkpoint(
                request.data, allowed,
            )
        except ValidationError as exc:
            return no_store_response({"detail": exc.messages}, status.HTTP_400_BAD_REQUEST)
        if revision != lesson.revision:
            return no_store_response({
                "code": "stale_board_memory_revision",
                "detail": "This board lesson changed elsewhere. Refresh before editing.",
                "current_revision": lesson.revision,
            }, status.HTTP_409_CONFLICT)

        board_by_key = {}
        for sheet in sheets:
            board, _ = create_whiteboard(
                session=lesson,
                name=sheet["name"],
                client_key=sheet["client_key"],
            )
            changed = []
            if board.background_style != sheet["background_style"]:
                board.background_style = sheet["background_style"]
                board.background_revision += 1
                changed.extend(["background_style", "background_revision"])
            if board.name != sheet["name"]:
                board.name = sheet["name"]
                changed.append("name")
            if changed:
                board.save(update_fields=changed)
            board_by_key[sheet["client_key"]] = board
            target_key = f"whiteboard:{board.pk}"
            old = lesson.annotation_documents.filter(target_key=target_key).first()
            if old is None or old.strokes != sheet["strokes"]:
                upsert_annotation_document(
                    session=lesson, target_kind=AnnotationDocument.TargetKind.WHITEBOARD,
                    target_key=target_key, strokes=sheet["strokes"],
                    expected_revision=old.revision if old else 0,
                    whiteboard=board,
                )

        for item in annotations:
            resource = allowed[str(_uuid(item["resource_id"], "resource"))]
            target_key = f"resource:{resource.pk}:{item['page']}"
            old = lesson.annotation_documents.filter(target_key=target_key).first()
            if old is None or old.strokes != item["strokes"]:
                upsert_annotation_document(
                    session=lesson, target_kind=AnnotationDocument.TargetKind.RESOURCE,
                    target_key=target_key, strokes=item["strokes"],
                    expected_revision=old.revision if old else 0,
                    resource=resource, resource_position=item["page"],
                )

        for visit in visits:
            kind = visit["kind"]
            whiteboard = board_by_key[visit["board_key"]] if kind == "whiteboard" else None
            resource = allowed[str(_uuid(visit["resource_id"], "resource"))] if kind == "resource" else None
            moment, created = append_moment(
                session=lesson, kind=kind, whiteboard=whiteboard,
                resource=resource, resource_position=visit.get("page"),
                client_key="board:" + visit["client_key"],
            )
            # Preserve the ink that was present at EACH visit. Writing again
            # on a later visit must not rewrite an earlier replay moment.
            snapshot = visit.get("strokes_snapshot", [])
            background = (visit.get("background_style_snapshot") or
                          (whiteboard.background_style if whiteboard else ""))
            if (moment.strokes_snapshot != snapshot or
                    moment.background_style_snapshot != background):
                moment.strokes_snapshot = snapshot
                moment.background_style_snapshot = background
                moment.save(update_fields=[
                    "strokes_snapshot", "background_style_snapshot",
                ])

        marker = (lesson.current_stage or {})["_board_turn"]
        new_stage = {"mode": stage["mode"], "_board_turn": marker}
        if stage["mode"] == "whiteboard":
            new_stage["whiteboard_client_key"] = stage["board_key"]
        else:
            new_stage["resource_id"] = str(stage["resource_id"])
            new_stage["page"] = stage["page"]
        lesson.current_stage = new_stage
        lesson.revision += 1
        lesson.save(update_fields=["current_stage", "revision"])
        return no_store_response({
            "saved": True, "session_id": str(lesson.pk),
            "revision": lesson.revision,
        })
