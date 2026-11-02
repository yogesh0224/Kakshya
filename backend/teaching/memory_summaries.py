"""Bounded Class Memory list projections, without saved handwriting payloads.

Only the authenticated membership's currently permitted resource references
may enter a summary. Full immutable snapshots remain available *only* through
the separately authorized individual-memory endpoint.
"""
import base64
import binascii
import uuid

from django.db.models import Q
from django.utils.dateparse import parse_datetime
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from classrooms.models import ClassMembership, Resource

MAX_SUMMARIES_PER_PAGE = 30
DEFAULT_SUMMARIES_PER_PAGE = 20


def page_size_from_request(value):
    if value is None:
        return DEFAULT_SUMMARIES_PER_PAGE
    try:
        size = int(value)
    except (TypeError, ValueError):
        raise ValidationError({"page_size": "Expected an integer between 1 and 30."})
    if size < 1 or size > MAX_SUMMARIES_PER_PAGE:
        raise ValidationError({"page_size": "Expected an integer between 1 and 30."})
    return size


def decode_summary_cursor(value):
    if not value or len(value) > 160:
        raise ValidationError({"cursor": "Invalid Class Memory cursor."})
    try:
        raw = base64.urlsafe_b64decode(value + "=" * (-len(value) % 4)).decode("utf-8")
        datetime_value, uuid_value = raw.split("|", 1)
        dt = parse_datetime(datetime_value)
        identifier = uuid.UUID(uuid_value)
        if dt is None or timezone.is_naive(dt):
            raise ValueError("Naive or missing cursor timestamp")
    except (UnicodeError, ValueError, TypeError, binascii.Error):
        raise ValidationError({"cursor": "Invalid Class Memory cursor."})
    return dt, identifier


def encode_summary_cursor(memory):
    token = f"{memory.created_at.isoformat()}|{memory.id}"
    return base64.urlsafe_b64encode(token.encode("utf-8")).decode("ascii").rstrip("=")


def _authorized_summaries(rows, membership):
    """Batch project resource references without transferring any saved ink."""
    # One authorized-resource query for the *whole page*, not one query per
    # memory. This also handles legacy recordings mentioning co-teacher files.
    resource_ids = set()
    for memory in rows:
        source = memory.snapshot if isinstance(memory.snapshot, dict) else {}
        for moment in source.get("trace", []) if isinstance(source.get("trace"), list) else []:
            if isinstance(moment, dict) and moment.get("kind") == "resource":
                resource = moment.get("resource")
                if isinstance(resource, dict) and resource.get("id"):
                    try:
                        resource_ids.add(str(uuid.UUID(str(resource["id"]))))
                    except (TypeError, ValueError, AttributeError):
                        # A damaged legacy reference is not permission to
                        # query another user's or an invalid resource.
                        continue

    teacher = membership.role == ClassMembership.Role.TEACHER
    allowed = set()
    if resource_ids:
        resources = Resource.objects.filter(
            classroom_id=membership.classroom_id, id__in=resource_ids,
        ).select_related("asset")
        for resource in resources:
            if teacher:
                if resource.uploaded_by_id == membership.user_id and (
                    not resource.asset_id or resource.asset.uploaded_by_id == membership.user_id
                ):
                    allowed.add(str(resource.id))
            elif resource.visibility == Resource.Visibility.CLASS_VISIBLE:
                allowed.add(str(resource.id))

    results = []
    for memory in rows:
        source = memory.snapshot if isinstance(memory.snapshot, dict) else {}
        trace = []
        raw_trace = source.get("trace", [])
        for moment in raw_trace if isinstance(raw_trace, list) else []:
            if not isinstance(moment, dict):
                continue
            kind = moment.get("kind")
            if kind == "resource":
                resource = moment.get("resource")
                if not isinstance(resource, dict):
                    continue
                try:
                    resource_id = str(uuid.UUID(str(resource.get("id"))))
                except (TypeError, ValueError, AttributeError):
                    continue
                if resource_id not in allowed:
                    continue
                compact = {
                    key: resource[key] for key in ("id", "name", "kind", "position")
                    if key in resource
                }
                trace.append({
                    "kind": "resource",
                    "client_key": moment.get("client_key", ""),
                    "created_at": moment.get("created_at"),
                    "resource": compact,
                })
            elif kind == "whiteboard":
                board = moment.get("whiteboard")
                if not isinstance(board, dict) or not board.get("id"):
                    continue
                trace.append({
                    "kind": "whiteboard",
                    "client_key": moment.get("client_key", ""),
                    "created_at": moment.get("created_at"),
                    "whiteboard": {
                        key: board[key] for key in ("id", "name") if key in board
                    },
                })
        # Student access is to published, currently visible teaching moments,
        # never merely to the existence of an unshared lesson.
        if not teacher and not trace:
            continue
        results.append({
            "id": str(memory.id),
            "session_id": str(memory.session_id),
            "classroom_id": str(memory.classroom_id),
            "title": memory.title,
            "created_at": memory.created_at,
            "summary": True,
            "snapshot": {
                "started_at": source.get("started_at"),
                "ended_at": source.get("ended_at"),
                "teaching_mode": source.get("teaching_mode", "classroom"),
                "trace": trace,
                "annotations": [],
                "whiteboards": [],
            },
        })

    return results


def memory_summary_page(queryset, membership, *, page_size, cursor=None):
    """Page over *visible* memories; never reveal private-only rows via cursors.

    Teachers require one bounded scan. Students may need successive 30-row
    scans when private-only lessons precede visible ones. Each chunk uses one
    bulk resource-permission query, not one per lesson. This intentionally
    favors non-disclosure over a strict total-DB-work cap.
    """
    if cursor is not None:
        dt, identifier = decode_summary_cursor(cursor)
        queryset = queryset.filter(
            Q(created_at__lt=dt) | Q(created_at=dt, id__lt=identifier)
        )
    # Avoid selecting TeachingSession.current_stage JSON or doing COUNT/OFFSET.
    queryset = queryset.select_related(None).order_by("-created_at", "-id")
    is_teacher = membership.role == ClassMembership.Role.TEACHER
    batch_size = page_size + 1 if is_teacher else 30
    results = []
    while True:
        rows = list(queryset[:batch_size])
        if not rows:
            break
        results.extend(_authorized_summaries(rows, membership))
        if len(results) > page_size or len(rows) < batch_size or is_teacher:
            break
        last = rows[-1]
        queryset = queryset.filter(
            Q(created_at__lt=last.created_at) |
            Q(created_at=last.created_at, id__lt=last.id)
        )

    has_more = len(results) > page_size
    visible = results[:page_size]
    next_cursor = None
    if has_more:
        # Cursor comes from the last *visible* memory, not a filtered-out
        # private lesson. No page/count side-channel for hidden history.
        last_visible = visible[-1]
        token = f"{last_visible['created_at'].isoformat()}|{last_visible['id']}"
        next_cursor = base64.urlsafe_b64encode(token.encode("utf-8")).decode("ascii").rstrip("=")
    return {"results": visible, "next_cursor": next_cursor}
