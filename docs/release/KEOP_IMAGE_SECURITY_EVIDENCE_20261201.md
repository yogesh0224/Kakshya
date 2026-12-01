# Local image security evidence — 2026-12-01

Base dd3512495c42c0276a4935bb5cfa829a2275ec61. Owner reports Redis transport policy source/backend verification worked; raw exact-head logs not supplied. No live Redis. Earlier Docker Scout 1.24.0 required Docker authentication and produced neither CVE result nor SBOM. Use installed operator-trusted Trivy as an alternative; no automatic install, login or scanner image pull. Review scanner origin/version via official release guidance before running, including security of the scanner itself.

New opt-in wrapper scripts/keop_image_security.py selects existing exact HEAD-tagged backend image, verifies full OCI revision label and Linux image config ID, saves by immutable ID into own temporary archive, scans with local Trivy using --input (no daemon socket in scanner, no application container startup). Explicit OS/library inventory, all severities including unfixed, no configured ignore file, no inherited TRIVY_ settings, fresh temporary cache for vulnerability DB, telemetry disabled. Scanner may download public advisory DB, network/proxy/registry configuration and tool trust remain operator responsibility. No app data, secrets, source directory, production services or DB mounted. Private report directory outside checkout; only tool-created temporary archive/cache removed. Requires disk headroom and trusted quiet local Docker context (never remote production daemon). No automatic remediation.

Generate one JSON scan, then convert that exact report to CycloneDX SBOM. Require schema v2 container image report with matching image ID, observed Debian package rows and Python Django/Gunicorn/pip sentinels before claiming no reported findings. Count finding rows by severity (not deduplicated CVEs); any finding requires review even if other coverage incomplete. Nonzero scanner exit, missing/mismatched image/report, missing SBOM or incomplete coverage HOLD. Record hashes of both reports, full commit/config image ID, scanner version text and time; no authenticity attestation. Exit 0 means no reported findings within measured scope only, never release approval. Does not verify all native libraries, advisory completeness, secret/config scanning or deployment identity. Trivy JSON format/flags may differ by installed version; fail closed rather than loosen coverage. Actual scan not performed by assistant.

From existing CMD checkout:
    git pull --ff-only origin engineering/keop-step1-reconciliation-20261129
    python -B scripts\docker_verify.py
    python -B -m scripts.docker_backend_verify
    where trivy
    python -B -m scripts.keop_image_security --confirm-local-scan --output-parent "%TEMP%"

Only run scanner after trusted local Trivy installation confirmed and Docker context confirmed local. If absent, stop and choose official installed scanner; no new service needed. Output files vulnerabilities.json, sbom.cdx.json, scanner-version.txt, receipt.json in unique private directory. Share aggregate JSON receipt only; retain raw evidence privately for review. Six standalone synthetic tests, expected 216 Python / 649 frontend. Real scan and SBOM pending. No CI dispatch, new database/service, migrations, deployment or main changes. Release HOLD.

Official references:
- https://trivy.dev/docs/latest/guide/references/configuration/cli/trivy_image/
- https://trivy.dev/docs/latest/guide/configuration/reporting/
- https://docs.docker.com/reference/cli/docker/scout/cves/
