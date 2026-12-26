"""Explicit production image settings; not used by local manage.py."""
from django.core.exceptions import ImproperlyConfigured
from .settings import *  # noqa: F403,F401
from .storage_boundary import validate_private_media_path

if DEBUG:
    raise ImproperlyConfigured("Production image requires DJANGO_DEBUG=0.")

ROOT_URLCONF = "kakshya.urls_production"
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
# A local private media directory must never overlap the served static tree.
if storage_backend == "local":
    validate_private_media_path(MEDIA_ROOT, STATIC_ROOT)
MIDDLEWARE = list(MIDDLEWARE)
MIDDLEWARE.insert(
    MIDDLEWARE.index("django.middleware.security.SecurityMiddleware") + 1,
    "whitenoise.middleware.WhiteNoiseMiddleware",
)
STORAGES = {**STORAGES, "staticfiles": {
    "BACKEND": "whitenoise.storage.CompressedStaticFilesStorage",
}}
WHITENOISE_AUTOREFRESH = False
WHITENOISE_USE_FINDERS = False
# Only this minimal liveness route is exempt from HTTPS redirect for an
# internal platform probe. No auth, database or private file status exposed.
SECURE_REDIRECT_EXEMPT = [r"^healthz$"]
