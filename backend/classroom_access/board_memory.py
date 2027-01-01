"""Persist restricted smartboard handwriting through the existing teaching engine.

No new schema, personal Django login, or second Class Memory store.
Every mutation revalidates the paired room/class board, active shift,
PIN generation, assigned teacher and immutable turn binding.

The browser sends FULL, bounded snapshots. A session revision prevents
out-of-order or stale autosave from overwriting an acknowledged checkpoint.
"""
import hashlib
import json
import re
from uuid import UUID
from datetime import timedelta
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import connection, transaction
from django.shortcuts import get_object_or_404

from classrooms.access import classroom_accepts_changes
from teaching.writing_view import validate_writing_views
from teaching.ink_budget import stored_ink_bytes, enforce_ink_budget
from teaching.viewport_history import apply_viewport_updates, validate_viewport_snapshots, MAX_VIEWPORT_BYTES
from teaching.models import (
    AnnotationDocument, ClassMemory, TeachingMoment, TeachingSession, WhiteboardSheet,
)
from teaching.services import (
    append_moment, create_whiteboard, end_teaching_session,
    upsert_annotation_document,
)
from .board_materials import (
    _resource_or_denied, board_owned_resources, current_board_material_owner,
)
from .models import ClassShift, ShiftTeachingState, TeachingPeriod, TeacherDailyPin, ShiftTeacherPinUse
from .teaching_services import end_shift_teacher, _require_board_binding
from .section_shifts import shift_teacher

MAX_PAYLOAD_BYTES = 1_500_000
MAX_BOARDS = 20
MAX_PAGES = 160
MAX_STROKES_PER_TARGET = 1600
MAX_VISITS = 400
VALID_BACKGROUNDS = {option[0] for option in WhiteboardSheet.BACKGROUND_STYLES}


class BoardSessionConflict(Exception):
    """A delayed mutation belongs to a different teaching session."""


class BoardRevisionConflict(Exception):
    def __init__(self, revision):
        self.revision = revision


def _turn_for(shift, teacher, state):
    return {
        "shift_id": str(shift.pk),
        "teacher_id": str(teacher.pk),
        "started_at": state.started_at.isoformat(),
        "room_session_id": str(state.room_session_id) if state.room_session_id else None,
        "lobby_session_id": str(state.lobby_session_id) if state.lobby_session_id else None,
    }


def board_lesson(*, shift, teacher, state, for_update=False):
    qs = TeachingSession.objects
    if for_update:
        qs = qs.select_for_update()
    session = qs.filter(
        classroom=shift.classroom,
        started_by=teacher,
        status=TeachingSession.Status.ACTIVE,
    ).first()
    if not session or session.current_stage.get("board_turn") != _turn_for(shift, teacher, state):
        raise PermissionDenied("This board is no longer bound to the active teaching lesson.")
    return session


def _checkpoint_identity(payload, expected_revision, kind):
    # Stored inside the existing session stage, not a second snapshot store.
    # Never treat a matching revision alone as proof of the submitted ink.
    return {
        "base_revision": expected_revision,
        "kind": kind,
        "digest": hashlib.sha256(json.dumps(
            payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False,
            allow_nan=False,
        ).encode("utf-8")).hexdigest(),
    }


def _valid_finish_attempt(value):
    return isinstance(value, str) and re.fullmatch(r"[0-9a-f]{32}", value) is not None


