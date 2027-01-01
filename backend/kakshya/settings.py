import os
import re
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured

from .school_policy import addresses as school_addresses
from .redis_policy import supported_redis_url, redis_options


BASE_DIR = Path(__file__).resolve().parent.parent

try:
    from dotenv import load_dotenv

    load_dotenv(BASE_DIR / ".env")
except ImportError:
    pass


def env_list(name, default=""):
    value = os.environ.get(name, default)
    return [item.strip() for item in value.split(",") if item.strip()]


# Debug must be explicitly opted into for local development via backend/.env.
DEBUG = os.environ.get("DJANGO_DEBUG", "0") == "1"
configured_secret = os.environ.get("DJANGO_SECRET_KEY", "").strip()
if not DEBUG and configured_secret in {"", "dev-only-change-me", "replace-me"}:
    raise ImproperlyConfigured(
        "Set a unique DJANGO_SECRET_KEY before starting Django with DJANGO_DEBUG=0."
    )
SECRET_KEY = configured_secret or "dev-only-change-me"
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1")

# Keep localhost and 127.0.0.1 development origins distinct. Never widen
# trusted production origins; each production origin must be configured.
def with_local_dev_origins(origins, debug=False):
    if not debug:
        return origins
    return list(dict.fromkeys([
        *origins,
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]))


INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "authenticate.apps.AuthenticateConfig",
    "classrooms.apps.ClassroomsConfig",
    "teaching.apps.TeachingConfig",
    "operations.apps.OperationsConfig",
    "classroom_access.apps.ClassroomAccessConfig",
]

KAKSHYA_ACTIVE_POLL_SLOTS = int(os.environ.get("KAKSHYA_ACTIVE_POLL_SLOTS", "0"))
if KAKSHYA_ACTIVE_POLL_SLOTS < 0:
    raise ImproperlyConfigured("KAKSHYA_ACTIVE_POLL_SLOTS cannot be negative")

MIDDLEWARE = [
    "authenticate.middleware.AuthNoStoreMiddleware",
    "kakshya.security_events.SecurityEventMiddleware",
    "kakshya.api_timing.ApiTimingMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "authenticate.middleware.TrustedEdgeIdentityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "classrooms.upload_boundary.LibraryUploadBoundaryMiddleware",
    "kakshya.availability.ActivePollLimit",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "authenticate.middleware.AbsoluteAccountSessionMiddleware",
    "authenticate.middleware.RequirePasswordChangeMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

# Security event logging is opt-in until log retention and alerts are configured.
KAKSHYA_SECURITY_LOG_ENABLED = os.environ.get("KAKSHYA_SECURITY_LOG_ENABLED", "0") == "1"

# Opt-in low-cardinality API telemetry: timings/status only, no user identifiers.
KAKSHYA_API_TIMING_LOG_ENABLED = os.environ.get("KAKSHYA_API_TIMING_LOG", "0") == "1"
# Additional per-request SQL execution accounting is separately opt-in.
KAKSHYA_API_BENCHMARK_SQL_ENABLED = os.environ.get("KAKSHYA_API_BENCHMARK_SQL", "0") == "1"
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "security_json": {"format": "%(message)s"},
        "api_timing": {"format": "%(asctime)s %(levelname)s %(message)s"},
    },
    "handlers": {
        "security_console": {"class": "logging.StreamHandler", "formatter": "security_json"},
        "api_timing_console": {
            "class": "logging.StreamHandler",
            "formatter": "api_timing",
        },
    },
    "loggers": {
        "kakshya.security": {"handlers": ["security_console"], "level": "INFO", "propagate": False},
        "kakshya.api_timing": {
            "handlers": ["api_timing_console"],
            "level": "INFO",
            "propagate": False,
        },
    },
}

ROOT_URLCONF = "kakshya.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "kakshya.wsgi.application"
ASGI_APPLICATION = "kakshya.asgi.application"

DATABASE_BACKEND = os.environ.get("KAKSHYA_DATABASE_BACKEND", "postgresql").lower()

if DATABASE_BACKEND == "sqlite":
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / os.environ.get("KAKSHYA_SQLITE_NAME", "db.sqlite3"),
        }
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": os.environ.get("POSTGRES_DB", "kakshya"),
            "USER": os.environ.get("POSTGRES_USER", "kakshya"),
            "PASSWORD": os.environ.get("POSTGRES_PASSWORD", "kakshya"),
            "HOST": os.environ.get("POSTGRES_HOST", "127.0.0.1"),
            "PORT": os.environ.get("POSTGRES_PORT", "5432"),
            "CONN_MAX_AGE": 60,
        }
    }

