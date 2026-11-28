"""Find committed textual references to selected legacy frontend modules.

This is a conservative retirement triage, not a parser or a dead-code proof.
Only paths and counts are printed; no matching source lines are emitted.
"""
import argparse
import json
import subprocess
from pathlib import PurePosixPath

from keop_inventory import ROOT, git, parse_tree


def candidate_paths(entries):
    explicit = {
        "src/components/GlobalSearchDialog.jsx",
        "src/pages/AdminSubscriptionsLegacyPage.jsx",
        "src/pages/RetiredAssignmentsPage.jsx",
        "src/lib/liveAudioMesh.js",
        "src/data/assignmentData.js",
        "src/data/notificationData.js",
    }
    return sorted(row["path"] for row in entries
                  if row["path"] in explicit
                  or (row["path"].startswith("src/lib/local")
                      and row["path"].endswith(".js")))


def reference_group(path):
    parts = PurePosixPath(path).parts
    if parts[0] == "tests" or (parts[0] == "backend"
            and parts[-1].startswith("test")):
        return "tests"
    if parts[0] == "docs" or path == "README.md":
        return "documentation"
    if parts[0] == "preserved-files":
        return "historical_copies"
    if parts[0] in ("src", "backend", "public", "functions"):
        return "application_candidates"
    return "other_tracked"


def parse_matches(raw, commit, candidate):
    prefix = (commit + ":").encode("ascii")
    paths = set()
    for match in raw.split(b"\0"):
        if not match:
            continue
        if not match.startswith(prefix):
            raise ValueError("Unexpected git grep output")
        path = match[len(prefix):].decode("utf-8", errors="surrogateescape")
        if path != candidate:
            paths.add(path)
    groups = {key: [] for key in ("application_candidates", "tests",
              "documentation", "historical_copies", "other_tracked")}
    for path in sorted(paths):
        groups[reference_group(path)].append(path)
    return groups


def references(commit, candidate):
    # Fixed-string basename stem catches extensionless imports, named
    # exports and references in source-based tests. It can overmatch.
    term = PurePosixPath(candidate).stem
    result = subprocess.run(
        ["git", "-C", str(ROOT), "grep", "-I", "-l", "-z", "-F",
         "-e", term, commit, "--"],
        stdout=subprocess.PIPE, check=False,
    )
    if result.returncode not in (0, 1):
        raise subprocess.CalledProcessError(result.returncode, result.args)
    return parse_matches(result.stdout, commit, candidate)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.parse_args()
    commit = git("rev-parse", "--verify", "HEAD").decode("ascii").strip()
    entries = list(parse_tree(git("ls-tree", "-r", "-l", "-z", commit)))
    rows = []
    for candidate in candidate_paths(entries):
        groups = references(commit, candidate)
        rows.append({
            "candidate": candidate,
            "application_reference_count": len(groups["application_candidates"]),
            "references": groups,
        })
    print(json.dumps({
        "commit": commit,
        "scope": "Committed fixed-string references, excluding each candidate itself. "
                 "Not an import graph or proof of runtime usage/absence. "
                 "Dynamic imports, aliases, re-exports and external consumers need review.",
        "candidates": rows,
    }, indent=2, ensure_ascii=True))


if __name__ == "__main__":
    main()
