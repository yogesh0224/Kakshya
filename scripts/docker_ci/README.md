# Kakshya local Docker CI

Run from a clean Git checkout using Windows Docker Desktop (Linux engine). The full gate uses the repository's existing Dockerfiles, PostgreSQL 18, Redis and the previously provisioned local browser image `kakshya-browser-verify:08da8bae49b1` (Node 20, Playwright 1.56.0, Chromium and Firefox). Keep that image locally; the runner refuses mismatched app images. Public advisory scans require network access.

```cmd
python scripts/docker_ci/run.py
```

The full run: builds the committed source/frontend and backend images, checks schema and runs the complete backend test suite, runs targeted and discovered browser tests, audits installed Python and npm dependencies, tests cross-worker Redis throttling, rehearses synthetic paired PostgreSQL/private media backup and restore, and checks SQLite migrations. Only disposable services, synthetic accounts and data; no production credentials, no public ports, no Docker-wide prune or volumes deleted. Advisory reports are saved in `%LOCALAPPDATA%\KakshyaCI\reports`.

If the same candidate already passed the source/backend and browser gates, `--remaining` runs only the advisory and recovery gates. This mode does not prove the earlier gates for a changed commit. The runner exits nonzero for any failed gate. Do not treat either pass marker as production approval.

Scope: local workflow automation. Existing GitHub Actions required checks and Railway/Cloudflare release mechanisms remain unchanged. The browser runner uses the Vite development server to match current browser CI; a production preview smoke is separate. Package advisory scans do not cover the entire operating system or native libraries. The recovery fixture is synthetic, not a backup or validation of actual production media.