# Optional shared cache for multi-worker production deployments. DRF scoped
# throttles use Django's "default" cache and otherwise fall back to the
# per-process local-memory cache, which is unsuitable for distributed limits.
redis_url = os.environ.get("KAKSHYA_REDIS_URL", "").strip()
if redis_url:
    if not supported_redis_url(redis_url):
        raise ImproperlyConfigured(
            "KAKSHYA_REDIS_URL must be a single Redis TCP URL without query overrides."
        )
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.redis.RedisCache",
            "LOCATION": redis_url,
            "OPTIONS": redis_options(),
        },
    }


PASSWORD_RESET_TIMEOUT = 1800

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"

# Institution classroom-access backend is an opt-in staging feature. Class
# accounts and four-digit PINs do not grant teaching access until the separately
# reviewed shift activation/scoped grant flow exists.
# Do not switch existing self-created institutions without reviewing current
# memberships. When enabled, new non-staff institutions require operator review.
KAKSHYA_INSTITUTION_REVIEW_ONLY = os.environ.get(
    "KAKSHYA_INSTITUTION_REVIEW_ONLY", "0"
) == "1"

KAKSHYA_CLASSROOM_ACCESS_ENABLED = os.environ.get(
    "KAKSHYA_CLASSROOM_ACCESS_ENABLED", "0"
) == "1"
# Default OFF until an isolated / owner-approved schema has migration 0008.
# Leaving this off keeps existing PostgreSQL users/rooms usable when 0008 is absent.
KAKSHYA_WEEKLY_DAY_OVERRIDES_ENABLED = os.environ.get(
    "KAKSHYA_WEEKLY_DAY_OVERRIDES_ENABLED", "0"
) == "1"
# Class login / QR approval use a second explicit rollout gate. They do not
# enable teaching PIN redemption or access to existing teaching APIs.
KAKSHYA_CLASSROOM_LOBBY_ENABLED = os.environ.get(
    "KAKSHYA_CLASSROOM_LOBBY_ENABLED", "0"
) == "1"
if KAKSHYA_CLASSROOM_LOBBY_ENABLED and not KAKSHYA_CLASSROOM_ACCESS_ENABLED:
    raise ImproperlyConfigured(
        "Classroom lobby requires KAKSHYA_CLASSROOM_ACCESS_ENABLED=1."
    )
# The cache URL is read above, but the lobby flag is only defined here.
# Keep this safety guard after both declarations so default startup works.
if KAKSHYA_CLASSROOM_LOBBY_ENABLED and not DEBUG and not redis_url:
    raise ImproperlyConfigured(
        "Classroom login requires a shared KAKSHYA_REDIS_URL for rate limits "
        "when enabled outside DEBUG."
    )
# A separate high-entropy production pepper is recommended for tiny 4-digit
# PIN verifiers. Never expose it in browser builds or source control.
KAKSHYA_CLASS_PIN_PEPPER = os.environ.get("KAKSHYA_CLASS_PIN_PEPPER", "")
if KAKSHYA_CLASSROOM_ACCESS_ENABLED and not DEBUG and len(KAKSHYA_CLASS_PIN_PEPPER) < 32:
    raise ImproperlyConfigured(
        "KAKSHYA_CLASS_PIN_PEPPER must be set to a separate random 32+ character "
        "secret before enabling institution classroom access outside DEBUG."
    )

USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
configured_media_root = (
    os.environ.get("KAKSHYA_MEDIA_ROOT", "").strip()
    or os.environ.get("RAILWAY_VOLUME_MOUNT_PATH", "").strip()
)
if configured_media_root:
    MEDIA_ROOT = Path(configured_media_root).expanduser()
    if not MEDIA_ROOT.is_absolute():
        MEDIA_ROOT = BASE_DIR / MEDIA_ROOT
else:
    MEDIA_ROOT = BASE_DIR / "media"
MEDIA_URL = "/media/"
KAKSHYA_MAX_UPLOAD_BYTES = int(os.environ.get("KAKSHYA_MAX_UPLOAD_BYTES", 25 * 1024 * 1024))
if KAKSHYA_MAX_UPLOAD_BYTES < 1:
    raise ImproperlyConfigured("KAKSHYA_MAX_UPLOAD_BYTES must be positive.")
