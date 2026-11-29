"""Build and verify the exact committed Kakshya source with local Docker.

No worktree, database, volumes, ports, host environment file or GitHub Actions.
Uses a git archive, not the working directory, so local edits are never shipped.
"""
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]


def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args])


def build_command(sha):
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        raise ValueError("Expected a full Git commit SHA.")
    return [
        "docker", "build", "--no-cache", "--progress=plain",
        "--file", "docker/verify.Dockerfile",
        "--build-arg", f"CANDIDATE_SHA={sha}",
        "--tag", f"kakshya-local-verify:{sha[:12]}", "-",
    ]


def main():
    try:
        sha = git("rev-parse", "--verify", "HEAD^{commit}").decode("ascii").strip()
        command = build_command(sha)
        # A locally modified wrapper must not silently certify other source.
        # The exact committed archive is the candidate; all edits remain untouched.
        dirty = bool(git("status", "--porcelain", "--untracked-files=normal"))
        git("cat-file", "-e", f"{sha}:docker/verify.Dockerfile")
        print(f"Committed candidate: {sha}", flush=True)
        if dirty:
            print("Local edits/untracked files are excluded, preserved and NOT verified.", flush=True)
        print("Docker source/frontend only; no DB, cache, browser or release approval.", flush=True)
        with subprocess.Popen(
            ["git", "-C", str(ROOT), "archive", "--format=tar", sha],
            stdout=subprocess.PIPE,
        ) as archive:
            try:
                with subprocess.Popen(command, stdin=archive.stdout, cwd=ROOT) as docker:
                    archive.stdout.close()
                    docker_status = docker.wait()
            finally:
                if not archive.stdout.closed:
                    archive.stdout.close()
            archive_status = archive.wait()
        if archive_status or docker_status:
            print("FAIL: archive or Docker build failed.", file=sys.stderr)
            return 1
        if git("rev-parse", "--verify", "HEAD^{commit}").decode("ascii").strip() != sha:
            print("HOLD: checkout HEAD changed during verification.", file=sys.stderr)
            return 2
        print(f"PASS source/frontend only: {sha}; release status HOLD.", flush=True)
        return 0
    except (OSError, subprocess.CalledProcessError, ValueError) as error:
        print(f"HOLD: verification could not run ({type(error).__name__}).", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
