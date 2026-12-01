"""Bounded existing-data storage acceptance. Not an HTTP/security test."""
import json
from uuid import UUID

from .keop_storage_reconciliation import collect_database, summarize_local_assets
from .keop_memory_growth import MAX_TEXT_BYTES

OWNER_LIMIT = 20
HISTORY_LIMIT = 20
REFERENCE_LIMIT = 100

OWNER_SQL = """
SELECT uploaded_by_id, COUNT(*), COALESCE(SUM(size_bytes), 0)
FROM classrooms_resourceasset
GROUP BY uploaded_by_id ORDER BY uploaded_by_id LIMIT %s
"""
HISTORY_SQL = """
WITH recent AS MATERIALIZED (
    SELECT classroom_id, snapshot FROM teaching_classmemory
    ORDER BY created_at DESC, id DESC LIMIT %s
)
SELECT classroom_id,
       CASE WHEN octet_length(snapshot::text) <= %s THEN snapshot::text ELSE NULL END
FROM recent
"""
METADATA_SQL = """
SELECT COUNT(*) FILTER (WHERE size_bytes <= 0),
       COUNT(*) FILTER (
           WHERE (rendered_pdf <> '' AND
                  (kind <> 'pptx' OR rendered_pdf_source_sha256 !~ '^[0-9a-f]{64}$'))
              OR (rendered_pdf = '' AND rendered_pdf_source_sha256 <> '')
       )
FROM classrooms_resourceasset
"""


def section_status(*, failures, covered, partial=False):
    if failures:
        return "FAIL"
    if not covered or partial:
        return "INCONCLUSIVE"
    return "PASS"


def quota_comparison(rows, total_owners, quota, read_usage):
    mismatches = over = approaching = 0
    valid_quota = type(quota) is int and 0 < quota <= 2**53 - 1
    for owner, count, used in rows:
        count, used = int(count), int(used)
        expected = {
            "asset_count": count, "original_upload_bytes": used,
            "original_upload_quota_bytes": quota,
            "original_upload_remaining_bytes": max(0, quota - used),
        }
        actual = read_usage(owner)
        if (not valid_quota or min(count, used) < 0
                or max(count, used) > 2**53 - 1
                or actual != expected):
            mismatches += 1
        if valid_quota:
            over += used >= quota
            approaching += quota * 4 <= used * 5 < quota * 5
    return {
        "owners_sampled": len(rows), "total_upload_owners": total_owners,
        "quota_bytes": quota, "mismatches": mismatches,
        "at_or_above_quota": over, "approaching_quota": approaching,
        "status": section_status(failures=mismatches or not valid_quota,
                                 covered=bool(rows), partial=len(rows) != total_owners),
    }


def historical_ids(snapshot):
    """Conservative independent enumeration of the retention guard's known shapes.

    No arbitrary strings or recursive scanning. Canonical UUIDs only; legacy
    malformed or ambiguous references require review instead of normalization.
    """
    refs = set()
    malformed = 0

    def add(value):
        nonlocal malformed
        if not isinstance(value, str):
            malformed += 1
            return
        try:
            canonical = str(UUID(value))
        except (ValueError, TypeError, AttributeError):
            malformed += 1
            return
        if canonical != value:
            malformed += 1
            return
        refs.add(value)

    if not isinstance(snapshot, dict):
        return refs, 1
    for field in ("trace", "annotations"):
        rows = snapshot.get(field, [])
        if not isinstance(rows, list):
            malformed += 1
            continue
        for row in rows:
            if not isinstance(row, dict):
                malformed += 1
                continue
            if field == "trace" and row.get("kind") == "resource":
                nested = row.get("resource")
                values = [
                    nested.get("id") if isinstance(nested, dict) else None,
                    row.get("resourceId"), row.get("resource_id"),
                ]
                present = [value for value in values if value is not None]
                if not present:
                    malformed += 1
                for value in present:
                    add(value)
            elif field == "annotations":
                if row.get("resource_id") is not None:
                    add(row["resource_id"])
                elif row.get("target_kind") == "resource":
                    malformed += 1
    return refs, malformed


def compare_history(rows, read_resources, protected):
    pairs = set()
    skipped = malformed = 0
    for classroom, raw in rows:
        if raw is None:
            skipped += 1
            continue
        try:
            refs, invalid = historical_ids(json.loads(raw))
        except (ValueError, TypeError, RecursionError):
            skipped += 1
            continue
        malformed += invalid
        pairs.update((str(classroom), ref) for ref in refs)
    return compare_history_pairs(pairs, len(rows), skipped, malformed, read_resources, protected)


