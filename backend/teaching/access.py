"""Student-safe projections of in-person teaching state and Class Memory.

Teacher history is authoritative. A class membership is not permission to
retrieve private resources or unpublished teaching history.
"""
from classrooms.models import Resource
from .models import TeachingSession, WhiteboardSheet


def _presented_resource_id(session):
    stage = session.current_stage if isinstance(session.current_stage, dict) else {}
    if session.status != TeachingSession.Status.ACTIVE or stage.get("mode") != "resource":
        return ""
    resource = stage.get("resource")
    if isinstance(resource, dict):
        return str(resource.get("id") or "")
    return str(stage.get("resource_id") or "")


def visible_resource_ids(session, ids, *, live=False):
    requested = {str(item) for item in ids if item}
    if not requested:
        return set()
    presented = _presented_resource_id(session) if live else ""
    visible = set()
    for resource in Resource.objects.filter(classroom=session.classroom, id__in=requested):
        if resource.visibility == Resource.Visibility.CLASS_VISIBLE or (
            live and resource.visibility == Resource.Visibility.PRESENT_ONLY
            and str(resource.id) == presented
        ):
            visible.add(str(resource.id))
    return visible


def student_stage(session):
    stage = session.current_stage if isinstance(session.current_stage, dict) else {}
    mode = stage.get("mode")
    if mode == "resource":
        resource_id = _presented_resource_id(session)
        if resource_id not in visible_resource_ids(session, [resource_id], live=True):
            return {"mode": "hidden"}
        resource = Resource.objects.get(id=resource_id, classroom=session.classroom)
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
        sheet = WhiteboardSheet.objects.filter(id=board_id, session=session).first() if board_id else None
        if not sheet:
            return {"mode": "hidden"}
        result = {"mode": "whiteboard", "board": {"id": str(sheet.id), "name": sheet.name}}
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


def _project_saved_memory(memory, visible):
    """Return only saved teaching moments and their authorized ink and boards."""
    source = memory.snapshot if isinstance(memory.snapshot, dict) else {}
    raw_trace = source.get("trace", [])
    raw_trace = raw_trace if isinstance(raw_trace, list) else []
    trace = [
        item for item in raw_trace
        if isinstance(item, dict) and (
            (item.get("kind") == "resource" and isinstance(item.get("resource"), dict)
             and str(item["resource"].get("id")) in visible)
            or (item.get("kind") == "whiteboard" and isinstance(item.get("whiteboard"), dict)
                and item["whiteboard"].get("id"))
        )
    ]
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


def student_memory_snapshot(memory):
    """Redact against current student sharing visibility, including past lessons."""
    visible = visible_resource_ids(memory.session, _saved_resource_ids(memory))
    return _project_saved_memory(memory, visible)


def institution_memory_snapshot(memory):
    """Replay what was actually presented in an institution-owned lesson.

    Present-only material was shown during class and belongs in an institutional
    audit even if it was not added to the student downloads library. Keep
    teacher-private materials (and unreferenced class files) hidden.
    """
    resource_ids = _saved_resource_ids(memory)
    visible = {
        str(resource.id)
        for resource in Resource.objects.filter(
            classroom=memory.classroom, id__in=resource_ids,
            visibility__in=[
                Resource.Visibility.CLASS_VISIBLE,
                Resource.Visibility.PRESENT_ONLY,
            ],
        )
    }
    return _project_saved_memory(memory, visible)
