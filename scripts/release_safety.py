"""Check an upgrade baseline or wait for the required main push runs. No deployments."""
import argparse
import os
from pathlib import Path
import json
import re
import sys
import time
from urllib.request import Request, urlopen

REQUIRED = {
    ".github/workflows/frontend-ci.yml": "build",
    ".github/workflows/backend-ci.yml": "test",
    ".github/workflows/browser-ci.yml": "browser-smoke",
}


def history(base, candidate):
    files = list(base.glob("*/migrations/*.py"))
    if not any(f.name[0].isdigit() for f in files):
        raise ValueError("Missing Django migration baseline")
    for old in files:
        relative = old.relative_to(base)
        new = candidate / relative
        if not new.is_file() or old.read_bytes() != new.read_bytes():
            raise ValueError(f"Existing migration changed or removed: {relative}")


def additive_plan(plan):
    # Conservative default for rolling releases. A reviewed exception requires
    # an explicit policy change and a separate compatibility plan.
    for migration, backwards in plan:
        if backwards:
            raise ValueError("Unexpected reverse migration")
        for op in migration.operations:
            kind = type(op).__name__
            if kind == "CreateModel":
                continue
            if kind == "AddField":
                f = op.field
                if f.null and not (f.unique or f.primary_key or f.db_index or f.remote_field
                                   or f.has_default() or f.has_db_default()):
                    continue
            raise ValueError(f"Review migration {migration.app_label}.{migration.name}: {kind}")


def inspect_plan():
    import django
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
    os.environ["DJANGO_SETTINGS_MODULE"] = "kakshya.settings"
    django.setup()
    from django.db import connection
    from django.db.migrations.executor import MigrationExecutor
    db = connection.settings_dict
    if (os.getenv("GITHUB_ACTIONS") != "true" or db["HOST"] != "127.0.0.1"
            or db["NAME"] != "kakshya_test" or connection.vendor != "postgresql"):
        raise ValueError("Expected the disposable CI database")
    executor = MigrationExecutor(connection)
    executor.loader.check_consistent_history(connection)
    plan = executor.migration_plan(executor.loader.graph.leaf_nodes())
    additive_plan(plan)
    print(f"Reviewed {len(plan)} pending migrations")


def evaluate(runs, sha, jobs):
    missing = []
    for path, name in REQUIRED.items():
        matches = [r for r in runs if r["path"] == path and r["head_sha"] == sha
                   and r["head_branch"] == "main" and r["event"] == "push"]
        if not matches:
            missing.append(name)
            continue
        run = max(matches, key=lambda row: (row["id"], row["run_attempt"]))
        if run["status"] != "completed":
            missing.append(name)
            continue
        if run["conclusion"] != "success":
            raise ValueError(f"{name} did not pass")
        found = [j for j in jobs(run) if j["name"] == name]
        if len(found) != 1 or found[0]["conclusion"] != "success" or found[0]["head_sha"] != sha:
            raise ValueError(f"{name} missing, skipped or unsuccessful")
    return missing


def wait_for_push():
    sha, repo = os.environ["GITHUB_SHA"], os.environ["GITHUB_REPOSITORY"]
    if (os.environ["GITHUB_EVENT_NAME"] != "push" or os.environ["GITHUB_REF"] != "refs/heads/main"
            or not re.fullmatch("[0-9a-f]{40}", sha)):
        raise ValueError("Expected a main push")

    def get(path):
        req = Request(f"https://api.github.com/repos/{repo}/{path}",
                      headers={"Authorization": "Bearer " + os.environ["GH_TOKEN"]})
        with urlopen(req, timeout=12) as response:
            return json.load(response)

    def jobs(run):
        return get(f"actions/runs/{run['id']}/attempts/{run['run_attempt']}/jobs?per_page=100")["jobs"]

    deadline = time.monotonic() + 22 * 60
    while time.monotonic() < deadline:
        runs = get(f"actions/runs?head_sha={sha}&event=push&branch=main&per_page=100")
        if runs["total_count"] > 100:
            raise ValueError("Incomplete run inventory")
        pending = evaluate(runs["workflow_runs"], sha, jobs)
        if not pending:
            if get("branches/main")["commit"]["sha"] != sha:
                raise ValueError("A newer main commit superseded this candidate")
            print("Required push jobs passed for", sha)
            return
        print("Waiting for", ", ".join(pending), flush=True)
        time.sleep(30)
    raise ValueError("Required push results missing or incomplete")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    tasks = parser.add_subparsers(dest="task", required=True)
    compare = tasks.add_parser("history")
    compare.add_argument("baseline", type=Path)
    compare.add_argument("candidate", type=Path)
    tasks.add_parser("plan")
    tasks.add_parser("push")
    args = parser.parse_args()
    if args.task == "history":
        history(args.baseline, args.candidate)
    elif args.task == "plan":
        inspect_plan()
    else:
        wait_for_push()
