"""Production entrypoint: validate configuration, then replace process with Gunicorn."""
import os
import subprocess
import sys


def main():
    if getattr(os, "geteuid", lambda: 0)() == 0:
        raise SystemExit("The production backend must run under a non-root UID.")
    os.umask(0o077)
    # Keep Gunicorn arguments and proxy trust under the image's control.
    os.environ.pop("GUNICORN_CMD_ARGS", None)
    os.environ.pop("FORWARDED_ALLOW_IPS", None)
    if os.path.lexists("/app/.env"):
        raise SystemExit("Remove /app/.env and inject production settings at runtime.")
    # A caller-supplied settings module must not bypass the production gate.
    os.environ["DJANGO_SETTINGS_MODULE"] = "kakshya.settings_production"
    port = os.environ.get("PORT") or "8000"
    if not port.isascii() or not port.isdecimal() or len(port) > 5 or not 1 <= int(port) <= 65535:
        raise SystemExit("PORT must be a decimal integer from 1 to 65535.")
    subprocess.run([sys.executable, "manage.py", "keop_deployment_config"],
                   cwd="/app", check=True)
    # Keep the previous conservative worker/timeout and proxy policy.
    os.chdir("/app")
    os.execv(sys.executable, [
        sys.executable, "-m", "gunicorn", "kakshya.wsgi:application",
        "--config", "/app/gunicorn.conf.py",
        "--bind", "0.0.0.0:" + port,
        "--workers", "1", "--worker-class", "sync", "--threads", "1",
        "--timeout", "60", "--graceful-timeout", "30",
    ])


if __name__ == "__main__":
    main()
