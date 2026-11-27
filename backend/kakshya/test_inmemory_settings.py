"""Opt-in, ephemeral settings for local Django API tests.

Usage:
    python backend/manage.py test teaching.test_payload_limits --settings=kakshya.test_inmemory_settings

This module deliberately refuses non-test management commands, never connects
to the configured PostgreSQL/SQLite application database, never uses the
production Redis cache or S3 bucket, and deletes its temporary media directory
at process exit. SQLite cannot verify PostgreSQL row-lock/race behavior.
"""
import atexit
import sys
import tempfile

from django.core.exceptions import ImproperlyConfigured

# Do not allow runserver, shell, migrate, flush, or other commands with these
# throwaway settings. Django's test runner is the only supported entry point.
if len(sys.argv) < 2 or sys.argv[1] != "test":
    raise ImproperlyConfigured(
        "kakshya.test_inmemory_settings is only for 'manage.py test'. "
        "Use kakshya.settings for your real Kakshya database."
    )

from .settings import *  # noqa: F401,F403,E402

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": ":memory:",
        "TEST": {"NAME": ":memory:"},
    },
}
# An explicit in-process cache prevents a local test from touching a Redis
# service that also serves a real school backend.
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "kakshya-ephemeral-api-test-cache",
    },
}
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"

# Isolate uploads/conversions from both the local MEDIA_ROOT and a configured
# S3 bucket. The filesystem directory exists only for this Python process.
_TEST_MEDIA = tempfile.TemporaryDirectory(prefix="kakshya-django-tests-")
atexit.register(_TEST_MEDIA.cleanup)
MEDIA_ROOT = _TEST_MEDIA.name
STORAGES = {
    "default": {
        "BACKEND": "django.core.files.storage.FileSystemStorage",
    },
    "staticfiles": {
        "BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage",
    },
}
