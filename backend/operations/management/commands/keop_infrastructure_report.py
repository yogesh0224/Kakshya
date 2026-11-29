"""Read-only KEOP infrastructure baseline; no credentials or identifiers."""
import json
from datetime import datetime, timezone

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import connection


def configuration(db):
    # Only allowlisted labels; never emit locations, DSNs, paths or settings dicts.
    cache = settings.CACHES.get("default", {}).get("BACKEND", "")
    storage = settings.STORAGES.get("default", {}).get("BACKEND", "")
    return {
        "database_backend": db.vendor if db.vendor in ("postgresql", "sqlite") else "other",
        "connection_max_age_seconds": db.settings_dict.get("CONN_MAX_AGE", 0),
        "connection_health_checks": bool(db.settings_dict.get("CONN_HEALTH_CHECKS", False)),
        "cache_backend": {
            "django.core.cache.backends.redis.RedisCache": "redis",
            "django.core.cache.backends.locmem.LocMemCache": "process-local",
            "django.core.cache.backends.dummy.DummyCache": "dummy",
        }.get(cache, "other"),
        "storage_backend": {
            "django.core.files.storage.FileSystemStorage": "local",
            "storages.backends.s3.S3Storage": "s3",
            "storages.backends.s3boto3.S3Boto3Storage": "s3",
        }.get(storage, "other"),
        "api_timing_enabled": bool(getattr(settings, "KAKSHYA_API_TIMING_LOG_ENABLED", False)),
        "classroom_lobby_enabled": bool(getattr(settings, "KAKSHYA_CLASSROOM_LOBBY_ENABLED", False)),
        "experimental_gates": {
            "checkpoint_delta": bool(getattr(settings, "KAKSHYA_BOARD_CHECKPOINT_DELTA_ENABLED", False)),
            "student_index_projection": bool(getattr(settings, "KAKSHYA_STUDENT_INDEX_SQL_PROJECTION_ENABLED", False)),
            "original_preview_memo": bool(getattr(settings, "KAKSHYA_ORIGINAL_PREVIEW_MEMO_ENABLED", False)),
        },
    }


DATABASE_SQL = """
SELECT pg_database_size(current_database()),
       current_setting('max_connections')::integer,
       numbackends, xact_commit, xact_rollback, blks_read, blks_hit,
       temp_files, temp_bytes, deadlocks, stats_reset
FROM pg_stat_database
WHERE datname = current_database()
"""

TABLE_SQL = """
SELECT CASE
    WHEN starts_with(relname, 'teaching_') THEN 'teaching'
    WHEN starts_with(relname, 'classroom_access_') THEN 'classroom_access'
    WHEN starts_with(relname, 'classrooms_') THEN 'classrooms'
    WHEN starts_with(relname, 'operations_') THEN 'operations'
    WHEN starts_with(relname, 'authenticate_') THEN 'authenticate'
    ELSE 'other'
END AS area,
COUNT(*), SUM(pg_total_relation_size(relid)),
SUM(n_live_tup), SUM(n_dead_tup)
FROM pg_stat_user_tables
GROUP BY 1
ORDER BY 1
"""


def postgres_baseline(db):
    if db.vendor != "postgresql":
        raise CommandError("--postgres requires the existing PostgreSQL configuration.")
    with db.cursor() as cursor:
        cursor.execute(DATABASE_SQL)
        row = cursor.fetchone()
        if row is None:
            raise CommandError("Current database statistics unavailable.")
        cursor.execute(TABLE_SQL)
        groups = cursor.fetchall()
    (database_bytes, max_connections, connections, commits, rollbacks,
     reads, hits, temp_files, temp_bytes, deadlocks, reset) = row
    # None means unavailable; do not silently convert missing counters to zero.
    def integer(value):
        return None if value is None else int(value)
    return {
        "database_bytes": integer(database_bytes),
        "cluster_max_connections": integer(max_connections),
        "current_database_connections": integer(connections),
        "stats_reset": reset.isoformat() if reset is not None else None,
        "cumulative": {
            "transactions_committed": integer(commits),
            "transactions_rolled_back": integer(rollbacks),
            "blocks_read": integer(reads),
            "buffer_hits": integer(hits),
            "temporary_files": integer(temp_files),
            "temporary_bytes": integer(temp_bytes),
            "deadlocks": integer(deadlocks),
        },
        "table_groups": [{
            "area": area, "tables": integer(count),
            "total_relation_bytes": integer(size),
            "estimated_live_rows": integer(live),
            "estimated_dead_rows": integer(dead),
        } for area, count, size, live, dead in groups],
    }


class Command(BaseCommand):
    help = "Sanitized configuration and optional existing PostgreSQL resource baseline (read only)."
    requires_system_checks = []

    def add_arguments(self, parser):
        parser.add_argument("--postgres", action="store_true",
                            help="Read aggregate statistics from the configured existing default database.")

    def handle(self, *args, **options):
        result = {
            "observed_at_utc": datetime.now(timezone.utc).isoformat(),
            "configuration": configuration(connection),
        }
        if options["postgres"]:
            result["postgres"] = postgres_baseline(connection)
        self.stdout.write(json.dumps(result, indent=2))
