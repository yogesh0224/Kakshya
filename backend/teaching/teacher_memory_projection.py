"""Teacher-only saved replay reference policy; no Django imports.

A trace is not a complete resource inventory. Annotation-only targets and
known legacy flattened references require the same current ownership check.
Never treat arbitrary text, unknown row shapes or invalid IDs as grants.
"""
from uuid import UUID

META_FIELDS = ("schema_version", "session_id", "classroom_id",
               "teaching_mode", "started_at", "ended_at")


def rows(source, name):
    value = source.get(name)
    return value if isinstance(value, list) else []


def canonical_id(value):
    if not isinstance(value, str):
        return None
    try:
        parsed = str(UUID(value))
    except (ValueError, TypeError, AttributeError):
        return None
    return parsed if parsed == value else None


def resource_reference(row, *, annotation=False):
    """Return (recognized, resource ID or None for whiteboard).

    Conflicting nested/flattened IDs, unsupported kinds, malformed resource
    target keys and ambiguous resource/whiteboard rows are not replayed.
    Current writers use canonical UUIDs. Known legacy annotations may omit
    target_kind, and resource moments may use flattened resource IDs.
    """
    if not isinstance(row, dict):
        return False, None
    nested = row.get("resource")
    if nested is not None and not isinstance(nested, dict):
        return False, None
    values = [
        nested.get("id") if isinstance(nested, dict) else None,
        row.get("resourceId"), row.get("resource_id"),
    ]
    if isinstance(nested, dict) and nested.get("id") is None:
        return False, None
    present = [value for value in values if value is not None]
    kind = row.get("target_kind" if annotation else "kind")
    key = row.get("target_key") if annotation else None
    if key is not None and not isinstance(key, str):
        return False, None
    if key and key.startswith("resource:"):
        parts = key.split(":")
        if (len(parts) != 3 or canonical_id(parts[1]) is None
                or not parts[2].isascii() or not parts[2].isdecimal()
                or not 1 <= len(parts[2]) <= 10 or int(parts[2]) < 1):
            return False, None
        # A target key may corroborate an explicit resource reference, but
        # never grants access to an otherwise unsupported/key-only row.
        if not present:
            return False, None
        present.append(parts[1])
    if kind == "resource" or (annotation and kind is None and present):
        if not present or row.get("whiteboard") is not None or row.get("whiteboard_id") is not None:
            return False, None
        if key and not key.startswith("resource:"):
            return False, None
        ids = [canonical_id(value) for value in present]
        if None in ids or len(set(ids)) != 1:
            return False, None
        return True, ids[0]
    if kind == "whiteboard" and not present and nested is None:
        if key and not key.startswith("whiteboard:"):
            return False, None
        board = row.get("whiteboard")
        if annotation:
            return bool(row.get("whiteboard_id")), None
        return isinstance(board, dict) and bool(board.get("id")), None
    return False, None


def teacher_resource_ids(snapshot):
    if not isinstance(snapshot, dict):
        return set()
    result = set()
    for field, annotation in (("trace", False), ("annotations", True)):
        for row in rows(snapshot, field):
            recognized, resource_id = resource_reference(row, annotation=annotation)
            if recognized and resource_id is not None:
                result.add(resource_id)
    return result


def project_teacher_snapshot(snapshot, allowed):
    """Preserve exact authorized rows, including annotation-only owned ink.

    This is intentionally distinct from the student/institution trace-only
    policies. The caller must verify ownership of the lesson itself and
    scope allowed IDs to the current classroom and teacher.
    """
    source = snapshot if isinstance(snapshot, dict) else {}
    safe = {key: source[key] for key in META_FIELDS if key in source}
    for field, annotation in (("trace", False), ("annotations", True)):
        filtered = []
        for row in rows(source, field):
            recognized, resource_id = resource_reference(row, annotation=annotation)
            if recognized and (resource_id is None or resource_id in allowed):
                filtered.append(row)
        safe[field] = filtered
    # Teacher owns the lesson, including unvisited whiteboards. Do not
    # restrict them to trace IDs as the student projection does.
    safe["whiteboards"] = [
        row for row in rows(source, "whiteboards")
        if isinstance(row, dict) and row.get("id")
        and all(row.get(key) is None for key in ("resource", "resource_id", "resourceId"))
    ]
    return safe