KAKSHYA_TEACHER_ASSET_QUOTA_BYTES = int(
    os.environ.get("KAKSHYA_TEACHER_ASSET_QUOTA_BYTES", 2 * 1024 * 1024 * 1024)
)
if KAKSHYA_TEACHER_ASSET_QUOTA_BYTES < 1:
    raise ImproperlyConfigured("KAKSHYA_TEACHER_ASSET_QUOTA_BYTES must be positive.")
KAKSHYA_PDF_MAX_PREVIEW_PAGES = int(os.environ.get("KAKSHYA_PDF_MAX_PREVIEW_PAGES", 400))
KAKSHYA_PPTX_MAX_ENTRIES = int(os.environ.get("KAKSHYA_PPTX_MAX_ENTRIES", 1500))
KAKSHYA_PPTX_MAX_SLIDES = int(os.environ.get("KAKSHYA_PPTX_MAX_SLIDES", 300))
KAKSHYA_PPTX_MAX_XML_BYTES = int(os.environ.get("KAKSHYA_PPTX_MAX_XML_BYTES", 4 * 1024 * 1024))
KAKSHYA_PPTX_MAX_MEMBER_BYTES = int(os.environ.get("KAKSHYA_PPTX_MAX_MEMBER_BYTES", 25 * 1024 * 1024))
KAKSHYA_PPTX_MAX_MEDIA_BYTES = int(os.environ.get("KAKSHYA_PPTX_MAX_MEDIA_BYTES", 12 * 1024 * 1024))
KAKSHYA_PPTX_MAX_UNCOMPRESSED_BYTES = int(
    os.environ.get("KAKSHYA_PPTX_MAX_UNCOMPRESSED_BYTES", 100 * 1024 * 1024)
)
KAKSHYA_PPTX_MAX_RATIO = int(os.environ.get("KAKSHYA_PPTX_MAX_RATIO", 500))

STORAGES = {
    "default": {
        "BACKEND": "django.core.files.storage.FileSystemStorage",
        "OPTIONS": {"file_permissions_mode": 0o600, "directory_permissions_mode": 0o700},
    },
    "staticfiles": {
        "BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage",
    },
}

# Unsupported backend names must not silently fall back to local filesystem
# uploads in production. This configuration does not make buckets private:
# the bucket policy, ACLs, public access block and CDN must be audited.
storage_backend = (os.environ.get("KAKSHYA_STORAGE_BACKEND") or "local").strip().lower()
if storage_backend not in {"local", "s3"}:
    raise ImproperlyConfigured(
        "KAKSHYA_STORAGE_BACKEND must be either 'local' or 's3'."
    )
if storage_backend == "s3":
    if not os.environ.get("AWS_STORAGE_BUCKET_NAME", "").strip():
        raise ImproperlyConfigured(
            "AWS_STORAGE_BUCKET_NAME is required for S3-compatible private storage."
        )
    STORAGES["default"] = {
        "BACKEND": "storages.backends.s3.S3Storage",
        "OPTIONS": {
            "bucket_name": os.environ.get("AWS_STORAGE_BUCKET_NAME", ""),
            "region_name": os.environ.get("AWS_S3_REGION_NAME") or None,
            "endpoint_url": os.environ.get("AWS_S3_ENDPOINT_URL") or None,
            "access_key": os.environ.get("AWS_ACCESS_KEY_ID") or None,
            "secret_key": os.environ.get("AWS_SECRET_ACCESS_KEY") or None,
            "default_acl": None,
            "querystring_auth": True,
            "file_overwrite": False,
            "object_parameters": {"CacheControl": "private, no-store"},
        },
    }

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
AUTH_USER_MODEL = "authenticate.User"

CORS_ALLOWED_ORIGINS = with_local_dev_origins(
    env_list("CORS_ALLOWED_ORIGINS", "https://kakshyaa.com"), DEBUG
)
CORS_ALLOW_CREDENTIALS = True
# Django accepts same-origin admin POSTs using the current Host.
# Trust cross-origin frontends only when configured; do not implicitly trust
# a separate Railway deployment on every environment.
CSRF_TRUSTED_ORIGINS = with_local_dev_origins(
    env_list("CSRF_TRUSTED_ORIGINS", "https://kakshyaa.com"), DEBUG
)

