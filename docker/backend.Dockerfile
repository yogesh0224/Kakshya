# Exact committed archive context only. Build is not a deployment.
FROM python:3.12-slim-bookworm
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
COPY backend/requirements.txt backend/requirements-production.txt ./
RUN pip install --no-cache-dir -r requirements-production.txt && pip check
# Allowlist tracked code: no .env, media, local DB, or home directory.
COPY backend/manage.py ./
COPY backend/authenticate ./authenticate
COPY backend/classroom_access ./classroom_access
COPY backend/classrooms ./classrooms
COPY backend/kakshya ./kakshya
COPY backend/operations ./operations
COPY backend/teaching ./teaching
COPY docker/backend-entrypoint.sh ./backend-entrypoint.sh
COPY docker/gunicorn.conf.py ./gunicorn.conf.py
COPY docker/backend_smoke.py ./backend_smoke.py
# Build-time fake secret, not an ENV instruction or runtime default.
RUN --network=none DJANGO_DEBUG=0 DJANGO_SECRET_KEY=static-build-only-not-a-runtime-secret-000000000000000 \
    python manage.py collectstatic --noinput --skip-checks --settings=kakshya.settings_static_build \
    && chmod 755 /app/backend-entrypoint.sh \
    && useradd --uid 10001 --create-home kakshya
USER 10001:10001
# Offline boot test with synthetic settings, no credentials/mounts or DB.
ARG CANDIDATE_SHA
RUN --network=none test -n "$CANDIDATE_SHA" && python /app/backend_smoke.py \
    && printf 'BACKEND_PACKAGE_PASS (not release approval): %s\n' "$CANDIDATE_SHA"
LABEL org.opencontainers.image.revision=$CANDIDATE_SHA
EXPOSE 8000
ENTRYPOINT ["/app/backend-entrypoint.sh"]
