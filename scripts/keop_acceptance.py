"""KEOP source/frontend acceptance only. No Django imports, DB or CI dispatch.

Run from the existing checkout. Never cleans, stashes, resets, installs,
migrates or deploys. Not a replacement for runtime or release approval.
"""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
LOCAL_WRAPPER = "scripts/release_acceptance.cmd"
RETIRED_RUNTIME_FILES = (
    "backend/classroom_access/checkpoint_base.py",
    "backend/classroom_access/checkpoint_delta.py",
    "src/lib/boardCheckpointController.js",
    "src/lib/boardCheckpointDelta.js",
    "backend/classrooms/preview_cache.py",
)
RETIRED_RUNTIME_REFERENCES = {
    "backend/kakshya/settings.py": (
        "KAKSHYA_BOARD_CHECKPOINT_DELTA_ENABLED",
        "KAKSHYA_STUDENT_INDEX_SQL_PROJECTION_ENABLED",
        "KAKSHYA_ORIGINAL_PREVIEW_MEMO_ENABLED",
    ),
    "backend/classroom_access/board_memory.py": ("recover_verified_base", "issue_base_token", "reconstruct_checkpoint"),
    "backend/classroom_access/board_memory_views.py": ("request_base", "BoardCheckpointBaseMismatch"),
    "src/components/SharedBoardTeachingDesk.jsx": ("boardCheckpointController", "sendBoardCheckpointEnvelope"),
    "src/lib/classroomAccessApi.js": ("sendBoardCheckpointEnvelope",),
    "backend/teaching/views.py": ("student_index_projection", "StudentIndexSnapshot"),
    "backend/classrooms/previews.py": ("preview_cache", "original_preview"),
}
TEST_PATTERNS = (
    "test_no_db_verify.py",
    "test_keop_inventory.py",
    "test_keop_references.py",
    "test_keop_checkpoint*.py",
    "test_keop_acceptance.py",
    "test_keop_docker_gate.py",
    "test_keop_database_baseline.py",
    "test_keop_connection_budget.py",
    "test_keop_api_benchmark.py",
    "test_keop_read_acceptance.py",
    "test_keop_storage_reconciliation.py",
    "test_keop_orphan_reconciliation.py",
    "test_keop_history_reconciliation.py",
    "test_keop_derivative_import.py",
    "test_keop_memory_growth.py",
    "test_keop_material_identity.py",
    "test_keop_storage_acceptance.py",
    "test_keop_resource_profile.py",
    "test_keop_worker_capacity.py",
    "test_keop_cache_report.py",
    "test_keop_redis_policy.py",
    "test_keop_attempt_budget.py",
    "test_keop_cost_model.py",
    "test_keop_operational_signals.py",
    "test_keop_security_monitor.py",
    "test_keop_backup_verify.py",
    "test_keop_backup_media_inspect.py",
    "test_keop_backup_completion.py",
    "test_keop_backup_seal.py",
    "test_keop_backup_capture.py",
    "test_keop_backup_archive.py",
    "test_keop_media_cutover.py",
    "test_keop_media_references.py",
    "test_keop_teacher_memory_projection.py",
    "test_keop_local_acceptance.py",
    "test_keop_deployment_config.py",
    "test_keop_backend_package.py",
    "test_keop_backend_worker_probe.py",
    "test_keop_dependency_inventory.py",
    "test_keop_image_security.py",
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


def experiments_retired(root):
    """Check known integration points; not a general import-graph proof."""
    if any((root / path).exists() for path in RETIRED_RUNTIME_FILES):
        return False
    return all(
        not any(token in (root / path).read_text(encoding="utf-8-sig") for token in tokens)
        for path, tokens in RETIRED_RUNTIME_REFERENCES.items()
    )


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
    retired = experiments_retired(ROOT)
    result["checks"]["experimental_runtime_retired"] = retired
    if not retired:
        return finish(2, "Retired experimental runtime integration detected; review before proceeding.")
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
