"""Review effective pilot settings without contacting any configured service."""
import json
import os

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from operations.keop_deployment_config import pilot_configuration


class Command(BaseCommand):
    help = "Report sanitized production pilot configuration checks only; no service access."
    requires_system_checks = []
    requires_migrations_checks = False

    def handle(self, *args, **options):
        config = {
            "debug": settings.DEBUG,
            "secret": settings.SECRET_KEY,
            "allowed_hosts": settings.ALLOWED_HOSTS,
            "ssl_redirect": settings.SECURE_SSL_REDIRECT,
            "session_cookie_secure": settings.SESSION_COOKIE_SECURE,
            "csrf_cookie_secure": settings.CSRF_COOKIE_SECURE,
            "session_cookie_httponly": settings.SESSION_COOKIE_HTTPONLY,
            "hsts_seconds": settings.SECURE_HSTS_SECONDS,
            "frontend_origin": settings.FRONTEND_ORIGIN,
            "csrf_origins": settings.CSRF_TRUSTED_ORIGINS,
            "cors_origins": settings.CORS_ALLOWED_ORIGINS,
            "database": settings.DATABASES.get("default", {}),
            "cache": settings.CACHES.get("default", {}),
            "storage": settings.STORAGES.get("default", {}),
            "explicit_media_root": bool(
                os.environ.get("KAKSHYA_MEDIA_ROOT", "").strip()
                or os.environ.get("RAILWAY_VOLUME_MOUNT_PATH", "").strip()
            ),
            "access_enabled": settings.KAKSHYA_CLASSROOM_ACCESS_ENABLED,
            "lobby_enabled": settings.KAKSHYA_CLASSROOM_LOBBY_ENABLED,
            "pin_pepper": settings.KAKSHYA_CLASS_PIN_PEPPER,
            "email": {
                "backend": settings.EMAIL_BACKEND,
                "resend_api_key": settings.RESEND_API_KEY,
                "from_email": settings.DEFAULT_FROM_EMAIL,
                "host": settings.EMAIL_HOST,
                "user": settings.EMAIL_HOST_USER,
                "password": settings.EMAIL_HOST_PASSWORD,
                "tls": settings.EMAIL_USE_TLS,
                "ssl": settings.EMAIL_USE_SSL,
            },
        }
        report = pilot_configuration(config)
        self.stdout.write(json.dumps(report, indent=2))
        if report["configuration_status"] != "PASS_CONFIGURATION_ONLY":
            raise CommandError("Production pilot configuration needs review; local DEBUG is expected to fail this gate.")
