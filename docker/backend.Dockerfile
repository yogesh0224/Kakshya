# Exact committed archive context only. Build is not a deployment.
FROM python:3.12-slim-bookworm@sha256:44cf1793efa7c7a476bb0f2cff81443f4a072c90c1cb127e2924933daa3e8c64
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
COPY backend/requirements.txt backend/requirements-production.txt backend/requirements-production.lock.txt ./
COPY docker/dependency_inventory.py ./dependency_inventory.py
# Remediate audited base-image pip before installing the application wheels.
RUN python -m pip --isolated --disable-pip-version-check install --no-cache-dir --only-binary=:all: --index-url https://pypi.org/simple --upgrade pip==26.3
RUN python -m pip --isolated --disable-pip-version-check install --no-cache-dir --only-binary=:all: --index-url https://pypi.org/simple -r requirements-production.txt -c requirements-production.lock.txt \
    && python -m pip check
RUN --network=none python /app/dependency_inventory.py
# Allowlist tracked code: no .env, media, local DB, or home directory.
COPY backend/manage.py ./
COPY backend/authenticate ./authenticate
COPY backend/classroom_access ./classroom_access
COPY backend/classrooms ./classrooms
COPY backend/kakshya ./kakshya
COPY backend/operations ./operations
COPY backend/teaching ./teaching
COPY docker/backend_entrypoint.py ./backend_entrypoint.py
COPY docker/gunicorn.conf.py ./gunicorn.conf.py
COPY docker/backend_smoke.py ./backend_smoke.py
COPY docker/backend_worker_probe.py ./backend_worker_probe.py
COPY docker/attempt_adapter_smoke.py ./attempt_adapter_smoke.py
COPY docker/private_storage_smoke.py ./private_storage_smoke.py
# Build-time fake secret, not an ENV instruction or runtime default.
RUN --network=none DJANGO_DEBUG=0 DJANGO_SECRET_KEY=static-build-only-not-a-runtime-secret-000000000000000 \
    python manage.py collectstatic --noinput --skip-checks --settings=kakshya.settings_static_build \
    && useradd --uid 10001 --create-home kakshya
USER 10001:10001
# Offline boot test with synthetic settings, no credentials/mounts or DB.
ARG CANDIDATE_SHA
RUN --network=none test -n "$CANDIDATE_SHA" && python /app/attempt_adapter_smoke.py \
    && python /app/private_storage_smoke.py \
    && python /app/backend_smoke.py \
    && printf 'BACKEND_PACKAGE_PASS (not release approval): %s\n' "$CANDIDATE_SHA"
LABEL org.opencontainers.image.revision=$CANDIDATE_SHA
EXPOSE 8000
ENTRYPOINT ["python", "/app/backend_entrypoint.py"]
