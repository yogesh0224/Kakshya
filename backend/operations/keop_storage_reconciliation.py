"""Aggregate storage accounting. No Django imports, file reads or mutations."""
import stat
from pathlib import Path

SAMPLE_LIMIT = 500
TABLES = {
    "library_assets": "classrooms_resourceasset",
    "class_resources": "classrooms_resource",
    "class_memory": "teaching_classmemory",
    "teaching_moments": "teaching_teachingmoment",
    "annotation_documents": "teaching_annotationdocument",
    "teaching_sessions": "teaching_teachingsession",
}
JSON_FIELDS = (
    ("class_memory_snapshot", "teaching_classmemory", "snapshot", "created_at"),
    ("moment_ink", "teaching_teachingmoment", "strokes_snapshot", "created_at"),
    ("moment_viewports", "teaching_teachingmoment", "viewport_snapshots", "created_at"),
    ("annotation_ink", "teaching_annotationdocument", "strokes", "updated_at"),
    ("session_stage", "teaching_teachingsession", "current_stage", "started_at"),
)

ASSET_TOTAL_SQL = """
SELECT COUNT(*), COALESCE(SUM(size_bytes), 0),
       COUNT(DISTINCT uploaded_by_id),
       COUNT(*) FILTER (WHERE rendered_pdf IS NOT NULL AND rendered_pdf <> ''),
       COUNT(*) FILTER (WHERE file IS NULL OR file = '')
FROM classrooms_resourceasset
"""
ASSET_SAMPLE_SQL = """
SELECT file, rendered_pdf, size_bytes
FROM classrooms_resourceasset
ORDER BY created_at DESC, id DESC LIMIT %s
"""
RELATION_SQL = """
SELECT pg_table_size(%s::regclass), pg_indexes_size(%s::regclass),
       pg_total_relation_size(%s::regclass)
"""


def collect_database(cursor):
    cursor.execute(ASSET_TOTAL_SQL)
    count, original_bytes, owners, derivatives, empty = map(int, cursor.fetchone())
    cursor.execute(ASSET_SAMPLE_SQL, (SAMPLE_LIMIT,))
    assets = cursor.fetchall()
    tables = {}
    for label, table in TABLES.items():
        cursor.execute(RELATION_SQL, (table, table, table))
        heap_toast, indexes, total = map(int, cursor.fetchone())
        tables[label] = {
            "table_including_toast_bytes": heap_toast,
            "indexes_bytes": indexes, "total_relation_bytes": total,
        }
    samples = {}
    # Only fixed identifiers from the module constant; no external SQL input.
    for label, table, field, ordering in JSON_FIELDS:
        cursor.execute(f"""
            WITH recent AS MATERIALIZED (
                SELECT {field} AS datum FROM {table}
                ORDER BY {ordering} DESC, id DESC LIMIT %s
            )
            SELECT COUNT(*), COUNT(datum), COALESCE(SUM(pg_column_size(datum)), 0),
                   MIN(pg_column_size(datum)), MAX(pg_column_size(datum))
            FROM recent
        """, (SAMPLE_LIMIT,))
        rows, non_null, total, smallest, largest = cursor.fetchone()
        samples[label] = {
            "rows": int(rows), "non_null_rows": int(non_null),
            "stored_datum_bytes": int(total),
            "min_datum_bytes": None if smallest is None else int(smallest),
            "max_datum_bytes": None if largest is None else int(largest),
        }
    return {
        "asset_metadata": {
            "asset_rows": count, "declared_original_bytes": original_bytes,
            "distinct_upload_owners": owners, "rendered_pdf_references": derivatives,
            "empty_original_references": empty,
        },
        "relation_allocation": tables,
        "recent_json_samples": samples,
        "sample_limit_per_field": SAMPLE_LIMIT,
    }, assets


def _unsafe_link(info):
    return stat.S_ISLNK(info.st_mode) or bool(
        getattr(info, "st_file_attributes", 0)
        & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)
    )


def local_file_size(root, key, prefix):
    """Inspect metadata only, for trusted quiet local storage.

    Reject traversal, alternate streams, symlinks and Windows junctions.
    This is not a race-proof filesystem sandbox; concurrent renames can
    invalidate observations. Never use it for deletion or on hostile storage.
    """
    if not isinstance(key, str) or not key.startswith(prefix + "/"):
        return "unsafe", None
    parts = key.split("/")
    if any(not part or part in (".", "..") or "\\" in part or ":" in part
           or "\x00" in part or part.endswith((".", " ")) for part in parts):
        return "unsafe", None
    path = Path(root)
    try:
        for index, part in enumerate(parts):
            path = path / part
            info = path.lstat()
            if _unsafe_link(info):
                return "unsafe", None
            if index < len(parts) - 1 and not stat.S_ISDIR(info.st_mode):
                return "unsafe", None
        if not stat.S_ISREG(info.st_mode):
            return "unsafe", None
        return "measured", int(info.st_size)
    except FileNotFoundError:
        return "missing", None
    except (OSError, ValueError):
        return "unreadable", None


def summarize_local_assets(rows, root, total_asset_rows, inspect=local_file_size):
    """Count referenced logical object lengths once per exact key/category.

    Do not add the two categories into a physical disk or provider total.
    Aliases, hard links, case-insensitive names and object versions are not
    reconciled. No file names, keys or individual rows appear in the report.
    """
    groups = {}
    for label, index, prefix in (
        ("originals", 0, "resource-assets"),
        ("rendered_pdfs", 1, "private/pptx-rendered"),
    ):
        counts = dict(reference_rows=0, distinct_keys=0, duplicate_references=0,
                      measured_keys=0, missing_keys=0, unsafe_keys=0,
                      unreadable_keys=0, measured_logical_bytes=0)
        seen = {}
        mismatches = 0
        for row in rows:
            key = row[index]
            if not key:
                continue
            counts["reference_rows"] += 1
            if key not in seen:
                status, size = inspect(root, key, prefix)
                seen[key] = (status, size)
                counts["distinct_keys"] += 1
                counts[status + "_keys"] += 1
                if status == "measured":
                    counts["measured_logical_bytes"] += size
            status, size = seen[key]
            if label == "originals" and status == "measured" and size != int(row[2]):
                mismatches += 1
        counts["duplicate_references"] = counts["reference_rows"] - counts["distinct_keys"]
        if label == "originals":
            counts["metadata_size_mismatch_rows"] = mismatches
        groups[label] = counts
    return {
        "asset_rows_sampled": len(rows),
        "all_asset_rows_sampled": len(rows) == total_asset_rows,
        "status": "PARTIAL" if len(rows) != total_asset_rows or any(
            group["missing_keys"] or group["unsafe_keys"] or group["unreadable_keys"]
            for group in groups.values()
        ) else "MEASURED_REFERENCES",
        **groups,
    }