def validate_checkpoint(payload):
    if not isinstance(payload, dict):
        raise ValidationError("Teaching checkpoint must be an object.")
    try:
        byte_count = len(json.dumps(payload, ensure_ascii=False, allow_nan=False).encode("utf-8"))
    except (TypeError, ValueError, OverflowError, RecursionError, UnicodeError):
        raise ValidationError("Teaching checkpoint contains invalid ink data.") from None
    if byte_count > MAX_PAYLOAD_BYTES + MAX_VIEWPORT_BYTES:
        raise ValidationError("Teaching checkpoint is too large. Reduce annotations before saving.")
    boards = payload.get("boards")
    pages = payload.get("pages")
    visits = payload.get("visits")
    if not isinstance(boards, list) or not 1 <= len(boards) <= MAX_BOARDS:
        raise ValidationError("Provide between 1 and 20 whiteboard sheets.")
    if not isinstance(pages, list) or len(pages) > MAX_PAGES:
        raise ValidationError("Too many annotated document pages.")
    if not isinstance(visits, list) or len(visits) > MAX_VISITS:
        raise ValidationError("Too many teaching stage visits.")
    sheet_ids = set()
    for board in boards:
        if not isinstance(board, dict):
            raise ValidationError("Invalid whiteboard sheet.")
        key = board.get("id")
        if (not isinstance(key, str) or len(key) > 80
                or not key.startswith("board-") or not key[6:].isdigit()
                or key in sheet_ids):
            raise ValidationError("Invalid or duplicate whiteboard key.")
        sheet_ids.add(key)
        if (not isinstance(board.get("name"), str)
                or not 1 <= len(board["name"]) <= 120 or not board["name"].strip()
                or "\x00" in board["name"]):
            raise ValidationError("Invalid whiteboard name.")
        if not isinstance(board.get("backgroundStyle", "grid"), str) or board.get("backgroundStyle", "grid") not in VALID_BACKGROUNDS:
            raise ValidationError("Invalid whiteboard background.")
        _validate_strokes(board.get("strokes"))
        validate_writing_views(board["strokes"], material=False)
    seen_pages = set()
    for page in pages:
        if not isinstance(page, dict):
            raise ValidationError("Invalid document page.")
        if type(page.get("page")) is not int or not 1 <= page["page"] <= 400:
            raise ValidationError("Invalid document page number.")
        identity = (str(page.get("resourceId")), page["page"])
        if identity in seen_pages:
            raise ValidationError("Duplicate document page.")
        seen_pages.add(identity)
        _validate_strokes(page.get("strokes"))
        validate_writing_views(page["strokes"], material=True)
    visit_keys = set()
    for index, visit in enumerate(visits):
        if not isinstance(visit, dict) or visit.get("kind") not in ("whiteboard", "resource"):
            raise ValidationError("Invalid teaching visit.")
        client_key = visit.get("client_key", f"board-visit:{index}")
        if (not isinstance(client_key, str) or not re.fullmatch(r"board-visit:[a-zA-Z0-9_-]{1,80}", client_key)
                or client_key in visit_keys):
            raise ValidationError("Invalid or duplicate teaching visit key.")
        visit_keys.add(client_key)
        if "viewportSnapshots" in visit:
            validate_viewport_snapshots(visit["viewportSnapshots"], material=visit["kind"] == "resource")
        if visit["kind"] == "whiteboard" and (not isinstance(visit.get("id"), str) or visit.get("id") not in sheet_ids):
            raise ValidationError("Visit refers to an unknown whiteboard.")
        if visit["kind"] == "resource" and (
            type(visit.get("page")) is not int or not 1 <= visit["page"] <= 400
        ):
            raise ValidationError("Visit refers to an invalid document page.")
        if "strokes_snapshot" in visit and visit["strokes_snapshot"] is not None:
            _validate_strokes(visit["strokes_snapshot"])
            validate_writing_views(visit["strokes_snapshot"], material=visit["kind"] == "resource")
        if ("background_style_snapshot" in visit
                and (not isinstance(visit["background_style_snapshot"], str)
                     or visit["background_style_snapshot"] not in VALID_BACKGROUNDS | {""})):
            raise ValidationError("Invalid teaching visit background.")
    # Preserve the previous ink-only budget; optional history has its own
    # strictly bounded allowance and must not crowd out ordinary ink.
    without_views = {**payload, "visits": [
        {key: value for key, value in visit.items() if key != "viewportSnapshots"}
        for visit in visits
    ]}
    if len(json.dumps(without_views, ensure_ascii=False, allow_nan=False).encode("utf-8")) > MAX_PAYLOAD_BYTES:
        raise ValidationError("Teaching checkpoint is too large. Reduce annotations before saving.")
    return boards, pages, visits


def _validate_strokes(value):
    if not isinstance(value, list) or len(value) > MAX_STROKES_PER_TARGET:
        raise ValidationError("Annotations must be a bounded list.")
    for stroke in value:
        if not isinstance(stroke, dict) or not isinstance(stroke.get("points"), list):
            raise ValidationError("Invalid annotation stroke.")
        if len(stroke["points"]) > 5000:
            raise ValidationError("Annotation stroke has too many points.")


