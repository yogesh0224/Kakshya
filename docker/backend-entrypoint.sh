#!/bin/sh
set -eu

# Do not run with a caller-supplied alternate Django settings module.
export DJANGO_SETTINGS_MODULE=kakshya.settings_production
python manage.py keop_deployment_config
# Conservative single-process baseline, NOT measured deployment sizing.
# No access log containing user URLs; do not trust proxy headers via Gunicorn.
# Django's explicitly reviewed trusted-proxy setting handles TLS termination.
exec python -m gunicorn kakshya.wsgi:application \
    --config /app/gunicorn.conf.py \
    --bind "0.0.0.0:${PORT:-8000}" \
    --workers 1 --worker-class sync --threads 1 \
    --timeout 60 --graceful-timeout 30
