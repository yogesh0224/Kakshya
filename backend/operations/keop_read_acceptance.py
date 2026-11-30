"""Independent reference checks for a bounded, existing-data acceptance sample.

No request impersonation, storage calls, SQL capture, or mutations.
Pure helpers can be exercised without importing Django.
"""
from uuid import UUID

ORG_LIMIT = 3
RECORD_LIMIT = 20
RESOURCE_REFERENCE_LIMIT = 2000


def reference_ids(snapshot):
    """Collect valid UUIDs independently of teaching.access._saved_resource_ids."""
    ids = set()
    trace = snapshot.get("trace") if isinstance(snapshot, dict) else None
    if not isinstance(trace, list):
        return ids
    for moment in trace:
        if not isinstance(moment, dict) or moment.get("kind") != "resource":
            continue
        resource = moment.get("resource")
        if not isinstance(resource, dict):
            continue
        try:
            ids.add(str(UUID(str(resource.get("id")))))
        except (ValueError, TypeError, AttributeError):
            continue
    return ids


def reference_trace(snapshot, allowed):
    """Reference predicate mirrors the established saved-moment contract."""
    trace = snapshot.get("trace") if isinstance(snapshot, dict) else None
    if not isinstance(trace, list):
        return []
    result = []
    for moment in trace:
        if not isinstance(moment, dict):
            continue
        kind = moment.get("kind")
        if kind == "resource":
            resource = moment.get("resource")
            if isinstance(resource, dict) and str(resource.get("id")) in allowed:
                result.append(moment)
        elif kind == "whiteboard":
            board = moment.get("whiteboard")
            if isinstance(board, dict) and board.get("id"):
                result.append(moment)
    return result


def section_status(*, sampled, compared, mismatches, query_budget_failures, skipped):
    """A zero-coverage sample or skipped cohort must not be called a pass."""
    if mismatches or query_budget_failures:
        return "FAIL"
    if not sampled or compared != sampled or skipped:
        return "INCONCLUSIVE"
    return "PASS"


