"""Read-only diagnosis for the classroom coordinator endpoint.

No migrations, database creation or writes. Database table inspection is
opt-in via --check-schema and uses only Django's schema introspection.
This inspects the settings of *this command*, not an already-running server.
"""
import argparse
import os
import sys
from pathlib import Path


def readiness(access_enabled, lobby_enabled, route_exists, missing_tables=None):
    """Return actionable, non-secret status messages."""
    problems = []
    if not route_exists:
        problems.append("Class-shifts route is missing: run Django from the matching integration branch.")
    if not access_enabled:
        problems.append("Coordinator API is off: KAKSHYA_CLASSROOM_ACCESS_ENABLED=1 is required.")
    if not lobby_enabled:
        problems.append("Shared-board lobby is off: KAKSHYA_CLASSROOM_LOBBY_ENABLED=1 is required.")
    if missing_tables:
        problems.append("Classroom tables missing: use reviewed migrations on a disposable database or verified clone only.")
    return problems


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check-schema", action="store_true",
        help="Opt-in read-only database table check (never migrates or writes).",
    )
    args = parser.parse_args(argv)

    root = Path(__file__).resolve().parents[1]
    sys.path.insert(0, str(root / "backend"))
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "kakshya.settings")
    try:
        import django
        django.setup()
        from django.conf import settings
        from django.urls import Resolver404, resolve
        from django.apps import apps
    except Exception as exc:
        print("Cannot load Django settings:", str(exc))
        print("Check the local virtual environment and backend/.env before starting Django.")
        return 2

    access = bool(settings.KAKSHYA_CLASSROOM_ACCESS_ENABLED)
    lobby = bool(settings.KAKSHYA_CLASSROOM_LOBBY_ENABLED)
    uuid = "00000000-0000-4000-8000-000000000001"
    url = f"/api/institutions/{uuid}/classes/{uuid}/class-shifts/"
    try:
        match = resolve(url)
        route_exists = getattr(match.func, "view_class", None).__name__ == "ClassShiftListCreateView"
    except (Resolver404, AttributeError):
        route_exists = False

    print("Classroom API diagnostic — no settings changed")
    print("Django source:", settings.BASE_DIR)
    print("Database engine:", settings.DATABASES["default"]["ENGINE"])
    print("DEBUG:", "on" if settings.DEBUG else "off")
    print("Coordinator feature:", "on" if access else "off")
    print("Class lobby feature:", "on" if lobby else "off")
    print("Class-shifts route:", "registered" if route_exists else "missing")

    missing_tables = None
    if args.check_schema:
        # This executes read-only introspection SQL against the configured
        # database. It never invokes migrations, creates tables or fixtures.
        from django.db import connection
        models = tuple(apps.get_app_config("classroom_access").get_models())
        expected = {model._meta.db_table for model in models}
        try:
            found = set(connection.introspection.table_names())
            missing_tables = sorted(expected - found)
            print("Classroom DB tables:", "present" if not missing_tables else
                  f"{len(missing_tables)} missing")
            if missing_tables:
                print("Missing table names:", ", ".join(missing_tables))
        except Exception as exc:
            print("Read-only schema inspection could not connect:", type(exc).__name__)
            return 3
        finally:
            connection.close()
    else:
        print("Database tables: not checked (use --check-schema for a read-only check)")

    problems = readiness(access, lobby, route_exists, missing_tables)
    if problems:
        print("\nTo resolve:")
        for message in problems:
            print("-", message)
        print("Never apply migrations to your existing PostgreSQL without an approved backup and clone.")
        return 1

    print("\nConfiguration looks ready for a local test.")
    print("This command does not verify the running server. Restart Django after environment changes.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
