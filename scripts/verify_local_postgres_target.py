"""Read-only guard before a native, disposable PostgreSQL Django test run.

Called by scripts/verify_local_windows.ps1 only after explicit owner consent.
The imported test-only settings reject remote PostgreSQL hosts and unsafe
database names. This program never creates or mutates a database.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path


def main() -> int:
    if os.environ.get("DJANGO_SETTINGS_MODULE") != "kakshya.settings_local_test":
        raise SystemExit(
            "Refusing preflight without explicit kakshya.settings_local_test."
        )

    backend_dir = Path(__file__).resolve().parent.parent / "backend"
    sys.path.insert(0, str(backend_dir))

    import django
    from django.db import connection

    django.setup()  # Config validation is in the fail-closed settings module.

    database = connection.settings_dict
    test_database = database["TEST"]["NAME"]

    print(
        "Local PostgreSQL:", database["HOST"], database["PORT"], database["NAME"],
        flush=True,
    )
    print("Disposable test DB:", test_database, flush=True)

    # Queries only the existing development connection; never runs migrations.
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT 1 FROM pg_database WHERE datname = %s",
            [test_database],
        )
        if cursor.fetchone() is not None:
            raise SystemExit(
                "Refusing test run: disposable test database name already exists."
            )

    print("PASS: unique disposable test database does not already exist.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
