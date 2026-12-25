"""Configuration-only pilot checks; no Django, files, database or network."""
from urllib.parse import urlsplit

REDIS_BACKEND = "django.core.cache.backends.redis.RedisCache"
RESEND_BACKEND = "kakshya.email_backend.ResendEmailBackend"
SMTP_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
S3_BACKEND = "storages.backends.s3.S3Storage"
LOCAL_STORAGE = "django.core.files.storage.FileSystemStorage"


def strong_secret(value, minimum):
    return (isinstance(value, str) and len(value) >= minimum
            and len(set(value)) >= 5
            and value not in ("replace-me", "dev-only-change-me"))


def https_origin(value):
    if not isinstance(value, str) or not value or any(c.isspace() for c in value):
        return False
    try:
        url = urlsplit(value)
        port = url.port
        host = url.hostname
        return bool(url.scheme == "https" and host and host not in ("localhost", "127.0.0.1", "::1")
                    and "*" not in host and url.username is None and url.password is None
                    and url.path in ("", "/") and not url.query and not url.fragment
                    and (port is None or port > 0))
    except ValueError:
        return False


def redis_location(value):
    if not isinstance(value, str) or not value or len(value) > 4096:
        return False
    if any(ord(c) <= 32 or ord(c) == 127 or c in "? #;,\\" for c in value):
        return False
    try:
        url = urlsplit(value)
        port = url.port
        return bool(url.scheme in ("redis", "rediss") and url.hostname
                    and "%" not in url.hostname and (port is None or 1 <= port <= 65535)
                    and (url.path in ("", "/") or (
                        url.path.startswith("/") and url.path[1:].isascii()
                        and url.path[1:].isdecimal() and len(url.path) <= 10)))
    except (ValueError, UnicodeError):
        return False


def pilot_configuration(config):
    """Only fixed labels/statuses leave this function, never setting values."""
    db = config.get("database", {})
    cache = config.get("cache", {})
    storage = config.get("storage", {})
    email = config.get("email", {})
    hosts = config.get("allowed_hosts", [])
    csrf = config.get("csrf_origins", [])
    cors = config.get("cors_origins", [])
    frontend = config.get("frontend_origin")
    pepper = config.get("pin_pepper")
    secret = config.get("secret")
    checks = {
        "debug_disabled": not config.get("debug", True),
        "django_secret": strong_secret(secret, 50),
        "explicit_allowed_hosts": bool(hosts) and all(
            isinstance(host, str) and host.strip() == host and bool(host)
            and not host.startswith(".") and "*" not in host
            and host not in ("localhost", "127.0.0.1", "[::1]")
            for host in hosts
        ),
        "https_and_secure_cookies": all(config.get(key) is True for key in (
            "ssl_redirect", "session_cookie_secure", "csrf_cookie_secure", "session_cookie_httponly")),
        "hsts_enabled": type(config.get("hsts_seconds")) is int and config["hsts_seconds"] > 0,
        "frontend_https_origin": https_origin(frontend),
        "csrf_origins": bool(csrf) and all(https_origin(origin) for origin in csrf)
            and isinstance(frontend, str) and frontend.rstrip("/") in [x.rstrip("/") for x in csrf],
        "cors_origins": all(https_origin(origin) for origin in cors),
        "postgresql_configured": db.get("ENGINE") == "django.db.backends.postgresql"
            and all(bool(db.get(key)) for key in ("HOST", "NAME", "USER", "PASSWORD"))
            and db.get("PASSWORD") not in ("kakshya", "replace-with-your-local-password"),
        "classroom_flags_enabled": config.get("access_enabled") is True and config.get("lobby_enabled") is True,
        "independent_pin_pepper": strong_secret(pepper, 32) and pepper != secret,
        "shared_redis_configured": cache.get("BACKEND") == REDIS_BACKEND
            and redis_location(cache.get("LOCATION")),
        "private_storage_configuration": (
            storage.get("BACKEND") == S3_BACKEND
            and bool(storage.get("OPTIONS", {}).get("bucket_name"))
            and storage.get("OPTIONS", {}).get("default_acl") is None
            and storage.get("OPTIONS", {}).get("querystring_auth") is True
        ) or (storage.get("BACKEND") == LOCAL_STORAGE and config.get("explicit_media_root") is True),
        "email_delivery_configuration": (
            email.get("backend") == SMTP_BACKEND
            and all(bool(email.get(key)) for key in ("host", "user", "password"))
            and ((email.get("tls") is True) != (email.get("ssl") is True))
        ) or (
            email.get("backend") == RESEND_BACKEND
            and isinstance(email.get("resend_api_key"), str)
            and email["resend_api_key"].startswith("re_")
            and strong_secret(email["resend_api_key"], 16)
            and isinstance(email.get("from_email"), str)
            and "@" in email["from_email"] and ".local" not in email["from_email"].lower()
        ),
    }
    return {
        "configuration_status": "PASS_CONFIGURATION_ONLY" if all(checks.values()) else "HOLD",
        "checks": {key: "PASS" if value else "REVIEW" for key, value in checks.items()},
        "release_status": "HOLD",
        "not_verified": [
            "production_host_and_artifact_identity", "wsgi_server_and_static_delivery",
            "database_connectivity_tls_schema_and_capacity", "redis_connectivity_and_distributed_enforcement",
            "trusted_proxy_and_browser_cookie_behavior", "storage_persistence_and_bucket_acl",
            "email_delivery", "backup_restore_and_rollback", "actual_costs_and_runtime_acceptance",
        ],
    }
