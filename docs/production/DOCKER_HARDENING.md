# Hardened backend runtime

The existing compose.yml still starts only the development database. Its
published PostgreSQL port now listens on IPv4 loopback. Existing database
credentials and volumes are unchanged. Do not use these development
credentials for a production service.

The production image refuses UID 0 and /app/.env, ignores GUNICORN_CMD_ARGS
and FORWARDED_ALLOW_IPS, and requires separate local media and static trees.
Use runtime environment injection. Existing deployments using mounted dotenv
files or process overrides must migrate those settings before rollout.
The backend-specific Docker ignore list admits Python application code,
the three dependency files and image scripts. Add new required assets
explicitly. Keep using a clean committed build context.

## Optional standalone Compose configuration

compose.backend-hardened.yml runs an already built backend with external
PostgreSQL, Redis and SMTP, a host HTTPS reverse proxy, and LOCAL media only.
It explicitly selects local storage. Do not apply it to an S3 deployment.
Keep the existing S3 configuration and omit the local mount and storage
overrides when adapting it. No database setup or migrations run at startup.

Set these variables in the host environment for Compose interpolation:

- KAKSHYA_BACKEND_IMAGE identifies the locally available approved image.
  Prefer a pinned digest. Compose will not pull missing images.
- KAKSHYA_RUNTIME_ENV points to a private file outside the checkout containing
  Django and service settings required by the existing production gate.
  Use addresses reachable from the container. Container localhost is not the host.
- KAKSHYA_MEDIA_DIR points to the existing private media directory, writable
  by UID/GID 10001. Confirm the correct data and backups before mounting.
  Do not point it at the project root or a public web directory.

From the repository root, the standalone launch command is
`docker compose -f compose.backend-hardened.yml up -d`.
The host reverse proxy should overwrite forwarded protocol headers, terminate
HTTPS, bound request bodies with multipart overhead in mind and forward to
127.0.0.1:8000. Enable DJANGO_TRUST_PROXY_SSL_HEADER only behind that trusted
proxy. Keep private media outside the proxy's static paths.

The runtime uses a read-only root, a 128 MiB temporary filesystem, a
128-process ceiling and local log rotation (five 10 MB files). Adjust for
measured document workloads and retention needs. The console monitor can
still read docker logs. This profile does not provide off-host log retention,
backups, TLS termination or a production readiness assessment.
