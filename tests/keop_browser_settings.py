"""Explicitly disposable browser-server settings; never use for deployment."""
import os
import re
import sys
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured

if (os.environ.get("KAKSHYA_DISPOSABLE_BROWSER_DB") != "1"
        or Path(sys.argv[0]).name != "manage.py"
        or len(sys.argv) < 2
        or sys.argv[1] != "runserver"):
    raise ImproperlyConfigured("Browser settings require explicit disposable runserver opt-in.")

from kakshya.settings import *  # noqa: F401,F403,E402

database = DATABASES["default"]
host = str(database.get("HOST", ""))
name = str(database.get("NAME", ""))
ci_target = host == "127.0.0.1" and name == "kakshya_test"
docker_target = (re.fullmatch(r"keop-\d+-\d+-pg", host)
                 and re.fullmatch(r"keop_(?:browser|final)_\d+_\d+", name))
if (len(DATABASES) != 1
        or database.get("ENGINE") != "django.db.backends.postgresql"
        or not (ci_target or docker_target)):
    raise ImproperlyConfigured("Require the isolated browser PostgreSQL target.")

# Django's threaded development server is not a production worker pool.
# Its request threads must not retain PostgreSQL connections across requests.
DATABASES = {"default": {**database, "CONN_MAX_AGE": 0}}

# Keep DEBUG off, but make server exceptions visible in disposable logs.
LOGGING = {
    **LOGGING,
    "handlers": {
        **LOGGING["handlers"],
        "browser_error_console": {"class": "logging.StreamHandler", "level": "ERROR"},
    },
    "loggers": {
        **LOGGING["loggers"],
        "django.request": {
            "handlers": ["browser_error_console"],
            "level": "ERROR",
            "propagate": False,
        },
    },
}
