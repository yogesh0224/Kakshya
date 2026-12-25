"""Safely reuse material *references* from a completed in-person lesson.

Only the teacher's owned file assets or own reference links move between
classes. The canonical Class Memory, ink and board records never move.
"""
from uuid import UUID

from django.db import transaction
from django.utils.crypto import constant_time_compare
from rest_framework.exceptions import PermissionDenied, ValidationError
from authenticate.models import User
from authenticate.access import has_teaching_entitlement
from classrooms.access import active_teacher_membership, classroom_accepts_changes
from classrooms.external_links import safe_external_http_url

from classrooms.models import Classroom, Resource


MAX_REUSE_RESOURCES = 200


def memory_resource_ids(snapshot):
    trace = snapshot.get("trace", []) if isinstance(snapshot, dict) else []
    if not isinstance(trace, list):
        return []
    ids = []
    seen = set()
    for entry in trace:
        if not isinstance(entry, dict) or entry.get("kind") != "resource":
            continue
        resource = entry.get("resource")
        if not isinstance(resource, dict):
            continue
        try:
            resource_id = str(UUID(str(resource.get("id", ""))))
        except (ValueError, TypeError, AttributeError):
            continue
        if resource_id not in seen:
            ids.append(resource_id)
            seen.add(resource_id)
        if len(ids) >= MAX_REUSE_RESOURCES:
            break
    return ids


@transaction.atomic
def reuse_class_memory_materials(*, memory, destination, teacher, visibility):
    # Lock both scopes in deterministic order, then revalidate against
    # membership, moderation and credential changes before importing.
    scopes = {item.pk: item for item in Classroom.objects.select_for_update().filter(
        pk__in=(memory.classroom_id, destination.pk),
    ).order_by("pk")}
    destination = scopes[destination.pk]
    source_class = scopes[memory.classroom_id]
    locked_teacher = User.objects.select_for_update().get(pk=teacher.pk)
    if (not locked_teacher.is_active or not has_teaching_entitlement(locked_teacher)
            or not constant_time_compare(locked_teacher.get_session_auth_hash(), teacher.get_session_auth_hash())
            or memory.session.started_by_id != teacher.pk
            or not active_teacher_membership(locked_teacher, source_class)
            or not active_teacher_membership(locked_teacher, destination)):
        raise PermissionDenied("Teaching access to both classes is required.")
    if not classroom_accepts_changes(destination):
        raise ValidationError("The destination class is not active.")
    teacher = locked_teacher
    source_ids = memory_resource_ids(memory.snapshot)
    source_by_id = {
        str(resource.pk): resource
        for resource in Resource.objects.filter(
            classroom=memory.classroom, id__in=source_ids,
        ).select_related("asset")
    }

    items = []
    created_count = 0
    skipped = 0
    for resource_id in source_ids:
        source = source_by_id.get(resource_id)
        if source is None or source.uploaded_by_id != teacher.pk:
            skipped += 1
            continue
        if source.kind == Resource.Kind.LINK:
            if not safe_external_http_url(source.source_url):
                skipped += 1
                continue
            existing = destination.resources.filter(
                kind=Resource.Kind.LINK, uploaded_by=teacher,
                name=source.name,
                source_url=source.source_url,
            ).first()
        elif source.asset_id and source.asset.uploaded_by_id == teacher.pk:
            existing = destination.resources.filter(asset_id=source.asset_id).first()
        else:
            skipped += 1
            continue

        if existing is not None and existing.uploaded_by_id != teacher.pk:
            skipped += 1
            continue

        created = existing is None
        if created:
            existing = Resource.objects.create(
                classroom=destination,
                uploaded_by=teacher,
                name=source.name,
                kind=source.kind,
                visibility=visibility,
                asset=source.asset,
                source_url=source.source_url,
            )
            created_count += 1

        # A pre-existing destination resource remains untouched, particularly
        # its visibility. Do not downgrade shared materials or silently share
        # previously private materials when the teacher changes the option.
        items.append({
            "source_resource_id": resource_id,
            "id": str(existing.id),
            "name": existing.name,
            "visibility": existing.visibility,
            "created": created,
        })
    return {
        "source_memory_id": str(memory.pk),
        "destination_class_id": str(destination.pk),
        "resource_ids": [item["id"] for item in items],
        "resources": items,
        "created_count": created_count,
        "existing_count": len(items) - created_count,
        "skipped_count": skipped,
        "requested_count": len(source_ids),
    }
