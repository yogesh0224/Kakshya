"""Persist restricted smartboard handwriting through the existing teaching engine.

No new schema, personal Django login, or second Class Memory store.
Every mutation revalidates the paired room/class board, active shift,
PIN generation, assigned teacher and immutable turn binding.

The browser sends FULL, bounded snapshots. A session revision prevents
out-of-order or stale autosave from overwriting an acknowledged checkpoint.
"""
import json
import re
from django.conf import settings
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils.crypto import salted_hmac

from teaching.writing_view import validate_writing_views
from teaching.viewport_history import apply_viewport_updates, validate_viewport_snapshots, MAX_VIEWPORT_BYTES
from teaching.models import (
    AnnotationDocument, TeachingMoment, TeachingSession, WhiteboardSheet,
)
from teaching.services import (
    append_moment, create_whiteboard, end_teaching_session,
    upsert_annotation_document,
)
from .board_materials import (
    _resource_or_denied, board_owned_resources, current_board_material_owner,
)
from .checkpoint_base import issue_base_token, recover_verified_base
from .checkpoint_delta import reconstruct_checkpoint
from .models import ClassShift, ShiftTeachingState, TeachingPeriod
from .teaching_services import end_shift_teacher

MAX_PAYLOAD_BYTES = 1_500_000
MAX_BOARDS = 20
MAX_PAGES = 160
MAX_STROKES_PER_TARGET = 1600
MAX_VISITS = 400
VALID_BACKGROUNDS = {option[0] for option in WhiteboardSheet.BACKGROUND_STYLES}


class BoardRevisionConflict(Exception):
    def __init__(self, revision):
        self.revision = revision


class BoardCheckpointBaseMismatch(Exception):
    """The exact base could not be verified; no checkpoint was written."""


def _delta_enabled():
    return getattr(settings, "KAKSHYA_BOARD_CHECKPOINT_DELTA_ENABLED", False)


def _proof_scope(session):
    # Domain-separated signing key derived from Django's existing secret.
    return {
        "secret": salted_hmac(
            "kakshya.board-checkpoint.base.v1", "", algorithm="sha256",
        ).digest(),
        "session_id": str(session.pk),
        "revision": session.revision,
        "turn": session.current_stage["board_turn"],
    }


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


def validate_checkpoint(payload):
    if not isinstance(payload, dict):
        raise ValidationError("Teaching checkpoint must be an object.")
    try:
        byte_count = len(json.dumps(payload, ensure_ascii=False, allow_nan=False).encode("utf-8"))
    except (TypeError, ValueError, OverflowError):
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
                or not 1 <= len(board["name"].strip()) <= 120):
            raise ValidationError("Invalid whiteboard name.")
        if board.get("backgroundStyle", "grid") not in VALID_BACKGROUNDS:
            raise ValidationError("Invalid whiteboard background.")
        _validate_strokes(board.get("strokes"))
        validate_writing_views(board["strokes"], material=False)
    seen_pages = set()
    for page in pages:
        if not isinstance(page, dict):
            raise ValidationError("Invalid document page.")
        identity = (str(page.get("resourceId")), page.get("page"))
        if identity in seen_pages:
            raise ValidationError("Duplicate document page.")
        seen_pages.add(identity)
        if type(page.get("page")) is not int or not 1 <= page["page"] <= 400:
            raise ValidationError("Invalid document page number.")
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
        if visit["kind"] == "whiteboard" and visit.get("id") not in sheet_ids:
            raise ValidationError("Visit refers to an unknown whiteboard.")
        if visit["kind"] == "resource" and (
            type(visit.get("page")) is not int or not 1 <= visit["page"] <= 400
        ):
            raise ValidationError("Visit refers to an invalid document page.")
        if "strokes_snapshot" in visit and visit["strokes_snapshot"] is not None:
            _validate_strokes(visit["strokes_snapshot"])
            validate_writing_views(visit["strokes_snapshot"], material=visit["kind"] == "resource")
        if ("background_style_snapshot" in visit
                and visit["background_style_snapshot"] not in VALID_BACKGROUNDS
                and visit["background_style_snapshot"] != ""):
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
    return {
        "session_id": str(session.pk),
        "revision": session.revision,
        **_board_snapshot_projection(shift, teacher, session),
    }


def _board_snapshot_projection(shift, teacher, session):
    """Existing restore projection; caller owns authorization and locking.

    Delta callers must hold the active lesson lock. This helper is not
    itself an authorization boundary.
    """
    sheet_rows = list(session.whiteboards.order_by("position"))
    # A file detached from the active teacher's class may remain referenced
    # by older teaching data; never restore its ink to a shared appliance.
    allowed_ids = set(board_owned_resources(shift, teacher).values_list("pk", flat=True))
    docs = list(session.annotation_documents.order_by("target_key", "pk"))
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
        "boards": boards or [{
            "id": "board-1", "name": "Whiteboard 1",
            "backgroundStyle": "grid", "strokes": [],
        }],
        "pages": page_docs,
        "visits": visits,
        "stage": {
            "mode": stage_mode,
            "id": stage_id,
            "page": stage_page,
        },
    }


