"""Bounded paginated historical reference inspection; no Django or database imports."""
import json

from .keop_memory_growth import MAX_TEXT_BYTES
from .keop_storage_acceptance import compare_history_pairs, historical_ids

PAGE_SIZE = 20
DEFAULT_SNAPSHOT_LIMIT = 100
MAX_SNAPSHOT_LIMIT = 200
PAIR_LIMIT = 500

# Deterministic order inside one repeatable-read transaction. OFFSET is
# intentionally bounded by MAX_SNAPSHOT_LIMIT, not an unbounded history walk.
HISTORY_PAGE_SQL = """
WITH page AS MATERIALIZED (
    SELECT id, classroom_id, snapshot, created_at
    FROM teaching_classmemory
    ORDER BY created_at DESC, id DESC LIMIT %s OFFSET %s
)
SELECT classroom_id,
       CASE WHEN octet_length(snapshot::text) <= %s THEN snapshot::text ELSE NULL END
FROM page
ORDER BY created_at DESC, id DESC
"""


def reconcile_history(total, read_page, read_resources, protected, *,
                      max_snapshots=DEFAULT_SNAPSHOT_LIMIT):
    if (type(total) is not int or total < 0 or type(max_snapshots) is not int
            or not 1 <= max_snapshots <= MAX_SNAPSHOT_LIMIT):
        raise ValueError("Invalid history coverage bounds.")
    target = min(total, max_snapshots)
    pairs = set()
    sampled = skipped = malformed = pages = 0
    while sampled < target:
        requested = min(PAGE_SIZE, target - sampled)
        rows = read_page(sampled, requested)
        pages += 1
        if len(rows) > requested:
            raise ValueError("History page exceeded requested bound.")
        for classroom, raw in rows:
            if (not isinstance(raw, str) or len(raw) > MAX_TEXT_BYTES
                    or len(raw.encode("utf-8")) > MAX_TEXT_BYTES):
                skipped += 1
                continue
            try:
                snapshot = json.loads(raw)
                refs, invalid = historical_ids(snapshot)
                # A snapshot without either known history collection cannot
                # establish reference coverage, even if other rows are valid.
                if isinstance(snapshot, dict) and not any(
                    field in snapshot for field in ("trace", "annotations")
                ):
                    invalid += 1
            except (ValueError, TypeError, RecursionError):
                skipped += 1
                continue
            malformed += invalid
            # Retain at most PAIR_LIMIT+1 unique pairs across all pages.
            # The extra pair proves overflow; do not claim an exact count.
            for ref in refs:
                if len(pairs) > PAIR_LIMIT:
                    break
                pairs.add((str(classroom), ref))
        sampled += len(rows)
        if len(rows) != requested:
            break
    complete = sampled == total
    report = compare_history_pairs(
        pairs, sampled, skipped, malformed, read_resources, protected,
        reference_limit=PAIR_LIMIT, partial=not complete,
    )
    return {
        **report,
        "total_snapshots": total,
        "all_snapshots_sampled": complete,
        "all_snapshot_rows_parsed": complete and not skipped and not malformed,
        "pages_read": pages,
        "snapshot_limit": max_snapshots,
        "snapshot_limit_exceeded": total > max_snapshots,
        "distinct_pair_count_exact": not report["reference_limit_exceeded"],
    }
