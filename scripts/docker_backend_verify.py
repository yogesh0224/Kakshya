"""Build exact committed backend image and execute offline smoke, no deployment."""
import re
import subprocess
import sys

from scripts.docker_verify import ROOT, git


def build_command(sha):
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        raise ValueError("Expected full Git commit SHA.")
    return [
        "docker", "build", "--progress=plain", "--no-cache",
        "--file", "docker/backend.Dockerfile",
        "--build-arg", f"CANDIDATE_SHA={sha}",
        "--tag", f"kakshya-backend-candidate:{sha[:12]}", "-",
    ]


def main():
    try:
        sha = git("rev-parse", "--verify", "HEAD^{commit}").decode("ascii").strip()
        command = build_command(sha)
        git("cat-file", "-e", f"{sha}:docker/backend.Dockerfile")
        print(f"Committed backend candidate: {sha}", flush=True)
        print("Local edits excluded; offline smoke, no DB/cache/ports/mounts/deploy.", flush=True)
        with subprocess.Popen(
            ["git", "-C", str(ROOT), "archive", "--format=tar", sha], stdout=subprocess.PIPE,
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
            print("FAIL backend package build.", file=sys.stderr)
            return 1
        if git("rev-parse", "--verify", "HEAD^{commit}").decode("ascii").strip() != sha:
            print("HOLD: checkout HEAD changed.", file=sys.stderr)
            return 2
        print(f"PASS backend package/offline smoke only: {sha}; release status HOLD.")
        return 0
    except (OSError, subprocess.CalledProcessError, ValueError) as error:
        print(f"HOLD: backend verification unavailable ({type(error).__name__}).", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