def collect(db):
    # Local imports keep the independent helpers standalone-testable.
    from django.db.models import prefetch_related_objects
    from classrooms.access import valid_resource_asset_provenance
    from classrooms.institution_views import institution_enabled_rooms_prefetch, read_memory
    from classrooms.models import Classroom, Resource
    from classroom_access.models import RoomDevice
    from kakshya.api_benchmark import SQLCounter
    from operations.models import Institution
    from teaching.access import (
        INSTITUTION_RESOURCE_BATCH_SIZE, institution_memory_resource_ids,
        institution_memory_trace,
    )
    from teaching.models import ClassMemory

    org_ids = list(Institution.objects.filter(active=True).order_by("pk")
                   .values_list("pk", flat=True)[:ORG_LIMIT])
    lessons = dict(sampled=0, compared=0, mismatches=0, query_budget_failures=0,
                   skipped=0, skipped_resource_limit=0, batch_sql_calls=0,
                   reference_sql_calls=0, records_with_resource_references=0,
                   records_with_visible_resources=0)
    rooms = dict(sampled=0, compared=0, mismatches=0, query_budget_failures=0,
                 skipped=0, batch_sql_calls=0, reference_sql_calls=0,
                 classes_with_enabled_rooms=0)
    for org_id in org_ids:
        memories = list(ClassMemory.objects.filter(classroom__organization_id=org_id)
                        .select_related("classroom", "session__started_by")
                        .order_by("-created_at", "-pk")[:RECORD_LIMIT])
        lessons["sampled"] += len(memories)
        ids_by_memory = [reference_ids(memory.snapshot) for memory in memories]
        unique_ids = set().union(*ids_by_memory) if ids_by_memory else set()
        if sum(map(len, ids_by_memory)) > RESOURCE_REFERENCE_LIMIT:
            lessons["skipped"] += len(memories)
            lessons["skipped_resource_limit"] += 1
        elif memories:
            batch = SQLCounter()
            with db.execute_wrapper(batch):
                allowed = institution_memory_resource_ids(memories)
                actual = [
                    (institution_memory_trace(memory, allowed.get(memory.classroom_id, set())),
                     read_memory(memory, allowed_ids=allowed.get(memory.classroom_id, set())))
                    for memory in memories
                ]
            lessons["batch_sql_calls"] += batch.calls
            expected_calls = (len(unique_ids) + INSTITUTION_RESOURCE_BATCH_SIZE - 1) // INSTITUTION_RESOURCE_BATCH_SIZE
            if batch.calls != expected_calls:
                lessons["query_budget_failures"] += 1
            reference = SQLCounter()
            with db.execute_wrapper(reference):
                for memory, ids, (trace, summary) in zip(memories, ids_by_memory, actual):
                    # Python provenance predicate is independent of the SQL predicate
                    # used by the batch. Scope each reference query to its own class.
                    permitted = {
                        str(resource.pk)
                        for resource in Resource.objects.filter(
                            classroom_id=memory.classroom_id, pk__in=ids,
                        ).select_related("asset")
                        if valid_resource_asset_provenance(resource)
                    } if ids else set()
                    expected_trace = reference_trace(memory.snapshot, permitted)
                    single_summary = read_memory(memory, allowed_ids=permitted)
                    lessons["records_with_resource_references"] += bool(ids)
                    lessons["records_with_visible_resources"] += any(
                        moment.get("kind") == "resource" for moment in expected_trace
                    )
                    lessons["compared"] += 1
                    if (trace != expected_trace or summary != single_summary
                            or summary["moment_count"] != len(expected_trace)):
                        lessons["mismatches"] += 1
            lessons["reference_sql_calls"] += reference.calls

        classes = list(Classroom.objects.filter(
            organization_id=org_id, operational_status=Classroom.OperationalStatus.ACTIVE,
        ).only("id").order_by("pk")[:RECORD_LIMIT])
        rooms["sampled"] += len(classes)
        if not classes:
            continue
        batch = SQLCounter()
        with db.execute_wrapper(batch):
            prefetch_related_objects(classes, institution_enabled_rooms_prefetch(org_id))
            actual = [[(room.pk, room.name) for room in classroom._enabled_institution_rooms]
                      for classroom in classes]
        rooms["batch_sql_calls"] += batch.calls
        if batch.calls != 1:
            rooms["query_budget_failures"] += 1
        reference = SQLCounter()
        with db.execute_wrapper(reference):
            for classroom, found in zip(classes, actual):
                expected = list(RoomDevice.objects.filter(
                    institution_id=org_id, enabled=True, classrooms=classroom,
                ).order_by("name").values_list("pk", "name"))
                rooms["compared"] += 1
                rooms["classes_with_enabled_rooms"] += bool(expected)
                if found != expected:
                    rooms["mismatches"] += 1
        rooms["reference_sql_calls"] += reference.calls

    for section in (lessons, rooms):
        section["status"] = section_status(**{
            key: section[key] for key in ("sampled", "compared", "mismatches", "query_budget_failures", "skipped")
        })
    # Whiteboard-only histories and empty room lists do not exercise the
    # resource/room-positive cases, even if their projections match.
    if lessons["status"] == "PASS" and not lessons["records_with_visible_resources"]:
        lessons["status"] = "INCONCLUSIVE"
    if rooms["status"] == "PASS" and not rooms["classes_with_enabled_rooms"]:
        rooms["status"] = "INCONCLUSIVE"
    statuses = {lessons["status"], rooms["status"]}
    status = "FAIL" if "FAIL" in statuses else ("PASS" if statuses == {"PASS"} else "INCONCLUSIVE")
    return {
        "status": status,
        "institutions_sampled": len(org_ids),
        "institution_limit": ORG_LIMIT,
        "records_per_institution_limit": RECORD_LIMIT,
        "resource_references_per_institution_limit": RESOURCE_REFERENCE_LIMIT,
        "lesson_projection": lessons,
        "room_projection": rooms,
    }