@transaction.atomic
def read_board_memory(*, shift_id, board):
    shift, teacher = current_board_material_owner(shift_id=shift_id, board=board)
    state = ShiftTeachingState.objects.get(shift=shift)
    session = board_lesson(shift=shift, teacher=teacher, state=state)
    return serialize_board_lesson(shift, teacher, state, session)


def serialize_board_lesson(shift, teacher, state, session):
    sheet_rows = list(session.whiteboards.order_by("position"))
    # A file detached from the active teacher's class may remain referenced
    # by older teaching data; never restore its ink to a shared appliance.
    allowed_ids = set(board_owned_resources(shift, teacher).values_list("pk", flat=True))
    docs = list(session.annotation_documents.all())
    whiteboard_docs = {str(item.whiteboard_id): item.strokes for item in docs if item.whiteboard_id}
    page_docs = [
        {"resourceId": str(item.resource_id),
         "page": item.resource_position, "strokes": item.strokes}
        for item in docs if item.resource_id in allowed_ids
    ]
    boards = [{
        "id": row.client_key,
        "name": row.name,
        "backgroundStyle": row.background_style,
        "strokes": whiteboard_docs.get(str(row.pk), []),
    } for row in sheet_rows]
    visits = [{
        "kind": item.kind,
        "client_key": item.client_key,
        **({"viewportSnapshots": item.viewport_snapshots} if item.viewport_snapshots else {}),
        "id": (item.whiteboard.client_key if item.whiteboard_id else str(item.resource_id)),
        "page": item.resource_position,
        "strokes_snapshot": item.strokes_snapshot,
        "background_style_snapshot": item.background_style_snapshot,
    } for item in session.moments.select_related("whiteboard").order_by("sequence")
       if item.whiteboard_id or item.resource_id in allowed_ids]
    stage_mode = session.current_stage.get("mode", "whiteboard")
    stage_id = session.current_stage.get("id", "board-1")
    stage_page = session.current_stage.get("page", 1)
    if stage_mode == "resource" and str(stage_id) not in {
        str(pk) for pk in allowed_ids
    }:
        stage_mode, stage_id, stage_page = (
            "whiteboard", (boards[0]["id"] if boards else "board-1"), 1
        )
    return {
        # Bind hydration to the same turn already verified by board_lesson.
        "shift_id": str(shift.pk),
        "teacher_id": str(teacher.pk),
        "teaching_started_at": state.started_at,
        "session_id": str(session.pk),
        "revision": session.revision,
        "boards": boards or [{
            "id": "board-1", "name": "Whiteboard 1",
            "backgroundStyle": "grid", "strokes": [],
        }],
        "pages": page_docs,
        "visits": visits,
        "stage": {
            **({"follow_enabled": True} if session.current_stage.get("follow_enabled") is True else {}),
            "mode": stage_mode,
            "id": stage_id,
            "page": stage_page,
        },
    }


def _require_active_institution(institution_id, *, autosave):
    from operations.models import Institution

    if autosave and connection.vendor == "postgresql":
        # Autosaves only read institution authority. FOR SHARE permits other
        # readers but conflicts with UPDATE (including non-key changes) and
        # the exclusive locks taken by PIN changes. Hold until atomic exit.
        table = connection.ops.quote_name(Institution._meta.db_table)
        pk = connection.ops.quote_name(Institution._meta.pk.column)
        with connection.cursor() as cursor:
            cursor.execute(
                f"SELECT active FROM {table} WHERE {pk} = %s FOR SHARE",
                [institution_id],
            )
            row = cursor.fetchone()
        active = row and row[0]
    else:
        active = Institution.objects.select_for_update().get(pk=institution_id).active
    if not active:
        raise PermissionDenied("This institution is unavailable.")


