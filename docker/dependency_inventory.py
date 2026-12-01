"""Offline package parity; optional networked Python advisory scan in a temporary venv."""
import argparse
import importlib.metadata
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import venv

BOOTSTRAP = frozenset({"pip", "setuptools", "wheel"})
PIN = re.compile(r"([A-Za-z0-9][A-Za-z0-9_.-]*)==([0-9][A-Za-z0-9.!+_-]*)")
AUDIT_TOOL = "pip-audit==2.10.1"
REQUIRED_PIP = "26.3"


def canonical(name):
    return re.sub(r"[-_.]+", "-", name).lower()


def parse_lock(text):
    result = {}
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        match = PIN.fullmatch(line)
        if not match:
            raise ValueError("Require one exact version pin per line.")
        name, version = canonical(match[1]), match[2]
        if name in result or name in BOOTSTRAP:
            raise ValueError("Duplicate or bootstrap package in lock.")
        result[name] = version
    if not result:
        raise ValueError("Empty package lock.")
    return result


def installed_packages(distributions):
    result = {}
    for dist in distributions:
        name, version = dist.metadata.get("Name", ""), dist.version
        if not PIN.fullmatch(f"{name}=={version}"):
            raise ValueError("Invalid installed distribution metadata.")
        name = canonical(name)
        if name in result:
            raise ValueError("Duplicate installed distribution.")
        result[name] = version
    return result


def compare(expected, installed):
    missing = sorted(set(expected) - set(installed))
    unexpected = sorted(set(installed) - set(expected) - BOOTSTRAP)
    changed = sorted(name for name in expected.keys() & installed.keys()
                     if expected[name] != installed[name])
    pip_matches = installed.get("pip") == REQUIRED_PIP
    return {
        "status": "PASS_LOCK_PARITY_ONLY" if not (missing or unexpected or changed) and pip_matches else "HOLD",
        "required_pip_version": REQUIRED_PIP,
        "pip_version_matches": pip_matches,
        "locked_package_count": len(expected),
        "installed_application_count": len(set(installed) - BOOTSTRAP),
        "missing": missing,
        "unexpected": unexpected,
        "version_mismatches": changed,
        "packages": dict(sorted(installed.items())),
        "bootstrap_packages": {name: installed[name] for name in sorted(BOOTSTRAP & installed.keys())},
        "release_status": "HOLD",
    }


def audit(installed, output_format):
    # Snapshot the candidate distribution inventory BEFORE creating the scanner.
    # Scanner dependencies never enter the target inventory or a persisted image.
    # No DB, application settings, auto-fix, or ignored advisories.
    with tempfile.TemporaryDirectory(prefix="keop-audit-") as tmp:
        root = Path(tmp)
        pins = root / "installed.txt"
        pins.write_text("".join(f"{name}=={version}\n" for name, version in sorted(installed.items())),
                        encoding="utf-8")
        target = root / "scanner"
        # Use the verified installer to populate a pip-less venv instead of
        # executing the older pip bundled in the base image's ensurepip.
        venv.EnvBuilder(with_pip=False).create(target)
        python = str(target / "bin" / "python")
        subprocess.run([sys.executable, "-m", "pip", "--isolated",
                        "--disable-pip-version-check", "--python", python, "install",
                        "--no-cache-dir", "--only-binary=:all:", "--index-url",
                        "https://pypi.org/simple", f"pip=={REQUIRED_PIP}", AUDIT_TOOL],
                       stdout=sys.stderr, check=True)
        return subprocess.run([python, "-m", "pip_audit", "--strict", "--disable-pip",
                               "--no-deps", "--vulnerability-service", "pypi",
                               "--format", output_format, "-r", str(pins)],
                              check=False).returncode


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--audit", choices=("json", "cyclonedx-json"),
                        help="Opt in to public package advisory queries and temporary scanner install.")
    args = parser.parse_args(argv)
    try:
        expected = parse_lock(Path(__file__).with_name("requirements-production.lock.txt").read_text(encoding="utf-8"))
        installed = installed_packages(importlib.metadata.distributions())
        report = compare(expected, installed)
        if report["status"] != "PASS_LOCK_PARITY_ONLY":
            print(json.dumps(report, indent=2), file=sys.stderr)
            return 2
        if args.audit:
            print("Python package advisory scan only; no OS/native library coverage or release approval.",
                  file=sys.stderr)
            code = audit(installed, args.audit)
            print("AUDIT_COMPLETED_NO_KNOWN_FINDINGS" if code == 0 else "AUDIT_NONZERO_REVIEW",
                  file=sys.stderr)
            return code
        print(json.dumps(report, indent=2))
        return 0
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        print(f"HOLD: package verification unavailable ({type(error).__name__}).", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
