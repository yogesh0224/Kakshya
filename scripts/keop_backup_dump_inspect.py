"""Opt-in PostgreSQL custom dump TOC check using an operator-trusted client."""
import hashlib
import os
from pathlib import Path
import subprocess

from scripts.keop_backup_verify import ARTIFACTS, CHUNK, MAX_ARTIFACT_BYTES, ordinary_file

TIMEOUT_SECONDS = 60


def inspect_dump(root, expected, executable):
    # No PATH search, shell, connection arguments, SQL output or credentials.
    # The operator must select a genuine installed PostgreSQL pg_restore.
    tool = Path(executable)
    if not tool.is_absolute() or tool.name.lower() not in ("pg_restore", "pg_restore.exe"):
        return {"status": "INCONCLUSIVE_TRUSTED_CLIENT_REQUIRED"}
    try:
        if not tool.is_file():
            return {"status": "INCONCLUSIVE_TRUSTED_CLIENT_REQUIRED"}
        with ordinary_file(root / ARTIFACTS["database"][0], MAX_ARTIFACT_BYTES) as (stream, size):
            if size != expected["bytes"]:
                raise ValueError("Dump size changed.")
            digest = hashlib.sha256()
            remaining = size
            while remaining:
                chunk = stream.read(min(CHUNK, remaining))
                if not chunk:
                    raise ValueError("Dump truncated.")
                digest.update(chunk)
                remaining -= len(chunk)
            if stream.read(1) or digest.hexdigest() != expected["sha256"]:
                raise ValueError("Dump digest changed.")
            stream.seek(0)
            if stream.read(5) != b"PGDMP":
                raise ValueError("Dump header changed.")
            stream.seek(0)
            # A buffered seek may leave the underlying descriptor ahead of
            # the Python read position. The child inherits the descriptor.
            os.lseek(stream.fileno(), 0, os.SEEK_SET)
            env = {key: os.environ[key] for key in ("SystemRoot", "WINDIR", "SYSTEMROOT")
                   if key in os.environ}
            env["LC_ALL"] = "C"
            result = subprocess.run(
                [str(tool), "--list", "--format=custom"],
                stdin=stream, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                cwd=str(tool.parent), env=env, shell=False,
                timeout=TIMEOUT_SECONDS, check=False,
            )
        return {"status": "PASS_DUMP_TOC_ONLY" if result.returncode == 0
                else "FAIL_OR_UNSUPPORTED_DUMP_TOC"}
    except subprocess.TimeoutExpired:
        return {"status": "INCONCLUSIVE_DUMP_TOC_TIMEOUT"}
    except (OSError, ValueError):
        return {"status": "FAIL_OR_UNAVAILABLE_DUMP_TOC"}