def _lock_checkpoint_scope(*, shift_id, board, autosave=False):
    """Lock checkpoint authority in the same order for saves and recovery."""
    if (board.get("room_session") is None) == (board.get("lobby_session") is None):
        raise PermissionDenied("Exactly one valid board session is required.")
    # Match native starts and finalization, which also lock the classroom.
    from classrooms.models import Classroom
    candidate = get_object_or_404(ClassShift.objects.only("classroom_id"), pk=shift_id)
    classroom = Classroom.objects.select_for_update().get(pk=candidate.classroom_id)
    shift = get_object_or_404(ClassShift.objects.select_for_update(), pk=shift_id,
                              classroom_id=candidate.classroom_id)
    shift.classroom = classroom
    state = ShiftTeachingState.objects.select_for_update().filter(shift=shift).first()
    if state is None:
        raise PermissionDenied("No board teaching state exists for this shift.")
    # Match the PIN-claim lock ordering: shift -> state -> room -> institution.
    # A coordinator unpair/PIN rotation must not slip between authorization
    # and a Class Memory write.
    if board.get("room_session") is not None:
        from .models import RoomDevice
        RoomDevice.objects.select_for_update().get(
            pk=board["room_session"].room_id,
        )
        # The cookie was resolved before the transaction acquired the room
        # lock. Reload generation/revocation and related room state now.
        board["room_session"].refresh_from_db()
    elif board.get("lobby_session") is not None:
        from .models import ClassLobbySession
        ClassLobbySession.objects.select_for_update().get(pk=board["lobby_session"].pk)
        board["lobby_session"].refresh_from_db()
    if not shift.classroom.organization_id:
        raise PermissionDenied("This class has no institution.")
    _require_active_institution(classroom.organization_id, autosave=autosave)
    return shift, state



@transaction.atomic
def checkpoint_board_memory(*, shift_id, board, payload, expected_revision,
                            expected_session_id, allow_finalization=False):
    if not isinstance(expected_session_id, str) or len(expected_session_id) != 36:
        raise ValidationError("Expected teaching session ID must be a canonical UUID.")
    try:
        if str(UUID(expected_session_id)) != expected_session_id:
            raise ValueError
    except ValueError:
        raise ValidationError("Expected teaching session ID must be a canonical UUID.") from None
    if type(expected_revision) is not int or expected_revision < 0:
        raise ValidationError("Expected lesson revision must be a non-negative integer.")
    boards, pages, visits = validate_checkpoint(payload)
    attempt_id = payload.get("finish_attempt_id")
    if "finish_attempt_id" in payload and (not allow_finalization or not _valid_finish_attempt(attempt_id)):
        raise ValidationError("Invalid final save attempt identity.")
    checkpoint_identity = _checkpoint_identity(
        payload, expected_revision, "finish" if allow_finalization else "checkpoint",
    )
    shift, state = _lock_checkpoint_scope(
        shift_id=shift_id, board=board, autosave=not allow_finalization,
    )
    authorized, teacher = current_board_material_owner(
        shift_id=shift.pk, board=board,
        allow_finalization=allow_finalization,
    )
    session = board_lesson(shift=authorized, teacher=teacher, state=state, for_update=True)
    return save_locked_lesson(
        shift, teacher, session, payload, expected_revision, expected_session_id,
        boards, pages, visits, checkpoint_identity, allow_finalization, attempt_id,
    )


