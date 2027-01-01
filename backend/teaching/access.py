"""Student-safe projections of in-person teaching state and Class Memory.

Teacher history is authoritative. A class membership is not permission to
retrieve private resources or unpublished teaching history.
"""
from uuid import UUID

from classrooms.access import valid_resource_asset_provenance_q
from classrooms.models import Resource
from .models import TeachingSession, WhiteboardSheet
from .teacher_memory_projection import teacher_resource_ids, project_teacher_snapshot


def _presented_resource_id(session):
    stage = session.current_stage if isinstance(session.current_stage, dict) else {}
    if session.status != TeachingSession.Status.ACTIVE or stage.get("mode") != "resource":
        return ""
    resource = stage.get("resource")
    if isinstance(resource, dict):
        return str(resource.get("id") or "")
    return str(stage.get("resource_id") or "")


def _visible_resources(session, ids, *, live=False, fields=()):
    """Use the same row for the permission check and the student projection."""
    requested = {str(item) for item in ids if item}
    if not requested:
        return
    presented = _presented_resource_id(session) if live else ""
    for resource in Resource.objects.filter(
        classroom_id=session.classroom_id, id__in=requested,
    ).filter(valid_resource_asset_provenance_q()).only("id", "visibility", *fields):
        if resource.visibility == Resource.Visibility.CLASS_VISIBLE or (
            live and resource.visibility == Resource.Visibility.PRESENT_ONLY
            and str(resource.id) == presented
        ):
            yield resource


def visible_resource_ids(session, ids, *, live=False):
    return {str(item.id) for item in _visible_resources(session, ids, live=live)}


def student_stage(session):
    stage = session.current_stage if isinstance(session.current_stage, dict) else {}
    mode = stage.get("mode")
    if mode == "resource":
        resource_id = _presented_resource_id(session)
        resources = _visible_resources(session, [resource_id], live=True, fields=("name", "kind"))
        resource = next(resources, None)
        if resource is None or str(resource.id) != resource_id:
            return {"mode": "hidden"}
        result = {
            "mode": "resource",
            "resource": {"id": str(resource.id), "name": resource.name, "kind": resource.kind},
            "resource_id": str(resource.id),
        }
        for key in ("page", "position", "teaching_mode"):
            if key in stage and isinstance(stage[key], (int, str)):
                result[key] = stage[key]
        if isinstance(stage.get("annotations"), list):
            result["annotations"] = stage["annotations"]
        if isinstance(stage.get("viewport"), dict):
            result["viewport"] = {
                key: stage["viewport"][key]
                for key in ("zoom", "panX", "panY")
                if isinstance(stage["viewport"].get(key), (int, float))
            }
        return result

    if mode == "whiteboard":
        board = stage.get("board")
        board_id = board.get("id") if isinstance(board, dict) else None
        try:
            board_id = UUID(str(board_id))
        except (ValueError, TypeError, AttributeError):
            return {"mode": "hidden"}
        sheet = WhiteboardSheet.objects.filter(id=board_id, session=session).first()
        if not sheet:
            return {"mode": "hidden"}
        result = {
            "mode": "whiteboard",
            "board": {"id": str(sheet.id), "name": sheet.name, "backgroundStyle": sheet.background_style},
        }
        if isinstance(stage.get("annotations"), list):
            result["annotations"] = stage["annotations"]
        return result
    return {"mode": "hidden"} if stage else {}


def student_moments(session, moments):
    items = list(moments)
    visible = visible_resource_ids(
        session, [item.resource_id for item in items if item.resource_id], live=True
    )
    return [
        item for item in items
        if (item.kind == "whiteboard" and item.whiteboard_id) or
        (item.kind == "resource" and str(item.resource_id) in visible)
    ]


def student_annotations(session, documents):
    items = list(documents)
    visible = visible_resource_ids(
        session, [item.resource_id for item in items if item.resource_id], live=True
    )
    return [
        item for item in items
        if (item.target_kind == "whiteboard" and item.whiteboard_id) or
        (item.target_kind == "resource" and str(item.resource_id) in visible)
    ]


