"""Fixed-query PostgreSQL diagnostics, independent of Django for mock tests.

No user-provided SQL, identifiers in output, EXPLAIN ANALYZE, or data writes.
Caller must enforce a read-only transaction and statement/lock timeouts.
"""
import json
import math

SAMPLE_LIMIT = 100
SUMMARY_LIMIT = 20

CLASS_VOLUME_SQL = """
SELECT classroom_id, COUNT(*) AS memories,
       COUNT(*) OVER () AS classes_with_history,
       SUM(COUNT(*)) OVER () AS all_memories
FROM teaching_classmemory
GROUP BY classroom_id
ORDER BY memories DESC, classroom_id
LIMIT 1
"""
TEACHER_VOLUME_SQL = """
SELECT s.started_by_id, COUNT(*) AS memories
FROM teaching_classmemory m
JOIN teaching_teachingsession s ON s.id = m.session_id
WHERE m.classroom_id = %s
GROUP BY s.started_by_id
ORDER BY memories DESC, s.started_by_id
LIMIT 1
"""
SAMPLE_SQL = """
WITH recent AS MATERIALIZED (
    SELECT snapshot FROM teaching_classmemory
    WHERE classroom_id = %s
    ORDER BY created_at DESC, id DESC LIMIT %s
)
SELECT COUNT(*), MIN(pg_column_size(snapshot)),
       MAX(pg_column_size(snapshot)), SUM(pg_column_size(snapshot))
FROM recent
"""
# Approximate the SELECT shapes in ClassMemoryListView/student_memory_index.
# Not endpoint execution: authorization, serialization and other queries are
# deliberately outside this report. All cohort IDs remain bound parameters.
TEACHER_FULL_PLAN = """
EXPLAIN (FORMAT JSON, ANALYZE FALSE)
SELECT m.*, s.*
FROM teaching_classmemory m
JOIN teaching_teachingsession s ON s.id = m.session_id
WHERE m.classroom_id = %s AND s.started_by_id = %s
ORDER BY m.created_at DESC
"""
TEACHER_SUMMARY_PLAN = """
EXPLAIN (FORMAT JSON, ANALYZE FALSE)
SELECT m.id, m.session_id, m.classroom_id, m.title, m.created_at
FROM teaching_classmemory m
JOIN teaching_teachingsession s ON s.id = m.session_id
WHERE m.classroom_id = %s AND s.started_by_id = %s
ORDER BY m.created_at DESC, m.id DESC LIMIT %s
"""
STUDENT_INDEX_PLAN = """
EXPLAIN (FORMAT JSON, ANALYZE FALSE)
SELECT id, classroom_id, title, created_at, snapshot
FROM teaching_classmemory
WHERE classroom_id = %s
ORDER BY created_at DESC, id DESC
"""

# Output only known planner node names, never relation names, filters,
# conditions, SQL text, aliases, actual IDs or arbitrary plan strings.
NODE_TYPES = frozenset({
    "Limit", "Sort", "Incremental Sort", "Nested Loop", "Hash Join",
    "Merge Join", "Seq Scan", "Index Scan", "Index Only Scan",
    "Bitmap Heap Scan", "Bitmap Index Scan", "Gather", "Gather Merge",
    "Aggregate", "Materialize", "Memoize", "Result", "Append",
    "Merge Append", "Subquery Scan", "CTE Scan", "Hash",
})


def summarize_plan(raw):
    if isinstance(raw, str):
        raw = json.loads(raw)
    plan = raw[0]["Plan"]
    result = {"root_node": plan["Node Type"] if plan["Node Type"] in NODE_TYPES else "other"}
    for field, key in (("Plan Rows", "estimated_rows"),
                       ("Plan Width", "estimated_row_width_bytes"),
                       ("Total Cost", "estimated_total_cost")):
        value = plan[field]
        if (isinstance(value, bool) or not isinstance(value, (int, float))
                or not math.isfinite(value) or value < 0):
            raise ValueError("Invalid planner estimate")
        result[key] = value
    return result


def collect(cursor):
    """Read one largest classroom and its largest recorded teacher history.

    Return aggregate counts and sanitized planner estimates, not row data.
    Ties use stable internal identifiers which are never printed.
    """
    cursor.execute(CLASS_VOLUME_SQL)
    row = cursor.fetchone()
    result = {
        "memory_rows": 0,
        "classes_with_memory": 0,
        "largest_class_memory_rows": 0,
        "largest_teacher_history_in_selected_class": 0,
        "snapshot_sample": {"limit": SAMPLE_LIMIT, "rows": 0,
                            "min_stored_bytes": None, "max_stored_bytes": None,
                            "total_stored_bytes": None},
        "estimated_plans": {},
    }
    if row is None:
        return result
    class_id, class_count, classes, total = row
    result.update(memory_rows=int(total), classes_with_memory=int(classes),
                  largest_class_memory_rows=int(class_count))
    cursor.execute(TEACHER_VOLUME_SQL, (class_id,))
    teacher = cursor.fetchone()
    cursor.execute(SAMPLE_SQL, (class_id, SAMPLE_LIMIT))
    count, smallest, largest, size = cursor.fetchone()
    result["snapshot_sample"].update(rows=int(count),
        min_stored_bytes=None if smallest is None else int(smallest),
        max_stored_bytes=None if largest is None else int(largest),
        total_stored_bytes=None if size is None else int(size))
    plans = result["estimated_plans"]
    if teacher is not None:
        teacher_id, teacher_count = teacher
        result["largest_teacher_history_in_selected_class"] = int(teacher_count)
        for label, sql, params in (
            ("teacher_full_history", TEACHER_FULL_PLAN, (class_id, teacher_id)),
            ("teacher_summary_first_20", TEACHER_SUMMARY_PLAN,
             (class_id, teacher_id, SUMMARY_LIMIT)),
        ):
            cursor.execute(sql, params)
            plans[label] = summarize_plan(cursor.fetchone()[0])
    cursor.execute(STUDENT_INDEX_PLAN, (class_id,))
    plans["student_index_scan"] = summarize_plan(cursor.fetchone()[0])
    return result