def save_locked_lesson(shift, teacher, session, payload, expected_revision, expected_session_id,
                       boards, pages, visits, checkpoint_identity, allow_finalization, attempt_id):
    """Caller holds the authorized lesson lock and has validated the snapshot."""
    # A paired board cookie and revision are not unique to a teaching turn.
    # Compare the request's immutable identity under the same locks, BEFORE
    # creating whiteboards, changing ink, recording moments or finalizing.
    if str(session.pk) != expected_session_id:
        raise BoardSessionConflict()
    if session.revision != expected_revision:
        if (not allow_finalization and session.revision == expected_revision + 1
                and session.current_stage.get("board_checkpoint") == checkpoint_identity):
            # Exact previous submission, same authorized turn, no mutation.
            return {"session_id": str(session.pk), "revision": session.revision, "saved": True}
        raise BoardRevisionConflict(session.revision)

    previous_ink = None

    def before_ink_change():
        nonlocal previous_ink
        if previous_ink is None:
            previous_ink = stored_ink_bytes(session)

    # The active TeachingSession row is already locked above. Existing
    # client keys are unique within this lesson; fetch only requested keys.
    # Keep the normal creation helper for new sheets (limits and positions).
    existing_boards = {
        row.client_key: row for row in session.whiteboards.filter(
            client_key__in=[sheet["id"] for sheet in boards],
        )
    }
    whiteboards = {}
    annotation_targets = []
    for sheet in boards:
        row = existing_boards.get(sheet["id"])
        if row is None:
            row, _ = create_whiteboard(
                session=session, name=sheet["name"], client_key=sheet["id"],
            )
        if row.name != sheet["name"] or row.background_style != sheet.get("backgroundStyle", "grid"):
            row.name = sheet["name"]
            row.background_style = sheet.get("backgroundStyle", "grid")
            row.save(update_fields=["name", "background_style"])
        whiteboards[sheet["id"]] = row
        annotation_targets.append({
            "target_key": f"whiteboard:{row.pk}",
            "target_kind": AnnotationDocument.TargetKind.WHITEBOARD,
            "strokes": sheet["strokes"],
            "whiteboard": row,
        })
    resource_pages = {}
    for entry in pages:
        item = _resource_or_denied(shift, teacher, entry["resourceId"])
        key = f"resource:{item.pk}:{entry['page']}"
        resource_pages[(str(item.pk), entry["page"])] = item
        annotation_targets.append({
            "target_key": key,
            "target_kind": AnnotationDocument.TargetKind.RESOURCE,
            "strokes": entry["strokes"],
            "resource": item,
            "resource_position": entry["page"],
        })
    # Only load documents for the submitted, resolved targets in the locked
    # lesson. The shared upsert still owns revision checks and moment updates.
    existing_documents = {
        document.target_key: document
        for document in session.annotation_documents.filter(
            target_key__in=[target["target_key"] for target in annotation_targets],
        ).only("session_id", "target_key", "strokes", "revision")
    }
    for target in annotation_targets:
        key = target["target_key"]
        old = existing_documents.get(key)
        if old is None or old.strokes != target["strokes"]:
            before_ink_change()
            # Refresh the map on success: two differently spelled UUIDs can
            # resolve to the same resource/page key within one checkpoint.
            existing_documents[key] = upsert_annotation_document(
                session=session,
                expected_revision=old.revision if old else 0,
                **target,
            )
    # Annotation upserts can change the latest visit's ink. Load existing
    # moments only AFTER those writes so departure comparisons use fresh data.
    visit_keys = [
        visit.get("client_key", f"board-visit:{index}")
        for index, visit in enumerate(visits)
    ]
    existing_moments = {
        moment.client_key: moment for moment in session.moments.filter(
            client_key__in=visit_keys,
        )
    }
    viewport_updates = []
    for visit, client_key in zip(visits, visit_keys):
        moment = existing_moments.get(client_key)
        if visit["kind"] == "whiteboard":
            row = whiteboards[visit["id"]]
            if moment is None:
                before_ink_change()
                moment, _ = append_moment(
                    session=session, kind=TeachingMoment.Kind.WHITEBOARD,
                    whiteboard=row, client_key=client_key,
                )
        else:
            item = resource_pages.get((str(visit["id"]), visit["page"]))
            if item is None:
                item = _resource_or_denied(shift, teacher, visit["id"])
            if moment is None:
                before_ink_change()
                moment, _ = append_moment(
                    session=session, kind=TeachingMoment.Kind.RESOURCE,
                    resource=item, resource_position=visit["page"],
                    client_key=client_key,
                )
        # A restored, filtered visit list may have gaps. Never use a list
        # index to update a different material or board.
        if (moment.kind != visit["kind"] or
                (visit["kind"] == "resource" and (moment.resource_id != item.pk or
                  moment.resource_position != visit["page"])) or
                (visit["kind"] == "whiteboard" and moment.whiteboard_id != row.pk)):
            raise ValidationError("Teaching visit identity changed. Reload the board before saving.")
        if visit.get("viewportSnapshots"):
            viewport_updates.append({"client_key": client_key, "resource_id": str(moment.resource_id),
                                     "page": moment.resource_position, "snapshots": visit["viewportSnapshots"]})
        if visit.get("strokes_snapshot") is not None:
            # A visit may be checkpointed while the teacher is still on that
            # stage. On the NEXT checkpoint, after navigating away, the
            # client adds its explicit departure ink to the SAME client_key.
            # Update that exact visit on replay; never mutate other visits
            # to the same document or use its later final strokes.
            changes = []
            if moment.strokes_snapshot != visit["strokes_snapshot"]:
                before_ink_change()
                moment.strokes_snapshot = visit["strokes_snapshot"]
                changes.append("strokes_snapshot")
            if visit["kind"] == "whiteboard":
                background = (
                    visit.get("background_style_snapshot")
                    or whiteboards[visit["id"]].background_style
                )
                if moment.background_style_snapshot != background:
                    moment.background_style_snapshot = background
                    changes.append("background_style_snapshot")
            if changes:
                moment.save(update_fields=changes)
    if previous_ink is not None:
        enforce_ink_budget(session, previous_ink)
    apply_viewport_updates(session, viewport_updates)
    stage = payload.get("stage", {})
    if not isinstance(stage, dict) or stage.get("mode") not in ("whiteboard", "resource"):
        raise ValidationError("Invalid current teaching stage.")
    if stage["mode"] == "whiteboard" and (not isinstance(stage.get("id"), str) or stage.get("id") not in whiteboards):
        raise ValidationError("Current whiteboard is missing.")
    selected_resource = None
    if stage["mode"] == "resource":
        if (type(stage.get("page")) is not int or
                not 1 <= stage["page"] <= 400):
            raise ValidationError("Invalid current document position.")
        selected_resource = _resource_or_denied(shift, teacher, stage.get("id"))
    target_key = (f"resource:{selected_resource.pk}:{stage['page']}" if selected_resource
                  else f"whiteboard:{whiteboards[stage['id']].pk}")
    session.current_stage = {
        "follow_enabled": stage.get("follow_enabled") is True,
        "board_turn": session.current_stage["board_turn"],
        "board_checkpoint": checkpoint_identity,
        "annotations": (existing_documents[target_key].strokes
                        if stage.get("follow_enabled") is True and target_key in existing_documents else []),
        "mode": stage["mode"],
        "id": stage.get("id"),
        "page": stage.get("page", 1),
        # Match the established TeachingSession stage contract so student
        # Follow Class can reuse its current resource/whiteboard projection.
        **({
            "resource_id": str(selected_resource.pk),
            "resource": {
                "id": str(selected_resource.pk),
                "name": selected_resource.name,
                "kind": selected_resource.kind,
            },
        } if selected_resource else {
            "board": {
                "id": str(whiteboards[stage["id"]].pk),
                "name": whiteboards[stage["id"]].name,
            },
        }),
    }
    if allow_finalization:
        if attempt_id is not None:
            session.current_stage["board_finish_attempt_id"] = attempt_id
    if allow_finalization and isinstance(shift, ClassShift):
        # Bind a finish receipt to the PIN generation that actually authorized
        # this write, not a later claim by the same teacher in another period.
        session.current_stage["board_finish_pin_generation"] = TeacherDailyPin.objects.get(
            institution_id=shift.classroom.organization_id, teacher=teacher,
            local_date=shift.local_date, revoked_at__isnull=True,
        ).generation
    session.revision += 1
    session.save(update_fields=["current_stage", "revision"])
    return {"session_id": str(session.pk), "revision": session.revision,
            "saved": True}


