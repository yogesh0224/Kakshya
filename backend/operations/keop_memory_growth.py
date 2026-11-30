"""Read-only Class Memory repetition measurement, not an encoding format.

Never export IDs, text, ink, hashes or individual lesson measurements.
Use exact canonical JSON stroke bytes scoped to one lesson and target.
"""
import gzip
import json

SAMPLE_LIMIT = 20
MAX_TEXT_BYTES = 1024 * 1024

# Limit the recent cohort before expanding JSON text. CASE keeps oversized
# snapshots out of the client result, not out of PostgreSQL's working memory.
SAMPLE_SQL = """
WITH recent AS MATERIALIZED (
    SELECT snapshot FROM teaching_classmemory
    ORDER BY created_at DESC, id DESC LIMIT %s
), sized AS MATERIALIZED (
    SELECT snapshot, pg_column_size(snapshot) AS stored_bytes,
           octet_length(snapshot::text) AS text_bytes FROM recent
)
SELECT stored_bytes, text_bytes,
       CASE WHEN text_bytes <= %s THEN snapshot::text ELSE NULL END
FROM sized
"""


def compact(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True,
                      separators=(",", ":"), allow_nan=False).encode("utf-8")


def _target(kind, ident, position=None):
    if not isinstance(ident, str) or not ident or len(ident) > 128:
        return None
    if kind == "whiteboard":
        return kind, ident
    if kind == "resource" and type(position) is int and position > 0:
        return kind, ident, position
    return None


def _moment_target(row):
    kind = row.get("kind")
    if kind not in ("resource", "whiteboard"):
        return None
    item = row.get(kind)
    if not isinstance(item, dict):
        return None
    return _target(kind, item.get("id"), item.get("position"))


def _annotation_target(row):
    kind = row.get("target_kind")
    if kind == "whiteboard":
        return _target(kind, row.get("whiteboard_id"))
    if kind == "resource":
        return _target(kind, row.get("resource_id"), row.get("resource_position"))
    return None


COUNTERS = (
    "trace_rows", "annotation_rows", "unsupported_rows",
    "null_ink_fields", "missing_ink_fields", "empty_ink_fields", "ink_lists",
    "stroke_occurrences", "unique_target_stroke_tokens",
    "stroke_token_bytes", "repeated_stroke_token_bytes",
    "compact_snapshot_bytes", "gzip_snapshot_bytes",
)


def measure_snapshot(snapshot):
    if (not isinstance(snapshot, dict) or type(snapshot.get("schema_version")) is not int
            or snapshot["schema_version"] != 1
            or not isinstance(snapshot.get("trace"), list)
            or not isinstance(snapshot.get("annotations"), list)):
        return None
    totals = dict.fromkeys(COUNTERS, 0)
    encoded = compact(snapshot)
    totals["compact_snapshot_bytes"] = len(encoded)
    totals["gzip_snapshot_bytes"] = len(gzip.compress(encoded, compresslevel=6, mtime=0))
    seen = set()
    for rows, label, field, target_of in (
        (snapshot["trace"], "trace_rows", "strokes_snapshot", _moment_target),
        (snapshot["annotations"], "annotation_rows", "strokes", _annotation_target),
    ):
        totals[label] = len(rows)
        for row in rows:
            if not isinstance(row, dict) or (target := target_of(row)) is None:
                totals["unsupported_rows"] += 1
                continue
            if field not in row:
                totals["missing_ink_fields"] += 1
                continue
            strokes = row[field]
            if strokes is None:
                totals["null_ink_fields"] += 1
                continue
            if not isinstance(strokes, list) or any(not isinstance(s, dict) for s in strokes):
                totals["unsupported_rows"] += 1
                continue
            totals["ink_lists"] += 1
            if not strokes:
                totals["empty_ink_fields"] += 1
            for stroke in strokes:
                token = compact(stroke)
                totals["stroke_occurrences"] += 1
                totals["stroke_token_bytes"] += len(token)
                key = target, token
                if key in seen:
                    totals["repeated_stroke_token_bytes"] += len(token)
                else:
                    seen.add(key)
    totals["unique_target_stroke_tokens"] = len(seen)
    return totals


def collect(cursor):
    cursor.execute(SAMPLE_SQL, (SAMPLE_LIMIT, MAX_TEXT_BYTES))
    result = dict.fromkeys(COUNTERS, 0)
    sampled = measured = oversized = unsupported = 0
    stored_bytes = expanded_bytes = 0
    for stored, text_size, raw in cursor.fetchall():
        sampled += 1
        if raw is None or int(text_size) > MAX_TEXT_BYTES or len(raw.encode("utf-8")) > MAX_TEXT_BYTES:
            oversized += 1
            continue
        try:
            row = measure_snapshot(json.loads(raw))
        except (ValueError, TypeError, RecursionError, OverflowError):
            row = None
        if row is None:
            unsupported += 1
            continue
        measured += 1
        stored_bytes += int(stored)
        expanded_bytes += int(text_size)
        for key in COUNTERS:
            result[key] += row[key]
    return {
        "scope": "recent_v1_snapshots_only",
        "sample_limit": SAMPLE_LIMIT, "max_expanded_text_bytes_per_snapshot": MAX_TEXT_BYTES,
        "sampled": sampled, "measured": measured, "oversized_skipped": oversized,
        "unsupported_snapshots_skipped": unsupported,
        "status": "MEASURED_SAMPLE" if measured and not (
            oversized or unsupported or result["unsupported_rows"]
            or result["missing_ink_fields"]
        ) else "PARTIAL_OR_EMPTY",
        "measured_postgres_datum_bytes": stored_bytes,
        "measured_postgres_text_bytes": expanded_bytes,
        **result,
    }


def synthetic_snapshot(moments, visits_per_target):
    if moments not in (10, 100, 1000) or visits_per_target not in (1, 2, 5):
        raise ValueError("Unsupported synthetic workload.")
    trace = []
    annotations = []
    current = []
    for index in range(moments):
        target = "synthetic-" + str(index // visits_per_target)
        if index % visits_per_target == 0:
            current = []
        stroke = {
            "id": "ink-" + str(index), "space": "workspace-v2", "tool": "pen",
            "width": 3, "color": "#172033",
            "points": [{"x": n * 3 + index % 7, "y": n * 2 + index % 11}
                       for n in range(16)],
        }
        current = [*current, stroke]
        trace.append({"kind": "resource", "resource": {"id": target, "position": 1},
                      "strokes_snapshot": current})
        if (index + 1) % visits_per_target == 0 or index + 1 == moments:
            annotations.append({"target_kind": "resource", "resource_id": target,
                                "resource_position": 1, "strokes": current})
    return {"schema_version": 1, "trace": trace, "annotations": annotations, "whiteboards": []}


def synthetic_matrix():
    return [
        {"moments": moments, "visits_per_target": visits, **measure_snapshot(synthetic_snapshot(moments, visits))}
        for moments in (10, 100, 1000) for visits in (1, 2, 5)
    ]