def _visible_saved_trace(source, visible):
    """Shared moment visibility predicate for detail and metadata readers."""
    raw_trace = source.get("trace", [])
    for item in (raw_trace if isinstance(raw_trace, list) else []):
        if isinstance(item, dict) and (
            (item.get("kind") == "resource" and isinstance(item.get("resource"), dict)
             and str(item["resource"].get("id")) in visible)
            or (item.get("kind") == "whiteboard" and isinstance(item.get("whiteboard"), dict)
                and item["whiteboard"].get("id"))
        ):
            yield item


def student_memory_index_fields(memory, visible):
    """Metadata only, using the exact same visibility rule as saved replay.

    Never inspect annotation or whiteboard payloads to build an index row.
    The caller must obtain currently authorized resource IDs for the class.
    """
    source = memory.snapshot if isinstance(memory.snapshot, dict) else {}
    count = sum(1 for _ in _visible_saved_trace(source, visible))
    if not count:
        return None
    return {
        "id": str(memory.pk),
        "classroom_id": str(memory.classroom_id),
        "title": memory.title,
        "created_at": memory.created_at,
        "started_at": source.get("started_at") if isinstance(source.get("started_at"), str) else "",
        "ended_at": source.get("ended_at") if isinstance(source.get("ended_at"), str) else "",
        "moment_count": count,
    }


def _project_saved_memory(memory, visible):
    """Return only saved teaching moments and their authorized ink and boards."""
    source = memory.snapshot if isinstance(memory.snapshot, dict) else {}
    trace = list(_visible_saved_trace(source, visible))
    visible_boards = {
        str(item["whiteboard"]["id"]) for item in trace if item.get("kind") == "whiteboard"
    }
    raw_annotations = source.get("annotations", [])
    annotations = [
        item for item in (raw_annotations if isinstance(raw_annotations, list) else [])
        if isinstance(item, dict) and (
            (item.get("target_kind") == "resource" and str(item.get("resource_id")) in visible)
            or (item.get("target_kind") == "whiteboard"
                and str(item.get("whiteboard_id")) in visible_boards)
        )
    ]
    raw_boards = source.get("whiteboards", [])
    boards = [
        item for item in (raw_boards if isinstance(raw_boards, list) else [])
        if isinstance(item, dict) and str(item.get("id")) in visible_boards
    ]
    safe = {
        key: source[key]
        for key in ("schema_version", "session_id", "classroom_id",
                    "teaching_mode", "started_at", "ended_at")
        if key in source
    }
    safe.update({"trace": trace, "annotations": annotations, "whiteboards": boards})
    return safe


def _saved_resource_ids(memory):
    source = memory.snapshot if isinstance(memory.snapshot, dict) else {}
    raw_trace = source.get("trace", [])
    return {
        str(item["resource"]["id"])
        for item in (raw_trace if isinstance(raw_trace, list) else [])
        if isinstance(item, dict) and item.get("kind") == "resource"
        and isinstance(item.get("resource"), dict) and item["resource"].get("id")
    }


def batched_saved_memory_resource_ids(memories, membership):
    """Authorize a Class Memory list in one resource query, never per record.

    Snapshot references are historical and not evidence of permission.
    Current teacher ownership (including shared asset ownership) and
    student class-visible status must be checked at read time.
    """
    ids = set()
    for memory in memories:
        ids.update(teacher_resource_ids(memory.snapshot) if membership.role == "teacher"
                   else _saved_resource_ids(memory))
    if not ids:
        return set()

    # Corrupt legacy IDs must be redacted, not crash an entire class history.
    from uuid import UUID
    valid = set()
    for value in ids:
        try:
            valid.add(str(UUID(value)))
        except (TypeError, ValueError, AttributeError):
            continue
    if not valid:
        return set()

    resources = Resource.objects.filter(
        classroom_id=membership.classroom_id, id__in=valid,
    )
    if membership.role == "teacher":
        return {
            str(resource_id) for resource_id in resources.filter(
                uploaded_by_id=membership.user_id,
            ).filter(valid_resource_asset_provenance_q()).values_list("id", flat=True)
        }
    return {
        str(resource_id) for resource_id in resources.filter(
            visibility=Resource.Visibility.CLASS_VISIBLE,
        ).filter(valid_resource_asset_provenance_q()).values_list("id", flat=True)
    }


