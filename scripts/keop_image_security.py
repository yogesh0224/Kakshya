"""Opt-in scan of an existing exact-head local backend image with trusted Trivy.

No target container execution, pull, registry push, database, service or deploy.
Trivy may download public vulnerability databases. Reports stay outside Git.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

from scripts.docker_verify import ROOT, git
from scripts.keop_cost_model import unique_object

SHA = re.compile(r"[0-9a-f]{40}")
IMAGE_ID = re.compile(r"sha256:[0-9a-f]{64}")
SEVERITIES = ("UNKNOWN", "LOW", "MEDIUM", "HIGH", "CRITICAL")
MAX_REPORT = 64 * 1024**2
TIMEOUT = 900


def candidate_tag(commit):
    if not isinstance(commit, str) or not SHA.fullmatch(commit):
        raise ValueError("Require exact full source commit.")
    return "kakshya-backend-candidate:" + commit[:12]


def candidate_identity(rows, commit):
    if not isinstance(rows, list) or len(rows) != 1:
        raise ValueError("Require one existing local image.")
    row = rows[0]
    image = row["Id"]
    if not IMAGE_ID.fullmatch(image) or row["Config"]["Labels"].get(
            "org.opencontainers.image.revision") != commit:
        raise ValueError("Image revision does not match checkout.")
    if row.get("Os") != "linux":
        raise ValueError("Require Linux backend image.")
    return image


def summarize_scan(report, image):
    if (not isinstance(report, dict) or report.get("SchemaVersion") != 2
            or report.get("ArtifactType") != "container_image"
            or report.get("Metadata", {}).get("ImageID") != image):
        raise ValueError("Unrecognized scan or image identity mismatch.")
    results = report.get("Results")
    if not isinstance(results, list):
        raise ValueError("Missing scan results.")
    counts = dict.fromkeys(SEVERITIES, 0)
    os_packages = 0
    python_names = set()
    for result in results:
        if not isinstance(result, dict):
            raise ValueError("Invalid scan target.")
        packages = result.get("Packages") or []
        findings = result.get("Vulnerabilities") or []
        if not isinstance(packages, list) or not isinstance(findings, list):
            raise ValueError("Invalid packages or findings.")
        for package in packages:
            if not isinstance(package, dict) or not isinstance(package.get("Name"), str):
                raise ValueError("Invalid package inventory.")
        if result.get("Class") == "os-pkgs" and result.get("Type") == "debian":
            os_packages += len(packages)
        if result.get("Class") == "lang-pkgs" and result.get("Type") == "python-pkg":
            python_names.update(re.sub(r"[-_.]+", "-", p["Name"]).lower() for p in packages)
        for finding in findings:
            if (not isinstance(finding, dict) or finding.get("Severity") not in counts
                    or not finding.get("VulnerabilityID") or not finding.get("PkgName")):
                raise ValueError("Incomplete vulnerability finding.")
            counts[finding["Severity"]] += 1
    os_info = report["Metadata"].get("OS", {})
    os_covered = os_packages > 0 and os_info.get("Family") == "debian"
    # Required sentinel packages catch missing language/installer coverage;
    # this does not certify all wheels or bundled native libraries.
    python_covered = {"django", "gunicorn", "pip"} <= python_names
    status = ("REVIEW_FINDINGS" if any(counts.values()) else
              "INCONCLUSIVE_COVERAGE" if not (os_covered and python_covered) else
              "NO_REPORTED_FINDINGS_IN_SCANNED_SCOPE")
    return {"status": status, "os_package_rows": os_packages,
            "python_distinct_package_names": len(python_names),
            "debian_inventory_observed": os_covered,
            "python_sentinel_packages_observed": python_covered,
            "finding_rows_by_severity": counts,
            "finding_rows_total": sum(counts.values())}


def inspect_sbom(data):
    if (not isinstance(data, dict) or data.get("bomFormat") != "CycloneDX"
            or not isinstance(data.get("specVersion"), str)
            or not isinstance(data.get("components"), list)
            or not data["components"]):
        raise ValueError("Missing or invalid CycloneDX inventory.")
    if any(not isinstance(c, dict) or not c.get("name") for c in data["components"]):
        raise ValueError("Invalid SBOM component.")
    return len(data["components"])


def load_report(path):
    if not 0 < path.stat().st_size <= MAX_REPORT:
        raise ValueError("Invalid report size.")
    with path.open("rb") as stream:
        raw = stream.read(MAX_REPORT + 1)
    if len(raw) > MAX_REPORT:
        raise ValueError("Report limit exceeded.")
    return json.loads(raw.decode("utf-8-sig"), object_pairs_hook=unique_object), hashlib.sha256(raw).hexdigest()


def scanner_command(tool, archive, report):
    return [str(tool), "--config=", "image", "--input", str(archive),
            "--scanners", "vuln", "--pkg-types", "os,library",
            "--list-all-pkgs", "--ignorefile=", "--severity", ",".join(SEVERITIES),
            "--disable-telemetry", "--skip-version-check", "--no-progress",
            "--timeout", "12m", "--exit-code", "0", "--format", "json",
            "--output", str(report)]


def run_scan(tool, output_parent):
    parent = Path(output_parent).resolve(strict=True)
    if not parent.is_dir() or parent == ROOT or ROOT in parent.parents:
        raise ValueError("Evidence directory must be outside Git checkout.")
    tool = Path(tool).resolve(strict=True)
    if not tool.is_file() or tool.name.lower() not in ("trivy", "trivy.exe"):
        raise ValueError("Require trusted installed Trivy executable.")
    commit = git("rev-parse", "--verify", "HEAD^{commit}").decode("ascii").strip()
    tag = candidate_tag(commit)
    inspect = subprocess.check_output(["docker", "image", "inspect", tag], timeout=30)
    image = candidate_identity(json.loads(inspect), commit)
    evidence = Path(tempfile.mkdtemp(prefix="kakshya-security-" + commit[:12] + "-", dir=parent))
    # Do not inherit hidden Trivy settings (ignore filters, server, skip DB).
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("TRIVY_")}
    report_path = evidence / "vulnerabilities.json"
    sbom_path = evidence / "sbom.cdx.json"
    # A private new cache avoids relying on a previously stale advisory DB.
    # All archive and scanner cache files are disposable files of this run.
    with tempfile.TemporaryDirectory(prefix="keop-image-scan-", dir=parent) as tmp:
        root = Path(tmp)
        archive = root / "candidate.tar"
        env["TRIVY_CACHE_DIR"] = str(root / "cache")
        subprocess.run(["docker", "image", "save", "--output", str(archive), image],
                       cwd=root, check=True, timeout=TIMEOUT)
        subprocess.run(scanner_command(tool, archive, report_path), cwd=root, env=env,
                       check=True, timeout=TIMEOUT, stdout=sys.stderr)
        scan, scan_digest = load_report(report_path)
        summary = summarize_scan(scan, image)
        subprocess.run([str(tool), "--config=", "convert", "--format", "cyclonedx",
                        "--ignorefile=", "--output", str(sbom_path), str(report_path)],
                       cwd=root, env=env, check=True, timeout=120, stdout=sys.stderr)
        sbom, sbom_digest = load_report(sbom_path)
        components = inspect_sbom(sbom)
        version = subprocess.check_output([str(tool), "--version"], cwd=root, env=env,
                                          timeout=30).decode("utf-8", errors="replace")
        # Version text may include vulnerability database timestamps; retain
        # privately with the reports, not as an authenticity attestation.
        (evidence / "scanner-version.txt").write_text(version, encoding="utf-8")
    if git("rev-parse", "--verify", "HEAD^{commit}").decode("ascii").strip() != commit:
        raise ValueError("Checkout changed during verification.")
    receipt = {"commit": commit, "image_id": image,
               "observed_at_utc": datetime.now(timezone.utc).isoformat(),
               "scanner": "operator_installed_trivy",
               **summary, "sbom_components": components,
               "scan_sha256": scan_digest, "sbom_sha256": sbom_digest,
               "release_status": "HOLD",
               "not_certified": ["scanner_binary_authenticity", "advisory_feed_completeness",
                                 "all_native_libraries", "runtime_exploitability",
                                 "secrets_and_misconfiguration", "deployment_identity"]}
    (evidence / "receipt.json").write_text(json.dumps(receipt, indent=2), encoding="utf-8")
    print("Private evidence directory: " + str(evidence), file=sys.stderr)
    return receipt


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--confirm-local-scan", action="store_true")
    parser.add_argument("--trivy", help="Absolute path to trusted installed Trivy; otherwise use PATH.")
    parser.add_argument("--output-parent", required=True, help="Existing private local directory outside Git.")
    args = parser.parse_args(argv)
    if not args.confirm_local_scan:
        parser.error("Explicit local scan confirmation required.")
    tool = args.trivy or shutil.which("trivy")
    if not tool:
        print("HOLD: trusted Trivy not installed on PATH; no scan performed.", file=sys.stderr)
        return 2
    try:
        if not Path(tool).is_absolute():
            raise ValueError("Require absolute scanner executable path.")
        report = run_scan(tool, args.output_parent)
        print(json.dumps(report, indent=2, allow_nan=False))
        return 0 if report["status"] == "NO_REPORTED_FINDINGS_IN_SCANNED_SCOPE" else 2
    except (OSError, ValueError, TypeError, KeyError, AttributeError, RecursionError,
            subprocess.SubprocessError):
        print("HOLD: scan unavailable or incomplete; review local scanner and evidence.", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