@transaction.atomic
def checkpoint_board_memory(*, shift_id, board, payload, expected_revision,
                            allow_finalization=False, delta=None, request_base=False):
    if type(expected_revision) is not int or expected_revision < 0:
        raise ValidationError("Expected lesson revision must be a non-negative integer.")
    if delta is not None:
        if not _delta_enabled() or allow_finalization or payload is not None:
            raise ValidationError("Incremental board checkpoints are not enabled for this request.")
        try:
            size = len(json.dumps(delta, ensure_ascii=False, allow_nan=False).encode("utf-8"))
        except (TypeError, ValueError, OverflowError, RecursionError, UnicodeError):
            raise ValidationError("Invalid incremental checkpoint.") from None
        if not isinstance(delta, dict) or size > MAX_PAYLOAD_BYTES + MAX_VIEWPORT_BYTES:
            raise ValidationError("Invalid or oversized incremental checkpoint.")
    else:
        boards, pages, visits = validate_checkpoint(payload)
    # Match native starts and finalization, which also lock the classroom.
    from classrooms.models import Classroom
    candidate = get_object_or_404(ClassShift.objects.only("classroom_id"), pk=shift_id)
    Classroom.objects.select_for_update().get(pk=candidate.classroom_id)
    shift = get_object_or_404(ClassShift.objects.select_for_update(), pk=shift_id,
                              classroom_id=candidate.classroom_id)
    state = ShiftTeachingState.objects.select_for_update().get(shift=shift)
    # Match the PIN-claim lock ordering: shift -> state -> room -> institution.
    # A coordinator unpair/PIN rotation must not slip between authorization
    # and a Class Memory write.
    from operations.models import Institution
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
    Institution.objects.select_for_update().get(
        pk=shift.classroom.organization_id,
    )
    authorized, teacher = current_board_material_owner(
        shift_id=shift.pk, board=board,
        allow_finalization=allow_finalization,
    )
    session = board_lesson(shift=authorized, teacher=teacher, state=state, for_update=True)
    if session.revision != expected_revision:
        raise BoardRevisionConflict(session.revision)

    if delta is not None:
        # Current permission-filtered projection under the existing lock.
        scope = _proof_scope(session)
        token = delta.get("base_token")
        try:
            base = recover_verified_base(
                _board_snapshot_projection(authorized, teacher, session), token, **scope,
            )
            payload = reconstruct_checkpoint(
                base, delta, session_id=scope["session_id"],
                revision=scope["revision"], base_token=token,
            )
        except ValueError:
            raise BoardCheckpointBaseMismatch() from None
        # All native validation and authorization apply to unchanged targets too.
        boards, pages, visits = validate_checkpoint(payload)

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
        ).only("target_key", "strokes", "revision")
    }
    for target in annotation_targets:
        key = target["target_key"]
        old = existing_documents.get(key)
        if old is None or old.strokes != target["strokes"]:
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
                moment, _ = append_moment(
                    session=session, kind=TeachingMoment.Kind.WHITEBOARD,
                    whiteboard=row, client_key=client_key,
                )
        else:
            item = resource_pages.get((str(visit["id"]), visit["page"]))
            if item is None:
                item = _resource_or_denied(shift, teacher, visit["id"])
            if moment is None:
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
    apply_viewport_updates(session, viewport_updates)
    stage = payload.get("stage", {})
    if not isinstance(stage, dict) or stage.get("mode") not in ("whiteboard", "resource"):
        raise ValidationError("Invalid current teaching stage.")
    if stage["mode"] == "whiteboard" and stage.get("id") not in whiteboards:
        raise ValidationError("Current whiteboard is missing.")
    selected_resource = None
    if stage["mode"] == "resource":
        if (type(stage.get("page")) is not int or
                not 1 <= stage["page"] <= 400):
            raise ValidationError("Invalid current document position.")
        selected_resource = _resource_or_denied(shift, teacher, stage.get("id"))
    session.current_stage = {
        "board_turn": session.current_stage["board_turn"],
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
    session.revision += 1
    session.save(update_fields=["current_stage", "revision"])
    result = {"session_id": str(session.pk), "revision": session.revision,
              "saved": True}
    if _delta_enabled() and not allow_finalization and (request_base is True or delta is not None):
        # Offer proof only if the exact submitted shape is recoverable from
        # persisted rows after the successful write. Legacy clients pay no
        # extra projection/hash cost.
        token = issue_base_token(
            _board_snapshot_projection(authorized, teacher, session),
            payload, **_proof_scope(session),
        )
        if token is not None:
            result["base_token"] = token
    return result


@transaction.atomic
def finish_board_memory(*, shift_id, board, payload, expected_revision):
    # Saving and Class Memory finalization are one transaction. A failed
    # commit leaves the PIN teaching turn active, with ink still on the board.
    saved = checkpoint_board_memory(
        shift_id=shift_id, board=board,
        payload=payload, expected_revision=expected_revision,
        allow_finalization=True,
    )
    shift = ClassShift.objects.select_for_update().get(pk=shift_id)
    _, teacher = current_board_material_owner(
        shift_id=shift_id, board=board, allow_finalization=True,
    )
    state = ShiftTeachingState.objects.select_for_update().get(shift=shift)
    session = board_lesson(shift=shift, teacher=teacher, state=state, for_update=True)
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
            "session_id": saved["session_id"]}