def _confirmed_finished_board_receipt(*, shift_id, board, expected_revision, expected_session_id,
                                     payload=None, attempt_id=None):
    """Minimal idempotent confirmation of the exact previous final submission.

    No snapshot or resource data is returned, and no next turn is modified.
    A different cookie, revoked PIN, different session/payload or subsequent
    teacher claim cannot use this recovery path.
    """
    from django.utils import timezone
    # A failed nested checkpoint transaction releases locks acquired in its
    # savepoint. Reacquire them in the established order before confirming.
    shift, state = _lock_checkpoint_scope(shift_id=shift_id, board=board)
    now = timezone.now()
    if (not classroom_accepts_changes(shift.classroom)
            or state.current_teacher_id is not None or state.started_at is not None):
        raise PermissionDenied("The original board finish could not be verified.")
    _require_board_binding(state, now=now, **board)
    lesson = TeachingSession.objects.select_for_update().filter(
        pk=expected_session_id, classroom=shift.classroom,
        status=TeachingSession.Status.ENDED, ended_at__gte=now - timedelta(days=1),
    ).first()
    if lesson is None or not shift_teacher(lesson.started_by, shift):
        raise PermissionDenied("The original board finish could not be verified.")
    turn = lesson.current_stage.get("board_turn") or {}
    checkpoint = lesson.current_stage.get("board_checkpoint") or {}
    recorded_attempt = lesson.current_stage.get("board_finish_attempt_id")
    if (checkpoint.get("kind") != "finish" or checkpoint.get("base_revision") != expected_revision
            or (attempt_id is not None and recorded_attempt != attempt_id)):
        raise PermissionDenied("The original board finish could not be verified.")
    if (turn.get("shift_id") != str(shift.pk)
            or turn.get("teacher_id") != str(lesson.started_by_id)
            or turn.get("room_session_id") != (str(state.room_session_id) if state.room_session_id else None)
            or turn.get("lobby_session_id") != (str(state.lobby_session_id) if state.lobby_session_id else None)
            or lesson.revision != expected_revision + 1
            or (payload is not None and lesson.current_stage.get("board_checkpoint") != _checkpoint_identity(payload, expected_revision, "finish"))):
        raise PermissionDenied("The original board finish could not be verified.")
    daily = TeacherDailyPin.objects.filter(
        institution_id=shift.classroom.organization_id, teacher=lesson.started_by,
        local_date=shift.local_date, revoked_at__isnull=True,
    ).first()
    if (daily is None or lesson.current_stage.get("board_finish_pin_generation") != daily.generation
            or not ShiftTeacherPinUse.objects.filter(
        shift=shift, classroom=shift.classroom, teacher=lesson.started_by,
        local_date=shift.local_date, pin_generation=daily.generation,
        **({"room_id": board["room_session"].room_id}
           if board.get("room_session") is not None else {"room__isnull": True}),
    ).exists()):
        raise PermissionDenied("The original board finish could not be verified.")
    memory_id = ClassMemory.objects.filter(session=lesson, classroom=shift.classroom,
                                           committed_by=lesson.started_by).values_list("pk", flat=True).first()
    if memory_id is None:
        raise PermissionDenied("The original board finish could not be verified.")
    return {"ended": True, "saved": True, "memory_id": str(memory_id),
            "session_id": str(lesson.pk),
            **({"finish_attempt_id": recorded_attempt} if _valid_finish_attempt(recorded_attempt) else {})}


