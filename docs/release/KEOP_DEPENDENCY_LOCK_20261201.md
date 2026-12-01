# Dependency parity and security inventory — 2026-12-01

Base 324b20bd15b6d9c0d78f8413a1302dee4083c58b: exact archive source/frontend 160 standalone Python + 646 frontend PASS; backend image offline boot/static/HTTPS/media/liveness PASS. Owner log installed 21 application distributions; pins are copied from that exact successful Linux CPython 3.12 x86_64 build, not a security upgrade. Pinned three observed base digests (backend Python slim, source-check Python, Node). Local development requirements untouched. New production lock constraints preserve the existing extras and version ranges as declared input; pip resolves with exact constraints, wheel-only installs, pip check and offline metadata parity require all 21 and no unexpected application distributions. Base bootstrap pip/setuptools/wheel recorded separately if present. No hashes for individual wheel artifacts, no byte-for-byte build reproducibility claim; platform variation, registry trust, dependency hashes, native libraries and OS advisories remain review tasks. Refresh locked versions and digests deliberately after advisory review and retest; pinning is not proof of safety.

## Verify exact candidate (Windows CMD)

    git rev-parse HEAD
    python -B scripts\docker_verify.py
    python -B -m scripts.docker_backend_verify

Expected 167 standalone Python / 646 frontend, plus PASS_LOCK_PARITY_ONLY (21 locked/installed application packages) in backend build and existing BACKEND_PACKAGE_PASS. Seven new pure tests authored; not executed here. No DB/cache/service access.

## Audit and inventory

After both builds pass, use the actual 12-character HEAD prefix in the local tag below; never use an old image as evidence for the new head. The following examples use HEAD12 as a placeholder.

    docker run --rm --pull never --network none --entrypoint python kakshya-backend-candidate:HEAD12 /app/dependency_inventory.py
    docker run --rm --pull never --entrypoint python kakshya-backend-candidate:HEAD12 /app/dependency_inventory.py --audit json
    echo %ERRORLEVEL%

Offline inventory covers installed Python distributions including bootstrap. Optional audit explicitly needs Internet (public PyPI package names and versions only; do not pass application credentials or host volumes). Installs PyPA pip-audit 2.10.1 into a temporary venv inside an ephemeral container, not the application environment, then scans exact installed pins using --strict --disable-pip --no-deps. No fix/ignore switches; scanner transitive deps not locked by application lock. Code 0 indicates scanner success/no known findings at observation time; nonzero is HOLD for investigation, not necessarily a vulnerability (may be service failure). Do not bypass a finding. Audit is not run at build/startup. Record scan date, exact image SHA and scanner scope.

Optional Python-only CycloneDX JSON inventory with advisory scan (repeats network queries):

    docker run --rm --pull never --entrypoint python kakshya-backend-candidate:HEAD12 /app/dependency_inventory.py --audit cyclonedx-json > "%TEMP%\kakshya-python-sbom.json"

For whole-image OS/native dependency coverage, if Docker Scout already available and acceptable to operator, use `docker scout cves local://kakshya-backend-candidate:HEAD12` and `docker scout sbom local://kakshya-backend-candidate:HEAD12`. Scout may require sign-in/network; review provider data sharing before use. Python audit does not cover embedded native libraries, OS, frontend npm dependencies or code vulnerabilities. Existing package-lock.json pins frontend dependency resolution; npm audit and actual full-image scan remain separate gates. Do not upload/push image or reveal secrets. No security audit result claimed until actual output. No new database/worktree/service/migrations, deployment or main merge. Release HOLD.

## Follow-up — installer advisory remediation

Owner-provided 2026-12-01 log for 4880e7b06745ab86f45a2d950247ae87298be2b1: 618 sources, 167 standalone Python and 646 frontend PASS, exact locked 21/21 application packages, backend offline smoke/export PASS. PyPI audit scanned 22 installed distributions; all 21 application packages reported no findings, but pip 25.0.1 had 12 advisory entries (six distinct IDs/CVEs). Reported fixed versions range from 25.3 to 26.2; select exact pip 26.3, advertised available by the supplied install log, without altering the application lock or base digests. Upgrade before application installation, enforce pip parity as well as application parity. Temporary scanner venv starts without bundled pip and is populated by the upgraded installer using pip --python. No advisory ignored, no app dependency upgrades. This does not remove older ensurepip bundled wheel from base image or establish whole-image security. Two new pure tests; expected 169 standalone Python / 646 frontend. New head build and fresh advisory scan required; no clean scan claimed. No service, DB, local environment, migration or main changes. Release HOLD.