def compare_history_pairs(pairs, sampled, skipped, malformed, read_resources, protected,
                          *, reference_limit=REFERENCE_LIMIT, partial=False):
    limited = len(pairs) > reference_limit
    missing = wrong_class = bad_provenance = unprotected = legacy_metadata_only = checked = 0
    if pairs and not limited:
        resources = read_resources(sorted({ref for _, ref in pairs}))
        for classroom, ref in sorted(pairs):
            row = resources.get(ref)
            if row is None:
                missing += 1
                continue
            if str(row.classroom_id) != classroom:
                wrong_class += 1
                continue
            checked += 1
            if row.asset_id is None:
                legacy_metadata_only += row.kind != "link"
            elif row.kind == "link" or row.asset.uploaded_by_id != row.uploaded_by_id:
                bad_provenance += 1
            if not protected(row):
                unprotected += 1
    return {
        "snapshots_sampled": sampled, "snapshots_skipped": skipped,
        "malformed_references_or_rows": malformed,
        "distinct_class_resource_pairs": len(pairs), "pairs_checked": checked,
        "reference_limit_exceeded": limited, "missing_resources": missing,
        "wrong_class_resources": wrong_class, "invalid_asset_provenance": bad_provenance,
        "unguarded_references": unprotected, "legacy_metadata_only_resources": legacy_metadata_only,
        "status": section_status(
            failures=missing + wrong_class + bad_provenance + unprotected,
            covered=bool(checked), partial=partial or limited or skipped or malformed or legacy_metadata_only,
        ),
    }


def file_acceptance(metadata, files, invalid_size_rows, invalid_derivative_rows):
    original = files["originals"]
    derivative = files["rendered_pdfs"]
    partial = not files["all_asset_rows_sampled"]
    original_failures = (
        invalid_size_rows + metadata["empty_original_references"]
        + original["missing_keys"] + original["unsafe_keys"] + original["unreadable_keys"]
        + original["metadata_size_mismatch_rows"]
    )
    # Shared exact keys can be legitimate; do not equate physical length
    # with the row-summed original quota, or automatically delete a key.
    original_status = section_status(
        failures=original_failures, covered=bool(original["measured_keys"]), partial=partial,
    )
    derivative_status = section_status(
        failures=invalid_derivative_rows + derivative["missing_keys"]
        + derivative["unsafe_keys"] + derivative["unreadable_keys"],
        covered=bool(derivative["measured_keys"]), partial=partial,
    )
    return {
        "originals_status": original_status, "derivatives_status": derivative_status,
        "invalid_original_size_rows": invalid_size_rows,
        "invalid_derivative_registration_rows": invalid_derivative_rows,
        "observations": files,
    }


def collect(db, root, quota):
    # Keep the policy functions independently testable without Django.
    from classrooms.models import Resource
    from classrooms.memory_references import resource_in_committed_snapshot
    from classrooms.storage_usage import original_upload_usage

    with db.cursor() as cursor:
        baseline, assets = collect_database(cursor)
        cursor.execute(METADATA_SQL)
        invalid_sizes, invalid_derivatives = map(int, cursor.fetchone())
        cursor.execute(OWNER_SQL, (OWNER_LIMIT,))
        owner_rows = cursor.fetchall()
        cursor.execute(HISTORY_SQL, (HISTORY_LIMIT, MAX_TEXT_BYTES))
        history_rows = cursor.fetchall()
    metadata = baseline["asset_metadata"]
    quotas = quota_comparison(
        owner_rows, metadata["distinct_upload_owners"], quota, original_upload_usage,
    )
    history = compare_history(
        history_rows,
        lambda ids: {str(row.pk): row for row in Resource.objects.filter(pk__in=ids)
                     .select_related("asset")},
        resource_in_committed_snapshot,
    )
    # Filesystem observation is not atomic with the read-only DB snapshot.
    files = file_acceptance(
        metadata, summarize_local_assets(assets, root, metadata["asset_rows"]),
        invalid_sizes, invalid_derivatives,
    )
    statuses = [files["originals_status"], quotas["status"], history["status"]]
    # Absent derivative coverage does not certify derivative lifecycle.
    # Known derivative failures still override every base section.
    if files["derivatives_status"] == "FAIL" or "FAIL" in statuses:
        status = "FAIL"
    elif "INCONCLUSIVE" in statuses:
        status = "INCONCLUSIVE"
    else:
        status = "PASS_BOUNDED_BASELINE"
    return {
        "status": status, "asset_metadata": metadata, "files": files,
        "quota": quotas, "historical_references": history,
        "limits": {"owners": OWNER_LIMIT, "snapshots": HISTORY_LIMIT,
                   "snapshot_text_bytes": MAX_TEXT_BYTES, "class_resource_pairs": REFERENCE_LIMIT},
        "not_certified": ["derivative_content_and_import", "http_authorization",
                          "concurrent_mutations", "exact_browser_replay", "orphan_deletion",
                          "backup_restore", "provider_egress_and_billing"],
    }