@transaction.atomic
def confirm_board_finish(*, shift_id, board, session_id, base_revision, attempt_id):
    """Receipt-only lookup after restart, with no ink and no teaching write."""
    if (not isinstance(session_id, str) or type(base_revision) is not int
            or not 0 <= base_revision < 9007199254740991 or not _valid_finish_attempt(attempt_id)):
        raise ValidationError("Invalid final save receipt identity.")
    try:
        if str(UUID(session_id)) != session_id:
            raise ValueError
    except (ValueError, TypeError):
        raise ValidationError("Invalid final save receipt identity.") from None
    return _confirmed_finished_board_receipt(
        shift_id=shift_id, board=board, expected_session_id=session_id,
        expected_revision=base_revision, attempt_id=attempt_id,
    )


@transaction.atomic
def finish_board_memory(*, shift_id, board, payload, expected_revision, expected_session_id):
    # Saving and Class Memory finalization are one transaction. A failed
    # commit leaves the PIN teaching turn active, with ink still on the board.
    try:
        saved = checkpoint_board_memory(
            shift_id=shift_id, board=board,
            payload=payload, expected_revision=expected_revision,
            expected_session_id=expected_session_id, allow_finalization=True,
        )
    except PermissionDenied:
        # The previous request may have committed and cleared the teacher.
        # Only an exact, already-ended receipt is permitted on this path.
        return _confirmed_finished_board_receipt(
            shift_id=shift_id, board=board, payload=payload,
            expected_revision=expected_revision, expected_session_id=expected_session_id,
        )
    shift = ClassShift.objects.select_for_update().get(pk=shift_id)
    _, teacher = current_board_material_owner(
        shift_id=shift_id, board=board, allow_finalization=True,
    )
    state = ShiftTeachingState.objects.select_for_update().get(shift=shift)
    session = board_lesson(shift=shift, teacher=teacher, state=state, for_update=True)
    if str(session.pk) != expected_session_id:
        # Roll back the checkpoint if the finalization target ever differs.
        raise BoardSessionConflict()
    period = TeachingPeriod.objects.filter(
        shift=shift, teaching_session=session,
    ).first()
    memory = end_teaching_session(
        session=session, user=teacher,
        title=f"{shift.classroom.name} · {period.subject if period else shift.label}",
    )
    if period is not None:
        period.status = TeachingPeriod.Status.COMPLETED
        period.revision += 1
        period.save(update_fields=["status", "revision"])
    result = end_shift_teacher(shift=shift, **board)
    return {"ended": result["ended"], "saved": True,
            "memory_id": str(memory.pk),
            "session_id": saved["session_id"],
            **({"finish_attempt_id": payload["finish_attempt_id"]} if "finish_attempt_id" in payload else {})}
