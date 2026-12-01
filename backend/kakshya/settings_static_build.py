"""Static collection only, never a runtime settings module."""
from .settings_production import *  # noqa: F403,F401

# Fail if a future collection hook tries to use a database.
DATABASES = {"default": {"ENGINE": "django.db.backends.dummy"}}
