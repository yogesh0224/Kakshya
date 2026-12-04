"""Run both existing local Docker gates against one committed candidate.

No database, worktree, deployment, host environment file or hosted CI.
Run via python -B -m scripts.keop_docker_gate from the repository root.
"""
import argparse
import json
import re
import subprocess
import sys

from scripts.keop_acceptance import ROOT, git, permitted_changes, tracked_changes

STAGES = (
    ("source_frontend", "scripts.docker_verify"),
    ("backend_package", "scripts.docker_backend_verify"),
)


def candidate_state():
    sha = git("rev-parse", "--verify", "HEAD^{commit}").decode("ascii").strip()
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        raise ValueError("Expected full candidate commit SHA.")
    return sha, tracked_changes()


def run_stage(module):
    return subprocess.run(
        [sys.executable, "-B", "-m", module], cwd=ROOT, check=False
    ).returncode


def verify(read_state, execute, allow_local_wrapper=False):
    report = {
        "candidate": None,
        "checks": {name: "NOT_RUN" for name, _ in STAGES},
        "docker_gate": "HOLD",
        "release_status": "HOLD",
        "database_runtime": "NOT_RUN",
        "browser_runtime": "NOT_RUN",
        "deployment": "NOT_RUN",
    }

    def finish(code, reason):
        report["reason"] = reason
        return code, report

    try:
        initial = read_state()
        sha, changes = initial
        report["candidate"] = sha
        report["tracked_change_count"] = len(changes)
        if not permitted_changes(changes, allow_local_wrapper):
            return finish(2, "Tracked edits present; preserve and review before running.")
        print(f"Local Docker candidate: {sha}", flush=True)
        if changes:
            print("Only the local CMD wrapper edit is permitted; it is not executed.", flush=True)
        for name, module in STAGES:
            if read_state() != initial:
                return finish(2, "Candidate or tracked change set changed before a stage.")
            print(f"=== {name} ===", flush=True)
            report["checks"][name] = "RUNNING"
            code = execute(module)
            report["checks"][name] = "PASS" if code == 0 else ("FAIL" if code == 1 else "HOLD")
            if code:
                return finish(1 if code == 1 else 2, f"{name} did not pass.")
            if read_state() != initial:
                return finish(2, "Candidate or tracked change set changed during a stage.")
        report["docker_gate"] = "PASS"
        return finish(0, "Both committed archive builds passed; runtime and release acceptance remain separate.")
    except (OSError, subprocess.CalledProcessError, ValueError, UnicodeError) as exc:
        for name, status in report["checks"].items():
            if status == "RUNNING":
                report["checks"][name] = "HOLD"
        return finish(2, f"Verification unavailable ({type(exc).__name__}).")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--allow-local-wrapper", action="store_true",
                        help="Permit only the existing scripts/release_acceptance.cmd tracked edit.")
    args = parser.parse_args(argv)
    code, report = verify(candidate_state, run_stage, args.allow_local_wrapper)
    print(json.dumps(report, indent=2), flush=True)
    return code


if __name__ == "__main__":
    raise SystemExit(main())
