"""Prevent removal or replacement of materials named only by old Class Memory JSON.

Modern teaching moments have PROTECT foreign keys. Earlier imports/snapshots can
retain a resource reference without a matching TeachingMoment row, so relational
protection alone does not guarantee that an immutable lesson remains replayable.

This check is deliberately scoped to a single classroom and used only for
destructive resource mutations, not the high-traffic read path.
"""

from django.db import connection
from django.db.models import Q

from teaching.models import ClassMemory, TeachingSession


def _snapshot_mentions_resource(snapshot, resource_id):
    """SQLite fallback for local smoke tests; never interpret arbitrary text."""
    if not isinstance(snapshot, dict):
        return False
    trace = snapshot.get("trace", [])
    if isinstance(trace, list):
        for moment in trace:
            if not isinstance(moment, dict) or moment.get("kind") != "resource":
                continue
            nested = moment.get("resource")
            nested_id = nested.get("id") if isinstance(nested, dict) else None
            if any(
                value is not None and str(value) == resource_id
                for value in (nested_id, moment.get("resourceId"), moment.get("resource_id"))
            ):
                return True
    annotations = snapshot.get("annotations", [])
    if isinstance(annotations, list):
        for annotation in annotations:
            if (
                isinstance(annotation, dict)
                # Imported/older annotations can have resource_id without
                # target_kind. This is destructive-operation protection: a
                # false positive is safer than deleting immutable lesson
                # material still referenced by saved handwriting.
                and annotation.get("resource_id") is not None
                and str(annotation.get("resource_id")) == resource_id
            ):
                return True
    return False


def resource_in_committed_snapshot(resource):
    """True if a committed lesson still references this exact class resource.

    On PostgreSQL, JSONB containment is evaluated in the DB with an EXISTS
    rather than shipping immutable ink snapshots to Django. SQLite does not
    support JSONField contains, so local smoke tests scan snapshots read-only.
    """
    resource_id = str(resource.pk)
    histories = ClassMemory.objects.filter(classroom_id=resource.classroom_id)

    if connection.vendor == "postgresql":
        return histories.filter(
            Q(snapshot__trace__contains=[
                {"kind": "resource", "resource": {"id": resource_id}}
            ])
            | Q(snapshot__trace__contains=[
                {"kind": "resource", "resourceId": resource_id}
            ])
            | Q(snapshot__trace__contains=[
                {"kind": "resource", "resource_id": resource_id}
            ])
            | Q(snapshot__annotations__contains=[
                # Match both modern and legacy annotations. JSONB containment
                # ignores extra keys (such as target_kind in current data).
                {"resource_id": resource_id}
            ])
        ).exists()

    return any(
        _snapshot_mentions_resource(snapshot, resource_id)
        for snapshot in histories.values_list("snapshot", flat=True).iterator(chunk_size=32)
    )


def resource_identity_is_protected(resource):
    """Conservative mutation guard, not a resource read permission check.

    The resource PATCH endpoint holds the classroom lock used by native
    and board starts. An active lesson blocks identity replacement even
    before its first resource moment has been persisted.
    """
    return (
        TeachingSession.objects.filter(
            classroom_id=resource.classroom_id, status=TeachingSession.Status.ACTIVE,
        ).exists()
        or resource.teaching_moments.exists()
        or resource.annotation_documents.exists()
        or resource_in_committed_snapshot(resource)
    )