# Full account sessions are bounded even if a shared computer is abandoned.
# A 12-hour absolute lifetime supports a teaching day without per-class
# login. Classroom-device sessions need a separate, shorter policy later.
SESSION_COOKIE_AGE = int(os.environ.get("KAKSHYA_SESSION_TTL_SECONDS", "43200"))
if not 900 <= SESSION_COOKIE_AGE <= 604800:
    raise ImproperlyConfigured(
        "KAKSHYA_SESSION_TTL_SECONDS must be 900 to 604800 seconds."
    )
SESSION_SAVE_EVERY_REQUEST = False
SESSION_COOKIE_HTTPONLY = True
# Local HTTP development remains possible, but secure deployment is the default
# whenever DEBUG is disabled. Explicit HTTP overrides are only for isolated CI.
secure_cookies = os.environ.get("DJANGO_SECURE_COOKIES", "0" if DEBUG else "1") == "1"
# The SPA and API are deployed on separate Render hostnames. Browsers treat
# those requests as cross-site, so the session and CSRF cookies must be sent
# on credentialed fetches. SameSite=None requires Secure, so honor explicit
# insecure overrides by keeping those cookies on Lax.
COOKIE_SAMESITE = "None" if secure_cookies and not DEBUG else "Lax"
SESSION_COOKIE_SAMESITE = COOKIE_SAMESITE
CSRF_COOKIE_SAMESITE = COOKIE_SAMESITE
SESSION_COOKIE_SECURE = secure_cookies
CSRF_COOKIE_SECURE = secure_cookies
SECURE_SSL_REDIRECT = os.environ.get(
    "DJANGO_SECURE_SSL_REDIRECT", "0" if DEBUG else "1"
) == "1"
SECURE_HSTS_SECONDS = int(
    os.environ.get("DJANGO_SECURE_HSTS_SECONDS", "0" if DEBUG else "3600")
)
SECURE_HSTS_INCLUDE_SUBDOMAINS = (
    os.environ.get("DJANGO_SECURE_HSTS_INCLUDE_SUBDOMAINS", "0") == "1"
)
SECURE_HSTS_PRELOAD = os.environ.get("DJANGO_SECURE_HSTS_PRELOAD", "0") == "1"
# Only enable this behind a trusted reverse proxy which strips client-supplied
# X-Forwarded-Proto and sets it from the actual incoming TLS connection.
if os.environ.get("DJANGO_TRUST_PROXY_SSL_HEADER", "0") == "1":
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

