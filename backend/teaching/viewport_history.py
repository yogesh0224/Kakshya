"""Bounded, append-only viewport checkpoints on an existing teaching visit.

Call only under the session row lock, after authorization and revision checks.
All entries are validated before the first write. A retry of a saved prefix is
a no-op; it cannot replace previously acknowledged point-in-time ink.
"""
import json
from django.core.exceptions import ValidationError
from .models import TeachingMoment
from .writing_view import valid_writing_view, validate_writing_views

MAX_VIEWPORT_EVENTS = 80
MAX_VIEWPORT_BYTES = 250_000


def encoded_size(value):
    try:
        return len(json.dumps(value, ensure_ascii=False, allow_nan=False,
                              separators=(",", ":")).encode("utf-8"))
    except (TypeError, ValueError, OverflowError, RecursionError):
        raise ValidationError("Invalid viewport history.") from None


def validate_viewport_snapshots(snapshots, *, material=True):
    if (not isinstance(snapshots, list) or len(snapshots) > MAX_VIEWPORT_EVENTS
            or (snapshots and not material)):
        raise ValidationError("Invalid material viewport history.")
    previous_time = -1
    for event in snapshots:
        if (not isinstance(event, dict) or set(event) != {"geometry", "strokes", "atSeconds"}
                or not valid_writing_view(event["geometry"])
                or type(event["atSeconds"]) is not int
                or not previous_time <= event["atSeconds"] <= 604800
                or event["atSeconds"] < 0):
            raise ValidationError("Invalid viewport checkpoint.")
        previous_time = event["atSeconds"]
        strokes = event["strokes"]
        if not isinstance(strokes, list) or len(strokes) > 1600:
            raise ValidationError("Invalid viewport ink snapshot.")
        for stroke in strokes:
            if (not isinstance(stroke, dict) or not isinstance(stroke.get("points"), list)
                    or len(stroke["points"]) > 5000):
                raise ValidationError("Invalid viewport ink snapshot.")
        validate_writing_views(strokes, material=True)
    if encoded_size(snapshots) > MAX_VIEWPORT_BYTES:
        raise ValidationError("Viewport history is too large.")


def merged_viewport_snapshots(existing, incoming):
    validate_viewport_snapshots(incoming)
    current = existing or []
    overlap = min(len(current), len(incoming))
    if current[:overlap] != incoming[:overlap]:
        raise ValidationError("An acknowledged viewport checkpoint cannot be changed.")
    return incoming if len(incoming) > len(current) else current


def apply_viewport_updates(session, updates):
    if not isinstance(updates, list) or len(updates) > MAX_VIEWPORT_EVENTS:
        raise ValidationError("Invalid viewport history updates.")
    if not updates:
        return
    if encoded_size(updates) > MAX_VIEWPORT_BYTES:
        raise ValidationError("Viewport history updates are too large.")
    moments = list(session.moments.select_related("resource__asset").all())
    by_key = {moment.client_key: moment for moment in moments if moment.client_key}
    pending = {}
    for update in updates:
        if (not isinstance(update, dict)
                or set(update) != {"client_key", "resource_id", "page", "snapshots"}
                or not isinstance(update["client_key"], str)
                or type(update["page"]) is not int):
            raise ValidationError("Invalid viewport history target.")
        moment = by_key.get(update["client_key"])
        if (moment is None or moment.kind != TeachingMoment.Kind.RESOURCE
                or str(moment.resource_id) != str(update["resource_id"])
                or moment.resource_position != update["page"] or moment.pk in pending):
            raise ValidationError("Viewport history does not match a saved material visit.")
        merged = merged_viewport_snapshots(moment.viewport_snapshots, update["snapshots"])
        if merged != (moment.viewport_snapshots or []):
            resource = moment.resource
            if (resource.classroom_id != session.classroom_id
                    or resource.uploaded_by_id != session.started_by_id
                    or (resource.asset_id and resource.asset.uploaded_by_id != session.started_by_id)):
                raise ValidationError("Material viewport history is no longer writable.")
        pending[moment.pk] = merged
    combined = [pending.get(moment.pk, moment.viewport_snapshots or []) for moment in moments]
    if sum(map(len, combined)) > MAX_VIEWPORT_EVENTS or encoded_size(combined) > MAX_VIEWPORT_BYTES:
        raise ValidationError("The lesson viewport history limit has been reached.")
    for moment in moments:
        if moment.pk in pending and pending[moment.pk] != (moment.viewport_snapshots or []):
            moment.viewport_snapshots = pending[moment.pk]
            moment.save(update_fields=["viewport_snapshots"])
