"""Read-only complete bounded reference check against a local private media root.

No storage writes, cloud requests or database changes. Intended for a verified
loopback development/restored PostgreSQL database, never a production tunnel.
The operator must stop all writers before invoking it. Only aggregate counts
leave the command; storage keys and account details are never printed.
"""
import argparse
import json
import os
import re
import sys

from scripts.keop_backup_media_inspect import canonical_name, MAX_MEMBERS
from scripts.keop_backup_verify import ROOT, SHA
from scripts.keop_media_cutover import source_root, inventory

LOCAL_NAMES = re.compile(r"kakshya(?:_dev|_local|_test|_restore_[0-9_]+)?\Z")


def reference_report(assets, legacy, files):
    counts = dict(asset_rows=0, legacy_rows=0, original_references=0,
                  derivative_references=0, missing=0, invalid=0,
                  size_mismatch=0, derivative_source_mismatch=0,
                  derivative_source_unverified=0)
    seen = set()

    def check(key, size=None):
        if not isinstance(key, str) or not key or key.startswith("./"):
            counts["invalid"] += 1
            return None
        try:
            canonical_name(key, False)
        except ValueError:
            counts["invalid"] += 1
            return None
        seen.add(key)
        item = files.get(key)
        if item is None:
            counts["missing"] += 1
            return None
        if size is not None and (type(size) is not int or size != item[0]):
            counts["size_mismatch"] += 1
        return item

    for original, derivative, size, source_digest in assets:
        counts["asset_rows"] += 1
        counts["original_references"] += 1
        if type(size) is not int or size <= 0:
            counts["invalid"] += 1
        original_item = check(original, size)
        if derivative:
            counts["derivative_references"] += 1
            check(derivative)
            if not isinstance(source_digest, str) or not SHA.fullmatch(source_digest):
                counts["derivative_source_unverified"] += 1
            elif original_item is not None and original_item[1] != source_digest:
                counts["derivative_source_mismatch"] += 1
        elif source_digest:
            counts["invalid"] += 1
    for key in legacy:
        counts["legacy_rows"] += 1
        check(key)
    if counts["asset_rows"] + counts["legacy_rows"] > MAX_MEMBERS:
        raise ValueError("Database reference budget exceeded.")
    problems = sum(counts[key] for key in ("missing", "invalid", "size_mismatch",
                                          "derivative_source_mismatch", "derivative_source_unverified"))
    return {
        "status": "PASS_REFERENCE_INTEGRITY_ONLY" if not problems and seen else "HOLD",
        "release_status": "HOLD", **counts,
        "distinct_referenced_keys": len(seen),
        "unreferenced_files_preserved": len(set(files) - seen),
        "not_verified": ["historical_backup_authenticity", "provider_persistence",
                         "provider_privacy", "application_restore"],
    }


def collect_local():
    # Check before importing Django/dotenv; do not infer credentials from the
    # host or connect to a default/remote database.
    if (os.environ.get("DJANGO_DEBUG") != "1"
            or os.environ.get("KAKSHYA_DATABASE_BACKEND") != "postgresql"
            or os.environ.get("POSTGRES_HOST") not in {"127.0.0.1", "localhost", "::1"}
            or not LOCAL_NAMES.fullmatch(os.environ.get("POSTGRES_DB", ""))
            or os.environ.get("DJANGO_SETTINGS_MODULE", "kakshya.settings") != "kakshya.settings"):
        raise ValueError("Require explicit local PostgreSQL settings.")
    sys.path.insert(0, str(ROOT / "backend"))
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "kakshya.settings")
    import django
    django.setup()
    from django.db import connection, transaction
    from django.conf import settings
    if (not settings.DEBUG or len(settings.DATABASES) != 1
            or connection.vendor != "postgresql"
            or connection.settings_dict["HOST"] != os.environ["POSTGRES_HOST"]
            or connection.settings_dict["NAME"] != os.environ["POSTGRES_DB"]
            or connection.in_atomic_block or not connection.get_autocommit()):
        raise ValueError("Refusing unexpected database configuration.")
    try:
        with transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
                cursor.execute("SET LOCAL statement_timeout = '10s'")
                cursor.execute("SET LOCAL lock_timeout = '1s'")
                cursor.execute("""
                    SELECT file, rendered_pdf, size_bytes, rendered_pdf_source_sha256
                    FROM classrooms_resourceasset LIMIT %s
                """, [MAX_MEMBERS + 1])
                assets = cursor.fetchall()
                cursor.execute("""
                    SELECT storage_key FROM classrooms_resource
                    WHERE (storage_key IS NOT NULL AND storage_key <> '')
                       OR (asset_id IS NULL AND kind <> 'link') LIMIT %s
                """, [MAX_MEMBERS + 1])
                legacy = [row[0] for row in cursor.fetchall()]
        if len(assets) + len(legacy) > MAX_MEMBERS:
            raise ValueError("Database reference budget exceeded.")
        return assets, legacy
    finally:
        connection.close()


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--media-root", required=True)
    parser.add_argument("--confirm-local-quiesced", action="store_true")
    args = parser.parse_args(argv)
    try:
        if not args.confirm_local_quiesced:
            raise ValueError("Confirm local target and stop all writers.")
        root = source_root(args.media_root)
        observed = inventory(root)
        assets, legacy = collect_local()
        if inventory(root) != observed:
            raise ValueError("Media changed during reference verification.")
        report = reference_report(assets, legacy, observed[1])
    except Exception:
        # Never emit Django/provider exception text or private paths.
        print(json.dumps({"status": "HOLD", "release_status": "HOLD",
                          "detail": "Reference check unavailable; review the local target and media privately."}),
              file=sys.stderr)
        return 2
    print(json.dumps(report, indent=2))
    return 0 if report["status"] == "PASS_REFERENCE_INTEGRITY_ONLY" else 2


if __name__ == "__main__":
    raise SystemExit(main())
