"""Disposable native PostgreSQL test settings. Never serve a web app with these."""
import os
import re
import sys
from pathlib import Path
from tempfile import gettempdir
from django.core.exceptions import ImproperlyConfigured

# Only explicit verification and test commands may load this module.
if not (Path(sys.argv[0]).name == "verify_local_postgres_target.py"
        or (Path(sys.argv[0]).name == "manage.py" and len(sys.argv) > 1
            and sys.argv[1] in {"test", "makemigrations", "check"})):
    raise ImproperlyConfigured("Disposable test settings cannot serve a persistent application.")

test_name = os.environ.get("KAKSHYA_LOCAL_TEST_DB_NAME", "")
if not re.fullmatch(r"test_kakshya_local_[0-9a-f]{32}", test_name):
    raise ImproperlyConfigured("A fresh unique test database name is required.")
suffix = test_name.rsplit("_", 1)[1]
media = Path(gettempdir()) / ("kakshya-test-media-" + suffix)
if not media.is_dir() or media.is_symlink() or media.resolve() != media:
    raise ImproperlyConfigured("Create a fresh local temporary media directory with the wrapper.")

# Override before base settings loads dotenv. Never inherit remote cache,
# storage, SMTP or the production signing key in a test process.
os.environ.update({
    "DJANGO_DEBUG": "1",
    "DJANGO_SECRET_KEY": "isolated-test-only-" + suffix,
    "KAKSHYA_REDIS_URL": "",
    "KAKSHYA_EDGE_SECRET": "",
    "KAKSHYA_STORAGE_BACKEND": "local",
    "KAKSHYA_MEDIA_ROOT": str(media),
    "DJANGO_EMAIL_BACKEND": "django.core.mail.backends.locmem.EmailBackend",
    "EMAIL_USE_TLS": "0", "EMAIL_USE_SSL": "0",
    "KAKSHYA_CLASS_PIN_PEPPER": "isolated-test-only-" + suffix,
})
from .settings import *  # noqa: F401,F403

database = DATABASES["default"]
if (database.get("ENGINE") != "django.db.backends.postgresql"
        or str(database.get("HOST", "")).strip().lower() not in {"127.0.0.1", "localhost", "::1"}
        or database.get("NAME") not in {"kakshya", "kakshya_dev", "kakshya_local"}):
    raise ImproperlyConfigured("Require native loopback PostgreSQL and a known development database; no tunnels.")
if len(DATABASES) != 1:
    raise ImproperlyConfigured("Unexpected additional database alias.")
DATABASES["default"] = {**database, "CONN_MAX_AGE": 0, "TEST": {"NAME": test_name}}
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache",
                      "LOCATION": test_name}}
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
TEST_RUNNER = "kakshya.local_test_runner.DisposablePostgresRunner"