def projected_memory_snapshot_for_member(memory, membership, allowed_ids):
    """Use the same resource-redaction logic as the individual-memory route."""
    if membership.role == "teacher":
        if memory.classroom_id != membership.classroom_id:
            return project_teacher_snapshot({}, set())
        return project_teacher_snapshot(memory.snapshot, allowed_ids)
    return _project_saved_memory(memory, allowed_ids)


def teacher_memory_snapshot(memory, teacher):
    """Keep older snapshots from exposing a co-teacher's material by reference.

    Legacy lessons might contain a resource belonging to a different teacher,
    before per-teacher ownership was enforced at teaching-write boundaries.
    Do not delete those historical records; redact them when the teacher reads.
    """
    resource_ids = teacher_resource_ids(memory.snapshot)
    allowed = {
        str(resource_id)
        for resource_id in Resource.objects.filter(
            classroom_id=memory.classroom_id,
            id__in=resource_ids,
            uploaded_by=teacher,
        ).filter(valid_resource_asset_provenance_q()).values_list("id", flat=True)
    } if resource_ids else set()
    return project_teacher_snapshot(memory.snapshot, allowed)


def student_memory_snapshot(memory):
    """Redact against current student sharing visibility, including past lessons."""
    visible = visible_resource_ids(memory.session, _saved_resource_ids(memory))
    return _project_saved_memory(memory, visible)


# Bound the IN-list size for unusually large institution histories. No
# truncation: every valid referenced ID is checked, in successive batches.
INSTITUTION_RESOURCE_BATCH_SIZE = 1000


def institution_memory_resource_ids(memories):
    """Current provenance, keyed by exact class, for staff-authorized memories.

    The caller must enforce active institution staff access and scope the
    supplied memories to that institution. IDs in historical JSON are never
    grants; a resource from another class must not authorize a trace here.
    """
    from uuid import UUID

    requested = {}
    for memory in memories:
        valid = requested.setdefault(memory.classroom_id, set())
        for value in _saved_resource_ids(memory):
            try:
                valid.add(str(UUID(value)))
            except (TypeError, ValueError, AttributeError):
                continue
    all_ids = sorted(set().union(*requested.values())) if requested else []
    allowed = {classroom_id: set() for classroom_id in requested}
    for start in range(0, len(all_ids), INSTITUTION_RESOURCE_BATCH_SIZE):
        rows = Resource.objects.filter(
            classroom_id__in=requested.keys(),
            id__in=all_ids[start:start + INSTITUTION_RESOURCE_BATCH_SIZE],
        ).filter(valid_resource_asset_provenance_q()).values_list("classroom_id", "id")
        for classroom_id, resource_id in rows:
            identifier = str(resource_id)
            if identifier in requested.get(classroom_id, ()):
                allowed[classroom_id].add(identifier)
    return allowed


def institution_memory_trace(memory, allowed_ids=None):
    """Exact visible trace without projecting unused annotation/board payloads."""
    if allowed_ids is None:
        allowed_ids = institution_memory_resource_ids([memory]).get(memory.classroom_id, set())
    source = memory.snapshot if isinstance(memory.snapshot, dict) else {}
    return list(_visible_saved_trace(source, allowed_ids))


def institution_memory_snapshot(memory):
    """Review the actual moments saved in an institution-owned classroom.

    A file explicitly presented in a committed teaching moment is part of the
    institution's saved lesson regardless of its student/library visibility.
    This NEVER grants access to an unpresented private resource or a teacher's
    personal classroom. Ordinary student memory permissions remain unchanged.
    """
    authorized = institution_memory_resource_ids([memory]).get(memory.classroom_id, set())
    return _project_saved_memory(memory, authorized)
