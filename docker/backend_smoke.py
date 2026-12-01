"""Offline image boot test; synthetic env, no database or cache operations."""
import http.client
import os
from pathlib import Path
import subprocess
import sys
import time


def request(path, *, secure=False, method="GET"):
    connection = http.client.HTTPConnection("127.0.0.1", 8000, timeout=2)
    try:
        headers = {"Host": "api.example.test"}
        if secure:
            headers["X-Forwarded-Proto"] = "https"
        connection.request(method, path, headers=headers)
        response = connection.getresponse()
        return response.status, response.getheader("Content-Type"), response.read()
    finally:
        connection.close()


def synthetic_environment():
    if os.getuid() == 0 or Path("/app/.env").exists():
        raise RuntimeError("Image must run unprivileged with no .env.")
    # Explicit environment, not inherited host credentials. Test-only unreachable
    # database/cache/SMTP targets: use only in network-isolated containers.
    return {
        "PATH": os.environ["PATH"],
        "PYTHONDONTWRITEBYTECODE": "1",
        "PYTHONUNBUFFERED": "1",
        "DJANGO_DEBUG": "0",
        "DJANGO_SECRET_KEY": "offline-test-only-secret-not-for-deployment-" * 2,
        "DJANGO_ALLOWED_HOSTS": "api.example.test",
        "DJANGO_SECURE_COOKIES": "1",
        "DJANGO_SECURE_SSL_REDIRECT": "1",
        "DJANGO_SECURE_HSTS_SECONDS": "3600",
        "DJANGO_TRUST_PROXY_SSL_HEADER": "1",
        "FRONTEND_ORIGIN": "https://app.example.test",
        "CSRF_TRUSTED_ORIGINS": "https://app.example.test",
        "CORS_ALLOWED_ORIGINS": "https://app.example.test",
        "POSTGRES_HOST": "127.0.0.1",
        "POSTGRES_PORT": "1",
        "POSTGRES_DB": "unreachable",
        "POSTGRES_USER": "unreachable",
        "POSTGRES_PASSWORD": "offline-test-only-db-password",
        "KAKSHYA_CLASSROOM_ACCESS_ENABLED": "1",
        "KAKSHYA_CLASSROOM_LOBBY_ENABLED": "1",
        "KAKSHYA_CLASS_PIN_PEPPER": "offline-test-only-distinct-pin-pepper-" * 2,
        "KAKSHYA_REDIS_URL": "redis://127.0.0.1:1/0",
        "KAKSHYA_STORAGE_BACKEND": "local",
        "KAKSHYA_MEDIA_ROOT": "/tmp/offline-smoke-media-not-created",
        "DJANGO_EMAIL_BACKEND": "django.core.mail.backends.smtp.EmailBackend",
        "EMAIL_HOST": "127.0.0.1",
        "EMAIL_PORT": "1",
        "EMAIL_HOST_USER": "offline-test",
        "EMAIL_HOST_PASSWORD": "offline-test-only-smtp-password",
        "EMAIL_USE_TLS": "1",
        "EMAIL_USE_SSL": "0",
        "PORT": "8000",
    }


def main():
    process = subprocess.Popen([sys.executable, "/app/backend_entrypoint.py"], cwd="/app",
                               env=synthetic_environment())
    try:
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            if process.poll() is not None:
                raise RuntimeError("Production entrypoint exited before liveness.")
            try:
                status, _, body = request("/healthz")
                if status == 200 and b'"alive"' in body:
                    break
            except (OSError, http.client.HTTPException):
                pass
            time.sleep(0.25)
        else:
            raise RuntimeError("Offline liveness probe failed.")
        status, content_type, body = request("/static/admin/css/base.css", secure=True)
        if status != 200 or not content_type or "text/css" not in content_type or not body:
            raise RuntimeError("Collected Django admin static CSS was not served.")
        if request("/static/admin/css/base.css")[0] not in (301, 302, 307, 308):
            raise RuntimeError("HTTP static request did not redirect to HTTPS.")
        if request("/media/offline-probe.txt", secure=True)[0] != 404:
            raise RuntimeError("Private media path must not be publicly served.")
        if request("/healthz", method="HEAD")[0] != 200:
            raise RuntimeError("Liveness HEAD failed.")
        print("PASS offline Gunicorn boot, liveness, static CSS, HTTPS redirect and media route denial.")
    finally:
        process.terminate()
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()


if __name__ == "__main__":
    main()
