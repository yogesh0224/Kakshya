"""KEOP source/frontend acceptance only. No Django imports, DB or CI dispatch.

Run from the existing checkout. Never cleans, stashes, resets, installs,
migrates or deploys. Not a replacement for runtime or release approval.
"""
import argparse
import ast
import json
import os
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
LOCAL_WRAPPER = "scripts/release_acceptance.cmd"
SERVER_GATES = (
    "KAKSHYA_BOARD_CHECKPOINT_DELTA_ENABLED",
    "KAKSHYA_STUDENT_INDEX_SQL_PROJECTION_ENABLED",
    "KAKSHYA_ORIGINAL_PREVIEW_MEMO_ENABLED",
)
TEST_PATTERNS = (
    "test_no_db_verify.py",
    "test_keop_inventory.py",
    "test_keop_references.py",
    "test_keop_checkpoint*.py",
    "test_keop_acceptance.py",
)


def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args])


def tracked_changes():
    paths = set()
    for args in (("diff", "--name-only", "-z"),
                 ("diff", "--cached", "--name-only", "-z")):
        paths.update(part.decode("utf-8", errors="surrogateescape")
                     for part in git(*args).split(b"\0") if part)
    return paths


def permitted_changes(paths, allow_wrapper=False):
    return not paths or (allow_wrapper and paths == {LOCAL_WRAPPER})


def server_gates_disabled(source):
    """Conservative source contract: exactly one literal False assignment."""
    module = ast.parse(source)
    for name in SERVER_GATES:
        writes = [node for node in ast.walk(module)
                  if isinstance(node, ast.Name) and node.id == name
                  and isinstance(node.ctx, (ast.Store, ast.Del))]
        matches = [node for node in module.body
                   if isinstance(node, ast.Assign) and len(node.targets) == 1
                   and isinstance(node.targets[0], ast.Name)
                   and node.targets[0].id == name
                   and isinstance(node.value, ast.Constant) and node.value.value is False]
        if len(writes) != 1 or len(matches) != 1:
            return False
    return True


def client_gate_disabled(source):
    matches = re.findall(r"(?m)^export const BOARD_INCREMENTAL_CHECKPOINTS_ENABLED = (.+)$", source)
    return matches == ["false"]


def run_step(label, args):
    print("\n=== " + label + " ===", flush=True)
    completed = subprocess.run(args, cwd=ROOT, check=False)
    return completed.returncode


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--allow-local-wrapper", action="store_true",
                        help="Permit only a tracked edit to scripts/release_acceptance.cmd; never execute it.")
    args = parser.parse_args(argv)
    head = git("rev-parse", "--verify", "HEAD").decode("ascii").strip()
    changes = tracked_changes()
    result = {"commit": head, "tracked_changes_before": len(changes),
              "local_wrapper_exception": bool(changes and args.allow_local_wrapper
                                               and changes == {LOCAL_WRAPPER}),
              "checks": {}, "release_status": "HOLD"}
    print("KEOP acceptance candidate: " + head, flush=True)
    def finish(code, reason):
        result["reason"] = reason
        print("\n" + json.dumps(result, indent=2), flush=True)
        return code
    if not permitted_changes(changes, args.allow_local_wrapper):
        return finish(2, "Tracked changes outside permitted local wrapper; preserve edits and review.")
    settings_source = (ROOT / "backend/kakshya/settings.py").read_text(encoding="utf-8-sig")
    client_source = (ROOT / "src/lib/boardCheckpointController.js").read_text(encoding="utf-8-sig")
    gates_off = server_gates_disabled(settings_source) and client_gate_disabled(client_source)
    result["checks"]["experimental_source_gates_off"] = gates_off
    if not gates_off:
        return finish(2, "Experimental source gate contract changed; review before proceeding.")
    steps = [("source", [sys.executable, "-B", "scripts/no_db_verify.py"])]
    steps.extend((pattern, [sys.executable, "-B", "-m", "unittest", "discover",
                             "-s", "tests", "-p", pattern, "-v"])
                 for pattern in TEST_PATTERNS)
    npm = ["cmd.exe", "/d", "/c", "npm run check"] if os.name == "nt" else ["npm", "run", "check"]
    steps.append(("frontend", npm))
    for label, command in steps:
        code = run_step(label, command)
        result["checks"][label] = code
        if code:
            return finish(1, "Source/frontend check failed; no release acceptance.")
    after = tracked_changes()
    final_head = git("rev-parse", "--verify", "HEAD").decode("ascii").strip()
    result["tracked_changes_after"] = len(after)
    result["head_unchanged"] = final_head == head
    if final_head != head or after != changes or not permitted_changes(after, args.allow_local_wrapper):
        return finish(2, "Candidate or tracked change set changed during checks.")
    result["source_frontend_status"] = "PASS_WITH_LOCAL_WRAPPER_EDIT" if after else "PASS"
    return finish(0, "Source/frontend only. Django integration, PostgreSQL/Redis concurrency, browser, performance and owner release approval remain separate.")


if __name__ == "__main__":
    raise SystemExit(main())
