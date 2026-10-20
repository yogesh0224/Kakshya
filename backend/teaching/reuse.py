"""Safely reuse material *references* from a completed in-person lesson.

Only the teacher's owned file assets or own reference links move between
classes. The canonical Class Memory, ink and board records never move.
"""
from uuid import UUID

from django.db import transaction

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
def reuse_class_memory_materials(*, memory, destination, teacher, visibility, preview_only=False):
    # Lock destination to serialize repeated clicks and concurrent imports.
    if not preview_only:
        destination = Classroom.objects.select_for_update().get(pk=destination.pk)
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
    skipped_items = []
    for resource_id in source_ids:
        source = source_by_id.get(resource_id)
        if source is None or source.uploaded_by_id != teacher.pk:
            skipped += 1
            if preview_only:
                skipped_items.append({"source_resource_id": resource_id, "reason": "Not available or not owned by you"})
            continue
        if source.kind == Resource.Kind.LINK:
            if not source.source_url:
                skipped += 1
                if preview_only:
                    skipped_items.append({"source_resource_id": resource_id, "name": source.name, "reason": "Missing reference URL"})
                continue
            existing = destination.resources.filter(
                kind=Resource.Kind.LINK,
                name=source.name,
                source_url=source.source_url,
            ).first()
        elif source.asset_id and source.asset.uploaded_by_id == teacher.pk:
            existing = destination.resources.filter(asset_id=source.asset_id).first()
        else:
            skipped += 1
            if preview_only:
                skipped_items.append({"source_resource_id": resource_id, "name": source.name, "reason": "File cannot be reused"})
            continue

        created = existing is None
        if created and not preview_only:
            existing = Resource.objects.create(
                classroom=destination,
                uploaded_by=teacher,
                name=source.name,
                kind=source.kind,
                visibility=visibility,
                asset=source.asset,
                source_url=source.source_url,
            )
        if created:
            created_count += 1

        # A pre-existing destination resource remains untouched, particularly
        # its visibility. Do not downgrade shared materials or silently share
        # previously private materials when the teacher changes the option.
        items.append({
            "source_resource_id": resource_id,
            "id": str(existing.id) if existing else None,
            "name": existing.name if existing else source.name,
            "visibility": existing.visibility if existing else visibility,
            "created": created,
            "action": "will-copy" if preview_only and created else "already-present" if preview_only else "copied" if created else "existing",
        })
    return {
        "source_memory_id": str(memory.pk),
        "destination_class_id": str(destination.pk),
        "resource_ids": [item["id"] for item in items if item["id"]],
        "resources": items,
        "created_count": created_count,
        "existing_count": len(items) - created_count,
        "skipped_count": skipped,
        "requested_count": len(source_ids),
        "preview": preview_only,
        "skipped_items": skipped_items if preview_only else [],
    }
