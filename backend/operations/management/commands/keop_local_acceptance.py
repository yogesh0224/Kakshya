"""Consolidated diagnostics for the existing local PostgreSQL database only."""
import json
import os
from datetime import datetime, timezone

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from django.urls import Resolver404, resolve

from operations.keop_local_acceptance import (
    diagnostic_status, institution_status, local_postgres_config,
)
from .audit_institution_integrity import read_institution_integrity
from .keop_schema_readiness import inspect_schema
from .keop_teaching_integrity import inspect_teaching_integrity


class Command(BaseCommand):
    help = "Read-only local schema, teaching and institution diagnostics; never release approval."
    requires_system_checks = []
    requires_migrations_checks = False

    def add_arguments(self, parser):
        parser.add_argument("--confirmed-local-postgres", action="store_true")

    def handle(self, *args, **options):
        if not options["confirmed_local_postgres"]:
            raise CommandError("Privately confirm the existing local PostgreSQL target first; no tunnels or shared/production database.")
        if not local_postgres_config(settings.DATABASES["default"], os.environ):
            raise CommandError("Non-loopback PostgreSQL or connection override refused; no database query made.")

        report = {
            "observed_at_utc": datetime.now(timezone.utc).isoformat(),
            "checks": {key: "NOT_RUN" for key in ("configuration", "schema", "teaching", "institution")},
            "release_status": "HOLD",
            "scope": "Separate read-only diagnostic snapshots; not runtime, Redis, browser or release acceptance.",
        }
        checks = report["checks"]
        try:
            uuid = "00000000-0000-4000-8000-000000000001"
            try:
                view = resolve(f"/api/institutions/{uuid}/classes/{uuid}/class-shifts/").func.view_class
                route = view.__name__ == "ClassShiftListCreateView"
            except (Resolver404, AttributeError):
                route = False
            configuration = {
                "classroom_access_enabled": bool(settings.KAKSHYA_CLASSROOM_ACCESS_ENABLED),
                "classroom_lobby_enabled": bool(settings.KAKSHYA_CLASSROOM_LOBBY_ENABLED),
                "class_shift_route_registered": route,
            }
            report["configuration"] = configuration
            checks["configuration"] = "PASS" if all(configuration.values()) else "HOLD"
            if checks["configuration"] == "PASS":
                report["schema"] = inspect_schema(connection)
                checks["schema"] = report["schema"]["schema_presence_status"]
            if checks["schema"] == "PASS":
                report["teaching"] = inspect_teaching_integrity(100)
                checks["teaching"] = report["teaching"]["structural_status"]
                if connection.in_atomic_block or not connection.get_autocommit():
                    raise CommandError("Run outside an existing transaction.")
                with transaction.atomic():
                    with connection.cursor() as cursor:
                        cursor.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
                        cursor.execute("SET LOCAL statement_timeout = '5s'")
                        cursor.execute("SET LOCAL lock_timeout = '1s'")
                    report["institution"] = read_institution_integrity()
                checks["institution"] = institution_status(report["institution"])
        except Exception as exc:
            # Driver errors can include secrets or connection identity.
            report["error_type"] = type(exc).__name__
        finally:
            connection.close()
        report["local_diagnostic_status"] = (
            "HOLD" if "error_type" in report else diagnostic_status(checks)
        )
        self.stdout.write(json.dumps(report, indent=2))
        if report["local_diagnostic_status"] != "LOCAL_DIAGNOSTICS_PASS":
            raise CommandError("Local diagnostic gate requires review; no repair or release action performed.")
