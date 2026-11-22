"""Fail-closed settings for disposable Windows/Linux local PostgreSQL tests.

Used only with DJANGO_SETTINGS_MODULE=kakshya.settings_local_test.
Never use this module to run a persistent Django server or against production.
"""

import os
import re

from django.core.exceptions import ImproperlyConfigured

from .settings import *  # noqa: F401,F403


database = DATABASES["default"]
host = str(database.get("HOST", "")).strip().lower()
source_name = str(database.get("NAME", "")).strip().lower()
test_name = os.environ.get("KAKSHYA_LOCAL_TEST_DB_NAME", "").strip()

if database.get("ENGINE") != "django.db.backends.postgresql":
    raise ImproperlyConfigured("Local integration tests require native PostgreSQL, not SQLite.")

if host not in {"127.0.0.1", "localhost", "::1"}:
    raise ImproperlyConfigured(
        "Refusing a non-loopback PostgreSQL host for local tests. "
        "Check POSTGRES_HOST and do not use a production tunnel."
    )

if source_name not in {"kakshya", "kakshya_dev", "kakshya_local"}:
    raise ImproperlyConfigured(
        "Local tests require the known development database name "
        "(kakshya, kakshya_dev, or kakshya_local)."
    )

if not re.fullmatch(r"test_kakshya_local_[0-9a-f]{32}", test_name):
    raise ImproperlyConfigured(
        "Set a fresh unique KAKSHYA_LOCAL_TEST_DB_NAME using the Windows "
        "local verification script. Refusing to select a pre-existing database."
    )

if os.environ.get("KAKSHYA_REDIS_URL", "").strip():
    raise ImproperlyConfigured(
        "Local tests must not connect to Redis from backend/.env. "
        "Clear KAKSHYA_REDIS_URL for this process."
    )

if os.environ.get("KAKSHYA_STORAGE_BACKEND", "local").strip().lower() != "local":
    raise ImproperlyConfigured("Local tests must use local file storage only.")

DATABASES["default"] = {
    **database,
    "CONN_MAX_AGE": 0,
    "TEST": {"NAME": test_name},
}