FRONTEND_ORIGIN = os.environ.get("FRONTEND_ORIGIN", "https://kakshyaa.com")
KAKSHYA_EMAIL_VERIFICATION_TTL_SECONDS = int(os.environ.get("KAKSHYA_EMAIL_VERIFICATION_TTL_SECONDS", 1800))
KAKSHYA_EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS = int(os.environ.get("KAKSHYA_EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS", 120))
EMAIL_BACKEND = os.environ.get(
    "DJANGO_EMAIL_BACKEND",
    "django.core.mail.backends.console.EmailBackend",
)
# Railway Hobby blocks outbound SMTP. Production can use the Resend HTTPS
# backend below while keeping Django's existing send_mail calls unchanged.
RESEND_API_KEY = os.environ.get("RESEND_API_KEY", "")
EMAIL_HOST = os.environ.get("EMAIL_HOST", "")
EMAIL_PORT = int(os.environ.get("EMAIL_PORT", "587"))
EMAIL_HOST_USER = os.environ.get("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = os.environ.get("EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = os.environ.get("EMAIL_USE_TLS", "1") == "1"
EMAIL_USE_SSL = os.environ.get("EMAIL_USE_SSL", "0") == "1"
EMAIL_TIMEOUT = int(os.environ.get("EMAIL_TIMEOUT", "15"))
if EMAIL_USE_TLS and EMAIL_USE_SSL:
    raise ImproperlyConfigured("Choose EMAIL_USE_TLS or EMAIL_USE_SSL, never both.")
if EMAIL_BACKEND == "django.core.mail.backends.smtp.EmailBackend":
    if not EMAIL_HOST or not EMAIL_HOST_USER or not EMAIL_HOST_PASSWORD:
        raise ImproperlyConfigured(
            "SMTP delivery requires EMAIL_HOST, EMAIL_HOST_USER and EMAIL_HOST_PASSWORD."
        )
# Administrator-maintained optional blocklist of known throwaway mailbox
# domains. Keep false positives low; email verification is still required.
KAKSHYA_EMAIL_BLOCKED_DOMAINS = frozenset(
    domain.lower().rstrip(".") for domain in env_list("KAKSHYA_EMAIL_BLOCKED_DOMAINS")
)
DEFAULT_FROM_EMAIL = os.environ.get(
    "DEFAULT_FROM_EMAIL",
    "Kakshya <no-reply@kakshya.local>",
)

# Per-IP limits on anonymous authentication endpoints. For a multi-worker
# deployment use a shared Django cache, not the default per-process LocMemCache.
# Rate limits are an abuse mitigation, not a substitute for edge controls.
# A server-only shared secret, never a VITE_ variable. The Pages function
# overwrites caller-supplied identity headers. Empty disables proxy identity.
KAKSHYA_EDGE_SECRET = os.environ.get("KAKSHYA_EDGE_SECRET", "")
if KAKSHYA_EDGE_SECRET and not re.fullmatch(r"[A-Za-z0-9_-]{32,128}", KAKSHYA_EDGE_SECRET):
    raise ImproperlyConfigured("KAKSHYA_EDGE_SECRET must be a random URL-safe 32-128 character secret.")

# Google login is opt-in. Credentials belong only in backend environment variables.
KAKSHYA_GOOGLE_AUTH_ENABLED = os.environ.get("KAKSHYA_GOOGLE_AUTH_ENABLED", "0") == "1"
KAKSHYA_GOOGLE_CLIENT_ID = os.environ.get("KAKSHYA_GOOGLE_CLIENT_ID", "").strip()
KAKSHYA_GOOGLE_CLIENT_SECRET = os.environ.get("KAKSHYA_GOOGLE_CLIENT_SECRET", "").strip()
KAKSHYA_GOOGLE_REDIRECT_URI = os.environ.get("KAKSHYA_GOOGLE_REDIRECT_URI", "").strip()

REST_FRAMEWORK = {
    # Never trust an arbitrary X-Forwarded-For chain. TrustedEdgeIdentityMiddleware
    # resolves the authenticated edge identity before DRF and board limits run.
    "NUM_PROXIES": 0,
    "DEFAULT_THROTTLE_RATES": {
        "auth_google_start": os.environ.get("KAKSHYA_GOOGLE_START_RATE", "15/min"),
        "auth_google_callback": os.environ.get("KAKSHYA_GOOGLE_CALLBACK_RATE", "20/min"),
        "auth_login": os.environ.get("KAKSHYA_AUTH_LOGIN_RATE", "60/min"),
        "auth_email_verification_resend": os.environ.get("KAKSHYA_EMAIL_VERIFICATION_RESEND_RATE", "5/hour"),
        "auth_email_verification_confirm": os.environ.get("KAKSHYA_EMAIL_VERIFICATION_CONFIRM_RATE", "20/hour"),
        "auth_registration": os.environ.get("KAKSHYA_AUTH_REGISTRATION_RATE", "30/hour"),
        "auth_change_password": os.environ.get("KAKSHYA_AUTH_CHANGE_PASSWORD_RATE", "12/min"),
        "auth_password_reset": os.environ.get("KAKSHYA_AUTH_PASSWORD_RESET_RATE", "10/hour"),
        "auth_password_reset_confirm": os.environ.get("KAKSHYA_AUTH_RESET_CONFIRM_RATE", "30/hour"),
        "class_lookup": os.environ.get("KAKSHYA_CLASS_LOOKUP_RATE", "240/min"),
        # Per authenticated account; shared cache is required across workers.
        "library_upload": os.environ.get("KAKSHYA_LIBRARY_UPLOAD_RATE", "30/hour"),
    },
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
}

# Disabled by default. Never derive this list from browser input.
KAKSHYA_SCHOOL_LOGIN_IPS = school_addresses(os.getenv("KAKSHYA_SCHOOL_LOGIN_IPS", ""))
if KAKSHYA_SCHOOL_LOGIN_IPS:
    rate = REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]["auth_login"]
    if not redis_url or not KAKSHYA_EDGE_SECRET:
        raise ImproperlyConfigured("School sign-in requires shared Redis and verified edge identity.")
    if not re.fullmatch(r"[1-9][0-9]{0,2}/min", rate) or int(rate.split("/")[0]) > 120:
        raise ImproperlyConfigured("School sign-in requires a login rate of 1 to 120 per minute.")
